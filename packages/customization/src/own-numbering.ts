import { LINE_STOCK_DRAFT_CAPABILITY } from './line-stock.js';

/**
 * NUMBER-OWN-1: "Number by itself" on a record type an owner built. One reading
 * of a design for the form, the drafter, the apply and the approver's text:
 * which types can be numbered, by which of their fields, and what each is
 * called by.
 */
type Row = Record<string, unknown>;
export interface NumberingChoice {
  readonly value: string;
  readonly label: string;
}
/** A record type that can be numbered by itself, and how it is now. */
export interface NumberingOffer {
  readonly entityId: string;
  readonly label: string;
  /** Text fields the number can stand in: typed until now. */
  readonly fields: readonly NumberingChoice[];
  /** How it is numbered now, for example "Job number: J-0101 on". */
  readonly now?: string;
}
export interface OwnNumbering {
  readonly kind: 'documentSequence';
  readonly sequenceId: string;
  readonly prefix: string;
  readonly minimumDigits: number;
  readonly start: number;
  readonly scope: 'tenant' | 'legalEntity';
  readonly earlier?: 'inOrder';
}

const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const ref = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';
const own = (id: string) => /:entity\.custom_/u.test(id);

/** The key of a type's name that the number was put before. */
export const NUMBER_NAME_KEY = 'number';

/** An owner's own create-time number on a field, if it has one. */
export function ownNumbering(field: Row): OwnNumbering | undefined {
  const numbering = field.numbering as
    (OwnNumbering & { assignOn?: unknown }) | undefined;
  return numbering?.scope !== undefined && numbering.assignOn === undefined
    ? numbering
    : undefined;
}

export const firstNumber = (n: OwnNumbering, at = 0): string =>
  `${n.prefix}-${String(n.start + at).padStart(n.minimumDigits, '0')}`;

/** The fields a record type is called by, first one first. */
export function nameKeys(def: Row, entityId: string): readonly string[] {
  const resolve = rows(def, 'queries').find(
    (q) =>
      active(q) &&
      q.queryType === 'resolve' &&
      ref(q.sourceEntity) === entityId,
  );
  return [...((resolve?.resolveMatchKeys ?? []) as readonly Row[])]
    .filter((key) => key.authority === 'advisory')
    .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))
    .map((key) => ref(key.field));
}

/** The number a type's records are called by, when the owner chose that: from
 * a design, or from the query catalog of a release. */
export function calledByNumber(
  source: unknown,
  entityId: string,
): string | undefined {
  const suffix = `:resolve-key.${entityId.split(':entity.').at(-1)!}_${NUMBER_NAME_KEY}`;
  const key = rows((source ?? {}) as Row, 'queries')
    .filter(
      (q) =>
        active(q) &&
        q.queryType === 'resolve' &&
        (q.sourceEntityId ?? ref(q.sourceEntity)) === entityId,
    )
    .flatMap((q) => (q.resolveMatchKeys ?? []) as readonly Row[])
    .find((k) => String(k.matchKeyId).endsWith(suffix));
  return key && String(key.fieldId ?? ref(key.field));
}

/** Why records of this type cannot be numbered by themselves, or null. */
export function numberingProblem(def: Row, entityId: string): string | null {
  const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
  if (!entity || !active(entity) || !own(entityId))
    return 'Choose a record type you built.';
  const label = String(entity.label);
  if (
    rows(def, 'relations').some(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        ref(r.sourceEntity) === entityId,
    )
  )
    return `${label} are lines of another record: they are numbered with it.`;
  if (rows(def, 'openItems').some((item) => item.entityId === entityId))
    return `${label} already gets its number when it is issued.`;
  const made = rows(def, 'operations').some(
    (op) =>
      ref((op.effect as Row | undefined)?.capability) ===
        LINE_STOCK_DRAFT_CAPABILITY &&
      ref(op.readBack) === entityId.replace(':entity.', ':query.') + '_get',
  );
  const create = rows(def, 'operations').some(
    (op) =>
      active(op) &&
      op.operationId ===
        entityId.replace(':entity.', ':operation.') + '_create' &&
      (op.effect as Row).kind === 'createRecordEffect',
  );
  if (made || !create)
    return `${label} records are made and named by the platform, so they cannot be numbered here.`;
  return null;
}

/** The type's own text fields a number can stand in. */
export function numberingFields(def: Row, entityId: string): readonly Row[] {
  const taken = new Set<string>([
    ...rows(def, 'logicalFields').map((f) => String(f.fieldId)),
    ...rows(def, 'derivedDecimals').map((f) => String(f.fieldId)),
    ...rows(def, 'resolvedValues').map((f) => String(f.fieldId)),
    ...rows(def, 'connectorBindings').map((f) => String(f.fieldId)),
    ...rows(def, 'stateMachines').map((m) =>
      String((m.stateField as Row | undefined)?.fieldId),
    ),
  ]);
  return rows(def, 'fields').filter(
    (f) =>
      active(f) &&
      ref(f.entity) === entityId &&
      (f.fieldType as Row).kind === 'textFieldType' &&
      Number((f.fieldType as Row).maximumLength) >= 32 &&
      f.collation === 'unicodeCaseInsensitive' &&
      (f.businessKey as Row | undefined)?.scope !== 'parent' &&
      f.numbering === undefined &&
      !taken.has(String(f.fieldId)),
  );
}

