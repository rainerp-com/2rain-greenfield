import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import { numberingMoves } from '../../../canonical-model/src/field-numbering.js';
import { guardableMachineIds } from '../../../compiler/src/workflows.js';
import { NUMBER_NAME_KEY } from '../../../canonical-model/src/called-by-number.js';
import type { ChangeKindApplyContext } from '../change-kinds/descriptor.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { copyEngineButtons } from './engine-buttons.js';
import {
  firstNumber,
  nameKeys,
  numberingFields,
  numberingProblem,
  ownNumbering,
  sameNumbering,
  writerOf,
} from '../own-numbering.js';
import {
  type Json,
  type Outcome,
  list,
  localOf,
  namespaceOf,
  refusal,
  slug,
  version,
} from './shared.js';

const targetOf = (value: unknown) =>
  String((value as Json | undefined)?.targetId);

/**
 * NUMBER-OWN-1: the server numbers the records of a type the owner built, with
 * the number engine invoices and orders use. It writes one `numbering`
 * declaration, on a new field or on a text field the type already has, and
 * takes that field out of every form. No permission and no action is added.
 */
export function applyNumbering(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareNumbering' }>,
  { addField, previous }: Pick<ChangeKindApplyContext, 'addField' | 'previous'>,
): Outcome | null {
  const refuse = (sentence: string) =>
    refusal('CUSTOMIZE_NUMBERING_INVALID', sentence);
  const problem = numberingProblem(authored, patch.entity);
  if (problem) return refuse(problem);
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  )!;
  const type = String(entity.label);
  const mine = () =>
    list(authored, 'fields').filter(
      (f) => f.lifecycle !== 'retired' && targetOf(f.entity) === patch.entity,
    );
  // SMALL-GAPS-275: one number at the first save, and one that actions give.
  // The assistant names an action by its operation, as its list does.
  const able = patch.onMoves?.length
    ? numberingMoves(
        authored,
        patch.entity,
        guardableMachineIds(authored as never),
      )
    : [];
  const onMoves = patch.onMoves?.length
    ? [
        ...new Set(
          patch.onMoves.map(
            (id) =>
              able.find((one) => one.operationIds.includes(id))?.transitionId ??
              id,
          ),
        ),
      ]
    : null;
  const owns = mine().filter((f) => ownNumbering(f));
  const numbered = patch.remove
    ? patch.numberField
      ? owns.find((f) => f.fieldId === patch.numberField)
      : owns[0]
    : owns.find((f) => Boolean(ownNumbering(f)!.onMoves) === Boolean(onMoves));
  if (patch.remove) {
    if (owns.length > 1 && !patch.numberField)
      return refuse(
        `${type} has two numbers: ${owns.map((f) => `“${String(f.label)}”`).join(' and ')}. Choose which one stops.`,
      );
    if (!numbered) return refuse(`${type} is not numbered by itself.`);
    delete numbered.numbering;
    showOnForms(authored, patch.entity, numbered);
    return null;
  }
  if (patch.prefix === undefined || patch.start === undefined)
    return refuse(
      'Give the letters the number starts with and the first number, for example J and 0101.',
    );
  const start = Number(patch.start);
  if (start < 1)
    return refuse('The first number is 1 or higher, for example 0001.');
  if (patch.numberField !== undefined && patch.label !== undefined)
    return refuse(
      'Choose a field the number stands in or name a new one, not both.',
    );
  if (onMoves) {
    if (onMoves.some((id) => !able.some((one) => one.transitionId === id)))
      return refuse(
        `Choose an action of ${type} that only a person makes. What the system does itself, or a customer’s answer on a link, would give no number.`,
      );
    if (patch.earlier === 'inOrder')
      return refuse(
        `A number that an action gives is given only by that action. ${type} records from before stay without one until it is made.`,
      );
    if (patch.name)
      return refuse(
        `${type} records have no such number until the action is made, so they cannot be called by it.`,
      );
  }
  const alike = owns.find(
    (f) => f !== numbered && ownNumbering(f)!.prefix === patch.prefix,
  );
  if (alike)
    return refuse(
      `“${String(alike.label)}” of ${type} starts with ${patch.prefix} already. Give this number other letters, so that the two are told apart.`,
    );
  let field: Json;
  if (numbered) {
    if (
      (patch.numberField !== undefined &&
        patch.numberField !== numbered.fieldId) ||
      (patch.label !== undefined && patch.label.trim() !== numbered.label)
    )
      return refuse(
        `${type} is already numbered in “${String(numbered.label)}”. Change its letters or first number there, or take the numbering off first.`,
      );
    field = numbered;
  } else if (patch.numberField !== undefined) {
    const found = numberingFields(authored, patch.entity).find(
      (f) => f.fieldId === patch.numberField,
    );
    if (!found)
      return refuse(
        `Choose one of the listed text fields of ${type}, or name a new field.`,
      );
    const writer = writerOf(authored, String(found.fieldId));
    if (onMoves && found.businessKey && found.businessKey !== 'none')
      return refuse(
        `“${String(found.label)}” must be different on every ${type} record already, so an action cannot give it. Name a new field instead.`,
      );
    if (onMoves && mustBeGiven(found))
      return refuse(
        `“${String(found.label)}” must be filled in on every ${type} record, so it cannot wait for an action. Name a new field instead.`,
      );
    if (writer)
      return refuse(
        `“${writer}” fills “${String(found.label)}” or asks for it, so the number cannot stand there. Choose another field, name a new one, or change “${writer}” first.`,
      );
    field = found;
  } else {
    const label = patch.label?.trim() ?? 'Number';
    if (mine().some((f) => String(f.label) === label))
      return refuse(
        `${type} already has a field called “${label}”. Choose it as the field the number stands in, or give the new one another name.`,
      );
    const added = addField(
      authored,
      {
        kind: 'addField',
        entity: patch.entity,
        field: {
          label,
          type: 'text',
          // An action's number is kept apart by its series' lock alone.
          ...(!onMoves && {
            unique:
              entity.companyOwnership === 'entityOwned'
                ? 'company'
                : 'everywhere',
          }),
        },
      },
      previous,
    );
    if (added) return added;
    field = mine().at(-1)!;
    if (patch.name && patch.earlier !== 'inOrder')
      return refuse(
        `If ${type} records are called by a new number, the ones that are there already need one too: choose that they get one in order.`,
      );
  }
  const everywhere =
    (field.businessKey as Json | undefined)?.scope === 'everywhere';
  const numbering = {
    kind: 'documentSequence',
    sequenceId: `${namespaceOf(authored)}:sequence.${localOf(String(field.fieldId))}`,
    prefix: patch.prefix,
    minimumDigits: patch.start.length,
    start,
    scope:
      entity.companyOwnership === 'entityOwned' && !everywhere
        ? 'legalEntity'
        : 'tenant',
    ...(onMoves && { onMoves }),
    ...(patch.earlier === 'inOrder' && { earlier: 'inOrder' as const }),
    ...(patch.notCounted !== undefined && { notCounted: patch.notCounted }),
  } as const;
  const named = nameKeys(authored, patch.entity)[0] === field.fieldId;
  if (sameNumbering(ownNumbering(field), numbering) && (named || !patch.name))
    return refuse(
      `${type} is already numbered by itself from ${firstNumber(numbering)}.`,
    );
  const only = imports(authored, patch.entity).find(
    ({ fields }) => fields.length === 1 && fields[0]!.fieldId === field.fieldId,
  );
  if (only)
    return refuse(
      `“${only.label}” brings nothing but “${String(field.label)}” in from a file, so it could bring nothing any more. Add another field to it, or take it off first.`,
    );
  field.numbering = numbering;
  hideFromForms(authored, String(field.fieldId));
  if (patch.name && !named) callByNumber(authored, patch.entity, field);
  copyEngineButtons(authored, patch.buttons);
  return null;
}

