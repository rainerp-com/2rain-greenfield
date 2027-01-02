import { askedOfNobody } from '../../../canonical-model/src/older-may-lack.js';
import { normalizeApplicationPackage } from '../../../canonical-model/src/index.js';
import { bindLineTotals } from '../../../canonical-model/src/line-totals.js';
import { startingValues } from '../../../canonical-model/src/starting-value-schema.js';
import type { StartingValueDeclaration } from '../../../canonical-model/src/starting-value-schema.js';
import type { CustomField, SingleCustomizationPatch } from '../patch.js';
import { everyPlaceField, NAME_ROOM } from '../price-list-source.js';
import {
  CHOSEN_BEFORE,
  linkNames,
  pricedKindOf,
  startingKindOf,
  THIS_RECORD,
} from '../starting-value-offers.js';
import { startingPrice, startsFromPrice } from './starting-price.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
  slug,
  version,
} from './shared.js';

const targetOf = (value: unknown) => String((value as Json).targetId);

/**
 * LOOKUP-KEEP-1: one field that starts from a linked record: the declaration,
 * and beside the field the two the server writes its evidence in. They are on
 * the record page and never on a form. No permission, action or record is
 * written. What does not hold together is said by the compiler's own binder.
 */
export function applyStartingValue(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareStartingValue' }>,
  /** Adds a field as "Add fields" does. Handed in, because a kind that loads
   * the field module closes a circle of imports. */
  addField: (
    authored: Json,
    entity: string,
    field: CustomField,
  ) => Outcome | null,
  /** Other changes of Customize, for the same reason. */
  make: Parameters<typeof startingPrice>[4],
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_STARTING_VALUE_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity && row.lifecycle !== 'retired',
  );
  const field = list(authored, 'fields').find(
    (row) =>
      row.fieldId === patch.fieldId &&
      targetOf(row.entity) === patch.entity &&
      row.lifecycle !== 'retired',
  );
  // LINK-START-1: or a link of it.
  const link = field
    ? undefined
    : list(authored, 'relations').find(
        (row) =>
          row.relationId === patch.fieldId &&
          targetOf(row.sourceEntity) === patch.entity &&
          row.lifecycle !== 'retired',
      );
  if (
    !entity ||
    (!field && !link) ||
    (!isTenantId(patch.entity) && !/\.custom_/u.test(patch.fieldId))
  )
    return fail(
      'Choose a field or a link of a record type you built, or one you added to a built-in record type.',
    );
  const nameOfLink = linkNames(authored);
  const label = field ? String(field.label) : nameOfLink(patch.fieldId);
  const all = (authored.resolvedValues ?? []) as Json[];
  const known = all.findIndex(
    (rule) =>
      startingValues([rule]).length > 0 && rule.fieldId === patch.fieldId,
  );
  if (patch.remove) {
    if (known < 0)
      return fail(`“${label}” does not start from another record.`);
    all.splice(known, 1);
    if (all.length === 0) delete authored.resolvedValues;
    return null;
  }
  const kind = field ? startingKindOf(authored, field) : { added: null };
  if (!kind)
    return fail(
      `“${label}” cannot start from a linked record: the system writes it, or a person gives it.`,
    );
  if (patch.from === undefined)
    return fail(`Choose what “${label}” starts as.`);
  if (patch.otherwise !== undefined && patch.otherwiseAmount !== undefined)
    return fail(
      'Where there is nothing to look up, choose another field or give a set amount, not both.',
    );
  if (patch.otherwiseNext !== undefined && patch.otherwise === undefined)
    return fail(
      'Say first what it starts as where there is none, then where there is none there either.',
    );
  const labelOf = (key: 'fields' | 'entities', id: string) =>
    String(
      list(authored, key).find(
        (row) => row[key === 'fields' ? 'fieldId' : 'entityId'] === id,
      )?.label ?? id,
    );
  const pair = (value: string) => {
    const parts = value.split(' ');
    const [relationId = '', through] =
      parts.length > 2 ? parts : [parts[0]!, undefined];
    const fieldId = parts.at(-1)!;
    const isField = list(authored, 'fields').some(
      (row) => row.fieldId === fieldId,
    );
    const what = isField ? labelOf('fields', fieldId) : nameOfLink(fieldId);
    return {
      relationId,
      ...(through === undefined ? {} : { through }),
      fieldId,
      name:
        relationId === THIS_RECORD
          ? what
          : [
              what,
              ...(through === undefined ? [] : [nameOfLink(through)]),
              nameOfLink(relationId),
            ].join(' of '),
    };
  };
  const placed = ({
    relationId,
    through,
    fieldId,
  }: ReturnType<typeof pair>) => ({
    relationId,
    ...(through === undefined ? {} : { through }),
    fieldId,
  });
  const remembers = patch.from === CHOSEN_BEFORE;
  if (remembers) {
    if (!patch.same?.length)
      return fail(
        `Choose what has to be the same, so that “${label}” starts as what was chosen before.`,
      );
    if (
      [
        patch.markUp,
        patch.percent,
        patch.atLeast,
        patch.otherwiseAmount,
        patch.places,
      ].some((one) => one !== undefined)
    )
      return fail(
        'What was chosen before is taken as it is: leave the mark-up, the lowest value and the set amount empty.',
      );
  } else if (
    patch.same?.length ||
    patch.notIn?.length ||
    patch.recordDay ||
    patch.guess
  )
    return fail(
      'What has to be the same, the stages that do not count, the day of a record and a guess belong to “what was chosen before”. Choose that, or leave them empty.',
    );
  const priced = startsFromPrice(patch.from);
  if (priced && !field)
    return fail('Only an amount starts from a price; a link does not.');
  if (priced && (patch.otherwiseNext !== undefined || patch.suggest))
    return fail(
      'A price is asked in one place and filled in: leave the further places and “only suggest” empty.',
    );
  if (patch.places !== undefined) {
    if (!priced)
      return fail('Only a price asks for a field that keeps more places.');
    const more = placesField(authored, patch, field!, addField);
    if (typeof more !== 'string') return more;
    return applyStartingValue(
      authored,
      { ...patch, fieldId: more, places: undefined },
      addField,
      make,
    );
  }
  const price = priced
    ? startingPrice(authored, patch, field!, nameOfLink, make)
    : null;
  if (typeof price === 'string') return fail(price);
  if (price && !('prices' in price)) return price;
  if (
    !price &&
    [patch.quantityField, patch.whose, patch.day, patch.lastPrice].some(
      (one) => one !== undefined,
    )
  )
    return fail(
      'The quantity, whose price it is, the day and the last price paid belong to a price. Choose the price lists or the supplier prices to start from, or leave them empty.',
    );
  const from: ReturnType<typeof pair> = remembers
    ? {
        relationId: THIS_RECORD,
        fieldId: patch.fieldId,
        name: 'What was chosen before',
      }
    : price
      ? { relationId: '', fieldId: '', name: '' }
      : pair(patch.from);
  const atLeast = patch.atLeast === undefined ? null : pair(patch.atLeast);
  if (atLeast && atLeast.relationId !== from.relationId)
    return fail(
      'The lowest value is another field of the same linked record it starts from.',
    );
  if (patch.percent !== undefined) {
    if (patch.markUp !== undefined)
      return fail('Choose a percentage or a mark-up table, not both.');
    if (Number(patch.percent) === 0 || Number(patch.percent) <= -100)
      return fail(
        'Give a percentage that is not 0 and takes off less than everything, such as 25 or -10.',
      );
  }
  const second = patch.otherwise === undefined ? null : pair(patch.otherwise);
  const third =
    patch.otherwiseNext === undefined ? null : pair(patch.otherwiseNext);
  const otherwise = third ?? second;
  const next = third && second ? [second] : [];
  if ([second, third].some((one) => one?.relationId === THIS_RECORD))
    return fail(
      'Where there is none, choose a field of a linked record or a set amount.',
    );
  const [table = '', upTo = '', percent = ''] = patch.markUp?.split(' ') ?? [];

  // The evidence, once: a rule taken off and set again finds it where it was.
  // Beside an exact price they tell that price too.
  const told = field?.tellsFieldId as string | undefined;
  const evidence = (words: string, added: Json): string | Outcome => {
    const name = `${label.slice(0, NAME_ROOM).trim()} ${words}`;
    const wanted = `${patch.entity.replace(':entity.', isTenantId(patch.entity) ? ':field.' : ':field.custom_')}_${slug(name)}`;
    if (!list(authored, 'fields').some((row) => row.fieldId === wanted)) {
      const refused = addField(authored, patch.entity, {
        ...added,
        label: name,
      } as CustomField);
      if (refused) return refused;
      offForms(authored, patch.entity, wanted);
      if (told) onlyBeside(authored, wanted, told);
    }
    if (told) tells(authored, wanted, told);
    return wanted;
  };
  const added = remembers
    ? null
    : price
      ? pricedKindOf(authored, field!)
      : kind.added;
  /** "field", or "link field" of the record a line stands on. */
  const same = (patch.same ?? []).map((value) => {
    const parts = value.split(' ');
    const id = parts.at(-1)!;
    const isField = list(authored, 'fields').some((row) => row.fieldId === id);
    const above =
      parts.length > 1 &&
      list(authored, 'relations').find((row) => row.relationId === parts[0]);
    return {
      via: parts.slice(0, -1),
      fieldId: id,
      name: `${isField ? labelOf('fields', id) : nameOfLink(id)}${above ? ` of ${labelOf('entities', targetOf(above.targetEntity))}` : ''}`,
    };
  });
  const kept = added ? evidence('looked up', added as Json) : null;
  if (kept !== null && typeof kept !== 'string') return kept;
  const basis = evidence('comes from', { type: 'text' });
  if (typeof basis !== 'string') return basis;

  const rule: StartingValueDeclaration = {
    kind: 'start',
    schemaVersion: version,
    entityId: patch.entity,
    fieldId: patch.fieldId,
    ...(from.relationId === THIS_RECORD ? {} : { relationId: from.relationId }),
    ...(from.through === undefined ? {} : { through: from.through }),
    sourceFieldId: from.fieldId,
    ...(remembers
      ? {
          remembers: {
            same: same.map(({ via, fieldId }) => ({ via, fieldId })),
            ...(patch.notIn?.length ? { notIn: [...patch.notIn].sort() } : {}),
            ...(patch.recordDay === undefined
              ? {}
              : {
                  day: {
                    via: patch.recordDay.split(' ').slice(0, -1),
                    fieldId: patch.recordDay.split(' ').at(-1)!,
                  },
                }),
            ...(patch.guess ? { guess: true as const } : {}),
          },
        }
      : {}),
    ...(next.length ? { next: next.map(placed) } : {}),
    ...(otherwise
      ? { otherwise: { kind: 'linked', ...placed(otherwise) } }
      : patch.otherwiseAmount !== undefined
        ? { otherwise: { kind: 'fixed', value: patch.otherwiseAmount } }
        : {}),
    ...(patch.markUp
      ? {
          bands: {
            entityId: table,
            upToFieldId: upTo,
            percentFieldId: percent,
          },
        }
      : {}),
    ...(patch.percent === undefined ? {} : { percent: patch.percent }),
    ...(atLeast ? { atLeastFieldId: atLeast.fieldId } : {}),
    basisFieldId: basis,
    ...(patch.suggest ? { suggest: true as const } : {}),
    ...(kept === null ? {} : { referenceValueFieldId: kept }),
    names: {
      source: from.name,
      ...(remembers ? { same: same.map(({ name }) => name) } : {}),
      ...(next.length ? { next: next.map(({ name }) => name) } : {}),
      ...(otherwise
        ? { otherwise: otherwise.name }
        : patch.otherwiseAmount !== undefined
          ? { otherwise: 'Set amount' }
          : {}),
      ...(patch.markUp
        ? { bands: labelOf('entities', table), upTo: labelOf('fields', upTo) }
        : {}),
      ...(atLeast ? { atLeast: atLeast.name } : {}),
    },
    ...(price ?? {}),
  };
  if (known >= 0 && JSON.stringify(all[known]) === JSON.stringify(rule))
    return fail(`“${label}” already starts as this.`);
  const before = bindStatus(authored);
  if (known >= 0) all[known] = rule as unknown as Json;
  else all.push(rule as unknown as Json);
  authored.resolvedValues = all;
  const after = bindStatus(authored);
  if (after.status === 'unknown' && before.status !== 'unknown')
    return fail(
      'Choose from the listed fields and mark-ups, as they are listed.',
    );
  return after.status === 'refused' &&
    (after.subjectId === patch.fieldId || before.status === 'bound')
    ? fail(
        `${after.message}${fixFirst(authored, patch.fieldId, after.message, rule.prices?.currency?.fieldId)}`,
      )
    : null;
}

