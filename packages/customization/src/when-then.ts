/**
 * FACTS-OF-DATES-1: "When …, then …" in the owner's words. One small set of
 * things a condition can ask of a record: which option a choice has, whether a
 * link or a field is filled in or empty, which stage the linked record is in,
 * and whether a yes/no (its own, or of the linked record) is on. It is written
 * as the one condition language every place already reads, so a save, an
 * action, a button and a company rule give the same answer.
 *
 * An empty link has no stage and no yes/no: "the linked job is Open" is then
 * simply not so, never unknown.
 */
import { z } from 'zod';

import {
  formulaFieldType,
  isDerivedStateField,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  VALIDATION_NODE_VERSION as schemaVersion,
  type ValidationOperand,
  type ValidationPredicate,
} from '../../canonical-model/src/formula-validation.js';
import type {
  RecordCondition,
  RecordConditionFact,
} from '../../canonical-model/src/record-condition.js';
import { stateFieldIdOf } from '../../canonical-model/src/record-fact.js';
import { relationLabels } from './relation-labels.js';

const id = z.string().min(1).max(180);
const filled = z.enum(['filled', 'empty']);

/** A save check written here, by the end of its rule ID. */
export const WHEN_THEN_RULE = /_when_[0-9a-f]{12}$/u;

export const RecordFact = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('choice'),
    field: id,
    /** Option IDs: the choice is one of these. */
    options: z.array(id).min(1).max(12),
  }),
  z.strictObject({ kind: z.literal('link'), link: id, is: filled }),
  z.strictObject({ kind: z.literal('field'), field: id, is: filled }),
  z.strictObject({
    kind: z.literal('linkedStage'),
    link: id,
    /** State IDs of the linked record type. */
    stages: z.array(id).min(1).max(12),
  }),
  z.strictObject({
    kind: z.literal('yes'),
    field: id,
    /** Absent: a yes/no of the record itself. */
    link: id.optional(),
  }),
]);
export type RecordFact = z.infer<typeof RecordFact>;
export const WhenThen = z.strictObject({
  when: RecordFact.optional(),
  then: RecordFact,
});
export type WhenThen = z.infer<typeof WhenThen>;

type Row = Record<string, unknown>;
interface Source {
  readonly entities?: readonly Row[] | undefined;
  readonly queries?: readonly Row[] | undefined;
  readonly fields?: readonly Row[] | undefined;
  readonly relations?: readonly Row[] | undefined;
  readonly stateMachines?: readonly Row[] | undefined;
}
interface Named {
  readonly id: string;
  readonly label: string;
}
/** What can be asked of one record type, with the owner's labels. */
export interface FactOffers {
  readonly choices: readonly (Named & { readonly options: readonly Named[] })[];
  readonly fields: readonly Named[];
  readonly yes: readonly Named[];
  readonly links: readonly (Named & {
    /** It can stand empty, so asking whether it is filled in means something. */
    readonly optional: boolean;
    readonly stages: readonly Named[];
    /** Where the stage is kept; absent: no stage of it can be read here. */
    readonly stageField?: string;
    /** People move the stage, so a save may ask for it too. */
    readonly stageOnSave: boolean;
    readonly yes: readonly Named[];
  })[];
}

const ref = (value: unknown) =>
  (value as Row | undefined)?.targetId as string | undefined;
const kindOf = (field: Row) =>
  (field.fieldType as Row | undefined)?.kind as string;

/**
 * The plain read of the record behind a link, as a condition may use it: one
 * hop, and of a company's own record only from a record of that company (G16).
 * Undefined: it cannot be read there. The design may be authored or whole.
 */
export function linkedReader(source: Source, relation: Row): Row | undefined {
  const target = ref(relation.targetEntity);
  const owned = (entityId: string | undefined) =>
    source.entities?.some(
      (one) =>
        one.entityId === entityId && one.companyOwnership === 'entityOwned',
    ) === true;
  const gets = (entityId: string | undefined, scoped: boolean) =>
    (source.queries ?? []).find(
      (query) =>
        query.lifecycle !== 'retired' &&
        query.tier === 'q0' &&
        query.queryType === 'get' &&
        !query.readModel &&
        ref(query.sourceEntity) === entityId &&
        (query.legalEntityScope !== undefined) === scoped,
    );
  const from = ref(relation.sourceEntity);
  return !owned(target)
    ? gets(target, false)
    : owned(from) || gets(from, true)
      ? gets(target, true)
      : undefined;
}

