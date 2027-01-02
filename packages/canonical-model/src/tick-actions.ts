import { z } from 'zod';

import { layoutDigest } from './layout.js';
import {
  actionWritesEntry,
  allSettableFields,
  linkableAction,
  ratePlansOf,
  type SettableField,
} from './linked-step.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import type { PopupRevision } from './popup-actions.js';
import { active, rows, target, type Json } from './record-fact.js';
import { engineCatalogue, type EngineCatalogue } from './engine-sources.js';
import { settlingApplications } from './settling-document.js';
import { hasSource } from './source-list.js';
import {
  buttonOffers,
  STEP_CATALOG,
  stepEffects,
  type StepAsk,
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
export const TICK_ACTIONS_OPERATION_READER = 275;

/** Buttons for ticked rows under one list. */
export const TICK_ACTIONS_LIMIT = 8;
/** Fields one button asks for. */
export const TICK_ASKS_LIMIT = 8;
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

/** SCAN-1: whether a button over ticked rows names an act of an engine by the
 * act's own name, and no operation. Such a button gives nobody a right: that is
 * asked where a row is done, as behind the engine's button on a record. */
export const isNamedAct = (operationId: string): boolean =>
  Object.values(STEP_CATALOG).some(
    ({ ticked }) => ticked?.named === operationId,
  );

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

/** A question of an engine's own (`StepAsk`), as a button names it. */
export interface TickOwnAsk {
  readonly fieldId: string;
  readonly label: string;
  readonly ask: StepAsk;
}
const ownAskId = (ask: StepAsk) => `ask.${ask.id}`;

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
  /** What an engine's act asks itself, each with what the row starts with. What
   * the owner lets nobody type stays as it starts. */
  readonly ownAsks?: readonly TickOwnAsk[];
  /** Of what the button was agreed to: another one makes the button idle. */
  readonly contractVersion: string;
  /** What it does besides, in words: of its kind, and of this very action. */
  readonly effects: readonly string[];
  /** Entries of several record types with the same words here are one action
   * where a list holds rows of all those types. */
  readonly same: string;
}
/** An entry under one list: what it runs for each record type of its rows. */
export interface OfferedEntry extends TickedEntry {
  readonly on: readonly TickedOperation[];
}
export interface TickedOperation {
  readonly entityId: string;
  readonly operationId: string;
  readonly contractVersion: string;
  /** Every operation the act of an engine rests on, where it is one. */
  readonly operationIds?: readonly string[];
}
/** What can be ticked for the rows of one record type. */
export interface TickedType {
  readonly entries: readonly OfferedEntry[];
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
    entries: OfferedEntry[];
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
  // With the steps a company rule proposes: they are the move's as well.
  const design = mergedSteps(def);
  for (const machine of rows(design, 'stateMachines'))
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
      same: string = kind,
      posts = false,
      alone = posts,
    ) => {
      const { ticked: offered } = STEP_CATALOG[kind];
      if (!offered) return;
      // One entry in the books for each row, and one transaction writes one;
      // and a warning is worked out for one record, after the one before it.
      const ticked = alone
        ? { ...offered, together: ['each' as const] }
        : offered;
      const contractVersion = layoutDigest({
        // Not its words: another sentence of ours is no other agreement.
        entry: {
          kind,
          by: ticked.by,
          together: ticked.together,
          ...(posts && { posts }),
        },
        entityId,
        effect,
        permission: operation.permission,
        confirmation: operation.confirmation,
        mustAsk,
      });
      of(entityId).entries.push({
        operationId,
        kind,
        ticked,
        name: String(name ?? operation.label ?? operationId),
        mustAsk,
        mayAsk: kind === 'setField',
        contractVersion,
        effects: stepEffects({
          ...STEP_CATALOG[kind],
          ...(posts && { posts }),
        }),
        // Of several types in one list, only what is done alike is one action.
        same: `${same}${posts ? ' posts' : alone ? ' alone' : ''}`,
        on: [{ entityId, operationId, contractVersion }],
      });
    };
    const settled = settles.get(operationId);
    if (settled !== undefined) {
      add(
        settled.on,
        'settle',
        'Settle in full, with one document for each party and currency',
        [],
        `settle ${settled.by}`,
      );
      continue;
    }
    if (effect.kind === 'transitionStateEffect') {
      const move = moves.get(target(effect.transition));
      if (!move || operation.confirmation !== 'humanRequired') continue;
      const asks = rows(move.transition, 'argumentFields').map(target);
      const conditions = rows(move.transition, 'conditions');
      const posts = actionWritesEntry(def, target(effect.transition));
      if (
        // A move with steps of its own is read with all that they do, on its
        // own page: a review of several rows would not say it.
        !stepsOfMove(
          design as Parameters<typeof stepsOfMove>[0],
          move.transition as Parameters<typeof stepsOfMove>[1],
        ).length &&
        // Each record needs an approval of its own before it: also there.
        move.transition.approval === undefined &&
        // To let a record through at the credit limit, its own page shows the
        // figures and takes the name of what was read; it is refused elsewhere.
        !conditions.some(
          ({ kind, otherwise }) =>
            (kind === 'creditLimit' || kind === 'billsPaid') &&
            otherwise === 'warn',
        ) &&
        // CHANGE-ACT: a link that has to be filled in has no box over rows.
        !conditions.some(
          ({ asks: link, otherwise }) => link && otherwise === 'refuse',
        ) &&
        asks.every((fieldId) => TYPED.has(kinds.get(fieldId) ?? ''))
      )
        add(
          move.entityId,
          'move',
          move.transition.label,
          asks,
          `move ${String(move.transition.label)}`,
          posts,
          posts || conditions.some(({ otherwise }) => otherwise === 'warn'),
        );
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
  // The acts of engines: those that take a record each, as behind its own
  // button, and those that put rows together and say themselves where they are.
  const acts = [
    ...[...buttonOffers(def).values()].flat().flatMap(({ entry, offer }) =>
      entry.ticked?.by === 'row' &&
      entry.family === 'engine' &&
      // Of a source: on its rows, whatever records they stand for.
      (entry.button.on === 'record' || offer.sourceId !== undefined)
        ? [
            {
              kind: entry.kind,
              ticked: entry.ticked,
              offer,
              label: entry.button.label,
              version: entry.button.version,
              all: entry.button.asks,
            },
          ]
        : [],
    ),
    ...Object.values(STEP_CATALOG).flatMap(({ kind, ticked }) =>
      (ticked?.offered?.(def) ?? []).map((offer) => ({
        kind,
        ticked: ticked!,
        offer,
        label: ticked!.label ?? kind,
        version: 1,
        all: ticked!.asks ?? [],
      })),
    ),
  ];
  for (const { kind, ticked, offer, label, version, all } of acts) {
    const on = offer.entityId ?? offer.sourceId;
    // An act that rests on no operation is named by itself.
    const operationId =
      ticked.named ??
      offer.operationIds[0] ??
      (offer.sourceId === undefined
        ? undefined
        : `${on.split(':')[0]!}:act.${kind.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}`);
    if (operationId === undefined) continue;
    const ownAsks = all.flatMap((ask): TickOwnAsk[] =>
      ask.type === 'lines'
        ? []
        : [{ fieldId: ownAskId(ask), label: ask.label, ask }],
    );
    if (ownAsks.length < all.length) continue;
    const contractVersion = layoutDigest({
      entry: {
        kind,
        by: ticked.by,
        together: ticked.together,
        ...(ticked.opens && { opens: ticked.opens }),
      },
      version,
      entityId: on,
      operationIds: offer.operationIds,
      asks: ownAsks.map(({ ask }) => [ask.id, ask.type, ask.required]),
    });
    of(on).entries.push({
      operationId,
      kind,
      ticked,
      name: label,
      // What it cannot start with is always typed.
      mustAsk: ownAsks.flatMap(({ fieldId, ask }) =>
        ask.required && ask.starts === 'empty' ? [fieldId] : [],
      ),
      mayAsk: false,
      ownAsks,
      contractVersion,
      effects: stepEffects(STEP_CATALOG[kind]),
      same: kind,
      on: [
        {
          entityId: on,
          operationId,
          contractVersion,
          operationIds: offer.operationIds,
        },
      ],
    });
  }
  return types;
}
/** Everything a person could type for these rows, as a form offers it: the
 * fields of the record type, and what an act asks itself. */
