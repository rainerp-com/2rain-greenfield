import { selectedFieldIds } from './board.js';
import { madeTypeOf } from './made-type.js';
import { PAGE_BUTTONS } from './surface-presentation-schema.js';

/**
 * SCREENS-UPGRADE-1: what a record page is made of, as its own look may name
 * it. It is read from the page's definition, for the form, the assistant, the
 * compiler and an upgrade alike, and never listed by hand for one page.
 */
type Row = Record<string, unknown>;
export interface PagePart {
  readonly id: string;
  readonly label: string;
}
export interface PageTable extends PagePart {
  readonly columns: readonly (PagePart & {
    /** It names the line, so it is never hidden. */
    readonly names: boolean;
  })[];
}
export interface PageButton extends PagePart {
  /** It opens a task of the record, so it can stand on a row or a form. */
  readonly opens: boolean;
  /** It can make a record, so a person may stand on that one afterwards. */
  readonly makes?: true;
}
/** A button over the ticked rows of a list of these records: pressed from the
 * record, its form opens with this one record ticked. */
export interface ListButton extends PagePart {
  readonly listId: string;
}
export interface PageParts {
  readonly fields: readonly PagePart[];
  readonly sections: readonly PagePart[];
  readonly tables: readonly PageTable[];
  readonly buttons: readonly PageButton[];
  /** NEXT-STEP-1: the stages its stepper shows, each by the ID of its state. */
  readonly stages: readonly PagePart[];
  readonly listButtons: readonly ListButton[];
}
interface PageSource {
  readonly fields?: readonly Row[];
  readonly surfaces: readonly Row[];
  readonly queries: readonly Row[];
  readonly operations?: readonly Row[];
  readonly documentGenerations?: readonly Row[];
}
interface StepLike {
  readonly label: string;
  readonly current: readonly {
    readonly value: { readonly source: string; readonly field?: string };
    readonly operator: string;
    readonly compare?: unknown;
  }[];
}
interface CompositionLike {
  readonly presentation?: {
    readonly progression?: { readonly steps: readonly StepLike[] };
  };
  readonly fields?: readonly { field: string; label: string }[];
  readonly children?: readonly {
    datasetId: string;
    label: string;
    query: unknown;
    columns: readonly {
      field: string;
      label: string;
      orderKey: number;
      presentation?: { role?: string };
    }[];
  }[];
  readonly actions?: readonly {
    actionId: string;
    label: string;
    datasetId?: string;
    navigate?: unknown;
    steps?: readonly { operation: unknown }[];
  }[];
}

const target = (ref: unknown) =>
  (ref as { targetId?: string } | undefined)?.targetId;
const live = (row: Row) => row.lifecycle !== 'retired';
const PAGE_BUTTON_LABELS: Readonly<
  Record<(typeof PAGE_BUTTONS)[number], string>
> = { edit: 'Edit', create: 'New', archive: 'Archive' };

const NONE: PageParts = {
  fields: [],
  sections: [],
  tables: [],
  buttons: [],
  stages: [],
  listButtons: [],
};

/**
 * NEXT-STEP-1: the stage a step of a stepper stands for, and the field that
 * says it: a step that is current while one field of the record has one value.
 */
export function stageOfStep(
  step: StepLike,
): { readonly fieldId: string; readonly stateId: string } | null {
  const [one, more] = step.current;
  return one &&
    !more &&
    one.operator === 'equals' &&
    one.value.source === 'record' &&
    one.value.field !== undefined &&
    typeof one.compare === 'string'
    ? { fieldId: one.value.field, stateId: one.compare }
    : null;
}

