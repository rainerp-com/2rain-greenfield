import {
  firstPageChoices,
  firstPagePartKey,
  firstPagesOf,
} from '../../canonical-model/src/first-page.js';
import { clockStageOwners } from '../../canonical-model/src/clock-stages.js';
import {
  stepDeadlinesOf,
  type StepDeadline,
} from '../../canonical-model/src/step-deadline.js';

/** FIRST-PAGE-1: what the form, the author and the approver read. */
export const WEEKDAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;

const labelOf = (def: unknown, section: string, key: string, id: string) =>
  String(
    (
      ((def as Record<string, unknown>)[section] ?? []) as readonly Record<
        string,
        unknown
      >[]
    ).find((row) => row[key] === id)?.label ?? id,
  );
const days = (n: number, kind = '') =>
  `${String(n)} ${kind}${n === 1 ? 'day' : 'days'}`;

/** “Open: 2 working days (Monday, …), not on the days in Closed days”. */
export function deadlineWords(def: unknown, one: StepDeadline): string {
  const stage =
    clockStageOwners(def, one.entityId)
      .find((owner) => owner.entityId === one.entityId)
      ?.stages.find((s) => s.id === one.stateId)?.label ?? one.stateId;
  const { by } = one;
  if (by.kind === 'field')
    return `${stage}: by “${labelOf(def, 'fields', 'fieldId', by.fieldId)}”`;
  if (by.kind === 'days')
    return `${stage}: ${by.count === 0 ? 'the day it began' : `${days(by.count)} after it began`}`;
  const closed = by.closed
    ? `, not counting the days in ${labelOf(def, 'entities', 'entityId', by.closed.entityId)}`
    : '';
  return `${stage}: ${days(by.count, 'working ')} after it began (${by.weekdays.map((day) => WEEKDAY_NAMES[day - 1]!).join(', ')}${closed})`;
}

export function firstPageSentences(from: unknown, to: unknown): string[] {
  const out: string[] = [];
  const key = (one: StepDeadline) => `${one.entityId} ${one.stateId}`;
  const was = new Map(stepDeadlinesOf(from).map((one) => [key(one), one]));
  const now = new Map(stepDeadlinesOf(to).map((one) => [key(one), one]));
  let said = false;
  let counted = false;
  for (const [id, one] of now) {
    const old = was.get(id);
    if (old && deadlineWords(from, old) === deadlineWords(to, one)) continue;
    said = true;
    counted ||= one.by.kind !== 'field';
    out.push(
      `${labelOf(to, 'entities', 'entityId', one.entityId)} is late when a stage is not done in time. ${deadlineWords(to, one)}.${old ? ` Before: ${deadlineWords(from, old)}.` : ''}`,
    );
  }
  if (said)
    out.push(
      'This holds for records already there too. What is late is worked out when somebody looks: nothing is sent, moved or stored. It shows a record only to who may open its list, and, where closed days count, may open theirs; a role that sees only its own records sees only those. To see it, make a list of it: Customize, “Save a list view”, “New list: Due by a day”.',
    );
  if (counted)
    out.push(
      'A record that no action has moved yet counts from the day it was made, also when it is older than the stages of its type.',
    );
  for (const [id, one] of was)
    if (!now.has(id))
      out.push(
        `${labelOf(from, 'entities', 'entityId', one.entityId)} is no longer late by this: ${deadlineWords(from, one)}.`,
      );
  const pages = (def: unknown) =>
    new Map(firstPagesOf(def).map((page) => [page.roleKey, page.parts]));
  const before = pages(from);
  const after = pages(to);
  const names = new Map(
    firstPageChoices(to).map((one) => [one.value, one.label]),
  );
  for (const [roleKey, parts] of after) {
    const keys = parts.map(firstPagePartKey);
    if (
      keys.join('\n') === before.get(roleKey)?.map(firstPagePartKey).join('\n')
    )
      continue;
    out.push(
      `Who has the role “${labelOf(to, 'staffRoles', 'roleKey', roleKey)}” first meets this page, in this order: ${keys.map((id, at) => `${String(at + 1)}. ${names.get(id) ?? id}`).join('; ')}. Each part is shown only as far as the person’s own rights go; this gives nobody a right. Today stays in the menu.`,
    );
  }
  for (const roleKey of before.keys())
    if (!after.has(roleKey))
      out.push(
        `Who has the role “${labelOf(from, 'staffRoles', 'roleKey', roleKey)}” opens Today first again.`,
      );
  return out;
}
