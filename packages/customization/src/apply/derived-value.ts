/**
 * Customize patch application, derived-value (X12; placed here at the
 * APPLY-SPLIT reconciliation, moved verbatim from apply.ts; apply.ts
 * dispatches the member here).
 */
import { askedOfNobody } from '../../../canonical-model/src/older-may-lack.js';
import {
  bindLineTotals,
  DEFAULT_MAXIMUM_LINES,
  MAXIMUM_QUOTIENT_SCALE,
  MAXIMUM_ROLLUP_PRECISION,
} from '../../../canonical-model/src/line-totals.js';
import { MAXIMUM_SHOWN_TEXT } from '../../../canonical-model/src/line-totals-schema.js';
import { BOOKED_TIME_SENTENCES } from '../../../canonical-model/src/booked-time.js';
import { DEFAULT_TIME_TOTAL_SCALE } from '../../../canonical-model/src/time-totals.js';
import { formulaFieldType } from '../../../canonical-model/src/formula-validation-bindings.js';
import { normalizeApplicationPackage } from '../../../canonical-model/src/index.js';
import {
  MAXIMUM_FUNCTION_SCALE,
  functionShape,
} from '../../../canonical-model/src/formula-functions.js';
import { formulaChildren } from '../../../canonical-model/src/derived-calculation.js';
import { declaresHeaderReads } from '../../../canonical-model/src/header-reads.js';
import {
  DEFAULT_NESTED_QUOTIENT_SCALE,
  type DerivedValueCondition,
  type DerivedValueTerm,
} from '../derived-value.js';
import { sayingWhatIsRead } from '../formula-holds.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { placeTotal, totalPlaces } from './place-field.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
  slug,
} from './shared.js';

/**
 * X12: place one computed-value declaration (derived-value.ts). A total's or
 * derived total's ID comes from its label; a `value` operand names one of
 * this record's totals or derived totals by label. The compiler's binder
 * refuses every typing, order and cycle error by name.
 */
