// postgres-suite: postgres-404 (estimate 226 s)
/**
 * BOM-3a on PostgreSQL (`docs/design-notes/BOM-PLANNING.md` §4; design read
 * amendments 8-10): a parts list built through Customize, its lines able to
 * name another parts list. This file: the writes (the reads are
 * `structure-read.test.ts`).
 *
 * - A list never contains itself (I4): a self line, two lists that would
 *   name each other, a longer loop, on every channel that creates a line, a
 *   restored line and a restored list, each refused by name with the path.
 * - Two people adding A→B and B→A at the same moment: exactly one commits
 *   (the structure type's advisory key serializes the check).
 * - Random edge writes equal O2.
 * - Lines that already loop when the structure is declared refuse its
 *   activation by name (fix round, finding 4).
 *
 * A parts list is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  oracleReaches,
  seeded,
  type OracleList,
} from '../helpers/bom-oracle.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  CHILD,
  LINES,
  LIST,
  fld,
  rel,
  structureMember,
} from '../helpers/structure-fixture.js';
import {
  prepareStructureWorld,
  refusalOf,
} from '../helpers/structure-world.js';

test(
  'BOM-3a: lines can contain another list, and a list never contains itself',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'structure',
      async ({ connection, pool }) => {
        const w = await prepareStructureWorld(connection, pool, 'structure', {
          plainTypes: ['Kit'],
        });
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
                  await refusalOf(
                    w.addLine(sub, '1', { child: frame, channel }),
                  ),
                  'STRUCTURE_CYCLE: Sub-frame cannot contain Frame: Frame already contains Sub-frame (Frame → Sub-frame).',
                  channel,
                );
            },
          );

          await t.test(
            'a longer loop is refused, naming the path',
            async () => {
              assert.equal(
                await refusalOf(w.addLine(bracket, '1', { child: frame })),
                'STRUCTURE_CYCLE: Bracket cannot contain Frame: Frame already contains Bracket (Frame → Sub-frame → Bracket).',
              );
            },
          );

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
                'the item loop was not refused',
              );
              // An item no list makes names nothing.
              const plain = await w.item('BOM-BOLT', 'Bolt');
              await w.line(subList, '4', { item: plain });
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
                'the restored line closing a loop was not refused',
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
                'the restored list closing a loop was not refused',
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
                assert.deepEqual(
                  [...results].sort(),
                  ['STRUCTURE_CYCLE', 'succeeded'],
                  'both racing edge writes committed',
                );
              } finally {
                holder.release();
              }
            },
          );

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
            'lines that already loop when the structure is declared refuse its activation, naming them; once one is removed it activates',
            async () => {
              // A second record type, Kit, with lines and the Sub list link
              // but no structure yet (shipped with the world): nothing checks
              // its lines.
              const kit = async (name: string) =>
                w.succeeded(
                  await w.invoke('custom_kit_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: { [fld('kit_name')]: name },
                    relations: {},
                  }),
                ).recordId;
              let number = 0;
              const kitLine = async (parent: string, child: string) =>
                w.succeeded(
                  await w.invoke('custom_kit_lines_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [fld('kit_lines_line_number')]: String((number += 1)),
                      [fld('kit_lines_qty')]: '1',
                    },
                    relations: {
                      [rel('kit_lines_parent')]: parent,
                      [rel('kit_lines_sub_list')]: child,
                    },
                  }),
                );
              const k1 = await kit('K1');
              const k2 = await kit('K2');
              await kitLine(k1, k2);
              const back = await kitLine(k2, k1);
              assert.ok(back, 'the line back');
              const drafted = await w.opened.service.draft(
                structureMember({}, { label: 'Kit' }),
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await w.opened.service.approve(drafted.patchId);
              assert.match(
                await refusalOf(w.opened.service.activate(drafted.patchId)),
                /^CUSTOMIZE_STRUCTURE_CYCLE_STORED: (K1 contains itself through K1 → K2 → K1|K2 contains itself through K2 → K1 → K2); remove one of those lines\.$/u,
                'lines stored in a loop did not refuse the activation',
              );
              // Remove one of those lines: the activation goes through, and
              // the loop can no longer be entered.
              w.succeeded(
                await w.invoke('custom_kit_lines_archive', {
                  recordId: back.recordId,
                  expectedRevision: back.revision,
                }),
              );
              const activated = await w.opened.service.activate(
                drafted.patchId,
              );
              assert.equal(activated.status, 'activated');
              assert.match(
                await refusalOf(
                  w.invoke('custom_kit_lines_create', {
                    recordId: randomUUID(),
                    legalEntityId: COMPANY,
                    values: {
                      [fld('kit_lines_line_number')]: String((number += 1)),
                      [fld('kit_lines_qty')]: '1',
                    },
                    relations: {
                      [rel('kit_lines_parent')]: k2,
                      [rel('kit_lines_sub_list')]: k1,
                    },
                  }),
                ),
                /^STRUCTURE_CYCLE: K2 cannot contain K1/u,
              );
            },
          );
        } finally {
          await w.close();
        }
        // TRAIN-9: the five-entry lineage filled the 256 MB default (53100).
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
