import { calledByNumber } from '../../canonical-model/src/called-by-number.js';
import { numberingMoves } from '../../canonical-model/src/field-numbering.js';
import { guardableMachineIds } from '../../compiler/src/workflows.js';
import { LINE_STOCK_DRAFT_CAPABILITY } from './line-stock.js';

/**
 * NUMBER-OWN-1: "Number by itself" on a record type an owner built. One reading
 * of a design for the form, the drafter, the apply and the approver's text:
 * which types can be numbered, by which of their fields, and what each is
 * called by.
 */
type Row = Record<string, unknown>;

/**
 * A change with what stands in the numbered fields written into it, by record
 * type; a count that came with the change is taken off. The same object when
 * there is nothing to write.
 */
export function withNotCounted<P extends { readonly kind: string }>(
  change: P,
  counts: ReadonlyMap<string, number>,
): P {
  if (change.kind === 'changeSet') {
    const { patches } = change as unknown as { patches: readonly P[] };
    const next = patches.map((member) => withNotCounted(member, counts));
    return next.every((member, at) => member === patches[at])
      ? change
      : { ...change, patches: next };
  }
  if (change.kind !== 'declareNumbering') return change;
  const { notCounted, ...member } = change as unknown as {
    readonly entity: string;
    readonly remove?: string;
    readonly onMoves?: readonly string[];
    readonly notCounted?: number;
  };
  const count = member.remove
    ? undefined
    : counts.get(countKey(member.entity, member.onMoves));
  return count === notCounted
    ? change
    : ({ ...member, ...(count && { notCounted: count }) } as unknown as P);
}
/** A record type can start two numbers in one change: one at its first save and
 * one at an action. */
export const countKey = (entityId: string, onMoves?: readonly string[]) =>
  onMoves?.length ? `${entityId} moves` : entityId;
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
  /** SMALL-GAPS-275: its actions that can give a number. */
  readonly moves?: readonly NumberingChoice[];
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
  /** SMALL-GAPS-275: the actions that give it; absent, the first save. */
  readonly onMoves?: readonly string[];
  /** Values in another form when the change was drafted. */
  readonly notCounted?: number;
}

const rows = (def: Row, key: string) =>
  (Array.isArray(def[key]) ? def[key] : []) as readonly Row[];
const ref = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';
const own = (id: string) => /:entity\.custom_/u.test(id);

/** An owner's own create-time number on a field, if it has one. */
export function ownNumbering(field: Row): OwnNumbering | undefined {
  const numbering = field.numbering as
    (OwnNumbering & { assignOn?: unknown }) | undefined;
  return numbering?.scope !== undefined && numbering.assignOn === undefined
    ? numbering
    : undefined;
}

/** Whether two declarations number alike; what was counted is not compared. */
export const sameNumbering = (a?: OwnNumbering, b?: OwnNumbering): boolean =>
  JSON.stringify({ ...a, notCounted: undefined }) ===
  JSON.stringify({ ...b, notCounted: undefined });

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

/** A button or a move that fills the field, or asks for it, by its name. */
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
  for (const machine of rows(def, 'stateMachines'))
    for (const move of rows(machine, 'transitions'))
      if (
        [move, (move.approval ?? {}) as Row].some((asks) =>
          rows(asks, 'argumentFields').some((f) => ref(f) === fieldId),
        )
      )
        return String(move.label);
  return null;
}

/** “Agree” or “Agree over the limit”. */
const givenBy = (def: Row, moves: readonly string[]) =>
  rows(def, 'stateMachines')
    .flatMap((machine) => rows(machine, 'transitions'))
    .filter((move) => moves.includes(String(move.transitionId)))
    .map((move) => `“${String(move.label)}”`)
    .join(' or ');

export function numberingOffers(def: Readonly<Row>): NumberingOffer[] {
  return rows(def, 'entities')
    .filter((e) => numberingProblem(def, String(e.entityId)) === null)
    .map((e) => {
      const entityId = String(e.entityId);
      const numbered = rows(def, 'fields').filter(
        (f) => active(f) && ref(f.entity) === entityId && ownNumbering(f),
      );
      const moves = numberingMoves(
        def,
        entityId,
        guardableMachineIds(def as never),
      ).map((one) => ({ value: one.transitionId, label: one.label }));
      // One number at the first save, and one that actions give.
      const both =
        moves.length > 0 &&
        numbered.length === 1 &&
        !ownNumbering(numbered[0]!)!.onMoves;
      return {
        entityId,
        label: String(e.label),
        fields: [
          ...numbered,
          ...(numbered.length && !both ? [] : numberingFields(def, entityId)),
        ].map((f) => ({ value: String(f.fieldId), label: String(f.label) })),
        ...(moves.length && { moves }),
        ...(numbered.length && {
          now: numbered
            .map((field) => {
              const now = ownNumbering(field)!;
              return `${String(field.label)}, from ${firstNumber(now)}${now.onMoves ? `, given by ${givenBy(def, now.onMoves)}` : ''}`;
            })
            .join('; '),
        }),
      };
    })
    .sort((left, right) => left.label.localeCompare(right.label));
}

