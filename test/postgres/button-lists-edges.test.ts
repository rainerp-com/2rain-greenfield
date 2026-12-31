// postgres-suite: postgres-878 (estimate 75 s)
/**
 * OUTSIDE-1-A5: what a press with several lists meets on its way. Lines that
 * come and go while it reads, a retry after its answer was lost, one bad record
 * among the linked ones, a list of steps, a yes that takes it back, the two
 * nights a year when the clocks change, a person who may press and not add
 * lines, and money, units and stock in two lists at once. Made-up types.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { seededId } from '../agent/agent-world.js';
import {
  answer,
  BOBBIN,
  CREW,
  edges,
  field,
  FENNEL,
  GAFFLE,
  GOODS,
  HANDS,
  HELPERS,
  KEPT,
  LATCH,
  LENT,
  LET,
  link,
  MORROW,
  N,
  QUIL,
  quillonHouse,
  SOLD,
  THINGS,
  UNDO,
  ZIB,
} from '../helpers/button-lists-design.js';
import {
  afterEachList,
  house,
  moment,
  type Values,
} from '../helpers/button-lists-world.js';
import {
  COMPANY,
  withTeaHouse,
  type TeaWorld,
} from '../helpers/record-copy-world.js';

/** An action or a yes, as its page does it: read, then confirmed. */
function presses(w: TeaWorld) {
  const { operationGateway: gateway, operationMediation: mediation } =
    w.app.runtime;
  const confirm = (operationId: string, input: ImmutableJsonValue) =>
    w.as('manager', (view) =>
      gateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: randomUUID(),
          confirmationGrant: mediation.issueOrdinaryGrant(
            view,
            operationId,
            input,
          ),
        },
        mediation.issueInvocation(view, 'UI', COMPANY),
      ),
    );
  return {
    /** Read, then `meanwhile`, then the yes to what was read. */
    settle: async (
      recordId: string,
      meanwhile: () => Promise<unknown> = () => Promise.resolve(),
    ) => {
      const operationId = `${N}operation.${ZIB}_action_settle`;
      const seen = await w.as('manager', (view) =>
        gateway.prepareMoveReview(
          view,
          mediation.issueInvocation(view, 'UI'),
          operationId,
          recordId,
          COMPANY,
        ),
      );
      assert.ok(seen.grant, JSON.stringify(seen));
      await meanwhile();
      return w.as('manager', (view) =>
        gateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: seen.input,
            idempotencyKey: randomUUID(),
            confirmationGrant: seen.grant,
          },
          mediation.issueInvocation(view, 'UI'),
        ),
      );
    },
    undo: async (recordId: string) => {
      const { revision } = await w.world.read(ZIB, recordId);
      const at = { recordId, expectedRevision: revision };
      const seen = await w.as('manager', (view) =>
        gateway.previewTaskStep(view, UNDO, { ...at, company: COMPANY }),
      );
      assert.equal(seen?.kind, 'preview', JSON.stringify(seen));
      return confirm(UNDO, {
        ...at,
        arguments: { reason: 'made by mistake' },
        read: String(seen.carries?.read),
      });
    },
  };
}

