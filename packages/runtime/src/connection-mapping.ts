/**
 * INT-3: the generic field-mapping block (INTEGRATIONS design §3.3; owner
 * decisions D2 and D3, "Yes, as recommended" 2026-12-11). A mapping revision
 * says, for one outside object kind and one target record type, which source
 * value fills which target field, through a CLOSED converter set. No
 * expressions: anything beyond a lookup table is a workflow body (D2).
 *
 * This file is pure: no database, no model, no network. Integrations
 * and AI-powered import (AIM-4) both build on it,
 * so it names no connector and no first-party record type.
 *
 * - `mappingTargets` is the set a mapping may reach: what a person could type
 *   into through the target's own operation (writable, not assigned, not
 *   derived, not resolved, not create-only on update). Nothing else is ever a
 *   target (`mapping.targetNotWritable`).
 * - `validateMappingRules` is the TypeScript twin of 0142's
 *   `connection_mapping_rules_closed`, plus converter/target compatibility and
 *   per-converter options.
 * - `applyMapping` converts one source object exactly: decimals stay strings
 *   (never `Number`), a value with more decimals than the field keeps is
 *   refused (`import.amountScale`), never rounded.
 * - Lines, one level (design read amendment 11): a line revision is a second
 *   revision whose every source runs through the same `*` array segment.
 * - `checkMappingFence` is the staleness fence: a confirmed revision whose
 *   targets were retired, retyped or are no longer writable is `stale`.
 */
import type { RegisteredOperationInputContract } from './semantic-operation-gateway.js';

export const MAPPING_CONVERTERS = Object.freeze([
  'text',
  'decimal',
  'integer',
  'date',
  'datetime',
  'boolean',
  'choice',
  'link',
  'constant',
  'skip',
] as const);
export type MappingConverter = (typeof MAPPING_CONVERTERS)[number];

type ContractField = RegisteredOperationInputContract['fields'][number];
export type MappingTargetKind =
  | Exclude<ContractField['fieldKind'], 'addressFieldType' | 'timeFieldType'>
  | 'relation';

/** One field (or relation) a mapping may fill, as the confirming person sees it. */
export interface MappingTarget {
  readonly id: string;
  readonly label: string;
  readonly kind: MappingTargetKind;
  readonly required: boolean;
  readonly precision?: number | null;
  readonly scale?: number | null;
  readonly minorUnit?: number;
  readonly maximumLength?: number | null;
  /** enum: the option ids; `optionLabels` maps id -> label when known. */
  readonly optionIds?: readonly string[];
  readonly optionLabels?: Readonly<Record<string, string>>;
  /** relation: the target record type's declared unique keys (field ids). */
  readonly linkKeys?: readonly string[];
  /** money, exact decimal, quantity: the value is an amount (shown "check this"). */
  readonly money?: boolean;
}

/** Which converters may fill which kind of field. */
export const CONVERTERS_FOR_KIND: Readonly<
  Record<MappingTargetKind, readonly MappingConverter[]>
> = Object.freeze({
  textFieldType: ['text', 'constant', 'skip'],
  exactDecimalFieldType: ['decimal', 'constant', 'skip'],
  moneyFieldType: ['decimal', 'constant', 'skip'],
  quantityFieldType: ['decimal', 'constant', 'skip'],
  integerFieldType: ['integer', 'constant', 'skip'],
  dateFieldType: ['date', 'constant', 'skip'],
  dateTimeFieldType: ['datetime', 'constant', 'skip'],
  booleanFieldType: ['boolean', 'constant', 'skip'],
  enumFieldType: ['choice', 'constant', 'skip'],
  relation: ['link', 'skip'],
});

/** The converter a field's own kind reads with (constants and proposals). */
export function naturalConverter(kind: MappingTargetKind): MappingConverter {
  return CONVERTERS_FOR_KIND[kind][0]!;
}

export type MappingMode = 'create' | 'update';

/**
 * THE target set (design §3.3): the operation's written inputs minus every
 * field the server assigns, derives or resolves, and on update minus the
 * create-only fields. The same subtraction FILL-FROM-FILE s1 applies to a form
 * (its `serverOwned`); this is its contract-level half, which a mapping uses
 * because a connection has no form (INT-3 record, Decisions).
 */
