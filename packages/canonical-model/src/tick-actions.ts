import { z } from 'zod';

import { layoutDigest } from './layout.js';
import {
  allSettableFields,
  linkableAction,
  ratePlansOf,
  type SettableField,
} from './linked-step.js';
import { stepsOfMove } from './merged-steps.js';
import type { PopupRevision } from './popup-actions.js';
import { active, rows, target, type Json } from './record-fact.js';
import { settlingApplications } from './settling-document.js';
import {
  STEP_CATALOG,
  type StepKind,
  type TickedRows,
  type TickTogether,
} from './step-catalog.js';

/**
 * TICK-ACT-1: the place "ticked rows" of a company's own button
 * (`popup-actions.ts`, the one button member). A person ticks rows of a list,
 * reads once what will happen, and says one yes. The button names an operation
 * of the application and how the rows are done. What the operation is, and
 * whether rows may be ticked for it, says the catalogue (`step-catalog.ts`);
 * nothing here knows an engine, a page or a trade.
 *
 * It gives nobody a right: each row takes exactly what its own button takes.
 */

/** A lower runtime does not know the place and would show no button. */
export const TICK_ACTIONS_OPERATION_READER = 272;

/** Buttons for ticked rows under one list. */
export const TICK_ACTIONS_LIMIT = 8;
/** Fields one button asks for. */
export const TICK_ASKS_LIMIT = 6;
/** Rows of one press, and results that a link makes of them. */
export const MOST_TICKED = 50;
export const MOST_TICKED_GROUPS = 10;

const version = z.literal('v6');
const id = z.string().min(5).max(180);
const digest = z.string().regex(/^[a-f0-9]{64}$/u);
/** What the button member holds beside its words, for this place. */
export const TickedRowsTarget = z.strictObject({
  schemaVersion: version,
  kind: z.literal('tickedRows'),
  operationId: id,
  contractVersion: digest,
  together: z.enum(['all', 'each']),
  /** Typed once for all ticked rows, or in each row, where it starts as the
   * row has it. Their order is the order on the form. */
  asks: z
    .array(z.strictObject({ fieldId: id, per: z.enum(['press', 'row']) }))
    .max(TICK_ASKS_LIMIT),
  /** The stored amount or quantity of a row that the review adds up. */
  figureFieldId: id.optional(),
});
export type TickedRowsTarget = z.infer<typeof TickedRowsTarget>;
export type TickAsk = TickedRowsTarget['asks'][number];

/** A button for ticked rows as the design holds it. */
export interface TickAction {
  readonly surfaceId: string;
  readonly actionId: string;
  readonly revisionId: string;
  /** The words on the button; one list has each only once. */
  readonly button: string;
  readonly target: TickedRowsTarget;
}

/** Two buttons of one list are the same when a person reads them as the same. */
export const tickButtonKey = (button: string): string =>
  button.trim().replaceAll(/\s+/gu, ' ').toLocaleLowerCase('en');

/** The buttons under one list that are in use; the order is that of the bar. */
export const tickActionsUnder = (surface: unknown): readonly TickAction[] =>
  (
    rows(surface, 'popupActions') as unknown as readonly PopupRevision[]
  ).flatMap(({ target: own, ...revision }) =>
    own.kind === 'tickedRows' && revision.status === 'active'
      ? [
          {
            surfaceId: revision.surface,
            actionId: revision.actionId,
            revisionId: revision.revisionId,
            button: revision.label.text,
            target: own,
          },
        ]
      : [],
  );
/** Of an authored or normalized package. */
export const tickActionsOf = (def: unknown): readonly TickAction[] =>
  rows(def, 'surfaces')
    .filter(active)
    .flatMap((surface) => tickActionsUnder(surface));
export const declaresTickActions = (def: unknown): boolean =>
  tickActionsOf(def).length > 0;

