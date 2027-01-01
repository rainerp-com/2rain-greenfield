// postgres-suite: postgres-711 (estimate 278 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { runStaffKindsCommand } from '../../apps/api/src/staff-open-kinds.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { CUSTOMIZATION_PATCH_KINDS } from '../../packages/customization/src/patch.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const orders = ns + 'entity.purchase_order';
const NOTE = {
  kind: 'addField',
  entity: ns + 'entity.location',
  field: { type: 'text', label: 'Dock note' },
  screens: 'record',
};
const VIEW = {
  kind: 'saveListView',
  surface: ns + 'surface.location_list',
  label: 'By name',
  columns: [
    ns + 'list_column.location_list_name',
    ns + 'list_column.location_list_code',
  ],
  sort: [
    { column: ns + 'list_column.location_list_name', direction: 'descending' },
  ],
  filters: [],
};
const RULING = "test ruling: the owner's yes, Q1";

/** What is open from the first day (OPEN-MORE-1), written out by hand. */
const FROM_START = [
  'declareChangeHistory',
  'declareLinkLater',
  'declareOtherNames',
  'declareRecordTree',
];
/** And what a review admitted before SIGNIN-KINDS-1, by hand as well. */
const ALONE = {
  visualBuilder: [
    'addField',
    ...FROM_START,
    'requireApproval',
    'saveStaffRole',
  ],
  conversationalAi: [...FROM_START, 'requireApproval', 'saveStaffRole'],
};
/** What the ready forms put in a set. */
const IN_A_SET = [
  'addDateTimeField',
  'addDocumentTemplateRevision',
  'addField',
  'addLineTable',
  'addLink',
  'addRatePlanVersion',
  'addRecordType',
  'addTimeEntries',
  'bindRatePlan',
  'declareBookableResource',
  'declareBookingSlot',
  'declareCustomerLink',
  'declareDocumentGeneration',
  'declareItemFlow',
  'declareJournalCostObject',
  'declareLifecycle',
  'declareLineStock',
  'declareOpenItem',
  'declareOpenItemApplication',
  'declareOpenItemPosting',
  'declareStockCosts',
  'limitBookingStates',
  'requireApproval',
  'setTimeClockRules',
];
const LOGINS = [
  'north_star_runtime',
  'north_star_identity',
  'north_star_activation_verifier',
  'north_star_approval_issuer',
  'north_star_module_runtime',
  'north_star_module_materializer',
  'north_star_workflow_worker',
  'north_star_contact',
];

