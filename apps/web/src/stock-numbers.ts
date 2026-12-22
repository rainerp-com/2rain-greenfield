/**
 * LOT-SERIAL-2: lot and serial numbers on a Task's rows. A person types them
 * when stock comes in, one to a line, a lot with its quantity ("L-17 = 12"),
 * and picks them from what is on hand when stock leaves. Either way the row
 * keeps one text, so the page, a retry and the assistant read the same thing,
 * and the row's steps run once for each number.
 */
import { escapeHtml as h } from './html.js';
import { canonicalDecimal } from './control-semantics.js';
import type { StockNumberTraceGateway } from './stock-number-page.js';

export type StockNumberMode = 'none' | 'batch' | 'unit';

export interface StockNumberOnHand {
  readonly number: string;
  /** On hand here and not held for something else. */
  readonly free: string;
}

export interface StockNumbersGateway {
  /** How each item is followed; an item the reader may not see is left out. */
  readonly modes: (
    view: never,
    itemIds: readonly string[],
  ) => Promise<ReadonlyMap<string, StockNumberMode>>;
  /** What is on hand at one place, number by number, under the reader's rights. */
  readonly onHand: (
    view: never,
    where: {
      readonly company: string;
      readonly itemId: string;
      readonly locationId: string;
    },
  ) => Promise<readonly StockNumberOnHand[] | 'withheld'>;
  /** Every movement of one number (`stock-number-page.ts`). */
  readonly trace?: StockNumberTraceGateway;
  /** The same for the lines of a record that takes its lines from stock. */
  readonly onLines?: (
    view: never,
    where: {
      readonly company: string;
      readonly takeOperationId: string;
      readonly lineIds: readonly string[];
    },
  ) => Promise<
    ReadonlyMap<
      string,
      {
        readonly mode: StockNumberMode;
        readonly onHand: readonly StockNumberOnHand[] | 'withheld';
      }
    >
  >;
}

export const NUMBERS_WITHHELD =
  'You may not see the stock at this place, so no number can be chosen.';

export interface StockNumberEntry {
  readonly number: string;
  readonly quantity: string;
}

/** Most numbers one line takes in one Task (its rows run one by one). */
export const MAXIMUM_NUMBERS_PER_LINE = 100;
const POSITIVE = /^(?!0+(?:\.0+)?$)(?:0|[1-9]\d*)(?:\.\d{1,18})?$/u;

/** The one text of a list of numbers. */
export const numbersText = (entries: readonly StockNumberEntry[]) =>
  entries.map((entry) => `${entry.number} = ${entry.quantity}`).join('\n');

/**
 * Reads the text against the row's own quantity. The quantity always comes
 * from the person: the numbers never change it, they must add up to it.
 */
export function readNumbers(
  text: string,
  mode: StockNumberMode,
  quantity: string,
): { readonly entries: readonly StockNumberEntry[] } | { problem: string } {
  const lines = text
    .split(/[\r\n]+/u)
    .map((line) => line.trim())
    .filter(Boolean);
  if (mode === 'none')
    return lines.length
      ? {
          problem:
            'This item is not followed by lot or serial number. Leave this empty.',
        }
      : { entries: [] };
  const what = mode === 'unit' ? 'serial' : 'lot';
  if (!lines.length)
    return {
      problem:
        mode === 'unit'
          ? 'Give the serial number of each piece, one to a line.'
          : 'Give the lot number.',
    };
  const entries: StockNumberEntry[] = [];
  for (const line of lines) {
    const split = /^(.*\S)\s*=\s*(\S+)$/u.exec(line);
    const amount = split ? canonicalDecimal(split[2]!) : null;
    if (mode === 'unit') {
      // "S-1 = 1" is what a chosen serial reads as; any other "=" is a part
      // of the number itself.
      entries.push(
        split && amount === '1'
          ? { number: split[1]!, quantity: '1' }
          : { number: line, quantity: '1' },
      );
      continue;
    }
    if (split) {
      if (amount === null || !POSITIVE.test(amount))
        return { problem: `Write lot ${split[1]!} as “${split[1]!} = 12”.` };
      entries.push({ number: split[1]!, quantity: amount });
    } else if (lines.length === 1) entries.push({ number: line, quantity });
    else
      return {
        problem: `Several lots each say how many, one to a line, such as “${line} = 12”.`,
      };
  }
  if (entries.length > MAXIMUM_NUMBERS_PER_LINE)
    return {
      problem: `Enter at most ${String(MAXIMUM_NUMBERS_PER_LINE)} numbers on one line at a time.`,
    };
  const seen = new Set<string>();
  for (const { number } of entries) {
    const key = number.normalize('NFKC').toUpperCase();
    if (seen.has(key)) return { problem: `Number ${number} is here twice.` };
    seen.add(key);
  }
  const total = text18(
    entries.reduce((sum, entry) => sum + scaled18(entry.quantity), 0n),
  );
  if (total !== canonicalDecimal(quantity))
    return {
      problem: `The ${what} numbers add up to ${total}, and the quantity is ${quantity}. Make them the same.`,
    };
  return { entries };
}