export interface TickField {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: SettableField['kind'] | 'number';
}
const NUMBERS = new Set([
  'exactDecimalFieldType',
  'integerFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
/** What a person can type in one box for several rows. */
const TYPED = new Set([
  ...NUMBERS,
  'dateFieldType',
  'booleanFieldType',
  'enumFieldType',
  'textFieldType',
]);
const kindOf = (field: Json | undefined) =>
  String((field?.fieldType as Json | undefined)?.kind);

/** An action that can be done on ticked rows of one record type. */
export interface TickedEntry {
  readonly operationId: string;
  readonly kind: StepKind;
  readonly ticked: TickedRows;
  /** What it is called where a person picks it: by its own button, or in words
   * where it has none of its own. */
  readonly name: string;
  /** The fields it always asks for, in their order. */
  readonly mustAsk: readonly string[];
  /** Whether the owner chooses what it asks for. */
  readonly mayAsk: boolean;
  /** Of what the button was agreed to: another one makes the button idle. */
  readonly contractVersion: string;
}
/** What can be ticked for the rows of one record type. */
export interface TickedType {
  readonly entries: readonly TickedEntry[];
  /** What a person may type: what a step may set, and a number that the
   * application does not work out itself. */
  readonly fields: readonly TickField[];
  /** The numbers a review can add up. */
  readonly figures: readonly TickField[];
}

/**
 * Of every record type, in ONE walk of the design: a change runs in a limited
 * time, so nothing here walks it again for each list, button or operation. Asked
 * afresh each time, because a change goes on changing the design.
 */
export function tickedTypes(def: unknown): ReadonlyMap<string, TickedType> {
  type Building = {
    entries: TickedEntry[];
    fields: TickField[];
    figures: TickField[];
  };
  const types = new Map<string, Building>();
  const of = (entityId: string): Building => {
    const known = types.get(entityId);
    if (known) return known;
    const made: Building = { entries: [], fields: [], figures: [] };
    types.set(entityId, made);
    return made;
  };
  for (const { entityId, field } of allSettableFields(def))
    of(entityId).fields.push({
      fieldId: field.fieldId,
      label: field.label,
      kind: field.kind,
    });
  const written = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((key) =>
      rows(def, key).map((one) => String(one.fieldId)),
    ),
  );
  const kinds = new Map<string, string>();
  for (const field of rows(def, 'fields')) {
    kinds.set(String(field.fieldId), kindOf(field));
    if (!active(field) || !NUMBERS.has(kindOf(field))) continue;
    const number = {
      fieldId: String(field.fieldId),
      label: String(field.label ?? field.fieldId),
      kind: 'number' as const,
    };
    const own = of(target(field.entity));
    own.figures.push(number);
    if (!written.has(number.fieldId)) own.fields.push(number);
  }

  const moves = new Map<
    string,
    { readonly entityId: string; readonly transition: Json }
  >();
  for (const machine of rows(def, 'stateMachines'))
    if (active(machine))
      for (const transition of rows(machine, 'transitions'))
        moves.set(String(transition.transitionId), {
          entityId: target(machine.entity),
          transition,
        });
  const issues = new Map(
    rows(def, 'openItems').map((item) => [
      String((item.issue as Json | undefined)?.operationId),
      String(item.entityId),
    ]),
  );
  const generations = new Map(
    rows(def, 'documentGenerations').map((one) => [
      String(one.operationId),
      one,
    ]),
  );
  const charges = new Map(
    ratePlansOf(def).map((plan) => [
      plan.generateOperationId,
      plan.billedEntityId,
    ]),
  );
  const settles = settlingApplications(def);

  for (const operation of rows(def, 'operations')) {
    if (!active(operation)) continue;
    const operationId = String(operation.operationId);
    const effect = operation.effect as Json;
    const add = (
      entityId: string,
      kind: StepKind,
      name: unknown,
      mustAsk: readonly string[] = [],
    ) => {
      const { ticked } = STEP_CATALOG[kind];
      if (ticked)
        of(entityId).entries.push({
          operationId,
          kind,
          ticked,
          name: String(name ?? operation.label ?? operationId),
          mustAsk,
          mayAsk: kind === 'setField',
          contractVersion: layoutDigest({
            entry: { kind, ticked },
            entityId,
            effect,
            permission: operation.permission,
            confirmation: operation.confirmation,
            mustAsk,
          }),
        });
    };
    const settled = settles.get(operationId);
    if (settled !== undefined) {
      add(
        settled,
        'settle',
        'Settle in full, with one document for each party and currency',
      );
      continue;
    }
    if (effect.kind === 'transitionStateEffect') {
      const move = moves.get(target(effect.transition));
      if (!move || operation.confirmation !== 'humanRequired') continue;
      const asks = rows(move.transition, 'argumentFields').map(target);
      if (
        // A move with steps of its own is read with all that they do, on its
        // own page: a review of several rows would not say it.
        !stepsOfMove(
          def as Parameters<typeof stepsOfMove>[0],
          move.transition as Parameters<typeof stepsOfMove>[1],
        ).length &&
        // Each record needs an approval of its own before it: also there.
        move.transition.approval === undefined &&
        asks.every((fieldId) => TYPED.has(kinds.get(fieldId) ?? ''))
      )
        add(move.entityId, 'move', move.transition.label, asks);
      continue;
    }
    if (effect.kind === 'updateRecordEffect') {
      add(target(effect.entity), 'setField', 'Change fields');
      continue;
    }
    const generation = generations.get(operationId);
    const host = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    const entityId =
      issues.get(operationId) ??
      charges.get(operationId) ??
      (generation ? String(generation.sourceEntityId) : undefined) ??
      (typeof host?.entity === 'string' ? host.entity : undefined);
    if (entityId === undefined) continue;
    // Only this operation and its own button: the rest is not walked again.
    const found = linkableAction(
      {
        ...(def as object),
        operations: [operation],
        documentGenerations: generation ? [generation] : [],
      } as unknown as Parameters<typeof linkableAction>[0],
      operationId,
      entityId,
    );
    if (found?.kind && !found.problem) add(entityId, found.kind, undefined);
  }
  return types;
}

/** Each list of records with its record type. */
export function tickLists(def: unknown): ReadonlyMap<
  string,
  {
    readonly label: string;
    readonly entityId: string;
    readonly slotId: string;
    readonly surface: Json;
  }
> {
  const queries = new Map(
    rows(def, 'queries').map((query) => [String(query.queryId), query]),
  );
  return new Map(
    rows(def, 'surfaces').flatMap((surface) => {
      const query = queries.get(target(surface.dataSource));
      const slot = rows(surface, 'slots').find(
        (one) => one.slot === 'bulkActions',
      );
      const entityId = active(query) ? target(query.sourceEntity) : '';
      return active(surface) &&
        surface.archetype === 'list' &&
        surface.list &&
        !surface.report &&
        !surface.openItemAccount &&
        slot &&
        entityId
        ? [
            [
              String(surface.surfaceId),
              {
                label: String(surface.label),
                entityId,
                slotId: String(slot.slotId),
                surface,
              },
            ] as const,
          ]
        : [];
    }),
  );
}

/** Why a button does not hold together, in words, or null. */
export function tickActionProblem(
  { button, target: own }: Pick<TickAction, 'button' | 'target'>,
  type: TickedType | undefined,
): string | null {
  const entry = type?.entries.find(
    (one) => one.operationId === own.operationId,
  );
  if (!type || !entry)
    return `“${button}” names an action that cannot be done on ticked rows of this list.`;
  if (entry.contractVersion !== own.contractVersion)
    return `The action of “${button}” changed. Open the button and save it again.`;
  if (!entry.ticked.together.includes(own.together))
    return own.together === 'all'
      ? `“${button}” can only be done row by row: each row is done or refused by itself.`
      : `“${button}” can only be done for all ticked rows or for none.`;
  const asked = own.asks.map((ask) => ask.fieldId);
  if (new Set(asked).size !== asked.length)
    return `“${button}” asks for a field twice.`;
  const missing = entry.mustAsk.filter((one) => !asked.includes(one));
  if (missing.length)
    return `“${button}” must ask for what the action needs (${missing.join(', ')}).`;
  for (const one of asked)
    if (
      !entry.mustAsk.includes(one) &&
      !(entry.mayAsk && type.fields.some((field) => field.fieldId === one))
    )
      return `“${button}” asks for a field that its action does not take (${one}).`;
  if (entry.mayAsk && !asked.length)
    return `“${button}” changes a field, so it asks for at least one.`;
  return own.figureFieldId !== undefined &&
    !type.figures.some((field) => field.fieldId === own.figureFieldId)
    ? `“${button}” adds up a field that is no number of these rows.`
    : null;
}

/** What a list may not hold at all, whatever its actions are. */
export function tickButtonsProblem(surface: unknown): string | null {
  const own = tickActionsUnder(surface);
  const keys = own.map((one) => tickButtonKey(one.button));
  const twice = own.find((_, at) => keys.indexOf(keys[at]!) !== at);
  return twice
    ? `This list has two buttons “${twice.button}”.`
    : own.length > TICK_ACTIONS_LIMIT
      ? `A list has at most ${String(TICK_ACTIONS_LIMIT)} buttons for ticked rows.`
      : null;
}

/** One field as the pages ask for it. */
export interface CompiledTickAsk extends TickAsk {
  readonly label: string;
  /** The kind of field, in the words of the language (`dateFieldType`). */
  readonly fieldKind: string;
  readonly options: readonly { readonly id: string; readonly label: string }[];
}
/** One button as a page and the runner read it. */
export interface CompiledTickAction {
  readonly surfaceId: string;
  readonly actionId: string;
  readonly revisionId: string;
  readonly button: string;
  readonly operationId: string;
  readonly contractVersion: string;
  readonly together: TickTogether;
  readonly entityId: string;
  readonly kind: StepKind;
  /** What the action itself is called on its own button. */
  readonly does: string;
  readonly asks: readonly CompiledTickAsk[];
  readonly figureFieldId?: string;
  readonly figureLabel?: string;
}

/**
 * What rides the surface manifest. A button whose action went or changed is
 * idle: it is left out here, and Customize says so. It never stops another
 * change of the company, nor an upgrade.
 */
export function bindTickActions(def: unknown): CompiledTickAction[] {
  if (!declaresTickActions(def)) return [];
  const types = tickedTypes(def);
  const lists = tickLists(def);
  const fields = new Map(
    rows(def, 'fields').map((field) => [String(field.fieldId), field]),
  );
  const labelOf = (fieldId: string) =>
    String(fields.get(fieldId)?.label ?? fieldId);
  return tickActionsOf(def).flatMap((action) => {
    const list = lists.get(action.surfaceId);
    const type = list && types.get(list.entityId);
    if (!list || tickActionProblem(action, type)) return [];
    const { target: own } = action;
    const entry = type!.entries.find(
      (one) => one.operationId === own.operationId,
    )!;
    return [
      {
        surfaceId: action.surfaceId,
        actionId: action.actionId,
        revisionId: action.revisionId,
        button: action.button,
        operationId: own.operationId,
        contractVersion: own.contractVersion,
        together: own.together,
        entityId: list.entityId,
        kind: entry.kind,
        does: entry.name,
        asks: own.asks.map((ask) => {
          const field = fields.get(ask.fieldId);
          return {
            ...ask,
            label: labelOf(ask.fieldId),
            fieldKind: kindOf(field),
            options: rows(field?.fieldType, 'options').map((option) => ({
              id: String(option.optionId),
              label: String(option.label ?? option.optionId),
            })),
          };
        }),
        ...(own.figureFieldId !== undefined && {
          figureFieldId: own.figureFieldId,
          figureLabel: labelOf(own.figureFieldId),
        }),
      },
    ];
  });
}
/** From a pinned surface payload. */
export const compiledTickActions = (
  surfacePayload: unknown,
  surfaceId?: string,
): readonly CompiledTickAction[] =>
  (
    rows(surfacePayload, 'tickActions') as unknown as CompiledTickAction[]
  ).filter((one) => surfaceId === undefined || one.surfaceId === surfaceId);
