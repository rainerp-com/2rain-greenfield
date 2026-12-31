/** READ-SAY-BOOK: what the check says of the designs, and of the codes that I
 * found unstated. From the root: `node --import tsx reviews/SAY-BOOK/check.mts`. */
import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { BUSINESS_ZONE } from '../../packages/canonical-model/src/config-blocks-booking.js';
import { LINKED_WORKER } from '../../packages/canonical-model/src/config-blocks-clock.js';
import { CALENDAR } from '../../packages/canonical-model/src/config-contract.js';
import {
  bookingDesign,
  conditionless,
  fullWatch,
} from '../../test/helpers/config-booking.js';
import { operation } from '../../test/helpers/config-made-up.js';
import { DESIGNS } from './designs.js';

const say = (words: string) => process.stdout.write(`${words}\n`);
const company = {
  name: 'north',
  setUp: [BUSINESS_ZONE.id, LINKED_WORKER.id, CALENDAR.id],
};
const MINE = /custom_(bike|hire|tool|rental|repair|tent|party)/u;
const short = (one: string) => one.split('custom_')[1] ?? one;
for (const [name, design] of Object.entries(DESIGNS))
  for (const [words, made] of [
    ['as it is', design()],
    ['without when a button is there', conditionless(design())],
  ] as const) {
    const { types, findings, hints, can } = checkConfig(made, {
      companies: [company],
    });
    say(`\n== ${name}, ${words}`);
    for (const [one, verdict] of types)
      if (MINE.test(one)) say(`${short(one)}: ${verdict}`);
    for (const one of findings.filter((f) => MINE.test(JSON.stringify(f))))
      say(`  ${one.answer} ${one.question}: ${one.story} | ${one.cure}`);
    for (const { act, by } of can)
      if (/hold|start|clock|action/u.test(act.actId) && MINE.test(act.actId))
        say(`  can ${short(act.actId)}: ${by.join(', ')}`);
    if (words === 'as it is')
      for (const { subject, story } of hints)
        if (
          MINE.test(subject) &&
          /size|finish|end|_hold/u.test(subject + story)
        )
          say(`  hint ${short(subject)}: ${story}`);
  }

say('\n== codes, in what is stated of the act');
for (const [design, act, codes] of [
  ...(
    [
      ['hold', 'capacityTaken', 'possessionAlreadyRecorded', 'unitOutage'],
      ['change_interval', 'capacityTaken'],
      ['exchange', 'capacityTaken', 'historicalOverlap'],
      ['start', 'capacityTaken', 'newEndTaken', 'historicalOverlap'],
    ] as const
  ).map(
    ([does, ...of]) =>
      [bookingDesign(fullWatch()), `watch_lamp_${does}`, of] as const,
  ),
  [DESIGNS.E1!(), 'repair_action_finish', ['MODULE_RECORD_STILL_HAS']],
  [DESIGNS.E1!(), 'party_action_end', ['MODULE_MOVE_BOOKINGS_OPEN']],
  [DESIGNS.R2!(), 'rental_action_finish', ['MODULE_MOVE_BOOKINGS_OPEN']],
] as const) {
  const stated = JSON.stringify(together(design).acts.get(operation(act)));
  say(
    `${act}: ${codes.map((one) => `${one} ${String(stated.includes(one))}`).join(', ')}`,
  );
}
