import {
  chosenSlipQuantity,
  decimalUnits,
  unitsDecimal,
  LINE_STOCK_RETURN_PLACE,
  LINE_STOCK_SEND_AGAIN,
  type LineStockFigures,
  type SlipStockFigures,
} from '../../../packages/canonical-model/src/line-stock.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import { BATCH_NOT_KNOWN } from '../../../packages/canonical-model/src/stock-numbers.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { ImmutableJsonValue } from '../../../packages/runtime/src/request-runtime-view.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  bookingsNote,
  expiryWords,
  moreNumbers,
  notFree,
  NUMBERS_WITHHELD,
  SharedLots,
  type StockNumbersGateway,
} from './stock-numbers.js';
import {
  slipLineName,
  type LineStockPositionGateway,
  type SlipStockPositionGateway,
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
/** LOT-SERIAL-2: a followed item has a box per number: `<line>~<number>`. */
const NUMBER = '~';
/** A line with more numbers than are listed has a box to type the others. */
const OTHERS = 'take-number.';
const othersLine = (inputId: string) =>
  inputId.startsWith(OTHERS) ? inputId.slice(OTHERS.length) : null;
const boxNumber = (inputId: string) => {
  const at = inputId.indexOf(NUMBER);
  return inputId.startsWith(BOX) && at >= 0 ? inputId.slice(at + 1) : null;
};
const boxLine = (inputId: string) =>
  inputId.startsWith(BOX)
    ? inputId.slice(BOX.length).split(NUMBER, 1)[0]!
    : othersLine(inputId);

/** What the box of other numbers says: "S-550", or "L-9 = 4" for a lot. */
const others = (text: string) =>
  text
    .split(/[\r\n]+/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const match = /^(.*\S)\s+=\s+(\S+)$/u.exec(line);
      return {
        number: match?.[1] ?? line,
        quantity: match?.[2] ?? null,
      };
    });
const AGAIN = 'put-back.send-again';
const PLACE = 'put-back.place';
/** The number goods come back under that left without one: `<this><line>`. */
const COMES_AS = 'put-back.number.';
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

/** The step's action with its boxes, and what each is filled with. */
export async function offerTakeQuantities(
  view: RequestRuntimeView,
  read: Positions,
  action: Action,
  company: string | null,
  record: Page,
  places: ReadPlaces,
  stockNumbers?: StockNumbersGateway,
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
  const slip = await slipOf(view, read, action, company, record);
  if (slip)
    return offerPutBack(
      action,
      slip,
      places,
      (company &&
        slip.status === 'ready' &&
        (await stockNumbers?.backAs?.(view as never, {
          company,
          slip: record,
          lineIds: slip.lines
            .filter((line) => decimalUnits(line.stillOut) > 0n)
            .map((line) => line.lineId),
        }))) ||
        new Map(),
    );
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
  // CANCELLED-ASKS-1: no box asks for goods; the press says the same.
  if (figures.cancelled)
    return {
      action: {
        ...action,
        description: `${action.description} This record is cancelled: nothing more is to be taken for it.`,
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
  const shared = new SharedLots();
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
    const unchecked = bookingsNote(stock.onHand);
    if (unchecked) notes.push(`${name}: ${unchecked}`);
    const listed = stock.onHand.rows.filter(({ free }) => free !== '0');
    if (!listed.length) {
      notes.push(
        `${name}: no lot or serial number is free where this line takes from.`,
      );
      return [];
    }
    const more = moreNumbers(stock.onHand);
    const first = new Map(
      (stock.mode === 'batch' ? shared.first(stock.onHand, line.next) : []).map(
        ({ number, quantity }) => [number, quantity],
      ),
    );
    return [
      ...listed.map(({ number, free, ...lot }) => ({
        inputId: `${BOX}${line.lineId}${NUMBER}${number}`,
        label:
          stock.mode === 'unit'
            ? `${name} · serial ${number} · enter 1 to take it · ${left}`
            : `${name} · lot ${number}${expiryWords({ number, free, ...lot })} · ${free}${unit} free · ${left}`,
        value: first.get(number) ?? '',
      })),
      ...(more
        ? [
            {
              inputId: `${OTHERS}${line.lineId}`,
              label: `${name} · other numbers · ${more} One to a line${stock.mode === 'unit' ? '' : ', with how many, such as “L-9 = 4”'}.`,
              value: '',
            },
          ]
        : []),
    ];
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
        ...(othersLine(box.inputId) === null
          ? { type: 'quantity' as const }
          : {
              type: 'text' as const,
              presentation: { kind: 'multiline' as const },
            }),
        required: false,
        orderKey: (index + 1) * 10,
      })),
    },
    inputs: Object.fromEntries(
      boxes.filter((box) => box.value).map((box) => [box.inputId, box.value]),
    ),
  };
}

