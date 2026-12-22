import {
  chosenSlipQuantity,
  decimalUnits,
  unitsDecimal,
  type LineStockFigures,
} from '../../../packages/canonical-model/src/line-stock.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { LineStockPositionGateway } from './line-position.js';
import { NUMBERS_WITHHELD, type StockNumbersGateway } from './stock-numbers.js';

/**
 * TAKE-QUANTITY-1: the Take step of any record whose lines take stock asks
 * how much to take, one box per line that is still owed, filled with what
 * Take would prepare by itself. An emptied box leaves its line out. The boxes
 * are the page's own: no published design declares them, so every existing
 * design has them. The provider checks each quantity again under its lock and
 * never shortens one.
 */
type Action = SurfaceComposition['actions'][number];

/** Not a canonical ID, so no declared input can carry it. */
const BOX = 'take-quantity.';
/** LOT-SERIAL-2: a followed item has a box per number: `<line>~<number>`. */
const NUMBER = '~';
/** Most numbers one line offers; the page says when there are more. */
const MAXIMUM_BOXES = 100;
const boxNumber = (inputId: string) => {
  const at = inputId.indexOf(NUMBER);
  return inputId.startsWith(BOX) && at >= 0 ? inputId.slice(at + 1) : null;
};
const boxLine = (inputId: string) =>
  inputId.startsWith(BOX)
    ? inputId.slice(BOX.length).split(NUMBER, 1)[0]!
    : null;

export const asksTakeQuantities = (action: Action) =>
  action.inputs.some((input) => boxLine(input.inputId) !== null);

function takeOperationOf(view: RequestRuntimeView, action: Action) {
  const step = action.steps[0];
  if (
    !step ||
    action.steps.length !== 1 ||
    action.rows ||
    action.inputs.some((input) => boxLine(input.inputId) === null)
  )
    return null;
  const operation = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === step.operation.targetId);
  return operation?.lifecycle === 'active' &&
    'lineStock' in operation &&
    operation.lineStock
    ? operation.operationId
    : null;
}

async function figuresOf(
  view: RequestRuntimeView,
  read: LineStockPositionGateway | undefined,
  action: Action,
  company: string | null,
  record: { readonly entityId: string; readonly recordId: string },
): Promise<LineStockFigures | null> {
  const take = takeOperationOf(view, action);
  if (!take || !read || !company) return null;
  const positions = await read(view, company, record).catch(() => []);
  return positions.find((p) => p.takeOperationId === take) ?? null;
}

/** The Take action with its boxes, and what each is filled with. */
export async function offerTakeQuantities(
  view: RequestRuntimeView,
  read: LineStockPositionGateway | undefined,
  action: Action,
  company: string | null,
  record: { readonly entityId: string; readonly recordId: string },
  stockNumbers?: StockNumbersGateway,
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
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
  const followed =
    (company &&
      (await stockNumbers?.onLines?.(view as never, {
        company,
        takeOperationId: figures.takeOperationId,
        lineIds: owed.map((line) => line.lineId),
      }))) ||
    undefined;
  const notes: string[] = [];
  const boxes = owed.flatMap((line) => {
    const name = `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`;
    const unit = line.unit === null ? '' : ` ${line.unit}`;
    const left = `${line.owed}${unit} left to take${line.limit === null ? '' : `, at most ${line.limit} per slip`}`;
    const stock = followed?.get(line.lineId);
    if (!stock || stock.mode === 'none')
      return [
        {
          inputId: `${BOX}${line.lineId}`,
          label: `${name} · ${left}`,
          value: line.next === '0' ? '' : line.next,
        },
      ];
    // LOT-SERIAL-2: chosen from what is free where the line takes from.
    if (stock.onHand === 'withheld') {
      notes.push(`${name}: ${NUMBERS_WITHHELD}`);
      return [];
    }
    if (!stock.onHand.length) {
      notes.push(
        `${name}: no lot or serial number is free where this line takes from.`,
      );
      return [];
    }
    if (stock.onHand.length > MAXIMUM_BOXES)
      notes.push(
        `${name}: the first ${String(MAXIMUM_BOXES)} of ${String(stock.onHand.length)} numbers are listed.`,
      );
    return stock.onHand.slice(0, MAXIMUM_BOXES).map(({ number, free }) => ({
      inputId: `${BOX}${line.lineId}${NUMBER}${number}`,
      label:
        stock.mode === 'unit'
          ? `${name} · serial ${number} · enter 1 to take it · ${left}`
          : `${name} · lot ${number} · ${free}${unit} free · ${left}`,
      value: '',
    }));
  });
  return {
    action: {
      ...action,
      ...(notes.length && {
        description: [action.description, ...notes].join(' '),
      }),
      inputs: boxes.map((box, index) => ({
        inputId: box.inputId as Action['inputs'][number]['inputId'],
        label: box.label,
        type: 'quantity' as const,
        required: false,
        orderKey: (index + 1) * 10,
      })),
    },
    inputs: Object.fromEntries(
      boxes.filter((box) => box.value).map((box) => [box.inputId, box.value]),
    ),
  };
}

/** What is wrong with the typed quantities, by box, on figures read now. */
export async function takeQuantityProblems(
  view: RequestRuntimeView,
  read: LineStockPositionGateway | undefined,
  action: Action,
  company: string | null,
  record: { readonly entityId: string; readonly recordId: string },
  typed: Readonly<Record<string, string>>,
): Promise<ReadonlyMap<string, string>> {
  const problems = new Map<string, string>();
  const perLine = new Map<string, bigint>();
  if (!asksTakeQuantities(action)) return problems;
  const boxes = action.inputs.map((input) => input.inputId);
  if (boxes.every((box) => !typed[box])) {
    problems.set(boxes[0]!, 'Enter a quantity for at least one line.');
    return problems;
  }
  const figures = await figuresOf(view, read, action, company, record);
  // Unreadable now: the provider still checks every quantity.
  if (figures?.status !== 'ready') return problems;
  for (const box of boxes) {
    if (!typed[box]) continue;
    const line = figures.lines.find((l) => l.lineId === boxLine(box));
    const checked = chosenSlipQuantity(typed[box], {
      owed: line?.owed ?? '0',
      limit: line?.limit ?? null,
      scale: 9,
    });
    if ('problem' in checked)
      problems.set(
        box,
        checked.problem.charAt(0).toUpperCase() + checked.problem.slice(1),
      );
    else if (line && boxNumber(box) !== null) {
      const total =
        (perLine.get(line.lineId) ?? 0n) + decimalUnits(checked.quantity);
      perLine.set(line.lineId, total);
      if (total > decimalUnits(line.owed))
        problems.set(
          box,
          `These numbers add up to ${unitsDecimal(total)}, and only ${line.owed} is left to take on this line.`,
        );
    }
  }
  return problems;
}

/** The step's `quantities` input: every filled box, exactly as reviewed. */
export function takeQuantities(
  action: Action,
  typed: Readonly<Record<string, string>>,
): { lineId: string; quantity: string; trackingNumber?: string }[] | null {
  if (!asksTakeQuantities(action)) return null;
  return action.inputs.flatMap(({ inputId }) => {
    const lineId = boxLine(inputId);
    const quantity = typed[inputId];
    const trackingNumber = boxNumber(inputId);
    return lineId !== null && quantity
      ? [
          {
            lineId,
            quantity,
            ...(trackingNumber !== null && { trackingNumber }),
          },
        ]
      : [];
  });
}
