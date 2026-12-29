// postgres-suite: postgres-683 (estimate 200 s)
/**
 * PAPER-NAMES-1 on PostgreSQL, an issued invoice: printed after the customer
 * was renamed it says the name of the day it was issued, by the change
 * documents; a draft says today's. The customer's link names the field, needs
 * its own right, and shows what stood on the paper when it was made.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { customerDisclosePermission } from '../../packages/canonical-model/src/document-template-schema.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { auditFieldId } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  entity,
  field,
  id,
  invoiceTemplate,
  invoiceWordsTypes,
  relation,
  TEMPLATE,
} from '../helpers/invoice-words-fixture.js';

const NAME = id('field', 'party_name');
const paper = () => {
  const plain = invoiceTemplate();
  return {
    ...plain,
    layout: [
      plain.layout[0],
      {
        kind: 'field',
        fieldId: NAME,
        label: 'Client · Name',
        via: [
          {
            relationId: relation('invoice_client'),
            queryId: id('query', 'party_list'),
          },
        ],
      },
      ...[
        [field('site_name'), 'Site · Name'],
        [field('site_opened'), 'Site · Opened'],
        [field('site_place'), 'Site · Place'],
      ].map(([fieldId, label]) => ({
        kind: 'field',
        fieldId,
        label,
        via: [
          {
            relationId: relation('invoice_site'),
            queryId: id('query', 'custom_site_list'),
          },
        ],
      })),
      {
        kind: 'field',
        fieldId: NAME,
        label: 'Site · Keeper · Name',
        via: [
          {
            relationId: relation('invoice_site'),
            queryId: id('query', 'custom_site_list'),
          },
          {
            relationId: relation('site_keeper'),
            queryId: id('query', 'party_list'),
          },
        ],
      },
      ...plain.layout.slice(1).map((block) => ({
        ...block,
        columns: [
          ...(block as { columns: object[] }).columns,
          {
            fieldId: id('field', 'item_name'),
            label: 'Part · Name',
            via: [
              {
                relationId: relation('invoice_lines_part'),
                queryId: id('query', 'item_list'),
              },
            ],
          },
        ],
      })),
    ],
  };
};

/** Where the work was done, and who looks after the place. */
const SITE = [
  {
    kind: 'addLink',
    entity: entity('invoice_lines'),
    label: 'Part',
    target: id('entity', 'item'),
    required: false,
  },
  {
    kind: 'addRecordType',
    label: 'Site',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity('site') },
    fieldId: field('site_opened'),
    label: 'Opened',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
  },
  {
    kind: 'addAddressField',
    schemaVersion: 'v6',
    entity: entity('site'),
    fieldId: field('site_place'),
    label: 'Place',
    required: false,
  },
  {
    kind: 'addLink',
    entity: entity('site'),
    label: 'Keeper',
    target: id('entity', 'party'),
    required: false,
  },
  {
    kind: 'addLink',
    entity: entity('invoice'),
    label: 'Site',
    target: entity('site'),
    required: false,
  },
];

