/**
 * The reading half of `outside-doors-source.ts`: `outside_door_shown`, the one
 * function that says whether pages are open, asked for each group of people as
 * the person looking. It takes a step of its own, before the list's snapshot.
 */
import {
  DOOR_PEOPLE,
  DOOR_STATES,
  DOORS,
  DOORS_PROVIDER,
} from '../../canonical-model/src/outside-doors-source.js';
import {
  OUTSIDE_AUDIENCES,
  type OutsideAudience,
} from '../../canonical-model/src/outside-view-schema.js';
import {
  registerEngineSourceReader,
  type EngineRelation,
} from './engine-source-reads.js';
import {
  createOutsideDoorsGateway,
  type OutsideDoorShown,
} from './outside-door.js';

type Door = NonNullable<OutsideDoorShown['door']>;
const WHY: Readonly<Record<NonNullable<Door['dark' | 'stopReason']>, string>> =
  {
    owner: 'An owner closed them',
    closed: 'An owner closed them',
    replaced: 'They were opened anew',
    checking: 'The design that is live now is being checked',
    word: 'Whoever set this system up has closed them',
    restored: 'A backup was put back since; an owner opens them again',
    account: 'The account of whoever opened them has ended',
    seat: 'Whoever opened them is no longer an owner',
    company: 'Whoever opened them may no longer see this company',
    right: 'Whoever opened them may no longer read something they show',
    archived: 'The company was archived',
  };
/** Dark for a while; everything else that darkens a door wants an owner. */
const PASSES = new Set<Door['dark']>(['checking', 'word', 'restored']);

const stateOf = (door: OutsideDoorShown['door']): string => {
  if (!door) return DOOR_STATES.never;
  if (door.state === 'live' && door.dark === null) return DOOR_STATES.open;
  return door.state === 'live' && PASSES.has(door.dark)
    ? DOOR_STATES.dark
    : DOOR_STATES.closed;
};

/** One row for each group of people whose pages this person may be told of. */
export async function doorRows(
  shownTo: (audience: OutsideAudience) => Promise<OutsideDoorShown | null>,
): Promise<Extract<EngineRelation, { readonly kind: 'rows' }>['rows']> {
  const rows = [];
  for (const audience of OUTSIDE_AUDIENCES) {
    const shown = await shownTo(audience);
    // Not opened in this installation, or not a company of this person.
    if (!shown) continue;
    const { door } = shown;
    const state = stateOf(door);
    const why = door && (door.stopReason ?? door.dark);
    rows.push({
      rowId: audience,
      values: {
        [DOORS.people]: DOOR_PEOPLE[audience],
        [DOORS.state]: state,
        [DOORS.since]: door?.openedAt ?? null,
        [DOORS.by]: door?.openedBy ?? null,
        [DOORS.ended]: door?.stoppedAt ?? null,
        [DOORS.why]:
          why && state !== DOOR_STATES.open ? (WHY[why] ?? null) : null,
        [DOORS.leftOut]:
          door?.leftOut.map(({ label }) => label).join(', ') || null,
      },
    });
  }
  return rows;
}

registerEngineSourceReader({
  provider: DOORS_PROVIDER,
  prepare: async ({ view, company, pool }) => {
    const doors = createOutsideDoorsGateway(pool);
    return {
      kind: 'rows',
      rows: await doorRows((audience) =>
        doors.shown(view as never, company, audience),
      ),
    };
  },
});
