// postgres-suite: postgres-213 (estimate 251 s)
/**
 * BOM-3a on PostgreSQL (`docs/design-notes/BOM-PLANNING.md` §4; design read
 * amendments 8-10): the reads of "Lines can contain another list"
 * (`structure-read.ts`); the writes are `structure.test.ts`.
 *
 * The explosion multiplies exactly down every level and rounds once (I2),
 * stays in the list's company (I3), and refuses by name (never loops, skips,
 * truncates or answers "no lines"): the list itself archived, in another
 * company or missing; a stored cycle; an archived sub-list; more than eight
 * levels; more than 5 000 rows; a "makes" of zero; a line without a quantity
 * (I5, I6). Random graphs equal the O1 oracle.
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
  randomDag,
  seeded,
} from '../helpers/bom-oracle.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CHILD,
  LINES,
  LIST,
  PARENT,
  QTY,
  fld,
} from '../helpers/structure-fixture.js';
import { prepareStructureWorld } from '../helpers/structure-world.js';

type World = Awaited<ReturnType<typeof prepareStructureWorld>>;

const explode = (
  w: World,
  recordId: string,
  quantity = '1',
  company: string = COMPANY,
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
    return error instanceof StructureRefusal
      ? `${error.code}: ${error.message}`
      : `not a refusal: ${String(error)}`;
  }
};
const components = (w: World, recordId: string, company: string = COMPANY) =>
  w.asRuntime((client) =>
    structureComponents(client, w.storage, w.binding, { recordId, company }),
  );
const shape = (rows: readonly StructureRow[]) =>
  rows.map((r) => [r.level, r.listId, r.childId, r.extended]);

test(
  'BOM-3a: a list opens to every level, multiplied exactly, and refuses by name',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'structure-read',
      async ({ connection, pool }) => {
        const w = await prepareStructureWorld(
          connection,
          pool,
          'structure-read',
        );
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
              await w.list('B sub-frame', '1', {
                company: other,
                recordId: sub,
              });
              await w.line(sub, '7', { company: other });
              await w.line(sub, '9', { company: other });
              const rows = await explode(w, frame, '5');
              assert.equal(
                rows.length,
                5,
                "another company's list was counted under this list",
              );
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
                'the archived sub-list was not refused',
              );
            },
          );

          await t.test(
            'the list opened must be live and in the company: archived, another company or missing refuses by name, never "no lines"',
            async () => {
              const gone = await w.list('Gone');
              await w.line(gone, '1');
              await w.archiveRow(LIST, gone);
              const archived =
                'STRUCTURE_UNAVAILABLE: Gone is archived or not available in this company, so it cannot be opened.';
              assert.equal(
                await refusedRead(explode(w, gone)),
                archived,
                'the archived root list was not refused',
              );
              assert.equal(
                await refusedRead(components(w, gone)),
                archived,
                'one level: the archived root list was not refused',
              );
              const elsewhere =
                'STRUCTURE_UNAVAILABLE: This list is archived or not available in this company, so it cannot be opened.';
              assert.equal(
                await refusedRead(explode(w, frame, '1', randomUUID())),
                elsewhere,
                'a list read in another company was not refused',
              );
              assert.equal(
                await refusedRead(explode(w, randomUUID())),
                elsewhere,
                'a missing list was not refused',
              );
            },
          );

          await t.test(
            'more than 5 000 rows refuses by name, never truncated',
            async () => {
              const wide = await w.list('Wide');
              const first = await w.line(wide, '1');
              const columns = (
                await pool.query<{ name: string }>(
                  `SELECT a.attname AS name FROM pg_attribute a
                  WHERE a.attrelid = $1::regclass AND a.attnum > 0
                    AND NOT a.attisdropped AND a.attgenerated = ''
                  ORDER BY a.attnum`,
                  [w.table(LINES)],
                )
              ).rows.map((r) => `"${r.name}"`);
              const number = w.column(
                LINES,
                fld('parts_list_lines_line_number'),
              );
              await pool.query(
                `INSERT INTO ${w.table(LINES)} (${columns.join(', ')})
               SELECT ${columns
                 .map((c) =>
                   c === '"record_id"'
                     ? 'gen_random_uuid()'
                     : c === number
                       ? '(900000 + g)'
                       : c,
                 )
                 .join(', ')}
                 FROM ${w.table(LINES)}, generate_series(1, 5000) g
                WHERE record_id = $1`,
                [first],
              );
              assert.equal(
                await refusedRead(explode(w, wide)),
                'STRUCTURE_TOO_LARGE: Wide has more than 5000 lines when every level is opened.',
                'a read over 5 000 rows was not refused by name',
              );
            },
          );

          await t.test('a "makes" of zero refuses by name', async () => {
            const zero = await w.list('Zero', '1');
            await w.line(zero, '2');
            await pool.query(
              `UPDATE ${w.table(LIST)} SET ${w.column(LIST, w.binding.batch!)} = 0
              WHERE record_id = $1`,
              [zero],
            );
            assert.equal(
              await refusedRead(explode(w, zero)),
              `STRUCTURE_BATCH: Zero's "makes" quantity must be more than zero.`,
              'a zero "makes" was not refused by name',
            );
          });

          await t.test(
            'a line without a quantity refuses by name',
            async () => {
              const empty = await w.list('No qty');
              const bare = await w.line(empty, '2');
              await pool.query(
                `UPDATE ${w.table(LINES)} SET ${w.column(LINES, QTY)} = NULL
              WHERE record_id = $1`,
                [bare],
              );
              assert.equal(
                await refusedRead(explode(w, empty)),
                'STRUCTURE_QUANTITY: A line of No qty has no quantity.',
                'a line without a quantity was not refused by name',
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

          await t.test(
            'eight levels open; a ninth refuses by name',
            async () => {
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
              const number = w.column(
                LINES,
                fld('parts_list_lines_line_number'),
              );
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
                          [child]: line.child
                            ? `'${line.child}'::uuid`
                            : 'NULL',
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
                    'a random graph over 5 000 rows was not refused',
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
      },
      // The released app plus the generated graph corpus exceeded 256 MB in run 49030363181.
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