/** "Price exact": a number beside the field that keeps every place a price may
 * have. The amount of the line is then quantity times this one. The price it
 * stands for may be empty from now on, or no line could be saved with the exact
 * one alone; and it is hidden wherever that price is, from roles and on pages,
 * since it is the same price. */
function placesField(
  authored: Json,
  patch: { readonly entity: string },
  field: Json,
  addField: Parameters<typeof applyStartingValue>[2],
): string | Outcome {
  const price = String(field.fieldId);
  const { name, fieldId } = everyPlaceField(patch.entity, String(field.label));
  if (!list(authored, 'fields').some((row) => row.fieldId === fieldId)) {
    const refused = addField(authored, patch.entity, {
      label: name,
      type: 'exactDecimal',
      precision: 38,
      scale: 18,
    } as unknown as CustomField);
    if (refused) return refused;
    onlyBeside(authored, fieldId, price);
  }
  tells(authored, fieldId, price);
  askedOfNobody(field);
  return fieldId;
}

/** The field says which one it tells, so that it is hidden from whom that one
 * is, whenever that is decided and whether a rule fills it or not. */
function tells(authored: Json, fieldId: string, tellsFieldId: string): void {
  list(authored, 'fields').find(
    (row) => row.fieldId === fieldId,
  )!.tellsFieldId = tellsFieldId;
}

