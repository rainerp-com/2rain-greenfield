/**
 * MENU-COUNT-1: the shop of the first page with numbers in its menu. Test
 * words only: no runtime code knows them.
 */
import {
  countChoices,
  menuEntries,
} from '../../packages/canonical-model/src/menu-count.js';
import {
  callsHelper,
  helperKeeps,
  MORE,
  officeRole,
  PART,
  ROUND,
  surface,
  TRADES,
} from './first-page-fixture.js';
import {
  JOB,
  MACHINE,
  ownJobs,
  roleReadsRelease,
} from './role-reads-fixture.js';

type Row = Record<string, unknown>;
export const JOBS = surface(`${JOB}_list`);
export const ROUNDS = surface(`${ROUND}_list`);
export const MACHINES = surface(`${MACHINE}_list`);
/** A list the shipped application has. */
export const READY = surface('item_list');
export const showCount = (entry: string, counts?: string, more: Row = {}) => ({
  kind: 'declareMenuCount',
  entry,
  ...(counts && { counts }),
  ...more,
});
export const urgent = (authored: Row): string =>
  countChoices(authored).find(({ label }) => label === 'Jobs, Urgent')!.value;

/** Jobs say how many there are (0 as well), machines how many of the jobs are
 * urgent, rounds how many machines, and a ready list how many rounds. */
let made: unknown;
export const menuCountRelease = () =>
  (made ??= roleReadsRelease(
    ...TRADES,
    ...MORE,
    officeRole,
    callsHelper,
    ownJobs,
    ...helperKeeps,
    showCount(JOBS, PART.jobs, { zero: 'yes' }),
    (authored: Row) => showCount(MACHINES, urgent(authored)),
    showCount(ROUNDS, PART.machines),
    showCount(READY, `card ${ROUNDS}`),
  ));

/** A menu that is full: twelve entries, each with a count of its own. */
const FULL = [
  ...['Calls', 'Closed days', 'Crates', 'Items', 'Jobs', 'Locations'],
  ...['Machines', 'Rounds', 'Visits'],
];
let full: unknown;
export const fullMenuRelease = () =>
  (full ??= roleReadsRelease(
    ...TRADES,
    ...MORE,
    officeRole,
    ...[...FULL, 'Price lists', 'Tax codes', 'Stock counts'].map(
      (label, at) => (authored: Row) =>
        showCount(
          menuEntries(authored).find((one) => one.label === label)!.entry,
          countChoices(authored).find(
            (one) =>
              one.label ===
              (FULL[at] ??
                ['Jobs, Urgent', 'Items, Stocked', 'Stock counts'][
                  at - FULL.length
                ]),
          )!.value,
          { zero: 'yes' },
        ),
    ),
  ));
