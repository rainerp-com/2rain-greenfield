// postgres-suite: postgres-878 (estimate 90 s)
/**
 * OUTSIDE-1-B1, the bare number: things of a kind, three of them, asked about by
 * a page of the company's own. However many are free, the answer to the same
 * question is the same to the byte; how many there are is told to nobody.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { freeQuestionId } from '../../packages/canonical-model/src/booking-free-question.js';
import { ownPagesOf } from '../../packages/canonical-model/src/own-page.js';
import type { TryPart } from '../../packages/canonical-model/src/page-parts.js';
import { COMPANY } from '../agent/agent-world.js';
import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import { FROM, kindYard, TO } from '../helpers/kind-count-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { entity } from '../helpers/proof-names.js';
import { KIND } from '../helpers/several-units.js';

const SAID = { yes: 'It is there', no: 'It is not', unsure: 'Ring us' };
const page = {
  name: 'A page that asks',
  draft: (authored: Record<string, unknown>) => ({
    kind: 'declareFirstPage',
    title: 'Counter',
    roles: [(authored.staffRoles as { roleKey: string }[])[0]!.roleKey],
    asks: [{ question: freeQuestionId(entity(KIND)), ...SAID, most: 4 }],
    parts: ['question 1'],
  }),
};
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

test('how many are free is told to nobody', { timeout: 900_000 }, (t) =>
  withProofWorld('try-it-count', [...KIND_STEPS('stop'), page], async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await kindYard(w);
    const ask = (...howMany: readonly string[]) =>
      w.world.runtime.entry.run(manager, async (view) => {
        const part = ownPagesOf(view.projections.surface.payload)[0]!
          .parts[0] as TryPart;
        const answers = Object.fromEntries([
          ['from', FROM],
          ['until', TO],
          ...howMany.flatMap((many, at) => [
            [`lines.${String(at)}.thing`, y.kind],
            [`lines.${String(at)}.howMany`, many],
          ]),
        ]) as Record<string, string>;
        const shown = await w.world.runtime.engineQuestions(
          view,
          part,
          COMPANY,
          { answers, find: '', asks: true },
        );
        assert.ok(shown?.said, JSON.stringify(shown));
        const { at, ...said } = shown.said;
        assert.ok(at);
        return {
          words: said.lines.map(({ words }) => words),
          whole: JSON.stringify({ ...shown, said }),
        };
      });

    await t.test('enough, too few, and above what may be asked', async () => {
      assert.equal(await y.free(), 3);
      assert.deepEqual((await ask('3')).words, [SAID.yes]);
      assert.deepEqual((await ask('4')).words, [SAID.no]);
      assert.deepEqual((await ask('5')).words, [SAID.unsure]);
      // Two lines about one kind are counted together.
      assert.deepEqual((await ask('2', '2')).words, [SAID.no, SAID.no]);
      assert.deepEqual((await ask('1', '2')).words, [SAID.yes, SAID.yes]);
    });

    await t.test('the same answer with three free and with two', async () => {
      const three = await ask('1');
      const line = await y.lineOf('Alder');
      assert.equal(await line.asks.hold('1'), 'succeeded');
      assert.equal(await y.free(), 2);
      const two = await ask('1');
      assert.deepEqual(two.words, [SAID.yes]);
      assert.equal(two.whole, three.whole);
      assert.doesNotMatch(two.whole, /available|freeUnits|segments|fits/u);
      assert.deepEqual((await ask('3')).words, [SAID.no]);
    });
  }),
);
