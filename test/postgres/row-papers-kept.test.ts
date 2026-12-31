// postgres-suite: postgres-913 (estimate 120 s)
/**
 * YEAR-SLIPS-1, part C, on PostgreSQL: what would be wrong without a word. A
 * right that goes while papers are made, somebody else making them at the same
 * moment, a word that changes while it is read, a record that does not come
 * back, a field that is no longer in the design, and papers that do not add up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { reportQueryId } from '../../packages/canonical-model/src/declared-report.js';
import { withoutReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import { ROW_PAPERS } from '../../packages/canonical-model/src/row-paper-source.js';
import {
  authoredWith,
  historyRelease,
  NS,
} from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import {
  madeBy,
  papersOf,
  papersWith,
  PAPERS_LIST,
  pdfWords,
  WARDEN,
  wardenDesign,
  YEAR,
} from '../helpers/row-papers-world.js';
import { tableOf } from '../helpers/many-rows.js';
import { readSourceView } from '../helpers/source-lists.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';

const design = wardenDesign({});
/** Two roles a company made: one is not shown a printed field, the other is
 * kept to the rounds that name the person. (A design in which a layout prints
 * records that a role sees only its own of is refused before.) */
const NO_HUT = 'no-hut';
const OWN = 'own-rounds';
const ROUND = `${NS}:entity.custom_round`;
const withKeeper = [
  // Without the part on the page of a warden: a page put together part by part
  // lets no role be kept from a field it shows.
  ...design.all.slice(0, -1),
  {
    kind: 'addLink',
    entity: ROUND,
    target: `${NS}:entity.party`,
    label: 'Keeper',
    required: false,
  },
];
const roles = [
  [
    NO_HUT,
    WARDEN,
    { hiddenFields: [`${NS}:field.custom_warden_hut`] },
  ] as const,
  [
    OWN,
    ROUND,
    { hiddenFields: [], ownBy: `${NS}:relation.custom_round_keeper` },
  ] as const,
].flatMap(([roleKey, entity, kept]) => [
  {
    kind: 'saveStaffRole',
    role: {
      roleKey,
      label: roleKey,
      applicationPermissions: (
        authoredWith(withKeeper).permissions as { permissionId: string }[]
      )
        .map(({ permissionId }) => permissionId)
        .filter((id) => id.includes(':permission.custom_')),
    },
  },
  { kind: 'declareRoleReads', roleKey, entity, ...kept },
]);
const WARDENS = `${NS}:query.custom_warden_list`;