export function addDerivedValue(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addDerivedValue' }>,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  // A built-in record type takes a computed value on a field the tenant
  // added (extension fields on built-ins); its own fields stay as shipped.
  if (!entity)
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose a record type to compute a value on.',
    );
  const tenantField = (fieldId: string) =>
    isTenantId(fieldId) && fieldId.startsWith(`${namespace}:field.`);
  const computed = (name: 'rollups' | 'derivedTotals') =>
    authored[name] === undefined ? [] : list(authored, name);
  const byLabel = (wanted: string): string | null => {
    const key = wanted.trim().toLowerCase();
    const hit = [...computed('rollups'), ...computed('derivedTotals')].find(
      (entry) =>
        entry.entityId === patch.entity &&
        String(entry.label).trim().toLowerCase() === key,
    );
    return hit ? String(hit.fieldId) : null;
  };
  let missing: string | null = null;
  const resolve = (term: DerivedValueTerm, ownScale: number): Json => {
    const placed = placeDerivedTerm(
      sayingWhatIsRead(term, (read) =>
        heldBy(
          authored,
          read.kind === 'value' ? byLabel(read.label) : read.fieldId,
        ),
      ),
      ownScale,
      byLabel,
    );
    missing ??= placed.missing;
    return placed.expression;
  };
  const [, entityLocal = 'record'] = patch.entity.split(':entity.');
  const newId = (text: string) =>
    `${namespace}:field.custom_${entityLocal.replace(/^custom_/u, '')}_${slug(text).slice(0, 45)}`;
  const taken = (fieldId: string) =>
    [
      ...list(authored, 'fields'),
      ...(authored.calculatedDisplayFields === undefined
        ? []
        : list(authored, 'calculatedDisplayFields')),
      ...computed('rollups'),
      ...computed('derivedTotals'),
    ].some((entry) => entry.fieldId === fieldId);
  const value = patch.value;
  const append = (name: string, declaration: Json) => {
    authored[name] = [
      ...(authored[name] === undefined ? [] : list(authored, name)),
      declaration,
    ];
  };
  // TOTALS-SHOWN-1: a design drafted before `showOn` names no place, and
  // replays to the bytes it always had.
  const place = (fieldId: string, label: string) => {
    if ('showOn' in value && value.showOn?.length)
      placeTotal(authored, patch.entity, { fieldId, label }, value.showOn);
    return null;
  };
  switch (value.kind) {
    case 'show': {
      const total = [...computed('rollups'), ...computed('derivedTotals')].find(
        (entry) => entry.fieldId === byLabel(value.label),
      );
      if (!total)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${value.label}.`,
        );
      const target = {
        fieldId: String(total.fieldId),
        label: String(total.label),
      };
      const standing = totalPlaces(authored, patch.entity, target.fieldId);
      if (value.showOn.every((where) => standing.includes(where)))
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          `“${target.label}” is already shown there.`,
        );
      const missed = placeTotal(authored, patch.entity, target, value.showOn);
      return missed.length
        ? refusal(
            'CUSTOMIZE_LAYOUT_CONFLICT',
            `“${target.label}” cannot be shown ${missed.map((where) => (where === 'page' ? 'on the record page' : 'in the list')).join(' or ')}: this record type has none of its own, or it already shows as many values as it can. Hide one there first.`,
          )
        : null;
    }
    case 'derived':
    case 'createOnly': {
      if (!tenantField(value.fieldId))
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          'Choose a field you added to this record type.',
        );
      const name =
        value.kind === 'derived' ? 'derivedDecimals' : 'createOnlyFields';
      if (
        authored[name] !== undefined &&
        list(authored, name).some((entry) => entry.fieldId === value.fieldId)
      )
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          value.kind === 'derived'
            ? 'That field is already computed.'
            : 'That field is already fixed at creation.',
        );
      if (value.kind === 'createOnly') {
        append(name, {
          schemaVersion: 'v6',
          fieldId: value.fieldId,
          entityId: patch.entity,
          ...(value.savedRecords ? { keepsSaved: true } : {}),
        });
        return null;
      }
      const target = list(authored, 'fields').find(
        (entry) => entry.fieldId === value.fieldId,
      );
      const expression = resolve(
        value.expression,
        Number(
          (target?.fieldType as Json | undefined)?.scale ??
            DEFAULT_NESTED_QUOTIENT_SCALE,
        ),
      );
      if (missing !== null)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${String(missing)}.`,
        );
      // G16-LINKED-READS-S2: a header read is refused at save with the
      // compile's exact sentence, by the compile's own binder, so a value
      // the compile would refuse is never accepted here first: its own
      // refusal, or (fix round, finding 6) any the package did not have
      // before it, such as a total that now shows a header number.
      const before = readsHeader(value.expression)
        ? bindStatus(authored)
        : null;
      // PRICE-LIST-ANY-1: an amount that had to be typed is empty while what it
      // is made of is; the buying list, which wrote it, leaves it to the line.
      if (target && !target.numbering) askedOfNobody(target);
      leaveToTheLine(authored, value.fieldId);
      append(name, {
        schemaVersion: 'v6',
        fieldId: value.fieldId,
        entityId: patch.entity,
        expression,
        ...(value.typed ? { typed: value.typed } : {}),
        // BILLING-RULES-REDO-1: a priced line rounds once, half to even.
        rounding: value.pricing ? 'halfEven' : 'halfAwayFromZero',
        ...(value.savedRecords ? { keepsSaved: true } : {}),
        ...(value.absentAs ? { absentAs: value.absentAs } : {}),
        ...(value.pricing ? { pricing: value.pricing } : {}),
      });
      if (before) {
        const after = bindStatus(authored);
        if (
          after.status === 'refused' &&
          (after.subjectId === value.fieldId || before.status === 'bound')
        )
          return refusal('CUSTOMIZE_TARGET_NOT_FOUND', after.message);
      }
      return null;
    }
    case 'total':
    case 'derivedTotal': {
      const fieldId = newId(value.label);
      if (taken(fieldId) || byLabel(value.label))
        return refusal(
          'CUSTOMIZE_DUPLICATE_LABEL',
          'A field of this record already uses that name.',
        );
      // MADE-PLAN-1: what the record's own button made. The compiler refuses a
      // type that has no such button, by name.
      if (value.kind === 'total' && value.source?.kind === 'made') {
        const operator = value.operator ?? 'sum';
        if (
          value.relationId !== undefined ||
          value.where ||
          value.stages ||
          value.window ||
          value.scale !== undefined ||
          (operator !== 'sum' && operator !== 'count')
        )
          return refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            'A total of what a button made adds up or counts the records it made: it names no relation, condition, stage or window.',
          );
        append('rollups', {
          schemaVersion: 'v6',
          fieldId,
          entityId: patch.entity,
          label: value.label,
          source: { kind: 'made', entityId: value.source.entityId },
          operator,
          ...(value.aggregandFieldId !== undefined
            ? { aggregandFieldId: value.aggregandFieldId }
            : {}),
          maximumLines: value.maximumLines ?? DEFAULT_MAXIMUM_LINES,
          materialize: 'onRead',
        });
        return place(fieldId, value.label);
      }
      // FACTS-OF-DATES-1: the time of the record's own booking. The compiler
      // refuses a role that is not there, by name.
      if (value.kind === 'total' && value.source?.kind === 'booking') {
        if (
          value.relationId !== undefined ||
          value.aggregandFieldId !== undefined ||
          value.where ||
          value.stages ||
          value.window ||
          value.scale !== undefined ||
          (value.operator ?? 'sum') !== 'sum'
        )
          return refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            BOOKED_TIME_SENTENCES.shape,
          );
        append('rollups', {
          schemaVersion: 'v6',
          fieldId,
          entityId: patch.entity,
          label: value.label,
          source: { ...value.source },
          operator: 'sum',
          maximumLines: DEFAULT_MAXIMUM_LINES,
          materialize: 'onRead',
        });
        return place(fieldId, value.label);
      }
      if (value.kind === 'total' && value.source) {
        // TIME-TOTALS-1: the time clocked on this record. The compiler
        // refuses a type with no clock-in, by name.
        const operator = value.operator ?? 'sum';
        if (
          value.relationId !== undefined ||
          value.aggregandFieldId !== undefined ||
          value.where ||
          value.stages ||
          value.window ||
          (operator !== 'sum' && operator !== 'count') ||
          (operator === 'count' && value.scale !== undefined)
        )
          return refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            'A total of clocked time adds the hours (or counts the entries) clocked on this record: it names no records, field, condition, stage or window.',
          );
        append('rollups', {
          schemaVersion: 'v6',
          fieldId,
          entityId: patch.entity,
          label: value.label,
          source: { kind: 'timeEntries' },
          operator,
          ...(operator === 'sum'
            ? { scale: value.scale ?? DEFAULT_TIME_TOTAL_SCALE }
            : {}),
          maximumLines: value.maximumLines ?? DEFAULT_MAXIMUM_LINES,
          materialize: 'onRead',
        });
        return place(fieldId, value.label);
      }
      if (value.kind === 'total') {
        if (value.relationId === undefined || value.scale !== undefined)
          return refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            value.relationId === undefined
              ? 'Choose the records to total, or the time clocked on this record.'
              : 'Only a total of clocked time names its decimal places.',
          );
        const operator = value.operator ?? 'sum';
        if ((operator === 'count') !== (value.aggregandFieldId === undefined))
          return refusal(
            'CUSTOMIZE_TARGET_NOT_FOUND',
            operator === 'count'
              ? 'A count names no field to add up.'
              : 'Choose the field of the lines to add up or compare.',
          );
        // G13: the conditions become the filter, in the validation language.
        const where = value.where
          ? aggregateFilter(authored, value.where)
          : null;
        if (typeof where === 'string')
          return refusal('CUSTOMIZE_TARGET_NOT_FOUND', where);
        // FAB-GAPS-3 F2: the stages become one more term, by state ID.
        const stages = value.stages
          ? stageFilter(authored, value.relationId, value.stages)
          : null;
        if (typeof stages === 'string')
          return refusal('CUSTOMIZE_TARGET_NOT_FOUND', stages);
        const filter =
          where && stages
            ? {
                ...node,
                kind: 'all',
                terms: [
                  ...(where.kind === 'all' ? (where.terms as Json[]) : [where]),
                  stages,
                ],
              }
            : (where ?? stages);
        append('rollups', {
          schemaVersion: 'v6',
          fieldId,
          entityId: patch.entity,
          label: value.label,
          relationId: value.relationId,
          operator,
          ...(value.aggregandFieldId !== undefined
            ? { aggregandFieldId: value.aggregandFieldId }
            : {}),
          // Every total over one link counts the same number of records.
          maximumLines:
            value.maximumLines ??
            ((authored.rollups ?? []) as readonly Json[]).find(
              (one) => one.relationId === value.relationId,
            )?.maximumLines ??
            DEFAULT_MAXIMUM_LINES,
          materialize: 'onRead',
          ...(filter ? { filter } : {}),
          ...(value.window
            ? {
                window: {
                  fieldId: value.window.fieldId,
                  ...(value.window.from
                    ? { from: windowEnd(value.window.from) }
                    : {}),
                  ...(value.window.to
                    ? { to: windowEnd(value.window.to) }
                    : {}),
                },
              }
            : {}),
        });
        return place(fieldId, value.label);
      }
      const expression = resolve(value.expression, value.scale);
      if (missing !== null)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          `No total or derived total of this record is named ${String(missing)}.`,
        );
      append('derivedTotals', {
        schemaVersion: 'v6',
        fieldId,
        entityId: patch.entity,
        label: value.label,
        expression,
        ...(value.typed ? { typed: value.typed } : {}),
        ...(value.gives ? { gives: value.gives } : {}),
        rounding: 'halfAwayFromZero',
        // A text keeps up to 400 letters; a yes/no or a date has no digits.
        precision: value.gives
          ? value.gives === 'text'
            ? MAXIMUM_SHOWN_TEXT
            : 1
          : (value.precision ?? MAXIMUM_ROLLUP_PRECISION),
        scale: value.gives ? 0 : value.scale,
        ...(value.absentAs ? { absentAs: value.absentAs } : {}),
      });
      return place(fieldId, value.label);
    }
  }
}