export function factOffers(
  source: Source,
  entityId: string,
  label = relationLabels(source),
): FactOffers {
  const of = (owner: string | undefined) =>
    (source.fields ?? []).filter(
      (field) =>
        ref(field.entity) === owner &&
        field.lifecycle !== 'retired' &&
        (field.classification === 'public' ||
          field.classification === 'internal'),
    );
  const named = (field: Row): Named => ({
    id: String(field.fieldId),
    label: String(field.label),
  });
  const own = of(entityId).filter(
    ({ fieldId }) => !isDerivedStateField(String(fieldId)),
  );
  const isYes = (field: Row) => kindOf(field) === 'booleanFieldType';
  return {
    choices: own.flatMap((field) =>
      kindOf(field) === 'enumFieldType'
        ? [
            {
              ...named(field),
              options: ((field.fieldType as Row).options as Row[]).map(
                (option) => ({
                  id: String(option.optionId),
                  label: String(option.label),
                }),
              ),
            },
          ]
        : [],
    ),
    // An unanswered yes/no reads as no, so it is never "empty".
    fields: own.flatMap((field) =>
      !isYes(field) &&
      (kindOf(field) === 'enumFieldType' ||
        formulaFieldType(
          field as unknown as Parameters<typeof formulaFieldType>[0],
          source as unknown as Parameters<typeof formulaFieldType>[1],
        ))
        ? [named(field)]
        : [],
    ),
    yes: own.filter(isYes).map(named),
    links: (source.relations ?? []).flatMap((relation) => {
      if (
        relation.lifecycle === 'retired' ||
        relation.cardinality !== 'manyToOne' ||
        ref(relation.sourceEntity) !== entityId
      )
        return [];
      const relationId = String(relation.relationId);
      const target = ref(relation.targetEntity);
      const machine = (source.stateMachines ?? []).find(
        (one) => one.lifecycle !== 'retired' && ref(one.entity) === target,
      );
      const reader = linkedReader(source, relation);
      const stateField = machine ? stateFieldIdOf(machine) : undefined;
      const staged = reader !== undefined && stateField !== undefined;
      return [
        {
          id: relationId,
          label: label(relationId),
          optional: relation.required !== true,
          stages: staged
            ? ((machine!.states ?? []) as Row[]).map((state) => ({
                id: String(state.stateId),
                label: String(state.label),
              }))
            : [],
          ...(staged ? { stageField: stateField } : {}),
          stageOnSave: staged && isDerivedStateField(stateField),
          yes: of(target)
            .filter(
              (field) =>
                isYes(field) &&
                ((reader?.selections ?? []) as Row[]).some(
                  (one) => ref(one.field) === field.fieldId,
                ),
            )
            .map(named),
        },
      ];
    }),
  };
}

const quoted = (labels: readonly string[]) => {
  const all = labels.map((label) => `“${label}”`);
  return all.length <= 1
    ? (all[0] ?? '')
    : `${all.slice(0, -1).join(', ')} or ${all.at(-1)!}`;
};
const labelOf = (list: readonly Named[] | undefined, wanted: string) =>
  list?.find((one) => one.id === wanted)?.label;

/** Why this cannot be asked of the record type, in one sentence; null: it can. */
export function factRefusal(
  offers: FactOffers,
  fact: RecordFact,
): string | null {
  const link =
    'link' in fact && fact.link !== undefined
      ? offers.links.find((one) => one.id === fact.link)
      : undefined;
  if ('link' in fact && fact.link !== undefined && !link)
    return 'Choose a link of this record type.';
  switch (fact.kind) {
    case 'choice': {
      const choice = offers.choices.find((one) => one.id === fact.field);
      if (!choice) return 'Choose a choice field of this record type.';
      return fact.options.every((one) => labelOf(choice.options, one))
        ? null
        : `“${choice.label}” has other options: ${quoted(choice.options.map((one) => one.label))}.`;
    }
    case 'link':
      return link!.optional
        ? null
        : `“${link!.label}” must always be filled in, so asking whether it is changes nothing.`;
    case 'field':
      return labelOf(offers.fields, fact.field)
        ? null
        : 'Choose a field of this record type.';
    case 'linkedStage':
      if (!link!.stages.length)
        return `The record behind “${link!.label}” has no stages that can be read here.`;
      return fact.stages.every((one) => labelOf(link!.stages, one))
        ? null
        : `The record behind “${link!.label}” has other stages: ${quoted(link!.stages.map((one) => one.label))}.`;
    case 'yes':
      return labelOf(link ? link.yes : offers.yes, fact.field)
        ? null
        : link
          ? `Choose a yes/no of the record behind “${link.label}”.`
          : 'Choose a yes/no of this record type.';
  }
}