export const tickedFields = ({
  entries,
  fields,
}: TickedType): readonly Pick<TickField, 'fieldId' | 'label'>[] => {
  const all = new Map(
    fields.map(({ fieldId, label }) => [fieldId, label] as const),
  );
  for (const { name, mustAsk, ownAsks = [] } of entries) {
    for (const { fieldId, label } of ownAsks)
      all.set(fieldId, `${name}: ${label}`);
    // What an action always asks, though no other may change it.
    for (const fieldId of mustAsk)
      if (!all.has(fieldId)) all.set(fieldId, `${name}: ${fieldId}`);
  }
  return [...all].map(([fieldId, label]) => ({ fieldId, label }));
};

/** A list whose rows can be ticked. */
export interface TickList {
  readonly label: string;
  /** The record types its rows stand for: one, or what a source declares. */
  readonly entityIds: readonly string[];
  /** The source whose rows they are, where an engine gives them. */
  readonly sourceId?: string;
  readonly slotId: string;
  readonly surface: Json;
}
/** Each list whose rows stand for records: a list of one record type, or one
 * over an engine's source that says which record a row stands for. */
export function tickLists(def: unknown): ReadonlyMap<string, TickList> {
  const queries = new Map(
    rows(def, 'queries').map((query) => [String(query.queryId), query]),
  );
  let catalogue: EngineCatalogue | undefined;
  const standsFor = (sourceId: string): readonly string[] => {
    const source = (catalogue ??= engineCatalogue(def)).sources.get(sourceId);
    const value = source?.columns.find(
      ({ columnId }) => columnId === source.standsFor?.columnId,
    )?.value;
    return value?.kind === 'record' ? value.typeIds : [];
  };
  return new Map(
    rows(def, 'surfaces').flatMap((surface) => {
      const query = queries.get(target(surface.dataSource));
      const slot = rows(surface, 'slots').find(
        (one) => one.slot === 'bulkActions',
      );
      if (
        !active(surface) ||
        surface.archetype !== 'list' ||
        !surface.list ||
        surface.report ||
        surface.openItemAccount ||
        !slot ||
        !active(query)
      )
        return [];
      const { list } = surface;
      const entityIds = hasSource(list)
        ? standsFor(list.source.sourceId)
        : [target(query.sourceEntity)].filter(Boolean);
      return entityIds.length
        ? [
            [
              String(surface.surfaceId),
              {
                label: String(surface.label),
                entityIds,
                ...(hasSource(list) && { sourceId: list.source.sourceId }),
                slotId: String(slot.slotId),
                surface,
              },
            ] as const,
          ]
        : [];
    }),
  );
}