/** Names the currency that must be fixed first, and how. */
function fixFirst(
  authored: Json,
  fieldId: string,
  message: string,
  /** Of a plain number that starts from a price. */
  stored?: string,
): string {
  if (!message.includes('declared create-only and required')) return '';
  const named = list(authored, 'entities')
    .flatMap(
      (entity) =>
        ((entity.reportSource as Json | undefined)?.amounts ?? []) as Json[],
    )
    .find((amount) => amount.fieldId === fieldId)?.currency as Json | undefined;
  const currency = list(authored, 'fields').find(
    (row) => row.fieldId === (named?.fieldId ?? stored),
  );
  if (!currency) return '';
  const owner = list(authored, 'entities').find(
    (row) => row.entityId === targetOf(currency.entity),
  );
  return ` Fix “${String(currency.label)}” of ${String(owner?.label)} at creation first (a required field, “fixed at creation”): otherwise an amount looked up in one currency could become one in another.`;
}

/** What the compiler's own binder says of the package as it stands. */
function bindStatus(authored: Json):
  | { readonly status: 'bound' | 'unknown' }
  | {
      readonly status: 'refused';
      readonly message: string;
      readonly subjectId: string;
    } {
  try {
    const bound = bindLineTotals(normalizeApplicationPackage(authored));
    return bound.status === 'refused'
      ? {
          status: 'refused',
          message: bound.message,
          subjectId: bound.subjectId,
        }
      : { status: 'bound' };
  } catch {
    return { status: 'unknown' };
  }
}

