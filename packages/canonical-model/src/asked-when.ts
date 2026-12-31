/**
 * OUTSIDE-1-A1: "asked only when ...", beside anything an action asks before it
 * goes on: a photo, a signature, a linked record, a paid bill. It is a condition
 * of the one language (`condition.ts`), over what an approval's steps can be
 * asked by (`record-known.ts`) and over the lines of the record.
 *
 * What cannot be told is asked, as with the steps of an approval: only a
 * condition that plainly does not hold leaves the thing out.
 */
import type { CompiledKnown } from './approval-steps-schema.js';
import type {
  CompiledAskedWhen,
  CompiledGuardAsked,
} from './asked-when-schema.js';
import {
  asksToday,
  conditionProblem,
  conditionReads,
  conditionWords,
  lineQuestions,
  namerQuestions,
  operandKey,
  type Condition,
  type ConditionValue,
} from './condition.js';
import { linkedHasKey } from './linked-has-schema.js';
import { compiledLinkedHas, linkedHasOffers } from './linked-has.js';
import type { MoveConditionDefinition } from './move-condition-schema.js';
import { active, rows, target } from './record-fact.js';
import {
  compiledKnown,
  knownTruth,
  offeredValues,
  ownStageIds,
  type LinesNow,
  type NamersNow,
  type RowNow,
} from './record-known.js';

export * from './asked-when-schema.js';

const OWN_STAGE =
  'What an action asks cannot go by the record’s own Status: the action moves it, so the answer would always be the same.';
/** Whether each record of the type belongs to one company. */
const ofOneCompany = (design: unknown, entityId: string): boolean =>
  rows(design, 'entities').find((one) => one.entityId === entityId)
    ?.companyOwnership === 'entityOwned';

/** What the form and the assistant offer. */
export const askedWhenValues = (
  design: unknown,
  entityId: string,
): readonly ConditionValue[] =>
  offeredValues(design, entityId, { whole: true }).map(({ value }) => value);

/** OUTSIDE-1-A3: and what can be asked to name the record, for its words. */
export const askedWhenWords = (
  design: unknown,
  entityId: string,
  when: Condition,
): string =>
  conditionWords(
    when,
    askedWhenValues(design, entityId),
    namerQuestions(when).length ? linkedHasOffers(design, entityId) : [],
  );