/**
 * What can be ticked under a list. Where its rows are of several record types,
 * the same action of each is one entry, which runs each row's own operation; a
 * row of a type without it has no box. What is typed belongs to one type, so
 * there only an action that asks for nothing is offered. An act on a row of the
 * list's own source is there for every row.
 */
export function tickedTypeOf(
  types: ReadonlyMap<string, TickedType>,
  { entityIds, sourceId }: Pick<TickList, 'entityIds' | 'sourceId'>,
): TickedType | undefined {
  const ofRecords = tickedRecords(types, entityIds);
  const ofRows = (sourceId ? types.get(sourceId) : undefined)?.entries.map(
    (entry): OfferedEntry => ({
      ...entry,
      on: entityIds.map((entityId) => ({ ...entry.on[0]!, entityId })),
    }),
  );
  return ofRows?.length
    ? {
        entries: [...ofRows, ...(ofRecords?.entries ?? [])],
        fields: ofRecords?.fields ?? [],
        figures: ofRecords?.figures ?? [],
      }
    : ofRecords;
}
function tickedRecords(
  types: ReadonlyMap<string, TickedType>,
  entityIds: readonly string[],
): TickedType | undefined {
  if (entityIds.length === 1) return types.get(entityIds[0]!);
  const found = new Map<string, OfferedEntry>();
  for (const entityId of entityIds)
    for (const entry of types.get(entityId)?.entries ?? []) {
      // The questions of an engine are the same for every type.
      if (entry.mayAsk || (entry.mustAsk.length && !entry.ownAsks)) continue;
      const known = found.get(entry.same);
      // Of one type two that are the same are told apart by nobody: the first.
      if (known?.on.some((one) => one.entityId === entityId)) continue;
      found.set(
        entry.same,
        known ? { ...known, on: [...known.on, ...entry.on] } : entry,
      );
    }
  return found.size
    ? { entries: [...found.values()], fields: [], figures: [] }
    : undefined;
}

