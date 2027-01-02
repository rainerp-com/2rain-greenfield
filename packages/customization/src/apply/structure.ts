/**
 * BOM-3a: apply "Lines can contain another list" (`declareStructure`,
 * `docs/design-notes/BOM-PLANNING.md` §4.1).
 *
 * The member names an existing optional link on the lines to the same record
 * type and puts the compiled `structure/v1` binding on the lines' create
 * operation, the one writer that adds an edge; declared again, it replaces
 * the binding there. Nothing is minted. Apply says
 * in a sentence what the release check (`structureDeclarationProblem`) would
 * refuse; that check stays the authority.
 */
import { mustBeGiven } from '../../../canonical-model/src/older-may-lack.js';
import {
  STRUCTURE_BINDING_VERSION,
  StructureBinding,
} from '@north-star/canonical-model';
import type { DeclareStructure } from '../structure.js';
import { isLineEntity } from './editor.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
} from './shared.js';

const invalid = (message: string) =>
  refusal('CUSTOMIZE_STRUCTURE_INVALID', message);

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';

const NUMBER_KINDS = new Set([
  'integerFieldType',
  'exactDecimalFieldType',
  'quantityFieldType',
]);

/** Refusal sentences, each said once here. */
export const STRUCTURE_APPLY_SENTENCES = Object.freeze({
  notCompanyOwned:
    'Choose a record type you built that belongs to one company.',
  isLineTable: 'Choose the record type itself, not its lines.',
  lines: 'Choose a lines table of this record type.',
  child: (record: string) =>
    `Choose an optional link on these lines to ${record}. Add one with "Add a link" first if there is none.`,
  quantity: 'Choose a number field on these lines for how many are used.',
  batch:
    'Choose a number field on the record for how many one list makes, or leave it out.',
  item: 'Choose a link on these lines to an Item, or leave it out.',
  makes: 'Choose a link on the record to an Item, or leave it out.',
  isDefault: 'Choose a yes/no field on the record, or leave it out.',
  explode: 'Choose a yes/no field on these lines, or leave it out.',
  writer: (record: string) =>
    `The lines of ${record} have no single way to add a line, so a list inside a list cannot be checked.`,
  title: (record: string) => `${record} has no name field to show in refusals.`,
  rollUpLater:
    'Rolled-up totals such as cost are coming soon; leave them out for now.',
});

