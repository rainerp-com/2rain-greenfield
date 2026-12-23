// postgres-suite: postgres-253 (estimate 265 s)
/**
 * BOOKED-STAGES-1 on PostgreSQL: a stage in which records cannot be edited.
 * What was approved stays as it was approved, on the page, by a direct request
 * and by the assistant, and so do the lines of a record. Revise takes it back
 * to Quote: then the approval no longer counts, a document sent before can no
 * longer be signed, and one signed before no longer lets Contract through.
 * Change the contract does the same to a contracted record.
 * The passkey result is supplied, as in signed-move.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import { DATE_TIME_VALUE_VERSION } from '../../packages/canonical-model/src/date-time-field.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { PostgresMoveApprovalService } from '../../packages/postgres-provider/src/move-approval-service.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { signerOf } from '../helpers/signed-record.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const LOCAL = 'custom_visit';
const NOTE = 'custom_work_note';
const LINES = 'custom_work_note_lines';
const APPROVE = id(`operation.${LOCAL}_action_approve`);
const ONLY_APPROVED =
  /^Service agreement can be made only while the record is “Approved”/u;
const REFUSED = /MODULE_OPERATION_PRECONDITION_REFUSED/u;

test(
  'what was approved cannot be edited, and Revise asks for a new approval and a new signature',
  { timeout: 1_200_000 },
  async (t) => {
    await withCustomerLink('booked-stages-lock', async (f) => {
      await f.enroll();
      const live = JSON.parse(
        readFileSync('apps/web/release/app.authored.json', 'utf8'),
      ) as Record<string, unknown>;
      const design = draftBookedRecord(
        live,
        {
          label: 'Visit',
          customer: { target: id('entity.party'), label: 'Customer' },
          booked: { newLabel: 'Tool' },
          stages: true,
          approval: { requesterMayDecide: true },
          amounts: ['Agreed price'],
          contract: {
            title: 'Service agreement',
            text: '',
            fields: ['Agreed price', 'Currency'],
            number: null,
            signsAs: 'Customer',
            consentTitle: 'Service agreement consent',
            consentText: 'I agree to the terms of this service agreement.',
            slotName: 'Customer signature',
            action: 'Contract',
          },
        },
        1,
      ) as Extract<CustomizationPatch, { kind: 'changeSet' }>;
      const note = [
        {
          kind: 'addRecordType',
          label: 'Work note',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLineTable',
          entity: id('entity.' + NOTE),
          label: 'Lines',
          fields: [{ label: 'Description', type: 'text', required: true }],
        },
        {
          kind: 'declareLifecycle',
          entity: id('entity.' + NOTE),
          initial: 'Open',
          states: [{ label: 'Open' }, { label: 'Checked', locked: true }],
          transitions: [
            { label: 'Check', from: 'Open', to: 'Checked' },
            { label: 'Reopen', from: 'Checked', to: 'Open' },
          ],
        },
      ];
      const patches = [...design.patches, ...note];
      const applied = applyCustomizationPatches(
        live,
        [{ kind: 'changeSet', patches } as unknown as CustomizationPatch],
        undefined,
        true,
      );
      assert.ok(applied.status === 'applied', JSON.stringify(applied));
      await f.live({ kind: 'changeSet', patches });

      const { tenantId, environmentId } = f.staff;
      for (const [permission, resource] of [
        ...['view', 'download', 'upload'].map((name) => [
          'northstar.documents:permission.' + name,
          'northstar.documents:resource.attachments',
        ]),
        [id('permission.document_attach_' + LOCAL), id('entity.' + LOCAL)],
        [id(`permission.${LOCAL}_approve_approve`), id('entity.' + LOCAL)],
        ...['agreed_price', 'currency'].map((name) => [
          id(`permission.customer_disclose_${LOCAL}_${name}`),
          id(`field.${LOCAL}_${name}`),
        ]),
      ])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
           SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
           WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [tenantId, environmentId, f.principalId, permission, resource],
        );

      const part = (kind: string) =>
        design.patches.find((m) => m.kind === kind) as unknown as Record<
          string,
          string
        >;
      const templateId = part('addDocumentTemplateRevision').templateId!;
      const definition = part('declareCustomerLink').definitionId!;
      const { request, sign, voidSignature } = signerOf(f);

      const attempt = async (
        operation: string,
        input: ImmutableJsonValue,
        channel: 'UI' | 'AGENT' = 'UI',
      ) => {
        try {
          return (await f.world.invoke(operation, input, { channel })).outcome;
        } catch (error) {
          const { code, message } = error as { code?: string; message: string };
          return `${String(code)}: ${message}`;
        }
      };
      const revisionOf = async (local: string, record: string) =>
        (await f.world.read(local, record)).revision;
      const move = async (record: string, action: string, local = LOCAL) =>
        attempt(`${local}_action_${action}`, {
          recordId: record,
          expectedRevision: await revisionOf(local, record),
        });
      const price = async (
        record: string,
        amount: string,
        channel?: 'UI' | 'AGENT',
      ) =>
        attempt(
          `${LOCAL}_update`,
          {
            recordId: record,
            expectedRevision: await revisionOf(LOCAL, record),
            patch: { [id(`field.${LOCAL}_agreed_price`)]: amount },
          },
          channel,
        );
      const stored = async (record: string) =>
        Number(
          (await f.world.read(LOCAL, record)).values[
            id(`field.${LOCAL}_agreed_price`)
          ],
        );
      const at = (civil: string) => ({
        schemaVersion: DATE_TIME_VALUE_VERSION,
        civil,
      });
      const quote = async (name: string) =>
        (
          await f.world.create(
            LOCAL,
            {
              name,
              currency: 'CAD',
              agreed_price: '1450',
              starts_at: at('2027-03-08T09:30'),
              ends_at: at('2027-03-09T17:00'),
            },
            { customer: f.morgan },
          )
        ).recordId;
      const pageOf = async (record: string, surface = 'detail') => {
        const query = new URLSearchParams({
          surface: id(`surface.${LOCAL}_${surface}`),
          record,
          [id(`parameter.${LOCAL}_get_legal_entity_scope`)]: company,
        });
        const response = await fetch(`${f.app.baseUrl}/?${query.toString()}`, {
          headers: { cookie: 'northstar-demo-actor=manager' },
        });
        return response.text();
      };
      /** Ask for the approval and give it, on the record as it is now. */
      const decide = async (record: string) => {
        const login = new URL(f.databaseUrl);
        login.username = 'north_star_runtime';
        const pool = new pg.Pool({ connectionString: login.href });
        const approvals = new PostgresMoveApprovalService(pool);
        const context = await new AuthenticatedRequestEntryAdapter(
          async () => ({
            tenantId,
            environmentId,
            principalId: f.principalId,
          }),
        ).enter({});
        const target = { operationId: APPROVE, recordId: record };
        try {
          const approvalId = await f.app.runtime.entry.run({}, async (view) =>
            approvals.request(view, context, {
              ...target,
              expectedRevision: await revisionOf(LOCAL, record),
            }),
          );
          assert.equal(
            await f.app.runtime.entry.run({}, (view) =>
              approvals.decide(view, context, {
                ...target,
                approvalId,
                decision: 'APPROVED',
              }),
            ),
            'decided',
          );
        } finally {
          await pool.end();
        }
      };
      const approve = async (record: string) => {
        await decide(record);
        assert.equal(await move(record, 'approve'), 'succeeded');
      };
      /** The documents the record's page offers to send for signature. */
      const offered = async (record: string) =>
        (
          await f.app.runtime.entry.run({}, (view) =>
            f.app.runtime.documents!.contactAccess!(view, {
              surfaceId: id(`surface.${LOCAL}_detail`),
              recordId: record,
              companyId: company,
            }),
          )
        ).commands
          .filter((command) => command.kind === 'sign')
          .flatMap((command) => command.versions.map((v) => v.id));
      const print = async (record: string) => {
        try {
          return (await f.publish(record, LOCAL, templateId)).versionId;
        } catch (error) {
          return (error as Error).message;
        }
      };

      await t.test(
        'approved at 1,450: the page and a request refuse 1,000',
        async () => {
          const record = await quote('First');
          assert.equal(
            await price(record, '1400'),
            'succeeded',
            'a quote is edited',
          );
          assert.equal(await price(record, '1450'), 'succeeded');
          const page = () => pageOf(record);
          assert.match(await page(), />Edit</u);
          await approve(record);
          assert.doesNotMatch(await page(), />Edit</u, 'the page offers Edit');
          assert.match(
            await price(record, '1000'),
            REFUSED,
            'a direct request',
          );
          assert.match(
            await price(record, '1000', 'AGENT'),
            REFUSED,
            'the assistant',
          );
          assert.equal(await stored(record), 1450);
        },
      );

      await t.test('the lines of a record are fixed with it', async () => {
        const { recordId: note } = await f.world.create(NOTE, { name: 'N-1' });
        const line = (
          await f.world.create(
            LINES,
            { description: 'As agreed', line_number: '1' },
            { parent: note },
          )
        ).recordId;
        const rename = async (channel: 'UI' | 'AGENT' = 'UI') =>
          attempt(
            `${LINES}_update`,
            {
              recordId: line,
              expectedRevision: await revisionOf(LINES, line),
              patch: { [id(`field.${LINES}_description`)]: 'Something else' },
            },
            channel,
          );
        const add = () =>
          f.world
            .create(
              LINES,
              { description: 'One more', line_number: '2' },
              { parent: note },
            )
            .then(
              () => 'succeeded',
              (error: Error & { code?: string }) =>
                `${String(error.code)}: ${error.message}`,
            );
        const remove = async () =>
          attempt(`${LINES}_archive`, {
            recordId: line,
            expectedRevision: await revisionOf(LINES, line),
          });
        assert.equal(await move(note, 'check', NOTE), 'succeeded');
        assert.match(await rename(), REFUSED, 'a line changed');
        assert.match(await rename('AGENT'), REFUSED, 'by the assistant');
        assert.match(await add(), REFUSED, 'a line added');
        assert.match(await remove(), REFUSED, 'a line removed');
        assert.equal(await move(note, 'reopen', NOTE), 'succeeded');
        assert.equal(await rename(), 'succeeded');
      });

      await t.test(
        'Revise ends the approval: Contract and sending wait for a new one',
        async () => {
          const record = await quote('Second');
          assert.match(await print(record), ONLY_APPROVED, 'made from a Quote');
          await approve(record);
          const version = await print(record);
          assert.deepEqual(await offered(record), [version]);
          const open = await request(definition, record, version);
          assert.equal(await move(record, 'revise'), 'succeeded');
          // Approved once more at 1,450, and only then changed.
          await decide(record);
          assert.equal(await price(record, '1000'), 'succeeded');
          await assert.rejects(sign(open), 'the old request is signed');
          // The page offers nothing to send; a request made by hand for the old
          // document cannot be signed either.
          await assert.rejects(
            sign(await request(definition, record, version)),
            'an old document sent again is signed',
          );
          assert.deepEqual(await offered(record), [], 'it can be sent');
          assert.match(await print(record), ONLY_APPROVED, 'made from a Quote');
          assert.notEqual(await move(record, 'contract'), 'succeeded');
          assert.match(
            await move(record, 'approve'),
            /MODULE_MOVE_APPROVAL_REQUIRED/u,
            'the approval of 1,450 counts for 1,000',
          );
          await approve(record);
          await sign(await request(definition, record, await print(record)));
          assert.equal(await move(record, 'contract'), 'succeeded');
          assert.match(await price(record, '900'), REFUSED, 'contracted');
          assert.equal(await move(record, 'close'), 'succeeded');
          assert.match(await price(record, '900'), REFUSED, 'closed');
          assert.equal(await stored(record), 1000);
        },
      );

      await t.test(
        'a document signed before Revise no longer lets Contract through',
        async () => {
          const record = await quote('Third');
          await approve(record);
          const outcome = await sign(
            await request(definition, record, await print(record)),
          );
          assert.equal(await move(record, 'revise'), 'succeeded');
          assert.equal(await price(record, '1000'), 'succeeded');
          await approve(record);
          assert.match(
            await move(record, 'contract'),
            /Contract waits for the customer's signature on this version/u,
          );
          assert.match(
            await pageOf(record),
            /This document was signed for an earlier version of the record/u,
          );
          await voidSignature(definition, record, outcome);
          await sign(await request(definition, record, await print(record)));
          assert.equal(await move(record, 'contract'), 'succeeded');
        },
      );

      await t.test(
        'Change the contract ends the approval and the signature it was made on',
        async () => {
          const record = await quote('Fourth');
          await approve(record);
          const outcome = await sign(
            await request(definition, record, await print(record)),
          );
          assert.equal(await move(record, 'contract'), 'succeeded');
          assert.equal(await move(record, 'change_the_contract'), 'succeeded');
          assert.equal(await price(record, '1200'), 'succeeded');
          assert.match(
            await move(record, 'approve'),
            /MODULE_MOVE_APPROVAL_REQUIRED/u,
            'the approval of the first contract counts for the second',
          );
          await approve(record);
          assert.match(
            await move(record, 'contract'),
            /Contract waits for the customer's signature on this version/u,
            'the first signature counts for the second contract',
          );
          await voidSignature(definition, record, outcome);
          await sign(await request(definition, record, await print(record)));
          assert.equal(await move(record, 'contract'), 'succeeded');
          assert.equal(await stored(record), 1200);
        },
      );
    });
  },
);
