// postgres-suite: postgres-862 (estimate 120 s)
/**
 * COPY-RECORD-1, for the one writer of a record with its lines: a rule of the
 * record over its lines is asked once, when all of them stand, in the look and
 * in the press. Neither passes on a record that has no line yet, nor is one
 * refused for the lines that are still to come.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  doubtWords,
  type RecordWithLinesRequest,
} from '../../packages/runtime/src/record-with-lines.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY, type AgentWorld } from '../agent/agent-world.js';
import {
  ALLOWED_LINES,
  CONTRACT,
  h,
  l,
  LINE_COUNT,
  LINES,
} from '../helpers/line-totals-fixture.js';
import { withRental } from '../helpers/line-totals-suite.js';

const J = (value: unknown) => JSON.stringify(value).slice(0, 2000);
const contractOver = (world: AgentWorld) => {
  const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
    world.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      (view) => work(view as RequestRuntimeView),
    );
  const { recordWithLines } = world.runtime;
  const ask = (allowed: string, count: number): RecordWithLinesRequest => ({
    entityId: CONTRACT,
    company: COMPANY,
    key: randomUUID(),
    channel: 'UI',
    values: {
      [h('name')]: 'Spring hire',
      [h('currency')]: 'USD',
      [ALLOWED_LINES]: allowed,
    },
    lines: [
      {
        entityId: LINES,
        rows: Array.from({ length: count }, (_, at) => ({
          values: {
            [l('item')]: `Thing ${String(at + 1)}`,
            [l('days')]: '2',
            [l('daily_rate')]: '15',
          },
        })),
      },
    ],
  });
  return {
    ask,
    look: (request: RecordWithLinesRequest) =>
      as((view) => recordWithLines.look(view, request)),
    make: (request: RecordWithLinesRequest, seen: string) =>
      as((view) => recordWithLines.make(view, request, seen)),
    contracts: async () =>
      (await world.list(`${CONTRACT.replace(':entity.', ':query.')}_list`))
        .length,
    lineCount: async (recordId: string) =>
      Number(
        (await world.read('custom_rental_contract', recordId)).values[
          LINE_COUNT
        ],
      ),
  };
};

test(
  'at most so many lines: too many are refused in the look, and nothing is made',
  { timeout: 600_000 },
  async () => {
    await withRental(
      'record-with-lines-at-most',
      { maximumLines: 200, lineCount: true },
      async (world) => {
        const c = contractOver(world);
        const before = await c.contracts();
        const over = c.ask('2', 3);
        const refused = await c.look(over);
        assert.ok(refused.status === 'doubts', J(refused));
        assert.deepEqual(refused.doubts.map(doubtWords).length, 1);
        assert.match(
          doubtWords(refused.doubts[0]!),
          /holds more lines than it allows/u,
        );
        assert.equal(refused.doubts[0]!.line, null, 'it is said of the record');
        // The press asks it too, whatever mark is sent with it.
        const pressed = await c.make(
          over,
          `${'a'.repeat(64)}.${'b'.repeat(64)}`,
        );
        assert.ok(pressed.status === 'doubts', J(pressed));
        assert.equal(await c.contracts(), before);

        const within = c.ask('3', 3);
        const seen = await c.look(within);
        assert.ok(seen.status === 'ready', J(seen));
        const made = await c.make(within, seen.seen);
        assert.ok(made.status === 'made', J(made));
        assert.equal(await c.lineCount(made.recordId), 3);
      },
    );
  },
);

test(
  'at least so many lines: a record that brings them is made',
  { timeout: 600_000 },
  async () => {
    await withRental(
      'record-with-lines-at-least',
      { maximumLines: 200, lineCount: true, atLeast: true },
      async (world) => {
        const c = contractOver(world);
        const before = await c.contracts();
        const enough = c.ask('2', 3);
        const seen = await c.look(enough);
        assert.ok(seen.status === 'ready', J(seen));
        const made = await c.make(enough, seen.seen);
        assert.ok(made.status === 'made', J(made));
        assert.equal(await c.lineCount(made.recordId), 3);
        const few = await c.look(c.ask('2', 1));
        assert.ok(few.status === 'doubts', J(few));
        assert.match(doubtWords(few.doubts[0]!), /fewer lines than it needs/u);
        assert.equal(await c.contracts(), before + 1);
      },
    );
  },
);