export interface ChangedNumbering {
  readonly entityId: string;
  readonly fieldId: string;
  readonly label: string;
  readonly numbering: OwnNumbering;
}
/** Fields a change starts to number, or numbers with other letters or another
 * first number: the ones whose first number somebody is about to approve. */
export function changedNumberings(
  from: unknown,
  to: unknown,
): readonly ChangedNumbering[] {
  const before = new Map(
    rows(from as Row, 'fields').map((f) => [f.fieldId, ownNumbering(f)]),
  );
  return rows(to as Row, 'fields').flatMap((field) => {
    const numbering = ownNumbering(field);
    const was = before.get(field.fieldId);
    return !numbering ||
      (was?.prefix === numbering.prefix && was.start === numbering.start)
      ? []
      : [
          {
            entityId: ref(field.entity),
            fieldId: String(field.fieldId),
            label: String(field.label),
            numbering,
          },
        ];
  });
}

/**
 * Why a first number is not the next one, in words; null when it is. Where
 * several companies count apart it says only that a number is taken, not which
 * one: whoever drafts this may know one company and not the other.
 * SMALL-GAPS-275: `writtenOver` are numbers an action gave that no record shows
 * any more; they are taken all the same.
 */
/** CHANGE-1: the field that a numbering counts in, in a design it is live in. A
 * type has one number at its first save and one that actions give. */
export const numberedBy = (
  {
    entity,
    numberField,
    label,
    onMoves,
  }: {
    readonly entity: string;
    readonly numberField?: string | undefined;
    readonly label?: string | undefined;
    readonly onMoves?: readonly string[] | undefined;
  },
  design: Row,
): string | undefined => {
  const field = rows(design, 'fields').find(
    (one) =>
      active(one) &&
      ref(one.entity) === entity &&
      ownNumbering(one) &&
      Boolean(ownNumbering(one)!.onMoves) === Boolean(onMoves?.length) &&
      (numberField === undefined || one.fieldId === numberField) &&
      (label === undefined || one.label === label.trim()),
  );
  return field && String(field.fieldId);
};

export function startProblem(
  label: string,
  numbering: OwnNumbering,
  highest: readonly bigint[],
  severalCompanies = false,
  writtenOver: readonly bigint[] = [],
): string | null {
  const most = (of: readonly bigint[]) =>
    of.reduce((a, b) => (b > a ? b : a), 0n);
  const top = most([...highest, ...writtenOver]);
  if (top < BigInt(numbering.start)) return null;
  const show = (n: bigint) =>
    `${numbering.prefix}-${n.toString().padStart(numbering.minimumDigits, '0')}`;
  const gone = top > most(highest);
  if (severalCompanies && numbering.scope === 'legalEntity')
    return `A number from ${show(BigInt(numbering.start))} on ${gone ? 'was given' : 'is already'} in “${label}” in one of your companies (archived records count too), so the numbers cannot start there. Choose a higher first number or other letters than ${numbering.prefix}.`;
  if (gone)
    return top + 1n > 999_999_999n
      ? `${show(top)} was given in “${label}” before, and no number can follow it. Choose other letters than ${numbering.prefix}.`
      : `${show(top)} was given in “${label}” before, and no number is given a second time, so the numbers cannot start at ${show(BigInt(numbering.start))}. Start at ${show(top + 1n).slice(numbering.prefix.length + 1)} or higher, or choose other letters.`;
  return top + 1n > 999_999_999n
    ? `${show(top)} is already in “${label}”, and no number can follow it. Choose other letters than ${numbering.prefix}, or correct that number first.`
    : `${show(top)} is already in “${label}” (archived records count too), so the numbers cannot start at ${show(BigInt(numbering.start))}. Start at ${show(top + 1n).slice(numbering.prefix.length + 1)} or higher, choose other letters, or correct that number first if it is a mistake.`;
}

const companyOwned = (def: Row, entityId: string) =>
  rows(def, 'entities').find((e) => e.entityId === entityId)
    ?.companyOwnership === 'entityOwned';

