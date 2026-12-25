/**
 * SERVICE-DUE-1: what Customize can offer for "a reading of a meter" and "due
 * again", and the sentences the author and the approver read. The binder in
 * the canonical model (`bindDueAgain`) stays the authority; an offer only
 * leaves out what it would certainly refuse.
 */
import {
  bindDueAgain,
  type DueAgainBinding,
  type DueRule,
  type MeterReading,
} from '../../canonical-model/src/due-again.js';
import { sourceTitleFieldId } from '../../canonical-model/src/due-again-title.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
export interface DueChoice {
  readonly value: string;
  readonly label: string;
}
const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';
const KINDS = {
  date: ['dateFieldType'],
  number: ['integerFieldType', 'exactDecimalFieldType'],
  whole: ['integerFieldType'],
  text: ['textFieldType'],
  yesNo: ['booleanFieldType'],
} as const;

/** Company record types that are not lines, with their fields and links. */
export function dueCatalog(def: Row) {
  const relations = rows(def, 'relations').filter(active);
  const labels = relationLabels(def);
  const lines = new Set(
    relations
      .filter((r) => r.ownership === 'parentScopedChild')
      .map((r) => ref(r.sourceEntity)),
  );
  const types = new Map(
    rows(def, 'entities')
      .filter(
        (e) =>
          active(e) &&
          e.companyOwnership === 'entityOwned' &&
          !lines.has(String(e.entityId)),
      )
      .map((e) => [String(e.entityId), String(e.label)]),
  );
  // Values the platform writes are never a person's reading or reason.
  const written = new Set(
    ['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((key) =>
      rows(def, key).map((d) => String(d.fieldId)),
    ),
  );
  return {
    types,
    own: (id: string) => /:entity\.custom_/u.test(id) && types.has(id),
    named: (id: string) =>
      sourceTitleFieldId(rows(def, 'fields'), id) !== undefined,
    fields: (id: string, kind: keyof typeof KINDS): readonly DueChoice[] =>
      rows(def, 'fields')
        .filter(
          (f) =>
            active(f) &&
            ref(f.entity) === id &&
            !written.has(String(f.fieldId)) &&
            (KINDS[kind] as readonly string[]).includes(
              String((f.fieldType as Row).kind),
            ),
        )
        .map((f) => ({ value: String(f.fieldId), label: String(f.label) })),
    links: relations
      .filter(
        (r) =>
          r.cardinality === 'manyToOne' &&
          r.ownership !== 'parentScopedChild' &&
          types.has(ref(r.sourceEntity)) &&
          types.has(ref(r.targetEntity)),
      )
      .map((r) => ({
        relationId: String(r.relationId),
        from: ref(r.sourceEntity),
        to: ref(r.targetEntity),
        label: labels(String(r.relationId)),
      })),
    laterStates: (id: string): readonly DueChoice[] => {
      const machine = rows(def, 'stateMachines').find(
        (m) => active(m) && ref(m.entity) === id,
      );
      return ((machine?.states ?? []) as readonly Row[])
        .filter((s) => s.stateId !== ref(machine?.initialState))
        .map((s) => ({ value: String(s.stateId), label: String(s.label) }));
    },
  };
}

const days = (n: number) => `${String(n)} ${n === 1 ? 'day' : 'days'}`;

/** Definitions are compared as they stand; one that does not bind says nothing. */
function bound(def: Row): DueAgainBinding | null {
  try {
    return bindDueAgain(def);
  } catch {
    return null;
  }
}

/** Record types that link to the same thing and whose work links to it too. */
function planned(def: Row, rule: DueAgainBinding['rules'][number]): string {
  const from = (id: string) =>
    rows(def, 'relations')
      .filter((r) => active(r) && ref(r.sourceEntity) === id)
      .map((r) => ref(r.targetEntity));
  const lines = [...new Set(from(rule.followUp.entityId))].filter(
    (id) => id !== rule.entityId && from(id).includes(rule.entityId),
  );
  const labels = lines.map(
    (id) => rows(def, 'entities').find((e) => e.entityId === id)?.label,
  );
  return labels.length
    ? `, also one made for a ${labels.map(String).join(' or a ')}`
    : '';
}

