/**
 * KIND-1: the buttons of a page and the boxes of a form of ours. A button is one
 * more way to an act that states itself; what it adds is when it is there, whom
 * it lets choose, and what it fills in.
 */
import { mustBeGiven } from './older-may-lack.js';
import { z } from 'zod';

import { APPROVALS_WAITING_SOURCE } from './step-catalog.js';
import { BOOKS_ACTS } from './books-acts.js';
import {
  doneOn,
  effectOf,
  fieldLabel,
  keptFields,
  labelOf,
  live,
  narrowings,
  needOf,
  person,
  rowOf,
} from './config-blocks.js';
import {
  CLOCK_ROW,
  MINE_BY,
  STANDS_BY,
  registerConfigBlock,
  type Act,
  type Gives,
  type Need,
  type Statement,
} from './config-contract.js';
import { rows, stateFieldIdOf, target, type Json } from './record-fact.js';
import { compositionStockImpact } from './schemas.js';
import { STEP_CATALOG } from './step-catalog.js';

const PLAIN = { money: false, stock: false, givesRight: false } as const;
const NODE = { schemaVersion: 'v6' } as const;
type Needs = NonNullable<Statement['needs']>[number][];
const text = (value: unknown) => String(value ?? '');
const entityOfQuery = (design: unknown, queryId: unknown) =>
  target(rowOf(design, 'queries', 'queryId', text(queryId))?.sourceEntity);
const maker = (design: unknown, entityId: string) =>
  live(design, 'operations').some(
    (op) =>
      effectOf(op).kind === 'createRecordEffect' &&
      target(effectOf(op).entity) === entityId,
  );

/** Acts of the catalogue that state themselves, here or beside their own block
 * (a copy: `config-blocks-made.ts`), whichever button starts them. Every other one
 * is “not known”, and so is a new one. */
const SAID = [
  ...['changeLink', 'copyRecord', 'fillLines', 'markSent', 'takeBackSent'],
];
/** KIND-2: an act of the books is an operation of the design, and a button of it
 * names that one (`operationIds`) and asks what the catalogue of those acts says.
 * The act states what it needs (`config-blocks-books.ts`), or is “not known” as an
 * act of an engine, by its own name: the button is one more way to it. */
const OF_THE_BOOKS: readonly string[] = BOOKS_ACTS.map(({ kind }) => kind);
/** KIND-2: an answer to what waits for a yes (`approval-answers.ts` of the provider):
 * the approval engine's own rule decides, and the block `approval` states it. The
 * button gives the same yes from a list, one request at a time. */