/** Something can be asked that a plain field check cannot. */
export const asksMore = (offers: FactOffers): boolean =>
  offers.choices.length > 0 || offers.links.length > 0;

/** Every single fact as one line of a list, for a form and the assistant. */
export function factLines(
  offers: FactOffers,
  place: 'save' | 'action',
): readonly { readonly value: string; readonly label: string }[] {
  const all: RecordFact[] = [
    ...offers.choices.flatMap(({ id: field, options }) =>
      options.map((one): RecordFact => ({
        kind: 'choice',
        field,
        options: [one.id],
      })),
    ),
    ...offers.links.flatMap((link): RecordFact[] => [
      ...(link.optional
        ? (['filled', 'empty'] as const).map((is): RecordFact => ({
            kind: 'link',
            link: link.id,
            is,
          }))
        : []),
      ...(place === 'action' || link.stageOnSave ? link.stages : []).map(
        (one): RecordFact => ({
          kind: 'linkedStage',
          link: link.id,
          stages: [one.id],
        }),
      ),
      ...link.yes.map((one): RecordFact => ({
        kind: 'yes',
        field: one.id,
        link: link.id,
      })),
    ]),
    ...offers.yes.map((one): RecordFact => ({ kind: 'yes', field: one.id })),
    ...offers.fields.flatMap(({ id: field }) =>
      (['filled', 'empty'] as const).map((is): RecordFact => ({
        kind: 'field',
        field,
        is,
      })),
    ),
  ];
  return all.map((fact) => ({
    value: JSON.stringify(fact),
    label: factWords(offers, fact),
  }));
}

/** Lines of that list a person chose, as one fact: options of one choice, or
 * stages of one linked record, mean "one of these". Null: they do not go
 * together, or nothing was chosen. */
export function factOfLines(chosen: readonly string[]): RecordFact | null {
  const facts: RecordFact[] = [];
  for (const line of chosen.filter(Boolean)) {
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      return null;
    }
    const read = RecordFact.safeParse(value);
    if (!read.success) return null;
    facts.push(read.data);
  }
  const [first, ...rest] = facts;
  if (!first) return null;
  return rest.reduce<RecordFact | null>((whole, one) => {
    if (!whole || JSON.stringify(whole) === JSON.stringify(one)) return whole;
    if (whole.kind === 'choice' && one.kind === 'choice')
      return whole.field === one.field
        ? {
            ...whole,
            options: [...new Set([...whole.options, ...one.options])],
          }
        : null;
    if (whole.kind === 'linkedStage' && one.kind === 'linkedStage')
      return whole.link === one.link
        ? { ...whole, stages: [...new Set([...whole.stages, ...one.stages])] }
        : null;
    return null;
  }, first);
}

/** What the assistant may name, with its IDs. */
export const offeredFacts = (offers: FactOffers | undefined): string =>
  offers && asksMore(offers)
    ? `. When … then … (when, then) ${JSON.stringify(offers)}`
    : '';

/** "“For” is “Customer”"; as a demand: "“For” must be “Customer”". */
export function factWords(
  offers: FactOffers,
  fact: RecordFact | RecordConditionFact,
  demand = false,
): string {
  const is = demand ? 'must be' : 'is';
  const link =
    'link' in fact && fact.link !== undefined
      ? offers.links.find((one) => one.id === fact.link)
      : undefined;
  const name = `“${link?.label ?? ('link' in fact ? fact.link : '')}”`;
  switch (fact.kind) {
    case 'choice': {
      const choice = offers.choices.find((one) => one.id === fact.field);
      return `“${choice?.label ?? fact.field}” ${is} ${quoted(fact.options.map((one) => labelOf(choice?.options, one) ?? one))}`;
    }
    case 'link':
      return `${name} ${is} ${fact.is === 'filled' ? 'filled in' : 'empty'}`;
    case 'field':
      return `“${labelOf(offers.fields, fact.field) ?? fact.field}” ${is} ${fact.is === 'filled' ? 'filled in' : 'empty'}`;
    case 'linkedStage':
      return `the record behind ${name} ${is} in ${quoted(fact.stages.map((one) => labelOf(link?.stages, one) ?? one))}`;
    case 'yes':
      return !('link' in fact) || fact.link === undefined
        ? `“${labelOf(offers.yes, fact.field) ?? fact.field}” ${is} yes`
        : `“${labelOf(link?.yes, fact.field) ?? fact.field}” ${is} yes on the record behind ${name}`;
  }
}

