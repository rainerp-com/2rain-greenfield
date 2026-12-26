import {
  COST_OBJECT_BINDING_VERSION,
  LEDGER_DIMENSION_BINDING_VERSION,
} from '../../../canonical-model/src/document-posting-schema.js';
import { LEDGER_GENERAL_LEDGER_CAPABILITY } from '../../../canonical-model/src/ledger-document-posting.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { isLineEntity, linkTarget } from './editor.js';
import {
  type Json,
  type Outcome,
  list,
  namesNoRecord,
  nextOrder,
  refusal,
} from './shared.js';

/** Persist the target, source and relation choices by ID so a replay cannot
 * silently bind the posting to a different type. The compiler verifies the FK
 * and the exact get against the materialized release.
 *
 * COST-MANY-1: a manual journal names one record type, and it was the only way
 * in, so only one type could collect costs. Without a journal the member marks
 * the type alone: stock taken for it, a bill line or a posting rule that links
 * to it can then carry its cost. A journal already bound keeps its type. */
export function declareJournalCostObject(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'declareJournalCostObject' }
  >,
): Outcome | null {
  const { operationId, relationId, scope } = patch;
  if (
    operationId === undefined ||
    relationId === undefined ||
    scope === undefined
  )
    return collectCosts(authored, patch.entityId);
  const op = list(authored, 'operations').find(
    (o) => o.operationId === operationId && o.lifecycle !== 'retired',
  );
  const binding = op?.documentPosting as Json | undefined;
  const reject = (message: string) =>
    refusal('CUSTOMIZE_POSTING_CONFLICT', message);
  if (
    binding?.engine !== LEDGER_GENERAL_LEDGER_CAPABILITY ||
    !namesNoRecord(binding)
  )
    return reject('Choose a manual journal without a cost-object binding.');
  const target = linkTarget(authored, patch.entityId);
  if (!target?.companyOwned)
    return reject('The cost object needs a company-scoped record read.');
  const relations = list(authored, 'relations');
  const parent = relations.find(
    (r) => r.relationId === (binding.lines as Json).relation,
  );
  const sourceId =
    scope === 'header'
      ? (binding.header as Json).entity
      : (parent?.sourceEntity as Json | undefined)?.targetId;
  if (!sourceId) return reject('The journal has no matching source.');
  const existing = relations.find((r) => r.relationId === relationId);
  if (existing) {
    if (
      existing.ownership !== 'reference' ||
      existing.cardinality !== 'manyToOne' ||
      existing.lifecycle === 'retired' ||
      (existing.sourceEntity as Json).targetId !== sourceId ||
      (existing.targetEntity as Json).targetId !== patch.entityId
    )
      return reject('The recorded relation has a different source or target.');
  } else {
    if (
      !relationId.startsWith(
        String(sourceId).split(':')[0] + ':relation.custom_',
      )
    )
      return reject('A new journal link needs a tenant relation ID.');
    const ref = (targetId: unknown) => ({
      kind: 'entityReference',
      schemaVersion: 'v6',
      targetId,
    });
    relations.push({
      kind: 'relationDefinition',
      schemaVersion: 'v6',
      relationId,
      sourceEntity: ref(sourceId),
      targetEntity: ref(patch.entityId),
      ownership: 'reference',
      cardinality: 'manyToOne',
      archiveBehavior: 'restrict',
      joinEligibility: 'query',
      orderKey: nextOrder(
        relations.filter((r) => (r.sourceEntity as Json).targetId === sourceId),
      ),
      required: false,
    });
  }
  const types = (authored.costObjects ??= []) as Json[];
  if (!types.some((t) => t.entityId === patch.entityId))
    types.push({ entityId: patch.entityId });
  // SHOP-RESULT-1A: beside the company's own kinds it is one more of them.
  if (binding.bindingVersion === LEDGER_DIMENSION_BINDING_VERSION)
    binding.dimensions = [
      ...(binding.dimensions as Json[]),
      { dimensionId: 'costObject', scope, relationId },
    ].sort((a, b) =>
      String((a as Json).dimensionId) < String((b as Json).dimensionId)
        ? -1
        : 1,
    );
  else {
    binding.bindingVersion = COST_OBJECT_BINDING_VERSION;
    binding.costObject = { scope, relationId };
  }
  for (const surface of list(authored, 'surfaces')) {
    const editor = surface.documentEditor as Json | undefined;
    if (!editor || editor.parentRelationId !== parent?.relationId) continue;
    const links = (editor[
      scope === 'header' ? 'headerRelations' : 'lineRelations'
    ] ??= []) as Json[];
    if (!links.some((l) => l.fieldId === relationId))
      links.push({
        fieldId: relationId,
        label: 'Cost object',
        reference: {
          queryId: target.queryId,
          getQueryId: target.getQueryId,
          labelFieldIds: [target.fieldId],
        },
      });
  }
  return null;
}

/** Marks a record type as one that collects costs. */
export function collectCosts(authored: Json, entityId: string): Outcome | null {
  const reject = (message: string) =>
    refusal('CUSTOMIZE_POSTING_CONFLICT', message);
  if (!linkTarget(authored, entityId)?.companyOwned)
    return reject('The cost object needs a company-scoped record read.');
  // An invoice line is raised from one record; a line beside it would be two.
  if (isLineEntity(authored, entityId))
    return reject('A line belongs to its record, which collects the costs.');
  const types = (authored.costObjects ??= []) as Json[];
  if (types.some((type) => type.entityId === entityId))
    return reject('This record type already collects costs.');
  types.push({ entityId });
  return null;
}
