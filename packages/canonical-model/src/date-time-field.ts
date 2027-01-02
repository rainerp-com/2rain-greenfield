import { createHash } from 'node:crypto';
import { z } from 'zod';

/**
 * ADR-0087 slice 1: the tenant `dateTime` point field.
 *
 * The logical field is one ordinary v6 field whose declared type is an
 * existing scalar, `dateTimeFieldType` + `utcInstant` + `millisecond`: the
 * stored instant. The optional v6 `dateTimeFields` declaration projects that
 * instant and the private capture components below as ONE logical value. The
 * canonical field-kind union and `timezoneSemantics` are unchanged, and the
 * `dateOnly` editor's midnight-UTC encoding is never used.
 */
export const DATE_TIME_FIELD_READER = 39;
/**
 * LINE-ROWS-1 (G7): a date-time field on a line row, entered in its header's
 * editor and shown in the header page's line table. Rung 66 (claimed as 62;
 * renumbered above BILLING-G8's 64 at TRAIN-AH).
 */
export const LINE_DATE_TIME_FIELD_READER = 66;
export const DATE_TIME_PATCH_VERSION = 'northstar.date-time-field/v1';
export const DATE_TIME_VALUE_VERSION = 'northstar.date-time-value/v1';
export const DATE_TIME_ZONE_SOURCES = [
  'companyBusinessCalendar',
  'perRecordIana',
] as const;
export type DateTimeZoneSourceKind = (typeof DATE_TIME_ZONE_SOURCES)[number];

const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
export const DateTimeZoneSourceSchema = z.strictObject({
  kind: z.enum(DATE_TIME_ZONE_SOURCES),
  version: z.literal('v1'),
});
export const DateTimeFieldDeclarationSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  fieldId: id,
  entityId: id,
  logicalType: z.literal('dateTime'),
  zoneSource: DateTimeZoneSourceSchema,
});
export type DateTimeFieldDeclaration = z.infer<
  typeof DateTimeFieldDeclarationSchema
>;
/** What every consumer projection carries: the stable field ID and its contract. */
export const DateTimeBindingSchema = DateTimeFieldDeclarationSchema;
export type DateTimeBinding = DateTimeFieldDeclaration;

// The instant is the logical field's own column. The capture components are
// private storage, identified from the stable field ID alone.
export const DATE_TIME_COMPONENTS = [
  'civil',
  'offsetSeconds',
  'zone',
  'tzdbVersion',
  'zoneSource',
  'companyId',
  'calendarId',
  'dayBoundary',
] as const;
export type DateTimeComponent = (typeof DATE_TIME_COMPONENTS)[number];
export const DATE_TIME_COMPONENT_NAMESPACE = 'northstar.datetime';
export function dateTimeComponentId(
  fieldId: string,
  component: DateTimeComponent,
): string {
  return (
    `${DATE_TIME_COMPONENT_NAMESPACE}:field.scalar_` +
    createHash('sha256').update(fieldId).digest('hex') +
    '.' +
    component.toLowerCase()
  );
}

// ---------------------------------------------------------------------------
// Values

const civilPattern =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d+))?)?$/u;
/** What a form, the API or the assistant writes. */
export const DateTimeWriteSchema = z.strictObject({
  schemaVersion: z.literal(DATE_TIME_VALUE_VERSION),
  civil: z.string().max(40),
  zone: z.string().min(1).max(64).optional(),
  offsetSeconds: z.int().min(-64800).max(64800).optional(),
  /**
   * The writer's working company, for a company-sourced field on a shared
   * record type. The gateway authorizes it before the write; an owned record
   * always uses its stored company instead.
   */
  companyId: z.uuid().optional(),
});
export type DateTimeWrite = z.infer<typeof DateTimeWriteSchema>;
export const SavedDateTimeSchema = z.strictObject({
  schemaVersion: z.literal(DATE_TIME_VALUE_VERSION),
  instant: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u),
  civil: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}$/u),
  offsetSeconds: z.int().min(-64800).max(64800),
  zone: z.string().min(1).max(64),
  tzdbVersion: z.string().min(1).max(16),
  zoneSource: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('perRecordIana') }),
    z.strictObject({
      kind: z.literal('companyBusinessCalendar'),
      companyId: z.string().min(1).max(36),
      calendarId: z.string().min(1).max(64),
      dayBoundary: z.string().regex(/^\d{2}:\d{2}:\d{2}\.\d{3}$/u),
    }),
  ]),
});
export type SavedDateTime = z.infer<typeof SavedDateTimeSchema>;