/** The whole rule as the person who saves reads it beside the field. */
export function whenThenWords(offers: FactOffers, rule: WhenThen): string {
  const then = factWords(offers, rule.then, true);
  return rule.when
    ? `When ${factWords(offers, rule.when)}, ${then}.`
    : `${then[0]!.toUpperCase()}${then.slice(1)}.`;
}

const linkOperand = (relationId: string): ValidationOperand => ({
  schemaVersion,
  kind: 'link',
  relationId,
});
const fieldOperand = (fieldId: string): ValidationOperand => ({
  schemaVersion,
  kind: 'field',
  fieldId,
  select: 'value',
});
const required = (operand: ValidationOperand): ValidationPredicate => ({
  schemaVersion,
  kind: 'required',
  operand,
});
const not = (term: ValidationPredicate): ValidationPredicate => ({
  schemaVersion,
  kind: 'not',
  term,
});
const join = (
  kind: 'all' | 'any',
  terms: readonly ValidationPredicate[],
): ValidationPredicate =>
  terms.length === 1 ? terms[0]! : { schemaVersion, kind, terms };
const isOne = (
  left: ValidationOperand,
  values: readonly string[],
): ValidationPredicate =>
  join(
    'any',
    [...new Set(values)].map((value) => ({
      schemaVersion,
      kind: 'comparison',
      operator: 'equal',
      left,
      right: {
        schemaVersion,
        kind: 'literal',
        scalar: { kind: 'text', value },
      },
    })),
  );
const isYes = (left: ValidationOperand): ValidationPredicate => ({
  schemaVersion,
  kind: 'comparison',
  operator: 'equal',
  left,
  right: {
    schemaVersion,
    kind: 'literal',
    scalar: { kind: 'boolean', value: true },
  },
});

/** One fact as a condition that is always so or not so. */
export function factPredicate(
  offers: FactOffers,
  fact: RecordFact,
): ValidationPredicate {
  switch (fact.kind) {
    case 'choice': {
      const operand = fieldOperand(fact.field);
      return join('all', [required(operand), isOne(operand, fact.options)]);
    }
    case 'link':
    case 'field': {
      const has = required(
        fact.kind === 'link'
          ? linkOperand(fact.link)
          : fieldOperand(fact.field),
      );
      return fact.is === 'filled' ? has : not(has);
    }
    case 'linkedStage':
    case 'yes': {
      if (fact.kind === 'yes' && fact.link === undefined)
        return isYes(fieldOperand(fact.field));
      const relationId = fact.link!;
      const link = offers.links.find((one) => one.id === relationId)!;
      const path = (fieldId: string): ValidationOperand => ({
        schemaVersion,
        kind: 'path',
        relationIds: [relationId],
        fieldId,
      });
      const asked =
        fact.kind === 'yes'
          ? isYes(path(fact.field))
          : isOne(path(link.stageField!), fact.stages);
      return link.optional
        ? join('all', [required(linkOperand(relationId)), asked])
        : asked;
    }
  }
}

/** The rule as the one condition: it holds when `when` is not so, or `then` is. */
export function whenThenPredicate(
  offers: FactOffers,
  rule: WhenThen,
): ValidationPredicate {
  const then = factPredicate(offers, rule.then);
  return rule.when
    ? {
        schemaVersion,
        kind: 'any',
        terms: [not(factPredicate(offers, rule.when)), then],
      }
    : then;
}

/** Where the rule speaks on a form: beside what it demands. */
export const factAnchor = (fact: RecordFact): string =>
  'link' in fact && fact.link !== undefined
    ? fact.link
    : (fact as { field: string }).field;

/** Why the whole rule cannot be asked, in one sentence; null: it can. */
export function whenThenRefusal(
  offers: FactOffers,
  rule: WhenThen,
  /** A save looks at stages people move; an action looks at every stage. */
  place: 'save' | 'action',
): string | null {
  const facts = [...(rule.when ? [rule.when] : []), rule.then];
  for (const fact of facts) {
    const refused = factRefusal(offers, fact);
    if (refused) return refused;
    if (
      place === 'save' &&
      fact.kind === 'linkedStage' &&
      !offers.links.find((one) => one.id === fact.link)!.stageOnSave
    )
      return 'The stage of this linked record is moved by the system, so a save cannot ask for it. Put the rule before an action instead.';
  }
  return rule.when && JSON.stringify(rule.when) === JSON.stringify(rule.then)
    ? 'This rule asks for what it already says, so it would never refuse anything.'
    : null;
}

