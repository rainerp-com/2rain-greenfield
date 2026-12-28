import { createHash } from 'node:crypto';

import { sourceTitleFieldId } from './due-again-title.js';
import { slug } from './record-field.js';
import type { DueRule, MeterReading } from './due-again-schema.js';

export * from './due-again-schema.js';
export * from './due-again-answer.js';
export { toTell } from './due-again-title.js';

/**
 * SERVICE-DUE-1: a runtime below this rung would store a lower reading
 * without a word and raise a second follow-up while the first is open, so a
 * release that declares either block asks for it. Provisional; renumbered at
 * integration.
 */
export const DUE_AGAIN_OPERATION_READER = 179;

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const value = (def as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const ref = (value: unknown): string =>
  String((value as { targetId?: unknown } | null)?.targetId ?? '');
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export const meterReadingsOf = (def: unknown) =>
  rows(def, 'meterReadings') as unknown as readonly MeterReading[];
export const dueRulesOf = (def: unknown) =>
  rows(def, 'dueRules') as unknown as readonly DueRule[];
export const declaresDueAgain = (def: unknown): boolean =>
  meterReadingsOf(def).length > 0 || dueRulesOf(def).length > 0;

/** A reading's source, with what the runtime needs to read it. */
export interface BoundMeterReading extends MeterReading {
  readonly label: string;
  /** The record type that has the meter. */
  readonly ownerEntityId: string;
  /** The ordinary list a person must be allowed to open to see its values. */
  readonly listQueryId: string;
  readonly readingLabel: string;
  readonly dayLabel: string;
  readonly reasonLabel: string;
  readonly newMeterLabel?: string;
}
export interface BoundDueRule extends Omit<DueRule, 'time' | 'use' | 'start'> {
  /** The parts that are read from a field, with the field's own name. */
  readonly time?:
    | (NonNullable<DueRule['time']> & { readonly countLabel?: string })
    | undefined;
  readonly use?:
    | (NonNullable<DueRule['use']> & { readonly amountLabel?: string })
    | undefined;
  readonly start?:
    | (NonNullable<DueRule['start']> & {
        readonly dayLabel?: string;
        readonly readingLabel?: string;
      })
    | undefined;
  readonly entityLabel: string;
  readonly titleFieldId: string;
  readonly listQueryId: string;
  /** The record it is about, when it names one; it then has the meter. */
  readonly about?: {
    readonly entityId: string;
    readonly label: string;
    readonly titleFieldId: string;
    readonly listQueryId: string;
  };
  readonly followUp: {
    readonly entityId: string;
    readonly label: string;
    readonly titleFieldId: string;
    readonly listQueryId: string;
    readonly stateFieldId: string;
    /** Neither done, nor cancelled, nor at an end: still to be finished. */
    readonly openStateIds: readonly string[];
    readonly readingFieldId?: string;
    /** The buttons that create it from the record that is due. */
    readonly operationIds: readonly string[];
  };
}
export interface DueAgainBinding {
  readonly readings: readonly BoundMeterReading[];
  readonly rules: readonly BoundDueRule[];
}

/** A plain sentence, with the block and the row it is about. */
export class DueAgainRefusal extends Error {
  constructor(
    message: string,
    readonly block: 'meterReadings' | 'dueRules',
    readonly subject: string,
  ) {
    super(message);
  }
}

const NUMBERS = ['integerFieldType', 'exactDecimalFieldType'];

/**
 * The one check and resolution of both blocks. Customize apply and the
 * compiler call it, so a design is refused in the same words wherever it is
 * written; the projection carries the resolved result.
 */
export function bindDueAgain(def: unknown): DueAgainBinding {
  const entities = rows(def, 'entities');
  const relations = rows(def, 'relations');
  const fields = rows(def, 'fields');
  const entityLabel = (id: string) =>
    String(entities.find((e) => e.entityId === id)?.label ?? id);
  const isLine = (id: string) =>
    relations.some(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        ref(r.sourceEntity) === id,
    );
  const header = (id: string) => {
    const entity = entities.find((e) => e.entityId === id);
    return (
      active(entity) && entity.companyOwnership === 'entityOwned' && !isLine(id)
    );
  };
  const field = (id: string, owner: string, kinds: readonly string[]) => {
    const found = fields.find(
      (f) => f.fieldId === id && active(f) && ref(f.entity) === owner,
    );
    return found && kinds.includes(String((found.fieldType as Row).kind))
      ? found
      : undefined;
  };
  const link = (id: string, from: string) => {
    const found = relations.find(
      (r) =>
        r.relationId === id &&
        active(r) &&
        r.cardinality === 'manyToOne' &&
        r.ownership !== 'parentScopedChild' &&
        ref(r.sourceEntity) === from,
    );
    return found && ref(found.targetEntity);
  };
  const list = (entityId: string) => {
    const lists = rows(def, 'queries').filter(
      (q) =>
        active(q) &&
        q.queryType === 'list' &&
        q.tier === 'q0' &&
        !q.readModel &&
        ref(q.sourceEntity) === entityId &&
        (q.legalEntityScope as Row | undefined)?.cardinality === 'exactlyOne',
    );
    // The type's own list of everything, not a narrower one beside it.
    const own = entityId.replace(':entity.', ':query.') + '_list';
    const found = lists.find((q) => q.queryId === own) ?? lists[0];
    return found && String(found.queryId);
  };
  const seen = new Set<string>();

  const readings = meterReadingsOf(def).map((reading): BoundMeterReading => {
    const no = (message: string): never => {
      throw new DueAgainRefusal(message, 'meterReadings', reading.id);
    };
    const type = entityLabel(reading.entityId);
    if (seen.has(reading.id))
      no(`${type} already records a reading of ${reading.meter}.`);
    seen.add(reading.id);
    const listQueryId = list(reading.entityId);
    if (!header(reading.entityId) || !listQueryId)
      return no(
        'A reading is on a record type that belongs to a company and has its own list, not on a line.',
      );
    const ownerEntityId = link(reading.relationId, reading.entityId);
    if (!ownerEntityId || !header(ownerEntityId))
      return no(
        `Choose the link from ${type} to the record that has the meter; that record belongs to a company.`,
      );
    const day = field(reading.dayFieldId, reading.entityId, ['dateFieldType']);
    const value = field(reading.readingFieldId, reading.entityId, NUMBERS);
    const reason = field(reading.reasonFieldId, reading.entityId, [
      'textFieldType',
    ]);
    if (!day) return no(`Choose the date on ${type} the reading was taken.`);
    if (!value) return no(`Choose the number on ${type} that is the reading.`);
    if (!reason)
      return no(
        `Choose the text on ${type} where a person says why a reading is lower.`,
      );
    const fresh =
      reading.newMeterFieldId === undefined
        ? undefined
        : field(reading.newMeterFieldId, reading.entityId, [
            'booleanFieldType',
          ]);
    if (reading.newMeterFieldId !== undefined && !fresh)
      return no(`Choose a yes/no on ${type} that says the meter is new.`);
    return {
      ...reading,
      label: type,
      ownerEntityId,
      listQueryId,
      readingLabel: String(value.label),
      dayLabel: String(day.label),
      reasonLabel: String(reason.label),
      ...(fresh && { newMeterLabel: String(fresh.label) }),
    };
  });
  // Two numbers of one type, or two links, may not claim the same meter: one
  // record is one reading.
  for (const [at, reading] of readings.entries())
    if (
      readings.some(
        (other, k) =>
          k < at &&
          other.entityId === reading.entityId &&
          (other.readingFieldId === reading.readingFieldId ||
            (sameMeter(other.meter, reading.meter) &&
              other.ownerEntityId === reading.ownerEntityId)),
      )
    )
      throw new DueAgainRefusal(
        `${reading.label} already records a reading of ${reading.meter}.`,
        'meterReadings',
        reading.id,
      );

  const rules = dueRulesOf(def).map((rule): BoundDueRule => {
    const no = (message: string): never => {
      throw new DueAgainRefusal(message, 'dueRules', rule.id);
    };
    const type = entityLabel(rule.entityId);
    if (seen.has(rule.id)) no(`${type} already has “${rule.label}”.`);
    seen.add(rule.id);
    const listQueryId = list(rule.entityId);
    const titleFieldId = sourceTitleFieldId(fields, rule.entityId);
    if (!header(rule.entityId) || !listQueryId || !titleFieldId)
      return no(
        'What is due again is a record type that belongs to a company, has a name and its own list, and is not a line.',
      );
    if (
      rule.time?.countFieldId !== undefined &&
      !field(rule.time.countFieldId, rule.entityId, ['integerFieldType'])
    )
      no(`Choose a whole number on ${type} for how many days or months.`);
    if (
      rule.start &&
      !field(rule.start.dayFieldId, rule.entityId, ['dateFieldType'])
    )
      no(`Choose the date on ${type} it was last done.`);
    // The record that does it.
    const relation = relations.find(
      (r) => r.relationId === rule.done.relationId,
    );
    const followUpId = active(relation) ? ref(relation.sourceEntity) : '';
    const followUpList = list(followUpId);
    const followUpTitle = sourceTitleFieldId(fields, followUpId);
    const followUpLabel = entityLabel(followUpId);
    if (
      !header(followUpId) ||
      followUpId === rule.entityId ||
      link(rule.done.relationId, followUpId) !== rule.entityId ||
      !followUpList ||
      !followUpTitle
    )
      return no(
        `Choose the record type that does it: one with its own link to ${type}.`,
      );
    if (!field(rule.done.dayFieldId, followUpId, ['dateFieldType']))
      no(`Choose the date on ${followUpLabel} it was done.`);
    const machine = rows(def, 'stateMachines').find(
      (m) => active(m) && ref(m.entity) === followUpId,
    );
    const states = ((machine?.states ?? []) as readonly Row[]).map((s) =>
      String(s.stateId),
    );
    if (
      !machine ||
      rule.done.stateIds.some((s) => !states.includes(s)) ||
      new Set(rule.done.stateIds).size !== rule.done.stateIds.length ||
      rule.done.stateIds.includes(ref(machine.initialState))
    )
      return no(
        `Choose the stages of ${followUpLabel} that mean it is done; a new one is not done.`,
      );
    const moves = (machine.transitions as readonly Row[]).filter(active);
    const leaves = new Set(moves.map((t) => ref(t.fromState)));
    // A stage only cancelling moves reach is cancelled, also when it can be
    // opened again: work that is not going ahead holds nothing up.
    const cancelled = (state: string) => {
      const into = moves.filter((t) => ref(t.toState) === state);
      return into.length > 0 && into.every((t) => t.meaning === 'cancels');
    };
    let about: BoundDueRule['about'];
    if (rule.aboutRelationId !== undefined) {
      const entityId = link(rule.aboutRelationId, rule.entityId);
      const aboutList = entityId && list(entityId);
      const aboutTitle = entityId && sourceTitleFieldId(fields, entityId);
      if (!entityId || !header(entityId) || !aboutList || !aboutTitle)
        return no(
          `Choose the link from ${type} to the record it is about; that record belongs to a company and has a name.`,
        );
      about = {
        entityId,
        label: entityLabel(entityId),
        titleFieldId: aboutTitle,
        listQueryId: aboutList,
      };
    }
    // The meter, and the number the follow-up carries for it.
    let readingFieldId: string | undefined;
    if (rule.use) {
      const { use } = rule;
      const ownerId = about?.entityId ?? rule.entityId;
      const read = readings.filter(
        (r) => r.ownerEntityId === ownerId && sameMeter(r.meter, use.meter),
      );
      if (!read.length)
        return no(
          `Nothing records a reading of ${use.meter} for ${entityLabel(ownerId)} yet. Add the reading first.`,
        );
      const own = read.find((r) => r.entityId === followUpId);
      if (!own || own.dayFieldId !== rule.done.dayFieldId)
        return no(
          `${followUpLabel} has to record a reading of ${use.meter} on the same date it is done, so the use can be counted from it.`,
        );
      readingFieldId = own.readingFieldId;
      if (
        use.amountFieldId !== undefined &&
        !field(use.amountFieldId, rule.entityId, NUMBERS)
      )
        no(`Choose a number on ${type} for the amount of use.`);
      if (
        rule.start?.readingFieldId !== undefined &&
        !field(rule.start.readingFieldId, rule.entityId, NUMBERS)
      )
        no(`Choose the number on ${type} that was the reading when last done.`);
    } else if (rule.start?.readingFieldId !== undefined)
      no('A reading when last done is only for something due by use.');
    // A button that creates it is used again each time it is due.
    const buttons = rows(def, 'documentGenerations').filter((g) => {
      const target = g.target as Row;
      return (
        target.kind === 'create' &&
        target.entityId === followUpId &&
        target.backLinkRelationId === rule.done.relationId
      );
    });
    for (const button of buttons) {
      const target = button.target as Row;
      if (target.repeat === 'once' || target.perLine)
        no(
          `“${String(button.label)}” creates a ${followUpLabel} only once for a ${type}. Let it be used every time; it still waits until the last one is finished.`,
        );
    }
    const labelOf = (id: string) =>
      String(fields.find((f) => f.fieldId === id)?.label ?? id);
    const { time, use, start } = rule;
    return {
      ...rule,
      ...(time?.countFieldId !== undefined && {
        time: { ...time, countLabel: labelOf(time.countFieldId) },
      }),
      ...(use?.amountFieldId !== undefined && {
        use: { ...use, amountLabel: labelOf(use.amountFieldId) },
      }),
      ...(start && {
        start: {
          ...start,
          dayLabel: labelOf(start.dayFieldId),
          ...(start.readingFieldId !== undefined && {
            readingLabel: labelOf(start.readingFieldId),
          }),
        },
      }),
      entityLabel: type,
      titleFieldId,
      listQueryId,
      ...(about && { about }),
      followUp: {
        entityId: followUpId,
        label: followUpLabel,
        titleFieldId: followUpTitle,
        listQueryId: followUpList,
        stateFieldId: stateFieldIdOf(machine),
        openStateIds: states.filter(
          (s) =>
            leaves.has(s) && !rule.done.stateIds.includes(s) && !cancelled(s),
        ),
        ...(readingFieldId !== undefined && { readingFieldId }),
        operationIds: buttons.map((b) => String(b.operationId)),
      },
    };
  });
  // One finished record does one kind of work: two rules that the same record
  // finishes would clear each other, and the work nobody did would read "not
  // due yet".
  for (const [at, rule] of rules.entries()) {
    const other = rules.find(
      (one, k) =>
        k < at &&
        one.entityId === rule.entityId &&
        (sameName(one.label, rule.label) ||
          (one.done.relationId === rule.done.relationId &&
            one.done.stateIds.some((s) => rule.done.stateIds.includes(s)))),
    );
    if (!other) continue;
    const { entityLabel: type, followUp } = rule;
    throw new DueAgainRefusal(
      sameName(other.label, rule.label)
        ? `${type} already has “${other.label}”.`
        : `One finished ${followUp.label} would count for both “${other.label}” and “${rule.label}” of the ${type}, so the one that was not done would read as done. Use one record for each kind of work (a plan line that links to the ${type}, each with its own interval), or give each its own record type or its own link to the ${type}.`,
      'dueRules',
      rule.id,
    );
  }
  return { readings, rules };
}

/** Names are one when they read the same, whatever their capitals. */
export const nameKey = (name: string) =>
  name.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
export const sameName = (a: string, b: string) => nameKey(a) === nameKey(b);
export const sameMeter = sameName;
/** The declared sources of one meter of one record type. */
export const sourcesOfMeter = (
  readings: readonly BoundMeterReading[],
  ownerEntityId: string,
  meter: string,
) =>
  readings.filter(
    (r) => r.ownerEntityId === ownerEntityId && sameMeter(r.meter, meter),
  );
/**
 * A name as the last part of an ID. An ID holds plain letters only, so a name
 * it cannot spell whole (another script, a long one) carries its digest too:
 * two names are never one ID.
 */
export function nameLocal(name: string): string {
  const plain = slug(name);
  const key = nameKey(name);
  return key === plain.replace(/_/gu, ' ')
    ? plain
    : `${plain}_${createHash('sha256').update(key).digest('hex').slice(0, 12)}`;
}

/** The derived state field of a machine, stated or by its derived name. */
function stateFieldIdOf(machine: Row): string {
  const stated = (machine.stateField as Row | undefined)?.fieldId;
  if (typeof stated === 'string') return stated;
  const [namespace, local] = String(machine.machineId).split(':');
  return `${namespace!}:derived_state_field.${local!}`;
}

/** Every rule whose follow-up this button creates: each of them is asked. */
export const dueRulesBehind = (
  { rules }: DueAgainBinding,
  operationId: string,
): readonly BoundDueRule[] =>
  rules.filter((rule) => rule.followUp.operationIds.includes(operationId));

/** The first refusal of a definition, or null. */
export function dueAgainProblem(def: unknown): DueAgainRefusal | null {
  if (!declaresDueAgain(def)) return null;
  try {
    bindDueAgain(def);
    return null;
  } catch (error) {
    if (error instanceof DueAgainRefusal) return error;
    throw error;
  }
}

/** The resolved blocks of a pinned surface payload; empty when undeclared. */
export function dueAgainOf(surfacePayload: unknown): DueAgainBinding {
  const bound = (surfacePayload as { dueAgain?: DueAgainBinding } | null)
    ?.dueAgain;
  return bound ?? { readings: [], rules: [] };
}