const CHOSEN = '~';

/** The row's text as posted: typed, or put together from the chosen numbers. */
export function submittedNumbers(
  key: string,
  submission: Readonly<Record<string, string>>,
): string {
  const typed = (submission[key] ?? '').trim();
  if (typed) return typed;
  const prefix = key + CHOSEN;
  return numbersText(
    Object.entries(submission)
      .filter(([name, value]) => name.startsWith(prefix) && value.trim())
      .map(([name, value]) => ({
        number: name.slice(prefix.length),
        quantity: value.trim(),
      })),
  );
}

/** Chosen numbers that are not free at the place, in the words of the page. */
export function notFree(
  entries: readonly StockNumberEntry[],
  onHand: readonly StockNumberOnHand[],
): string | null {
  const free = new Map(
    onHand.map((row) => [row.number, canonicalDecimal(row.free) ?? '0']),
  );
  for (const entry of entries) {
    const left = free.get(entry.number);
    if (left === undefined)
      return `Number ${entry.number} is not on hand here.`;
    if (scaled18(entry.quantity) > scaled18(left))
      return `Only ${left} of ${entry.number} can be taken here.`;
  }
  return null;
}

function scaled18(value: string): bigint {
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole! + fraction.padEnd(18, '0').slice(0, 18));
}

function text18(value: bigint): string {
  const digits = value.toString().padStart(19, '0');
  const fraction = digits.slice(-18).replace(/0+$/u, '');
  return digits.slice(0, -18) + (fraction ? `.${fraction}` : '');
}

/** One number for one line: picked where it is on hand, typed coming in. */
export function renderOneNumber(
  name: string,
  onHand: readonly StockNumberOnHand[] | 'withheld' | null,
  value: string,
  attributes: string,
): string {
  if (onHand === 'withheld')
    return `<span data-stock-numbers="withheld">${h(NUMBERS_WITHHELD)}</span>`;
  if (onHand === null)
    return `<input name="${h(name)}" value="${h(value)}" autocomplete="off" data-stock-numbers="typed"${attributes}>`;
  return `<select name="${h(name)}" data-stock-numbers="chosen"${attributes}><option value="">${onHand.length ? 'Select…' : 'No number is free here'}</option>${onHand.map(({ number, free }) => `<option value="${h(number)}"${number === value ? ' selected' : ''}>${h(number)} (${h(canonicalDecimal(free) ?? free)} free)</option>`).join('')}</select>`;
}

/** The row's control: nothing for an item that is not followed. */
export function renderNumbers(options: {
  readonly key: string;
  readonly label: string;
  readonly mode: StockNumberMode;
  /** Null when the numbers are typed; the place's stock when they are chosen. */
  readonly onHand: readonly StockNumberOnHand[] | 'withheld' | null;
  readonly value: string;
  readonly attributes: string;
}): string {
  const { key, label, mode, onHand, value, attributes } = options;
  if (mode === 'none')
    return '<span class="muted" data-stock-numbers="none">Not tracked</span>';
  if (onHand === null)
    return `<textarea name="${h(key)}" rows="${mode === 'unit' ? '3' : '2'}" aria-label="${h(label)}" data-stock-numbers="typed" placeholder="${mode === 'unit' ? 'One serial to a line' : 'L-17 = 12'}"${attributes}>${h(value)}</textarea>`;
  if (onHand === 'withheld')
    return `<span data-stock-numbers="withheld">${h(NUMBERS_WITHHELD)}</span>`;
  if (!onHand.length)
    return '<span data-stock-numbers="empty">No number is free here</span>';
  const chosen = new Map(
    value
      .split('\n')
      .map((line) => /^(.*\S)\s*=\s*(\S+)$/u.exec(line))
      .flatMap((match) => (match ? [[match[1]!, match[2]!] as const] : [])),
  );
  return `<div data-stock-numbers="chosen">${onHand
    .map(({ number, free }, index) => {
      const name = `name="${h(key + CHOSEN + number)}"`;
      const first = index === 0 ? attributes : '';
      return mode === 'unit'
        ? `<label class="stock-number"><input type="checkbox" ${name} value="1"${chosen.has(number) ? ' checked' : ''}${first}> ${h(number)}</label>`
        : `<label class="stock-number">${h(number)} <small>${h(canonicalDecimal(free) ?? free)} free</small> <input ${name} value="${h(chosen.get(number) ?? '')}" inputmode="decimal" autocomplete="off" aria-label="${h(`${label}, ${number}`)}"${first}></label>`;
    })
    .join('')}</div>`;
}