const ANSWERS = ['approveRequest', 'sendBackRequest'] as const;
/** As `tick-actions.ts` names an act that rests on no operation. */
const ANSWERED = ANSWERS.map(
  (kind) =>
    `${APPROVALS_WAITING_SOURCE.split(':')[0]!}:act.${kind.replace(/[A-Z]/gu, (one) => `_${one.toLowerCase()}`)}`,
);
const POPUP = 'surfaces.popupActions';
registerConfigBlock({
  block: 'page button',
  nature: {
    ...PLAIN,
    givesRight: true,
    changed: { by: ['addPopupActionRevision'] },
    takenOff: { by: ['addPopupActionRevision'] },
  },
  reads: {
    surfaces: `dataSource@ref lifecycle=active|retired
      popupActions(status=active|retired label(text)
      target:engineAction(action) target:tickedRows(operationId asks(fieldId)))`,
    openItems: `entityId lifecycle issue(operationId)
      states(open partiallySettled settled)`,
  },
  quiet: {
    'another way to an act that states itself, and where it stands': {
      surfaces: `popupActions(surface slot actionId revisionId predecessor
        place=everyPage|line|list|part|record|row|tickedRows part
        words(title(text) yes(text))
        scan(on=page|record fills at=anyPage|link
          when(currencies(by of) links(queryId relationId) where@condition))
        target:operation(operationId taskId contractVersion)
        target:update(operationId contractVersion)
        target:engineAction(operationIds needs=any contractVersion)
        target:tickedRows(contractVersion together=each figureFieldId
          asks(per=press|row))
        inputs(binding contractVersion source:userEntry() label(text) asked))`,
    },
  },
  open: {
    [`${POPUP}.target:workflowStart`]:
      'a workflow that a person starts: what it needs',
    [`${POPUP}.target:tickedRows.together=all`]:
      'engine: one act that takes several rows together',
    [`${POPUP}.inputs.source:constant`]:
      'a value that the button fills in, and whether it is taken',
    [`${POPUP}.inputs.source:recordField`]:
      'a value of the record that the button fills in: what if it is empty',
    [`${POPUP}.inputs.from`]:
      'an answer that has to stand in a list: what if it is not there',
    ...Object.fromEntries(
      Object.entries(STEP_CATALOG)
        .filter(
          ([kind, { button }]) =>
            typeof button !== 'string' &&
            ![...SAID, ...ANSWERS, ...OF_THE_BOOKS].includes(kind),
        )
        .map(([kind]) => [
          `${POPUP}.target:engineAction.action=${kind}`,
          'engine: what this act of a button asks for inside',
        ]),
    ),
  },
  states: (design): Statement => {
    const acts: Act[] = [];
    const open: NonNullable<Statement['open']>[number][] = [];
    const seen = new Set<string>();
    for (const surface of live(design, 'surfaces'))
      for (const button of rows(surface, 'popupActions')) {
        const { action: does, kind, operationId } = button.target as Json;
        const action = text(does);
        // Each ticked row takes what its own button takes (`tick-actions.ts`), and
        // an act of the design states that. One that asks with boxes of an
        // engine's own (`ask.…`) is another act, which only rests on that one.
        if (
          button.status === 'active' &&
          kind === 'tickedRows' &&
          !ANSWERED.includes(text(operationId)) &&
          (!rowOf(design, 'operations', 'operationId', text(operationId)) ||
            rows(button.target, 'asks').some(({ fieldId }) =>
              text(fieldId).startsWith('ask.'),
            ))
        )
          open.push({
            block: 'page button',
            entityId: entityOfQuery(design, target(surface.dataSource)),
            subject: `ticked ${text(operationId)}`,
            why: `“${text((button.label as Json).text)}” does something of an engine to each ticked row; what that asks for is stated by no declaration yet.`,
          });
        if (
          button.status !== 'active' ||
          !['markSent', 'takeBackSent'].includes(action)
        )
          continue;
        const entityId = entityOfQuery(design, target(surface.dataSource));
        const actId = `${action} ${entityId}`;
        if (seen.has(actId)) continue;
        seen.add(actId);
        const label = text((button.label as Json).text);
        const item = live(design, 'openItems').find(
          (one) => one.entityId === entityId,
        );
        const issue = live(design, 'operations').find(
          ({ operationId }) =>
            operationId === (item?.issue as Json | undefined)?.operationId,
        );
        if (!issue) {
          open.push({
            block: 'page button',
            entityId,
            subject: actId,
            why: `“${label}” stands on ${labelOf(design, entityId)}, and no paper is issued there.`,
          });
          continue;
        }
        const states = item!.states as Json;
        // `document-mark-action.ts` 112: once it is issued, and not when it is
        // void; 176, 178: a day between that of the paper and today.
        const says =
          action === 'markSent'
            ? 'it is recorded once, for a day that is not before the paper and not to come'
            : 'it takes back what was recorded, with a reason, and there has to be something';
        acts.push({
          actId,
          block: 'page button',
          label,
          entityId,
          by: person(design, issue, narrowings(design)),
          from: [states.open, states.partiallySettled, states.settled]
            .filter((one) => typeof one === 'string')
            .map(String),
          shows: [],
          fills: [],
          needs: [
            needOf(
              'page button',
              says,
              { kind: 'limit', values: [] },
              action === 'markSent'
                ? 'Take back first what was recorded.'
                : 'Say first that it was sent.',
            ),
          ],
        });
      }
    return { acts, open };
  },
});