/** FORMULAS-1: what a field or a value of the design holds; a number: nothing. */
function heldBy(authored: Json, fieldId: string | null) {
  const shown = (
    authored.derivedTotals === undefined ? [] : list(authored, 'derivedTotals')
  ).find((entry) => entry.fieldId === fieldId);
  if (shown?.gives)
    return shown.gives as Exclude<
      Extract<DerivedValueTerm, { kind: 'field' }>['as'],
      undefined
    >;
  if (
    (authored.dateTimeFields as readonly Json[] | undefined)?.some(
      (entry) => entry.fieldId === fieldId,
    )
  )
    return 'date' as const;
  const field = list(authored, 'fields').find(
    (entry) => entry.fieldId === fieldId,
  );
  const kinds = {
    textFieldType: 'text',
    booleanFieldType: 'yesNo',
    enumFieldType: 'choice',
    dateFieldType: 'date',
  } as const;
  const kind = String((field?.fieldType as Json | undefined)?.kind);
  return Object.hasOwn(kinds, kind)
    ? kinds[kind as keyof typeof kinds]
    : undefined;
}

/** The buying list no longer names an amount the line now works out itself. */
function leaveToTheLine(authored: Json, fieldId: string): void {
  authored.surfaces = list(authored, 'surfaces').map((surface) => {
    const into = (surface.list as Json | undefined)?.ordersInto as
      Json | undefined;
    if (into?.amount !== fieldId) return surface;
    const rest = { ...into };
    delete rest.amount;
    return {
      ...surface,
      list: { ...(surface.list as Json), ordersInto: rest },
    };
  });
}

