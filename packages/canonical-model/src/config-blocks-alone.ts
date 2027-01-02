/**
 * KIND-1: a value that starts by itself, on a record or a line that is made with
 * no form open. On a form nothing found is an empty box, and somebody types
 * (`looked up`); here nobody can, so what finds nothing refuses the whole press
 * (`module-runtime-interpreter.ts` 11139 and 11414; 11113 where two answers are
 * equally close). Each act that makes one is asked for each such value.
 */
import {
  actsOfMove,
  effectOf,
  fieldLabel,
  labelOf,
  linkFrom,
  linkTo,
  live,
  keptFields,
  needOf,
  rowOf,
} from './config-blocks.js';
import {
  registerConfigBlock,
  type Need,
  type Statement,
  type Want,
} from './config-contract.js';
import { linksKeptAfterArchive } from './kept-records.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { mustBeGiven } from './older-may-lack.js';
import { rows, target, type Json } from './record-fact.js';

const text = (value: unknown) => String(value ?? '');
type Needs = NonNullable<Statement['needs']>[number][];
type Opens = NonNullable<Statement['open']>[number][];

/** Whether something is filled in: for certain, perhaps, or never. */
type Sure = 'always' | 'perhaps' | 'never';
const best = (all: readonly Sure[]): Sure =>
  all.find((one) => one === 'always') ??
  all.find((one) => one === 'perhaps') ??
  'never';
const least = (all: readonly Sure[]): Sure =>
  all.find((one) => one === 'never') ??
  all.find((one) => one === 'perhaps') ??
  'always';
/** What the act puts into the new record by itself. */
type Given = ReadonlyMap<string, Sure>;

/** A must, of a field or a link, that a person or a copy fills in. */
export const isMust = (
  design: unknown,
  id: string,
  kept: ReadonlyMap<string, unknown>,
): boolean =>
  !kept.has(id) &&
  (rowOf(design, 'fields', 'fieldId', id)?.presence === 'required' ||
    rowOf(design, 'relations', 'relationId', id)?.required === true);
/** CHANGE-MUST: the same of a new record, where older ones may lack it. */
const isAsked = (
  design: unknown,
  id: string,
  kept: ReadonlyMap<string, unknown>,
): boolean =>
  !kept.has(id) &&
  mustBeGiven(
    rowOf(design, 'fields', 'fieldId', id) ??
      rowOf(design, 'relations', 'relationId', id),
  );

const givenBy = (
  design: unknown,
  pairs: readonly Json[],
  alone: readonly unknown[] = [],
): Given => {
  const kept = keptFields(design);
  return new Map<string, Sure>([
    ...pairs.map(
      ({ from, to }) =>
        [
          text(to),
          isMust(design, text(from), kept) ? 'always' : 'perhaps',
        ] as const,
    ),
    ...alone
      .filter((id) => typeof id === 'string')
      .map((id) => [id, 'always'] as const),
  ]);
};

/** How certain each value of a new record of the type that starts by itself is,
 * when nobody has a form: by the value it is about. */