export function mappingTargets(
  contract: RegisteredOperationInputContract,
  mode: MappingMode,
  describe: (id: string) => {
    readonly label: string;
    /** From the released money type. Storage scale can exceed its minor unit. */
    readonly minorUnit?: number;
    readonly optionLabels?: Readonly<Record<string, string>>;
    readonly linkKeys?: readonly string[];
  } = (id) => ({ label: id }),
): MappingTarget[] {
  const owned = new Set<string>([
    ...(contract.assignedFields ?? []).map((field) => field.fieldId),
    ...(contract.derivedFields ?? []).map((field) => field.fieldId),
    ...(contract.resolvedValues ?? []).map((rule) => rule.fieldId),
    ...(mode === 'update' ? (contract.createOnlyFieldIds ?? []) : []),
  ]);
  const writable = new Set(contract.writableFieldIds);
  const fields = contract.fields.flatMap((field): MappingTarget[] => {
    if (
      !writable.has(field.fieldId) ||
      owned.has(field.fieldId) ||
      field.fieldKind === 'addressFieldType' ||
      field.fieldKind === 'timeFieldType'
    )
      return [];
    const about = describe(field.fieldId);
    const kind = field.fieldKind;
    return [
      {
        id: field.fieldId,
        label: about.label,
        kind,
        required: mode === 'create' && field.required,
        precision: field.bounds.precision,
        scale: field.bounds.scale,
        ...(kind === 'moneyFieldType' && about.minorUnit !== undefined
          ? { minorUnit: about.minorUnit }
          : {}),
        maximumLength: field.bounds.maximumLength,
        ...(kind === 'enumFieldType'
          ? {
              optionIds: [...field.enumOptionIds],
              ...(about.optionLabels
                ? { optionLabels: about.optionLabels }
                : {}),
            }
          : {}),
        ...(kind === 'moneyFieldType' ||
        kind === 'exactDecimalFieldType' ||
        kind === 'quantityFieldType'
          ? { money: true }
          : {}),
      },
    ];
  });
  const relations = contract.relationInputs.flatMap(
    (relation): MappingTarget[] => {
      if (owned.has(relation.relationId)) return [];
      const about = describe(relation.relationId);
      return [
        {
          id: relation.relationId,
          label: about.label,
          kind: 'relation',
          required: mode === 'create' && relation.required,
          linkKeys: [...(about.linkKeys ?? [])],
        },
      ];
    },
  );
  return [...fields, ...relations];
}

/** One stored rule; exactly 0142's closed shape. */
export interface MappingRule {
  readonly source: string;
  readonly target: string;
  readonly converter: MappingConverter;
  readonly options?: Readonly<Record<string, unknown>>;
}

export type MappingRole = 'record' | 'lines';

export interface MappingIssue {
  readonly code:
    | 'mapping.expressionRefused'
    | 'mapping.targetNotWritable'
    | 'mapping.converterMismatch'
    | 'mapping.duplicateTarget'
    | 'mapping.optionsInvalid'
    | 'mapping.nestedLinesRefused'
    | 'mapping.linesMixed'
    | 'mapping.requiredMissing'
    | 'mapping.retyped';
  readonly target?: string;
  readonly source?: string;
  readonly message: string;
}

export const MAPPING_LIMITS = Object.freeze({
  rules: 256,
  sourceLength: 200,
  optionsBytes: 8192,
  lines: 500,
  textBytes: 16_384,
});

const RULE_KEYS = new Set(['source', 'target', 'converter', 'options']);
export const DATE_FORMATS = Object.freeze([
  'iso',
  'dmy',
  'mdy',
  'serial1900',
  'serial1904',
] as const);
export type DateFormat = (typeof DATE_FORMATS)[number];

/** The keys each converter's options may carry (besides `targetKind`). */
const OPTION_KEYS: Readonly<Record<MappingConverter, readonly string[]>> = {
  text: [],
  decimal: ['decimalMark', 'grouping'],
  integer: [],
  date: ['format'],
  datetime: [],
  boolean: ['trueValues', 'falseValues'],
  choice: ['values'],
  link: ['by', 'keyFieldId', 'objectKind'],
  constant: ['value'],
  skip: [],
};

/**
 * A source is either a flat column name (a file header, verbatim) or, when it
 * begins with `/`, a JSON pointer into a structured object; the segment `*`
 * means "each element" and may occur once (lines, one level).
 */
export function sourceSegments(source: string): string[] | null {
  if (!source.startsWith('/')) return null;
  return source
    .slice(1)
    .split('/')
    .map((segment) => segment.replace(/~1/gu, '/').replace(/~0/gu, '~'));
}

