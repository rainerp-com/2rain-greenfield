// postgres-suite: postgres-206 (estimate 240 s)
/**
 * BOOKED-STAGES-1 on PostgreSQL, by direct request: the design with a document
 * to sign, as its form drafts it. The unit is not held, and the record is not
 * contracted, before the customer has signed; once contracted, the amounts
 * that were signed do not change. The passkey result is supplied, as in
 * signed-move.test.ts; owner-clicks-contract clicks the same life.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import {
  bookedConsentId,
  draftBookedRecord,
  type BookedRecordChoice,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import type { AgentWorld } from '../agent/agent-world.js';
import { approveByAnother } from '../helpers/approve-by-another.js';
import { withCustomerLink } from '../helpers/customer-link-fixture.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const VISIT = 'custom_visit';
const field = (local: string) => id(`field.${VISIT}_${local}`);
const PRINTED = {
  Name: 'name',
  Currency: 'currency',
  'Starts at': 'starts_at',
  'Ends at': 'ends_at',
  'Agreed price': 'agreed_price',
  Deposit: 'deposit',
};
const CHOICE: BookedRecordChoice = {
  label: 'Visit',
  customer: { target: id('entity.party'), label: 'Customer' },
  booked: { newLabel: 'Equipment' },
  stages: true,
  amounts: ['Agreed price', 'Deposit'],
  contract: {
    title: 'Service agreement',
    text: 'We provide what is named here.',
    fields: Object.keys(PRINTED),
    number: 'Name',
    signsAs: 'Customer',
    consentTitle: 'Service agreement consent',
    consentText: 'I agree to the terms of this service agreement.',
    slotName: 'Customer signature',
    action: 'Contract',
  },
};

test(
  'a booked record with a document to sign is contracted only when signed, and its signed amounts then stay',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('booked-signed', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      const live = JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      const plan = await f.customize.service.nextConsentRevision(
        bookedConsentId(live, CHOICE)!,
        0,
      );
      assert.ok(plan, 'the server names the consent revision');
      const design = draftBookedRecord(live, CHOICE, plan.next) as Extract<
        CustomizationPatch,
        { kind: 'changeSet' }
      >;
      await f.live(design);
      const member = (kind: string) =>
        design.patches.find((m) => m.kind === kind) as unknown as Record<
          string,
          string
        >;

      // What the owner's seat gets by itself (DOC-GRANTS-1), for this actor.
      for (const [permission, resource] of [
        ...Object.values(PRINTED).map(
          (local) =>
            [
              field(local).replace(':field.', ':permission.customer_disclose_'),
              field(local),
            ] as const,
        ),
        ...['view', 'download'].map(
          (name) =>
            [
              'northstar.documents:permission.' + name,
              'northstar.documents:resource.attachments',
            ] as const,
        ),
      ])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );

      const at = (civil: string) => ({
        schemaVersion: DATE_TIME_VALUE_VERSION,
        civil,
      });
      const { recordId: visit } = await f.world.create(
        VISIT,
        {
          name: 'V-1',
          currency: 'CAD',
          starts_at: at('2027-03-08T09:30'),
          ends_at: at('2027-03-09T17:00'),
          agreed_price: '1450',
          deposit: '300',
        },
        { customer: f.morgan },
      );
      const stored = async () => f.world.read(VISIT, visit);
      const outcome = async (run: () => Promise<unknown>) => {
        try {
          return String(((await run()) as { outcome?: string }).outcome);
        } catch (error) {
          const e = error as { code?: string; message?: string };
          return `${String(e.code)}: ${String(e.message)}`;
        }
      };
      const move = async (action: string) => {
        const { revision } = await stored();
        return outcome(async () =>
          f.world.invoke(`${VISIT}_action_${action}`, {
            recordId: visit,
            expectedRevision: revision,
          } as never),
        );
      };
      const reprice = async (price: string) => {
        const { revision } = await stored();
        return outcome(async () =>
          f.world.invoke(`${VISIT}_update`, {
            recordId: visit,
            expectedRevision: revision,
            patch: { [field('agreed_price')]: price },
          } as never),
        );
      };

      const { request, sign } = signerOf(f);
      await t.test(
        'contracted, and so ready to hand over, only when the customer has signed',
        async () => {
          const login = new URL(f.world.databaseUrl);
          login.username = 'north_star_runtime';
          const pool = new pg.Pool({ connectionString: login.href });
          try {
            await approveByAnother(
              f.world as AgentWorld,
              f.pool,
              pool,
              visit,
              (await stored()).revision,
              VISIT,
            );
          } finally {
            await pool.end();
          }
          assert.equal(await move('approve'), 'succeeded');
          const waits = /Contract waits for the customer's signature/u;
          assert.match(await move('contract'), waits, 'contracted unsigned');
          const { versionId } = await f.publish(
            visit,
            VISIT,
            member('addDocumentTemplateRevision').templateId!,
          );
          const invite = await request(
            member('declareCustomerLink').definitionId!,
            visit,
            versionId,
          );
          assert.match(await move('contract'), waits, 'contracted unsigned');
          await sign(invite);
          assert.equal(await move('contract'), 'succeeded');
        },
      );

      await t.test('the signed amounts do not change any more', async () => {
        assert.match(
          await reprice('1000'),
          /MODULE_OPERATION_PRECONDITION_REFUSED/u,
          'a signed amount was changed',
        );
        assert.match(
          JSON.stringify(await stored()),
          /"1450(?:\.0+)?"/u,
          'the signed amount is not the stored one',
        );
      });
    });
  },
);