test(
  'OUTSIDE-1-A5: what a press with several lists meets on its way',
  { timeout: 900_000 },
  async (t) => {
    await withTeaHouse(
      'button-lists-edges',
      async (w) => {
        const { world } = w;
        const { make, zibbet, press, quillons, linesOf, all } = house(w);
        const { settle, undo } = presses(w);
        const change = async (of: string, recordId: string, patch: Values) => {
          const { revision } = await world.read(of, recordId);
          const done = await world.invoke(`${of}_update`, {
            recordId,
            expectedRevision: revision,
            patch: Object.fromEntries(
              Object.entries(patch).map(([name, value]) => [
                field(of, name),
                value,
              ]),
            ) as never,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        const counts = async (made: string) =>
          Promise.all(
            [LENT, SOLD, CREW].map(
              async (list) => (await linesOf(list, made)).length,
            ),
          );
        /** The first list is read; then this; then the rest is read. */
        const meanwhile = async (
          does: () => Promise<unknown>,
          pressed: () => Promise<unknown>,
        ) => {
          let read = 0;
          afterEachList(async () => {
            if (++read === 1) await does();
          });
          try {
            await assert.rejects(
              pressed(),
              /Something changed on this record while you were raising it/u,
            );
          } finally {
            afterEachList(undefined);
          }
          assert.ok(read > 0, 'nothing came between the readings');
        };

        await t.test(
          'a line that comes or goes between two readings makes nothing',
          async () => {
            const from = await zibbet([
              ['Ladder', '1', 'lend'],
              ['Rope', '1', 'sell'],
            ]);
            await meanwhile(
              () =>
                make(
                  THINGS,
                  {
                    line_number: '3',
                    what: 'Tent',
                    count: '1',
                    use: answer(THINGS, 'use', 'lend'),
                  },
                  { [link(THINGS, 'parent')]: from.recordId },
                ),
              () => press(from),
            );
            const rope = await world.read(THINGS, from.lines[1]!);
            await meanwhile(
              async () => {
                const gone = await world.invoke(`${THINGS}_archive`, {
                  recordId: rope.recordId,
                  expectedRevision: rope.revision,
                });
                assert.equal(gone.outcome, 'succeeded');
              },
              () => press(from),
            );
            assert.equal((await quillons(from.recordId)).length, 0);
            assert.equal((await press(from)).outcome, 'succeeded');
            const [made] = await quillons(from.recordId);
            assert.deepEqual(await counts(made!.recordId), [2, 0, 0]);
          },
        );

        await t.test(
          'a button of before is refused once, and pressed again',
          async () => {
            const from = await zibbet([], { helpers: ['Ada'] });
            const bobbin = () =>
              world.invoke(`${ZIB}_bobbin_generate`, {
                recordId: from.recordId,
                expectedRevision: from.revision,
              });
            await meanwhile(
              () =>
                make(
                  HELPERS,
                  { line_number: '2', who: 'Bo' },
                  { [link(HELPERS, 'parent')]: from.recordId },
                ),
              bobbin,
            );
            assert.equal((await quillons(from.recordId)).length, 0);
            assert.equal((await bobbin()).outcome, 'succeeded');
            const [made] = await quillons(from.recordId);
            assert.equal((await linesOf(HANDS, made!.recordId)).length, 2);
            assert.equal(
              (await world.list(`${N}query.${BOBBIN}_list`)).length,
              1,
            );
          },
        );

        await t.test(
          'the same press sent again never says that nothing was made',
          async () => {
            const from = await zibbet(
              [
                [
                  'Rope',
                  '1',
                  'sell',
                  { shade: answer(THINGS, 'shade', 'red') },
                ],
                ['Bell', '1', 'look_at'],
              ],
              { pace: answer(ZIB, 'pace', 'slow') },
            );
            const idempotencyKey = randomUUID();
            const first = await press(from, { idempotencyKey });
            assert.match(
              JSON.stringify(first.capabilityResult),
              /1 line was left behind/u,
            );
            const before = await all();
            // Since then: two answers without a partner, one line more left.
            await change(THINGS, from.lines[0]!, {
              shade: answer(THINGS, 'shade', 'green'),
            });
            await make(
              THINGS,
              { line_number: '3', what: 'Jar', count: '1' },
              { [link(THINGS, 'parent')]: from.recordId },
            );
            await change(ZIB, from.recordId, {
              pace: answer(ZIB, 'pace', 'dawdling'),
            });
            const again = await press(from, { idempotencyKey });
            assert.equal(again.outcome, 'succeeded', JSON.stringify(again));
            assert.doesNotMatch(
              JSON.stringify(again.capabilityResult ?? null),
              /left behind/u,
              'the lines of today are not those of the press',
            );
            assert.deepEqual(await all(), before);
            const [made] = await quillons(from.recordId);
            const { values } = await world.read(QUIL, made!.recordId);
            assert.equal(
              values[field(QUIL, 'speed')],
              answer(QUIL, 'speed', 'calm'),
            );
          },
        );

        await t.test(
          'one bad record among the linked ones leaves nothing of the others',
          async () => {
            const gaffle = await world.create(GAFFLE, { name: 'Gaff' });
            const of = { links: { [link(ZIB, 'gaffle')]: gaffle.recordId } };
            const good = await zibbet([['Ladder', '1', 'lend']], {
              ...of,
              name: 'Good',
              helpers: ['Ada'],
            });
            const bad = await zibbet([['Pegs', '11', 'sell']], {
              ...of,
              name: 'Worse',
            });
            const before = await all();
            const both = () =>
              world.invoke(`${GAFFLE}_quillon_generate`, {
                recordId: gaffle.recordId,
                expectedRevision: gaffle.revision,
              });
            await assert.rejects(both(), /No more than ten of one thing/u);
            assert.deepEqual(await all(), before);
            for (const { recordId } of [good, bad])
              assert.equal((await quillons(recordId)).length, 0);
            await change(THINGS, bad.lines[0]!, { count: '10' });
            assert.equal((await both()).outcome, 'succeeded');
            const after = await all();
            assert.deepEqual(after, {
              quillons: before.quillons + 2,
              lines: before.lines + 3,
            });
          },
        );

        await t.test(
          'in a list of steps: one step goes on without, the record is whole; it fails, and nothing happened',
          async () => {
            const stage = async (of: string, recordId: string) =>
              JSON.stringify((await world.read(of, recordId)).values);
            const latch = await world.create(LATCH, { name: 'Latch' });
            const gaffleOn = (links: Record<string, string>) =>
              world.create(GAFFLE, { name: 'Gate' }, links);
            const held = await gaffleOn({ latch: latch.recordId });
            const from = await zibbet(
              [
                ['Ladder', '1', 'lend'],
                ['Rope', '1', 'sell'],
              ],
              {
                links: { [link(ZIB, 'gaffle')]: held.recordId },
                helpers: ['Ada'],
              },
            );
            // Read while the gaffle could shut; at the yes its latch is fast.
            // That step goes back to where it began, and the list goes on.
            const done = await settle(from.recordId, async () => {
              const fast = await world.invoke(`${LATCH}_action_fasten`, {
                recordId: latch.recordId,
                expectedRevision: latch.revision,
              });
              assert.equal(fast.outcome, 'succeeded', JSON.stringify(fast));
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.match(await stage(GAFFLE, held.recordId), /_open"/u);
            assert.match(await stage(ZIB, from.recordId), /_ready"/u);
            const [made] = await quillons(from.recordId);
            assert.deepEqual(await counts(made!.recordId), [1, 1, 1]);

            // The gaffle shuts, then the last list is refused: neither stays.
            const free = await gaffleOn({});
            const over = await zibbet(
              [
                ['Ladder', '1', 'lend'],
                ['Pegs', '10', 'sell'],
              ],
              { links: { [link(ZIB, 'gaffle')]: free.recordId } },
            );
            const before = await all();
            await assert.rejects(
              settle(over.recordId, () =>
                change(THINGS, over.lines[1]!, { count: '11' }),
              ),
              /linkedStep\.rule/u,
            );
            assert.deepEqual(await all(), before);
            assert.match(await stage(ZIB, over.recordId), /_open"/u);
            assert.match(await stage(GAFFLE, free.recordId), /_open"/u);
          },
        );

        await t.test(
          'taken back with all its lists, and pressed again',
          async () => {
            const from = await zibbet(
              [
                ['Ladder', '1', 'lend'],
                ['Rope', '2', 'sell'],
              ],
              { helpers: ['Ada', 'Bo'] },
            );
            await press(from);
            const [first] = await quillons(from.recordId);
            const done = await undo(from.recordId);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.match(
              JSON.stringify((await world.read(QUIL, first!.recordId)).values),
              /_called_off"/u,
            );
            const now = await world.read(ZIB, from.recordId);
            assert.equal((await press(now)).outcome, 'succeeded');
            const second = (await quillons(from.recordId)).filter(
              ({ recordId }) => recordId !== first!.recordId,
            );
            assert.equal(second.length, 1);
            assert.deepEqual(await counts(second[0]!.recordId), [1, 1, 2]);
            assert.deepEqual(await counts(first!.recordId), [1, 1, 2]);
          },
        );

        await t.test('the nights when the clocks change', async () => {
          // In November 01:30 comes twice; each stays the one it was.
          const twice = '2025-11-02T01:30:00.000';
          const from = await zibbet(
            [-21_600, -25_200].map((offset, k) => [
              `Lamp ${String(k)}`,
              '1',
              'lend',
              { needed: moment(twice, offset) },
            ]),
            { from: moment(twice, -25_200) },
          );
          await press(from);
          const [made] = await quillons(from.recordId);
          const at = (value: unknown) => {
            const { civil, instant, offsetSeconds } = value as Values;
            return [civil, instant, offsetSeconds];
          };
          const { values } = await world.read(QUIL, made!.recordId);
          assert.deepEqual(at(values[field(QUIL, 'begins')]), [
            twice,
            '2025-11-02T08:30:00.000Z',
            -25_200,
          ]);
          assert.deepEqual(
            (await linesOf(LENT, made!.recordId)).map((one) =>
              at(one[field(LENT, 'starts')]),
            ),
            [
              [twice, '2025-11-02T07:30:00.000Z', -21_600],
              [twice, '2025-11-02T08:30:00.000Z', -25_200],
            ],
          );
          // In March 02:30 is no time at all: no source can hold it.
          await assert.rejects(
            zibbet([], { from: moment('2026-03-08T02:30:00.000') }),
          );
        });

        await t.test(
          'who has the button and no right on the lines makes all of it, as before',
          async () => {
            const from = await zibbet(
              [
                ['Ladder', '1', 'lend'],
                ['Rope', '1', 'sell'],
              ],
              { helpers: ['Ada'] },
            );
            const lines = [LENT, SOLD, CREW].map((of) => `${of}_create`);
            await w.roles({ company: COMPANY, without: lines });
            await assert.rejects(
              world.invoke(
                `${CREW}_create`,
                {
                  recordId: randomUUID(),
                  legalEntityId: COMPANY,
                  values: { [field(CREW, 'line_number')]: '1' },
                  relations: { [link(CREW, 'parent')]: from.recordId },
                },
                { actor: 'buyer' },
              ),
              'they may not add such a line by hand',
            );
            const done = await press(from, { actor: 'buyer' });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const [made] = await quillons(from.recordId);
            assert.deepEqual(await counts(made!.recordId), [1, 1, 1]);
            // And who has no right on the button makes none.
            const other = await zibbet([['Ladder', '1', 'lend']]);
            await w.roles({
              company: COMPANY,
              without: [`${ZIB}_quillon_generate`],
            });
            await assert.rejects(press(other, { actor: 'buyer' }));
            assert.equal((await quillons(other.recordId)).length, 0);
            await w.roles({ company: COMPANY });
          },
        );

        await t.test(
          'money, units and stock in two lists at once',
          async () => {
            const item = seededId('Field notebook');
            const place = seededId('Calgary warehouse');
            const head = await make(
              MORROW,
              { name: 'Both' },
              { [link(MORROW, 'take_from')]: place },
            );
            const lines = [
              ['Gloves', 'CAD', '2.5', 'EA', '19.99', 'lend'],
              ['More gloves', 'CAD', '3', 'EA', '0.01', 'lend'],
              ['Dear gloves', 'USD', '7.25', 'EA', '1234567.89', 'sell'],
            ] as const;
            for (const [k, line] of lines.entries()) {
              const [what, currency, count, unit, price, use] = line;
              await make(
                GOODS,
                {
                  line_number: String(k + 1),
                  what,
                  currency,
                  count,
                  unit,
                  price,
                  use: answer(GOODS, 'use', use),
                },
                {
                  [link(GOODS, 'parent')]: head.recordId,
                  [link(GOODS, 'item')]: item,
                },
              );
            }
            const done = await world.invoke(`${MORROW}_fennel_generate`, {
              recordId: head.recordId,
              expectedRevision: head.revision,
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const [made] = await quillons(head.recordId);
            const read = async (of: string) =>
              (await linesOf(of, made!.recordId)).map((one) =>
                ['what', 'currency', 'count', 'unit', 'price'].map((name) =>
                  String(one[field(of, name)]),
                ),
              );
            assert.deepEqual(await read(LET), [
              ['Gloves', 'CAD', '2.50', 'EA', '19.99'],
              ['More gloves', 'CAD', '3.00', 'EA', '0.01'],
            ]);
            assert.deepEqual(await read(KEPT), [
              ['Dear gloves', 'USD', '7.25', 'EA', '1234567.89'],
            ]);
            // Each list takes its own from stock, and nothing of the other.
            for (const [of, wanted] of [
              [LET, ['2.5', '3']],
              [KEPT, ['7.25']],
            ] as const) {
              const slip = await world.invoke(`${of}_stock_draft_take`, {
                recordId: made!.recordId,
              });
              assert.equal(slip.outcome, 'succeeded', JSON.stringify(slip));
              const { rows } = await w.pool.query<{ n: string }>(
                `SELECT count(*)::text AS n FROM platform.docgen_raised_records
                  WHERE source_record_id = $1`,
                [made!.recordId],
              );
              assert.equal(rows[0]!.n, '0', 'a slip is no copy of a button');
              const taken = await linesOf(
                `${of}_stock_slip_lines`,
                slip.readBack!.recordId,
              );
              assert.deepEqual(
                taken.map((one) =>
                  String(
                    Number(one[field(`${of}_stock_slip_lines`, 'quantity')]),
                  ),
                ),
                wanted,
              );
            }
            assert.equal(
              (await world.list(`${N}query.${FENNEL}_list`)).length,
              1,
            );
          },
        );
      },
      quillonHouse(edges),
    );
  },
);