function lineArray(source: string): string | null | 'nested' {
  const segments = sourceSegments(source);
  if (!segments) return null;
  const stars = segments.filter((segment) => segment === '*').length;
  if (stars === 0) return null;
  if (stars > 1) return 'nested';
  return source
    .split('/')
    .slice(0, segments.indexOf('*') + 2)
    .join('/');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stringList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 32 &&
    value.every((v) => typeof v === 'string' && v.length <= 64)
  );
}

function optionsIssue(rule: MappingRule, target: MappingTarget): string | null {
  const options = rule.options ?? {};
  const allowed = new Set([
    ...OPTION_KEYS[rule.converter],
    'targetKind',
    'targetScale',
    'targetLength',
    'targetPrecision',
    'targetMinorUnit',
    'proposedBy',
  ]);
  for (const key of Object.keys(options))
    if (!allowed.has(key))
      return `option "${key}" is not part of ${rule.converter}`;
  switch (rule.converter) {
    case 'decimal':
      if (
        options.decimalMark !== undefined &&
        options.decimalMark !== '.' &&
        options.decimalMark !== ','
      )
        return 'decimalMark is "." or ","';
      if (
        options.grouping !== undefined &&
        !['', ',', '.', ' ', "'"].includes(options.grouping as string)
      )
        return 'grouping is none, ",", ".", " " or "\'"';
      if (
        options.grouping !== undefined &&
        options.grouping !== '' &&
        options.grouping === (options.decimalMark ?? '.')
      )
        return 'grouping and decimal mark differ';
      return null;
    case 'date':
      return DATE_FORMATS.includes(options.format as DateFormat)
        ? null
        : `format is one of ${DATE_FORMATS.join(', ')}`;
    case 'boolean': {
      const yes = options.trueValues ?? ['true'];
      const no = options.falseValues ?? ['false'];
      if (!stringList(yes) || !stringList(no)) return 'value lists of text';
      const folded = new Set(yes.map((v) => v.toLowerCase()));
      return no.some((v) => folded.has(v.toLowerCase()))
        ? 'a value cannot mean both true and false'
        : null;
    }
    case 'choice': {
      if (!isRecord(options.values))
        return 'values maps source text to an option';
      const ids = new Set(target.optionIds ?? []);
      const entries = Object.entries(options.values);
      if (entries.length > 256) return 'at most 256 values';
      for (const [, id] of entries)
        if (typeof id !== 'string' || !ids.has(id))
          return `"${String(id)}" is not an option of ${target.label}`;
      return null;
    }
    case 'link':
      if (options.by === 'key')
        return typeof options.keyFieldId === 'string' &&
          (target.linkKeys ?? []).includes(options.keyFieldId)
          ? null
          : "keyFieldId is one of the target record type's declared keys";
      if (options.by === 'link')
        return typeof options.objectKind === 'string' &&
          /^[a-z][a-z0-9_]{0,63}$/u.test(options.objectKind)
          ? null
          : "objectKind names this connection's linked kind";
      return 'by is "key" or "link"';
    case 'constant': {
      if (typeof options.value !== 'string') return 'value is text';
      if (target.kind === 'relation') return 'a link is never a constant';
      const converted = convertValue(
        { ...rule, converter: naturalConverter(target.kind), options: {} },
        target,
        options.value,
      );
      if (!converted) return 'the fixed value is empty';
      return 'problem' in converted ? converted.problem.message : null;
    }
    default:
      return null;
  }
}

/**
 * Validate a revision's rules against the current target set. An empty list
 * means the revision may be stored and, once a person confirms it, run.
 */