/** What a change does to the numbers, for whoever approves it. */
export function numberingChangeSentences(from: Row, to: Row): string[] {
  const out: string[] = [];
  const before = new Map(
    rows(from, 'fields').map((f) => [String(f.fieldId), f]),
  );
  const existed = new Set(rows(from, 'entities').map((e) => e.entityId));
  const fresh = new Set(changedNumberings(from, to).map((c) => c.fieldId));
  for (const field of rows(to, 'fields')) {
    const id = String(field.fieldId);
    const old = before.get(id);
    const was = old && ownNumbering(old);
    const now = ownNumbering(field);
    const entityId = ref(field.entity);
    const type = String(
      rows(to, 'entities').find((e) => e.entityId === entityId)?.label,
    );
    const label = String(field.label);
    if (was && !now)
      out.push(
        `${type} is no longer numbered by itself. Every number already given stays in “${label}”, which a person can type in again. If a number is typed over by hand and numbering is added again later, a number that no record carries any more can be given a second time.`,
      );
    if (!now || sameNumbering(was, now)) continue;
    if (fresh.has(id))
      out.push(
        now.onMoves
          ? `${givenBy(to, now.onMoves)} on ${type} gives the record a number in “${label}”: the next one is ${firstNumber(now)}, then ${firstNumber(now, 1)}. Any other action leaves the number as it is, also one that takes the record back or that leads to the same stage. When ${givenBy(to, now.onMoves)} is made again on the same record, it gets the next number; the one before stays in its history and is not given again. Nobody can type or change it, not by hand, by a file or by the assistant. ${
              now.scope === 'legalEntity'
                ? `Each company has its own numbers from ${firstNumber(now)}, so two companies may have the same one.`
                : 'All companies share one series.'
            } Should somebody type a higher ${now.prefix}- number before this goes live, the numbers go on after it. Records that made the action before this goes live get none for it.`
          : `${type} is numbered by itself in “${label}”: the next record gets ${firstNumber(now)}, then ${firstNumber(now, 1)}. A record gets its number once, when it is first saved. Nobody can type or change it, not by hand, by a file or by the assistant, and no two records get the same one. ${
              now.scope === 'legalEntity'
                ? `Each company has its own numbers from ${firstNumber(now)}, so two companies may have the same one.`
                : 'All companies share one series.'
            } Should somebody type a higher ${now.prefix}- number before this goes live, the numbers go on after it.`,
      );
    if (was && !fresh.has(id) && was.minimumDigits !== now.minimumDigits)
      out.push(
        `Numbers in “${label}” are written with at least ${String(now.minimumDigits)} ${now.minimumDigits === 1 ? 'digit' : 'digits'} from now on, for example ${firstNumber(now)} and not ${firstNumber(was)}. The numbers already given stay as they are, and the next one still follows the highest.`,
      );
    if (now.notCounted && fresh.has(id))
      out.push(
        `${now.notCounted === 1 ? '1 record has' : `${String(now.notCounted)} records have`} something else in “${label}” than ${now.prefix}-, then digits (for example ${now.prefix}${firstNumber(now).split('-')[1]!} or ${now.prefix} ${firstNumber(now).split('-')[1]!}). ${now.notCounted === 1 ? 'It stays as it is and does' : 'They stay as they are and do'} not count: the first number does not follow ${now.notCounted === 1 ? 'it' : 'them'}.`,
      );
    if (!existed.has(entityId)) continue;
    // The same letters and first number, given by other actions.
    if (was && !fresh.has(id) && String(was.onMoves) !== String(now.onMoves))
      out.push(
        `The number in “${label}” of ${type} is now given ${now.onMoves ? `by ${givenBy(to, now.onMoves)} only, each time it is made` : 'once, when the record is first saved'}. Every number already given stays.`,
      );
    if (old && fresh.has(id) && !was)
      out.push(
        `A number typed in “${label}” until now stays as it is, also when two records have the same one.`,
      );
    if (now.onMoves || (was && was.earlier === now.earlier)) continue;
    out.push(
      now.earlier
        ? `${type} records that are there already and have no number keep none until somebody who may edit them presses “Give numbers” on their list${now.scope === 'tenant' && !companyOwned(to, entityId) ? '' : ', for one company at a time'}. It shows how many they are and which numbers they get, then gives them, the oldest record first. They go on after the highest number there is then, so an older record can get a higher number than a newer one. Archived records get none.`
        : `${type} records that are there already and have no number stay without one.`,
      ...(was
        ? []
        : [
            `Bring in old ${type} records with their numbers from a file before this goes live: afterwards a file cannot fill “${label}”, and says so.`,
          ]),
    );
  }
  for (const entity of rows(to, 'entities')) {
    const entityId = String(entity.entityId);
    if (!own(entityId)) continue;
    const [name] = nameKeys(to, entityId);
    const second = calledByNumber(to, entityId)?.nameFieldId;
    const [earlier] = nameKeys(from, entityId);
    const field = rows(to, 'fields').find((f) => f.fieldId === name);
    if (!field || !ownNumbering(field) || !second || name === earlier) continue;
    const old = rows(to, 'fields').find((f) => f.fieldId === second);
    out.push(
      `${String(entity.label)} records are called by their number from now on, on pages, in lists, in links and where one is chosen. “${String(old?.label)}” stays on the page, still finds them, and is their name while they have no number.`,
    );
  }
  return out;
}