function startsAlone(design: unknown, entityId: string, given: Given) {
  const kept = keptFields(design);
  const rules = live(design, 'resolvedValues').filter(
    (rule) => rule.kind === 'start' && rule.entityId === entityId,
  );
  const stay = linksKeptAfterArchive(design);
  const stored = new Set(
    live(design, 'entities').flatMap(({ reportSource }) =>
      rows(reportSource, 'amounts').flatMap(({ fieldId, currency }) =>
        (currency as Json).kind === 'stored' ? [text(fieldId)] : [],
      ),
    ),
  );
  const type = (id: string) =>
    rowOf(design, 'fields', 'fieldId', id)?.fieldType as Json | undefined;
  /** What stands in a value of another record, and may be taken from there. */
  const holds = (from: string, to: string): Sure => {
    const link = rowOf(design, 'relations', 'relationId', from);
    if (!isMust(design, from, kept)) return 'perhaps';
    // One that is archived is not taken (12045); a link that stays allows it.
    if (link)
      return link.archiveBehavior === 'restrict' && !stay.has(from)
        ? 'always'
        : 'perhaps';
    const [theirs, own] = [type(from), type(to)];
    // A choice of theirs need not be one of ours (12051), a text may be too
    // long (12052), and nothing is taken in another currency (`mixed`).
    return theirs?.kind === 'enumFieldType' ||
      stored.has(from) ||
      stored.has(to) ||
      (theirs?.kind === 'textFieldType' &&
        Number(theirs.maximumLength) > Number(own?.maximumLength))
      ? 'perhaps'
      : 'always';
  };
  const answers = new Map<string, Sure>();
  /** What stands in a value of the new record itself. */
  const own = (id: string): Sure => {
    const put = given.get(id);
    if (put === 'always') return put;
    const rule = rules.find(({ fieldId }) => fieldId === id);
    return best([put ?? 'never', rule ? answer(rule) : 'never']);
  };
  const place = (one: Json, value: string, to: string): Sure =>
    least([
      own(text(one.relationId)),
      one.through === undefined ? 'always' : holds(text(one.through), ''),
      holds(value, to),
    ]);
  const answer = (rule: Json): Sure => {
    const id = text(rule.fieldId);
    const known = answers.get(id);
    if (known) return known;
    // Two that wait for each other start from nothing.
    answers.set(id, 'never');
    const from = text(rule.sourceFieldId);
    const other = rule.otherwise as Json | undefined;
    const said = (): Sure => {
      // The form offers it, and nothing is filled in without one.
      if (rule.suggest === true) return 'never';
      const rest = [
        ...rows(rule, 'next').map((one) => place(one, text(one.fieldId), id)),
        ...(other?.kind === 'linked'
          ? [place(other, text(other.fieldId), id)]
          : []),
        ...(other?.kind === 'fixed' ? ['always' as const] : []),
      ];
      if (rule.remembers) return best(['perhaps', ...rest]);
      const first =
        rule.relationId === undefined ? own(from) : place(rule, from, id);
      if (rule.prices) return least([first, 'perhaps']);
      const lowest =
        rule.atLeastFieldId === undefined
          ? []
          : [
              rule.relationId === undefined
                ? own(text(rule.atLeastFieldId))
                : place(rule, text(rule.atLeastFieldId), id),
            ];
      const found = best([first, ...lowest, ...rest]);
      // A gap in the table is filled with nothing else (`startingValueOf`).
      return rule.bands ? least([found, 'perhaps']) : found;
    };
    const sure = said();
    answers.set(id, sure);
    return sure;
  };
  return rules.map((rule) => ({
    rule,
    id: text(rule.fieldId),
    must: isAsked(design, text(rule.fieldId), kept),
    sure: best([given.get(text(rule.fieldId)) ?? 'never', answer(rule)]),
    /** Two answers equally close refuse it, must or not. */
    twice: rule.prices !== undefined || rule.bands !== undefined,
  }));
}

/** What a new record of the type asks of whatever makes it with no form open. */
function asksAlone(design: unknown, entityId: string, given: Given): Need[] {
  const on = labelOf(design, entityId);
  return startsAlone(design, entityId, given).flatMap(
    ({ rule, id, must, sure, twice }) => {
      if (given.get(id) === 'always' || (!must && !twice)) return [];
      if (must && sure === 'always') return [];
      const name = `“${fieldLabel(design, id)}”`;
      const link = text(rule.relationId);
      const from = rule.remembers
        ? 'what was chosen before'
        : `“${fieldLabel(design, link || text(rule.sourceFieldId))}”`;
      const want: Want = !must
        ? {
            kind: 'open',
            why: `${name} is looked up, and where two answers are equally close nothing is saved and nobody can type it here; whether there are two is not followed.`,
          }
        : sure === 'never'
          ? {
              kind: 'never',
              why:
                rule.suggest === true
                  ? `${name} is only proposed on a form, and no form is open here.`
                  : `${name} starts from ${from}, which is never there here, and nobody can type it.`,
            }
          : {
              kind: 'open',
              why: `${name} starts from ${from}, which may leave it empty, and nobody can type it here.`,
            };
      return [
        needOf(
          'no form open',
          must
            ? `each new ${on} needs ${name}`
            : `${name} of each new ${on} is looked up`,
          want,
          !must
            ? 'Keep one price, or one row, for each case; or let somebody make the record on its own form.'
            : sure === 'never'
              ? `Copy ${name} too, or make it optional on ${on}.`
              : `Let ${from} always give one: make it a must there, or give ${name} a set amount for where there is none. Or make ${name} optional on ${on}.`,
        ),
      ];
    },
  );
}

/** The types that are read on the way to a must that is no amount: whoever may
 * not open one is told of nothing there (12004), and is refused. */
export const readAlone = (design: unknown, entityId: string): string[] => {
  const kept = keptFields(design);
  return live(design, 'resolvedValues').flatMap((rule) =>
    rule.kind === 'start' &&
    rule.entityId === entityId &&
    rule.referenceValueFieldId === undefined &&
    rule.suggest !== true &&
    isAsked(design, text(rule.fieldId), kept)
      ? [rule, ...rows(rule, 'next')]
          .flatMap(({ relationId, through }) => [relationId, through])
          .filter((id) => id !== undefined)
          .map((id) => linkTo(design, text(id)))
      : [],
  );
};