export function validateMappingRules(
  rules: unknown,
  targets: readonly MappingTarget[],
  role: MappingRole = 'record',
  mode: MappingMode = 'create',
): MappingIssue[] {
  const issues: MappingIssue[] = [];
  if (
    !Array.isArray(rules) ||
    rules.length === 0 ||
    rules.length > MAPPING_LIMITS.rules
  )
    return [
      {
        code: 'mapping.expressionRefused',
        message: `a mapping is a list of 1 to ${String(MAPPING_LIMITS.rules)} rules`,
      },
    ];
  const byId = new Map(targets.map((target) => [target.id, target]));
  const used = new Set<string>();
  const arrays = new Set<string>();
  for (const raw of rules as unknown[]) {
    if (
      !isRecord(raw) ||
      Object.keys(raw).some((key) => !RULE_KEYS.has(key)) ||
      typeof raw.source !== 'string' ||
      raw.source.length < 1 ||
      raw.source.length > MAPPING_LIMITS.sourceLength ||
      typeof raw.target !== 'string' ||
      !MAPPING_CONVERTERS.includes(raw.converter as MappingConverter) ||
      (raw.options !== undefined && !isRecord(raw.options)) ||
      (raw.options !== undefined &&
        Buffer.byteLength(JSON.stringify(raw.options)) >
          MAPPING_LIMITS.optionsBytes)
    ) {
      issues.push({
        code: 'mapping.expressionRefused',
        message:
          'each rule is a source, a target, one converter of the closed set and its options',
      });
      continue;
    }
    const rule = raw as unknown as MappingRule;
    const issue = (
      code: MappingIssue['code'],
      message: string,
    ): MappingIssue => ({
      code,
      target: rule.target,
      source: rule.source,
      message,
    });
    const target = byId.get(rule.target);
    if (!target) {
      issues.push(
        issue(
          'mapping.targetNotWritable',
          `${rule.target} is not a field a person could type into`,
        ),
      );
      continue;
    }
    if (used.has(rule.target))
      issues.push(
        issue('mapping.duplicateTarget', `${target.label} is filled twice`),
      );
    used.add(rule.target);
    if (!CONVERTERS_FOR_KIND[target.kind].includes(rule.converter))
      issues.push(
        issue(
          'mapping.converterMismatch',
          `${rule.converter} cannot fill ${target.label}`,
        ),
      );
    else {
      const stamped = rule.options?.targetKind;
      if (stamped !== undefined && stamped !== target.kind)
        issues.push(
          issue('mapping.retyped', `${target.label} changed its type`),
        );
      const bad = optionsIssue(rule, target);
      if (bad) issues.push(issue('mapping.optionsInvalid', bad));
    }
    const array = lineArray(rule.source);
    if (array === 'nested')
      issues.push(
        issue('mapping.nestedLinesRefused', 'lines go one level deep'),
      );
    else if (role === 'record' && array !== null)
      issues.push(
        issue('mapping.linesMixed', 'a record mapping reads no line array'),
      );
    else if (role === 'lines') {
      if (array === null && rule.converter !== 'constant')
        issues.push(
          issue('mapping.linesMixed', 'every line rule reads the line array'),
        );
      else if (
        array !== null &&
        rule.converter !== 'constant' &&
        rule.converter !== 'skip'
      )
        arrays.add(array);
    }
  }
  if (role === 'lines' && arrays.size !== 1)
    issues.push({
      code: 'mapping.linesMixed',
      message: 'every line rule reads the same line array',
    });
  if (mode === 'create')
    for (const target of targets)
      if (
        target.required &&
        !(rules as MappingRule[]).some(
          (rule) =>
            isRecord(rule) &&
            rule.target === target.id &&
            rule.converter !== 'skip',
        )
      )
        issues.push({
          code: 'mapping.requiredMissing',
          target: target.id,
          message: `${target.label} is required and nothing fills it`,
        });
  return issues;
}

/** Stamp each rule with its target's kind, so a retyped field is caught. */
export function stampMappingRules(
  rules: readonly MappingRule[],
  targets: readonly MappingTarget[],
): MappingRule[] {
  const byId = new Map(targets.map((target) => [target.id, target]));
  return rules.map((rule) => {
    const t = byId.get(rule.target);
    return t
      ? {
          ...rule,
          options: {
            ...(rule.options ?? {}),
            targetKind: t.kind,
            targetScale: t.scale ?? null,
            targetLength: t.maximumLength ?? null,
            targetPrecision: t.precision ?? null,
            targetMinorUnit: t.minorUnit ?? null,
          },
        }
      : rule;
  });
}

/** The target ids a revision uses (0142 `target_field_ids`), sorted. */
export function mappingTargetIds(rules: readonly MappingRule[]): string[] {
  return [...new Set(rules.map((rule) => rule.target))].sort();
}

// ---------------------------------------------------------------------------
// Conversion: exact, never rounded, never through Number for amounts.
// ---------------------------------------------------------------------------

export type MappingProblemCode =
  | 'import.amountScale'
  | 'mapping.valueInvalid'
  | 'mapping.valueOutOfRange'
  | 'mapping.valueTooLong'
  | 'mapping.choiceUnknown'
  | 'mapping.linkNotFound'
  | 'mapping.linkAmbiguous'
  | 'mapping.tooManyLines';

export interface MappingProblem {
  readonly code: MappingProblemCode;
  readonly target: string;
  readonly source: string;
  readonly message: string;
}

export interface LinkRequest {
  readonly relationId: string;
  readonly by: 'key' | 'link';
  readonly keyFieldId?: string;
  readonly objectKind?: string;
  readonly value: string;
}