test(
  'an issued invoice prints the name of the day it was issued, also to the customer',
  { timeout: 900_000 },
  (t) =>
    withCustomerLink('paper-names-issued', async (f) => {
      const party = id('entity', 'party');
      const types = JSON.parse(
        JSON.stringify(
          invoiceWordsTypes().filter(
            (change) =>
              change.kind !== 'declareOpenItemPosting' &&
              // The invoice alone: what drafts one is proved elsewhere.
              ((change as { entity?: string }).entity === entity('invoice') ||
                (change.kind === 'addRecordType' &&
                  (change as { label?: string }).label === 'Invoice')),
          ),
        ).replaceAll(
          `"target":"${entity('client')}"`,
          `"target":"${party}","recipientScope":"tenantShared"`,
        ),
      ) as unknown[];
      await f.live({
        kind: 'changeSet',
        patches: [...types, ...SITE, paper()],
      });
      const link = draftCustomerLink(
        (await f.customize.service.targets()).customerLinkTargets ?? [],
        {
          kind: 'declareCustomerLink',
          revisionId: paper().revisionId,
          label: 'Invoice link',
          contactRelationId: relation('invoice_client'),
          maximumLifetimeHours: 2,
        },
      );
      assert.ok(
        link.purpose.kind !== 'submitFiles' &&
          link.purpose.disclosedFieldIds.includes(NAME as never),
        'the link names the customer’s name',
      );
      await f.live(link);
      const grant = (one: string) =>
        f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
           ON CONFLICT DO NOTHING`,
          [
            f.staff.tenantId,
            f.staff.environmentId,
            f.principalId,
            customerDisclosePermission(one),
            one,
          ],
        );
      for (const one of [
        field('invoice_name'),
        field('invoice_currency'),
        field('invoice_lines_item'),
        id('field', 'item_name'),
        field('site_name'),
        field('site_opened'),
        field('site_place'),
      ])
        await grant(one);

      const { world } = f;
      const named = async () =>
        String((await world.read('party', f.morgan)).values[NAME]);
      const rename = async (name: string) => {
        const { revision } = await world.read('party', f.morgan);
        const done = await world.invoke('party_update', {
          recordId: f.morgan,
          expectedRevision: revision,
          patch: { [NAME]: name },
        });
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
      };
      const part = randomUUID();
      const ITEM = id('field', 'item_name');
      const created = await world.invoke('item_create', {
        recordId: part,
        values: {
          [ITEM]: 'Filter 10 inch',
          [id('field', 'item_sku')]: 'F-10',
          [id('field', 'item_base_unit')]: 'EA',
        },
        relations: {},
      });
      assert.equal(created.outcome, 'succeeded', JSON.stringify(created));
      const invoice = async (name: string, site?: string) => {
        const { recordId } = await world.create(
          'custom_invoice',
          {
            name,
            currency: 'CAD',
            document_date: new Date().toISOString().slice(0, 10),
          },
          { client: f.morgan, ...(site && { site }) },
        );
        const line = await world.create(
          'custom_invoice_lines',
          { line_number: '1', item: 'Service visit', amount: '40' },
          { parent: recordId, part },
        );
        return { recordId, line };
      };
      const text = async (versionId: string) =>
        documentPdfText(
          (
            await f.pool.query<{ bytes: Buffer }>(
              `SELECT b.bytes FROM platform.document_versions v JOIN platform.document_blobs b
                 USING (tenant_id,environment_id,owner_scope,digest) WHERE v.version_id=$1`,
              [versionId],
            )
          ).rows[0]!.bytes,
        );
      const publish = (recordId: string) =>
        f.publish(recordId, 'custom_invoice', TEMPLATE);

      const before = await named();
      const site = async (name: string, hour: string) =>
        world.create(
          'custom_site',
          {
            name,
            opened: {
              schemaVersion: 'northstar.date-time-value/v1',
              civil: `2026-05-13T${hour}:00`,
              zone: 'America/Edmonton',
            },
            place: {
              schemaVersion: 'northstar.address-value/v1',
              text: `${name}, gate ${hour}`,
            },
          },
          { keeper: f.morgan },
        );
      const [hill, mill] = [
        await site('Hill Road 12', '10'),
        await site('Mill Lane 3', '11'),
      ];
      const issued = await invoice('Invoice 1', hill.recordId);
      const draft = await invoice('Invoice 2');
      const { revision } = await world.read('custom_invoice', issued.recordId);
      const done = await world.invoke('custom_invoice_action_issue', {
        recordId: issued.recordId,
        expectedRevision: revision,
        arguments: {
          total: '40',
          lineSetDigest: openItemLineSetDigest([
            { recordId: issued.line.recordId, revision: issued.line.revision },
          ]),
        },
      });
      assert.equal(done.outcome, 'succeeded', JSON.stringify(done));

      let versionId = '';
      await t.test('the invoice after two renames, and a draft', async () => {
        await rename('Maple Farm East');
        await rename('Maple Farm West');
        // The bill's own link is set anew, and the first site changes too. No
        // change of Customize makes "Set link" yet (LINK-SET-LATER), so what
        // that operation writes is written here: the link and its document.
        const setLink = async (
          local: string,
          recordId: string,
          name: string,
          from: string,
          to: string | null,
        ) => {
          const link = relation(`${local}_${name}`);
          const state = (value: string | null) =>
            value === null
              ? { state: 'CLEARED' }
              : { state: 'VALUE', representation: 'VALUE', value };
          const client = await f.pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role = replica');
            const moved = await client.query(
              `UPDATE north_star_module.${physicalNameFor('table', entity(local))}
                  SET ${physicalNameFor('column', `${link}/target-record-id`)}=$2 WHERE record_id=$1`,
              [recordId, to],
            );
            assert.equal(moved.rowCount, 1);
            const written = await client.query(
              `INSERT INTO platform.trust_business_change_documents OVERRIDING USER VALUE
                 SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents,
                   to_jsonb(d) - 'stored_order' || jsonb_build_object('change_document_id',gen_random_uuid(),
                     'invocation_id',gen_random_uuid(),'changes',$2::jsonb))).*
                   FROM platform.trust_business_change_documents d WHERE d.record_id=$1 ORDER BY d.stored_order DESC LIMIT 1`,
              [
                recordId,
                JSON.stringify([
                  {
                    fieldId: auditFieldId(link),
                    oldState: state(from),
                    newState: state(to),
                  },
                ]),
              ],
            );
            assert.equal(written.rowCount, 1);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        };
        await setLink(
          'invoice',
          issued.recordId,
          'site',
          hill.recordId,
          mill.recordId,
        );
        await setLink('site', hill.recordId, 'keeper', f.morgan, null);
        const moved = await world.invoke('custom_site_update', {
          recordId: hill.recordId,
          expectedRevision: (await world.read('custom_site', hill.recordId))
            .revision,
          patch: {
            [field('site_name')]: 'Hill Road 14',
            [field('site_opened')]: {
              schemaVersion: 'northstar.date-time-value/v1',
              civil: '2026-08-01T15:00',
              zone: 'America/Edmonton',
            },
            [field('site_place')]: {
              schemaVersion: 'northstar.address-value/v1',
              text: 'Somewhere else',
            },
          },
        });
        assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
        const renamed = await world.invoke('item_update', {
          recordId: part,
          expectedRevision: (await world.read('item', part)).revision,
          patch: { [ITEM]: 'Filter, new kind' },
        });
        assert.equal(renamed.outcome, 'succeeded', JSON.stringify(renamed));
        ({ versionId } = await publish(issued.recordId));
        const said = await text(versionId);
        for (const words of [
          'Site · Name: Hill Road 12',
          'Site · Opened: ',
          // PAPERS-GAPS-1: an address prints on several lines.
          'Site · Place: Hill Road 12\ngate 10',
          `Site · Keeper · Name: ${before}`,
          'Part · Name',
          'Filter 10 inch',
        ])
          assert.ok(said.includes(words), `${words} in:\n${said}`);
        assert.ok(!said.includes('new kind'), said);
        assert.match(said, /Site · Opened: [^\n]*10:00/u);
        assert.ok(said.includes(`Client · Name: ${before}`), said);
        assert.ok(!said.includes('Maple Farm'), said);
        const open = await publish(draft.recordId);
        assert.ok(
          (await text(open.versionId)).includes(
            'Client · Name: Maple Farm West',
          ),
        );
        assert.ok((await text(open.versionId)).includes('new kind'));
      });

      await t.test(
        'the customer reads the same through their link',
        async () => {
          await f.enroll(
            issued.recordId,
            'enroll-start',
            company,
            link.definitionId,
          );
          const send = () =>
            f.staffAction(
              'issue',
              issued.recordId,
              versionId,
              null,
              company,
              link.definitionId,
            );
          // Showing the name to a customer is a right of its own.
          const may = (revoked: string) =>
            f.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${revoked} WHERE permission_id=$1`,
              [customerDisclosePermission(NAME)],
            );
          assert.ok((await may('clock_timestamp()')).rowCount);
          await assert.rejects(send());
          await may('NULL');
          const invitation = await send();
          const token = new URLSearchParams(
            new URL(invitation.contactInvitation!).hash.slice(1),
          ).get('invite')!;
          const handle = await f.redeem(
            {
              url: invitation.contactInvitation!,
              claims: f.identity.invitations.read(token, f.realm.origin),
            },
            await f.account(f.morgan),
          );
          assert.ok(handle, 'the customer could not open their link');
          await rename('Maple Farm North');
          const { rows } = await f.read(handle);
          assert.equal(rows[0]!.version, versionId);
          const said = documentPdfText(rows[0]!.bytes);
          assert.ok(said.includes(`Client · Name: ${before}`), said);
          assert.ok(!said.includes('Maple Farm'), said);
        },
      );
    }),
);
