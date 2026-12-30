/**
 * BEHAVE-1: how long the check takes, and from how many combinations of ONE value
 * on it no longer lists them.
 *   node --import tsx docs/design-notes/behave/measure-check.ts
 */
import {
  BEHAVIOR_LISTED_AT_MOST,
  checkAct,
  type ActContract,
} from '../../../packages/canonical-model/src/act-behavior.js';
import {
  MAKE_BOOKING,
  MAKE_BOOKING_TODAY,
} from '../../../packages/postgres-provider/src/booking-make-behavior.js';
import {
  CORRECT_STOCK,
  CORRECT_STOCK_TODAY,
} from '../../../packages/postgres-provider/src/stock-correct-behavior.js';

const took = (act: ActContract, atMost?: number) => {
  const times: number[] = [];
  let answer = checkAct(act, {}, atMost);
  for (let n = 0; n < (atMost ? 1 : 200); n++) {
    const began = performance.now();
    answer = checkAct(act, {}, atMost);
    times.push(performance.now() - began);
  }
  times.sort((a, b) => a - b);
  return { answer, ms: times[Math.floor(times.length / 2)]! };
};
console.log('act | choices | answers | combinations | listed | faults | ms');
for (const act of [CORRECT_STOCK_TODAY, CORRECT_STOCK, MAKE_BOOKING_TODAY, MAKE_BOOKING]) {
  const { answer, ms } = took(act);
  const answers = act.choices.reduce((n, c) => n + c.answers.length, 0);
  console.log([act.label, act.choices.length, answers, answer.combinations, answer.listed, answer.faults.length, ms.toFixed(2)].join(' | '));
}
/** The worst there is: one value that every choice speaks of, each answer in a
 * way of its own, and a fault only where all of them come together. */
const worst = (choices: number): ActContract => ({
  act: 'measure', label: 'measure', values: { v: 'v' },
  always: [
    { id: 'box', label: 'box', shows: [{ value: 'v', must: true }] },
    { id: 'need', label: 'need', needs: [{ value: 'v', refusal: 'r' }] },
  ],
  choices: Array.from({ length: choices }, (_, i) => ({
    id: `c${String(i)}`, label: `c${String(i)}`, width: 'company' as const,
    answers: ['a', 'b', 'c'].map((id) => ({
      id, label: id,
      ...(i === 0 && id === 'a' && {
        refuses: [{ value: 'v', refusal: 'r', when: Object.fromEntries(Array.from({ length: choices - 1 }, (_, k) => [`c${String(k + 1)}`, ['a']])) }],
      }),
      ...(id === 'b' && { refuses: [{ value: 'v', refusal: 'r', when: { [`c${String((i + 1) % choices)}`]: [] } }] }),
    })),
  })),
});
console.log('\nchoices that touch one value | combinations listed | faults | ms');
for (const choices of [4, 6, 8, 10, 11, 12, 13]) {
  const { answer, ms } = took(worst(choices), 5_000_000);
  console.log([choices, answer.listed, answer.faults.map((f) => f.fault).join(), ms.toFixed(0)].join(' | '));
}
console.log(`\nlisted at most: ${String(BEHAVIOR_LISTED_AT_MOST)}`);