export type MappedValue = string | boolean | LinkRequest;
type Converted = { value: MappedValue } | { problem: MappingProblem } | null;

function exactDecimal(
  text: string,
  options: Readonly<Record<string, unknown>>,
): { sign: string; integer: string; fraction: string } | null {
  const mark = (options.decimalMark as string | undefined) ?? '.';
  const grouping = (options.grouping as string | undefined) ?? '';
  let body = text;
  let sign = '';
  if (body.startsWith('-')) {
    sign = '-';
    body = body.slice(1);
  }
  const [whole, fraction, extra] = body.split(mark);
  if (extra !== undefined || whole === undefined) return null;
  let integer = whole;
  if (grouping !== '' && whole.includes(grouping)) {
    const groups = whole.split(grouping);
    if (
      !/^\d{1,3}$/u.test(groups[0]!) ||
      groups.slice(1).some((group) => !/^\d{3}$/u.test(group))
    )
      return null;
    integer = groups.join('');
  }
  if (!/^\d+$/u.test(integer)) return null;
  if (fraction !== undefined && !/^\d+$/u.test(fraction)) return null;
  return {
    sign,
    integer: integer.replace(/^0+(?=\d)/u, ''),
    fraction: (fraction ?? '').replace(/0+$/u, ''),
  };
}

const pad = (value: number, width: number) =>
  String(value).padStart(width, '0');