/** A button or a move that fills the field already, by its name. */
export function writerOf(def: Row, fieldId: string): string | null {
  const writes = (value: unknown): boolean =>
    Array.isArray(value)
      ? value.some(writes)
      : typeof value === 'object' && value !== null
        ? Object.entries(value).some(
            ([key, inner]) =>
              ((key === 'to' || key === 'toFieldId' || key === 'binding') &&
                (inner === fieldId || ref(inner) === fieldId)) ||
              (key === 'stampFieldIds' &&
                (inner as unknown[]).includes(fieldId)) ||
              writes(inner),
          )
        : false;
  for (const generation of rows(def, 'documentGenerations'))
    if (active(generation) && writes(generation.target))
      return String(generation.label);
  for (const surface of rows(def, 'surfaces'))
    for (const popup of (surface.popupActions ?? []) as readonly Row[])
      if (popup.status !== 'retired' && writes(popup.inputs))
        return String((popup.label as Row | undefined)?.text ?? popup.actionId);
  return null;
}

export function numberingOffers(def: Readonly<Row>): NumberingOffer[] {
  return rows(def, 'entities')
    .filter((e) => numberingProblem(def, String(e.entityId)) === null)
    .map((e) => {
      const entityId = String(e.entityId);
      const numbered = rows(def, 'fields').find(
        (f) => active(f) && ref(f.entity) === entityId && ownNumbering(f),
      );
      return {
        entityId,
        label: String(e.label),
        fields: [
          ...(numbered ? [numbered] : []),
          ...(numbered ? [] : numberingFields(def, entityId)),
        ].map((f) => ({ value: String(f.fieldId), label: String(f.label) })),
        ...(numbered && {
          now: `${String(numbered.label)}, from ${firstNumber(ownNumbering(numbered)!)}`,
        }),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

/** What a change does to the numbers, for whoever approves it. */
export function numberingChanges(
  from: Row,
  to: Row,
): {
  readonly sentences: readonly string[];
  /** Going live gives records that are there already a number. */
  readonly numbersEarlier: boolean;
} {
  const out: string[] = [];
  let numbersEarlier = false;
  const before = new Map(
    rows(from, 'fields').map((f) => [String(f.fieldId), f]),
  );
  const existed = new Set(rows(from, 'entities').map((e) => e.entityId));
  const typeOf = (def: Row, field: Row) =>
    String(
      rows(def, 'entities').find((e) => e.entityId === ref(field.entity))
        ?.label,
    );
  for (const field of rows(to, 'fields')) {
    const id = String(field.fieldId);
    const old = before.get(id);
    const was = old && ownNumbering(old);
    const now = ownNumbering(field);
    const entityId = ref(field.entity);
    const type = typeOf(to, field);
    const label = String(field.label);
    if (was && !now)
      out.push(
        `${type} is no longer numbered by itself. Every number already given stays in “${label}”, which a person can type in again. If the number is changed by hand and numbering is added again later, a number that no record carries any more may be given a second time.`,
      );
    if (!now || JSON.stringify(was) === JSON.stringify(now)) continue;
    const series =
      now.scope === 'legalEntity'
        ? 'Each company has its own numbers, so two companies may each have ' +
          firstNumber(now)
        : 'All companies share one series';
    out.push(
      `${type} is numbered by itself in “${label}”: ${firstNumber(now)}, then ${firstNumber(now, 1)}. A record gets its number once, when it is first saved. Nobody can type or change it, not by hand, by a file or by the assistant, and no two records get the same one. ${series}. The next number follows the highest one with ${now.prefix}- that is already there, also on an archived record.`,
    );
    if (existed.has(entityId)) {
      if (now.earlier) numbersEarlier = true;
      const typed = old
        ? `A number typed in “${label}” until now stays as it is, also when two records have the same one. `
        : '';
      out.push(
        now.earlier === 'inOrder'
          ? `${typed}${type} records that are there already and have no number get one when this goes live, in the order they were made; archived ones do not. This changes those records, and rolling back does not take the numbers away.`
          : `${typed}${type} records that are there already and have no number stay without one.`,
      );
    }
  }
  for (const entity of rows(to, 'entities')) {
    const entityId = String(entity.entityId);
    if (!own(entityId)) continue;
    const [name, second] = nameKeys(to, entityId);
    const [earlier] = nameKeys(from, entityId);
    const field = rows(to, 'fields').find((f) => f.fieldId === name);
    if (!field || !ownNumbering(field) || !second || name === earlier) continue;
    const old = rows(to, 'fields').find((f) => f.fieldId === second);
    out.push(
      `${String(entity.label)} records are called by their number from now on, on pages, in lists, in links and where one is chosen; “${String(old?.label)}” stays on the page and still finds them.${ownNumbering(field)!.earlier ? '' : ' A record without a number then shows no name.'}`,
    );
  }
  return { sentences: out, numbersEarlier };
}
