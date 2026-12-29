import { active, rows, type Json } from './record-fact.js';

/**
 * SCAN-1: which box of a line says how many. Never by its name: an act of the
 * design that takes, brings or bills the line says so (`quantity` of what it
 * posts, of the stock its lines hold, of a price that goes by how many);
 * without one, the only number a person fills in. Null where that leaves none
 * or more than one: then a line is counted by nobody but a person.
 */
export interface CountedBox {
  readonly fieldId: string;
  /** A plain number: no money, no percent, nothing the page works out. */
  readonly number: boolean;
  /** The box a price of the line goes by. */
  readonly priced?: boolean;
}

export function lineCountField(
  operations: unknown,
  boxes: readonly CountedBox[],
): string | null {
  const own = new Set(boxes.map(({ fieldId }) => fieldId));
  const said = new Set(
    rows({ operations }, 'operations')
      .filter(active)
      .flatMap(({ documentPosting, lineStock }) => [
        ((documentPosting as Json | undefined)?.roles as Json | undefined)
          ?.quantity,
        ((lineStock as Json | undefined)?.host as Json | undefined)?.quantity,
      ])
      .concat(boxes.filter(({ priced }) => priced).map((one) => one.fieldId))
      .filter((id): id is string => typeof id === 'string' && own.has(id)),
  );
  const found = said.size
    ? [...said]
    : boxes.filter(({ number }) => number).map(({ fieldId }) => fieldId);
  return found.length === 1 ? found[0]! : null;
}

/** One more than an exact number, in its own spelling; 1 for an empty box and
 * null for anything that is no number above or at nothing. */
export function oneMore(value: unknown): string | null {
  if (value === null || value === undefined) return '1';
  if (typeof value !== 'number' && typeof value !== 'string') return null;
  const text = String(value).trim();
  if (!text) return '1';
  const found = /^(\d{1,30})(\.\d{1,18})?$/u.exec(text);
  return found ? `${String(BigInt(found[1]!) + 1n)}${found[2] ?? ''}` : null;
}
