/**
 * What a typed value becomes before the gateway admits it, and what a form
 * writes by itself: one rule for the pages that collect values and for a writer
 * that is given them (LINES-AT-ONCE-1). None of this decides business meaning;
 * the server's operation contract still admits every value on invoke.
 */
import type { SurfaceDocumentEditor } from '@north-star/canonical-model';

import { withoutTrailing } from '../../canonical-model/src/linear-text.js';
import type { CompanyCivilDays } from './civil-date.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';

/** A declared offered set, whether an editor field or a Task input declares it. */
export interface ChoicePresentation {
  readonly kind: 'choice';
  readonly options: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly defaultValue?: string | undefined;
}
export type Presented = {
  readonly presentation?:
    | ChoicePresentation
    | { readonly kind: 'multiline' | 'derived' | 'stockNumbers' }
    | undefined;
};

/**
 * The declared default for a value nobody has entered yet: a field on a new,
 * never-saved row, or a field of a freshly opened create flow. Never applied
 * over an entered, stored, frozen or retried value. `now` is the request's
 * clock, so a test fixes the instant.
 */
export function declaredDefault(
  field: Presented & {
    readonly dateOnly?: true | undefined;
    readonly defaultDaysFromToday?: number | undefined;
    readonly defaultNow?: true | undefined;
  },
  now: Date = new Date(),
  calendar?: CompanyCivilDays,
  pricingDate = false,
): ImmutableJsonValue | undefined {
  if (field.defaultDaysFromToday !== undefined) {
    const offset = field.defaultDaysFromToday;
    const date = calendar?.get(offset);
    if (!date || field.dateOnly) return date?.day;
    // An explicit-UTC pricing control must show an instant on the chosen
    // company day. Other day offsets retain their declared midnight-UTC carrier.
    return pricingDate ? date.start : date.day + 'T00:00:00.000Z';
  }
  if (field.defaultNow)
    // The instant itself, to the second the editor's control shows: a stock
    // document dated now is not dated before stock that arrived today.
    return new Date(Math.floor(now.getTime() / 1000) * 1000).toISOString();
  return field.presentation?.kind === 'choice'
    ? field.presentation.defaultValue
    : undefined;
}

export const DECIMAL_KINDS: readonly string[] = [
  'quantityFieldType',
  'exactDecimalFieldType',
  'moneyFieldType',
];

type DecimalBounds =
  | {
      readonly maximumLength?: number | null;
      readonly precision: number | null;
      readonly scale: number | null;
    }
  | null
  | undefined;

/**
 * Exact decimal text in the provider's canonical form -- no leading or trailing
 * zeros, no `+`, no `-0` -- or null when the text is not a plain decimal inside
 * the declared precision and scale. String work only: the value is never
 * parsed into a float, so `12.50` becomes `12.5` and nothing else changes.
 */
export function canonicalDecimal(
  value: string,
  bounds?: DecimalBounds,
): string | null {
  const match = /^([+-]?)(\d*)(?:\.(\d*))?$/u.exec(value.trim());
  if (!match || (!match[2] && !match[3])) return null;
  const integer = match[2]!.replace(/^0+(?=\d)/u, '') || '0';
  const fraction = withoutTrailing(match[3] ?? '', '0');
  const negative = match[1] === '-' && (integer !== '0' || fraction !== '');
  if (bounds && (bounds.precision === null || bounds.scale === null))
    return null;
  if (bounds?.precision != null && bounds.scale != null) {
    const integerDigits = integer === '0' ? 0 : integer.length;
    if (
      fraction.length > bounds.scale ||
      integerDigits > bounds.precision - bounds.scale ||
      Math.max(1, integerDigits + fraction.length) > bounds.precision
    )
      return null;
  }
  return `${negative ? '-' : ''}${integer}${fraction ? `.${fraction}` : ''}`;
}

/**
 * The declared create values a row's save also writes: the header's first
 * create its create values, a line's first create its line create values;
 * never an update or a removal. A literal is sent as declared; the record id
 * is the header row's own, the id its create sends; the instant is the
 * save's and the principal the saving person's. The save plan freezes them
 * with the step, so a retry resends the same values.
 */
export function createValuesFor(
  definition: SurfaceDocumentEditor,
  row: {
    readonly id: string;
    readonly record: unknown;
    readonly removed: boolean;
  },
  header: boolean,
  save: { readonly instant: string; readonly principalId: string },
): Readonly<Record<string, string>> {
  if (row.record || row.removed) return {};
  // A new line writes its declared literals (STOCK-COUNTS): figures the server
  // sets later, never values the person types.
  if (!header)
    return Object.fromEntries(
      (definition.lineCreateValues ?? []).map((entry) => [
        entry.fieldId,
        entry.value.value,
      ]),
    );
  return Object.fromEntries(
    (definition.createValues ?? []).map((entry) => [
      entry.fieldId,
      entry.value.source === 'record'
        ? row.id
        : entry.value.source === 'generated'
          ? save.instant
          : entry.value.source === 'actor'
            ? save.principalId
            : entry.value.value,
    ]),
  );
}

// datetime-local omits the zone and may omit zero seconds.
export function utcControlValue(value: string, precision: string | null) {
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) value += 'T00:00:00';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u.test(value)) value += ':00';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/u.test(value))
    return value + (precision === 'millisecond' ? '.000Z' : 'Z');
  return value;
}