registerConfigBlock({
  block: 'no form open',
  nature: {
    ...{ money: true, stock: false, givesRight: false },
    changed: { by: ['declareStartingValue'] },
    takenOff: { by: ['declareStartingValue'] },
  },
  reads: {
    resolvedValues: `kind=start entityId fieldId lifecycle relationId through
      sourceFieldId atLeastFieldId next(relationId through fieldId)
      otherwise(kind=fixed|linked relationId through fieldId) suggest
      bands prices(quantityFieldId unitFieldId party(relationId)) remembers referenceValueFieldId`,
    entities: `entityId label
      reportSource(amounts(fieldId currency(kind=fixed|stored)))`,
    fields: `fieldId entity@ref label presence fieldType(kind maximumLength)`,
    relations: `relationId sourceEntity@ref targetEntity@ref required
      archiveBehavior=restrict|retainReference
      lifecycle=active|retired ownership=parentScopedChild|reference`,
    lineFills: 'id lifecycle targetLines map(from to)',
    documentGenerations: `operationId label lifecycle
      target:create(entityId backLinkRelationId header(from to) stampFieldIds
        mark(fieldId) lines(toRelationId backLinkRelationId map(from to)))`,
    operations: `operationId lifecycle=active|retired
      effect:createRecordEffect(entity@ref)
      effect:setRelationEffect(relationId later)
      effect:archiveRecordEffect(keeps(afterArchive))`,
    workflows: 'workflowId grants(operations proposes)',
    recordCopies: 'id entityId along backLink',
  },
  states: (design): Statement => {
    const needs: Needs = [];
    const open: Opens = [];
    const kept = keptFields(design);
    const merged = mergedSteps(design);
    const steps = live(merged, 'stateMachines').flatMap((machine) =>
      rows(machine, 'transitions').flatMap((move) =>
        stepsOfMove(merged, move).map((step) => ({ step, move })),
      ),
    );
    // A program of the company presses the button when it says so: the walk
    // takes that as a perhaps, and never asks what the button copies.
    const buttons = new Map(
      live(design, 'documentGenerations').map(
        (one) => [text(one.operationId), one] as const,
      ),
    );
    for (const { step, move } of steps) {
      const button = step.rule && buttons.get(step.operationId);
      const goal = button && (button.target as Json);
      if (!goal || goal.kind !== 'create') continue;
      const lined = goal.lines as Json | undefined;
      for (const [entityId, pairs] of [
        [text(goal.entityId), rows(goal, 'header')],
        [linkFrom(design, text(lined?.toRelationId)), rows(lined, 'map')],
      ] as const) {
        const by = givenBy(design, pairs);
        const found = startsAlone(design, entityId, by);
        for (const { from, to } of pairs) {
          const id = text(to);
          const sure = found.find((one) => one.id === id)?.sure ?? by.get(id);
          if (!isAsked(design, id, kept) || sure === 'always') continue;
          const why = `It is copied from “${fieldLabel(design, text(from))}”, which may be empty when the program says yes.`;
          const need = needOf(
            'no form open',
            `“${text(button!.label)}”, which a program of the company may press then, needs “${fieldLabel(design, id)}” for each new ${labelOf(design, entityId)}`,
            { kind: 'open', why },
            `Make “${fieldLabel(design, text(from))}” a must, or make “${fieldLabel(design, id)}” optional on ${labelOf(design, entityId)}.`,
          );
          for (const actId of actsOfMove(design, text(move.transitionId)))
            needs.push({ actId, need });
        }
      }
    }
    if (!live(design, 'resolvedValues').some(({ kind }) => kind === 'start'))
      return { needs };
    const given = (pairs: readonly Json[], ...alone: readonly unknown[]) =>
      givenBy(design, pairs, alone);
    const add = (actId: string, entityId: string, by: Given) =>
      needs.push(
        ...asksAlone(design, entityId, by).map((need) => ({ actId, need })),
      );
    // `executeLineFill`, 3729.
    for (const fill of live(design, 'lineFills'))
      add(
        text(fill.id),
        linkFrom(design, text(fill.targetLines)),
        given(rows(fill, 'map'), fill.targetLines),
      );
    // A button makes it through the type's own create (5947), and each of its
    // lines (6345); so does a step that presses it, and one for each line. No
    // button is written that leaves out a must (`unfilledProblem`), and the
    // button itself asks for what it copies there (`config-blocks.ts`).
    const asked = (pairs: readonly Json[]) =>
      pairs.flatMap(({ to }) => (isAsked(design, text(to), kept) ? [to] : []));
    for (const one of live(design, 'documentGenerations')) {
      const goal = one.target as Json;
      if (goal.kind !== 'create') continue;
      const lined = goal.lines as Json | undefined;
      add(
        text(one.operationId),
        text(goal.entityId),
        given(
          rows(goal, 'header'),
          ...asked(rows(goal, 'header')),
          goal.backLinkRelationId,
          ...((goal.stampFieldIds as unknown[] | undefined) ?? []),
          (goal.mark as Json | undefined)?.fieldId,
        ),
      );
      if (lined)
        add(
          text(one.operationId),
          linkFrom(design, text(lined.toRelationId)),
          given(
            rows(lined, 'map'),
            ...asked(rows(lined, 'map')),
            lined.toRelationId,
            lined.backLinkRelationId,
          ),
        );
    }
    // A copy makes it and its lines through their own creates. What went along is
    // filled in where it is a must; else it is looked up, as on a form.
    for (const copy of rows(design, 'recordCopies')) {
      const along = copy.along as readonly string[];
      const of = (type: string) =>
        along
          .filter(
            (id) =>
              target(
                rowOf(design, 'fields', 'fieldId', id)?.entity ??
                  rowOf(design, 'relations', 'relationId', id)?.sourceEntity,
              ) === type,
          )
          .map((id) => ({ from: id, to: id }));
      const entityId = text(copy.entityId);
      for (const [type, known] of [
        [entityId, copy.backLink] as const,
        ...live(design, 'relations')
          .filter(
            (link) =>
              link.ownership === 'parentScopedChild' &&
              target(link.targetEntity) === entityId,
          )
          .map((link) => [target(link.sourceEntity), link.relationId] as const),
      ])
        if (type === entityId || of(type).length)
          add(`copy ${text(copy.id)}`, type, given(of(type), known));
    }
    // A workflow makes one by its own code (`workflow-gateway.ts` 753).
    for (const { workflowId, grants } of rows(design, 'workflows')) {
      const { operations = [], proposes = [] } = grants as Record<
        string,
        string[]
      >;
      for (const id of [...operations, ...proposes]) {
        const op = rowOf(design, 'operations', 'operationId', id);
        if (!op || effectOf(op).kind !== 'createRecordEffect') continue;
        const entityId = target(effectOf(op).entity);
        for (const value of startsAlone(design, entityId, new Map()))
          if (value.must || value.twice)
            open.push({
              block: 'no form open',
              entityId,
              subject: text(workflowId),
              why: `The workflow “${text(workflowId)}” makes a ${labelOf(design, entityId)}, and “${fieldLabel(design, value.id)}” is looked up there. Where that gives no answer it is refused, unless the code puts one in; what it puts in stands in its own code.`,
            });
      }
    }
    // Another item or customer, or another unit, asks for the price again, and
    // neither the page of a link nor a step has a box for it (10950 and 11113).
    const again = (actId: string, value: string, what: string) => {
      const name = `“${fieldLabel(design, value)}”`;
      const why = `${name} is asked for again then. Where two prices are equally close nothing is changed, and nobody can type it here; whether there are two is not followed.`;
      needs.push({
        actId,
        need: needOf(
          'no form open',
          `${name} is looked up again with another “${fieldLabel(design, what)}”`,
          { kind: 'open', why },
          'Keep one price for each case.',
        ),
      });
    };
    const priced = live(design, 'resolvedValues').flatMap((rule) =>
      rule.kind === 'start' && rule.prices
        ? [{ rule, prices: rule.prices as Json }]
        : [],
    );
    if (!priced.length) return { needs, open };
    for (const op of live(design, 'operations')) {
      const { kind, relationId, later } = effectOf(op);
      if (kind !== 'setRelationEffect' || later !== true) continue;
      for (const { rule, prices } of priced)
        if (
          [rule.relationId, (prices.party as Json).relationId].includes(
            relationId,
          )
        )
          again(text(op.operationId), text(rule.fieldId), text(relationId));
    }
    for (const { step, move } of steps)
      for (const { rule, prices } of step.setField ? priced : [])
        if (
          [prices.quantityFieldId, prices.unitFieldId].includes(
            step.setField!.fieldId,
          )
        )
          for (const actId of actsOfMove(design, text(move.transitionId)))
            again(actId, text(rule.fieldId), step.setField!.fieldId);
    return { needs, open };
  },
});
