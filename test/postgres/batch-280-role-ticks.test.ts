// postgres-suite: postgres-781 (estimate 20 s)
/**
 * BATCH-280: ROLE-PDF-1, ONE-SHOP-ROLE-1, READ-LINK-90-1 and SOLE-GIVER-1 on
 * one text. Each tick waits for the yes of its own name whatever the other one
 * has, the database and the worker say the same, and a role that holds a tick
 * beside "Correct time" is more than that right.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  roleChoiceGrants,
  SHARED_NAMES_PERMISSION_ID,
  type RoleChoice,
} from '../../packages/canonical-model/src/index.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { soleGiverApplication } from '../helpers/sole-giver-fixture.js';
import { CORRECT_PERMISSION } from '../helpers/time-corrections-fixture.js';
import { VISIT } from '../helpers/time-billing-fixture.js';

const role = (...choices: RoleChoice[]) => ({
  kind: 'saveStaffRole',
  role: { choices },
});
const person = {
  kind: 'declareResultMark',
  person: 'northstar.app:relation.custom_shop_manager',
};
const set = (...patches: object[]) => ({ kind: 'changeSet', patches });

test('two ticks, each with a yes of its own', async (t) => {
  await withEphemeralPostgres('batch-280-role-ticks', async ({ pool }) => {
    const installer = await pool.connect();
    try {
      await runMigrations(
        installer,
        await loadMigrations(resolve('db/migrations')),
      );
    } finally {
      installer.release();
    }

    await t.test('the database and the worker wait for the same', async () => {
      const waits = async (change: object, opened: readonly string[]) => {
        const scope = [randomUUID(), randomUUID()];
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          // As if each were open one day: only what is asked matters here.
          await client.query("SET LOCAL session_replication_role='replica'");
          await client.query(
            `INSERT INTO north_star_internal.staff_change_admissions(tenant_id,environment_id,change_kind,opened,opened_by,ruling)
               SELECT $1,$2,n,true,session_user,'test ruling: the owner on this one' FROM unnest($3::text[]) n`,
            [...scope, opened],
          );
          const { rows } = await client.query<{ waits: boolean }>(
            'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS waits',
            [...scope, JSON.stringify(change)],
          );
          assert.equal(
            partWaits(change, openedKinds(opened)),
            rows[0]!.waits,
            `the worker and the database differ: ${JSON.stringify(change)} with ${opened.join()}`,
          );
          return rows[0]!.waits;
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const papers = role('makePapers');
      const own = role('ownResult');
      const both = role('makePapers', 'ownResult');
      for (const [change, opened, expected] of [
        [papers, ['roleChoices'], true],
        [own, ['roleChoices'], true],
        [both, ['roleChoices'], true],
        [papers, ['roleChoices', 'rolePapers'], false],
        [own, ['roleChoices', 'rolePapers'], true],
        [both, ['roleChoices', 'rolePapers'], true],
        [papers, ['roleChoices', 'ownResult'], true],
        [own, ['roleChoices', 'ownResult'], false],
        [both, ['roleChoices', 'ownResult'], true],
        [both, ['roleChoices', 'ownResult', 'rolePapers'], false],
        [both, ['ownResult', 'rolePapers'], true],
        [role('items'), ['roleChoices'], false],
        // The link that says whose shop it is, alone and in a set.
        [person, ['rolePapers'], true],
        [set(person), ['roleChoices', 'rolePapers'], true],
        [set(person), ['ownResult'], false],
        // No name opens a link that is readable for days.
        [
          set({
            kind: 'declareCustomerLink',
            maximumLifetimeHours: 8,
            readableDays: 90,
          }),
          ['roleChoices', 'ownResult', 'rolePapers', 'declareCustomerLink'],
          true,
        ],
        [
          set({ kind: 'declareCustomerLink', maximumLifetimeHours: 8 }),
          [],
          false,
        ],
        // LINES-MOVE-1, STAGE-BILLS-1 and RENT-STOPS-1 keep their rows.
        [
          set({
            kind: 'declareDocumentGeneration',
            steps: [{ kind: 'moveLines' }],
          }),
          ['roleChoices', 'ownResult', 'rolePapers'],
          true,
        ],
        [
          set({
            kind: 'declareDocumentGeneration',
            steps: [{ kind: 'rules' }],
          }),
          ['roleChoices', 'ownResult', 'rolePapers'],
          true,
        ],
        [
          set({ kind: 'addBookingSlotTasks', tasks: [{ moments: {} }] }),
          ['roleChoices', 'ownResult', 'rolePapers'],
          true,
        ],
      ] as const)
        assert.equal(
          await waits(change, opened),
          expected,
          `${JSON.stringify(change)} with ${opened.join()}`,
        );
    });

    await t.test(
      'beside “Correct time” a tick or the shared names are a grant more, so nobody gives themself such a role',
      async () => {
        const definition = normalizeApplicationPackage(
          soleGiverApplication().authored as never,
        ) as unknown as {
          permissions: { action: string; permissionId: string }[];
        };
        const right = CORRECT_PERMISSION(VISIT);
        const reads = definition.permissions
          .filter(({ action }) => action === 'read')
          .map(({ permissionId }) => permissionId);
        const allowed = (
          await pool.query<{ allowed: [string, string][] }>(
            'SELECT north_star_internal.staff_selected_grants($1,north_star_internal.staff_time_rights($1),false) AS allowed',
            [JSON.stringify(definition)],
          )
        ).rows[0]!.allowed.map((pair) => pair.join(' '));
        assert.ok(allowed.some((pair) => pair.startsWith(right)));
        for (const choices of [
          ['makePapers'],
          ['ownResult'],
          ['makePapers', 'ownResult'],
        ] as const) {
          const chosen = {
            applicationPermissions: [right, ...reads],
            choices,
          };
          const { grants } = (
            await pool.query<{ grants: [string, string][] }>(
              'SELECT north_star_internal.staff_choice_grants($1,$2) AS grants',
              [JSON.stringify(definition), JSON.stringify(chosen)],
            )
          ).rows[0]!;
          assert.deepEqual(
            grants,
            roleChoiceGrants(definition as never, chosen as never),
          );
          const own = grants.filter(([id]) => id.endsWith('.own_result_read'));
          const papers = grants.filter(([id]) =>
            id.includes(':permission.document_paper_'),
          );
          assert.equal(
            own.length,
            choices.includes('ownResult' as never) ? 1 : 0,
          );
          assert.equal(
            papers.length > 0,
            choices.includes('makePapers' as never),
          );
          for (const pair of grants)
            assert.ok(
              !allowed.includes(pair.join(' ')),
              `${pair.join(' ')} counts as the right to correct time`,
            );
        }
        assert.ok(
          !allowed.some((pair) => pair.startsWith(SHARED_NAMES_PERMISSION_ID)),
        );
      },
    );
  });
});