export interface CivilDateTime {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
  readonly millisecond: number;
}

export type DateTimeEntryRefusal =
  | { readonly code: 'DATE_TIME_MALFORMED'; readonly message: string }
  | { readonly code: 'DATE_TIME_PRECISION_EXCEEDED'; readonly message: string }
  | { readonly code: 'DATE_TIME_ZONE_INVALID'; readonly message: string }
  | {
      readonly code: 'DATE_TIME_NONEXISTENT';
      readonly message: string;
      readonly civil: string;
      readonly zone: string;
    }
  | {
      readonly code: 'DATE_TIME_AMBIGUOUS';
      readonly message: string;
      readonly civil: string;
      readonly zone: string;
      readonly offsets: readonly number[];
    }
  | {
      readonly code: 'DATE_TIME_OFFSET_INVALID';
      readonly message: string;
      readonly civil: string;
      readonly zone: string;
      readonly offsets: readonly number[];
    };

export function parseCivil(text: string): CivilDateTime | DateTimeEntryRefusal {
  const match = civilPattern.exec(text);
  if (!match)
    return {
      code: 'DATE_TIME_MALFORMED',
      message: 'Enter a date and time as YYYY-MM-DDTHH:MM.',
    };
  const fraction = match[7] ?? '';
  // Refused before any rounding: the server keeps up to milliseconds.
  if (fraction.length > 3)
    return {
      code: 'DATE_TIME_PRECISION_EXCEEDED',
      message: 'A time is kept to the millisecond; enter fewer digits.',
    };
  const civil = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
    second: Number(match[6] ?? '0'),
    millisecond: Number(fraction.padEnd(3, '0') || '0'),
  };
  const probe = new Date(
    utcWallMs(
      civil.year,
      civil.month - 1,
      civil.day,
      civil.hour,
      civil.minute,
      civil.second,
    ),
  );
  if (
    civil.year < 1 ||
    probe.getUTCFullYear() !== civil.year ||
    probe.getUTCMonth() !== civil.month - 1 ||
    probe.getUTCDate() !== civil.day ||
    probe.getUTCHours() !== civil.hour ||
    probe.getUTCMinutes() !== civil.minute ||
    probe.getUTCSeconds() !== civil.second
  )
    return {
      code: 'DATE_TIME_MALFORMED',
      message: 'That date or time does not exist on the calendar.',
    };
  return civil;
}

export function civilText(civil: CivilDateTime): string {
  const pad = (value: number, width = 2) => String(value).padStart(width, '0');
  return `${pad(civil.year, 4)}-${pad(civil.month)}-${pad(civil.day)}T${pad(civil.hour)}:${pad(civil.minute)}:${pad(civil.second)}.${pad(civil.millisecond, 3)}`;
}

// ICU reports CLDR's canonical spelling, which keeps several names IANA has
// renamed. Those renames are mapped back to the IANA canonical ID; a link that
// ICU already resolves (Canada/Eastern -> America/Toronto) needs no entry.
const CLDR_TO_IANA: Readonly<Record<string, string>> = Object.freeze({
  UTC: 'Etc/UTC',
  'Africa/Asmera': 'Africa/Asmara',
  'America/Buenos_Aires': 'America/Argentina/Buenos_Aires',
  'America/Catamarca': 'America/Argentina/Catamarca',
  'America/Cordoba': 'America/Argentina/Cordoba',
  'America/Jujuy': 'America/Argentina/Jujuy',
  'America/Mendoza': 'America/Argentina/Mendoza',
  'America/Godthab': 'America/Nuuk',
  'America/Indianapolis': 'America/Indiana/Indianapolis',
  'America/Louisville': 'America/Kentucky/Louisville',
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Rangoon': 'Asia/Yangon',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Atlantic/Faeroe': 'Atlantic/Faroe',
  'Europe/Kiev': 'Europe/Kyiv',
  'Pacific/Enderbury': 'Pacific/Kanton',
  'Pacific/Ponape': 'Pacific/Pohnpei',
  'Pacific/Truk': 'Pacific/Chuuk',
});