const scalar = (value: unknown) =>
  typeof value === 'boolean'
    ? { kind: 'boolean', value }
    : typeof value === 'number'
      ? { kind: 'integer', value: String(value) }
      : { kind: 'text', value };
/** `surface-composition.ts` 3080: one that is empty is not the asked one, and
 * so it is “not that”. */
const heldBy = (
  fieldId: string,
  { operator, compare }: Json,
): Record<string, unknown> => {
  const field = { ...NODE, kind: 'field', fieldId, select: 'value' };
  const there = { ...NODE, kind: 'required', operand: field };
  const not = { ...NODE, kind: 'not', term: there };
  const same = (one: string) => ({
    ...NODE,
    kind: 'comparison',
    operator: one,
    left: field,
    right: { ...NODE, kind: 'literal', scalar: scalar(compare) },
  });
  if (compare === null) return operator === 'equals' ? not : there;
  return operator === 'equals'
    ? same('equal')
    : { ...NODE, kind: 'any', terms: [not, same('notEqual')] };
};
/** The row beside the stages that a condition looks at; null: none. */
const rowOfCondition = ({ value, operator, compare }: Json): string | null => {
  const { source, slotId } = value as Json;
  return ['equals', 'notEquals'].includes(text(operator)) &&
    (compare === null || typeof compare === 'string')
    ? source === 'booking'
      ? text(slotId)
      : source === 'timeClock'
        ? CLOCK_ROW
        : null
    : null;
};
const joined = (kind: 'all' | 'any', terms: readonly unknown[]) =>
  terms.length === 1 ? terms[0] : { ...NODE, kind, terms };

/** The part of a stock figure that says whether its place can be used, by the
 * name that the schema gives it. */
const PLACE_STANDS = Object.entries(compositionStockImpact.shape).find(
  ([, part]) => part instanceof z.ZodObject && 'usable' in part.shape,
)![0];
/** A stop of the charge that somebody planned: a page finds it, and no stage of
 * the row that a booking states stands for it. */
const isPlanned = ({ value, compare }: Json): boolean =>
  (value as Json).field === 'stopState' && compare === 'planned';
