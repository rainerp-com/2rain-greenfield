import {
  chosenSlipQuantity,
  decimalUnits,
  LINE_STOCK_RETURN_PLACE,
  LINE_STOCK_SEND_AGAIN,
  type LineStockFigures,
  type SlipStockFigures,
} from '../../../packages/canonical-model/src/line-stock.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type {
  LineStockPositionGateway,
  SlipStockPositionGateway,
} from './line-position.js';

/**
 * TAKE-QUANTITY-1: the Take step of any record whose lines take stock asks
 * how much to take, one box per line that is still owed, filled with what
 * Take would prepare by itself. An emptied box leaves its line out. The boxes
 * are the page's own: no published design declares them, so every existing
 * design has them. The provider checks each quantity again under its lock and
 * never shortens one.
 *
 * RETURN-PART-2: the Put back step of a slip asks the same, one box per line
 * that is still out, where the design's return has lines of its own; zero or
 * an emptied box leaves a line out. It also asks whether the goods are sent
 * again, and where goods go that are not to be offered.
 */
type Action = SurfaceComposition['actions'][number];
type Input = Action['inputs'][number];
type Page = { readonly entityId: string; readonly recordId: string };
interface Positions {
  readonly lineStockPosition?: LineStockPositionGateway;
  readonly slipStockPosition?: SlipStockPositionGateway;
}
type ReadPlaces = (
  queryId: string,
  labelFieldId: string,
) => Promise<
  readonly {
    readonly recordId: string;
    readonly values: Readonly<Record<string, unknown>>;
  }[]
>;

/** Not a canonical ID, so no declared input can carry it. */
const BOX = 'take-quantity.';
const AGAIN = 'put-back.send-again';
const PLACE = 'put-back.place';
const boxLine = (inputId: string) =>
  inputId.startsWith(BOX) ? inputId.slice(BOX.length) : null;
const boxId = (lineId: string) => `${BOX}${lineId}` as Input['inputId'];
const boxesOf = (action: Action) =>
  action.inputs.flatMap(({ inputId }) =>
    boxLine(inputId) === null ? [] : [inputId as string],
  );
const putsBack = (action: Action) =>
  action.inputs.some((input) => (input.inputId as string) === AGAIN);

export const asksTakeQuantities = (action: Action) =>
  boxesOf(action).length > 0 || putsBack(action);

const ZERO = /^0+(?:\.0+)?$/u;
/** A line of which nothing comes back: only Put back reads zero as that. */
export const admitsZero = (action: Action, inputId: string, value: string) =>
  putsBack(action) && boxLine(inputId) !== null && ZERO.test(value);

/** The one operation this action runs, when nothing else is asked yet. */
function stepOperation(view: RequestRuntimeView, action: Action) {
  const step = action.steps[0];
  if (
    !step ||
    action.steps.length !== 1 ||
    action.rows ||
    (action.inputs.length > 0 && !asksTakeQuantities(action))
  )
    return null;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === step.operation.targetId);
  return operation?.lifecycle === 'active' ? operation : null;
}

async function figuresOf(
  view: RequestRuntimeView,
  read: Positions,
  action: Action,
  company: string | null,
  record: Page,
): Promise<LineStockFigures | null> {
  const operation = stepOperation(view, action);
  if (
    !operation ||
    !('lineStock' in operation && operation.lineStock) ||
    !read.lineStockPosition ||
    !company
  )
    return null;
  const positions = await read
    .lineStockPosition(view, company, record)
    .catch(() => []);
  return (
    positions.find((p) => p.takeOperationId === operation.operationId) ?? null
  );
}

/** The slip's figures, only where its Put back can bring back a part. */
async function slipOf(
  view: RequestRuntimeView,
  read: Positions,
  action: Action,
  company: string | null,
  record: Page,
): Promise<SlipStockFigures | null> {
  const operation = stepOperation(view, action);
  if (
    operation?.effect.kind !== 'registeredCapabilityEffect' ||
    ('lineStock' in operation && operation.lineStock) ||
    !read.slipStockPosition ||
    !company
  )
    return null;
  const slip = await read
    .slipStockPosition(view, company, record)
    .catch(() => null);
  return slip?.parts && slip.putBackOperationId === operation.operationId
    ? slip
    : null;
}

const itemOf = (line: {
  readonly lineNumber: number;
  readonly item: string | null;
}) => `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`;

/** The step's action with its boxes, and what each is filled with. */
export async function offerTakeQuantities(
  view: RequestRuntimeView,
  read: Positions,
  action: Action,
  company: string | null,
  record: Page,
  places: ReadPlaces,
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
  const slip = await slipOf(view, read, action, company, record);
  if (slip) return offerPutBack(action, slip, places);
  const figures = await figuresOf(view, read, action, company, record);
  if (!figures) return null;
  if (figures.status === 'withheld')
    return {
      action: {
        ...action,
        description: `${action.description} The quantities are not shown to you, so this prepares everything still to take, up to any limit per slip on a line.`,
      },
      inputs: {},
    };
  const owed = figures.lines.filter((line) => decimalUnits(line.owed) > 0n);
  if (!owed.length) return null;
  return {
    action: {
      ...action,
      inputs: owed.map((line, index) => ({
        inputId: boxId(line.lineId),
        label: `${itemOf(line)} · ${line.owed}${line.unit === null ? '' : ` ${line.unit}`} left to take${line.limit === null ? '' : `, at most ${line.limit} per slip`}`,
        type: 'quantity' as const,
        required: false,
        orderKey: (index + 1) * 10,
      })),
    },
    inputs: Object.fromEntries(
      owed
        .filter((line) => line.next !== '0')
        .map((line) => [`${BOX}${line.lineId}`, line.next]),
    ),
  };
}

