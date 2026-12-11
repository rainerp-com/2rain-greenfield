// postgres-suite: postgres-64 (estimate 200 s)
/**
 * BOM-3a on PostgreSQL (`docs/design-notes/BOM-PLANNING.md` §4; design read
 * amendments 8-10): a parts list built through Customize, its lines able to
 * name another parts list.
 *
 * - A list never contains itself (I4): a self line, two lists that would
 *   name each other, a longer loop, on every channel that creates a line, a
 *   restored line and a restored list, each refused by name with the path.
 * - Two people adding A→B and B→A at the same moment: exactly one commits
 *   (the structure type's advisory key serializes the check).
 * - The explosion multiplies exactly down every level and rounds once (I2),
 *   stays in the list's company (I3), and refuses (never loops, skips or
 *   truncates) a stored cycle, an archived sub-list, more than eight levels
 *   (I5, I6). Random graphs equal the O1 oracle; random edge writes equal O2.
 *
 * A parts list is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  StructureRefusal,
  type StructureRow,
} from '../../packages/canonical-model/src/structure.js';
import {
  explodeStructure,
  structureComponents,
} from '../../packages/postgres-provider/src/structure-read.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  Fraction,
  oracleExplode,
  oracleReaches,
  randomDag,
  seeded,
  type OracleList,
} from '../helpers/bom-oracle.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  CHILD,
  LINES,
  LIST,
  PARENT,
  QTY,
  fld,
} from '../helpers/structure-fixture.js';
import {
  prepareStructureWorld,
  refusalOf,
} from '../helpers/structure-world.js';

type World = Awaited<ReturnType<typeof prepareStructureWorld>>;

const explode = (
  w: World,
  recordId: string,
  quantity = '1',
  company = COMPANY,
) =>
  w.asRuntime((client) =>
    explodeStructure(client, w.storage, w.binding, {
      recordId,
      company,
      quantity,
    }),
  );
const refusedRead = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return 'read';
  } catch (error) {
    assert.ok(error instanceof StructureRefusal, String(error));
    return `${error.code}: ${error.message}`;
  }
};
const shape = (rows: readonly StructureRow[]) =>
  rows.map((r) => [r.level, r.listId, r.childId, r.extended]);

test(
  'BOM-3a: lines can contain another list, and a list never contains itself',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres('structure', async ({ connection, pool }) => {
      const w = await prepareStructureWorld(connection, pool, 'structure');
      try {
        // Frame = 2 Sub-frame + 4 (plain); Sub-frame (makes 3) = 3 (plain) + 1 Bracket;
        // Bracket = 2 (plain).
        const frame = await w.list('Frame');
        const sub = await w.list('Sub-frame', '3');
        const bracket = await w.list('Bracket');
        await w.line(frame, '2', { child: sub });
        await w.line(frame, '4');
        await w.line(sub, '3');
        await w.line(sub, '1', { child: bracket });
        await w.line(bracket, '2');

        await t.test(
          'the active release carries the binding on the lines create',
          () => {
            assert.equal(w.binding.entity, LIST);
            assert.equal(w.binding.lineEntity, LINES);
            assert.equal(w.binding.child, CHILD);
          },
        );

        await t.test('a list cannot contain itself', async () => {
          assert.equal(
            await refusalOf(w.addLine(frame, '1', { child: frame })),
            'STRUCTURE_CYCLE: Frame cannot contain itself.',
          );
        });

        await t.test(
          'two lists cannot name each other, on any channel that creates a line',
          async () => {
            for (const channel of ['UI', 'AGENT', 'IMPORT', 'API'] as const)
              assert.equal(
                await refusalOf(w.addLine(sub, '1', { child: frame, channel })),
                'STRUCTURE_CYCLE: Sub-frame cannot contain Frame: Frame already contains Sub-frame (Frame → Sub-frame).',
                channel,
              );
          },
        );

        await t.test('a longer loop is refused, naming the path', async () => {
          assert.equal(
            await refusalOf(w.addLine(bracket, '1', { child: frame })),
            'STRUCTURE_CYCLE: Bracket cannot contain Frame: Frame already contains Bracket (Frame → Sub-frame → Bracket).',
          );
        });

        await t.test(
          'two items whose lists name each other are refused by name',
          async () => {
            // Frame's list holds the item Sub-frame; Sub-frame's list holds
            // the item Frame. No Sub-list link anywhere.
            const frameItem = await w.item('BOM-FR', 'Frame item');
            const subItem = await w.item('BOM-SF', 'Sub-frame item');
            const frameList = await w.list('Frame build', undefined, {
              item: frameItem,
            });
            const subList = await w.list('Sub-frame build', undefined, {
              item: subItem,
            });
            await w.line(frameList, '2', { item: subItem });
            assert.equal(
              await refusalOf(w.addLine(subList, '1', { item: frameItem })),
              'STRUCTURE_CYCLE: Sub-frame build cannot contain Frame build: Frame build already contains Sub-frame build (Frame build → Sub-frame build).',
            );
            // An item no list makes names nothing.
            const plain = await w.item('BOM-BOLT', 'Bolt');
            await w.line(subList, '4', { item: plain });
          },
        );

        await t.test(
          'the explosion multiplies down every level and rounds once',
          async () => {
            const rows = await explode(w, frame, '5');
            // Sub-frame makes 3: its lines are per 3. 5 × 2 ÷ 3 × 3 = 10 exactly.
            assert.deepEqual(
              shape(rows).sort(),
              [
                [1, frame, null, '20'],
                [1, frame, sub, '10'],
                [2, sub, null, '10'],
                [2, sub, bracket, '3.3333333'],
                [3, bracket, null, '6.6666667'],
              ].sort(),
            );
            const leaf = rows.find((r) => r.listId === bracket)!;
            assert.deepEqual(
              new Fraction(
                BigInt(leaf.exact.numerator),
                BigInt(leaf.exact.denominator),
              ),
              new Fraction(20n, 3n),
              'carried exact, never rounded per level',
            );
            const one = await w.asRuntime((client) =>
              structureComponents(client, w.storage, w.binding, {
                recordId: frame,
                company: COMPANY,
              }),
            );
            assert.deepEqual(
              shape(one).sort(),
              [
                [1, frame, null, '4'],
                [1, frame, sub, '2'],
              ].sort(),
            );
          },
        );

        await t.test(
          'a restored line that would close a loop is refused',
          async () => {
            // P → Q; archive that line; Q → P is now fine; restoring the
            // archived P → Q line would close the loop.
            const p = await w.list('P');
            const q = await w.list('Q');
            const pq = await w.line(p, '1', { child: q });
            w.succeeded(
              await w.invoke('custom_parts_list_lines_archive', {
                recordId: pq,
                expectedRevision: await w.revision(LINES, pq),
              }),
            );
            await w.line(q, '1', { child: p });
            assert.equal(
              await refusalOf(
                w.invoke('custom_parts_list_lines_restore', {
                  recordId: pq,
                  expectedRevision: await w.revision(LINES, pq),
                }),
              ),
              'STRUCTURE_CYCLE: P cannot contain Q: Q already contains P (Q → P).',
            );
          },
        );

        await t.test(
          'a restored list that would close a loop is refused',
          async () => {
            // X → Y → Z with Y archived (a state the restrict rule keeps
            // operations from reaching, set directly); Z → X is then fine;
            // restoring Y would close X → Y → Z → X.
            const x = await w.list('X');
            const y = await w.list('Y');
            const z = await w.list('Z');
            await w.line(x, '1', { child: y });
            await w.line(y, '1', { child: z });
            await w.archiveRow(LIST, y);
            await w.line(z, '1', { child: x });
            assert.equal(
              await refusalOf(
                w.invoke('custom_parts_list_restore', {
                  recordId: y,
                  expectedRevision: await w.revision(LIST, y),
                }),
              ),
              'STRUCTURE_CYCLE: Y cannot contain Z: Z already contains Y (Z → X → Y).',
            );
          },
        );

        await t.test(
          'two people adding A→B and B→A at the same moment (a new line and a restored one): exactly one commits',
          async () => {
            const a = await w.list('A');
            const b = await w.list('B');
            // B → A, archived; restoring it races a new A → B line. (Two
            // creates in one company already queue on the company before
            // the check; a restore takes another road, so only the
            // structure key orders the pair.)
            const ba0 = await w.line(b, '1', { child: a });
            w.succeeded(
              await w.invoke('custom_parts_list_lines_archive', {
                recordId: ba0,
                expectedRevision: await w.revision(LINES, ba0),
              }),
            );
            const restoreInput = {
              recordId: ba0,
              expectedRevision: await w.revision(LINES, ba0),
            };
            // The barrier: hold the lines table so both writes pass their
            // check (or wait for the key) before either can write.
            const holder = await pool.connect();
            try {
              await holder.query('BEGIN');
              await holder.query(
                `LOCK TABLE ${w.table(LINES)} IN SHARE ROW EXCLUSIVE MODE`,
              );
              const settle = (p: Promise<{ outcome: string }>) =>
                p.then(
                  (r) => r.outcome,
                  (e: { code?: string }) => String(e.code),
                );
              // Blocked writers other than this test's own connection.
              const blocked = async (count: number) => {
                let waiting = 0;
                for (
                  let attempt = 0;
                  attempt < 600 && waiting < count;
                  attempt += 1
                ) {
                  await new Promise((resolve) => setTimeout(resolve, 50));
                  waiting = (
                    await pool.query<{ n: number }>(
                      `SELECT count(*)::int AS n FROM pg_locks
                        WHERE NOT granted AND pid <> pg_backend_pid()`,
                    )
                  ).rows[0]!.n;
                }
                return waiting;
              };
              // The restore first, so the order is fixed: it has checked
              // and waits to write when the new line starts its check.
              const ba = settle(
                w.invoke('custom_parts_list_lines_restore', restoreInput),
              );
              assert.equal(await blocked(1), 1, 'the restore is waiting');
              const ab = settle(w.addLine(a, '1', { child: b }));
              const waiting = await blocked(2);
              assert.equal(waiting, 2, 'both writes reached the barrier');
              await holder.query('COMMIT');
              const results = await Promise.all([ab, ba]);
              assert.deepEqual([...results].sort(), [
                'STRUCTURE_CYCLE',
                'succeeded',
              ]);
            } finally {
              holder.release();
            }
          },
        );

        await t.test(
          "the explosion stays in the list's company: another company's list with the same ID is never counted",
          async () => {
            const other = randomUUID();
            w.succeeded(
              await w.invoke('legal_entity_create', {
                recordId: other,
                values: {
                  'northstar.app:field.legal_entity_code': 'BOM-B',
                  'northstar.app:field.legal_entity_name': 'Second company',
                  'northstar.app:field.legal_entity_is_default': false,
                  'northstar.app:field.legal_entity_status':
                    'northstar.app:option.legal_entity_status_active',
                },
              }),
            );
            // Company B keeps its own Sub-frame under the same record ID,
            // with lines of its own.
            await w.list('B sub-frame', '1', { company: other, recordId: sub });
            await w.line(sub, '7', { company: other });
            await w.line(sub, '9', { company: other });
            const rows = await explode(w, frame, '5');
            assert.equal(rows.length, 5, JSON.stringify(shape(rows)));
            assert.ok(rows.every((r) => !['35', '45'].includes(r.extended)));
          },
        );

        await t.test(
          'an archived sub-list met on the way refuses by name, never skipped',
          async () => {
            const top = await w.list('Top');
            const mid = await w.list('Mid');
            await w.line(top, '1', { child: mid });
            await w.line(mid, '2');
            await w.archiveRow(LIST, mid);
            assert.equal(
              await refusedRead(explode(w, top)),
              'STRUCTURE_UNAVAILABLE: A line of Top names a list that is archived or not available.',
            );
          },
        );

        await t.test(
          'a loop that reached storage is refused by name on read, never looped',
          async () => {
            const c1 = await w.list('C1');
            const c2 = await w.list('C2');
            await w.line(c1, '1', { child: c2 });
            const back = await w.line(c2, '1');
            // Bypass the guard: repoint the plain line at C1 in storage.
            await pool.query(
              `UPDATE ${w.table(LINES)} SET ${w.relation(CHILD)} = $1
                WHERE record_id = $2`,
              [c1, back],
            );
            assert.equal(
              await refusedRead(explode(w, c1)),
              'STRUCTURE_CYCLE: C1 contains itself through C1 → C2 → C1; remove one of those lines.',
            );
          },
        );

        await t.test('eight levels open; a ninth refuses by name', async () => {
          const chain: string[] = [];
          for (let i = 0; i < 9; i += 1) chain.push(await w.list(`D${i}`));
          for (let i = 0; i < 8; i += 1)
            await w.line(chain[i]!, '1', { child: chain[i + 1]! });
          await w.line(chain[8]!, '1');
          const eight = await explode(w, chain[1]!);
          assert.equal(Math.max(...eight.map((r) => r.level)), 8);
          assert.equal(
            await refusedRead(explode(w, chain[0]!)),
            'STRUCTURE_TOO_DEEP: D0 has more than 8 levels of lists inside lists.',
          );
        });

        await t.test(
          'O2: random edge writes are refused exactly when the oracle says they close a loop',
          async () => {
            const random = seeded(3);
            const ids: string[] = [];
            for (let i = 0; i < 7; i += 1) ids.push(await w.list(`R${i}`));
            const graph = new Map<string, OracleList>(
              ids.map((id) => [id, { id, lines: [] }]),
            );
            for (let k = 0; k < 30; k += 1) {
              const from = ids[Math.floor(random() * ids.length)]!;
              const to = ids[Math.floor(random() * ids.length)]!;
              const closes = oracleReaches(graph, to, from);
              const result = await refusalOf(
                w.addLine(from, '1', { child: to }),
              );
              assert.equal(
                result.startsWith('succeeded'),
                !closes,
                `${from} → ${to}: ${result}`,
              );
              if (closes) assert.match(result, /^STRUCTURE_CYCLE: /u);
              if (!closes) {
                const list = graph.get(from)!;
                graph.set(from, {
                  ...list,
                  lines: [...list.lines, { id: `${k}`, qty: '1', child: to }],
                });
              }
            }
          },
        );

        await t.test(
          'O1: random graphs, bulk-seeded, explode exactly as the oracle',
          async () => {
            const random = seeded(11);
            // Templates to copy every other column from.
            const tList = await w.list('template', '1');
            const tLine = await w.line(tList, '1');
            const columns = async (table: string) =>
              (
                await pool.query<{ name: string }>(
                  `SELECT a.attname AS name FROM pg_attribute a
                    WHERE a.attrelid = $1::regclass AND a.attnum > 0
                      AND NOT a.attisdropped AND a.attgenerated = ''
                    ORDER BY a.attnum`,
                  [table],
                )
              ).rows.map((r) => `"${r.name}"`);
            const listColumns = await columns(w.table(LIST));
            const lineColumns = await columns(w.table(LINES));
            const name = w.column(LIST, w.binding.title);
            const makes = w.column(LIST, w.binding.batch!);
            const qty = w.column(LINES, QTY);
            const parent = w.relation(PARENT);
            const child = w.relation(CHILD);
            const number = w.column(LINES, fld('parts_list_lines_line_number'));
            let n = 1000;
            const copy = (
              table: string,
              cols: readonly string[],
              set: Record<string, string>,
              from: string,
            ) =>
              `INSERT INTO ${table} (${cols.join(', ')})
               SELECT ${cols.map((c) => set[c] ?? c).join(', ')}
                 FROM ${table} WHERE record_id = '${from}'`;
            for (let g = 0; g < 40; g += 1) {
              const uuids = new Map<number, string>();
              const id = (i: number) => {
                if (!uuids.has(i)) uuids.set(i, randomUUID());
                return uuids.get(i)!;
              };
              const { graph, root } = randomDag(random, {
                nodes: 12,
                depth: 8,
                id,
              });
              const statements: string[] = [];
              for (const list of graph.values()) {
                statements.push(
                  copy(
                    w.table(LIST),
                    listColumns,
                    {
                      '"record_id"': `'${list.id}'::uuid`,
                      [name]: `'G${g}'`,
                      [makes]: list.batch ? `${list.batch}::numeric` : 'NULL',
                    },
                    tList,
                  ),
                );
              }
              const lineIds = new Map<string, string>();
              for (const list of graph.values())
                for (const line of list.lines) {
                  const lineId = randomUUID();
                  lineIds.set(lineId, line.id);
                  statements.push(
                    copy(
                      w.table(LINES),
                      lineColumns,
                      {
                        '"record_id"': `'${lineId}'::uuid`,
                        [qty]: `${line.qty}::numeric`,
                        [number]: `${String((n += 1))}`,
                        [parent]: `'${list.id}'::uuid`,
                        [child]: line.child ? `'${line.child}'::uuid` : 'NULL',
                      },
                      tLine,
                    ),
                  );
                }
              await pool.query(statements.join(';\n'));
              const quantity = String(1 + Math.floor(random() * 20));
              const expected = oracleExplode(graph, root, quantity);
              if (expected.length > 5000) {
                assert.match(
                  await refusedRead(explode(w, root, quantity)),
                  /^STRUCTURE_TOO_LARGE/u,
                );
                continue;
              }
              const actual = await explode(w, root, quantity);
              const key = (r: {
                level: number;
                path: readonly string[];
                childId: string | null;
              }) => `${r.level}|${r.path.join('/')}|${r.childId ?? ''}`;
              assert.deepEqual(
                actual
                  .map((r) => [
                    key(r),
                    lineIds.get(r.lineId),
                    new Fraction(
                      BigInt(r.exact.numerator),
                      BigInt(r.exact.denominator),
                    ),
                    r.extended,
                  ])
                  .map((row) =>
                    JSON.stringify(row, (_, v: unknown) =>
                      typeof v === 'bigint' ? v.toString() : v,
                    ),
                  )
                  .sort(),
                expected
                  .map((r) => [
                    key(r),
                    r.lineId,
                    r.extended,
                    r.extended.round(7),
                  ])
                  .map((row) =>
                    JSON.stringify(row, (_, v: unknown) =>
                      typeof v === 'bigint' ? v.toString() : v,
                    ),
                  )
                  .sort(),
                `graph ${g}`,
              );
            }
          },
        );
      } finally {
        await w.close();
      }
    });
  },
);
