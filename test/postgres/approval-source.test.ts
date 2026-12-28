// postgres-suite: postgres-751 (estimate 150 s)
/**
 * SOURCES-MORE-1 on PostgreSQL: what waits for a yes and what was decided, as
 * rows of a list that Customize makes over record types a company invented. For
 * every person the rows that are theirs to decide are those the approval engine
 * lets them decide, and nobody is told of a request it keeps from them.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  APPROVALS,
  APPROVAL_SOURCES,
  approvalFigureId,
  WAITS_FOR,
} from '../../packages/canonical-model/src/index.js';
import {
  NOTICE,
  NOTICE_SOURCE,
} from '../../packages/canonical-model/src/notice-source.js';
import { SHARED_LIST_QUERY_VERSION } from '../../packages/runtime/src/list-behavior/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import {
  withAmounts,
  type AmountWorld,
  type Asked,
  type Run,
} from '../helpers/approve-by-amount-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { readSourceView } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_approvals_list`;
const CLAIMS = `${NS}:surface.custom_claim_list`;
const NOTICES = `${NS}:surface.custom_notices_list`;
const WAITS = approvalFigureId(`${NS}:entity.custom_claim`);

const DECIDED = `${NS}:surface.custom_decided_approvals_list`;
const listOf = ({ app }: AmountWorld, who: Run, label: string, list = LIST) =>
  who((view) =>
    readSourceView(app.runtime.queryGateway, view, list, label, COMPANY),
  );
const records = ({ rows }: Awaited<ReturnType<typeof listOf>>) =>
  rows.map(({ recordId }) => recordId).sort();
/** What stands beside each claim for this person. */
const beside = ({ app }: AmountWorld, who: Run) =>
  who(async (view) => {
    const { records: rows } = await app.runtime.queryGateway.invoke(
      view as never,
      {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: `${NS}:query.custom_claim_list`,
        arguments: {
          [`${NS}:parameter.custom_claim_list_legal_entity_scope`]: COMPANY,
          includeArchived: false,
          list: {
            cursor: null,
            matchMode: 'substring',
            pageSize: 25,
            relationLabels: [],
            schemaVersion: SHARED_LIST_QUERY_VERSION,
            search: '',
            sort: [],
            engine: [WAITS],
          },
        },
      } as never,
    );
    return new Map(
      rows.map(({ recordId, values }) => [recordId, values[WAITS] ?? null]),
    );
  });