function readsHeader(term: DerivedValueTerm): boolean {
  switch (term.kind) {
    case 'path':
      return true;
    case 'arithmetic':
      return readsHeader(term.left) || readsHeader(term.right);
    case 'duration':
      return readsHeader(term.from) || readsHeader(term.to);
    case 'shift':
      return readsHeader(term.from) || readsHeader(term.amount);
    case 'least':
    case 'greatest':
      return readsHeader(term.left) || readsHeader(term.right);
    case 'round':
      return readsHeader(term.operand);
    case 'dayCount':
    case 'calendarCount':
      return readsHeader(term.from) || readsHeader(term.to);
    case 'conditional':
      return (
        conditionReadsHeader(term.when) ||
        readsHeader(term.then) ||
        readsHeader(term.else)
      );
    case 'call':
    case 'choose':
    case 'test':
      return formulaChildren(term).some(readsHeader);
    default:
      return false;
  }
}

function conditionReadsHeader(condition: DerivedValueCondition): boolean {
  switch (condition.kind) {
    case 'compare':
      return readsHeader(condition.left) || readsHeader(condition.right);
    case 'not':
      return conditionReadsHeader(condition.term);
    case 'yes':
      return readsHeader(condition.of);
    default:
      return condition.terms.some(conditionReadsHeader);
  }
}

