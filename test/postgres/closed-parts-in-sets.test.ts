// postgres-suite: postgres-164 (estimate 7 s)
/**
 * OUTSIDE-1-A5, the database alone: a part of a change that is closed when it
 * comes by itself is closed inside a set as well, also where everything that can
 * be opened is open. The twin of the same walk in closed-parts-kept.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  STAFF_KINDS_AFTER_OWN_REVIEW,
  STAFF_KINDS_OPENABLE,
  STAFF_PARTS_OPENABLE,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import {
  closedAlone,
  closedInSets,
  OPEN_IN_A_SET,
  OPENS_BY_NAME,
} from '../helpers/closed-in-sets.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('the database closes inside a set what it closes alone', async (t) => {
  await withEphemeralPostgres('closed-parts-in-sets', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(
        client,
        await loadMigrations(resolve('db/migrations')),
      );
      const [tenant, environment] = [randomUUID(), randomUUID()];
      const admitted = async (change: unknown, channel = 'visualBuilder') =>
        (
          await client.query<{ said: boolean }>(
            'SELECT north_star_internal.staff_change_admitted($1,$2,$3,$4) AS said',
            [tenant, environment, channel, JSON.stringify(change)],
          )
        ).rows[0]!.said;
      const taken = async () => {
        const names: string[] = [];
        for (const { name, change } of closedInSets())
          if (await admitted(change)) names.push(name);
        return names.sort();
      };

      await t.test('with nothing opened', async () => {
        assert.deepEqual(await taken(), Object.keys(OPEN_IN_A_SET).sort());
      });

      // Every row a later yes could write, the kinds that wait among them. The
      // sign-in the rows belong to is not needed for the question.
      await client.query("SET session_replication_role = 'replica'");
      await client.query(
        `INSERT INTO north_star_internal.staff_change_admissions
           (tenant_id,environment_id,change_kind,opened,ruling)
         SELECT $1,$2,unnest($3::text[]),true,'a test opens everything'`,
        [
          tenant,
          environment,
          [
            ...STAFF_KINDS_OPENABLE,
            ...STAFF_KINDS_AFTER_OWN_REVIEW,
            ...STAFF_PARTS_OPENABLE,
          ],
        ],
      );
      await client.query('RESET session_replication_role');

      await t.test('with everything opened', async () => {
        assert.deepEqual(
          await taken(),
          [...Object.keys(OPEN_IN_A_SET), ...Object.keys(OPENS_BY_NAME)].sort(),
          'the database admits a set with a part that is closed alone',
        );
      });

      await t.test('what passes down a tree, alone and in a set', async () => {
        // RECORD-TREE-6: also where the kind it is a part of is open.
        const reads = {
          kind: 'declareRoleReads',
          roleKey: 'warden',
          entity: 'x',
          hiddenFields: [],
          ownBy: 'y',
        };
        const passing = { ...reads, ownUnder: 'z' };
        for (const [change, said] of [
          [reads, true],
          [passing, false],
          [{ kind: 'changeSet', patches: [reads] }, true],
          [{ kind: 'changeSet', patches: [reads, passing] }, false],
        ] as const)
          for (const channel of ['visualBuilder', 'conversationalAi'])
            assert.equal(
              await admitted(change, channel),
              said,
              `${channel} ${JSON.stringify(change)}`,
            );
      });

      await t.test(
        'each new part of a button, beside a new field',
        async () => {
          const field = { kind: 'addField', entity: 'x', label: 'Note' };
          const set = (target: object) => ({
            kind: 'changeSet',
            patches: [field, { kind: 'declareDocumentGeneration', target }],
          });
          assert.equal(await admitted(set({ kind: 'create' })), true);
          for (const [part, target] of Object.entries({
            moreLines: { kind: 'create', moreLines: [{}] },
            only: { kind: 'create', lines: { only: {} } },
            answers: { kind: 'create', lines: { answers: [] } },
            'kind=answers': { kind: 'answers' },
            addresses: { kind: 'create', addresses: [] },
            // OUTSIDE-1-A6.
            files: { kind: 'create', files: {} },
            'kind=files': { kind: 'files' },
            eachCustomer: {
              kind: 'bill',
              lines: { kind: 'relation', eachCustomer: true },
            },
          }))
            for (const channel of ['visualBuilder', 'conversationalAi'])
              assert.equal(
                await admitted(set(target), channel),
                false,
                `a set is admitted with ${part}`,
              );
        },
      );

      // READ-CHANGE-MUST: a kind that needs no yes of its own was let through
      // alone before anybody looked into it. Everything is open here.
      await t.test('each part that is closed, alone', async () => {
        const open: string[] = [];
        for (const { name, change } of closedAlone())
          for (const channel of ['visualBuilder', 'conversationalAi'])
            if (await admitted(change, channel)) open.push(name);
        assert.deepEqual(open, [], 'a closed part is let through alone');
        for (const kind of ['addField', 'requireApproval', 'saveStaffRole'])
          assert.equal(await admitted({ kind, entity: 'x' }), true, kind);
      });

      // The set of a ready form has room for a signature alone, so the walk above
      // is stopped before this function is asked. Here it is asked by itself.
      await t.test('the parts of a work plan at a place', async () => {
        const waits = async (member: object) =>
          (
            await client.query<{ said: boolean }>(
              'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said',
              [
                tenant,
                environment,
                JSON.stringify({ kind: 'changeSet', patches: [member] }),
              ],
            )
          ).rows[0]!.said;
        const guard = (kind: string) => ({
          kind: 'guardMove',
          requires: { kind },
        });
        const set = (part: object) => ({ kind: 'declareBookingSet', ...part });
        assert.equal(
          await waits(guard('planHolds')),
          true,
          'BATCH-303 a plan that has to hold is open in a set',
        );
        for (const part of [{ times: 'change' }, { links: [{}] }])
          assert.equal(
            await waits(set(part)),
            true,
            'BATCH-303 a part of a booking set is open in a set',
          );
        assert.equal(await waits(guard('notBooked')), false);
        assert.equal(await waits(set({ slots: [] })), false);
      });

      // OPEN-MORE-1: closed parts that go with the yes to something else.
      await t.test(
        'a tree on a page, a total from below and the times of a set, and no more',
        async () => {
          const TREE = 'northstar.tree:source.custom_where';
          const part = (...sources: string[]) => ({
            kind: 'placePart',
            part: { entries: sources.map((source) => ({ source })) },
          });
          const first = { kind: 'arrangeParts' };
          const at = (id: string, ...sources: string[]) => ({
            ...part(...sources),
            id,
          });
          const edits = (...all: object[]) => ({
            kind: 'addLayoutRevision',
            edits: all,
          });
          const sum = 'northstar.under:figure.custom_where.custom_cabin';
          const view = (columns: unknown, more: object = {}) => ({
            kind: 'saveListView',
            written: { columns, ...more },
          });
          const column = (columnId: string) => [{ columnId }];
          const set = (choices: object) => ({
            kind: 'declareBookingSet',
            choices,
          });
          const own = 'northstar.history:source.changes';
          for (const [kinds, value, open] of [
            [['declareRecordTree'], edits(part(TREE)), true],
            [
              ['declareRecordTree'],
              edits(first, part(own), { kind: 'move' }, part(TREE)),
              true,
            ],
            [
              ['declareRecordTree'],
              edits(first, at('a', own), at('b', TREE), at('c', TREE)),
              true,
            ],
            // No ID placed twice: the tree would stand where the other part did.
            [
              ['declareRecordTree'],
              edits(first, at('a', own), at('a', TREE)),
              false,
            ],
            [['declareRecordTree'], edits(at('a', TREE), at('a', TREE)), false],
            [[], edits(part(TREE)), false],
            [['declareRecordTree'], edits(part(own)), false],
            [['declareRecordTree'], edits(part(TREE, own)), false],
            [['declareRecordTree'], edits(part(TREE), part(own)), false],
            [['declareRecordTree'], edits(first, part(own)), false],
            [['declareRecordTree'], edits(part(TREE), { kind: 'move' }), false],
            [
              ['declareRecordTree'],
              edits(first, part(TREE), { kind: 'removePart' }),
              false,
            ],
            [
              ['declareRecordTree', 'saveListView'],
              view(column(`${sum}.of.custom_room`), { page: 50 }),
              true,
            ],
            [
              ['declareRecordTree', 'saveListView'],
              view(column(`${sum}.of.cost`)),
              true,
            ],
            [['saveListView'], view(column(`${sum}.hours`)), false],
            [['declareRecordTree'], view(column(`${sum}.hours`)), false],
            ...(
              [
                view(column(`${sum}.cost`)),
                view(column('northstar.time:figure.hours')),
                view(column(`${sum}.hours`), { query: 'x' }),
                view([]),
                view([{}]),
                view('x'),
                { ...view(column(`${sum}.hours`)), totals: ['a'] },
              ] as const
            ).map(
              (value) =>
                [['declareRecordTree', 'saveListView'], value, false] as const,
            ),
            [
              ['fitIn', 'declareBookingSet'],
              set({ times: true, links: [{}] }),
              true,
            ],
            [['declareBookingSet'], set({ times: true }), false],
            [['fitIn'], set({ times: true }), false],
          ] as const)
            assert.equal(
              (
                await client.query<{ open: boolean }>(
                  'SELECT north_star_internal.staff_member_opened($1::text[],$2::jsonb) AS open',
                  [kinds, JSON.stringify(value)],
                )
              ).rows[0]!.open,
              open,
              `OPEN-MORE-1 ${kinds.join()}: ${JSON.stringify(value)}`,
            );
        },
      );
      await t.test('what an action that is there asks for', async () => {
        const said = async (part: object) =>
          (
            await client.query<{ closed: boolean }>(
              'SELECT north_star_internal.staff_member_closed_part($1) AS closed',
              [
                JSON.stringify({
                  kind: 'extendLifecycle',
                  states: [],
                  transitions: [],
                  ...part,
                }),
              ],
            )
          ).rows[0]!.closed;
        assert.equal(await said({}), false);
        assert.equal(
          await said({ asking: [{ action: 'Fire', asks: [] }] }),
          true,
          'CHANGE-ACT what a live action asks for is open',
        );
        assert.equal(
          await said({ transitions: [{ label: 'Fire', mustFill: ['x'] }] }),
          true,
          'CHANGE-ACT that it has to be filled in is open',
        );
        for (const part of [
          { asking: [{ action: 'Fire', asks: [] }] },
          { transitions: [{ label: 'Fire', mustFill: ['x'] }] },
        ])
          assert.equal(
            (
              await client.query<{ said: boolean }>(
                'SELECT north_star_internal.staff_part_waits($1,$2,$3) AS said',
                [
                  tenant,
                  environment,
                  JSON.stringify({
                    kind: 'changeSet',
                    patches: [{ kind: 'extendLifecycle', ...part }],
                  }),
                ],
              )
            ).rows[0]!.said,
            true,
            'CHANGE-ACT what a live action asks for is open in a set',
          );
      });

      await t.test('files that go along, alone', async () => {
        const said = async (target: object) =>
          (
            await client.query<{ closed: boolean }>(
              'SELECT north_star_internal.staff_member_closed_part($1) AS closed',
              [JSON.stringify({ kind: 'declareDocumentGeneration', target })],
            )
          ).rows[0]!.closed;
        assert.equal(await said({ kind: 'create' }), false);
        for (const target of [
          { kind: 'create', files: {} },
          { kind: 'files' },
          { kind: 'files', button: 'x', files: [] },
        ])
          assert.equal(await said(target), true, 'files alone are let through');
      });

      await t.test('TIME-PRICE-1: each of its choices, in a set', async () => {
        const field = { kind: 'addField', entity: 'x', label: 'Note' };
        const plan = (more: object, bindings: object = {}) => ({
          kind: 'addRatePlanVersion',
          ratePlan: { components: [{ kind: 'time', ...more }], bindings },
        });
        const ends = { serviceEnds: { kind: 'allBack' } };
        const bill = (rules: object) => ({
          kind: 'declareDocumentGeneration',
          target: { kind: 'rules', button: 'b', rules },
        });
        const set = (patch: object) => ({
          kind: 'changeSet',
          patches: [field, patch],
        });
        assert.equal(await admitted(set(plan({}))), true);
        assert.equal(await admitted(set({ kind: 'bindRatePlan' })), true);
        for (const [part, patch] of Object.entries({
          blockHours: plan({ blockHours: 4 }),
          'serviceEnds of a plan': plan({}, ends),
          'serviceEnds of its binding': { kind: 'bindRatePlan', ...ends },
          workedOut: bill({ workedOut: [{}] }),
        }))
          for (const channel of ['visualBuilder', 'conversationalAi'])
            assert.equal(
              await admitted(set(patch), channel),
              false,
              `a set is admitted with ${part}`,
            );
      });
    } finally {
      client.release();
    }
  });
});