function civilDate(year: number, month: number, day: number): string | null {
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1)
    return null;
  const days = new Date(Date.UTC(2000, month, 0)).getUTCDate();
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const limit = month === 2 ? (leap ? 29 : 28) : days;
  return day > limit ? null : `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;
}

function serialDate(serial: number, epoch: '1900' | '1904'): string | null {
  if (
    !Number.isSafeInteger(serial) ||
    serial < (epoch === '1904' ? 0 : 1) ||
    serial > (epoch === '1904' ? 2_957_003 : 2_958_465)
  )
    return null;
  // 1900 system: serial 60 is the 1900-02-29 that never was; refused.
  if (epoch === '1900' && serial === 60) return null;
  const base =
    epoch === '1904'
      ? Date.UTC(1904, 0, 1)
      : serial < 60
        ? Date.UTC(1899, 11, 31)
        : Date.UTC(1899, 11, 30);
  return new Date(base + serial * 86_400_000).toISOString().slice(0, 10);
}

function readDate(text: string, format: DateFormat): string | null {
  switch (format) {
    case 'iso': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(text);
      return m ? civilDate(+m[1]!, +m[2]!, +m[3]!) : null;
    }
    case 'dmy':
    case 'mdy': {
      const m = /^(\d{1,2})([./-])(\d{1,2})\2(\d{4})$/u.exec(text);
      if (!m) return null;
      const [a, b] = [+m[1]!, +m[3]!];
      return format === 'dmy'
        ? civilDate(+m[4]!, b, a)
        : civilDate(+m[4]!, a, b);
    }
    case 'serial1900':
    case 'serial1904':
      return /^\d{1,7}$/u.test(text)
        ? serialDate(+text, format === 'serial1900' ? '1900' : '1904')
        : null;
  }
}

/** Convert one source value for one target. `null`: nothing to write. */
export function convertValue(
  rule: MappingRule,
  target: MappingTarget,
  raw: unknown,
): Converted {
  if (rule.converter === 'skip') return null;
  if (rule.converter === 'constant') {
    const value = rule.options?.value;
    return typeof value === 'string'
      ? convertValue(
          { ...rule, converter: naturalConverter(target.kind), options: {} },
          target,
          value,
        )
      : null;
  }
  if (raw === undefined || raw === null) return null;
  const problem = (code: MappingProblemCode, message: string): Converted => ({
    problem: { code, target: rule.target, source: rule.source, message },
  });
  // Only text retains the original decimal spelling. Never apply textual
  // separator rules to an already parsed JSON number.
  const numeric = typeof raw === 'number';
  if (
    numeric &&
    (!Number.isFinite(raw) ||
      (Number.isInteger(raw) && !Number.isSafeInteger(raw)) ||
      !Object.is(Number(String(raw)), raw))
  )
    return problem(
      'mapping.valueOutOfRange',
      'Use exact text for this number.',
    );
  const text = (typeof raw === 'string' ? raw : JSON.stringify(raw)).trim();
  if (text === '') return null;
  const options = rule.options ?? {};
  switch (rule.converter) {
    case 'text':
      return Buffer.byteLength(text) > MAPPING_LIMITS.textBytes ||
        (target.maximumLength != null &&
          [...text].length > target.maximumLength)
        ? problem(
            'mapping.valueTooLong',
            `${target.label} keeps at most ${String(target.maximumLength ?? MAPPING_LIMITS.textBytes)} characters; nothing was cut`,
          )
        : { value: text };
    case 'decimal': {
      const parsed = exactDecimal(text, numeric ? {} : options);
      if (!parsed)
        return problem('mapping.valueInvalid', `"${text}" is not a number`);
      const storageScale = target.scale ?? 0;
      const scale =
        target.kind === 'moneyFieldType' ? target.minorUnit : storageScale;
      if (
        scale === undefined ||
        !Number.isInteger(scale) ||
        scale < 0 ||
        scale > storageScale
      )
        return problem(
          'mapping.valueInvalid',
          'Check the released currency and minor unit.',
        );
      if (parsed.fraction.length > scale)
        return problem(
          'import.amountScale',
          `${target.label} keeps ${String(scale)} decimals; "${text}" has more and is never rounded`,
        );
      if (
        target.precision != null &&
        parsed.integer !== '0' &&
        parsed.integer.length > target.precision - storageScale
      )
        return problem(
          'mapping.valueOutOfRange',
          `"${text}" is too large for ${target.label}`,
        );
      const zero = parsed.integer === '0' && parsed.fraction === '';
      return {
        value:
          (zero ? '' : parsed.sign) +
          parsed.integer +
          (parsed.fraction ? '.' + parsed.fraction : ''),
      };
    }
    case 'integer': {
      const m = /^(-?)0*(\d+)$/u.exec(text);
      if (!m)
        return problem(
          'mapping.valueInvalid',
          `"${text}" is not a whole number`,
        );
      if (m[2]!.length > (target.precision ?? MAPPING_LIMITS.textBytes))
        return problem(
          'mapping.valueOutOfRange',
          'This whole number is too large.',
        );
      return { value: (m[2] === '0' ? '' : m[1]!) + m[2]! };
    }
    case 'date': {
      const date = readDate(text, options.format as DateFormat);
      return date
        ? { value: date }
        : problem(
            'mapping.valueInvalid',
            `"${text}" is not a ${String(options.format)} date`,
          );
    }
    case 'datetime': {
      const m =
        /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/u.exec(
          text,
        );
      const instant = m ? Date.parse(text) : Number.NaN;
      return Number.isFinite(instant) &&
        civilDate(+text.slice(0, 4), +text.slice(5, 7), +text.slice(8, 10))
        ? { value: new Date(instant).toISOString() }
        : problem(
            'mapping.valueInvalid',
            `"${text}" is not a date and time with its offset`,
          );
    }
    case 'boolean': {
      const folded = text.toLowerCase();
      const yes = (
        (options.trueValues as string[] | undefined) ?? ['true']
      ).map((v) => v.toLowerCase());
      const no = (
        (options.falseValues as string[] | undefined) ?? ['false']
      ).map((v) => v.toLowerCase());
      if (yes.includes(folded)) return { value: true };
      if (no.includes(folded)) return { value: false };
      return problem('mapping.valueInvalid', `"${text}" is neither yes nor no`);
    }
    case 'choice': {
      const table = (options.values ?? {}) as Record<string, string>;
      const id = Object.hasOwn(table, text)
        ? table[text]
        : (target.optionIds ?? []).includes(text)
          ? text
          : undefined;
      return id
        ? { value: id }
        : problem(
            'mapping.choiceUnknown',
            `"${text}" is not one of ${target.label}'s choices`,
          );
    }
    case 'link':
      return {
        value: {
          relationId: target.id,
          by: options.by as 'key' | 'link',
          ...(options.by === 'key'
            ? { keyFieldId: options.keyFieldId as string }
            : { objectKind: options.objectKind as string }),
          value: text,
        },
      };
  }
}

/** Read a flat column or a JSON pointer (with `*` already bound). */
export function readSource(source: string, object: unknown): unknown {
  const segments = sourceSegments(source);
  if (!segments)
    return isRecord(object) && Object.hasOwn(object, source)
      ? object[source]
      : undefined;
  let at: unknown = object;
  for (const segment of segments) {
    if (Array.isArray(at) && /^(?:0|[1-9]\d{0,5})$/u.test(segment))
      at = at[Number(segment)];
    else if (isRecord(at) && Object.hasOwn(at, segment)) at = at[segment];
    else return undefined;
  }
  return at;
}

export type LinkAnswer =
  | { readonly recordId: string }
  | { readonly outcome: 'notFound' | 'ambiguous' };