/** What a button asks of its record, or why it cannot. */
export function buttonCondition(
  offers: FactOffers,
  button: string,
  facts: readonly RecordFact[],
): RecordCondition | string {
  const asked: RecordConditionFact[] = [];
  for (const fact of facts) {
    const refused = factRefusal(offers, fact);
    if (refused) return refused;
    if (fact.kind === 'linkedStage' || (fact.kind === 'yes' && fact.link))
      return 'A button looks at the record itself, not at the record a link leads to. Put that rule before the action of the record the button makes.';
    asked.push(fact.kind === 'yes' ? { kind: 'yes', field: fact.field } : fact);
  }
  const message = `“${button}” is there only while ${facts.map((fact) => factWords(offers, fact)).join(' and ')}.`;
  return message.length > 240
    ? 'Ask for fewer things: the sentence would be too long.'
    : { facts: asked, message };
}

/** What the approver reads of a rule written here; null: another rule, or a
 * plain "this field is filled in", which has its own words. */
export function whenThenSentence(
  source: Source,
  entityId: string,
  predicate: unknown,
): string | null {
  const rule = readWhenThen(predicate);
  if (!rule || (!rule.when && ['field', 'yes'].includes(rule.then.kind)))
    return null;
  const offers = factOffers(source, entityId);
  const facts = [...(rule.when ? [rule.when] : []), rule.then];
  const through = facts.flatMap((fact) =>
    fact.kind === 'linkedStage' || (fact.kind === 'yes' && fact.link)
      ? [offers.links.find((one) => one.id === fact.link)?.label ?? 'link']
      : [],
  );
  return [
    whenThenWords(offers, rule),
    ...[...new Set(through)].map(
      (name) =>
        `Without a record behind “${name}” that is not so. A person who may not read that record cannot save or press where the rule looks at it; it is never named to them.`,
    ),
  ].join(' ');
}

/** A condition written here, read back for the approver; null: another shape. */
export function readWhenThen(predicate: unknown): WhenThen | null {
  const whole = predicate as ValidationPredicate | undefined;
  if (!whole) return null;
  if (
    whole.kind === 'any' &&
    whole.terms.length === 2 &&
    whole.terms[0]!.kind === 'not'
  ) {
    const when = readFact(whole.terms[0]!.term);
    const then = readFact(whole.terms[1]!);
    if (when && then) return { when, then };
  }
  const then = readFact(whole);
  return then ? { then } : null;
}

export function readFact(predicate: ValidationPredicate): RecordFact | null {
  const has = (term: ValidationPredicate, is: 'filled' | 'empty') =>
    term.kind !== 'required'
      ? null
      : term.operand.kind === 'link'
        ? ({ kind: 'link', link: term.operand.relationId, is } as const)
        : term.operand.kind === 'field' && term.operand.select === 'value'
          ? ({ kind: 'field', field: term.operand.fieldId, is } as const)
          : null;
  if (predicate.kind === 'required') return has(predicate, 'filled');
  if (predicate.kind === 'not') return has(predicate.term, 'empty');
  const guard = predicate.kind === 'all' ? predicate.terms[0] : undefined;
  if (guard && (predicate as { terms: readonly unknown[] }).terms.length !== 2)
    return null;
  const asked = guard
    ? (predicate as { terms: readonly ValidationPredicate[] }).terms[1]!
    : predicate;
  const terms = asked.kind === 'any' ? asked.terms : [asked];
  const values: (string | boolean)[] = [];
  let left: ValidationOperand | undefined;
  for (const term of terms) {
    if (
      term.kind !== 'comparison' ||
      term.operator !== 'equal' ||
      term.right.kind !== 'literal' ||
      (left && JSON.stringify(left) !== JSON.stringify(term.left))
    )
      return null;
    left = term.left;
    values.push(term.right.scalar.value);
  }
  if (!left) return null;
  const before = guard ? has(guard, 'filled') : null;
  if (left.kind === 'field' && left.select === 'value') {
    if (!guard && values.length === 1 && values[0] === true)
      return { kind: 'yes', field: left.fieldId };
    return before?.kind === 'field' &&
      before.field === left.fieldId &&
      values.every((value) => typeof value === 'string')
      ? { kind: 'choice', field: left.fieldId, options: values as string[] }
      : null;
  }
  if (left.kind !== 'path' || left.relationIds.length !== 1) return null;
  const link = left.relationIds[0]!;
  if (guard && !(before?.kind === 'link' && before.link === link)) return null;
  if (values.length === 1 && values[0] === true)
    return { kind: 'yes', field: left.fieldId, link };
  return values.every((value) => typeof value === 'string')
    ? { kind: 'linkedStage', link, stages: values as string[] }
    : null;
}