async function offerPutBack(
  action: Action,
  slip: SlipStockFigures,
  places: ReadPlaces,
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
  const out =
    slip.status === 'ready'
      ? slip.lines.filter((line) => decimalUnits(line.stillOut) > 0n)
      : [];
  // Everything is back: the step itself says so.
  if (slip.status === 'ready' && !out.length) return null;
  const setAside = await placesOf(slip.places, places);
  return {
    action: {
      ...action,
      description:
        (slip.status === 'ready'
          ? action.description
          : `${action.description} The quantities are not shown to you, so this prepares everything still out.`) +
        (setAside === null
          ? ' The places for goods that are not to be offered again could not be read, so these goods can only go back where they were taken from. Open this again to choose a place.'
          : ''),
      inputs: [
        ...out.map((line, index) => ({
          inputId: boxId(line.lineId),
          label: `${itemOf(line)} · ${line.stillOut}${line.unit === null ? '' : ` ${line.unit}`} still out`,
          type: 'quantity' as const,
          required: false,
          orderKey: (index + 1) * 10,
        })),
        {
          inputId: AGAIN as Input['inputId'],
          label: 'Send them again?',
          type: 'text' as const,
          required: true,
          orderKey: (out.length + 1) * 10,
          presentation: {
            kind: 'choice' as const,
            options: [
              { value: 'yes', label: 'Yes, they are still owed' },
              { value: 'no', label: 'No, they are no longer owed' },
            ],
          },
        },
        ...(setAside?.length
          ? [
              {
                inputId: PLACE as Input['inputId'],
                label:
                  'Not to be offered again? Put them in (empty: back where they were taken from)',
                type: 'text' as const,
                required: false,
                orderKey: (out.length + 2) * 10,
                presentation: { kind: 'choice' as const, options: setAside },
              },
            ]
          : []),
      ],
    },
    inputs: Object.fromEntries(
      out.map((line) => [`${BOX}${line.lineId}`, line.stillOut]),
    ),
  };
}

/** The places whose stock is not offered, by name; null when they could not be
 * read, which the form says. */
async function placesOf(queryId: string | null, read: ReadPlaces) {
  if (!queryId) return [];
  const field = (local: string) =>
    `${queryId.split(':')[0]!}:field.location_${local}`;
  const usable = `${queryId.split(':')[0]!}:option.location_status_usable`;
  const rows = await read(queryId, field('name')).catch(() => null);
  if (rows === null) return null;
  return rows
    .flatMap(({ recordId, values }) => {
      const status = values[field('status')];
      const name = values[field('name')];
      return typeof status === 'string' &&
        status !== usable &&
        typeof name === 'string'
        ? [{ value: recordId, label: name }]
        : [];
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}

/** What is wrong with the typed quantities, by box, on figures read now. */
export async function takeQuantityProblems(
  view: RequestRuntimeView,
  read: Positions,
  action: Action,
  company: string | null,
  record: Page,
  typed: Readonly<Record<string, string>>,
): Promise<ReadonlyMap<string, string>> {
  const problems = new Map<string, string>();
  const boxes = boxesOf(action);
  if (!boxes.length) return problems;
  const back = putsBack(action);
  const empty = (box: string) => !typed[box] || (back && ZERO.test(typed[box]));
  if (boxes.every(empty)) {
    problems.set(boxes[0]!, 'Enter a quantity for at least one line.');
    return problems;
  }
  const bounds = new Map<string, { owed: string; limit: string | null }>();
  if (back) {
    const slip = await slipOf(view, read, action, company, record);
    // Unreadable now: the provider still checks every quantity.
    if (slip?.status !== 'ready') return problems;
    for (const line of slip.lines)
      bounds.set(line.lineId, { owed: line.stillOut, limit: null });
  } else {
    const figures = await figuresOf(view, read, action, company, record);
    if (figures?.status !== 'ready') return problems;
    for (const line of figures.lines)
      bounds.set(line.lineId, { owed: line.owed, limit: line.limit });
  }
  for (const box of boxes) {
    if (empty(box)) continue;
    const line = bounds.get(boxLine(box)!);
    const checked = chosenSlipQuantity(typed[box]!, {
      owed: line?.owed ?? '0',
      limit: line?.limit ?? null,
      scale: 9,
      ...(back && { back: true as const }),
    });
    if ('problem' in checked)
      problems.set(
        box,
        checked.problem.charAt(0).toUpperCase() + checked.problem.slice(1),
      );
  }
  return problems;
}

/** The step's `quantities` input: every filled box, exactly as reviewed. */
export function takeQuantities(
  action: Action,
  typed: Readonly<Record<string, string>>,
): { lineId: string; quantity: string }[] | null {
  const boxes = boxesOf(action);
  const back = putsBack(action);
  if (!boxes.length) return null;
  return boxes.flatMap((box) => {
    const quantity = typed[box];
    return quantity && !(back && ZERO.test(quantity))
      ? [{ lineId: boxLine(box)!, quantity }]
      : [];
  });
}

/** RETURN-PART-2: the answers of a Put back; nothing for any other step. */
export function putBackAnswers(
  action: Action,
  typed: Readonly<Record<string, string>>,
): Record<string, ImmutableJsonValue> {
  if (!putsBack(action)) return {};
  return {
    // No answer is sent as none; the step then asks for it.
    ...((typed[AGAIN] === 'yes' || typed[AGAIN] === 'no') && {
      [LINE_STOCK_SEND_AGAIN]: typed[AGAIN] === 'yes',
    }),
    ...(typed[PLACE] && { [LINE_STOCK_RETURN_PLACE]: typed[PLACE] }),
  };
}