/** The canonical IANA ID, or null for an unknown name or a fixed-offset ID. */
export function canonicalZone(name: string): string | null {
  if (/^Etc\/GMT[+-]\d{1,2}$/u.test(name)) return null;
  let resolved: string;
  try {
    resolved = new Intl.DateTimeFormat('en-US', {
      timeZone: name,
    }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
  const canonical = CLDR_TO_IANA[resolved] ?? resolved;
  if (canonical.startsWith('Etc/') && canonical !== 'Etc/UTC') return null;
  if (!canonical.includes('/')) return null;
  return canonical;
}

/** The tz database version of this process, recorded with each capture. */
export function processTzdbVersion(): string {
  const versions = (
    globalThis as { process?: { versions?: Record<string, string> } }
  ).process?.versions;
  const version = versions?.tz;
  if (!version) throw new Error('The time-zone database version is unknown.');
  return version;
}

const offsetFormats = new Map<string, Intl.DateTimeFormat>();
/** The zone's UTC offset, in seconds, at an instant. */
export function zoneOffsetSeconds(zone: string, instantMs: number): number {
  let format = offsetFormats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      timeZoneName: 'longOffset',
    });
    offsetFormats.set(zone, format);
  }
  const name =
    format
      .formatToParts(new Date(instantMs))
      .find((part) => part.type === 'timeZoneName')?.value ?? '';
  if (name === 'GMT') return 0;
  const match = /^GMT([+-])(\d{2}):(\d{2})(?::(\d{2}))?$/u.exec(name);
  if (!match) throw new Error(`Unrecognized offset ${name} for ${zone}`);
  const seconds =
    Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? '0');
  return match[1] === '-' ? -seconds : seconds;
}

/** SUPPLIER-CREDIT-1: an instant as a person in the zone would have typed it,
 * with the offset that tells an hour that happens twice apart. */
export function dateTimeWriteAt(instant: string, zone: string): DateTimeWrite {
  const ms = Date.parse(instant);
  const offsetSeconds = zoneOffsetSeconds(zone, ms);
  return {
    schemaVersion: DATE_TIME_VALUE_VERSION,
    civil: new Date(ms + offsetSeconds * 1000).toISOString().slice(0, -1),
    offsetSeconds,
  };
}

/** Every instant whose civil time in the zone is exactly `civil`. */
/**
 * X7 fix round (F3): the milliseconds of a UTC wall clock, `Date.UTC`'s
 * arguments (month 0-11), for EVERY year. `Date.UTC` reads a year 0-99 as
 * 1900-1999, so year 0099 would rebuild as 1999; `setUTCFullYear` does not.
 */
export function utcWallMs(
  year: number,
  monthIndex: number,
  day = 1,
  hour = 0,
  minute = 0,
  second = 0,
  millisecond = 0,
): number {
  const date = new Date(0);
  date.setUTCFullYear(year, monthIndex, day);
  date.setUTCHours(hour, minute, second, millisecond);
  return date.getTime();
}

export function civilCandidates(
  civil: CivilDateTime,
  zone: string,
): { instantMs: number; offsetSeconds: number }[] {
  const local = utcWallMs(
    civil.year,
    civil.month - 1,
    civil.day,
    civil.hour,
    civil.minute,
    civil.second,
    civil.millisecond,
  );
  const day = 86_400_000;
  const offsets = new Set(
    [local - day, local, local + day].map((probe) =>
      zoneOffsetSeconds(zone, probe),
    ),
  );
  return [...offsets]
    .map((offsetSeconds) => ({
      instantMs: local - offsetSeconds * 1000,
      offsetSeconds,
    }))
    .filter(
      (candidate) =>
        zoneOffsetSeconds(zone, candidate.instantMs) ===
        candidate.offsetSeconds,
    )
    .sort((left, right) => left.instantMs - right.instantMs);
}

/**
 * Typed entry. A civil time in a DST gap is refused with the input preserved;
 * a repeated civil time needs one of its offsets; a supplied offset must be
 * valid for the civil time in that zone.
 */