/** The pages that bring records of a type in from a file. */
const imports = (authored: Json, entityId: string) =>
  list(authored, 'surfaces').flatMap((surface) => {
    const declared = surface.recordImport as Json | undefined;
    return declared?.entityId === entityId
      ? [
          {
            label: String(surface.label),
            declared,
            fields: declared.fields as Json[],
          },
        ]
      : [];
  });

/** Nobody types an assigned number, so no form asks for it, and no file. */
function hideFromForms(authored: Json, fieldId: string): void {
  for (const surface of list(authored, 'surfaces')) {
    const file = surface.recordImport as Json | undefined;
    if (file)
      file.fields = (file.fields as Json[]).filter(
        (entry) => entry.fieldId !== fieldId,
      );
    const editor = surface.documentEditor as Json | undefined;
    for (const key of ['headerFields', 'createValues'])
      if (Array.isArray(editor?.[key]))
        editor[key] = (editor[key] as Json[]).filter(
          (entry) => entry.fieldId !== fieldId,
        );
    const form = surface.form as Json | undefined;
    if (Array.isArray(form?.fields)) {
      const kept = (form.fields as Json[]).filter(
        (entry) => entry.fieldId !== fieldId,
      );
      if (kept.length) form.fields = kept;
      else delete form.fields;
      if (Object.keys(form).every((k) => k === 'kind' || k === 'schemaVersion'))
        delete surface.form;
    }
  }
}