/** What only the server writes is asked on no form, and is no list column. */
function offForms(authored: Json, entityId: string, fieldId: string): void {
  const without = (rows: unknown) =>
    (rows as Json[]).filter((row) => (row.fieldId ?? row.field) !== fieldId);
  for (const surface of list(authored, 'surfaces')) {
    const form = surface.form as Json | undefined;
    if (form?.fields) {
      form.fields = without(form.fields);
      dropEmptyForm(surface);
    }
    const editor = surface.documentEditor as Json | undefined;
    if (editor) {
      editor.headerFields = without(editor.headerFields);
      editor.lineFields = without(editor.lineFields);
    }
    const columns = surface.list as Json | undefined;
    if (columns?.columns) columns.columns = without(columns.columns);
  }
}

/** `addField` gave the surface a form for one field that is gone: none again. */
function dropEmptyForm(surface: Json): void {
  const form = surface.form as Json | undefined;
  if (!form) return;
  if ((form.fields as Json[] | undefined)?.length === 0) delete form.fields;
  if (Object.keys(form).every((key) => /^(?:kind|schemaVersion)$/u.test(key)))
    delete surface.form;
}

/** Takes a field off every form, list and table that does not show `beside`. */
function onlyBeside(authored: Json, fieldId: string, beside: string): void {
  const named = (row: unknown) =>
    (row as Json | null)?.fieldId ?? (row as Json | null)?.field;
  const clean = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return;
    if (Array.isArray(value) && !value.some((row) => named(row) === beside)) {
      const at = value.findIndex((row) => named(row) === fieldId);
      if (at >= 0) value.splice(at, 1);
    }
    Object.values(value).forEach(clean);
  };
  for (const surface of list(authored, 'surfaces')) {
    clean(surface);
    dropEmptyForm(surface);
  }
}
