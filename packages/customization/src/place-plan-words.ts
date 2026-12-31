/** ROUTES-3A: what the author and the approver read of a place plan. */
import {
  bindPlacePlans,
  PlacePlanRefusal,
  type BoundLimit,
  type BoundNumber,
  type BoundPlacePlan,
} from '../../canonical-model/src/place-plan.js';
import {
  ROUTE_DAYS,
  routeExplains,
} from '../../canonical-model/src/route-source.js';

const plans = (def: unknown): readonly BoundPlacePlan[] => {
  try {
    return bindPlacePlans(def);
  } catch (error) {
    if (error instanceof PlacePlanRefusal) return [];
    throw error;
  }
};
const first = (all: readonly BoundNumber[]) =>
  all.map((one) => `“${one.label}”`).join(', or where that is empty ');

function limitWords(plan: BoundPlacePlan, one: BoundLimit): string {
  const over = one.over
    .map(
      (id) =>
        `“${plan.carriers.find((carrier) => carrier.relationId === id)!.label}”`,
    )
    .join(' and ');
  const what =
    one.kind === 'piece'
      ? `each one on ${over} alone`
      : `all on ${over} together`;
  return `Limit “${one.label}”: ${what}, by ${first(one.amount)}${one.counts.length ? `, with ${one.counts.map(({ label }) => `“${label}”`).join(' and ')} counted already` : ''}, is at most ${first(one.most)}. ${one.passing === 'refuse' ? 'Passed, the order does not hold.' : 'Passed, it is only said.'} ${one.ungiven === 'refuse' ? 'Where nobody filled in the most, it is not known.' : 'Where nobody filled in the most, it says that it is not checked.'}`;
}
function words(def: unknown, plan: BoundPlacePlan): string[] {
  const name = (id: string | undefined) => `“${plan.names[id ?? ''] ?? ''}”`;
  const { does } = plan;
  const states = (
    ((def as { stateMachines?: unknown }).stateMachines ?? []) as {
      states?: { stateId: string; label: string }[];
    }[]
  ).flatMap((one) => one.states ?? []);
  const options = new Map(
    (
      ((def as { fields?: unknown }).fields ?? []) as {
        fieldType?: { options?: { optionId: string; label: string }[] };
      }[]
    ).flatMap((one) =>
      (one.fieldType?.options ?? []).map(
        (option) => [option.optionId, option.label] as const,
      ),
    ),
  );
  const named = (ids: readonly string[]) =>
    ids.map((id) => `“${options.get(id) ?? id}”`).join(', ');
  const window = [
    ...(plan.fromFieldId ? [`from ${name(plan.fromFieldId)}`] : []),
    ...(plan.untilFieldId ? [`until ${name(plan.untilFieldId)}`] : []),
  ].join(' ');
  return [
    `Each ${plan.label} is gone to by the ${plan.tripLabel} it links to, in the order of ${name(plan.orderFieldId)}, at ${name(plan.placeFieldId)}${window ? `, ${window}: in that time it has to ${plan.within === 'begin' ? 'begin' : 'be finished'}` : ''}${plan.minutesFieldId ? `; it takes the minutes in ${name(plan.minutesFieldId)}` : ''}.${plan.leftOut.length ? ` Not gone to: ${plan.leftOut.map((id) => states.find((one) => one.stateId === id)?.label ?? id).join(', ')}.` : ''}`,
    `The ${plan.tripLabel} starts at ${name(plan.startFieldId)}, not before ${name(plan.leavesFieldId)}, and ends ${plan.ends === 'start' ? 'there again' : `at the last ${plan.label}`}${plan.backFieldId ? `, by ${name(plan.backFieldId)}` : ''}. ${routeExplains(plan)}`,
    ...(does
      ? [
          `By ${name(does.fieldId)}: ${[
            ...(does.brings.length
              ? [`${named(does.brings)} brings something`]
              : []),
            ...(does.collects.length
              ? [`${named(does.collects)} collects something`]
              : []),
            ...(does.reloads.length
              ? [`${named(does.reloads)} is a way back to load again`]
              : []),
          ].join('; ')}.`,
        ]
      : []),
    ...plan.carriers.map(
      (one) =>
        `On “${one.label}” stands ${one.when ? `what says ${one.when.optionId ? named([one.when.optionId]) : `yes to ${name(one.when.fieldId)}`}` : 'all the rest'}. ${one.reach === 'anywhere' ? 'Everything there can be reached at any time.' : `What went on last comes off first; ${one.asideMinutes === undefined ? 'nothing may be moved out of the way' : `moving one thing out of the way takes ${String(one.asideMinutes)} minutes`}.`}`,
    ),
    ...plan.limits.map((one) => limitWords(plan, one)),
    ...(plan.books?.length
      ? [
          `What is booked is compared with it: ${plan.books.map(({ label }) => `“${label}”`).join(', ')} of the ${plan.tripLabel}. Not booked, another one booked, or booked for too short: it does not hold. It books nothing by itself.`,
        ]
      : []),
    ...(plan.day ? [dayWords(plan, name)] : []),
  ];
}
/** ROUTES-3C: what counts when a whole day is planned. */
function dayWords(
  { label, tripLabel, day = {} }: BoundPlacePlan,
  name: (id: string | undefined) => string,
): string {
  return `When a whole day is planned: ${[
    ...(day.urgentFieldId
      ? [
          `what has the higher ${name(day.urgentFieldId)} goes first (empty counts as 0) and may take the place of something less urgent, which is in no ${tripLabel} then`,
        ]
      : []),
    ...(day.keepFieldId
      ? [
          `a ${label} with yes in ${name(day.keepFieldId)} stays where it is, at its time`,
        ]
      : []),
    ...(day.tripCosts
      ? [
          `one ${tripLabel} less is worth ${String(day.tripCosts)} minutes of driving`,
        ]
      : []),
    ...(day.waitCosts
      ? [`a minute of waiting counts as ${day.waitCosts} of driving`]
      : []),
    ...(day.unevenCosts
      ? [
          `each minute the longest ${tripLabel} is longer than the shortest counts as ${day.unevenCosts} of driving`,
        ]
      : []),
  ].join(
    '; ',
  )}. It plans nothing by itself: a person presses a button of yours, reads the plan and says yes.`;
}

export function placePlanSentences(from: unknown, to: unknown): string[] {
  const was = new Map(plans(from).map((one) => [one.entityId, one]));
  const now = plans(to);
  const out: string[] = [];
  for (const plan of now) {
    const old = was.get(plan.entityId);
    was.delete(plan.entityId);
    const before = old ? words(from, old) : [];
    const after = words(to, plan);
    const added = after.filter((one) => !before.includes(one));
    const gone = before.filter((one) => !after.includes(one));
    if (!added.length && !gone.length) continue;
    out.push(...added, ...gone.map((one) => `No longer: ${one}`));
    if (!old)
      out.push(
        `Nothing is booked, moved or stored: it is worked out when somebody looks, for what may leave from ${String(ROUTE_DAYS)} days ago on. What is empty is told as not known, never as zero. A person who may not read all it is worked out from is told nothing of it. To see it, make a list of it: Customize, “Save a list view”, “New list: ${plan.label}: order and times”. An action waits for it only with a rule of its own: without one, somebody can go out although it does not hold.`,
      );
  }
  for (const plan of was.values())
    out.push(
      `The order and times of ${plan.label} are no longer worked out; lists and rules that rest on it show nothing. Every record stays as it is.`,
    );
  return out;
}
