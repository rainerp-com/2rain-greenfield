/**
 * CHANGE-JOIN-1, slice 4: what a person reads before the yes to a change that
 * ends an earlier one, brings it back, or puts it in another form. It compares
 * the two designs and says what people will notice; it names no kind of change.
 */
import type { Json } from './apply/shared.js';
import { keptWords } from './live-kept.js';
import { relationLabels } from './relation-labels.js';
import type { LiveChange } from './what-stands.js';

type Row = Record<string, unknown>;
const list = (design: Json, table: string) => (design[table] ?? []) as Row[];
const target = (reference: unknown) =>
  String((reference as Row | undefined)?.targetId);
const active = (row: Row | undefined): boolean =>
  row !== undefined && row.lifecycle !== 'retired';

/** “the field “Note””, of “Adds the field “Note””: what it is, not what was done. */
export const thingOf = (title: string): string => {
  const thing = /^Adds (?:the |an? )?(.+)$/u.exec(title)?.[1];
  return thing ? `the ${thing}` : `“${title}”`;
};
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const joined = (all: readonly string[]) =>
  all.length < 2
    ? all.join('')
    : `${all.slice(0, -1).join(', ')} and ${all.at(-1)!}`;

/** The boxes and links that are put away by it, with their record type. */
export interface PutAwayBox {
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly type: string;
}
/** The rules that are not asked any more, by the record type they are about. */
export interface RuleGone {
  readonly entityId: string;
  readonly message: string;
  readonly type: string;
}
export interface LiveChangeEffects {
  readonly boxes: readonly PutAwayBox[];
  readonly rules: readonly RuleGone[];
}

const typeName = (design: Json) => (entityId: string) =>
  String(
    list(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      'a record type',
  );

/** What goes from people’s pages and checks, read off the two designs. */
export function liveChangeEffects(live: Json, next: Json): LiveChangeEffects {
  const name = typeName(live);
  const links = relationLabels(live);
  const gone = (table: string, key: string, owner: string) =>
    list(live, table)
      .filter(
        (row) =>
          active(row) &&
          !active(list(next, table).find((one) => one[key] === row[key])) &&
          // Of a record type that goes as a whole, the type is said.
          active(
            list(next, 'entities').find(
              ({ entityId }) => entityId === target(row[owner]),
            ),
          ),
      )
      .map((row) => ({
        fieldId: String(row[key]),
        entityId: target(row[owner]),
        label: String(row.label ?? links(String(row[key]))),
        type: name(target(row[owner])),
      }));
  const still = new Set(list(next, 'formulaRules').map(({ ruleId }) => ruleId));
  return {
    boxes: [
      ...gone('fields', 'fieldId', 'entity'),
      ...gone('relations', 'relationId', 'sourceEntity'),
    ],
    rules: list(live, 'formulaRules')
      .filter(({ ruleId }) => !still.has(ruleId))
      .map(({ targetId, message }) => ({
        entityId: String(targetId),
        message: String(message),
        type: name(String(targetId)),
      })),
  };
}

/** The actions of a design, by their ID. */
const actionsOf = (design: Json) =>
  new Map(
    list(design, 'stateMachines')
      .filter(active)
      .flatMap((machine) =>
        ((machine.transitions ?? []) as Row[]).map(
          (move) =>
            [
              String(move.transitionId),
              {
                label: String(move.label),
                entityId: target(machine.entity),
                transitionId: String(move.transitionId),
              },
            ] as const,
        ),
      ),
  );

export function liveChangeWords(
  patch: LiveChange,
  live: Json,
  next: Json,
): readonly string[] {
  const { names, with: more = [] } = patch;
  if (!names) return [];
  const it = thingOf(names.of);
  const name = typeName(live);
  const { does } = names;
  const along = (names.with ?? []).map((title, at) => ({
    title: thingOf(title),
    stays: more[at]?.instead !== undefined,
  }));
  const [goes, stays] = [
    along.filter((one) => !one.stays),
    along.filter((one) => one.stays),
  ].map((all) => joined(all.map(({ title }) => title)));
  const { boxes, rules } = liveChangeEffects(live, next);
  const after = actionsOf(next);
  const actions = [...actionsOf(live)].flatMap(([id, move]) =>
    after.has(id) ? [] : [move],
  );
  const wasRetired = (rule: Row) => rule.retired === true;
  const kept = keptWords(live, next, name);
  const booked = list(live, 'postingRules').flatMap((rule) => {
    const now = list(next, 'postingRules').find(
      ({ ruleId }) => ruleId === rule.ruleId,
    );
    if (wasRetired(rule) || !now || !wasRetired(now)) return [];
    const moves = actionsOf(next);
    const post = moves.get(String(rule.postStepId));
    const reverse = moves.get(String(rule.reverseStepId));
    const correction =
      reverse && reverse.entityId === rule.sourceTypeId
        ? `You can still use “${reverse.label}” to reverse an individual entry.`
        : 'This rule has no reverse step.';
    return [
      `“${post?.label ?? 'its step'}” on ${name(String(rule.sourceTypeId))} stops posting new entries today. Existing entries stay in the books. ${correction}`,
    ];
  });
  return [
    {
      ends: `From today ${it} ends.`,
      back: `From today ${it} is there again, as it was when it ended.`,
      other: `From today ${it} stands in another form.`,
      before: `From today ${it} stands again as it did before it was changed.`,
    }[does],
    ...rules.map(
      ({ message, type }) =>
        `From today nobody checks “${message}” on ${type}. Records are saved as they are, and none is changed.`,
    ),
    ...boxes.map(({ label, type }) =>
      kept.length
        ? `“${label}” is no longer shown on ${type}. Saved values stay on the record.`
        : `“${label}” is not shown any more on ${type}. What is saved in it is kept, and comes back if you end this.`,
    ),
    ...actions.map(
      ({ label, entityId }) =>
        `Nobody can do “${label}” on ${name(entityId)} any more.`,
    ),
    ...kept,
    ...booked,
    ...(goes ? [`With it go: ${goes}. All of it, or nothing.`] : []),
    ...(stays ? [`${capital(stays)} stays, without it.`] : []),
    booked.length
      ? 'You cannot bring this posting rule back by undoing this change.'
      : kept.length
        ? 'To use it again, add a new change and review it before turning it on.'
        : does === 'ends'
          ? 'You can take this back by ending this change in the list of changes.'
          : 'You can end this too, in the list of changes.',
  ];
}
