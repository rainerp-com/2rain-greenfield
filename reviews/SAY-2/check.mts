/** READ-SAY-2: what the check says of the four designs, of the codes that I
 * looked for, and of each option of a take. Run it from the root:
 * `node --import tsx reviews/SAY-2/check.mts designs` (or `untold`, `codes`,
 * `options`). */
import {
  checkConfig,
  together,
  type CheckInput,
} from '../../packages/canonical-model/src/config-check.js';
import { stockActOn } from '../../packages/canonical-model/src/config-blocks-books.js';
import { STOCK_SETTING } from '../../packages/canonical-model/src/config-blocks-goods.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import { operation } from '../../test/helpers/config-made-up.js';
import { DESIGNS } from './designs.js';

const say = (words: string) => process.stdout.write(`${words}\n`);
const short = (one: string) => one.split('custom_')[1] ?? one;
const told = (stock?: string, on: readonly string[] = []): CheckInput => ({
  companies: [
    {
      name: 'north',
      settings: {
        books: stock === 'yes' ? 'begun' : 'notBegun',
        ...(stock === undefined ? {} : { [STOCK_SETTING]: stock }),
      },
      setUp: [CALENDAR.id, ...on.map(stockActOn)],
    },
  ],
});
const SLIPS = ['slip_take', 'return_put_back'].map((one) =>
  operation(`kite_builds_lines_stock_${one}`),
);
const report = (name: string, design: Row, input: CheckInput) => {
  const { types, findings, hints, can } = checkConfig(design, input);
  const mine = (one: unknown) => JSON.stringify(one).includes('custom_kite');
  say(`\n== ${name}`);
  for (const [one, verdict] of types)
    if (mine(one)) say(`${short(one)}: ${verdict}`);
  for (const one of findings.filter(mine))
    say(`  ${one.answer} ${short(one.subject)}: ${one.story} | ${one.cure}`);
  for (const { act, by } of can)
    if (/custom_kite.*(stock|action)/u.test(act.actId))
      say(`  can ${short(act.actId)}: ${by.join(', ')}`);
  for (const { subject, story } of hints.filter(mine))
    if (/stock|action_open|_update/u.test(subject))
      say(`  hint ${short(subject)}: ${story}`);
};
const part = process.argv[2] ?? 'designs';
if (part === 'designs')
  for (const [name, design] of Object.entries(DESIGNS))
    report(name, design(), name === 'R2' ? told('yes', SLIPS) : told('no'));
if (part === 'untold') {
  report('R2, nobody said whether it is in the books', DESIGNS.R2!(), told());
  report('R2, in the books, nothing switched on', DESIGNS.R2!(), told('yes'));
}

if (part === 'codes')
  say('\n== codes, in the act or in what is not known of its type');
for (const [name, act, codes] of part !== 'codes'
  ? []
  : ([
      [
        'R1',
        'kite_repairs_lines_stock_slip_take',
        [
          ...[
            'FULFILLMENT_RESERVATION_SHORTAGE',
            'INVENTORY_DOCUMENT_UNAVAILABLE',
          ],
          ...['INVENTORY_STOCK_BOOKED', 'INVENTORY_STOCK_HELD'],
          ...['INVENTORY_LOT_EXPIRED', 'INVENTORY_STOCK_NEGATIVE'],
        ],
      ],
      [
        'W1',
        'kite_builds_lines_stock_slip_take',
        ['stockCost', 'INVENTORY_DOCUMENT_UNAVAILABLE'],
      ],
      [
        'W1',
        'kite_builds_lines_stock_return_put_back',
        ['stockCost', 'INVENTORY_DOCUMENT_UNAVAILABLE'],
      ],
    ] as const)) {
  const design = DESIGNS[name]!();
  const needs = JSON.stringify(together(design).acts.get(operation(act)));
  const { findings } = checkConfig(design, told('no'));
  const { entityId } = together(design).acts.get(operation(act))!;
  const open = JSON.stringify(
    findings.filter((one) => JSON.stringify(one).includes(entityId)),
  );
  for (const code of codes)
    say(
      `${name} ${act} ${code}: act ${String(needs.includes(code))}, not known ${String(open.includes(code))}`,
    );
}

const X = 'northstar.app:field.custom_kite_repairs_lines_note';
const at = (design: Row, does: string) =>
  (design.operations as Row[]).find(
    ({ operationId }) =>
      operationId === operation(`kite_repairs_lines_stock_${does}`),
  )!;
type Work = (host: Row, design: Row) => unknown;
const hold =
  (more: Row): Work =>
  (host) =>
    Object.assign(host.hold as Row, more);
const ON = {
  relation: 'northstar.app:relation.custom_kite_sales_lines_parent',
  arrivalStates: ['northstar.app:state.custom_kite_repairs_open'],
  releaseMoves: [],
};
const OPTIONS: Record<string, Work> = {
  'as it is': () => undefined,
  limitPerSlip: (one) => (one.limitPerSlip = X),
  sets: (one) => (one.sets = { any: X }),
  itemLater: (one) => (one.itemLater = { setBy: X, words: X }),
  costPlan: (one) => (one.costPlan = { state: X, states: [X] }),
  costFor: (one) => (one.costFor = { relation: X }),
  linesFollow: (one) => (one.linesFollow = { held: true }),
  waitingStates: hold({ waitingStates: [X] }),
  approvedMoves: hold({ approvedMoves: [X] }),
  declineMoves: hold({ declineMoves: [X] }),
  inFlight: hold({ inFlight: { held: [], unheld: [X], declined: [] } }),
  'orderedOn.direct': (one) => (one.orderedOn = { ...ON, direct: {} }),
  'orderedOn.keptReleases': (one) =>
    (one.orderedOn = { ...ON, keptReleases: [X] }),
  'orderedOn.waits': (one) =>
    (one.orderedOn = { ...ON, waits: { from: X, states: [X] } }),
  beforeApproval: (one) =>
    (one.beforeApproval = { takeStates: [X], holdMoves: [X] }),
  'whose cost, on the slip': (_, design) =>
    ((at(design, 'slip_take').documentPosting as Row).costObjectLink = X),
  'something nobody knows, on the record': (one) => (one.brandNew = true),
  'something nobody knows, on the return': (_, design) =>
    (((at(design, 'draft_take').lineStock as Row).return as Row).brandNew =
      true),
};
if (part === 'options') {
  const known = new Set<string>();
  for (const [name, work] of Object.entries(OPTIONS)) {
    const design = structuredClone(DESIGNS.R1!());
    work((at(design, 'draft_take').lineStock as Row).host as Row, design);
    const { findings } = checkConfig(design, told('no'));
    const more = findings.filter(
      ({ subject, story }) => !known.has(`${subject} ${story}`),
    );
    if (name === 'as it is')
      for (const { subject, story } of findings)
        known.add(`${subject} ${story}`);
    say(
      `${name}: ${
        name === 'as it is'
          ? String(findings.length)
          : more
              .map(({ answer, story }) => `${answer}: ${story}`.slice(0, 210))
              .slice(0, 2)
              .join(' // ') || 'SILENT'
      }`,
    );
  }
}