type Condition = NonNullable<
  Extract<
    Extract<SingleCustomizationPatch, { kind: 'addDerivedValue' }>['value'],
    { kind: 'total' }
  >['where']
>[number];

const node = { schemaVersion: 'v6' } as const;

/**
 * G13: a total's conditions as one canonical filter (all must hold), each
 * value typed by the field it is compared with. The compiler's binder
 * decides whether each field belongs to the counted records.
 */
function aggregateFilter(
  authored: Json,
  conditions: readonly Condition[],
): Json | string {
  const fields = list(authored, 'fields');
  const field = (fieldId: string) => ({
    ...node,
    kind: 'field',
    fieldId,
    select: 'value',
  });
  const terms: Json[] = [];
  for (const condition of conditions) {
    const declared = fields.find(
      (entry) => entry.fieldId === condition.fieldId,
    );
    if (!declared) return `No field ${condition.fieldId} to filter on.`;
    if (condition.operator === 'present' || condition.operator === 'absent') {
      const required = {
        ...node,
        kind: 'required',
        operand: field(condition.fieldId),
      };
      terms.push(
        condition.operator === 'present'
          ? required
          : { ...node, kind: 'not', term: required },
      );
      continue;
    }
    if (condition.otherFieldId !== undefined) {
      terms.push({
        ...node,
        kind: 'comparison',
        operator: condition.operator,
        left: field(condition.fieldId),
        right: field(condition.otherFieldId),
      });
      continue;
    }
    if (condition.value === undefined)
      return 'A condition compares with a value or another field.';
    const type = formulaFieldType(
      declared as Parameters<typeof formulaFieldType>[0],
      authored as unknown as Parameters<typeof formulaFieldType>[1],
    );
    const text = condition.value.trim();
    const scalar =
      type?.kind === 'decimal'
        ? { ...type, value: text }
        : type?.kind === 'boolean'
          ? text === 'true' || text === 'false'
            ? { kind: 'boolean', value: text === 'true' }
            : null
          : type?.kind === 'text'
            ? { kind: 'text', value: condition.value }
            : type?.kind === 'integer' || type?.kind === 'date'
              ? { kind: type.kind, value: text }
              : null;
    if (!scalar)
      return `A condition cannot compare ${condition.fieldId} with a value.`;
    terms.push({
      ...node,
      kind: 'comparison',
      operator: condition.operator,
      left: field(condition.fieldId),
      right: { ...node, kind: 'literal', scalar },
    });
  }
  return terms.length === 1 ? terms[0]! : { ...node, kind: 'all', terms };
}

/**
 * FAB-GAPS-3 F2: "only the records in these stages" as one filter term over
 * the counted type's derived state field, compared with STATE IDs (a renamed
 * stage label changes nothing). The counted type is the source of the total's
 * relation. Refusals name the stages the owner can choose.
 */
