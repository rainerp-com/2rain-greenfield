// postgres-suite: postgres-656 (estimate 200 s)
/**
 * PAPER-NAMES-1 on PostgreSQL, an issued invoice: printed after the customer
 * was renamed it says the name of the day it was issued, by the change
 * documents; a draft says today's. The customer's link names the field, needs
 * its own right, and shows what stood on the paper when it was made.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { customerDisclosePermission } from '../../packages/canonical-model/src/document-template-schema.js';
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
      ...plain.layout.slice(1),
    ],
  };
};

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
      await f.live({ kind: 'changeSet', patches: [...types, paper()] });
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
      const invoice = async (name: string) => {
        const { recordId } = await world.create(
          'custom_invoice',
          {
            name,
            currency: 'CAD',
            document_date: new Date().toISOString().slice(0, 10),
          },
          { client: f.morgan },
        );
        const line = await world.create(
          'custom_invoice_lines',
          { line_number: '1', item: 'Filter 10 inch', amount: '40' },
          { parent: recordId },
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
      const issued = await invoice('Invoice 1');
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
        ({ versionId } = await publish(issued.recordId));
        const said = await text(versionId);
        assert.ok(said.includes(`Client · Name: ${before}`), said);
        assert.ok(!said.includes('Maple Farm'), said);
        const open = await publish(draft.recordId);
        assert.ok(
          (await text(open.versionId)).includes(
            'Client · Name: Maple Farm West',
          ),
        );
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
