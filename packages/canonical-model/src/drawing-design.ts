import {
  type LogicBlockDefinition,
  type LogicBlockPort,
} from './logic-block.js';

/**
 * CODE-SCREEN-1: whether a drawing goes with the design it stands in. Asked
 * when a drawing is saved, of the design as it is then; when a list later loses
 * a column or a view, the drawing goes idle and the table stands there
 * (`drawings.ts`), so no other change is ever refused because of a drawing.
 * Nothing here knows a record type: the list and its columns say it all.
 */
type Row = Readonly<Record<string, unknown>>;
const rows = (value: unknown): readonly Row[] =>
  Array.isArray(value) ? (value as Row[]) : [];
const target = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');

const NUMBERS = new Set([
  'integerFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
]);
const WANTS: Readonly<Record<LogicBlockPort['type'], string>> = {
  text: 'text',
  integer: 'a number',
  date: 'a day',
  boolean: 'yes or no',
  rows: 'a list',
};
const kindOf = (type: string): LogicBlockPort['type'] | null =>
  NUMBERS.has(type)
    ? 'integer'
    : type === 'dateFieldType'
      ? 'date'
      : type === 'booleanFieldType'
        ? 'boolean'
        : null;

export interface DrawnList {
  readonly label: string;
  readonly view: string | null;
  readonly columns: ReadonlyMap<string, string>;
}

/** The list a drawing draws, by its names, or why it cannot, in words. */
export function drawnListOf(
  design: unknown,
  block: Pick<LogicBlockDefinition, 'inputs' | 'draws'>,
): DrawnList | string {
  const { surfaces, queries, fields } = design as Row;
  const draws = block.draws!;
  const surface = rows(surfaces).find(
    (one) => one.surfaceId === draws.surfaceId && one.lifecycle !== 'retired',
  );
  const list = surface?.list as
    | { readonly columns: unknown; readonly views: unknown; export?: unknown }
    | undefined;
  if (!surface || !list) return 'Choose a list to draw.';
  const label = String(surface.label);
  const query = rows(queries).find(
    (one) => one.queryId === target(surface.dataSource),
  );
  if (!list.export || query?.exportMaximumResultCount === undefined)
    return `“${label}” cannot be read as a whole, so it cannot be drawn: it is a list without a CSV.`;
  const views = rows(list.views);
  const view = views.find((one) => one.viewId === draws.viewId);
  if (draws.viewId === undefined ? views.length > 0 : !view)
    return `Choose one of the views of “${label}”: ${views.map((one) => `“${String(one.label)}”`).join(', ') || 'it has none'}.`;
  const names = new Map<string, string>();
  const input = block.inputs.find(({ key }) => key === draws.rows);
  const ports = input?.type === 'rows' ? input.columns : [];
  for (const { port, columnId, decimals = 0 } of draws.columns) {
    const column = rows(list.columns).find((one) => one.columnId === columnId);
    if (!column) return `“${label}” has no column ${columnId}.`;
    const name = String(column.label);
    names.set(columnId, name);
    if (column.charge || column.total)
      return `“${name}” is worked out for one page of “${label}” at a time, so a drawing cannot have it.`;
    const wants = ports.find(({ key }) => key === port)!.type;
    // Any column reads as the text the list shows.
    if (wants === 'text') continue;
    const type = rows(fields).find((one) => one.fieldId === column.field)
      ?.fieldType as { kind: string; scale?: number } | undefined;
    if (
      column.relation ||
      column.reference ||
      kindOf(type?.kind ?? '') !== wants
    )
      return `“${name}” is not ${WANTS[wants]}; take it as text.`;
    if (wants === 'integer' && decimals < (type?.scale ?? 0))
      return `“${name}” has ${String(type?.scale)} decimal places; the drawing asks for ${String(decimals)}.`;
  }
  return {
    label,
    view: view ? String(view.label) : null,
    columns: names,
  };
}