function stageFilter(
  authored: Json,
  relationId: string,
  labels: readonly string[],
): Json | string {
  const relation = list(authored, 'relations').find(
    (entry) => entry.relationId === relationId,
  );
  const counted = relation
    ? String((relation.sourceEntity as Json).targetId)
    : undefined;
  const entity = list(authored, 'entities').find(
    (entry) => entry.entityId === counted,
  );
  const typeLabel = String(entity?.label ?? counted ?? relationId);
  const machine = list(authored, 'stateMachines').find(
    (entry) =>
      (entry.entity as Json).targetId === counted &&
      entry.lifecycle !== 'retired',
  );
  if (!machine) return `${typeLabel} has no stages to count by.`;
  const states = machine.states as Json[];
  const fieldId = String(
    (machine.stateField as Json | undefined)?.fieldId ??
      String(machine.machineId).replace(':', ':derived_state_field.'),
  );
  const terms: Json[] = [];
  for (const label of new Set(labels)) {
    const state = states.find(
      (entry) =>
        String(entry.label).toLowerCase() === label.trim().toLowerCase(),
    );
    if (!state)
      return `${typeLabel} has no stage "${label}". Its stages are: ${states.map((entry) => String(entry.label)).join(', ')}.`;
    terms.push({
      ...node,
      kind: 'comparison',
      operator: 'equal',
      left: { ...node, kind: 'field', fieldId, select: 'value' },
      right: {
        ...node,
        kind: 'literal',
        scalar: { kind: 'text', value: String(state.stateId) },
      },
    });
  }
  return terms.length === 1 ? terms[0]! : { ...node, kind: 'any', terms };
}

function windowEnd(end: {
  readonly fieldId: string;
  readonly shift?:
    { readonly unit: string; readonly amount: number } | undefined;
  readonly inclusive?: boolean | undefined;
}): Json {
  return {
    fieldId: end.fieldId,
    ...(end.shift && end.shift.amount !== 0 ? { shift: { ...end.shift } } : {}),
    inclusive: end.inclusive ?? true,
  };
}

type BindStatus =
  | { readonly status: 'bound' | 'unknown' }
  | {
      readonly status: 'refused';
      readonly message: string;
      readonly subjectId: string;
    };

/**
 * G16-LINKED-READS-S2 fix round (finding 6): the compile's binder on a
 * package; `unknown` when it does not normalize (its own gate refuses it).
 */
function bindStatus(authored: Json): BindStatus {
  let bound: ReturnType<typeof bindLineTotals>;
  try {
    bound = bindLineTotals(normalizeApplicationPackage(authored));
  } catch {
    return { status: 'unknown' };
  }
  return bound.status === 'refused'
    ? { status: 'refused', message: bound.message, subjectId: bound.subjectId }
    : { status: 'bound' };
}

/** The binding of a package's header reads; `unknown` when it has none. */
export function headerReadsStatus(authored: Json): BindStatus {
  return declaresHeaderReads(authored)
    ? bindStatus(authored)
    : { status: 'unknown' };
}

/**
 * The canonical expression Customize places for an authored term filling a
 * value of `ownScale` places: labels resolved to field IDs (`byLabel`), a
 * division's default places set (FAB-GAPS-2), every other term placed as is.
 * UNIVERSAL-CALCULATIONS-1: the formula editor's live sample result
 * evaluates exactly this expression, so the preview and the stored value
 * read one placement.
 */
