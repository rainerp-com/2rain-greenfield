/** `node --import tsx .../acts.ts`: acts that are wrong and what `checkAct` says; `reference`: what its own `completeAct` does with every shown box filled. */
import { checkAct, completeAct, type ActContract, type Behavior, type BehaviorChoice } from '../../../../packages/canonical-model/src/act-behavior.js';
const one = (id: string, more: Partial<Behavior> = {}): Behavior => ({ id, label: id, ...more });
const pick = (id: string, answers: Behavior[], more: Partial<BehaviorChoice> = {}): BehaviorChoice => ({ id, label: id, width: 'company', answers, ...more });
const need = (value: string, when?: Record<string, string[]>) => ({ value, refusal: `lantern.${value}`, ...(when ? { when } : {}) });
const box = (value: string, more = {}) => ({ value, must: true, ...more });
const act = (always: Behavior[], choices: BehaviorChoice[] = [], more: Partial<ActContract> = {}): ActContract => ({
  act: 'light', label: 'light', values: Object.fromEntries(['oil', 'wick', 'place', 'day', 'photo', 'reason'].map((v) => [v, `the ${v}`])), always, choices, ...more });
interface Case { key: string; right: string; contract: ActContract; chosen?: Record<string, string>; fillers?: Parameters<typeof completeAct>[3]; own?: Behavior[]; given?: Record<string, unknown> }
const cases: Case[] = [
  { key: 'two fillers wait for each other', right: 'the wick is worked out from the oil and the oil from the wick; no box for either',
    contract: act([one('core', { needs: [need('oil'), need('wick')], fills: [{ value: 'oil', with: 'fromWick' }, { value: 'wick', with: 'fromOil' }] })]),
    fillers: { fromWick: (v) => v.wick, fromOil: (v) => v.oil } },
  { key: 'a filler that may find nothing', right: '“the one place”, in a company with two; the box says what empty means, not that it may be needed',
    contract: act([one('core', { needs: [need('place')], shows: [box('place', { must: false, empty: 'the one place' })], fills: [{ value: 'place', with: 'thePlace', whenEmpty: true }] })]),
    fillers: { thePlace: () => undefined }, given: {} },
  { key: 'filled in and refused', right: 'the platform fills in the day, and “closed” refuses any day',
    contract: act([one('core', { fills: [{ value: 'day', with: 'now' }] })], [pick('week', [one('open'), one('closed', { refuses: [{ value: 'day', refusal: 'lantern.closed' }] })])]),
    chosen: { week: 'closed' }, fillers: { now: () => '2026-12-30' } },
  { key: 'a box nothing uses, with words', right: 'a box for a photo; no behavior uses a photo; it carries the words “none”',
    contract: act([one('core', { needs: [need('oil')], shows: [box('oil'), box('photo', { must: false, empty: 'none' })] })]), given: { oil: 1, photo: 'x' } },
  { key: 'a must that hangs on a number', right: 'above 100 a reason is needed; the contract has no word for it, so nobody is told',
    contract: act([one('core', { needs: [need('oil')], shows: [box('oil')] })]), given: { oil: 500 } },
  { key: 'one wants above what the other allows', right: '“big” takes only above 100, “small lamp” only up to 50; both ask for the oil',
    contract: act([one('core', { needs: [need('oil')], shows: [box('oil')] })], [pick('size', [one('big, above 100')]), pick('lamp', [one('small lamp, up to 50')])]),
    chosen: { size: 'big, above 100', lamp: 'small lamp, up to 50' }, given: { oil: 200 } },
  { key: 'two questions wait for each other', right: 'how the oil is followed is known after the wick, how the wick is followed after the oil; each box stands under the other answer',
    contract: act([one('core', { needs: [need('oil'), need('wick')] })], [
      pick('oilHow', [one('a', { shows: [box('oil')] }), one('b', { shows: [box('oil')] })], { after: 'wick', width: 'item' }),
      pick('wickHow', [one('c', { shows: [box('wick')] }), one('d', { shows: [box('wick')] })], { after: 'oil', width: 'item' })]),
    chosen: { oilHow: 'a', wickHow: 'c' }, given: { oil: 1, wick: 1 } },
  { key: 'who may see the box', right: 'the cost is a must and the storeman may not see costs: the contract has no word for who',
    contract: act([one('core', { needs: [need('oil')], shows: [box('oil')] })]), given: { oil: 1 } },
  { key: 'code that is not there', right: '“runs” names a program no engine has',
    contract: act([one('core', { runs: ['nothing.like.it'] })]) },
  { key: 'two companies, two answers', right: 'company A follows by batch, B does not; the act moves from A to B, so both hold at once',
    contract: act([one('core')], [pick('batch', [one('on', { needs: [need('wick')], shows: [box('wick')] }), one('off', { refuses: [{ value: 'wick', refusal: 'lantern.noBatch' }] })])]),
    chosen: { batch: 'on' }, given: { wick: 1 } },
  { key: 'control: hidden must', right: 'needed, no box', contract: act([one('core', { needs: [need('oil')] })]) },
  { key: 'control: refused and needed', right: 'dead end', contract: act([one('core', { needs: [need('oil')], refuses: [{ value: 'oil', refusal: 'x' }], shows: [box('oil')] })]) },
];
void (async () => {
for (const { key, right, contract, chosen = {}, fillers = {}, own = [], given = {} } of cases) {
  const { faults } = checkAct(contract, own.length ? { own } : {});
  let reference: string;
  try { reference = `takes ${JSON.stringify(await completeAct(contract, chosen, given, fillers, own))}`; } catch (e) { reference = `refuses: ${(e as Error).message}`; }
  console.log(`${faults.length ? 'noticed ' + faults.map((f) => f.fault).join(', ') : '*** NOTHING FOUND'} | ${key}\n   is: ${right}\n   reference: ${reference}`);
}
})();
