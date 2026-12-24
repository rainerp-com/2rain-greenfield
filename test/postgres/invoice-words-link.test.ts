// postgres-suite: postgres-275 (estimate 150 s)
/**
 * INVOICE-WORDS-1 on PostgreSQL, the customer's link: the words drafted by the
 * button and the one a person corrected are what the customer reads in the
 * invoice behind their own link, and they stay as they were issued.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openItemLineSetDigest } from '../../packages/canonical-model/src/index.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import {
  draftLineBilling,
  lineBillingKey,
} from '../../packages/customization/src/index.js';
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

test(
  'the customer reads the words, corrected ones too, through their own link',
  { timeout: 900_000 },
  () =>
    withCustomerLink('invoice-words-link', async (f) => {
      // The same application, for customers the business keeps as contacts and
      // without books: posting is proved elsewhere.
      const party = id('entity', 'party');
      const types = JSON.parse(
        JSON.stringify(
          invoiceWordsTypes().filter(
            (change) =>
              change.kind !== 'declareOpenItemPosting' &&
              !(
                change.kind === 'addRecordType' &&
                (change as { label: string }).label === 'Client'
              ),
          ),
        ).replaceAll(
          `"target":"${entity('client')}"`,
          `"target":"${party}","recipientScope":"tenantShared"`,
        ),
      ) as unknown[];
      await f.live({ kind: 'changeSet', patches: types });
      const targets = await f.customize.service.targets();
      const mapping = targets.lineBilling!.filter(
        (t) => t.source === entity('order'),
      );
      assert.equal(mapping.length, 1);
      await f.live({
        kind: 'changeSet',
        patches: [
          draftLineBilling(mapping, lineBillingKey(mapping[0]!), 'Bill lines')
            .member,
          invoiceTemplate(),
        ],
      });
      const link = draftCustomerLink(
        (await f.customize.service.targets()).customerLinkTargets ?? [],
        {
          kind: 'declareCustomerLink',
          revisionId: invoiceTemplate().revisionId,
          label: 'Invoice link',
          contactRelationId: relation('invoice_client'),
          maximumLifetimeHours: 2,
        },
      );
      await f.live(link);
      for (const disclosed of [
        field('invoice_name'),
        field('invoice_lines_item'),
      ])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
            WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
           ON CONFLICT DO NOTHING`,
          [
            f.staff.tenantId,
            f.staff.environmentId,
            f.principalId,
            disclosed.replace(':field.', ':permission.customer_disclose_'),
            disclosed,
          ],
        );
      const { world } = f;
      const product = async (name: string, code: string) => {
        const made = await world.invoke('custom_product_create', {
          recordId: randomUUID(),
          relations: {},
          values: {
            [field('product_name')]: name,
            [field('product_code')]: code,
          },
        });
        assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
        return made.readBack!.recordId;
      };
      const order = await world.create(
        'custom_order',
        { name: 'Order 1', currency: 'CAD' },
        { client: f.morgan },
      );
      for (const [k, name, code, amount] of [
        ['1', 'Blue chair', 'CH-1', '40'],
        ['2', 'Oak table', 'TB-2', '100'],
      ] as const)
        await world.create(
          'custom_order_lines',
          { line_number: k, quantity: '1', amount },
          { parent: order.recordId, product: await product(name, code) },
        );
      const billed = await world.invoke('custom_order_invoice_generate', {
        recordId: order.recordId,
        expectedRevision: order.revision,
      });
      assert.equal(billed.outcome, 'succeeded', JSON.stringify(billed));
      const { documentId } = billed.capabilityResult as { documentId: string };
      const lines = async () =>
        (
          await f.pool.query<{ id: string; revision: number }>(
            `SELECT record_id::text AS id, revision::int AS revision
               FROM north_star_module.${physicalNameFor('table', entity('invoice_lines'))}
              WHERE ${physicalNameFor('column', `${relation('invoice_lines_parent')}/target-record-id`)}=$1
                AND archived_at IS NULL
              ORDER BY ${physicalNameFor('column', field('invoice_lines_amount'))}`,
            [documentId],
          )
        ).rows;
      const [chair] = await lines();
      const corrected = await world.invoke('custom_invoice_lines_update', {
        recordId: chair!.id,
        expectedRevision: chair!.revision,
        patch: { [field('invoice_lines_item')]: 'Blue chair for the hall' },
      });
      assert.equal(corrected.outcome, 'succeeded');
      const issued = await world.invoke('custom_invoice_action_issue', {
        recordId: documentId,
        expectedRevision: 1,
        arguments: {
          total: '140',
          lineSetDigest: openItemLineSetDigest(
            (await lines()).map((l) => ({
              recordId: l.id,
              revision: l.revision,
            })),
          ),
        },
      });
      assert.equal(issued.outcome, 'succeeded', JSON.stringify(issued));
      const { versionId } = await f.publish(
        documentId,
        'custom_invoice',
        TEMPLATE,
      );
      await f.enroll(documentId, 'enroll-start', company, link.definitionId);
      const invitation = await f.staffAction(
        'issue',
        documentId,
        versionId,
        null,
        company,
        link.definitionId,
      );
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
      const { rows } = await f.read(handle);
      assert.equal(rows[0]!.version, versionId);
      const text = documentPdfText(rows[0]!.bytes);
      assert.match(text, /Blue chair for the hall/u);
      assert.match(text, /Oak table \(TB-2\)/u);
    }),
);