export type ResolveLink = (request: LinkRequest) => Promise<LinkAnswer>;

export interface MappedRecord {
  readonly values: Readonly<Record<string, string | boolean>>;
  readonly problems: readonly MappingProblem[];
}

/** Apply a record revision to one source object. */
export async function applyMapping(
  rules: readonly MappingRule[],
  targets: readonly MappingTarget[],
  object: unknown,
  resolveLink: ResolveLink,
): Promise<MappedRecord> {
  const byId = new Map(targets.map((target) => [target.id, target]));
  const values: Record<string, string | boolean> = {};
  const problems: MappingProblem[] = [];
  for (const rule of rules) {
    const target = byId.get(rule.target);
    if (!target) continue; // the fence refuses a stale revision before this
    const converted = convertValue(
      rule,
      target,
      readSource(rule.source, object),
    );
    if (!converted) continue;
    if ('problem' in converted) {
      problems.push(converted.problem);
      continue;
    }
    const value = converted.value;
    if (typeof value === 'object') {
      const answer = await resolveLink(value);
      if ('recordId' in answer) values[rule.target] = answer.recordId;
      else
        problems.push({
          code:
            answer.outcome === 'ambiguous'
              ? 'mapping.linkAmbiguous'
              : 'mapping.linkNotFound',
          target: rule.target,
          source: rule.source,
          message:
            answer.outcome === 'ambiguous'
              ? `"${value.value}" matches more than one ${target.label}`
              : `No ${target.label} "${value.value}"`,
        });
    } else values[rule.target] = value;
  }
  for (const target of targets)
    if (
      target.required &&
      !Object.hasOwn(values, target.id) &&
      !problems.some((p) => p.target === target.id)
    )
      problems.push({
        code: 'mapping.valueInvalid',
        target: target.id,
        source: rules.find((r) => r.target === target.id)?.source ?? '',
        message: target.label + ' is required.',
      });
  return { values, problems };
}

/**
 * Apply a line revision: every element of its one line array becomes one
 * line; constants repeat on every line. More than `MAPPING_LIMITS.lines`
 * lines is refused whole, never cut.
 */
export async function applyLineMapping(
  rules: readonly MappingRule[],
  targets: readonly MappingTarget[],
  object: unknown,
  resolveLink: ResolveLink,
): Promise<{
  readonly lines: readonly MappedRecord[];
  readonly problems: readonly MappingProblem[];
}> {
  const arrayRule = rules.find(
    (rule) =>
      rule.converter !== 'constant' &&
      rule.converter !== 'skip' &&
      lineArray(rule.source),
  );
  const prefix = arrayRule ? (lineArray(arrayRule.source) as string) : null;
  const elements =
    prefix === '/*'
      ? object
      : prefix
        ? readSource(prefix.slice(0, -2), object)
        : undefined;
  if (!prefix || !Array.isArray(elements))
    return {
      lines: [],
      problems: [
        {
          code: 'mapping.valueInvalid',
          source: prefix ?? '',
          target: arrayRule?.target ?? '',
          message: 'The source must contain the mapped line array.',
        },
      ],
    };
  if (elements.length > MAPPING_LIMITS.lines)
    return {
      lines: [],
      problems: [
        {
          code: 'mapping.tooManyLines',
          target: arrayRule!.target,
          source: prefix,
          message: `More than ${String(MAPPING_LIMITS.lines)} lines; nothing was cut`,
        },
      ],
    };
  const lines: MappedRecord[] = [];
  for (let index = 0; index < elements.length; index += 1) {
    const bound = rules.map((rule) =>
      lineArray(rule.source)
        ? {
            ...rule,
            source: rule.source
              .split('/')
              .map((segment) => (segment === '*' ? String(index) : segment))
              .join('/'),
          }
        : rule,
    );
    lines.push(await applyMapping(bound, targets, object, resolveLink));
  }
  return { lines, problems: lines.flatMap((line) => line.problems) };
}

// ---------------------------------------------------------------------------
// The staleness fence.
// ---------------------------------------------------------------------------

export interface StoredMappingRevision {
  readonly rules: readonly MappingRule[];
  readonly releaseRoot: string;
  readonly targetFieldIds: readonly string[];
}

export type MappingFence =
  | { readonly status: 'current' }
  | {
      readonly status: 'stale';
      readonly code: 'mapping.stale';
      readonly targets: readonly string[];
      readonly issues: readonly MappingIssue[];
    };