/** The condition as a release carries it, or why it cannot stand, in words. */
export function compiledAskedWhen(
  design: unknown,
  entityId: string,
  when: Condition,
): CompiledAskedWhen | { readonly rule: string } {
  const offer = offeredValues(design, entityId, { whole: true });
  const values = offer.map(({ value }) => value);
  const ofCompany = ofOneCompany(design, entityId);
  const stages = ownStageIds(design, entityId);
  if (
    conditionReads(when).some(
      (read) => read.kind === 'field' && stages.has(read.fieldId),
    )
  )
    return { rule: OWN_STAGE };
  const rowLabel = String(
    rows(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
  // OUTSIDE-1-A3: worked out only where it is asked.
  const questions = namerQuestions(when);
  const namers = questions.length ? linkedHasOffers(design, entityId) : [];
  const problem = conditionProblem(when, values, {
    rowLabel,
    ofCompany,
    namers,
  });
  if (problem) return { rule: problem };
  let dated = asksToday(when);
  /** What these questions read of one row: the record, or one of its lines. */
  const knownOf = (
    asked: readonly Condition[],
    from: readonly (typeof offer)[number][],
  ) => {
    const byKey = new Map(
      from.map((one) => [operandKey(one.value.operand), one]),
    );
    return [...new Set(asked.flatMap(conditionReads).map(operandKey))]
      .sort()
      .map((key) => {
        const one = byKey.get(key)!;
        dated ||= one.value.kind === 'moment';
        return compiledKnown(one);
      });
  };
  const known = knownOf(
    [when],
    offer.filter(({ value }) => !value.line),
  ) as CompiledKnown[];
  const ofLines = lineQuestions(when);
  const lines = [...new Set(ofLines.map((one) => one.relationId))]
    .sort()
    .map((relationId) => ({
      relationId,
      entityId: target(
        rows(design, 'relations').find((one) => one.relationId === relationId)
          ?.sourceEntity,
      ),
      known: knownOf(
        ofLines
          .filter((one) => one.relationId === relationId)
          .map(({ term }) => term),
        offer.filter(({ value }) => value.line?.relationId === relationId),
      ),
    }));
  if (dated && !ofCompany)
    return {
      rule: `${rowLabel} belongs to every company, and each has its own day. Compare with a fixed day, not with a moment or with today.`,
    };
  return {
    when,
    words: conditionWords(when, values, namers),
    ofCompany,
    ...(dated && { dated: true as const }),
    known,
    ...(lines.length && { lines }),
    ...(questions.length && {
      namers: [
        ...new Map(questions.map((one) => [linkedHasKey(one), one])),
      ].map(([key, { kind, schemaVersion, ...one }]) => {
        void [kind, schemaVersion];
        return { key, ...compiledLinkedHas(design, entityId, one)! };
      }),
    }),
  };
}

/** Whether the thing is asked of the record as it is now. */
export function askedNow(
  asked: CompiledAskedWhen,
  now: RowNow,
  lines: LinesNow,
  today: string | null,
  namers?: NamersNow,
): boolean {
  const byKey = <T extends { readonly key: string }>(known: readonly T[]) =>
    new Map(known.map((one) => [one.key, one]));
  return (
    knownTruth(asked.when, byKey(asked.known), now, today, {
      known: new Map(
        (asked.lines ?? []).map((one) => [one.relationId, byKey(one.known)]),
      ),
      now: lines,
      ...(namers && { namers }),
    }) !== 'false'
  );
}

interface AskedPart {
  readonly askedWhen?: Condition | undefined;
}
const guardRules = (revision: unknown) =>
  rows(revision, 'formulaRules').filter((rule) => rule.askedWhen !== undefined);

const KEPT_AFTERWARDS =
  'What stays so after the action, or is looked at whenever the record is saved, is asked of every record. Leave one of the two off.';
/** OUTSIDE-1-A1: why this cannot be asked of some records alone, or null. */
export function askedProblem(
  revision: unknown,
  entityId: string,
  condition: MoveConditionDefinition,
): string | null {
  const { askedWhen } = condition;
  if (!askedWhen) return null;
  if (
    ('stays' in condition && condition.stays) ||
    ('saves' in condition && condition.saves)
  )
    return KEPT_AFTERWARDS;
  const made = compiledAskedWhen(revision, entityId, askedWhen);
  return 'rule' in made ? made.rule : null;
}

/** The same for a release; a wrong one was refused by `askedWhenProblem`. */
export const askedOf =
  (design: unknown, entityId: string) =>
  (when: Condition): CompiledAskedWhen => {
    const made = compiledAskedWhen(design, entityId, when);
    // Without the condition the thing would be asked of every record.
    if ('rule' in made) throw new Error(made.rule);
    return made;
  };

/** The guard rules of one move that are asked only of some records. */
export function compiledGuardAsked(
  design: unknown,
  operationId: string,
): CompiledGuardAsked | undefined {
  const asked = guardRules(design).flatMap((rule) => {
    if (!(rule.boundOperationIds as readonly string[]).includes(operationId))
      return [];
    const made = askedOf(
      design,
      String(rule.targetId),
    )((rule as AskedPart).askedWhen!);
    return [{ ruleId: String(rule.ruleId), askedWhen: made }];
  });
  return asked.length ? asked : undefined;
}

/** Why something an action asks cannot be asked only then, in words; null: all
 * of it can. */
export function askedWhenProblem(
  design: unknown,
): { readonly subject: string; readonly rule: string } | null {
  for (const machine of rows(design, 'stateMachines').filter(active))
    for (const move of rows(machine, 'transitions'))
      for (const one of rows(move, 'conditions')) {
        const rule = askedProblem(
          design,
          target(machine.entity),
          one as unknown as MoveConditionDefinition,
        );
        if (rule) return { subject: String(move.transitionId), rule };
      }
  const moves = new Set(
    rows(design, 'operations').flatMap((one) =>
      (one.effect as { kind?: unknown } | undefined)?.kind ===
      'transitionStateEffect'
        ? [one.operationId]
        : [],
    ),
  );
  for (const rule of guardRules(design)) {
    const subject = String(rule.ruleId);
    if (
      !(rule.boundOperationIds as readonly string[]).every((one) =>
        moves.has(one),
      )
    )
      return {
        subject,
        rule: 'Only what an action asks can be asked of some records alone; a check of a save says it in the check itself.',
      };
    const made = compiledAskedWhen(
      design,
      String(rule.targetId),
      (rule as AskedPart).askedWhen!,
    );
    if ('rule' in made) return { subject, rule: made.rule };
  }
  return null;
}