export function pageParts(def: PageSource, surface: Row): PageParts {
  if (surface.surfaceRole !== 'record' || !live(surface)) return NONE;
  const query = def.queries.find(
    (q) => q.queryId === target(surface.dataSource),
  );
  const entity = target(query?.sourceEntity);
  if (!query || !entity) return NONE;
  const composition = surface.composition as CompositionLike | undefined;
  const detail = (
    surface.layouts as
      | {
          body: {
            mode: string;
            sections: {
              id: string;
              label: { text: string };
              fields: { id: string; label: { text: string } }[];
            }[];
          };
        }[]
      | undefined
  )?.find((layout) => layout.body.mode === 'detail')?.body;
  const labels = new Map<string, string>();
  const name = (id: string, label: string | undefined) => {
    if (label && !labels.has(id)) labels.set(id, label);
  };
  for (const section of detail?.sections ?? [])
    for (const field of section.fields) name(field.id, field.label.text);
  for (const column of composition?.fields ?? [])
    name(column.field, column.label);
  for (const id of selectedFieldIds(query)) {
    const field = def.fields?.find((one) => one.fieldId === id);
    if (field && live(field)) name(id, String(field.label ?? id));
  }
  const actions = (composition?.actions ?? []).filter(
    (action) => !action.datasetId,
  );
  // A move a task of this page makes is offered as that task.
  const owned = new Set(
    actions.flatMap((action) =>
      (action.steps ?? []).map((step) => target(step.operation)),
    ),
  );
  const moves = (def.operations ?? []).filter(
    (operation) =>
      live(operation) &&
      ['transitionStateEffect', 'registeredCapabilityEffect'].includes(
        String((operation.effect as Row | undefined)?.kind),
      ) &&
      !owned.has(String(operation.operationId)) &&
      target(
        def.queries.find((q) => q.queryId === target(operation.readBack))
          ?.sourceEntity,
      ) === entity,
  );
  const popups = (
    (surface.popupActions as
      | {
          actionId: string;
          status: string;
          label: { text: string };
          target?: { kind: string; operationId?: string };
        }[]
      | undefined) ?? []
  ).filter((popup) => popup.status === 'active');
  const operationOf = new Map(
    (def.operations ?? []).map((one) => [String(one.operationId), one]),
  );
  const generations = new Map(
    (def.documentGenerations ?? []).map((one) => [
      String(one.operationId),
      madeTypeOf(one.target as Parameters<typeof madeTypeOf>[0]) !== null,
    ]),
  );
  /** By what it runs: a document it drafts, a record it reads back that is of
   * another type, or one that it opens beside the move. */
  const makes = (ids: readonly (string | undefined)[]) =>
    ids.some((id) => {
      const generation = generations.get(String(id));
      if (generation !== undefined) return generation;
      const operation = operationOf.get(String(id));
      if (!operation) return false;
      const read = target(
        def.queries.find((q) => q.queryId === target(operation.readBack))
          ?.sourceEntity,
      );
      return (
        operation.opens !== undefined || (read !== undefined && read !== entity)
      );
    })
      ? { makes: true as const }
      : {};
  const own = new Set(
    def.queries.flatMap((q) =>
      target(q.sourceEntity) === entity ? [String(q.queryId)] : [],
    ),
  );
  return {
    stages: (composition?.presentation?.progression?.steps ?? []).flatMap(
      (step) => {
        const stage = stageOfStep(step);
        return stage ? [{ id: stage.stateId, label: step.label }] : [];
      },
    ),
    listButtons: def.surfaces.flatMap((list) => {
      const shown = list.list as { source?: unknown } | undefined;
      if (
        !live(list) ||
        !shown ||
        shown.source !== undefined ||
        !own.has(String(target(list.dataSource)))
      )
        return [];
      return ((list.popupActions as typeof popups | undefined) ?? []).flatMap(
        (button) =>
          button.status === 'active' && button.target?.kind === 'tickedRows'
            ? [
                {
                  id: button.actionId,
                  label: button.label.text,
                  listId: String(list.surfaceId),
                },
              ]
            : [],
      );
    }),
    fields: [...labels].map(([id, label]) => ({ id, label })),
    sections: (detail?.sections ?? []).map((section) => ({
      id: section.id,
      label: section.label.text,
    })),
    tables: (composition?.children ?? []).map((child) => {
      const columns = [...child.columns].sort(
        (a, b) => a.orderKey - b.orderKey,
      );
      const naming = columns.find(
        (column) => column.presentation?.role === 'primary',
      );
      return {
        id: child.datasetId,
        label: child.label,
        columns: columns.map((column) => ({
          id: column.field,
          label: column.label,
          names: column === naming,
        })),
      };
    }),
    buttons: [
      ...popups.map((popup) => ({
        id: popup.actionId,
        label: popup.label.text,
        // An engine's act has its own place beside lines, rows and lists.
        opens: popup.target?.kind !== 'engineAction',
        // What an engine's act makes is known once it was pressed.
        ...(popup.target?.kind === 'engineAction'
          ? { makes: true as const }
          : makes([popup.target?.operationId])),
      })),
      ...actions.map((action) => ({
        id: action.actionId,
        label: action.label,
        // A link to another record is followed on the page that names it.
        opens: !action.navigate,
        ...makes((action.steps ?? []).map((step) => target(step.operation))),
      })),
      ...moves.map((operation) => ({
        id: String(operation.operationId),
        label: String(operation.label ?? moveName(operation.operationId)),
        opens: false,
        ...(operation.opens !== undefined && { makes: true as const }),
      })),
      ...PAGE_BUTTONS.map((id) => ({
        id,
        label: PAGE_BUTTON_LABELS[id],
        opens: false,
      })),
    ],
  };
}

const moveName = (operationId: unknown) => {
  const word = String(operationId).split(/[._]/u).at(-1) ?? '';
  return word.slice(0, 1).toUpperCase() + word.slice(1);
};

/** The query whose rows fill a line table, as the source of its values. */
export function lineSource(surface: Row, tableId: string): Row | null {
  const child = (
    surface.composition as CompositionLike | undefined
  )?.children?.find((one) => one.datasetId === tableId);
  return child ? { dataSource: child.query } : null;
}

/** A line table's columns as its look orders and hides them. */
export function arrangedColumns<T>(
  columns: readonly T[],
  fieldOf: (column: T) => string,
  look: {
    readonly order: readonly string[];
    readonly hidden: readonly string[];
  },
): T[] {
  const place = (column: T) => {
    const at = look.order.indexOf(fieldOf(column));
    return at < 0 ? look.order.length : at;
  };
  const shown = columns
    .map((column, at) => ({ column, at }))
    .filter(({ column }) => !look.hidden.includes(fieldOf(column)))
    .sort((a, b) => place(a.column) - place(b.column) || a.at - b.at)
    .map(({ column }) => column);
  // Everything a look named may be gone on another base: never no table.
  return shown.length ? shown : [...columns];
}