export function placeDerivedTerm(
  term: DerivedValueTerm,
  ownScale: number,
  byLabel: (label: string) => string | null = () => null,
): { readonly expression: Json; readonly missing: string | null } {
  let missing: string | null = null;
  // FAB-GAPS-2: the places of the value a division fills when it is the
  // whole value (rounded once); inside a larger expression, six.
  // x 100 keeps two more places in a nested quotient, so the value is
  // rounded once (as ratio-draft.ts does).
  const multiplierPlaces = (term: DerivedValueTerm): number => {
    if (term.kind !== 'arithmetic') return 0;
    const power = (side: DerivedValueTerm): number =>
      side.kind === 'decimalLiteral' && /^10*$/u.test(side.value)
        ? side.value.length - 1
        : 0;
    return Math.max(
      term.operator === 'multiply'
        ? Math.max(power(term.left), power(term.right))
        : 0,
      multiplierPlaces(term.left),
      multiplierPlaces(term.right),
    );
  };
  const nestedScale = ownScale + multiplierPlaces(term);
  // UNIVERSAL-CALCULATIONS-1 fix round (S1): `rounded` is the places of the
  // round a term is the rounded position of (its operand, or a branch of an
  // if/else or min/max there); a quotient there is placed at the round's
  // places and evaluated straight to them by the round's mode.
  const resolve = (
    term: DerivedValueTerm,
    top = false,
    rounded: number | null = null,
    // FORMULAS-1: inside a function, and deeper under a rounding, a division
    // keeps all its places: the evaluator holds it as an exact fraction.
    whole = false,
  ): Json => {
    switch (term.kind) {
      case 'value': {
        const fieldId = byLabel(term.label);
        if (!fieldId) missing ??= term.label;
        return {
          kind: 'field',
          fieldId: fieldId ?? '',
          ...(term.as ? { as: term.as } : {}),
        };
      }
      case 'arithmetic':
        return {
          kind: 'arithmetic',
          operator: term.operator,
          left: resolve(term.left, false, null, whole || rounded !== null),
          right: resolve(term.right, false, null, whole || rounded !== null),
          ...(term.operator === 'divide'
            ? {
                scale:
                  term.scale ??
                  rounded ??
                  (top
                    ? ownScale
                    : whole
                      ? MAXIMUM_QUOTIENT_SCALE
                      : nestedScale),
                rounding: 'halfAwayFromZero',
              }
            : {}),
        };
      // X7: a duration or shift is placed as is, its operands resolved.
      case 'duration':
        return {
          ...term,
          from: resolve(term.from),
          to: resolve(term.to),
        };
      case 'shift':
        return {
          ...term,
          from: resolve(term.from),
          amount: resolve(term.amount),
        };
      // UNIVERSAL-CALCULATIONS-1: placed as is, operands resolved.
      case 'least':
      case 'greatest':
        return {
          kind: term.kind,
          left: resolve(term.left, false, rounded, whole),
          right: resolve(term.right, false, rounded, whole),
        };
      case 'round':
        return {
          ...term,
          operand: resolve(term.operand, false, term.scale, whole),
        };
      // FORMULAS-1: a root or a power that no fraction holds is rounded to the
      // places of the value it fills; inside a larger formula it carries
      // twelve more. (An average is exact; the places are those of its type.)
      case 'call':
        return {
          kind: 'call',
          name: term.name,
          args: term.args.map((arg) => resolve(arg, false, null, true)),
          ...(functionShape(term.name).scaled
            ? {
                scale:
                  term.scale ??
                  (top
                    ? ownScale
                    : Math.min(MAXIMUM_FUNCTION_SCALE, nestedScale + 12)),
              }
            : {}),
        };
      case 'choose':
        return {
          kind: 'choose',
          cases: term.cases.map((one) => ({
            when: resolveCondition(one.when, whole || term.emptyIs === 'no'),
            then: resolve(one.then, false, rounded, whole),
          })),
          ...(term.else
            ? { else: resolve(term.else, false, rounded, whole) }
            : {}),
          ...(term.emptyIs ? { emptyIs: term.emptyIs } : {}),
        };
      case 'test':
        return { kind: 'test', when: resolveCondition(term.when, true) };
      case 'dayCount':
      case 'calendarCount':
        return { ...term, from: resolve(term.from), to: resolve(term.to) };
      case 'conditional':
        return {
          kind: 'conditional',
          when: resolveCondition(term.when, whole || term.emptyIs === 'no'),
          then: resolve(term.then, false, rounded, whole),
          else: resolve(term.else, false, rounded, whole),
          ...(term.emptyIs ? { emptyIs: term.emptyIs } : {}),
        };
      default:
        return { ...term };
    }
  };
  const resolveCondition = (
    condition: DerivedValueCondition,
    whole = false,
  ): Json => {
    switch (condition.kind) {
      case 'compare':
        return {
          kind: 'compare',
          operator: condition.operator,
          left: resolve(condition.left, false, null, whole),
          right: resolve(condition.right, false, null, whole),
        };
      case 'not':
        return { kind: 'not', term: resolveCondition(condition.term, whole) };
      case 'yes':
        return { kind: 'yes', of: resolve(condition.of, false, null, true) };
      default:
        return {
          kind: condition.kind,
          terms: condition.terms.map((one) => resolveCondition(one, whole)),
        };
    }
  };
  return { expression: resolve(term, true), missing };
}
