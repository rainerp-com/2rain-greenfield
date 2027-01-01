/**
 * What a value of a box has to be, by the contract the compiler gives that box:
 * its kind, its length and places, a listed text, an answer that is there. The
 * one check of what a person sends to a write (`module-runtime-interpreter.ts`)
 * and of what the program is told to write by itself (PARTS-1, `parts-away.ts`).
 */
import { AddressWriteSchema } from './address.js';
import { DateTimeWriteSchema } from './date-time-field.js';

export interface FieldValueContract {
  readonly allowedTexts?: readonly string[];
  readonly bounds: {
    readonly maximumLength: number | null;
    readonly precision: number | null;
    readonly scale: number | null;
  };
  readonly enumOptionIds: readonly string[];
  readonly fieldKind:
    | 'addressFieldType'
    | 'booleanFieldType'
    | 'dateFieldType'
    | 'dateTimeFieldType'
    | 'enumFieldType'
    | 'exactDecimalFieldType'
    | 'integerFieldType'
    | 'moneyFieldType'
    | 'quantityFieldType'
    | 'textFieldType'
    | 'timeFieldType';
  readonly temporal: {
    readonly precision: 'millisecond' | 'second' | null;
    readonly timezoneSemantics:
      'calendarDate' | 'localWallTime' | 'offsetDateTime' | 'utcInstant' | null;
  };
}

/** Null: it is one. `notAllowed`: a text that is not on the list of the box. */
export function fieldValueProblem(
  field: FieldValueContract,
  value: unknown,
): 'invalid' | 'notAllowed' | null {
  let valid = false;
  switch (field.fieldKind) {
    case 'addressFieldType':
      valid = AddressWriteSchema.safeParse(value).success;
      break;
    case 'booleanFieldType':
      valid = typeof value === 'boolean';
      break;
    case 'textFieldType':
      valid =
        typeof value === 'string' &&
        (field.bounds.maximumLength === null ||
          [...value].length <= field.bounds.maximumLength);
      // A declared allowed-values list is exact and case-sensitive.
      if (
        valid &&
        field.allowedTexts &&
        !field.allowedTexts.includes(value as string)
      )
        return 'notAllowed';
      break;
    case 'enumFieldType':
      valid = typeof value === 'string' && field.enumOptionIds.includes(value);
      break;
    case 'integerFieldType':
      valid =
        typeof value === 'string' && /^(?:0|-[1-9]\d*|[1-9]\d*)$/u.test(value);
      break;
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      valid =
        typeof value === 'string' &&
        decimalFits(value, field.bounds.precision, field.bounds.scale);
      break;
    case 'dateFieldType':
      valid = typeof value === 'string' && isValidIsoDate(value);
      break;
    case 'timeFieldType':
      valid =
        typeof value === 'string' &&
        isValidIsoTime(value, field.temporal.precision);
      break;
    case 'dateTimeFieldType':
      // A logical ADR-0087 value is checked against its declaration inside
      // the write; a plain instant field refuses an object there.
      valid =
        (typeof value === 'string' &&
          isValidIsoDateTime(
            value,
            field.temporal.precision,
            field.temporal.timezoneSemantics,
          )) ||
        (field.temporal.timezoneSemantics === 'utcInstant' &&
          DateTimeWriteSchema.safeParse(value).success);
      break;
  }
  return valid ? null : 'invalid';
}

function decimalFits(
  value: string,
  precision: number | null,
  scale: number | null,
): boolean {
  if (
    precision === null ||
    scale === null ||
    !/^-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?$/u.test(value) ||
    value === '-0'
  ) {
    return false;
  }
  const unsigned = value.startsWith('-') ? value.slice(1) : value;
  const [integer, fraction = ''] = unsigned.split('.');
  const integerDigits = integer === '0' ? 0 : integer!.length;
  return (
    fraction.length <= scale &&
    integerDigits <= precision - scale &&
    Math.max(1, integerDigits + fraction.length) <= precision
  );
}

export function isValidIsoDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= days[month - 1]!;
}

function isValidIsoTime(
  value: string,
  precision: 'millisecond' | 'second' | null,
): boolean {
  if (precision === null) return false;
  const match = new RegExp(
    `^(\\d{2}):(\\d{2}):(\\d{2})${precision === 'millisecond' ? '\\.\\d{3}' : ''}$`,
    'u',
  ).exec(value);
  return (
    match !== null &&
    Number(match[1]) < 24 &&
    Number(match[2]) < 60 &&
    Number(match[3]) < 60
  );
}

function isValidIsoDateTime(
  value: string,
  precision: 'millisecond' | 'second' | null,
  timezoneSemantics:
    'calendarDate' | 'localWallTime' | 'offsetDateTime' | 'utcInstant' | null,
): boolean {
  if (
    precision === null ||
    (timezoneSemantics !== 'utcInstant' &&
      timezoneSemantics !== 'offsetDateTime')
  ) {
    return false;
  }
  const fraction = precision === 'millisecond' ? '(\\.\\d{3})' : '';
  const zone =
    timezoneSemantics === 'utcInstant' ? '(Z)' : '([+-](\\d{2}):(\\d{2}))';
  const match = new RegExp(
    `^(\\d{4}-\\d{2}-\\d{2})T(\\d{2}:\\d{2}:\\d{2})${fraction}${zone}$`,
    'u',
  ).exec(value);
  if (!match || !isValidIsoDate(match[1]!)) return false;
  const time = `${match[2]}${precision === 'millisecond' ? match[3] : ''}`;
  if (!isValidIsoTime(time, precision)) return false;
  if (timezoneSemantics === 'utcInstant') return true;
  const zoneValue = match.at(-3);
  const offsetHour = Number(match.at(-2));
  const offsetMinute = Number(match.at(-1));
  if (zoneValue === '-00:00') return false;
  return (
    offsetMinute < 60 &&
    (offsetHour < 14 || (offsetHour === 14 && offsetMinute === 0))
  );
}