test(
  'what waits for a yes is a list a company makes itself',
  { timeout: 1_800_000 },
  async (t) => {
    await withAmounts('approval-source', false, async (c) => {
      const { lists } = await c.service.targets();
      const ready = Object.values(APPROVAL_SOURCES).flatMap(
        (source) =>
          lists.find(({ surfaceId }) => surfaceId === source)?.ofSource
            ?.ready?.[0]?.patches ?? [],
      );
      assert.equal(
        ready.filter(
          (patch) => (patch as { kind: string }).kind === 'saveListView',
        ).length,
        6,
        'Customize offers no lists of approvals',
      );
      await c.publish([
        ...ready,
        {
          kind: 'saveListView',
          surface: CLAIMS,
          label: 'With approvals',
          columns: [`${NS}:list_column.custom_claim_list_name`, WAITS],
          sort: [],
          filters: [],
        },
      ]);
      const buyer: Run = (work) =>
        c.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=buyer' } },
          work,
        );
      const small = await c.claim('1200');
      const large = await c.claim('12000');
      const note = await c.note('1500');
      const order = await c.order('2', '900');
      for (const asked of [small, large, note, order]) await c.ask(asked);
      const ids = (...asked: Asked[]) =>
        asked.map((one) => one.recordId).sort();
      const { lea, ada } = c.people;

      await t.test(
        'each person has theirs, as the engine lets them decide',
        async () => {
          for (const [name, who] of Object.entries({
            lea,
            ada,
            owner: c.owner,
            buyer,
          })) {
            const decidable = (await c.list(who))
              .filter(({ viewerMayDecide }) => viewerMayDecide)
              .map(({ recordId }) => recordId)
              .sort();
            assert.deepEqual(
              records(await listOf(c, who, 'Mine to decide')),
              decidable,
              name,
            );
          }
          assert.deepEqual(
            records(await listOf(c, lea, 'Mine to decide')),
            ids(small, large, note),
          );
        },
      );

      await t.test('who asked reads their own, and decides none', async () => {
        const mine = await listOf(c, buyer, 'Asked by me');
        assert.deepEqual(records(mine), ids(small, large, note, order));
        assert.ok(
          mine.rows.every(({ values }) => values[APPROVALS.mine] === 'false'),
        );
        assert.equal((await listOf(c, buyer, 'Mine to decide')).total, 0);
      });

      await t.test(
        'a yes moves it on, a no ends it, and both are told',
        async () => {
          const [waits] = await c.waiting(large);
          assert.equal(await c.decide(lea, waits!.id), 'nextStep');
          const second = (await listOf(c, c.owner, 'Mine to decide')).rows.find(
            ({ recordId }) => recordId === large.recordId,
          );
          assert.deepEqual(
            [second?.values[APPROVALS.step], second?.values[APPROVALS.steps]],
            ['2', '2'],
          );
          // She gave the first step: the second is not hers.
          assert.ok(
            !records(await listOf(c, lea, 'Mine to decide')).includes(
              large.recordId,
            ),
          );
          const [no] = await c.waiting(note);
          assert.equal(await c.decide(lea, no!.id, 'DECLINED'), 'decided');
          const told = (await listOf(c, lea, 'All', DECIDED)).rows.find(
            ({ recordId }) => recordId === note.recordId,
          );
          assert.equal(told?.text[APPROVALS.state], 'Sent back');
          assert.ok(told?.text[APPROVALS.reason]);
        },
      );

      await t.test(
        'on a record’s own page: what was decided of it, and how far back',
        async () => {
          const part = (recordId: string) =>
            lea((view) =>
              c.app.runtime.rowsOfRecord(view, {
                sourceId: APPROVAL_SOURCES.decided,
                company: COMPANY,
                entityId: `${NS}:entity.custom_note`,
                recordId,
                most: 10,
              }),
            );
          const told = await part(note.recordId);
          assert.equal(told?.rows.length, 1);
          assert.equal(told.reaches?.days, 1_100);
          assert.equal((await part(small.recordId))?.rows.length, 0);
        },
      );

      await t.test(
        'beside a claim: whose yes it waits for, or nothing',
        async () => {
          const hers = await beside(c, lea);
          assert.equal(hers.get(small.recordId), WAITS_FOR.me);
          const asker = await beside(c, buyer);
          assert.equal(asker.get(small.recordId), WAITS_FOR.others);
          // An Admin may ask for a claim but not decide one, and asked for none:
          // nothing is said, not that nothing waits.
          for (const waits of (await beside(c, ada)).values())
            assert.equal(waits, null);
        },
      );

      await t.test(
        'a company’s rows are those of its records, person by person',
        async () => {
          for (const [name, who] of Object.entries({
            lea,
            ada,
            owner: c.owner,
            buyer,
          })) {
            const one = (id: string, waits: boolean) =>
              `${id} ${waits ? 'waits' : 'decided'}`;
            const byRecord = new Set<string>();
            for (const asked of [small, large, note, order])
              for (const { approvalId, status, lapsed } of await c.history(
                asked,
                who,
              )) {
                byRecord.add(one(approvalId, status === 'PENDING'));
                if (lapsed) byRecord.add(one(approvalId, true));
              }
            const told = [
              ...(await listOf(c, who, 'All that wait')).rows.map(({ rowId }) =>
                one(rowId, true),
              ),
              ...(await listOf(c, who, 'All', DECIDED)).rows.map(({ rowId }) =>
                one(rowId, false),
              ),
            ];
            assert.deepEqual(told.sort(), [...byRecord].sort(), name);
          }
        },
      );

      await t.test(
        'what was decided long ago hides nothing that waits',
        async () => {
          const old = performance.now();
          await c.list(lea);
          t.diagnostic(
            `the worklist alone: ${String(Math.round(performance.now() - old))} ms`,
          );
          // Older than the list goes back: the engine still walks past them.
          await c.pool.query(
            `INSERT INTO platform.record_move_approvals
             SELECT (jsonb_populate_record(a, jsonb_build_object('approval_id', gen_random_uuid(),
                      'requested_at', a.requested_at - interval '2 years', 'decided_at', a.decided_at - interval '2 years'))).*
               FROM platform.record_move_approvals a, generate_series(1, 10000)
              WHERE a.approval_id = (SELECT approval_id FROM platform.record_move_approvals WHERE status = 'DECLINED' LIMIT 1)`,
          );
          await c.pool.query('ANALYZE platform.record_move_approvals');
          const timed = async <T>(what: string, work: () => Promise<T>) => {
            const began = performance.now();
            const answer = await work();
            t.diagnostic(
              `${what}, beside 10,000 old ones: ${String(Math.round(performance.now() - began))} ms`,
            );
            assert.ok(performance.now() - began < 1_000, what);
            return answer;
          };
          assert.ok(
            records(
              await timed('waiting', () => listOf(c, lea, 'Mine to decide')),
            ).includes(small.recordId),
          );
          const decided = await timed('decided', () =>
            listOf(c, lea, 'All', DECIDED),
          );
          await timed('the worklist alone', () => c.list(lea));
          assert.ok(decided.total < 10);
          assert.equal(decided.reaches?.days, 92);
        },
      );

      await t.test('without one list, each in turn', async () => {
        // The manager decides none, so asks for one: it waits, and is theirs.
        const own = await c.claim('1300');
        await c.ask(own, (work) =>
          c.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            work,
          ),
        );
        const { asked } = await oneListAway({
          admin: c.pool,
          gateway: c.app.runtime.queryGateway,
          run: (work) =>
            c.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => work(view as never),
            ),
          company: COMPANY,
        });
        assert.deepEqual(asked, [
          'northstar.approvals:source.decided',
          'northstar.approvals:source.waiting',
          WAITS,
        ]);
      });

      await t.test('a right that is taken away counts at once', async () => {
        assert.ok(
          records(await listOf(c, lea, 'Mine to decide')).includes(
            small.recordId,
          ),
        );
        await c.nowIs('lea', 'Admin');
        assert.ok(
          !records(await listOf(c, lea, 'Mine to decide')).includes(
            small.recordId,
          ),
        );
      });

      const toldTo = async (who: Run) => {
        const told = await listOf(c, who, 'For you', NOTICES);
        assert.ok(
          told.rows.every(
            ({ values }) =>
              values[NOTICE.words] === 'A claim waits for your yes.',
          ),
        );
        return records(told);
      };
      await t.test(
        'a notice tells each person what waits for their yes, and nobody else',
        async () => {
          await c.nowIs('lea', 'Lead');
          // FIND-AND-NOTICE-1: a view of what waits for this person tells them.
          await c.publish([
            {
              kind: 'saveListView',
              surface: CLAIMS,
              label: 'Waits for you',
              columns: [`${NS}:list_column.custom_claim_list_name`],
              sort: [],
              filters: [],
              conditions: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'equal',
                left: { kind: 'engine', schemaVersion: 'v6', valueId: WAITS },
                right: {
                  kind: 'literal',
                  schemaVersion: 'v6',
                  scalar: { kind: 'text', value: WAITS_FOR.me },
                },
              },
              tells: 'A claim waits for your yes.',
            },
          ]);
          const notices = (await c.service.targets()).lists.find(
            ({ surfaceId }) => surfaceId === NOTICE_SOURCE,
          )?.ofSource?.ready?.[0]?.patches;
          assert.ok(
            notices,
            'Customize offers no list of what a person is told',
          );
          await c.publish([...notices]);
          // A change of the application ends what was asked before it.
          const fresh = await c.claim('1250');
          await c.ask(fresh);
          const hers = await beside(c, lea);
          assert.equal(hers.get(fresh.recordId), WAITS_FOR.me);
          assert.deepEqual(
            await toldTo(lea),
            [...hers]
              .flatMap(([id, waits]) => (waits === WAITS_FOR.me ? [id] : []))
              .sort(),
          );
          // Who asked for it, and who neither asks nor decides, is told nothing.
          assert.deepEqual(await toldTo(buyer), []);
          assert.deepEqual(await toldTo(ada), []);
          // Nor is she, once she may decide it no longer.
          await c.nowIs('lea', 'Admin');
          assert.deepEqual(await toldTo(lea), []);
        },
      );

      await t.test(
        'who may neither ask nor decide is told that it is kept',
        async () => {
          const kept = () =>
            c.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              async (view) => [
                ...(await c.app.runtime.queryGateway.previewFigures(
                  view as never,
                  [WAITS],
                  COMPANY,
                )),
              ],
            );
          assert.deepEqual(await kept(), []);
          await c.pool.query(
            `DELETE FROM platform.current_policy_permission_grants g WHERE permission_id = ANY($1)
             AND NOT EXISTS (SELECT FROM platform.current_policy_roles r WHERE r.role_id = g.role_id AND r.role_key LIKE 'staff-business:%')`,
            [
              [
                `${NS}:permission.custom_claim_approve_agree`,
                `${NS}:permission.custom_claim_action_agree`,
              ],
            ],
          );
          assert.deepEqual(await kept(), [WAITS]);
        },
      );
    });
  },
);
