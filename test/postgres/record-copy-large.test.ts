// postgres-suite: postgres-769 (estimate 170 s)
/** COPY-RECORD-1: the most lines one copy takes, at today's prices, with its
 * time; and one line more, which is refused and never cut. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BLEND,
  COMPANY,
  field,
  FOR_GUEST,
  GROWER,
  GUEST,
  LEAVES,
  link,
  N,
  TASTER,
  withTeaHouse,
} from '../helpers/record-copy-world.js';
import { placedButton } from '../helpers/engine-press.js';

const J = (value: unknown) => JSON.stringify(value).slice(0, 2000);

test(
  'a text that starts from a given link is asked with that link',
  { timeout: 300_000 },
  async () => {
    await withTeaHouse('record-copy-text', async (w) => {
      const ann = await w.make(TASTER, { name: 'Ann', usual_note: 'Gate 4' });
      const bo = await w.make(TASTER, { name: 'Bo', usual_note: 'Gate 9' });
      const guest = await w.make(GUEST, { name: 'Inn' }, { taster: ann });
      const seen = await w.as('manager', (view) =>
        w.app.runtime.recordWithLines.look(view, {
          entityId: `${N}entity.${BLEND}`,
          company: COMPANY,
          key: randomUUID(),
          channel: 'UI',
          values: {
            [field(BLEND, 'name')]: 'By the gate',
            [field(BLEND, 'served_on')]: '2026-03-04',
            [field(BLEND, 'table_note')]: 'Gate 4',
          },
          links: { [link(BLEND, 'guest')]: guest, [link(BLEND, 'taster')]: bo },
          lines: [],
        }),
      );
      assert.ok(seen.status === 'ready', J(seen));
      assert.deepEqual(
        seen.differs.map(({ column, given, ours }) => [column, given, ours]),
        [
          ['Taster', 'Bo', 'Ann'],
          ['Table note', 'Gate 4', 'Gate 9'],
        ],
      );
    });
  },
);

test(
  'five hundred lines, and one more is refused',
  { timeout: 600_000 },
  async (t) => {
    await withTeaHouse('record-copy-large', async (w) => {
      const { recordWithLines, stepButtons } = w.app.runtime;
      const grower = await w.make(GROWER, {
        name: 'Grower',
        usual_price: '2.5',
      });
      const big = await w.as('manager', async (view) => {
        const request = {
          entityId: `${N}entity.${BLEND}`,
          company: COMPANY,
          key: randomUUID(),
          channel: 'UI' as const,
          values: {
            [field(BLEND, 'name')]: 'The big one',
            [field(BLEND, 'served_on')]: '2026-03-04',
          },
          lines: [
            {
              entityId: `${N}entity.${LEAVES}`,
              rows: Array.from({ length: 500 }, (_, at) => ({
                values: {
                  [field(LEAVES, 'description')]: `Leaf ${String(at + 1)}`,
                  [field(LEAVES, 'grams')]: '1',
                  [field(LEAVES, 'price')]: '2',
                },
                links: { [link(LEAVES, 'grower')]: grower },
              })),
            },
          ],
        };
        const seen = await recordWithLines.look(view, request);
        assert.ok(seen.status === 'ready', J(seen));
        const made = await recordWithLines.make(view, request, seen.seen);
        assert.ok(made.status === 'made', J(made));
        return made.recordId;
      });
      const at = {
        surfaceId: `${N}surface.${BLEND}_detail`,
        actionId: placedButton('copyRecord', BLEND, 'detail'),
        company: COMPANY,
        recordId: big,
        rowId: null,
      };
      const answers = { copy: FOR_GUEST, to: '', name: '' };
      const look = (requestKey: string) =>
        w.as('manager', (view) =>
          stepButtons.read(
            view,
            at,
            { answers, search: {} },
            false,
            undefined,
            requestKey,
          ),
        );
      const key = randomUUID();
      let from = performance.now();
      const seen = await look(key);
      assert.ok(seen?.kind === 'review', J(seen));
      const today = seen.parts.find(
        (part) =>
          part.kind === 'table' && part.title === 'What is different today',
      );
      assert.ok(today?.kind === 'table');
      assert.equal(today.rows.length, 500, 'every one can be read');
      const looked = performance.now() - from;
      from = performance.now();
      const done = await w.as('manager', (view) =>
        stepButtons.confirm(view, at, answers, {
          digest: seen.digest,
          // As the page sends it back.
          proof: seen.proof,
          requestKey: key,
          carry: null,
        }),
      );
      assert.ok(done?.kind === 'done', J(done));
      t.diagnostic(
        `500 lines at today’s prices: review ${String(Math.round(looked))} ms, yes ${String(Math.round(performance.now() - from))} ms`,
      );
      await w.make(
        LEAVES,
        { line_number: '501', grams: '1', price: '2' },
        { parent: big, grower },
      );
      const count = await w.rows(BLEND);
      const more = await look(randomUUID());
      assert.ok(more?.kind === 'refused', J(more));
      assert.match(more.sentence, /At most 500 lines can be made at once/u);
      assert.equal(await w.rows(BLEND), count);
    });
  },
);