test(
  'papers that would be wrong, or told to the wrong person, are not made',
  { timeout: 900_000 },
  async (t) => {
    await withHistoryWorld(
      async (w) => {
        const { pool, scope, app } = w.f;
        const { tenantId } = app.runtime.identity;
        const warden = (name: string) =>
          w.add('custom_warden', { name, hut: `Hut of ${name}` });
        let ansel = await warden('Ansel');
        let berit = await warden('Berit');
        const round = (hours: string, of: string, steps?: string) =>
          w.add(
            'custom_round',
            {
              name: hours,
              day: '2026-02-03',
              month: '02',
              hours,
              ...(steps && { steps }),
            },
            { warden: of },
          );
        let last = await round('10', ansel.recordId, '1');
        let open = await round('4', berit.recordId);
        const sets = async () =>
          (
            await pool.query<{ n: number }>(
              'SELECT count(*)::int AS n FROM platform.report_paper_sets',
            )
          ).rows[0]!.n;
        const at = papersOf(w, design.report);
        const by = (between: Parameters<typeof papersWith>[1]) =>
          papersOf(
            w,
            design.report,
            YEAR,
            scope,
            papersWith(madeBy(w), between),
          );
        const hut = async (words: string) => {
          ansel = await w.edit('custom_warden', ansel, { hut: words }, 'buyer');
        };
        const beritsHut = async (words: string) => {
          berit = await w.edit('custom_warden', berit, { hut: words }, 'buyer');
        };

        await t.test('a figure nobody knows makes no paper', async () => {
          await assert.rejects(
            at.look(),
            /A figure is not known for “Berit”\. Nothing was made/u,
            'a paper was shown with a figure that is not known',
          );
          open = await w.edit('custom_round', open, { steps: '2' }, 'buyer');
          assert.equal((await at.look()).papers, 2);
        });

        await t.test(
          'a right that is taken away between the reading and the write',
          async () => {
            const seen = await at.look();
            const maker = by({
              beforeKeeping: async () => {
                // Not even one of this person's: the state of all rights counts.
                await pool.query(
                  `UPDATE platform.current_policy_permission_grants SET revoked_at=transaction_timestamp()
                  WHERE tenant_id=$1 AND revoked_at IS NULL AND permission_id=$2
                    AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$3)`,
                  [
                    tenantId,
                    `${NS}:permission.custom_round_archive`,
                    w.principals.buyer,
                  ],
                );
              },
            });
            await assert.rejects(
              maker.make(seen),
              /rights changed while the papers were read\. Nothing was made/u,
              'a set was kept under rights that were gone',
            );
            assert.equal(await sets(), 0);
          },
        );

        await t.test(
          'two people at the same moment: one makes them, the other looks again',
          async () => {
            let meet: () => void = () => undefined;
            const both = new Promise<void>((resolve) => (meet = resolve));
            let here = 0;
            const between = {
              beforeKeeping: async () => {
                here += 1;
                if (here === 2) meet();
                await both;
              },
            };
            await at.make(await at.look());
            const kept = await sets();
            await hut('For a moment');
            const before = await at.look();
            const first = by(between).make(before);
            // The first has read all it needs; then a word changes, and the
            // second person agrees to something else.
            let over = false;
            void first.then(
              () => (over = true),
              () => (over = true),
            );
            while (!here && !over)
              await new Promise((next) => setTimeout(next, 20));
            // One paper each, of another record: neither touches the other's.
            await hut('Hut of Ansel');
            await beritsHut('New hut');
            const other = await at.look('buyer');
            assert.deepEqual([before.words, other.words], [1, 1]);
            assert.notEqual(other.digest, before.digest);
            const second = by(between).make(other, 'buyer');
            const done = await Promise.allSettled([first, second]);
            assert.deepEqual(
              done.map(({ status }) => status).sort(),
              ['fulfilled', 'rejected'],
              'two sets were kept of one moment',
            );
            const no = done.find(({ status }) => status === 'rejected');
            assert.match(
              String((no as PromiseRejectedResult).reason),
              /Somebody made papers of this meanwhile\. Nothing was made\. Look again/u,
            );
            assert.equal(await sets(), kept + 1);
          },
        );

        await t.test(
          'the same yes from two windows at once is one set',
          async () => {
            await hut('Hut of two windows');
            const seen = await at.look();
            const before = await sets();
            let meet: () => void = () => undefined;
            const both = new Promise<void>((resolve) => (meet = resolve));
            let here = 0;
            const between = {
              beforeKeeping: async () => {
                here += 1;
                if (here === 2) meet();
                await both;
              },
            };
            const done = await Promise.all([
              by(between).make(seen),
              by(between).make(seen),
            ]);
            assert.deepEqual(done.map(({ kind }) => kind).sort(), [
              'again',
              'made',
            ]);
            assert.equal(await sets(), before + 1);
          },
        );

        await t.test(
          'a word that changes while the words are read is of one moment, and the yes sees it',
          async () => {
            await hut('Hut before');
            // On another connection, behind the back of whoever reads.
            const { name, row } = await tableOf(pool, ansel.recordId);
            const [column] = Object.entries(row).find(
              ([, value]) => value === 'Hut before',
            )!;
            const change = `UPDATE north_star_module."${name}" SET "${column}"='Hut after' WHERE record_id='${ansel.recordId}'`;
            let changed = false;
            const reading = by({
              invoke: async (queryId, read) => {
                // Between the figures and the words, on another connection.
                if (queryId === WARDENS && !changed) {
                  changed = true;
                  await withoutTriggers(change);
                }
                return read();
              },
            });
            const seen = await reading.look();
            assert.ok(changed);
            const now = await at.look();
            assert.notEqual(
              now.digest,
              seen.digest,
              'the words were read at a later moment than the figures',
            );
            await assert.rejects(
              at.make(seen),
              /Something changed since you looked/u,
            );
            assert.deepEqual(await at.make(now), { kind: 'made' });
          },
        );

        await t.test(
          'a read outside the snapshot in between ends it, and nothing is told',
          async () => {
            const outside = by({
              invoke: async (queryId, read) => {
                if (queryId === WARDENS)
                  await withoutReadSnapshot(() => Promise.resolve());
                return read();
              },
            });
            await assert.rejects(
              outside.look(),
              /changed while the papers were read/u,
              'figures and words of two moments were shown as one',
            );
          },
        );

        await t.test(
          'a record its list does not give back is unread, not empty',
          async () => {
            const short = by({
              invoke: async (queryId, read) => {
                const found = await read();
                return queryId === WARDENS
                  ? {
                      ...found,
                      records: found.records.filter(
                        (one) =>
                          (one as { recordId: string }).recordId !==
                          berit.recordId,
                      ),
                    }
                  : found;
              },
            });
            await assert.rejects(
              short.look(),
              /“Berit” could not be read.*Nothing was made/u,
              'a paper was shown with a gap where a record was not read',
            );
          },
        );

        await t.test('papers that are not the total are not kept', async () => {
          last = await w.edit('custom_round', last, { hours: '11' }, 'buyer');
          const seen = await at.look();
          const before = await sets();
          // The database adds them up again itself.
          await assert.rejects(
            pressWith(seen, (made) => {
              const [one] = made.total as { v: string }[];
              one!.v = '99';
            }),
            /rowPapers\.sum/u,
            'papers were kept that are not the total of their report',
          );
          await assert.rejects(
            pressWith(seen, (made) => {
              (made.papers as { version: number }[])[0]!.version = 9;
            }),
            /rowPapers\.madeMeanwhile/u,
          );
          // Nor on the program's word alone that the report's list is not asked.
          await assert.rejects(
            pressWith(seen, (made) => {
              made.lists = (made.lists as string[]).filter(
                (one) => one !== `${NS}:query.custom_round_list`,
              );
            }),
            /rights changed while the papers were read/u,
            'papers were kept without asking for the list of their report',
          );
          assert.equal(await sets(), before);
          assert.deepEqual(await at.make(seen), { kind: 'made' });
          for (const sql of [
            "UPDATE platform.report_papers SET title='x'",
            'DELETE FROM platform.report_paper_sets',
          ])
            await assert.rejects(pool.query(sql), /immutable/u);
        });

        const read = (actor: 'manager' | 'buyer' = 'manager') =>
          w.as(actor, (view) =>
            readSourceView(
              app.runtime.queryGateway,
              view,
              PAPERS_LIST,
              'All versions',
              scope,
            ),
          );
        const papersIds = async () => [
          ...new Set(
            (await read()).rows.map(({ values }) =>
              String(values[ROW_PAPERS.open]).split('paper=').at(-1)!,
            ),
          ),
        ];
        const print = (
          ids: readonly string[],
          actor: 'manager' | 'buyer' = 'manager',
        ) =>
          w.as(actor, (view) =>
            madeBy(w).print(view, scope, ids, documentDeadline()),
          );

        await t.test(
          'a field that is no longer in the design opens no paper',
          async () => {
            const ids = await papersIds();
            assert.ok(ids.length >= 4);
            assert.match(pdfWords(await print([ids[0]!])), /Hours/u);
            const GONE = `${NS}:field.custom_warden_taken_off`;
            // Nobody hides what is not there, so to ask for it is a yes.
            const asked = await w.as('manager', async (view) =>
              app.runtime.queryGateway.askRests(
                view as never,
                scope,
              )({
                queryIds: [],
                fieldIds: [GONE],
              }),
            );
            assert.ok(asked, 'a right to a field that is gone was refused');
            const rests = (change: string) =>
              withoutTriggers(
                `UPDATE platform.report_paper_sets SET rests=${change}`,
              );
            await rests(
              `jsonb_set(rests,'{fieldIds}',rests->'fieldIds'||'["${GONE}"]')`,
            );
            assert.equal(
              (await read()).total,
              0,
              'its papers are still listed',
            );
            await assert.rejects(
              print([ids[0]!]),
              /no longer in your design/u,
              'a paper opened that shows what is gone from the design',
            );
            await assert.rejects(at.look(), /no longer in your design/u);
            // Put back, it opens again.
            await rests(
              `jsonb_set(rests,'{fieldIds}',(rests->'fieldIds')-'${GONE}')`,
            );
            assert.match(pdfWords(await print([ids[0]!])), /Hours/u);
          },
        );

        await t.test(
          'papers made before that rest on more than this person may see',
          async () => {
            const lists = (change: string) =>
              withoutTriggers(
                `UPDATE platform.report_paper_sets SET lists=${change}`,
              );
            await lists("lists||'{northstar.app:query.nobody_reads}'");
            await assert.rejects(
              at.look(),
              /Something on the papers made before is not shown to you\. Nothing was made/u,
            );
            assert.equal((await read()).total, 0);
            await lists(
              "array_remove(lists,'northstar.app:query.nobody_reads')",
            );
            assert.ok((await read()).total > 0);
          },
        );

        await t.test(
          'a report that counts something else than before says so first',
          async () => {
            assert.equal((await at.look()).countsChanged, false);
            await withoutTriggers(
              `UPDATE platform.report_paper_sets SET counts=jsonb_set(counts,'{least}','{"figure":0}')`,
            );
            const look = await at.look();
            assert.deepEqual([look.countsChanged, look.nothing], [true, false]);
          },
        );

        await t.test(
          'a hidden field, own records only, and a report taken since: no paper',
          async () => {
            const give = await w.rolesFor('buyer');
            const called = (key: string) =>
              pool.query(
                `UPDATE platform.current_policy_roles r SET role_key='staff-business:'||$1||':'||r.role_id::text
                 FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.environment_id,m.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                  AND m.principal_id=$2 AND m.revoked_at IS NULL`,
                [key, w.principals.buyer],
              );
            const taken = async (permissionId: string) => {
              const { rowCount } = await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
      WHERE revoked_at IS NULL AND permission_id=$2
        AND role_id IN (SELECT role_id FROM platform.current_policy_memberships WHERE principal_id=$1 AND revoked_at IS NULL)`,
                [w.principals.buyer, permissionId],
              );
              assert.equal(rowCount, 1, permissionId);
            };
            const [id] = await papersIds();
            const opens = async () => {
              const { total } = await read('buyer');
              const paper = await print([id!], 'buyer').then(
                (bytes) => /Hours/u.test(pdfWords(bytes)),
                (error: unknown) => {
                  assert.match(String(error), /you may not open it/u);
                  return false;
                },
              );
              return { listed: total > 0, paper };
            };
            const none = { listed: false, paper: false };
            // Every right, with no such role: the same person opens it.
            await give({ company: null });
            assert.deepEqual(await opens(), { listed: true, paper: true });
            await called(NO_HUT);
            assert.deepEqual(
              await opens(),
              none,
              'a paper told a field that is hidden from the person',
            );
            await assert.rejects(at.look('buyer'), /not shown to you/u);
            await give({ company: null });
            await called(OWN);
            assert.deepEqual(
              await opens(),
              none,
              'a paper told rounds that are not the person’s own',
            );
            await assert.rejects(
              at.look('buyer'),
              /Error: This report is not here, or you may not open it/u,
            );
            await give({ company: null });
            await taken(reportQueryId(String(design.report.reportId)));
            assert.deepEqual(
              await opens(),
              none,
              'a paper opened after the right to its report was taken',
            );
            await give({ company: null });
            assert.deepEqual(await opens(), { listed: true, paper: true });
            // Who may open files and add none prints, and makes nothing.
            await taken('northstar.documents:permission.upload');
            assert.ok((await at.standing('buyer')).count > 0);
            await assert.rejects(at.look('buyer'), /to add files/u);
            await give({ company: null });
          },
        );

        await t.test(
          'a paper that says nothing is reported prints no name it cannot',
          async () => {
            await w.archive('custom_round', last, 'manager');
            await withoutTriggers(
              "UPDATE platform.report_papers SET title='Ансель'",
            );
            await assert.rejects(
              at.look(),
              /holds the character “А”, which the printed document cannot show/u,
            );
            await withoutTriggers(
              "UPDATE platform.report_papers SET title='Ansel'",
            );
          },
        );

        await t.test('one long look at a time for a person', async () => {
          const seen = await at.look();
          const running = at.look();
          await assert.rejects(
            at.make(seen),
            /You are looking at papers already/u,
          );
          await running;
          const done = await Promise.allSettled([at.look(), at.look()]);
          assert.deepEqual(done.map(({ status }) => status).sort(), [
            'fulfilled',
            'rejected',
          ]);
        });

        await t.test(
          'a press for other papers is told so, and one customer never takes every turn',
          async () => {
            const seen = await at.look();
            // One view each: a turn is taken the moment it is asked for.
            await w.as('manager', async (view) => {
              const making = at.papers.make(view, at.ask, seen);
              // The very same press, and one for the papers of another year.
              assert.deepEqual(await at.papers.make(view, at.ask, seen), {
                kind: 'making',
              });
              await assert.rejects(
                at.papers.make(
                  view,
                  {
                    ...at.ask,
                    parameters: { from: '2025-01-01', through: '2025-12-31' },
                  },
                  seen,
                ),
                /Papers are being made for you by a press before this one/u,
              );
              await making;
            });
            const busy = /Others are looking at papers at this moment/u;
            await w.as('buyer', (buyer) =>
              w.as('manager', async (view) => {
                const two = [
                  at.papers.look(view, at.ask),
                  at.papers.look(buyer, at.ask),
                ];
                const lookAs = (more: Readonly<Record<string, string>>) =>
                  at.papers.look({ ...view, ...more } as typeof view, at.ask);
                const third = lookAs({
                  principalId: '00000000-0000-4000-8000-0000000000aa',
                });
                // Somebody of another customer still gets a turn; that they
                // are nobody here is found out after it.
                const elsewhere = lookAs({
                  tenantId: '00000000-0000-4000-8000-0000000000bb',
                });
                await Promise.all([
                  assert.rejects(third, busy),
                  assert.rejects(
                    elsewhere,
                    (error: unknown) => !busy.test(String(error)),
                  ),
                  Promise.allSettled(two),
                ]);
              }),
            );
          },
        );

        // ---- helpers of this test ------------------------------------------------
        async function withoutTriggers(sql: string) {
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query("SET LOCAL session_replication_role='replica'");
            await client.query(sql);
            await client.query('COMMIT');
          } finally {
            client.release();
          }
        }
        /** The yes with something else put in what it hands to the database. */
        async function pressWith(
          seen: Awaited<ReturnType<typeof at.look>>,
          change: (made: Record<string, unknown>) => void,
        ) {
          const text = JSON.stringify;
          let found: unknown;
          // What is written is one JSON value: it is changed on its way.
          JSON.stringify = ((value: unknown, ...more: []) => {
            if (
              value &&
              typeof value === 'object' &&
              'layoutRevision' in value &&
              'papers' in value
            ) {
              const copy = structuredClone(value) as Record<string, unknown>;
              change(copy);
              return text(copy);
            }
            return text(value, ...more);
          }) as typeof JSON.stringify;
          try {
            await papersOf(w, design.report, YEAR, scope).make(seen);
          } catch (error) {
            found = error;
          } finally {
            JSON.stringify = text;
          }
          // The page says it in words; the test reads what the database said.
          const words = String(found);
          throw new Error(
            /do not add up/u.test(words)
              ? 'rowPapers.sum'
              : /made papers of this meanwhile/u.test(words)
                ? 'rowPapers.madeMeanwhile'
                : words,
          );
        }
      },
      historyRelease([...withKeeper, ...roles]),
    );
  },
);