export function resolveTypedEntry(
  civilInput: string,
  zone: string,
  offsetSeconds?: number,
):
  | {
      readonly status: 'resolved';
      readonly civil: string;
      readonly instant: string;
      readonly offsetSeconds: number;
    }
  | ({ readonly status: 'refused' } & DateTimeEntryRefusal) {
  const civil = parseCivil(civilInput);
  if ('code' in civil) return { status: 'refused', ...civil };
  const candidates = civilCandidates(civil, zone);
  const offsets = candidates.map((candidate) => candidate.offsetSeconds);
  if (candidates.length === 0)
    return {
      status: 'refused',
      code: 'DATE_TIME_NONEXISTENT',
      message: `${civilInput} does not occur in ${zone}; the clocks skip that time.`,
      civil: civilInput,
      zone,
    };
  const chosen =
    offsetSeconds === undefined
      ? candidates.length === 1
        ? candidates[0]
        : undefined
      : candidates.find(
          (candidate) => candidate.offsetSeconds === offsetSeconds,
        );
  if (!chosen && offsetSeconds === undefined)
    return {
      status: 'refused',
      code: 'DATE_TIME_AMBIGUOUS',
      message: `${civilInput} happens twice in ${zone}; choose ${offsets.map(offsetLabel).join(' or ')}.`,
      civil: civilInput,
      zone,
      offsets,
    };
  if (!chosen)
    return {
      status: 'refused',
      code: 'DATE_TIME_OFFSET_INVALID',
      message: `${offsetLabel(offsetSeconds!)} is not an offset of ${zone} at ${civilInput}.`,
      civil: civilInput,
      zone,
      offsets,
    };
  return {
    status: 'resolved',
    civil: civilText(civil),
    instant: new Date(chosen.instantMs).toISOString(),
    offsetSeconds: chosen.offsetSeconds,
  };
}

/** `UTC−05:00`, with the minus sign U+2212. */
export function offsetLabel(offsetSeconds: number): string {
  const sign = offsetSeconds < 0 ? '−' : '+';
  const magnitude = Math.abs(offsetSeconds);
  const hours = String(Math.floor(magnitude / 3600)).padStart(2, '0');
  const minutes = String(Math.floor((magnitude % 3600) / 60)).padStart(2, '0');
  return `UTC${sign}${hours}:${minutes}`;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/**
 * Record-zone display: the captured civil value with its offset and IANA name.
 * Pure string work over the capture, so no process, session or template zone
 * can move it. Every reader without an explicit viewer switch uses it.
 */
export function formatRecordZone(value: SavedDateTime): string {
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})\.(\d{3})$/u.exec(
      value.civil,
    );
  if (!match) throw new Error('A saved civil value is malformed.');
  const [, year, month, day, hour, minute, second, millisecond] = match;
  const time =
    millisecond !== '000'
      ? `${hour}:${minute}:${second}.${millisecond}`
      : second !== '00'
        ? `${hour}:${minute}:${second}`
        : `${hour}:${minute}`;
  return `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}, ${time} ${offsetLabel(value.offsetSeconds)} ${value.zone}`;
}