async function offerPutBack(
  action: Action,
  slip: SlipStockFigures,
  places: ReadPlaces,
  /** PARTS-2: the lines that left before their item was followed as it is now. */
  asksNumber: ReadonlyMap<string, 'batch' | 'unit'>,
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
        ...out.flatMap((line, index) => {
          const follows = asksNumber.get(line.lineId);
          return [
            {
              inputId: boxId(line.lineId),
              label: `${slipLineName(line)} · ${line.stillOut}${line.unit === null ? '' : ` ${line.unit}`} still out${follows === 'unit' ? ' · one at a time' : ''}`,
              type: 'quantity' as const,
              required: false,
              orderKey: (index + 1) * 10,
            },
            ...(follows
              ? [
                  {
                    inputId: `${COMES_AS}${line.lineId}` as Input['inputId'],
                    label:
                      follows === 'unit'
                        ? `${slipLineName(line)} · its serial number (it left before pieces were followed)`
                        : `${slipLineName(line)} · the batch it comes in as (it left before batches were followed). Nobody knows it? Write “${BATCH_NOT_KNOWN}”`,
                    type: 'text' as const,
                    required: false,
                    orderKey: (index + 1) * 10 + 5,
                  },
                ]
              : []),
          ];
        }),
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
  stockNumbers?: StockNumbersGateway,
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
  if (back) {
    const slip = await slipOf(view, read, action, company, record);
    // Unreadable now: the provider still checks every quantity.
    if (slip?.status !== 'ready') return problems;
    for (const box of boxes) {
      if (empty(box)) continue;
      const line = slip.lines.find((l) => l.lineId === boxLine(box));
      const checked = chosenSlipQuantity(typed[box]!, {
        owed: line?.stillOut ?? '0',
        limit: null,
        scale: 9,
        back: true,
      });
      if ('problem' in checked)
        problems.set(
          box,
          checked.problem.charAt(0).toUpperCase() + checked.problem.slice(1),
        );
      const comesAs = `${COMES_AS}${boxLine(box)!}`;
      if (
        action.inputs.some(({ inputId }) => (inputId as string) === comesAs) &&
        !typed[comesAs]?.trim()
      )
        problems.set(comesAs, 'Say under which number it comes back.');
    }
    return problems;
  }
  const perLine = new Map<string, bigint>();
  const figures = await figuresOf(view, read, action, company, record);
  // Unreadable now: the provider still checks every quantity. But whether a
  // number typed alone is one serial or a whole lot is not known either, so it
  // is asked for, never taken as 1 (BATCH-257).
  if (figures?.status !== 'ready') {
    for (const box of boxes) {
      const bare =
        othersLine(box) !== null && typed[box]
          ? others(typed[box]).find(({ quantity }) => quantity === null)
          : undefined;
      if (bare)
        problems.set(
          box,
          `Say how many of ${bare.number}, such as “${bare.number} = 1”.`,
        );
    }
    return problems;
  }
  // Every number that was named is looked up by name at the line's own place.
  const asked = new Map<string, string[]>();
  for (const box of boxes) {
    const lineId = boxLine(box);
    if (!typed[box] || lineId === null) continue;
    const number = boxNumber(box);
    const named =
      number === null
        ? othersLine(box) === null
          ? []
          : others(typed[box]).map((other) => other.number)
        : [number];
    if (named.length)
      asked.set(lineId, [...(asked.get(lineId) ?? []), ...named]);
  }
  const stock =
    (asked.size &&
      company &&
      (await stockNumbers?.onLines?.(view as never, {
        company,
        takeOperationId: figures.takeOperationId,
        lineIds: [...asked.keys()],
        asked,
      }))) ||
    undefined;
  const shared = new SharedLots();
  const absent = (lineId: string, number: string, quantity: string) => {
    const here = stock?.get(lineId)?.onHand;
    return here && here !== 'withheld'
      ? (notFree([{ number, quantity }], here) ??
          shared.take([{ number, quantity }], here))
      : null;
  };
  for (const box of boxes) {
    if (!typed[box]) continue;
    const line = figures.lines.find((l) => l.lineId === boxLine(box));
    if (line && othersLine(box) !== null) {
      const unit = stock?.get(line.lineId)?.mode === 'unit';
      for (const { number, quantity } of others(typed[box])) {
        const amount = quantity ?? (unit ? '1' : null);
        const checked =
          amount === null
            ? {
                problem: `say how many of lot ${number}, such as “${number} = 4”.`,
              }
            : chosenSlipQuantity(amount, {
                owed: line.owed,
                limit: line.limit,
                scale: 9,
              });
        const problem =
          'problem' in checked
            ? `${number}: ${checked.problem}`
            : absent(line.lineId, number, checked.quantity);
        if (problem) {
          problems.set(box, problem);
          break;
        }
        if ('quantity' in checked) {
          const total =
            (perLine.get(line.lineId) ?? 0n) + decimalUnits(checked.quantity);
          perLine.set(line.lineId, total);
          if (total > decimalUnits(line.owed)) {
            problems.set(
              box,
              `These numbers add up to ${unitsDecimal(total)}, and only ${line.owed} is left to take on this line.`,
            );
            break;
          }
        }
      }
      continue;
    }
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
      const problem = absent(line.lineId, boxNumber(box)!, checked.quantity);
      if (problem) {
        problems.set(box, problem);
        continue;
      }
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
  const boxes = boxesOf(action);
  const back = putsBack(action);
  if (!boxes.length) return null;
  return boxes.flatMap((box) => {
    const lineId = boxLine(box)!;
    const quantity = typed[box];
    if (!quantity || (back && ZERO.test(quantity))) return [];
    if (othersLine(box) !== null)
      return others(quantity).map((other) => ({
        lineId,
        quantity: other.quantity ?? '1',
        trackingNumber: other.number,
      }));
    const trackingNumber =
      boxNumber(box) ?? (typed[`${COMES_AS}${lineId}`]?.trim() || null);
    return [
      { lineId, quantity, ...(trackingNumber !== null && { trackingNumber }) },
    ];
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
