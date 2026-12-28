/**
 * RECORD-FOLLOWS-1: what the author and the approver read of "a record that
 * follows": when one is made, what moves, what calls it off, and that nothing
 * runs by itself.
 */
import {
  bindRecordFollowers,
  recordFollowersOf,
  stoppingRoles,
  withArticle,
  type BoundFollower,
} from '../../canonical-model/src/record-follower.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const either = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;

/** Definitions are compared as they stand; one that does not bind says nothing. */
function bound(def: Row): readonly BoundFollower[] {
  try {
    return bindRecordFollowers(def);
  } catch {
    return [];
  }
}

/** Whether an engine posts records of one of these types to stock or the books. */
const posts = (def: Row, types: readonly (string | undefined)[]): boolean =>
  rows(def, 'operations').some((op) =>
    types.includes(
      String(
        ((op.documentPosting as Row | undefined)?.header as Row | undefined)
          ?.entity,
      ),
    ),
  ) ||
  rows(def, 'openItems').some((one) => types.includes(String(one.entityId)));

/** RECORD-FOLLOWS-2: other rules whose records stand in the same list. */
function beside(def: Row, one: BoundFollower): string {
  const others = bound(def).filter(
    ({ entityId, operationId }) =>
      entityId === one.entityId && operationId !== one.operationId,
  );
  return others.length
    ? `In the same list stand also: ${others.map(({ label, sourceLabel }) => `${label} of ${withArticle(sourceLabel)}`).join(', ')}.`
    : '';
}

function sentence(def: Row, one: BoundFollower): string {
  const named = (list: string, key: string, id: string | undefined) =>
    `“${String(rows(def, list).find((row) => row[key] === id)?.label ?? id)}”`;
  const field = (id: string) => named('fields', 'fieldId', id);
  const action = (id: string) => named('operations', 'operationId', id);
  const stages = (ids: readonly string[]) =>
    either(
      ids.map((id) => {
        const state = rows(def, 'stateMachines')
          .flatMap((machine) => rows(machine, 'states'))
          .find((row) => row.stateId === id);
        return `“${String(state?.label ?? id)}”`;
      }),
    );
  const role = stoppingRoles(def, one.sourceEntityId).find(
    ({ id }) => id === one.date?.stopOf,
  )?.label;
  const { sourceLabel: source, label: made, date, stateIds, above } = one;
  const when = [
    // RENT-STOPS-1: a stop of the charge, a date of its own, or either.
    [
      date?.stopOf ? `has a stop of the charge for “${role!}”` : '',
      date?.from ? `has a date in ${field(date.from)}` : '',
    ]
      .filter(Boolean)
      .join(' or '),
    stateIds ? `is ${stages(stateIds)}` : '',
    above
      ? `the ${named('entities', 'entityId', one.aboveEntityId).slice(1, -1)} it links to by “${relationLabels(def)(above.relationId)}” is ${stages(above.stateIds)}`
      : '',
  ].filter(Boolean);
  const [their, given] = [date?.to, date?.from].map((id) => id && field(id));
  return [
    `Each ${source} has one ${made} that follows it, while it ${when.join(' and ')}. When a person’s press makes that so, the press also makes the ${made}, as “${one.buttonLabel}” does.`,
    posts(def, [one.sourceEntityId, one.aboveEntityId])
      ? `A press that posts to stock or to the books does nothing to the ${made}: with its result it says what is left to do, and a person presses that.`
      : '',
    date?.stopOf
      ? `${field(date.to)} of the ${made} is the day the charge for “${role!}” stops, however it is stopped: at once, on a day to come, or put right later. When the stop is taken back${date.from ? `, ${field(date.from)} counts again` : `, the ${made} is no longer needed`}. Once it is collected or back, no ${made} is made or taken up for it any more.${date.from ? ` ${field(date.from)} itself ends no charge: it is charged until the charge is stopped, or it is collected or back, and the page says so.` : ''}`
      : '',
    date?.from
      ? `When ${field(date.from)} changes, ${field(date.to)} of the ${made} changes with it, unless somebody planned it on another day.`
      : '',
    one.moment === 'day' && given
      ? `${given!} has a time: its day counts, as it was typed.`
      : one.moment === 'time'
        ? `${their!} gets the time as well.`
        : '',
    one.apart
      ? `Only what “${one.buttonLabel}” made follows: one that a person made by hand, or that another button made, is left alone.`
      : '',
    one.followStateIds
      ? `It follows only while it is ${stages(one.followStateIds)}. In any other stage, or billed, it is left alone, and the press names it.`
      : `One that is billed is left alone, and the press names it.`,
    one.callOffOperationIds
      ? `When it is no longer needed, ${either(one.callOffOperationIds.map(action))} calls the ${made} off${one.takeUpOperationId ? `; needed again, ${action(one.takeUpOperationId)} takes the same one up, on the new day` : ''}.`
      : `When it is no longer needed, the ${made} stays, and the press says so.`,
    `The two are two record types: each has a list and a calendar of its own.`,
    beside(def, one),
    `The person reads all of it before the yes and needs their own right to each part. ${one.withoutRight === 'goOn' ? 'Without it the press goes on, and says what was not done.' : 'Without it the press is refused.'}`,
    `Nothing runs by itself, and records you have now change only when somebody presses.`,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Every follower added, changed or taken off, in plain words. */
export function followerChangeSentences(from: Row, to: Row): string[] {
  const [before, after] = [recordFollowersOf(from), recordFollowersOf(to)];
  if (before.length + after.length === 0) return [];
  const same = (operationId: string) =>
    JSON.stringify(before.find((one) => one.operationId === operationId)) ===
    JSON.stringify(after.find((one) => one.operationId === operationId));
  return [
    ...bound(to)
      .filter(({ operationId }) => !same(operationId))
      .map((one) => sentence(to, one)),
    ...bound(from)
      .filter(
        ({ operationId }) =>
          !after.some((one) => one.operationId === operationId),
      )
      .map(
        ({ sourceLabel, label }) =>
          `${withArticle(label, true)} no longer follows its ${sourceLabel}. The ones that are there stay as they are; a person moves them or calls them off.`,
      ),
  ];
}