/** Every reading and rule added, changed or taken off, in plain words. */
export function dueAgainChangeSentences(from: Row, to: Row): string[] {
  const before = rows(from, 'meterReadings') as unknown as MeterReading[];
  const beforeRules = rows(from, 'dueRules') as unknown as DueRule[];
  const after = rows(to, 'meterReadings') as unknown as MeterReading[];
  const afterRules = rows(to, 'dueRules') as unknown as DueRule[];
  if (
    before.length + beforeRules.length + after.length + afterRules.length ===
    0
  )
    return [];
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  const binding = bound(to);
  const type = (def: Row, id: string) =>
    String(rows(def, 'entities').find((e) => e.entityId === id)?.label ?? id);
  const field = (id: string) =>
    String(rows(to, 'fields').find((f) => f.fieldId === id)?.label ?? id);
  const state = (id: string) =>
    String(
      rows(to, 'stateMachines')
        .flatMap((m) => m.states as Row[])
        .find((s) => s.stateId === id)?.label ?? id,
    );
  const out: string[] = [];
  for (const reading of binding?.readings ?? []) {
    const old = before.find((r) => r.id === reading.id);
    if (
      old &&
      same(
        old,
        after.find((r) => r.id === reading.id),
      )
    )
      continue;
    out.push(
      `“${reading.readingLabel}” on ${reading.label} is a reading of the ${reading.meter} of the ${type(to, reading.ownerEntityId)} it links to, on “${reading.dayLabel}”. A reading lower than the one before it is refused unless “${reading.reasonLabel}” says why${reading.newMeterLabel ? ` or “${reading.newMeterLabel}” says the meter is new` : ''}. This holds for every way a ${reading.label} is written. Records already stored are not changed; those with a day and a reading count too. Where a stored reading is lower than the one before it and does not say why, the use reads “not known” from that day until the reading is explained or corrected.`,
    );
  }
  for (const reading of before)
    if (!after.some((r) => r.id === reading.id))
      out.push(
        `${type(from, reading.entityId)} no longer records a reading of ${reading.meter}: a lower reading is stored without a question.`,
      );
  for (const rule of binding?.rules ?? []) {
    const old = beforeRules.find((r) => r.id === rule.id);
    if (
      old &&
      same(
        old,
        afterRules.find((r) => r.id === rule.id),
      )
    )
      continue;
    const { time, use } = rule;
    const every = [
      time &&
        `${time.countFieldId ? `the number of ${time.unit}s in “${field(time.countFieldId)}”` : `${String(time.count)} ${time.unit}${time.count === 1 ? '' : 's'}`}`,
      use &&
        `${use.amountFieldId ? `the use in “${field(use.amountFieldId)}”` : use.amount!} on ${use.meter}`,
    ].filter(Boolean);
    const soon = [
      time && `${days(time.soonDays)} before`,
      use && `${use.soon} on ${use.meter} before`,
    ].filter(Boolean);
    out.push(
      `${old ? 'Changes' : 'Adds'} “${rule.label}”: a ${rule.entityLabel} is due again after ${every.join(' or ')}${every.length > 1 ? ', whichever comes first' : ''}, and due soon ${soon.join(' or ')}.`,
      `It was last done on the day “${field(rule.done.dayFieldId)}” of the latest ${rule.followUp.label} that links to it and is ${rule.done.stateIds.map(state).join(' or ')}${rule.start ? `, or on “${field(rule.start.dayFieldId)}” of the ${rule.entityLabel} itself when that is later` : ''}. ${
        rule.about
          ? ''
          : `Every such ${rule.followUp.label} counts, whatever work it was made for${planned(to, rule)}. `
      }What is due is worked out when somebody looks; nothing is created, sent or refused by itself.`,
      ...(rule.followUp.operationIds.length
        ? [
            `The button that creates a ${rule.followUp.label} waits while the last one is not finished.`,
          ]
        : []),
    );
  }
  for (const rule of beforeRules)
    if (!afterRules.some((r) => r.id === rule.id))
      out.push(
        `Takes “${rule.label}” off ${type(from, rule.entityId)}: it is no longer shown as due. No record is changed.`,
      );
  return out;
}