const ACTIONS = 'surfaces.composition.actions';
registerConfigBlock({
  block: 'task of a page',
  nature: {
    ...PLAIN,
    changed: { none: 'No change alters it on a live design.' },
    takenOff: { none: 'No change takes it off a live design.' },
  },
  reads: {
    surfaces: `dataSource@ref surfaceRole=form|list|record
      lifecycle=active|retired composition(actions(
        conditions(value:record(field) value:selected(field)
          value:booking(slotId field=${STANDS_BY.join('|')})
          value:timeClock(field=${MINE_BY.join('|')})
          operator=equals|notEquals compare)
        inputs(label eligibility(queryId))
        steps(operation@ref each)))`,
    queries: 'queryId sourceEntity@ref',
    fields: 'fieldId entity@ref',
    operations: `operationId lifecycle=active|retired
      effect:transitionStateEffect(transition@ref)
      effect:createRecordEffect(entity@ref) effect:updateRecordEffect(entity@ref)
      effect:archiveRecordEffect(entity@ref)
      effect:restoreRecordEffect(entity@ref)
      effect:registeredCapabilityEffect(transitions@ref)`,
  },
  quiet: {
    'its words, and by which answers one can be chosen': {
      surfaces: `composition(actions(label inputs(query@ref required
        eligibility(relationId filters(fieldId value)))))`,
    },
    'which rows it is shown beside': {
      surfaces: 'composition(actions(conditions(value:selected(datasetId))))',
    },
    // `surface-composition.ts` 5404 to 5540: where a figure cannot be read it
    // says so, and goes on.
    'shows what the stock is and would be; it stops nobody': {
      surfaces: `composition(actions(stockImpacts(datasetId query@ref item@given
        location@given quantity@given
        fields(available item location onHand reserved)
        ${PLACE_STANDS}(field label query@ref usable)
        onHand=decrease|increase|unchanged
        reserved=decrease|increase|unchanged)))`,
    },
  },
  open: {
    [`${ACTIONS}.conditions.operator=positive`]:
      'a button that is there while a figure is above zero',
    ...Object.fromEntries(
      ['literal', 'input', 'step', 'generated', 'viewer'].map((source) => [
        `${ACTIONS}.conditions.value:${source}`,
        'a button that is there for some people alone',
      ]),
    ),
    ...Object.fromEntries(
      [
        ...['bookingId', 'revision', 'resource', 'start', 'end', 'holdUntil'],
        ...['recordedBookingId', 'recordedRevision', 'evidenceId'],
        ...['evidenceRevision', 'pausedBookingId', 'pausedRevision'],
        ...['lastPauseRevision', 'stopId', 'stopRevision', 'collectedId'],
        ...['collectedRevision', 'momentRevision'],
      ].map((field) => [
        `${ACTIONS}.conditions.value:booking.field=${field}`,
        'a button that looks at which booking stands there, or at its hours',
      ]),
    ),
    ...Object.fromEntries(
      [
        ...['myName', 'myOpenElsewhere', 'myOpenElsewhereStale'],
        'myBreakSince',
      ].map((field) => [
        `${ACTIONS}.conditions.value:timeClock.field=${field}`,
        'a button that looks at whose clock it is, at one elsewhere, or a break',
      ]),
    ),
  },
  states: (design): Statement => {
    const needs: Needs = [];
    /** Of each act, when a button for it is there; null: one asks nothing. */
    const ways = new Map<string, (Json | null)[]>();
    const pages = new Set(
      live(design, 'surfaces')
        .filter(({ surfaceRole }) => surfaceRole !== 'list')
        .map(({ dataSource }) => entityOfQuery(design, target(dataSource))),
    );
    const entityOf = (id: string) =>
      target(rowOf(design, 'fields', 'fieldId', id)?.entity) ||
      target(
        live(design, 'stateMachines').find((one) => stateFieldIdOf(one) === id)
          ?.entity,
      );
    for (const surface of live(design, 'surfaces'))
      for (const action of rows(surface.composition, 'actions')) {
        const page = entityOfQuery(design, target(surface.dataSource));
        for (const [at, step] of rows(action, 'steps').entries()) {
          const actId = target(step.operation);
          const conditions = rows(action, 'conditions');
          const known = ways.get(actId) ?? [];
          ways.set(actId, known);
          // A later step works on what an earlier one made, or on each row.
          known.push(
            at > 0 || step.each || !conditions.length
              ? null
              : { page, conditions },
          );
          if (at > 0) continue;
          for (const input of rows(action, 'inputs')) {
            const may = input.eligibility as Json | undefined;
            if (!may) continue;
            const of = entityOfQuery(design, may.queryId);
            const which = `“${text(input.label)}”`;
            const says = `only one that a ${labelOf(design, of)} names can be chosen for ${which}`;
            needs.push({
              actId,
              need: needOf(
                'task of a page',
                says,
                maker(design, of)
                  ? { kind: 'limit', values: [] }
                  : {
                      kind: 'open',
                      why: `Nothing in the design says who makes a ${labelOf(design, of)}.`,
                    },
                `Make a ${labelOf(design, of)} for it first.`,
              ),
            });
          }
        }
      }
    for (const [actId, all] of ways) {
      const op = rowOf(design, 'operations', 'operationId', actId);
      if (!op || all.includes(null)) continue;
      const { kind, entity } = effectOf(op);
      // The record's own page makes, edits and archives it as well.
      if (entity && kind !== 'registeredCapabilityEffect')
        if (pages.has(target(entity))) continue;
      const label = text(op.label) || actId;
      const own = target(entity);
      // Where what is booked, or a clock, stands is a row beside the stages of
      // the record, and whoever books or clocks states it. With several buttons
      // it is read where nothing else decides about any of them.
      const conditions = (all as { conditions: Json[] }[]).map(
        (one) => one.conditions,
      );
      const beside = new Set(conditions.flat().map(rowOfCondition));
      if (all.length === 1 || (beside.size === 1 && !beside.has(null))) {
        for (const row of beside)
          if (row !== null)
            needs.push({
              actId,
              need: needOf(
                'task of a page',
                'the button for it is there only when its own condition holds',
                conditions.flat().some(isPlanned)
                  ? {
                      kind: 'open',
                      why: 'It asks for a stop that is only planned, and no row says that.',
                    }
                  : {
                      ...{ kind: 'reads', row },
                      any: conditions.map((some) =>
                        some
                          .filter((one) => rowOfCondition(one) === row)
                          .map(({ value, operator, compare }) => ({
                            name: text((value as Json).field),
                            is: operator === 'equals',
                            value: compare as string | null,
                          })),
                      ),
                    },
                'Change when the button is there.',
              ),
            });
        if (!beside.has(null)) continue;
        all[0] = {
          ...all[0]!,
          conditions: conditions[0]!.filter(
            (one) => rowOfCondition(one) === null,
          ),
        };
      }
      const some = (all as Json[]).map(({ page, conditions }) =>
        (conditions as Json[]).map((one) => {
          const { value } = one as { value: Json };
          const id = text(value.field);
          const of = own || text(page);
          return ['record', 'selected'].includes(text(value.source)) &&
            one.operator !== 'positive' &&
            entityOf(id) === of
            ? heldBy(id, one)
            : null;
        }),
      );
      const needOn = (entityId: string): Need =>
        needOf(
          'task of a page',
          `the button for it is there only when its own condition holds`,
          some.every((terms) => !terms.includes(null)) &&
            kind !== 'transitionStateEffect' &&
            (own || (all as Json[]).every(({ page }) => page === entityId))
            ? {
                ...{ kind: 'holds', strict: true, there: true },
                predicate: joined(
                  'any',
                  some.map((terms) => joined('all', terms)),
                ),
              }
            : {
                kind: 'open',
                why: `The button for “${label}” stands on another page, or it has another way than that button; that is not followed.`,
              },
          'Change when the button is there, or let the record get those values.',
        );
      const does = doneOn(design, op);
      needs.push({ actId, need: needOn(does.entityId) });
      // Asked at the press; what it does with its own documents asks no more.
      if (!does.moves) continue;
      // An engine makes these moves with it, on whichever record has them.
      for (const move of rows(effectOf(op), 'transitions').map(target))
        needs.push({
          actId: `${actId} ${move}`,
          need: needOn(
            target(
              live(design, 'stateMachines').find((one) =>
                rows(one, 'transitions').some(
                  ({ transitionId }) => transitionId === move,
                ),
              )?.entity,
            ),
          ),
        });
    }
    return { needs };
  },
});