/** Once the numbering is off, a person fills the field again, or a file. */
function showOnForms(authored: Json, entityId: string, field: Json): void {
  for (const { declared, fields } of imports(authored, entityId))
    declared.fields = [...fields, { fieldId: field.fieldId }];
  const form = list(authored, 'surfaces').find(
    (surface) =>
      surface.surfaceId ===
      `${namespaceOf(authored)}:surface.${localOf(entityId)}_form`,
  );
  if (!form) return;
  const editor = form.documentEditor as Json | undefined;
  const entry = { fieldId: field.fieldId, label: field.label };
  if (editor) (editor.headerFields as Json[]).push(entry);
  else if (Array.isArray((form.form as Json | undefined)?.fields))
    ((form.form as Json).fields as Json[]).push(entry);
}

/** The ID, or the first free one behind it: another field of the type was
 * numbered before, and records are still found by it. */
function free(id: string, taken: readonly unknown[]): string {
  let next = id;
  for (let at = 2; taken.includes(next); at += 1) next = `${id}_${String(at)}`;
  return next;
}

/**
 * The number becomes what a record is called by. Pages, pickers and links read
 * the first name key of the type; a link another type already shows names the
 * field itself, so it is pointed at the number too, where its read has it.
 */
function callByNumber(authored: Json, entityId: string, field: Json): void {
  const fieldId = String(field.fieldId);
  const old = nameKeys(authored, entityId)[0];
  const namespace = namespaceOf(authored);
  const queries = list(authored, 'queries');
  const resolve = queries.find(
    (q) =>
      q.lifecycle !== 'retired' &&
      q.queryType === 'resolve' &&
      targetOf(q.sourceEntity) === entityId,
  );
  if (!resolve) return;
  const reference = () => ({
    kind: 'fieldReference',
    schemaVersion: version,
    targetId: fieldId,
  });
  const keys = (resolve.resolveMatchKeys as Json[]).filter(
    (key) => targetOf(key.field) !== fieldId,
  );
  keys.sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
  resolve.resolveMatchKeys = [
    {
      authority: 'advisory',
      field: reference(),
      kind: 'resolveMatchKey',
      matchKeyId: free(
        `${namespace}:resolve-key.${localOf(entityId)}_${NUMBER_NAME_KEY}`,
        keys.map((key) => key.matchKeyId),
      ),
      schemaVersion: version,
    },
    ...keys,
  ].map((key, at) => ({ ...key, orderKey: (at + 1) * 10 }));
  const selections = resolve.selections as Json[];
  if (!selections.some((s) => targetOf(s.field) === fieldId))
    selections.push({
      field: reference(),
      kind: 'querySelection',
      orderKey: Math.max(0, ...selections.map((s) => Number(s.orderKey))) + 10,
      schemaVersion: version,
      selectionId: free(
        `${namespace}:selection.${localOf(entityId)}_resolve_${slug(NUMBER_NAME_KEY)}`,
        selections.map((s) => s.selectionId),
      ),
    });
  const reads = (queryId: unknown) =>
    queries.some(
      (q) =>
        q.queryId === queryId &&
        ((q.selections ?? []) as Json[]).some(
          (s) => targetOf(s.field) === fieldId,
        ),
    );
  const relabel = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(relabel);
    if (typeof value !== 'object' || value === null) return;
    const node = value as Json;
    if (
      targetOf(node.labelField) === old &&
      reads(targetOf(node.query)) &&
      old !== undefined
    )
      node.labelField = reference();
    if (
      Array.isArray(node.labelFieldIds) &&
      node.labelFieldIds.includes(old) &&
      reads(node.queryId) &&
      (node.getQueryId === undefined || reads(node.getQueryId))
    )
      node.labelFieldIds = [fieldId, ...(node.labelFieldIds as string[])].slice(
        0,
        3,
      );
    Object.values(node).forEach(relabel);
  };
  for (const surface of list(authored, 'surfaces')) {
    relabel(surface);
    const columns = (surface.list as Json | undefined)?.columns as
      Json[] | undefined;
    const title = columns?.find((c) => c.role === 'title' && c.field === old);
    const number = columns?.find((c) => c.field === fieldId);
    if (!columns || !title || !number) continue;
    title.role = 'value';
    number.role = 'title';
    // First in the list: before the column that was the name.
    const order = [number, ...columns.filter((c) => c !== number)];
    const orders = columns.map((c) => Number(c.orderKey)).sort((a, b) => a - b);
    const priorities = columns
      .map((c) => Number(c.priority))
      .sort((a, b) => a - b);
    order.forEach((column, at) => {
      column.orderKey = orders[at];
      column.priority = priorities[at];
    });
    (surface.list as Json).columns = order;
  }
}