/**
 * A confirmed revision runs on the current release only if every target it
 * used is still in the target set with the same kind and its options still
 * hold (a retired choice, a narrowed scale). Checked on every run, whatever
 * the release root: the root says when to look, the targets say what changed.
 */
export function checkMappingFence(
  revision: StoredMappingRevision,
  current: { readonly targets: readonly MappingTarget[] },
  role: MappingRole = 'record',
  mode: MappingMode = 'create',
): MappingFence {
  const known = new Set(current.targets.map((target) => target.id));
  const issues = validateMappingRules(
    revision.rules,
    current.targets,
    role,
    mode,
  );
  const byId = new Map(current.targets.map((t) => [t.id, t]));
  for (const rule of revision.rules) {
    const field = byId.get(rule.target);
    if (!field) continue;
    const before = rule.options ?? {};
    const narrower = (limit: number | null | undefined, old: unknown) =>
      limit != null && (typeof old !== 'number' || limit < old);
    const digits = (
      precision: number | null | undefined,
      scale: number | null | undefined,
    ) => (precision == null ? null : precision - (scale ?? 0));
    if (
      narrower(field.scale, before.targetScale) ||
      narrower(field.maximumLength, before.targetLength) ||
      narrower(field.minorUnit, before.targetMinorUnit) ||
      narrower(
        digits(field.precision, field.scale),
        typeof before.targetPrecision === 'number'
          ? digits(
              before.targetPrecision,
              typeof before.targetScale === 'number'
                ? before.targetScale
                : null,
            )
          : null,
      )
    )
      issues.push({
        code: 'mapping.retyped',
        target: field.id,
        message: field.label + ' now accepts fewer values.',
      });
  }
  for (const id of revision.targetFieldIds)
    if (!known.has(id))
      issues.push({
        code: 'mapping.targetNotWritable',
        target: id,
        message: `${id} is no longer a field a person could type into`,
      });
  if (issues.length === 0) return { status: 'current' };
  return {
    status: 'stale',
    code: 'mapping.stale',
    targets: [
      ...new Set(
        issues.flatMap((issue) => (issue.target ? [issue.target] : [])),
      ),
    ].sort(),
    issues,
  };
}

export interface MappingSourceColumn {
  /** The header (file) or the source path (connection object). */
  readonly name: string;
  readonly samples: readonly string[];
}

export type ProposalConfidence = 'high' | 'medium' | 'low';

export interface ProposalRow {
  readonly column: string;
  /** null: the column is skipped. */
  readonly target: string | null;
  readonly converter: MappingConverter;
  readonly options?: Readonly<Record<string, unknown>>;
  readonly reason: string;
  readonly confidence: ProposalConfidence;
  readonly proposedBy: 'rule' | 'ai' | 'person' | 'none';
  /** "Check this": the person should look before confirming. */
  readonly check: boolean;
  /** Stripped as credential-shaped: never sent to the model. */
  readonly stripped?: true;
}

/** Options code can choose from the samples alone; `check` when it cannot. */
export function codeOptions(
  converter: MappingConverter,
  target: MappingTarget,
  samples: readonly string[],
): { options?: Record<string, unknown>; check: boolean } {
  switch (converter) {
    case 'date': {
      const fits = (format: DateFormat) =>
        samples.length > 0 &&
        !format.startsWith('serial') &&
        samples.every((sample) => readDate(sample.trim(), format) !== null);
      const formats = DATE_FORMATS.filter(fits);
      // 03/04/2026 fits both day-first and month-first: the person chooses.
      return {
        ...(formats.length === 1 ? { options: { format: formats[0] } } : {}),
        check: formats.length !== 1,
      };
    }
    case 'choice': {
      const values = new Map<string, string>();
      const labels = target.optionLabels ?? {};
      let missed = false;
      for (const sample of samples) {
        const text = sample.trim();
        const id =
          (target.optionIds ?? []).find((option) => option === text) ??
          Object.entries(labels).find(([, label]) => label === text)?.[0];
        if (id) values.set(text, id);
        else missed = true;
      }
      return {
        options: { values: Object.fromEntries(values) },
        check: missed || samples.length === 0,
      };
    }
    case 'link': {
      const keys = target.linkKeys ?? [];
      return keys.length === 1
        ? { options: { by: 'key', keyFieldId: keys[0] }, check: true }
        : { check: true };
    }
    case 'boolean':
      return {
        options: {
          trueValues: ['true', 'yes', 'y', '1'],
          falseValues: ['false', 'no', 'n', '0'],
        },
        check: false,
      };
    default:
      return { check: false };
  }
}
