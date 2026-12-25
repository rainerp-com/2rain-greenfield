// postgres-suite: postgres-452 (estimate 170 s)
/**
 * TAKEN-LINE-1 (PROOF-2: REPAIR S26, S30, MAKE 23) on PostgreSQL. A line whose
 * parts are out keeps asking for them; a part added to an open job is held as
 * the opening held the others; two on the shelf of five are held and an
 * arrival holds the rest. Every figure was worked out by hand:
 * held = min(needed - taken - held before, free).
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  changed,
  entity,
  field,
  JOB,
  type Json,
  ns,
  ORDER,
  relation,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  planStockIdentityLocks,
  STOCK_IDENTITY_LOCK_NAMESPACE,
} from '../../packages/postgres-provider/src/stock-serializer.js';
import { stillToComeWarning } from '../../packages/postgres-provider/src/ordered-for-end.js';
import {
  deriveLineStockIds,
  draftLinkedDocument,
  draftRecordAdditions,
} from '../../packages/customization/src/index.js';

const LINES = `${JOB}_lines`;
const KIT = 'custom_kits';
const STOCK = deriveLineStockIds(entity(LINES));

const refusal = async (work: Promise<unknown>) => {
  try {
    return `saved ${JSON.stringify(await work)}`;
  } catch (error) {
    return `${String((error as { code?: string }).code)}: ${(error as Error).message}`;
  }
};

test(
  'TAKEN-LINE-1: parts that are out, a part added later, two of five on the shelf',
  { timeout: 900_000 },
  async (t) => {
    // Jobs whose opening holds their parts, and which stay editable while open.
    const ordering = withOrderingFor(true);
    const parts = draftRecordAdditions(ordering, entity(JOB), {
      partReturns: true,
    });
    assert.ok(parts, 'putting back a part is not offered');
    // A kit whose items are copied into a job, also while it is open.
    const withKits = [
      draftLinkedDocument(
        ordering,
        entity('location'),
        'Kits',
        'exactDecimal',
        {
          linesLabel: 'Items',
          valueLabel: 'Each',
          reference: { label: 'Product', target: entity('item') },
        },
      ),
      {
        kind: 'addField',
        entity: entity(JOB),
        field: { label: 'Kit count', type: 'decimal', scale: 2 },
      },
      {
        kind: 'addLink',
        entity: entity(JOB),
        label: 'Kit',
        target: entity(KIT),
        required: false,
      },
      {
        kind: 'declareLineFill',
        schemaVersion: 'v6',
        recordType: entity(JOB),
        lines: relation(`${LINES}_parent`),
        sourceLink: relation(`${JOB}_kit`),
        sourceLines: relation(`${KIT}_lines_parent`),
        quantity: field(`${JOB}_kit_count`),
        mode: 'append',
        map: [
          ...(['line_number', 'description'] as const).map((name) => ({
            from: field(`${KIT}_lines_${name}`),
            to: field(`${LINES}_${name}`),
            scaled: false,
          })),
          {
            from: field(`${KIT}_lines_each`),
            to: field(`${LINES}_needed`),
            scaled: true,
          },
          {
            from: relation(`${KIT}_lines_product`),
            to: relation(`${LINES}_product`),
            scaled: false,
          },
        ],
        states: [`${ns}state.${JOB}_open`],
      },
    ].reduce<Json>(
      (release, patch) => changed(release, patch),
      changed(ordering, parts),
    );
    const authored = changed(withKits, {
      kind: 'extendLifecycle',
      entity: entity(JOB),
      // A stage without a mark, reached from Open and past it from Draft.
      states: [{ label: 'Paused' }],
      transitions: [
        { label: 'Pause', from: 'Open', to: 'Paused' },
        { label: 'Skip ahead', from: 'Draft', to: 'Paused' },
        { label: 'Finish', from: 'Paused', to: 'Closed' },
      ],
      editableIn: ['Open', 'Paused'],
      stock: {
        lines: relation(`${LINES}_parent`),
        moves: [{ action: 'Finish', does: 'releases' }],
      },
    });
    await withEphemeralPostgres(
      'taken-line',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          authored,
          'taken-line',
          connection,
          pool,
        );
        /** Goods nobody is named for, on the shelf. */
        const shelve = async (name: string, item: string, quantity: string) => {
          const o = await w.order(name, [{ item, quantity }]);
          await w.receive(
            await w.arrival(name, o.recordId, [
              { item, quantity, origin: o.lines[0]!, cost: '2' },
            ]),
          );
        };
        const revision = async (type: string, id: string) =>
          (await w.world.read(type, id)).revision;
        const save = async (id: string, values: Record<string, unknown>) =>
          w.world.invoke(`${LINES}_update`, {
            recordId: id,
            expectedRevision: await revision(LINES, id),
            patch: Object.fromEntries(
              Object.entries(values).map(([k, v]) => [
                field(`${LINES}_${k}`),
                v,
              ]),
            ) as never,
          });
        const remove = async (id: string) =>
          w.world.invoke(`${LINES}_archive`, {
            recordId: id,
            expectedRevision: await revision(LINES, id),
          });
        const add = async (job: string, item: string, needed: string) =>
          (
            await w.world.create(
              LINES,
              { line_number: '9', description: 'Added', needed },
              { parent: job, product: item },
            )
          ).recordId;
        const needed = async (id: string) =>
          (await w.world.read(LINES, id)).values[field(`${LINES}_needed`)];
        /** Some of a slip put back on the shelf. */
        const putBack = async (slip: string, quantity?: string) => {
          const [line] = await w.linesOf(`${LINES}_stock_slip`, slip);
          const made = w.succeeded(
            await w.press(STOCK.putBackOperationId, {
              recordId: slip,
              sendAgain: true,
              ...(quantity && {
                quantities: [{ lineId: line!, quantity }],
              }),
            }),
          );
          await w.posted(STOCK.returnOperationId, made.recordId);
        };
        /** An open job for two kits, each with 4 of every one of these items. */
        const kitJob = async (name: string, items: readonly string[]) => {
          const kit = await w.world.create(
            KIT,
            { name: `${name} kit` },
            { location: w.main },
          );
          for (const [at, item] of items.entries())
            await w.world.create(
              `${KIT}_lines`,
              {
                line_number: String(at + 1),
                description: 'Kit part',
                each: '4',
              },
              { parent: kit.recordId, product: item },
            );
          const { recordId } = await w.world.create(
            JOB,
            { name, kit_count: '2' },
            { customer: w.customer, location: w.main, kit: kit.recordId },
          );
          await w.move(JOB, recordId, 'open');
          return recordId;
        };
        const copyKit = async (job: string) => {
          const fill = `${JOB}_fill_kit`;
          const seen = await w.runtime.entry.run(w.manager, (view) =>
            w.runtime.operationGateway.previewLineFill(
              view,
              `${ns}operation.${fill}`,
              job,
            ),
          );
          return w.world.invoke(fill, seen.input);
        };
        try {
          await t.test(
            'S30: a line with 5 out is not lowered below 5 and not removed',
            async () => {
              const hose = await w.item('HOSE');
              await shelve('Shelf 1', hose, '10');
              const j = await w.job('S30', [[hose, '5']]);
              const line = j.lines[0]!;
              const slip = await w.takeSlip(j.recordId);
              await w.confirmTake(slip);
              const said = (cannot: string) =>
                new RegExp(
                  `^LINE_STOCK_PARTS_OUT: Line 1 · HOSE: 5 EA taken from stock and not put back, so this line cannot ${cannot}\\. First press “.+” on the slip S30/1\\. Nothing was changed on this line\\.$`,
                  'u',
                );
              assert.match(
                await refusal(save(line, { needed: '1' })),
                said('be lowered to 1'),
                'a line was lowered below what is out',
              );
              assert.match(
                await refusal(remove(line)),
                said('be removed'),
                'a line with parts out was removed',
              );
              assert.equal(Number(await needed(line)), 5);
              // Words and a higher number are no lowering.
              w.succeeded(await save(line, { description: 'Long hose' }));
              w.succeeded(await save(line, { needed: '6' }));
              // 4 of the 5 are back: 1 is out, so 1 is allowed and less is not.
              // They are held for the job again, and that hold follows the line.
              await putBack(slip, '4');
              assert.equal(await w.heldFor(line), 5);
              assert.match(
                await refusal(save(line, { needed: '0.5' })),
                /: 1 EA taken from stock and not put back, so this line cannot be lowered to 0\.5\./u,
              );
              w.succeeded(await save(line, { needed: '1' }));
              assert.equal(await w.heldFor(line), 0);
            },
          );

          await t.test(
            'a line that was below already stays editable, and is not lowered further',
            async () => {
              const nut = await w.item('NUT');
              await shelve('Shelf 2', nut, '8');
              const j = await w.job('Old', [[nut, '5']]);
              await w.confirmTake(await w.takeSlip(j.recordId));
              // From before this rule: the line asks for less than is out.
              const lines = w.table(entity(LINES));
              await pool.query(
                `UPDATE ${lines.name} SET ${lines.column(field(`${LINES}_needed`))} = 3 WHERE record_id = $1`,
                [j.lines[0]],
              );
              w.succeeded(await save(j.lines[0]!, { description: 'Steel' }));
              w.succeeded(await save(j.lines[0]!, { needed: '4' }));
              assert.match(
                await refusal(save(j.lines[0]!, { needed: '3' })),
                /5 EA taken from stock/u,
                'a line that was below what is out was lowered further',
              );
            },
          );

          await t.test(
            'S26: a part added to an open job is held at once, and follows its line',
            async () => {
              const filter = await w.item('FILTER');
              const bolt = await w.item('BOLT');
              await shelve('Shelf 3', filter, '20');
              await shelve('Shelf 4', bolt, '4');
              // Nothing was held yet: an open job without a line.
              const empty = await w.job('S26', []);
              const line = await add(empty.recordId, filter, '2');
              assert.equal(
                await w.heldFor(line),
                2,
                'a part added to an open job is not held',
              );
              // Beside a part the opening held; that one keeps today's rule.
              const j = await w.job('S26 b', [[bolt, '3']]);
              assert.equal(await w.heldFor(j.lines[0]!), 3);
              const added = await add(j.recordId, filter, '5');
              assert.deepEqual(
                [await w.heldFor(j.lines[0]!), await w.heldFor(added)],
                [3, 5],
              );
              assert.match(
                await refusal(save(j.lines[0]!, { needed: '1' })),
                /Release the hold before changing the lines/u,
              );
              w.succeeded(await save(added, { needed: '4' }));
              assert.equal(await w.heldFor(added), 4);
              w.succeeded(await save(added, { needed: '19' }));
              assert.equal(
                await w.heldFor(added),
                18,
                'more is held than is free',
              );
              w.succeeded(await remove(line));
              assert.equal(await w.heldFor(line), 0);
              w.succeeded(await remove(added));
              assert.equal(await w.heldFor(added), 0);
              // A draft holds nothing.
              const draft = await w.job('S26 c', [[filter, '2']], true);
              assert.equal(await w.heldFor(draft.lines[0]!), 0);
              // Paused does not say whether a job there holds. One that came past
              // the opening holds nothing; one that was opened still does.
              await w.move(JOB, draft.recordId, 'skip_ahead');
              assert.equal(
                await w.heldFor(await add(draft.recordId, filter, '1')),
                0,
                'a part is held for a job that no move made hold',
              );
              const paused = await w.job('S26 d', [[bolt, '1']]);
              await w.move(JOB, paused.recordId, 'pause');
              assert.equal(
                await w.heldFor(await add(paused.recordId, filter, '1')),
                1,
              );
              // Closed, all of it is free again.
              await add(j.recordId, filter, '6');
              await w.move(JOB, j.recordId, 'close');
              assert.deepEqual(
                (await w.holds()).filter((h) => h.record === j.recordId),
                [],
              );
            },
          );

          await t.test(
            'RULE J: a paused job, which the design does not say holds, keeps its lines free to change',
            async () => {
              const cable = await w.item('CABLE');
              await shelve('Shelf P', cable, '10');
              const inPaused = async (name: string) => {
                const j = await w.job(name, [[cable, '5']]);
                await w.move(JOB, j.recordId, 'pause');
                assert.equal(await w.heldFor(j.lines[0]!), 5);
                return { job: j.recordId, line: j.lines[0]! };
              };
              const lowered = await inPaused('Paused 1');
              assert.match(
                await refusal(save(lowered.line, { needed: '3' })),
                /^saved /u,
                'a line of a paused job cannot be lowered any more',
              );
              // The 2 it gave up are free, and another job gets them.
              assert.equal(await w.heldFor(lowered.line), 3);
              const removed = await inPaused('Paused 2');
              assert.match(
                await refusal(remove(removed.line)),
                /^saved /u,
                'a line of a paused job cannot be taken off any more',
              );
              assert.equal(await w.heldFor(removed.line), 0);
              // Open says plainly that it holds: there the refusal stands.
              const open = await w.job('Not paused', [[cable, '5']]);
              assert.match(
                await refusal(save(open.lines[0]!, { needed: '3' })),
                /Release the hold before changing the lines/u,
              );
            },
          );

          await t.test(
            'lines copied from a kit into an open job are held as typed ones are',
            async () => {
              const clip = await w.item('CLIP');
              await shelve('Shelf K', clip, '10');
              const recordId = await kitJob('Kit job', [clip]);
              const filled = await copyKit(recordId);
              const { lines } = filled.capabilityResult as { lines: string[] };
              assert.equal(
                await w.heldFor(lines[0]!),
                8,
                'a line copied into an open job is not held',
              );
            },
          );

          await t.test(
            'two kits with the same items in another order are copied beside each other',
            async () => {
              const [one, two] = [await w.item('ONE'), await w.item('TWO')];
              await shelve('Shelf 1 of 2', one, '40');
              await shelve('Shelf 2 of 2', two, '40');
              const jobs = [
                await kitJob('One, two', [one, two]),
                await kitJob('Two, one', [two, one]),
              ];
              const deadlocks = async () =>
                (
                  await pool.query<{ n: string }>(
                    'SELECT deadlocks::text AS n FROM pg_stat_database WHERE datname = current_database()',
                  )
                ).rows[0]!.n;
              const before = await deadlocks();
              const [key] = planStockIdentityLocks([
                {
                  tenantId: w.scope[0]!,
                  environmentId: w.scope[1]!,
                  legalEntityId: w.scope[2]!,
                  itemId: one,
                  locationId: w.main,
                },
              ]);
              // Both wait for the first item; were each to lock as its kit is
              // written, the second would hold the other item meanwhile.
              const blocker = await pool.connect();
              const copies: Promise<unknown>[] = [];
              try {
                await blocker.query('BEGIN');
                await blocker.query('SELECT pg_advisory_xact_lock($1, $2)', [
                  STOCK_IDENTITY_LOCK_NAMESPACE,
                  key!.identityKey,
                ]);
                for (const job of jobs) {
                  copies.push(refusal(copyKit(job)));
                  for (let i = 0; ; i += 1) {
                    const { rows } = await pool.query(
                      `SELECT 1 FROM pg_stat_activity
                        WHERE datname = current_database() AND wait_event = 'advisory'`,
                    );
                    if (rows.length >= copies.length) break;
                    assert.ok(i < 400, 'a copy does not wait for the stock');
                    await sleep(25);
                  }
                }
              } finally {
                await blocker.query('COMMIT');
                blocker.release();
              }
              for (const said of await Promise.all(copies))
                assert.match(String(said), /^saved /u);
              assert.equal(
                await deadlocks(),
                before,
                'two copies waited for each other',
              );
            },
          );

          await t.test(
            'MAKE 23: 2 on the shelf and 5 needed: 2 are held, the 3 that come are held, another job gets none',
            async () => {
              const valve = await w.item('VALVE');
              await shelve('Shelf 5', valve, '2');
              const j = await w.job('Valves', [[valve, '5']]);
              const line = j.lines[0]!;
              assert.equal(await w.heldFor(line), 2, 'the 2 here are not held');
              const later = await w.job('Later', [[valve, '1']]);
              assert.equal(
                await w.heldFor(later.lines[0]!),
                0,
                'one part is held for two jobs',
              );
              const o = await w.order('For Valves', [
                { item: valve, quantity: '3', for: line },
              ]);
              await w.receive(
                await w.arrival('Truck V', o.recordId, [
                  {
                    item: valve,
                    quantity: '3',
                    origin: o.lines[0]!,
                    cost: '2',
                  },
                ]),
              );
              assert.deepEqual(
                [await w.heldFor(line), await w.heldFor(later.lines[0]!)],
                [5, 0],
              );
              const slip = await w.takeSlip(j.recordId);
              await w.confirmTake(slip);
              assert.equal(await w.heldFor(line), 0);
              await putBack(slip);
              assert.equal(await w.heldFor(line), 5);
            },
          );

          await t.test(
            'S35: every door reads what is still to come, and only who may see it reads a figure',
            async () => {
              const seal = await w.item('SEAL');
              const j = await w.job('S35', [[seal, '5']]);
              const o = await w.order('PO-35', [
                { item: seal, quantity: '5', for: j.lines[0]! },
              ]);
              await w.receive(
                await w.arrival('Truck 35', o.recordId, [
                  { item: seal, quantity: '3', origin: o.lines[0]!, cost: '2' },
                ]),
              );
              const move = {
                operationId: `${ns}operation.${JOB}_action_close`,
                recordId: j.recordId,
                company: w.scope[2]!,
              };
              const [said, atEnd, unseen] = await w.runtime.entry.run(
                w.manager,
                async (view) => [
                  await w.runtime.operationGateway.previewMoveWarnings(
                    view,
                    move.operationId,
                    move.recordId,
                    move.company,
                  ),
                  await w.runtime.orderedFor.endsWith(
                    view,
                    move.company,
                    move.operationId,
                    move.recordId,
                  ),
                  await stillToComeWarning(
                    // Refused before anything is read.
                    null as never,
                    w.storage,
                    view,
                    move,
                    (reads) =>
                      Promise.resolve(
                        new Set(
                          [...reads.keys()].filter((id) => !id.includes(ORDER)),
                        ),
                      ),
                    (run) => run(),
                  ).catch(() => 'read without the right'),
                ],
              );
              assert.deepEqual(said, [
                'Still on order for this record: line 1 · Sample SEAL, 2 EA on PO-35. Unless it is taken off the order, it stays there, and what arrives after this is not kept for this record.',
              ]);
              // This owner's orders are fixed once they are open.
              assert.deepEqual(
                atEnd?.lines.map((line) => [
                  line.ordered,
                  line.received,
                  line.coming,
                  line.closedTo,
                ]),
                [['5', '3', '2', { state: 'Open', actions: [] }]],
              );
              assert.equal(
                unseen,
                'Whether something is still on order for this record is not shown to you. What is stays on its order.',
              );
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