/** The entry a button names, and the version it was agreed to at. */
const entryOf = (type: TickedType | undefined, operationId: string) => {
  const entry = type?.entries.find((one) =>
    one.on.some((own) => own.operationId === operationId),
  );
  const own = entry?.on.find((one) => one.operationId === operationId);
  return entry && own ? { entry, contractVersion: own.contractVersion } : null;
};

/** Why a button does not hold together, in words, or null. */
export function tickActionProblem(
  { button, target: own }: Pick<TickAction, 'button' | 'target'>,
  type: TickedType | undefined,
): string | null {
  const found = entryOf(type, own.operationId);
  if (!type || !found)
    return `“${button}” names an action that cannot be done on ticked rows of this list.`;
  const { entry } = found;
  if (found.contractVersion !== own.contractVersion)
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
      !(entry.mayAsk && type.fields.some((field) => field.fieldId === one)) &&
      !entry.ownAsks?.some((own) => own.fieldId === one)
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
  /** An engine's own question: its answer goes to the engine as text. */
  readonly own?: StepAsk;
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
  /** What each row runs, by the record type it is of. */
  readonly on: readonly {
    readonly entityId: string;
    readonly operationId: string;
    readonly operationIds?: readonly string[];
  }[];
  /** Rows of one press. */
  readonly most: number;
  readonly kind: StepKind;
  /** It only opens this, and asks for no yes. */
  readonly opens?: TickedRows['opens'];
  /** What it really does, beside the company's own word for it. */
  readonly does: string;
  readonly says: string;
  /** That it pays, posts, sends, books or moves stock. */
  readonly effects: readonly string[];
  readonly asks: readonly CompiledTickAsk[];
  readonly figureFieldId?: string;
  readonly figureLabel?: string;
}

/** The control an engine's question is typed in; any other type is chosen from
 * what the engine offers for the row. */
const OWN_KINDS: Readonly<Partial<Record<StepAsk['type'], string>>> = {
  quantity: 'quantityFieldType',
  amount: 'moneyFieldType',
  day: 'dateFieldType',
  yesNo: 'booleanFieldType',
  text: 'textFieldType',
};

/**
 * What a page and the runner work with, worked out from the design whenever a
 * release is loaded; nothing of it stands in the release. A button whose action
 * went or changed is idle: it is left out here, and Customize says so. It never
 * stops another change of the company, nor an upgrade.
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
    const type = list && tickedTypeOf(types, list);
    if (!list || tickActionProblem(action, type)) return [];
    const { target: own } = action;
    const { entry } = entryOf(type, own.operationId)!;
    return [
      {
        surfaceId: action.surfaceId,
        actionId: action.actionId,
        revisionId: action.revisionId,
        button: action.button,
        operationId: own.operationId,
        contractVersion: own.contractVersion,
        together: own.together,
        on: entry.on.map(({ entityId, operationId, operationIds }) => ({
          entityId,
          operationId,
          ...(operationIds && { operationIds }),
        })),
        most: Math.min(entry.ticked.most ?? MOST_TICKED, MOST_TICKED),
        kind: entry.kind,
        ...(entry.ticked.opens && { opens: entry.ticked.opens }),
        does: entry.name,
        says: entry.ticked.says,
        effects: entry.effects,
        asks: own.asks.map((ask) => {
          const question = entry.ownAsks?.find(
            ({ fieldId }) => fieldId === ask.fieldId,
          );
          if (question)
            return {
              ...ask,
              label: question.label,
              fieldKind: OWN_KINDS[question.ask.type] ?? 'enumFieldType',
              options: [],
              own: question.ask,
            };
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
/** The buttons of a release (`engines-in-use.ts`), or those under one list. */
export const compiledTickActions = (
  engines: { readonly tickActions: readonly CompiledTickAction[] } | undefined,
  surfaceId?: string,
): readonly CompiledTickAction[] =>
  (engines?.tickActions ?? []).filter(
    (one) => surfaceId === undefined || one.surfaceId === surfaceId,
  );