const SIDES = ['headerFields', 'lineFields'] as const;
const EDITOR = 'surfaces.documentEditor';
/** The form of a document of ours: which boxes start with something, which are
 * filled in by a chosen record alone, and what the save puts in. */
registerConfigBlock({
  block: 'document form',
  nature: {
    ...PLAIN,
    changed: { none: 'It is written with the page, by no change of its own.' },
    takenOff: { none: 'It is written with the page, by no change of its own.' },
  },
  reads: {
    surfaces: `documentEditor(createValues(fieldId
        value:literal(value) value:record() value:generated() value:actor())
      lineCreateValues(fieldId value:literal(value))
      ${SIDES.map(
        (side) => `${side}(fieldId reference(queryId)
          presentation(kind=choice|derived|multiline sourceFieldId))`,
      ).join(' ')})`,
    fields: 'fieldId entity@ref presence',
    queries: 'queryId sourceEntity@ref',
  },
  quiet: {
    'how a record is looked for, and what is shown of it': {
      surfaces: `documentEditor(createValues(value:record(field=recordId)
        value:generated(value=instant) value:actor(field=principalId))
        ${SIDES.map(
          (side) => `${side}(label presentation(referenceFieldId)
          reference(getQueryId labelFieldIds detailFieldIds
          details(listSurfaceId values(fieldId label))
          searchChildren(queryId relationId fieldId)))`,
        ).join(' ')})`,
    },
    // `document-editor.ts` 974, 1843, 1910: where nothing is found it stays
    // empty, and whoever fills in the form can type another one.
    'what a box starts with; a person may change it': {
      surfaces: `documentEditor(${SIDES.map(
        (side) =>
          `${side}(defaultNow defaultDaysFromToday
            defaultFrom(referenceFieldId sourceFieldId headerFieldId))`,
      ).join(' ')})`,
    },
  },
  open: Object.fromEntries(
    SIDES.flatMap((side) => [
      [
        `${EDITOR}.${side}.defaultFrom.tiers`,
        'a price it starts with, and in which currency',
      ],
      [
        `${EDITOR}.${side}.defaultFrom.sourceByHeader`,
        'a value it starts with that hangs on another box',
      ],
      [
        `${EDITOR}.${side}.presentation.tiers`,
        'a value nobody types: what if no list has one',
      ],
      [
        `${EDITOR}.${side}.presentation.sourceByHeader`,
        'a value nobody types that hangs on another box',
      ],
      [`${EDITOR}.${side}.reference.eligibility`, 'which can be chosen there'],
      [`${EDITOR}.${side}.reference.within`, 'which can be chosen there'],
      [
        `${EDITOR}.${side}.reference.create`,
        'a record that is made on the way: its required values',
      ],
    ]),
  ),
  states: (design): Statement => {
    const kept = keptFields(design);
    const needs: Needs = [];
    const keeps: NonNullable<Statement['keeps']>[number][] = [];
    const seen = new Set<string>();
    const required = (id: string) =>
      rowOf(design, 'fields', 'fieldId', id)?.presence === 'required';
    // CHANGE-MUST: a new record, where older ones may lack it.
    const asked = (id: string) =>
      mustBeGiven(rowOf(design, 'fields', 'fieldId', id));
    for (const surface of live(design, 'surfaces')) {
      const editor = surface.documentEditor as Json | undefined;
      for (const { fieldId, value } of [
        ...rows(editor, 'createValues'),
        ...rows(editor, 'lineCreateValues'),
      ]) {
        const { source, value: fixed } = value as Json;
        const gives: Gives =
          source === 'literal'
            ? {
                kind: 'stated',
                answers: { kind: 'oneOf', values: [text(fixed)] },
              }
            : { kind: 'number' };
        if (!seen.has(text(fieldId)))
          keeps.push({ value: text(fieldId), gives });
        seen.add(text(fieldId));
      }
      for (const field of SIDES.flatMap((side) => rows(editor, side))) {
        const id = text(field.fieldId);
        const entityId = target(rowOf(design, 'fields', 'fieldId', id)?.entity);
        if (!asked(id) || seen.has(`must ${id}`)) continue;
        seen.add(`must ${id}`);
        const { presentation = {}, reference } = field as {
          presentation?: Json;
          reference?: Json;
        };
        const from = text(presentation.sourceFieldId);
        const ask = (says: string, why: string | null, cure: string) =>
          needs.push(
            ...live(design, 'operations')
              .filter(
                (op) =>
                  effectOf(op).kind === 'createRecordEffect' &&
                  target(effectOf(op).entity) === entityId,
              )
              .map((op) => ({
                actId: text(op.operationId),
                need: needOf(
                  'document form',
                  says,
                  why === null
                    ? { kind: 'limit', values: [] }
                    : { kind: 'open', why },
                  cure,
                ),
              })),
          );
        if (presentation.kind === 'derived' && from)
          ask(
            `“${fieldLabel(design, id)}” is taken from the chosen record, and nobody types it`,
            required(from) && !kept.has(from)
              ? null
              : `“${fieldLabel(design, from)}” may be empty there.`,
            `Fill in “${fieldLabel(design, from)}” on that record.`,
          );
        if (reference) {
          const of = entityOfQuery(design, reference.queryId);
          ask(
            `there has to be a ${labelOf(design, of)} to choose`,
            maker(design, of)
              ? null
              : `Nothing in the design says who makes a ${labelOf(design, of)}.`,
            `Let somebody make a ${labelOf(design, of)}.`,
          );
        }
      }
    }
    return { needs, keeps };
  },
});
