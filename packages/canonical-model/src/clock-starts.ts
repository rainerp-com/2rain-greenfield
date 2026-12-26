import { lineParent } from './block-host.js';
import { docgenLineNumberFieldId } from './document-generation.js';
import {
  dayClockEntities,
  TimeClockOperationBinding,
  type TimeClockClockBinding,
  type TimeClockProblem,
} from './time-clock.js';

/**
 * CLOCKS-1: two choices about how a clock starts, each in the binding of the
 * Clock in it is about, so an application without them is what it was.
 *
 * - The day starts with the first clock on a job (`startsWithJob`, and
 *   `jobAtEnd` on End the day).
 * - A person names work that is not written down yet (`named`).
 *
 * Both make a record by its type's own create, as the person who presses and
 * with that person's rights, in the one commit of the clock.
 */

/** Operation family: an older runtime would start the job's clock alone. */
export const CLOCK_START_OPERATION_READER = 256;

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null | undefined)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');
const labelOf = (definition: unknown, entityId: string) =>
  String(
    rows(definition, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** Every active Clock in and Clock out, with its operation. One that is not
 * whole is passed over: the check of the time blocks refuses it by name. */
export const clockOperations = (
  definition: unknown,
): readonly {
  readonly operationId: string;
  readonly clock: TimeClockClockBinding;
}[] =>
  rows(definition, 'operations').flatMap((operation) => {
    if (operation.timeClock === undefined || !active(operation)) return [];
    const { data } = TimeClockOperationBinding.safeParse(operation.timeClock);
    return data?.operation === 'clockIn' || data?.operation === 'clockOut'
      ? [{ operationId: String(operation.operationId), clock: data }]
      : [];
  });

/** The Clock in of the day that starts with the first job, if any. */
export const dayStartOf = (definition: unknown) =>
  clockOperations(definition).find(({ clock }) => clock.startsWithJob);

/** Whether any operation carries one of the choices, retired ones too. */
export const hasClockStarts = (definition: unknown): boolean =>
  rows(definition, 'operations').some((operation) => {
    const clock = operation.timeClock as Json | undefined;
    return (
      clock?.named !== undefined ||
      clock?.startsWithJob !== undefined ||
      clock?.jobAtEnd !== undefined
    );
  });

export interface ClockStartHost {
  readonly entityId: string;
  readonly label: string;
  /** `day`: it starts with the first clock on a job. `work`: its records may
   * be named by whoever clocks in on what they belong to. */
  readonly sort: 'day' | 'work';
  readonly createOperationId: string;
  /** The text fields that can take the words, the required ones first. */
  readonly fields: readonly { readonly id: string; readonly label: string }[];
  /** `work`: the link to the record it belongs to, and that type. */
  readonly parent?: {
    readonly relationId: string;
    readonly entityId: string;
    readonly label: string;
  };
}

/** The one link by which records of a type belong to another record: the line
 * of its table, or the only required link to a type with companies. */
function belongsTo(definition: unknown, entityId: string) {
  const line = lineParent(definition as never, entityId)?.entityId;
  const links = rows(definition, 'relations').filter(
    (r) =>
      active(r) &&
      r.cardinality === 'manyToOne' &&
      target(r.sourceEntity) === entityId &&
      (line
        ? r.ownership === 'parentScopedChild'
        : r.required === true &&
          rows(definition, 'entities').some(
            (e) =>
              e.entityId === target(r.targetEntity) &&
              e.companyOwnership === 'entityOwned',
          )),
  );
  const [link] = links;
  return links.length === 1 && link && target(link.targetEntity) !== entityId
    ? {
        relationId: String(link.relationId),
        entityId: target(link.targetEntity),
      }
    : null;
}

/** The fields and links a person must fill in on a new record: not what the
 * server writes (a number, a stage, a figure) nor what has a default. */
function owedOn(definition: unknown, entityId: string): readonly string[] {
  const written = new Set(
    [
      ...['derivedDecimals', 'rollups', 'derivedTotals'].flatMap((key) =>
        rows(definition, key),
      ),
      ...rows(definition, 'stateMachines').map(
        (machine) => (machine.stateField ?? {}) as Json,
      ),
    ].map((row) => String(row.fieldId ?? row.targetId)),
  );
  return [
    ...rows(definition, 'fields')
      .filter(
        (f) =>
          active(f) &&
          target(f.entity) === entityId &&
          f.presence === 'required' &&
          f.numbering === undefined &&
          f.defaultValue === undefined &&
          !written.has(String(f.fieldId)),
      )
      .map((f) => String(f.fieldId)),
    ...rows(definition, 'relations')
      .filter(
        (r) =>
          active(r) &&
          target(r.sourceEntity) === entityId &&
          r.required === true,
      )
      .map((r) => String(r.relationId)),
  ];
}

/** Where one of the two choices can be made, and with which fields. */
export function clockStartHosts(definition: unknown): ClockStartHost[] {
  const days = dayClockEntities(definition);
  const clocks = clockOperations(definition).filter(
    ({ clock }) => clock.operation === 'clockIn',
  );
  const onJobs = clocks.some(({ clock }) => !days.has(clock.entityId));
  return clocks.flatMap(({ clock: { entityId } }): ClockStartHost[] => {
    const day = days.has(entityId);
    const parent = day ? null : belongsTo(definition, entityId);
    const create = rows(definition, 'operations').filter(
      (op) =>
        active(op) &&
        (op.effect as Json).kind === 'createRecordEffect' &&
        target((op.effect as Json).entity) === entityId &&
        op.confirmation !== 'humanRequired',
    );
    if (day ? !onJobs : !parent) return [];
    if (create.length !== 1) return [];
    const label = labelOf(definition, entityId);
    const texts = rows(definition, 'fields').filter(
      (f) =>
        active(f) &&
        target(f.entity) === entityId &&
        (f.fieldType as Json | undefined)?.kind === 'textFieldType' &&
        // One that numbers itself takes no words.
        f.numbering === undefined &&
        f.fieldId !== docgenLineNumberFieldId(entityId),
    );
    // What nobody is asked for when the clock starts must not be owed.
    const fits = texts.filter((field) => {
      const given = new Set([
        String(field.fieldId),
        docgenLineNumberFieldId(entityId),
        ...(parent ? [parent.relationId] : []),
      ]);
      return !owedOn(definition, entityId).some((id) => !given.has(id));
    });
    if (!fits.length) return [];
    return [
      {
        entityId,
        label,
        sort: day ? 'day' : 'work',
        createOperationId: String(create[0]!.operationId),
        fields: fits
          .toSorted(
            (a, b) =>
              Number(b.presence === 'required') -
              Number(a.presence === 'required'),
          )
          .map((f) => ({ id: String(f.fieldId), label: String(f.label) })),
        ...(parent && {
          parent: { ...parent, label: labelOf(definition, parent.entityId) },
        }),
      },
    ];
  });
}

/** What prices a named record with nobody pricing it: a value that starts from
 * the record it belongs to, or is fixed. Null when it stays without a price. */
export function selfPricedBy(
  definition: unknown,
  entityId: string,
  relationId: string,
): string | null {
  const rule = rows(definition, 'resolvedValues').find((one) => {
    const otherwise = one.otherwise as Json | undefined;
    const field = rows(definition, 'fields').find(
      (f) => f.fieldId === one.fieldId,
    );
    const kind = (field?.fieldType as Json | undefined)?.kind;
    return (
      active(one) &&
      one.entityId === entityId &&
      one.kind === 'start' &&
      (kind === 'moneyFieldType' || kind === 'exactDecimalFieldType') &&
      (one.relationId === relationId ||
        otherwise?.relationId === relationId ||
        otherwise?.kind === 'fixed')
    );
  });
  return rule
    ? String(
        rows(definition, 'fields').find((f) => f.fieldId === rule.fieldId)
          ?.label ?? rule.fieldId,
      )
    : null;
}

export const CLOCK_START_SENTENCES = {
  day: 'The day can start with the first clock on a job only on a record type that clocks the whole day, once people clock on jobs, with one text field that takes the person and the day and nothing else that must be filled in.',
  one: 'Only one record type can be the day that starts with the first clock on a job.',
  work: (label: string) =>
    `A person can name a ${label} while clocking in only where its records belong to one other record and need nothing but one text.`,
  priced: (label: string, field: string) =>
    `“${field}” of ${label} fills itself in, so a ${label} somebody only named would be charged with nobody pricing it. Take that starting value off first, or leave this choice out.`,
} as const;

/** The compiler's check of both choices; null when all hold. */
export function clockStartProblem(
  definition: unknown,
): TimeClockProblem | null {
  if (!hasClockStarts(definition)) return null;
  const clocks = clockOperations(definition);
  const hosts = clockStartHosts(definition);
  const days = clocks.filter(({ clock }) => clock.startsWithJob);
  const fail = (subject: string, rule: string) => ({ subject, rule });
  if (days.length > 1)
    return fail(days[1]!.operationId, CLOCK_START_SENTENCES.one);
  for (const { operationId, clock } of clocks) {
    const host = hosts.find((one) => one.entityId === clock.entityId);
    const { named, startsWithJob, jobAtEnd } = clock;
    const dayRule = clocks.some(
      (one) =>
        one.clock.blockId === clock.blockId &&
        one.clock.startsWithJob !== undefined,
    );
    if (
      (startsWithJob && clock.operation !== 'clockIn') ||
      (jobAtEnd !== undefined) !==
        (dayRule && clock.operation === 'clockOut') ||
      (startsWithJob &&
        (host?.sort !== 'day' ||
          host.createOperationId !== startsWithJob.createOperationId ||
          !host.fields.some((f) => f.id === startsWithJob.nameFieldId)))
    )
      return fail(operationId, CLOCK_START_SENTENCES.day);
    if (!named) continue;
    if (
      clock.operation !== 'clockIn' ||
      host?.sort !== 'work' ||
      host.parent!.relationId !== named.relationId ||
      host.parent!.entityId !== named.parentEntityId ||
      host.createOperationId !== named.createOperationId ||
      !host.fields.some((f) => f.id === named.textFieldId)
    )
      return fail(
        operationId,
        CLOCK_START_SENTENCES.work(labelOf(definition, clock.entityId)),
      );
    const priced = selfPricedBy(definition, clock.entityId, named.relationId);
    if (priced !== null)
      return fail(
        operationId,
        CLOCK_START_SENTENCES.priced(host.label, priced),
      );
  }
  return null;
}