// SIGNIN-KINDS-1: one list, two walls. Empty, the list changes nothing; the
// installer's command opens one kind for one customer; closing it stops a
// change that was already prepared or approved.
test('which changes may be sent for review is one list that only the installer writes', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const scope = [tenantId, environmentId];
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const one = async <T>(sql: string, values: readonly unknown[] = []) =>
        (await pool.query<{ v: T }>(`SELECT ${sql} AS v`, [...values])).rows[0]!
          .v;
      const drafted = async (change: unknown) => {
        const outcome = await review.drafting.draftStaffPreview(
          change,
          owner,
          await base(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return (outcome as Extract<DraftOutcome, { status: 'drafted' }>)
          .patchId;
      };
      const send = async (patch: string) =>
        review.drafting.requestStaffReview(patch, owner, await base());
      const preparationOf = async (patch: string) =>
        one<string>(
          `(SELECT preparation_id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1)`,
          [patch],
        );
      const terms = (preparation: string) =>
        one<{ candidate: string } | null>(
          `north_star_internal.staff_release_terms($1,$2,$3,'customize')`,
          [...scope, preparation],
        );
      /** What a reviewer would be shown were the stored change another one. */
      const termsFor = async (
        patch: string,
        change: unknown,
        unseated = false,
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role = 'replica'");
          await client.query(
            `UPDATE platform.customization_patches k SET payload=c.bytes, patch_kind=$2::jsonb->>'kind', payload_digest=encode(sha256(c.bytes),'hex')
               FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`,
            [patch, JSON.stringify(change)],
          );
          if (unseated)
            await client.query(
              `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
                 FROM platform.current_policy_roles r
                WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
                  AND r.role_key='staff-owner' AND m.principal_id=$1 AND m.revoked_at IS NULL`,
              [owner.principalId],
            );
          return (
            await client.query<{ v: unknown }>(
              `SELECT north_star_internal.staff_release_terms($1,$2,p.preparation_id,'customize') AS v
                 FROM platform.release_activation_preparations p WHERE p.staff_review_patch_id=$3`,
              [...scope, patch],
            )
          ).rows[0]!.v;
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const command = async (
        mode: 'open-kinds' | 'close-kinds',
        ...kinds: string[]
      ) => {
        let printed = '';
        await runStaffKindsCommand(
          mode,
          realm,
          ['--ruling', RULING, ...kinds],
          () => Promise.resolve(review.databaseUrl('postgres')),
          (text) => (printed += text),
        );
        return printed;
      };

      // 1. Empty after an install, and empty means what was admitted before.
      assert.equal(
        await one<string>(
          '(SELECT count(*) FROM north_star_internal.staff_change_admissions)',
        ),
        '0',
        'an install, a migration or a release opened a change kind',
      );
      for (const channel of ['visualBuilder', 'conversationalAi'] as const) {
        const { rows } = await pool.query<{
          kind: string;
          alone: boolean;
          member: boolean;
        }>(
          `SELECT kind, north_star_internal.staff_change_admitted($1,$2,$3,jsonb_build_object('kind',kind)) AS alone,
                  north_star_internal.staff_change_admitted($1,$2,$3,jsonb_build_object('kind','changeSet','patches',
                    jsonb_build_array(jsonb_build_object('kind','addRecordType'),jsonb_build_object('kind',kind)))) AS member
             FROM unnest($4::text[]) kind`,
          [...scope, channel, [...CUSTOMIZATION_PATCH_KINDS]],
        );
        const names = (pick: 'alone' | 'member') =>
          rows
            .filter((row) => row[pick])
            .map(({ kind }) => kind)
            .sort();
        assert.deepEqual(
          names('alone'),
          ALONE[channel],
          'with nothing opened the database admits other single changes than before',
        );
        assert.deepEqual(
          names('member'),
          IN_A_SET,
          'with nothing opened the database admits other set members than the forms write',
        );
      }
      const member = (value: unknown) =>
        one<boolean>('north_star_internal.staff_form_set_member($1::jsonb)', [
          JSON.stringify(value),
        ]);
      for (const [value, admitted] of [
        [{ kind: 'guardMove', requires: { kind: 'signed' } }, true],
        [{ kind: 'guardMove', requires: { kind: 'notBooked' } }, false],
        [{ kind: 'addDocumentField', type: 'signature' }, true],
        [{ kind: 'addDocumentField', type: 'pdf' }, false],
        [{ kind: 'addBookingSlotTasks', choices: { exchange: {} } }, true],
        [{ kind: 'addBookingSlotTasks', choices: { stock: {} } }, true],
        [{ kind: 'addBookingSlotTasks', choices: { exchange: null } }, false],
        [{ kind: 'addBookingSlotTasks', choices: { period: {} } }, false],
        [{}, false],
      ] as const)
        assert.equal(await member(value), admitted, JSON.stringify(value));
      for (const [value, open] of [
        [{ kind: 'addDocumentField', type: 'pdf' }, true],
        [{ kind: 'addDocumentField', type: 'signature' }, false],
        [{ kind: 'addPopupActionRevision', target: { kind: 'task' } }, true],
        [
          { kind: 'addPopupActionRevision', target: { kind: 'workflowStart' } },
          false,
        ],
        // BUTTON-ACTS-1: a button that starts an engine's act.
        [
          { kind: 'addPopupActionRevision', target: { kind: 'engineAction' } },
          false,
        ],
        // RECORD-PARTS-1: a part of a page that an engine fills.
        [{ kind: 'addLayoutRevision', edits: [{ kind: 'rename' }] }, true],
        [
          { kind: 'addLayoutRevision', edits: [{ kind: 'arrangeParts' }] },
          false,
        ],
        [{ kind: 'addLayoutRevision', edits: [{ kind: 'placePart' }] }, false],
        [{ kind: 'addLayoutRevision', edits: [{ kind: 'removePart' }] }, false],
        [{ kind: 'saveLogicBlock' }, false],
        [{ kind: 'addMetricCard' }, false],
        // By what it holds, not by its name.
        [{ kind: 'retireDocumentTemplate', templateId: 't' }, true],
        [{ kind: 'retireDocumentTemplate', retireCustomerLinks: ['l'] }, false],
        [
          {
            kind: 'declareDocumentGeneration',
            sources: [{ map: [] }, { taxCode: 'gst' }],
          },
          false,
        ],
        [{ kind: 'declareLifecycle', transitions: [] }, true],
        [{ kind: 'declareLifecycle', receiveStock: {} }, false],
      ] as const)
        assert.equal(
          await one<boolean>(
            'north_star_internal.staff_member_opened($1::text[],$2::jsonb)',
            [
              [
                'addDocumentField',
                'addLayoutRevision',
                'addPopupActionRevision',
                'declareDocumentGeneration',
                'declareLifecycle',
                'retireDocumentTemplate',
                'saveLogicBlock',
              ],
              JSON.stringify(value),
            ],
          ),
          open,
          'what the owner keeps closed: ' + JSON.stringify(value),
        );
      for (const patches of [[], null, [{ kind: 'changeSet', patches: [] }]])
        assert.equal(
          await one<boolean>(
            `north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3::jsonb)`,
            [...scope, JSON.stringify({ kind: 'changeSet', patches })],
          ),
          false,
        );

      // 2. Nobody but the installer reads or writes the table.
      const { rows: rights } = await pool.query<{ login: string }>(
        `SELECT login FROM unnest($1::text[]) login
          WHERE has_table_privilege(login,'north_star_internal.staff_change_admissions','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')`,
        [LOGINS],
      );
      assert.deepEqual(rights, [], 'a service login holds the list');
      assert.equal(
        await one<boolean>(
          `(SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='north_star_internal.staff_change_admissions'::regclass)`,
        ),
        true,
      );
      const write = `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,ruling)
         VALUES($1,$2,$3,true,$4)`;
      for (const login of [review.runtime, review.verifier])
        await assert.rejects(
          login.query(write, [...scope, 'saveListView', RULING]),
          /permission denied/u,
          'a service login opened a change kind',
        );
      for (const [login, reader] of [
        ['north_star_runtime', false],
        ['north_star_identity', false],
        ['north_star_activation_verifier', true],
      ] as const)
        assert.equal(
          await one<boolean>(
            `has_function_privilege($1,'platform.staff_worker_open_kinds(uuid,uuid)','EXECUTE')`,
            [login],
          ),
          reader,
        );
      await assert.rejects(
        review.runtime.query(
          'SELECT platform.staff_review_open_kinds($1,$2,$3)',
          [...scope, digest('nobody')],
        ),
        /STAFF_REVIEW_SESSION_REQUIRED/u,
      );
      await assert.rejects(
        pool.query(write, [...scope, 'addPostingRule', RULING]),
        /STAFF_KIND_STAYS_CLOSED/u,
        'a kind the owner keeps closed was opened past the command',
      );
      await assert.rejects(
        pool.query(write, [...scope, 'saveListView', '  yes   ']),
        /staff_change_admission_ruling/u,
      );

      // An edit that needs an approval in a stage of the type is a live
      // approval too: a new action on it asks for the owner seat.
      const asked = await pool.connect();
      try {
        await asked.query('BEGIN');
        await asked.query(`
          CREATE OR REPLACE FUNCTION platform.document_app(t uuid,e uuid,release_key uuid DEFAULT NULL)
          RETURNS jsonb LANGUAGE sql AS $$ SELECT '{
            "stateMachines":[{"entity":{"targetId":"quote"},"states":[{"stateId":"sent"}],"transitions":[{}]},
              {"entity":{"targetId":"visit"},"states":[{"stateId":"open"}],"transitions":[{}]}],
            "operations":[{},{"changeApproval":{"whileIn":[{"targetId":"sent"}]}}]}'::jsonb $$`);
        for (const [entity, kept] of [
          ['quote', false],
          ['visit', true],
        ])
          assert.equal(
            (
              await asked.query<{ kept: boolean }>(
                'SELECT north_star_internal.staff_approvals_kept($1,$2,NULL,$3,$4) AS kept',
                [
                  tenantId,
                  environmentId,
                  JSON.stringify({ kind: 'extendLifecycle', entity }),
                  randomUUID(),
                ],
              )
            ).rows[0]!.kept,
            kept,
            'a new stage gets round an approval of edits',
          );
      } finally {
        await asked.query('ROLLBACK');
        asked.release();
      }

      // 3. Closed: refused at the press, and by the worker when a request row
      // is made by hand through the ERP's own login.
      const view = await drafted(VIEW);
      await assert.rejects(
        send(view),
        { code: 'CUSTOMIZE_CHANGE_NOT_FOUND' },
        'a kind that is not open was sent for review',
      );
      const byHand = async () => {
        const at = await base();
        const client = await review.runtime.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)`,
            [...scope, owner.principalId],
          );
          await client.query(
            'SELECT platform.staff_request_customize_review($1,$2,$3,$4,$5,$6,$7)',
            [
              ...scope,
              digest(handle),
              view,
              at.pointerId,
              at.releaseId,
              at.fence,
            ],
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      await byHand();
      assert.equal(
        await one<string>(
          `(SELECT north_star_internal.staff_review_refusal($1,$2,r,NULL,NULL,false) FROM platform.staff_customize_review_requests r WHERE r.patch_id=$3)`,
          [...scope, view],
        ),
        'KIND_NOT_ADMITTED',
        'the database would prepare a kind that is not open',
      );
      assert.deepEqual(
        (await review.prepareRequested()).map(({ code }) => code),
        ['KIND_NOT_ADMITTED'],
        'the worker prepared a kind that is not open',
      );

      // A change WITH prepared storage: the database looks at its kind too.
      const note = await drafted(NOTE);
      await send(note);
      assert.deepEqual(
        (await review.prepareRequested()).map(({ status }) => status),
        ['PREPARED'],
      );
      assert.ok(await termsFor(note, NOTE), 'a field with storage is shown');
      const set = (...patches: unknown[]) => ({ kind: 'changeSet', patches });
      const role = { kind: 'saveStaffRole', role: {} };
      for (const other of [
        { kind: 'addChoice' },
        { kind: 'addDerivedValue' },
        set(NOTE, { kind: 'addChoice' }),
        set(NOTE, role),
        set(),
      ])
        assert.equal(
          await termsFor(note, other),
          null,
          'a change with storage whose kind is not on the list is reviewable: ' +
            JSON.stringify(other),
        );
      assert.ok(await termsFor(note, set(NOTE)));

      // Inside a set, loosening a live approval needs the owner seat.
      const on = {
        kind: 'requireApproval',
        entity: orders,
        action: 'Release order',
      };
      const approver = { kind: 'role', roleKey: 'order-desk' };
      for (const [change, seated, unseated] of [
        [on, true, true],
        [{ ...on, required: false }, true, false],
        [{ ...on, approver }, true, false],
        [{ ...on, whileIn: ['Draft'] }, false, false],
        // A type the set itself makes has no approval to loosen.
        [{ ...on, entity: ns + 'entity.custom_new', approver }, true, true],
      ] as const) {
        assert.equal(
          !!(await termsFor(note, set(NOTE, change))),
          seated,
          'the owner: ' + JSON.stringify(change),
        );
        assert.equal(
          !!(await termsFor(note, set(NOTE, change), true)),
          unseated,
          'a set loosens a live approval without the owner seat: ' +
            JSON.stringify(change),
        );
      }
      assert.equal(
        await review.drafting.withdrawStaffReview(note, owner),
        true,
      );

      // 4. The installer opens one kind, for this customer, by name.
      assert.match(
        await command('open-kinds', 'saveListView'),
        /^Opened for staff review at \S+, by the ruling "test ruling: the owner's yes, Q1" \(typed, not verified\), database login postgres:\n {2}saveListView: .+\nOpen now, beside what the ready forms send: declareChangeHistory, declareLinkLater, declareOtherNames, declareRecordTree, saveListView\n$/u,
      );
      assert.match(
        await command('open-kinds', 'saveListView'),
        /^Nothing changed/u,
      );
      assert.deepEqual(
        (
          await pool.query(
            'SELECT change_kind,opened,ruling,opened_by FROM north_star_internal.staff_change_admissions',
          )
        ).rows,
        [
          {
            change_kind: 'saveListView',
            opened: true,
            ruling: RULING,
            opened_by: 'postgres',
          },
        ],
        'the table does not say which login opened the kind',
      );
      await assert.rejects(
        pool.query('DELETE FROM north_star_internal.staff_change_admissions'),
      );
      for (const elsewhere of [
        [randomUUID(), environmentId],
        [tenantId, randomUUID()],
      ])
        assert.equal(
          await one<boolean>(
            `north_star_internal.staff_change_opened($1,$2,'{"kind":"saveListView"}')`,
            elsewhere,
          ),
          false,
          'a kind opened for one customer is open for another',
        );

      // Some of each: an opened kind beside one only the forms may write.
      for (const [change, admitted] of [
        [set(VIEW), true],
        [set(NOTE), true],
        [set(VIEW, NOTE), false],
        [set(VIEW, { kind: 'declareCustomerLink' }), false],
        [set(VIEW, { kind: 'declareOpenItemPosting' }), false],
      ] as const)
        assert.equal(
          await one<boolean>(
            `north_star_internal.staff_change_admitted($1,$2,'visualBuilder',$3::jsonb)`,
            [...scope, JSON.stringify(change)],
          ),
          admitted,
          'a set that mixes an opened kind with a form kind: ' +
            JSON.stringify(change),
        );

      await send(view);
      const [ready] = await review.prepareRequested();
      assert.equal(ready?.status, 'PREPARED', JSON.stringify(ready));
      const preparation = await preparationOf(view);
      const shown = await terms(preparation);
      assert.ok(shown, 'an opened kind without storage is not shown');
      for (const other of [
        { kind: 'addMetricCard' },
        set(VIEW, { kind: 'addMetricCard' }),
        set(VIEW, role),
      ])
        assert.equal(
          await termsFor(view, other),
          null,
          'a set with a member that is not open is reviewable: ' +
            JSON.stringify(other),
        );

      // Closed after it was prepared: gone from Decisions; closed after it
      // was approved: it does not go live.
      assert.match(
        await command('close-kinds', 'saveListView'),
        /Open now, beside what the ready forms send: declareChangeHistory, declareLinkLater, declareOtherNames, declareRecordTree\n$/u,
      );
      assert.equal(
        await terms(preparation),
        null,
        'a prepared change is still reviewable after its kind was closed',
      );
      await command('open-kinds', 'saveListView');
      await review.approve(preparation as never, owner.principalId);
      await command('close-kinds', 'saveListView');
      const stopped = await review.activations();
      assert.notEqual(
        (await base()).releaseId,
        shown.candidate,
        'an approved change went live after its kind was closed',
      );
      assert.match(JSON.stringify(stopped), /closed for staff review/u);
      await command('open-kinds', 'saveListView');
      const outcomes = await review.activations();
      assert.equal(
        (await base()).releaseId,
        shown.candidate,
        'the opened kind did not go live: ' + JSON.stringify(outcomes),
      );
    },
    { drafts: true },
  );
});