/** A date-only (calendar date) value printed as its civil date, unconverted. */
export function formatCivilDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(isoDate);
  if (!match) throw new Error('A civil date is malformed.');
  return `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

export interface DateTimeRefusal {
  readonly subjectId: string;
  readonly path: string;
  readonly message: string;
}
type Json = Record<string, unknown>;

// Positions where the logical field is admitted: the field itself, its
// declaration, the governed read (selection), entry (form, header editor),
// display (record composition, list column, layouts) and the message anchor of
// a presence rule. Everything else is a consumer v1 refuses.
const ADMITTED = new Set([
  'surfaces.recordImport.fields.fieldId',
  'fields.fieldId',
  'dateTimeFields.fieldId',
  'operations.custody.effectiveFieldId',
  'operations.custody.event.dateFieldId',
  // ADR-0050: these positions enter a whole typed value on the moved record.
  'stateMachines.transitions.argumentFields.targetId',
  'stateMachines.transitions.approval.argumentFields.targetId',
  // CHANGE-ACT: whether such a value is there at all, never when it is.
  'stateMachines.transitions.conditions.fieldId',
  'documentTemplateRevisions.layout.fieldId',
  'documentTemplateRevisions.layout.columns.fieldId',
  // PAPERS-LINKED-1: a linked record's own date-time, printed or ordered by.
  'documentTemplateRevisions.layout.lines.columns.fieldId',
  'documentTemplateRevisions.layout.lines.order.fieldId',
  'documentTemplateRevisions.layout.order.fieldId',
  // CONTRACT-DRAFT-1: a customer link names every field its document prints
  // (the compiler requires exactly those), so it may name a printed date-time.
  'customerLinks.purpose.disclosedFieldIds',
  'queries.selections.field.targetId',
  'surfaces.form.fields.fieldId',
  'surfaces.documentEditor.headerFields.fieldId',
  // LINE-ROWS-1 (G7): a line row's own date-time, entered with its line and
  // shown in its header page's line table.
  'surfaces.documentEditor.lineFields.fieldId',
  'surfaces.composition.fields.field',
  // BOOKING-EDGES-1: a Hold's hours start from the record's two instants.
  'surfaces.composition.actions.inputs.periodFrom.start',
  'surfaces.composition.actions.inputs.periodFrom.end',
  'surfaces.composition.actions.inputs.periodOf.record.start',
  'surfaces.composition.actions.inputs.periodOf.record.end',
  'surfaces.composition.children.columns.field',
  'surfaces.composition.children.sort.fieldId',
  'surfaces.list.columns.field',
  'surfaces.calendar.body.facts.fieldId',
  'surfaces.calendar.body.title.fieldId',
  // SHOP-PLAN-3: a work plan reads the stored UTC instant from which the time
  // after done work is counted; its binder asks for this type of field.
  'surfaces.calendarResourceRows.body.sources.passing.sinceFieldId',
  'formulaRules.fieldAnchors',
  // G1: an engine role that reads an instant reads the logical value's stored
  // UTC instant (and checks its captured zone) through the engine-role
  // resolver: billing's agreed service start and end and a period meter's
  // reading instants. Other billing positions (a customer, a currency, a
  // quantity, a reading) stay refused.
  'billingPlans.bindings.agreedInterval.startFieldId',
  'billingPlans.bindings.agreedInterval.endFieldId',
  'billingPlans.bindings.arrearsSource.openingInstantFieldId',
  'billingPlans.bindings.arrearsSource.closingInstantFieldId',
  // ADR-0087 "Workflow schedule anchor": a scheduledOnField trigger reads the
  // stored UTC instant; a civil-day offset keeps the wall time in the
  // company's business-calendar zone (X4-DATE-TRIGGERS).
  'workflows.trigger.fieldId',
  // SUPPLIER-CREDIT-1: a Raise enters the moment it is pressed, a whole value.
  'documentGenerations.target.stampFieldIds',
  // RECORD-FOLLOWS-2: a button copies the wall time it was typed as, or its
  // day, and a record follows it so; their binders check both ends by type.
  'documentGenerations.target.header.from',
  'documentGenerations.target.header.to',
  // OUTSIDE-1-A5: and so do the lines of each list that goes along.
  'documentGenerations.target.lines.map.from',
  'documentGenerations.target.lines.map.to',
  'documentGenerations.target.moreLines.map.from',
  'documentGenerations.target.moreLines.map.to',
  'recordFollowers.date.from',
  'recordFollowers.date.to',
  // BILL-FIRST-1: a step sets it from a day of the pressed record, as a whole
  // typed value; its own rule checks both ends by type (`copiedDayProblem`).
  'stateMachines.transitions.linkedSteps.setField.fieldId',
  // MADE-UNIT-1: a finished piece's record takes the civil day of the saved
  // capture; `openedRecordProblem` admits it into a date and nothing else.
  'operations.opens.header.from',
  // COPY-RECORD-1: a copy hands the whole value on to the same field of a new
  // record of the type; the create checks it as one that was typed.
  'recordCopies.along',
  // OUTSIDE-1-C1: the reader for people outside gives the hour of the place
  // where it was entered, on a record, on a line and through a link.
  'outsideViews.parts.fieldId',
  'outsideViews.parts.parts.fieldId',
  // OUTSIDE-1-C3: and orders by it, by that same hour.
  'outsideViews.order.fieldId',
]);

const CONSUMERS: readonly (readonly [string, string])[] = [
  ['surfaces.list.filters', 'list filter'],
  ['surfaces.list.views.filters', 'saved view filter'],
  ['surfaces.list.views.before', 'list view date condition'],
  ['surfaces.list.figures', 'list figure'],
  ['surfaces.list.searchChildren', 'search'],
  ['surfaces.launcher.metrics', 'metric card'],
  ['queries.listSumFields', 'metric card'],
  ['queries.aggregate', 'metric card'],
  ['queries.resolveMatchKeys', 'search'],
  ['queries.filter', 'filter'],
  ['calculatedDisplayFields', 'calculated operand'],
  ['workflows', 'workflow condition'],
];

function consumerFor(path: string): string {
  return (
    CONSUMERS.find(([prefix]) => path.startsWith(prefix))?.[1] ??
    `consumer ${path}`
  );
}

/**
 * The first consumer of an active logical dateTime field that v1 does not
 * admit, by logical type, before any backing scalar is inspected. Normalization
 * and the compiler both call it, so every channel and forged bytes refuse alike.
 */
export function dateTimeConsumerRefusal(
  def: Record<string, unknown>,
  ids: ReadonlySet<string>,
): DateTimeRefusal | null {
  let found: DateTimeRefusal | null = null;
  const walk = (value: unknown, keys: string[], ancestors: Json[]) => {
    if (found) return;
    if (typeof value === 'string') {
      if (!ids.has(value)) return;
      const path = keys.join('.');
      if (ADMITTED.has(path) || path.startsWith('surfaces.layouts.')) return;
      // Fresh receipts read the stored UTC instant of the confirmed
      // header. No other stock role or older operation gains a consumer.
      if (
        path === 'operations.documentPosting.roles.effectiveAt' &&
        (((ancestors.at(-2)?.bindingVersion === 'documentStock/v4' ||
          ancestors.at(-2)?.bindingVersion === 'documentStock/v5' ||
          ancestors.at(-2)?.bindingVersion === 'documentStock/v9') &&
          ancestors.at(-2)?.effect === 'receive') ||
          // SUPPLIER-CREDIT-1: goods sent back leave at the confirmed instant.
          ancestors.at(-2)?.bindingVersion === 'documentStock/v8')
      )
        return;
      if (
        path === 'surfaces.calendar.body.sources.fieldId' &&
        ancestors.at(-1)?.kind === 'typedPoint'
      )
        return;
      // X7: a stored derived value reads a date-time through a duration or
      // a shift, or is one; its binder types every position by logical type
      // (bindLineTotals) and refuses a number position.
      if (path.startsWith('derivedDecimals.')) return;
      // SMART-LIST-1: a condition compares the day it falls on for the company.
      if (path.startsWith('surfaces.list.views.conditions.')) return;
      // OUTSIDE-1-A3: "valid until" compares the days, as such a condition does.
      if (ancestors.at(-2)?.kind === 'linkedHas') return;
      // ROUTES-3: a place plan reads the instant; its binder asks that these
      // four are moments, and nothing else of it may name one.
      if (/^placePlans\.(?:from|until|leaves|back)FieldId$/u.test(path)) return;
      // LINK-START-1: a moment starts as the same kind of moment of a linked
      // record; its binder asks that both keep time the same way.
      if (
        /^resolvedValues\.(?:(?:next|otherwise)\.fieldId|fieldId|sourceFieldId)$/u.test(
          path,
        ) &&
        ancestors.some((node) => node.kind === 'start')
      )
        return;
      if (path.startsWith('formulaRules.')) {
        const operand = ancestors.findLast(
          (node) => node.kind === 'field' || node.kind === 'path',
        );
        const owner = ancestors.findLast(
          (node) => node.kind === 'required' || node.kind === 'comparison',
        );
        // Presence on the whole value is admitted; everything else is a gap.
        if (
          owner?.kind === 'required' &&
          operand?.kind === 'field' &&
          operand.select === 'value'
        )
          return;
        // X7: one date-time field compared with another, by instant.
        const side = (node: unknown) =>
          node !== null &&
          typeof node === 'object' &&
          (node as Json).kind === 'field' &&
          (node as Json).select === 'value' &&
          ids.has(String((node as Json).fieldId));
        if (
          owner?.kind === 'comparison' &&
          operand?.kind === 'field' &&
          side(owner.left) &&
          side(owner.right)
        )
          return;
        const position =
          operand?.select === 'textLength'
            ? 'maximum length'
            : operand?.kind === 'path'
              ? 'to-one comparison operand'
              : owner?.kind === 'comparison'
                ? 'comparison operand'
                : 'rule operand';
        found = {
          subjectId: value,
          path: '$.formulaRules',
          message: `dateTime field ${value} cannot be a ${position}; comparing date-time values is a capability gap.`,
        };
        return;
      }
      found = {
        subjectId: value,
        path: `$.${keys[0] ?? ''}`,
        message: `dateTime field ${value} cannot be used as a ${consumerFor(path)}; that is a capability gap for the dateTime type.`,
      };
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value) walk(item, keys, ancestors);
      return;
    }
    if (value && typeof value === 'object') {
      const node = value as Json;
      // One key and ancestor stack, pushed and popped around each child,
      // rather than two fresh copies per node visited.
      ancestors.push(node);
      for (const [key, child] of Object.entries(node)) {
        if (
          key === 'calendar' &&
          keys.length === 1 &&
          keys[0] === 'surfaces' &&
          node.lifecycle === 'retired'
        )
          continue;
        keys.push(key);
        walk(child, keys, ancestors);
        keys.pop();
      }
      ancestors.pop();
    }
  };
  walk(def, [], []);
  return found;
}