export function declareStructure(
  authored: Json,
  patch: DeclareStructure,
): Outcome | null {
  const namespace = namespaceOf(authored);
  const entities = list(authored, 'entities');
  const relations = list(authored, 'relations');
  const fields = list(authored, 'fields');
  const host = entities.find((e) => e.entityId === patch.recordType);
  if (
    !active(host) ||
    !isTenantId(patch.recordType) ||
    host.companyOwnership !== 'entityOwned'
  )
    return invalid(STRUCTURE_APPLY_SENTENCES.notCompanyOwned);
  if (isLineEntity(authored, patch.recordType))
    return invalid(STRUCTURE_APPLY_SENTENCES.isLineTable);
  const recordLabel = String(host.label);
  // `lines` absent (the drafter's shape): the lines table the child link sits on.
  const childSource = targetOf(
    relations.find((r) => r.relationId === patch.child)?.sourceEntity,
  );
  const parent = relations.find((r) =>
    patch.lines !== undefined
      ? r.relationId === patch.lines
      : r.ownership === 'parentScopedChild' &&
        targetOf(r.sourceEntity) === childSource &&
        targetOf(r.targetEntity) === patch.recordType &&
        active(r),
  );
  if (
    !active(parent) ||
    parent.ownership !== 'parentScopedChild' ||
    targetOf(parent.targetEntity) !== patch.recordType
  )
    return invalid(STRUCTURE_APPLY_SENTENCES.lines);
  const lineEntityId = String(targetOf(parent.sourceEntity));
  if (!active(entities.find((e) => e.entityId === lineEntityId)))
    return invalid(STRUCTURE_APPLY_SENTENCES.lines);
  const child = relations.find((r) => r.relationId === patch.child);
  if (
    !active(child) ||
    child.ownership !== 'reference' ||
    child.cardinality !== 'manyToOne' ||
    mustBeGiven(child) ||
    targetOf(child.sourceEntity) !== lineEntityId ||
    targetOf(child.targetEntity) !== patch.recordType
  )
    return invalid(STRUCTURE_APPLY_SENTENCES.child(recordLabel));
  const field = (fieldId: string, owner: string) => {
    const found = fields.find((f) => f.fieldId === fieldId);
    return active(found) && targetOf(found.entity) === owner
      ? found
      : undefined;
  };
  const kindOf = (found: Json | undefined) =>
    String((found?.fieldType as Json | undefined)?.kind ?? '');
  if (!NUMBER_KINDS.has(kindOf(field(patch.quantity, lineEntityId))))
    return invalid(STRUCTURE_APPLY_SENTENCES.quantity);
  if (
    patch.batch !== undefined &&
    !NUMBER_KINDS.has(kindOf(field(patch.batch, patch.recordType)))
  )
    return invalid(STRUCTURE_APPLY_SENTENCES.batch);
  const itemLink = (relationId: string, source: string) => {
    const relation = relations.find((r) => r.relationId === relationId);
    return (
      active(relation) &&
      relation.ownership === 'reference' &&
      targetOf(relation.sourceEntity) === source &&
      targetOf(relation.targetEntity) === `${namespace}:entity.item`
    );
  };
  if (patch.item !== undefined && !itemLink(patch.item, lineEntityId))
    return invalid(STRUCTURE_APPLY_SENTENCES.item);
  if (patch.makes !== undefined && !itemLink(patch.makes, patch.recordType))
    return invalid(STRUCTURE_APPLY_SENTENCES.makes);
  if (
    patch.isDefault !== undefined &&
    kindOf(field(patch.isDefault, patch.recordType)) !== 'booleanFieldType'
  )
    return invalid(STRUCTURE_APPLY_SENTENCES.isDefault);
  if (
    patch.explode !== undefined &&
    kindOf(field(patch.explode, lineEntityId)) !== 'booleanFieldType'
  )
    return invalid(STRUCTURE_APPLY_SENTENCES.explode);
  if (patch.rollUp.length > 0)
    return invalid(STRUCTURE_APPLY_SENTENCES.rollUpLater);
  const creates = list(authored, 'operations').filter(
    (o) =>
      active(o) &&
      (o.effect as Json | undefined)?.kind === 'createRecordEffect' &&
      targetOf((o.effect as Json).entity) === lineEntityId,
  );
  if (creates.length !== 1)
    return invalid(STRUCTURE_APPLY_SENTENCES.writer(recordLabel));
  const create = creates[0]!;
  // A record type with a structure already: this member replaces it (the
  // lines have one parent, so the binding in force is this type's). A
  // structure is changed the way it was made (fix round, finding 2).
  // The record's first field names it (addRecordType makes it required).
  const title = fields
    .filter((f) => active(f) && targetOf(f.entity) === patch.recordType)
    .sort((a, b) => Number(a.orderKey) - Number(b.orderKey))[0];
  if (!title) return invalid(STRUCTURE_APPLY_SENTENCES.title(recordLabel));
  create.structure = StructureBinding.parse({
    bindingVersion: STRUCTURE_BINDING_VERSION,
    entity: patch.recordType,
    lineEntity: lineEntityId,
    lines: String(parent.relationId),
    child: patch.child,
    title: title.fieldId,
    quantity: patch.quantity,
    ...(patch.batch !== undefined ? { batch: patch.batch } : {}),
    ...(patch.item !== undefined ? { item: patch.item } : {}),
    ...(patch.makes !== undefined ? { makes: patch.makes } : {}),
    ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
    ...(patch.explode !== undefined ? { explode: patch.explode } : {}),
  });
  return null;
}
