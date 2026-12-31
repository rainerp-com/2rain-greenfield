/** READ-SAY-BOOK: each option of a booking and of a clock, written into a design
 * one by one (not published), and what the check then says beside what it said;
 * then what a booking keeps others from, where it holds and where it does not.
 * From the root: `node --import tsx reviews/SAY-BOOK/options.mts`. */
import { checkConfig } from '../../packages/canonical-model/src/config-check.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { LINKED_WORKER } from '../../packages/canonical-model/src/config-blocks-clock.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import type { Row } from '../../test/helpers/company-rule-fixture.js';
import {
  beaconVoyage,
  bookingDesign,
  conditionless,
  errands,
  fullWatch,
  lampWatch,
  linedRound,
  ratedShifts,
  shifts,
} from '../../test/helpers/config-booking.js';
import { entity, field, relation } from '../../test/helpers/config-made-up.js';

const say = (words: string) => process.stdout.write(`${words}\n`);
const company = {
  name: 'north',
  setUp: [BUSINESS_ZONE.id, LINKED_WORKER.id, CALENDAR.id],
};
const look = (design: Row, type: string) => {
  const { types, findings } = checkConfig(design, { companies: [company] });
  return {
    verdict: String(types.get(entity(type))),
    stories: findings
      .filter((one) => /custom_/u.test(JSON.stringify(one)))
      .map((one) => `${one.answer}: ${one.story}`),
  };
};
const sweep = (
  name: string,
  design: Row,
  type: string,
  key: 'booking' | 'timeClock',
  options: readonly (readonly [string, (one: Row, all: Row) => unknown])[],
) => {
  const before = look(design, type);
  say(`\n== ${name}: ${before.verdict}`);
  for (const [words, change] of options) {
    const copy = structuredClone(design);
    let hit = 0;
    for (const op of copy.operations as Row[]) {
      const one = op[key] as Row | undefined;
      if (one && (one.ownerEntity ?? one.entityId) === entity(type))
        if (change(one, copy) !== false) hit += 1;
    }
    const after = look(copy, type);
    const fresh = after.stories.filter((one) => !before.stories.includes(one));
    say(
      `${words} (${String(hit)}): ${after.verdict}${fresh.length ? ` | ${fresh[0]!.slice(0, 210)}` : ' | SILENT'}`,
    );
  }
};
const on = (operation: string, work: (one: Row) => void) => (one: Row) =>
  one.operation === operation ? work(one) : false;
sweep(
  'a booking',
  conditionless(bookingDesign(lampWatch())),
  'watch',
  'booking',
  [
    ['more than there is', on('hold', (b) => (b.overbook = true))],
    ['by the amount', (b) => (b.kind = 'pool')],
    ['by the kind', (b) => (b.kind = 'class')],
    [
      'stock moves with it',
      on('start', (b) => (b.stock = { operationId: 'x' })),
    ],
    ['a loss', on('return', (b) => (b.records = 'losses'))],
    [
      'nobody is asked to hand it over',
      (b) => (b.fulfilmentMode = 'scheduled'),
    ],
    ['held one second', (b) => (b.holdSeconds = 1)],
    ['late with a new end', on('start', (b) => (b.lateEnd = true))],
    [
      'only a list beside it',
      on('hold', (b) => {
        b.resourceEligibility = {
          ...{ source: 'related', required: false, queryId: 'q' },
          ...{ relationId: relation('x'), fieldId: field('lamp_name') },
          workFields: [field('watch_name')],
        };
      }),
    ],
    [
      'charged by its use',
      (b, all) => {
        all.billingPlans = [{ planId: 'x', recordTypeId: b.ownerEntity }];
      },
    ],
  ],
);
sweep('a clock', conditionless(bookingDesign(shifts())), 'shift', 'timeClock', [
  ...(
    [
      ['a photo at the end', { atEnd: [{ fieldId: 'f', kind: 'photo' }] }],
      ['breaks', { breaks: { name: 'Break', pressed: true } }],
      ['late', { late: { after: '08:00', words: 'Why' } }],
      ['over the plan', { over: { fieldId: 'f', words: 'Why' } }],
      ['approved', { approve: { every: 'week', from: '2026-01-05' } }],
      ['was approved', { wasApproved: true }],
    ] as const
  ).map(
    ([words, asks]) =>
      [words, on('clockIn', (one) => (one.asks = asks))] as const,
  ),
  [
    'work named there',
    on('clockIn', (one) => (one.named = { textFieldId: 'f' })),
  ],
  ['the day starts it', on('clockIn', (one) => (one.startsWithJob = { x: 1 }))],
  ['the day ends it', on('clockOut', (one) => (one.jobAtEnd = 'asks'))],
  [
    'the clock moves with a person',
    (_one, all) => ((all.timeClockRules as Row).overlap = 'switch'),
  ],
  [
    'several at once',
    (_one, all) => ((all.timeClockRules as Row).overlap = 'allow'),
  ],
  [
    'people correct their own',
    (_one, all) => ((all.timeClockRules as Row).selfCorrect = 'ownOpenEnd'),
  ],
]);
sweep(
  'a rate',
  conditionless(bookingDesign(ratedShifts())),
  'shift',
  'timeClock',
  [
    [
      'for a sort of work',
      on('setRate', (one) => (one.by = [{ fieldId: 'f' }])),
    ],
  ],
);

say('\n== what a booking keeps others from');
for (const [name, design] of [
  ['lamp', lampWatch()],
  ['full', fullWatch()],
  ['voyage', beaconVoyage()],
  ['voyage, let go outside', beaconVoyage({ release: true })],
  ['round', linedRound()],
  ['errands', errands()],
] as const) {
  const made = conditionless(bookingDesign(design));
  const { types, findings, hints } = checkConfig(made, {
    companies: [company],
  });
  say(
    `${name}: ${[...types]
      .filter(([one]) => one.includes('custom_'))
      .map(([one, v]) => `${one.split('custom_')[1]!} ${v}`)
      .join(', ')}`,
  );
  for (const one of findings)
    if (one.answer === 'doesNotHold') say(`   WRONG ${one.story}`);
  for (const { subject, story } of hints)
    if (/booked/u.test(story))
      say(`   ${subject.split('custom_')[1]!}: ${story}`);
}
