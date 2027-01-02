import { paperFieldIds } from '../../canonical-model/src/linked-paper.js';
import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';
import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import { lockedStatesOf } from '../../canonical-model/src/locked-stages.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { customerDecisionBookingRefusal } from '../../canonical-model/src/cancel-effects.js';
import {
  CUSTOMER_DECISION_CALCULATION_REFUSAL,
  CUSTOMER_DECISION_STOCK_REFUSAL,
  customerDecisionStaffOnly,
} from '../../canonical-model/src/line-stock.js';
import {
  DOCUMENTS_PAYLOAD_VERSION,
  documentAttachOperation,
  documentAttachPermission,
  documentGenerateOperation,
} from '../../canonical-model/src/documents.js';
import { customerLinkLifeRefusal } from '../../canonical-model/src/documents.js';
import {
  POSTING_RULE_CUSTOMER_DECISION_REFUSAL,
  customerDecisionBypassesRule,
} from '../../canonical-model/src/posting-rule.js';

import {
  templateFieldIds,
  contactTask,
  type CustomerLinkDefinition,
} from '../../canonical-model/src/document-template-schema.js';
import type { DocumentSignatureFieldDefinition } from '../../canonical-model/src/schemas.js';
import { anyOfTextEqualities } from '../../canonical-model/src/predicate-kernel.js';
import { signedMoveGuards } from '../../canonical-model/src/formula-validation-bindings.js';
import { isLabel } from '../../canonical-model/src/label-paper.js';
import { isRowPaper } from '../../canonical-model/src/row-papers.js';
import { compileDocumentTemplates } from './document-templates.js';

export function compileDocuments(
  definition: VersionedNormalizedApplicationPackage,
) {
  if (definition.languageVersion !== 'v6') return null;
  const fields = definition.documentFields ?? [];
  const categories = definition.documentCategories ?? [];
  const templates = compileDocumentTemplates(definition);
  if (templates.message) return templates;
  const links = definition.customerLinks;
  const linkIds = new Set<string>();
  for (const link of links ?? []) {
    const relation = definition.relations.find(
      (r) => r.relationId === link.contactRelationId,
    );
    const purpose = link.purpose;
    // LINK-DAYS-1, READ-LINK-90-1: which link may last for days, and how many.
    const life = customerLinkLifeRefusal(link);
    if (life) return { subjectId: link.definitionId, message: life };
    const recipientInvalid =
      linkIds.has(link.definitionId) ||
      !relation ||
      relation.lifecycle !== 'active' ||
      relation.sourceEntity.targetId !== link.entityId ||
      !relation.recipientScope ||
      relation.cardinality !== 'manyToOne' ||
      relation.ownership !== 'reference' ||
      !definition.entities.some(
        (e) =>
          e.entityId === relation.targetEntity.targetId &&
          e.lifecycle === 'active',
      );
    if (purpose.kind === 'submitFiles') {
      // X14 slice 2: each requested slot is a customer category of one files
      // field on this company record. An internal category is never offered.
      // X14 Sign: a signature slot is never a file request's target.
      const field = fields.flatMap((f) =>
        f.type === 'files' &&
        f.fieldId === purpose.fieldId &&
        f.entityId === link.entityId
          ? [f]
          : [],
      )[0];
      if (
        recipientInvalid ||
        !field ||
        !definition.entities.some(
          (e) => e.entityId === link.entityId && e.lifecycle === 'active',
        ) ||
        !purpose.categoryIds.every((categoryId) =>
          categories.some(
            (c) =>
              c.categoryId === categoryId &&
              c.fieldId === field.fieldId &&
              c.entityId === link.entityId &&
              c.visibility === 'customer' &&
              (field.allowedCategoryIds as readonly string[]).includes(
                categoryId,
              ),
          ),
        )
      )
        return {
          subjectId: link.definitionId,
          message:
            'A file request needs a unique ID, a company record, a stored relation explicitly designated for a contact and customer categories of one file field on that record.',
        };
      linkIds.add(link.definitionId);
      continue;
    }
    const template = templates.templates?.revisions.find(
      (r) =>
        r.revisionId === purpose.revisionId &&
        r.entityId === link.entityId &&
        r.templateId === purpose.templateId,
    );
    const selected = [...purpose.disclosedFieldIds].sort();
    const printed = template ? paperFieldIds(definition, template) : [];
    if (
      recipientInvalid ||
      !template ||
      isLabel(template) ||
      isRowPaper(template) ||
      !templates.templates?.pointers.some(
        (p) =>
          p.templateId === template.templateId &&
          p.activeRevisionId === template.revisionId,
      ) ||
      !definition.queries.some(
        (q) => q.queryId === template.headerQueryId && q.legalEntityScope,
      ) ||
      templateFieldIds(template).some((id) => !selected.includes(id)) ||
      selected.some((id) => !printed.includes(id)) ||
      new Set(selected).size !== selected.length
    )
      return {
        subjectId: link.definitionId,
        message:
          'A customer link needs a unique ID, a company record, a stored relation explicitly designated for a contact and every field of its active publication.',
      };
    // PAPERS-LINKED-1: a stage was never chosen as a column, so say where it is.
    if (printed.length !== selected.length)
      return {
        subjectId: link.definitionId,
        message: `The paper “${template.label}” prints the stage beside each record of a linked table, and “${link.label}” does not say so. Take the link off and add it again, or choose in the paper which stages are left out.`,
      };
    if (link.purpose.kind === 'sign') {
      const refusal = signLinkRefusal(fields, link);
      if (refusal) return { subjectId: link.definitionId, message: refusal };
    }
    if (link.purpose.kind === 'decide') {
      const refusal = customerDecisionRefusal(definition, link.entityId, [
        link.purpose.approveOperationId,
        link.purpose.declineOperationId,
      ]);
      if (refusal) return { subjectId: link.definitionId, message: refusal };
      // CANCEL-EFFECTS-1 (ruling 4): its own clause, beside the edge rule.
      const booked = customerDecisionBookingRefusal(definition, link.entityId, [
        link.purpose.approveOperationId,
        link.purpose.declineOperationId,
      ]);
      if (booked) return { subjectId: link.definitionId, message: booked };
    }
    linkIds.add(link.definitionId);
  }
  if (fields.length === 0 && categories.length === 0 && !templates.templates)
    return null;

  const calculatedFields = definition.calculatedDisplayFields ?? [];
  const ids = new Set<string>(
    [...definition.fields, ...calculatedFields].map(({ fieldId }) => fieldId),
  );
  const labels = new Set([
    ...definition.fields.map(({ entity, label }) =>
      JSON.stringify([entity.targetId, label.toLowerCase()]),
    ),
    ...calculatedFields.map(({ entityId, label }) =>
      JSON.stringify([entityId, label.toLowerCase()]),
    ),
  ]);
  // A signature slot is never a files field: file behaviour reads files only.
  const fileFields = fields.filter((field) => field.type === 'files');
  const fieldsById = new Map(fileFields.map((field) => [field.fieldId, field]));
  const consents = new Map<string, string>();
  const categoriesById = new Map(
    categories.map((category) => [category.categoryId, category]),
  );
  const consentOwners = new Map<string, DocumentSignatureFieldDefinition>();
  for (const field of fields) {
    const labelKey = JSON.stringify([
      field.entityId,
      field.label.toLowerCase(),
    ]);
    // SIGN-SLOT-CUSTOMIZE S1 [A10]: a retired slot keeps its ID but not its
    // name, so a new active slot may reuse the name.
    const named = !(
      field.type === 'signature' && field.lifecycle === 'retired'
    );
    if (ids.has(field.fieldId) || (named && labels.has(labelKey))) {
      return {
        subjectId: field.fieldId,
        message: 'Document field IDs and labels must be unique on the record.',
      };
    }
    ids.add(field.fieldId);
    if (named) labels.add(labelKey);
    if (field.type === 'signature') {
      const refusal = signatureSlotRefusal(
        definition,
        templates.templates,
        field,
        consents,
        consentOwners,
      );
      if (refusal) return { subjectId: field.fieldId, message: refusal };
      continue;
    }
    const allowed = new Set(field.allowedCategoryIds);
    if (allowed.size !== field.allowedCategoryIds.length) {
      return {
        subjectId: field.fieldId,
        message: 'A file field lists each allowed category once.',
      };
    }
    for (const categoryId of allowed) {
      const category = categoriesById.get(categoryId);
      if (
        category?.fieldId !== field.fieldId ||
        category.entityId !== field.entityId
      ) {
        return {
          subjectId: field.fieldId,
          message:
            'Each category must belong to this file field and record type.',
        };
      }
    }
  }
  const categoryIds = new Set<string>();
  for (const category of categories) {
    const field = fieldsById.get(category.fieldId);
    if (
      categoryIds.has(category.categoryId) ||
      new Set(category.contentTypes).size !== category.contentTypes.length ||
      !field ||
      field.entityId !== category.entityId ||
      !field.allowedCategoryIds.includes(category.categoryId) ||
      category.maxCount > field.maxCount
    ) {
      return {
        subjectId: category.categoryId,
        message:
          'A category needs a unique ID, distinct content types and a matching file field with room for its count.',
      };
    }
    categoryIds.add(category.categoryId);
  }

  const bindings = [];
  const recordTemplates = (templates.templates?.revisions ?? []).filter(
    (revision) => revision.documentKind !== 'customerStatement',
  );
  const templateEntityIds = new Set(
    recordTemplates.map(({ entityId }) => entityId),
  );
  const activeTemplateEntities = new Set(
    recordTemplates
      .filter((revision) =>
        templates.templates!.pointers.some(
          ({ activeRevisionId }) => activeRevisionId === revision.revisionId,
        ),
      )
      .map(({ entityId }) => entityId),
  );
  const fileEntityIds = new Set<string>(
    fileFields.map(({ entityId }) => entityId),
  );
  for (const entityId of new Set([...fileEntityIds, ...templateEntityIds])) {
    const entity = definition.entities.find(
      (entry) => entry.entityId === entityId,
    );
    const surfaces = definition.surfaces.filter(
      (entry) => entry.surfaceRole === 'record' && entry.lifecycle === 'active',
    );
    const recordQueries = definition.queries.filter(
      (entry) =>
        entry.sourceEntity.targetId === entityId &&
        entry.queryType === 'get' &&
        entry.tier === 'q0' &&
        entry.lifecycle === 'active' &&
        surfaces.some(
          (surface) => surface.dataSource.targetId === entry.queryId,
        ),
    );
    const query =
      recordQueries.find(
        (entry) => !('readModel' in entry) || !entry.readModel,
      ) ?? (templateEntityIds.has(entityId) ? recordQueries[0] : undefined);
    if (!entity || entity.lifecycle !== 'active' || !query) {
      if (!activeTemplateEntities.has(entityId) && !fileEntityIds.has(entityId))
        continue;
      return {
        subjectId: entityId,
        message:
          'Documents need an active record type with a governed Record read.',
      };
    }
    bindings.push({
      entityId,
      queryId: query.queryId,
      attachPermissionId: documentAttachPermission(entityId),
      attachOperationId: documentAttachOperation(entityId),
      ...(activeTemplateEntities.has(entityId) && {
        generateOperationId: documentGenerateOperation(entityId),
      }),
      surfaceIds: surfaces
        .filter((surface) => surface.dataSource.targetId === query.queryId)
        .map((surface) => surface.surfaceId),
    });
  }
  const signing = signingStages(definition, fields);
  return {
    payload: {
      kind: 'documentsPayload',
      schemaVersion: DOCUMENTS_PAYLOAD_VERSION,
      bindings,
      fields,
      categories,
      ...(signing.length && { signingStages: signing }),
      ...(links && {
        customerLinks: links,
        contactTasks: links.map(contactTask),
      }),
      ...(templates.templates && { templates: templates.templates }),
    },
  };
}

/**
 * X14 Decide (ADR-0081 amendment 2026-12-05; design read A7). A customer
 * decision moves only an ordinary declared edge of the link's own record type:
 * a generic transition operation whose only precondition is its prior state,
 * with no staff approval block, review arguments, guard rule, engine or
 * posting binding, no workflow trigger that could match its move and no
 * conditionOnRecord workflow on the record type (zero workflow starts). The
 * two outcomes leave the same state for different states, and neither lands
 * in a state where the header or its lines stay editable: an approved version
 * cannot change without a fresh decision, not even by a staff-approved edit
 * (a change approval naming that state on the record or its lines refuses
 * the link). A parent-scoped child record type
 * is refused (its moves carry parent guards). The contact writer (migration
 * 0127) re-reads the edge facts from the released package.
 */
export function customerDecisionRefusal(
  definition: Pick<
    Extract<VersionedNormalizedApplicationPackage, { languageVersion: 'v6' }>,
    | 'stateMachines'
    | 'operations'
    | 'formulaRules'
    | 'workflows'
    | 'relations'
    | 'logicBlocks'
  >,
  entityId: string,
  operationIds: readonly [string, string],
): string | null {
  const refuse =
    'A customer decision needs two different ordinary moves of this record type that leave the same state for states that are no longer editable: no approval block, review fields, guard rule, engine, posting or workflow trigger, and not a line table.';
  if (operationIds[0] === operationIds[1]) return refuse;
  const design = mergedSteps(definition);
  // Orchestrator ruling 1 (fourth round): the contact writer (0127) moves the
  // record outside the posting kernel, so it may not take a posting rule's
  // step or touch its posted state (`postingRuleProblem` refuses the same).
  if (customerDecisionBypassesRule(definition, entityId, operationIds))
    return POSTING_RULE_CUSTOMER_DECISION_REFUSAL;
  if (
    (definition.relations ?? []).some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === entityId,
    ) ||
    (definition.workflows ?? []).some(
      ({ trigger }) =>
        typeof trigger === 'object' &&
        trigger.kind === 'conditionOnRecord' &&
        trigger.recordTypeId === entityId,
    )
  )
    return refuse;
  const machine = design.stateMachines.find(
    (m) => m.lifecycle === 'active' && m.entity.targetId === entityId,
  );
  if (!machine) return refuse;
  // HOLD-WRITERS-1 (review H1): the decision door holds no stock, checks no
  // waiting slip and runs no calculation. The package compiles whole, so a
  // hold or a calculation added later to a decided type is refused too.
  for (const operationId of operationIds) {
    const staffOnly = customerDecisionStaffOnly(
      definition,
      entityId,
      operationId,
    );
    if (staffOnly === 'stock') return CUSTOMER_DECISION_STOCK_REFUSAL;
    if (staffOnly === 'calculation')
      return CUSTOMER_DECISION_CALCULATION_REFUSAL;
  }
  const moves = [];
  for (const operationId of operationIds) {
    const operation = definition.operations.find(
      (o) => o.operationId === operationId,
    ) as
      | (Record<string, unknown> & (typeof definition.operations)[number])
      | undefined;
    if (
      !operation ||
      operation.lifecycle !== 'active' ||
      operation.effect.kind !== 'transitionStateEffect' ||
      [
        'booking',
        'changeApproval',
        'stagedChangeWriter',
        'custody',
        'stockBinding',
        'documentPosting',
      ].some((key) => key in operation)
    )
      return refuse;
    const transitionId = operation.effect.transition.targetId;
    const transition = machine.transitions.find(
      (t) => t.transitionId === transitionId,
    );
    if (
      !transition ||
      transition.approval ||
      transition.argumentFields ||
      // LINKED-STEP-MOVE M10 (amendment 6): a move that does a linked step is
      // pressed by a person only; the Decide door runs no step.
      stepsOfMove(design, transition).length > 0 ||
      // BOOKING-EDGES-1: the Decide door looks at no other record.
      transition.conditions ||
      !priorStateOnly(
        operation.precondition,
        machine.stateField.fieldId,
        transition.fromState.targetId,
      ) ||
      (definition.formulaRules ?? []).some((rule) =>
        rule.boundOperationIds.includes(operationId),
      ) ||
      definition.operations.some(
        (o) =>
          o.lifecycle === 'active' &&
          o.effect.kind === 'registeredCapabilityEffect' &&
          (o.effect.transitions ?? []).some((t) => t.targetId === transitionId),
      ) ||
      (definition.workflows ?? []).some(
        ({ trigger }) =>
          typeof trigger === 'object' &&
          trigger.kind === 'recordTransitioned' &&
          trigger.recordTypeId === entityId &&
          trigger.toStateId === transition.toState.targetId &&
          (trigger.fromStateId === undefined ||
            trigger.fromStateId === transition.fromState.targetId),
      )
    )
      return refuse;
    moves.push(transition);
  }
  const [approve, decline] = moves;
  const editable = editableStates(definition, entityId, machine);
  return approve!.fromState.targetId === decline!.fromState.targetId &&
    approve!.toState.targetId !== decline!.toState.targetId &&
    editable !== 'every' &&
    !editable.has(approve!.toState.targetId) &&
    !editable.has(decline!.toState.targetId)
    ? null
    : refuse;
}

/**
 * BOOKED-STAGES-1: where the action that waits for a signature leaves only
 * stages the owner locked, the document to sign is made only there. It can be
 * sent only while the record is as it was printed, so nothing is sent to the
 * customer from any other stage, such as one before the approval. A design
 * without a locked stage there keeps making its document in every stage.
 */
function signingStages(
  definition: V6Package,
  fields: readonly DocumentField[],
) {
  const slots = fields.flatMap((f) =>
    f.type === 'signature' && f.lifecycle !== 'retired' ? [f] : [],
  );
  const guards = signedMoveGuards(definition);
  const stagesOf = (slot: (typeof slots)[number]) => {
    const machine = (definition.stateMachines ?? []).find(
      (m) => m.lifecycle !== 'retired' && m.entity.targetId === slot.entityId,
    );
    if (!machine) return null;
    const waiting = new Set(
      guards
        .filter((guard) => guard.fieldId === slot.fieldId)
        .flatMap((guard) => guard.boundOperationIds),
    );
    const moved = new Set(
      definition.operations.flatMap((o) =>
        waiting.has(o.operationId) && o.effect.kind === 'transitionStateEffect'
          ? [o.effect.transition.targetId]
          : [],
      ),
    );
    const from = new Set(
      machine.transitions
        .filter((t) => moved.has(t.transitionId))
        .map((t) => t.fromState.targetId),
    );
    const locked = new Set(lockedStatesOf(machine));
    return from.size && [...from].every((state) => locked.has(state))
      ? {
          stateFieldId: machine.stateField.fieldId,
          states: machine.states
            .filter((state) => from.has(state.stateId))
            .map(({ stateId, label }) => ({ stateId, label })),
        }
      : null;
  };
  return [...new Set(slots.map((slot) => slot.source.templateId))].flatMap(
    (templateId) => {
      const stages = slots
        .filter((slot) => slot.source.templateId === templateId)
        .map(stagesOf);
      const [first] = stages;
      if (!first || stages.some((s) => s === null)) return [];
      const states = new Map(
        stages.flatMap((s) => s!.states.map((x) => [x.stateId, x] as const)),
      );
      return [
        {
          templateId,
          stateFieldId: first.stateFieldId,
          states: [...states.values()],
        },
      ];
    },
  );
}

/**
 * BOOKED-STAGES-1: a stage locked by the owner in which the record, or one of
 * its lines, can still be changed. The setting is a promise to the owner, so
 * a release that does not keep it is refused.
 */
export function lockedStageRefusal(
  revision: VersionedNormalizedApplicationPackage,
): { subjectId: string; message: string } | null {
  // The parts read here have one shape in every language version.
  const definition = revision as V6Package;
  for (const machine of definition.stateMachines ?? []) {
    if (machine.lifecycle === 'retired') continue;
    const locked = lockedStatesOf(machine);
    if (!locked.length) continue;
    const editable = editableStates(
      definition,
      machine.entity.targetId,
      machine,
    );
    const open =
      editable === 'every' ? locked[0] : locked.find((s) => editable.has(s));
    if (open === undefined) continue;
    const label = machine.states.find((s) => s.stateId === open)?.label;
    return {
      subjectId: open,
      message: `Records cannot be edited while they are “${label ?? open}”, but this design still allows it there: an edit that asks for approval, or lines that are edited on their own.`,
    };
  }
  return null;
}

/**
 * The states in which the header or its lines can still be changed. A header
 * update operation guards the header and, as the parent guard, every line
 * write (create, update, archive, restore); only a precondition on the prior
 * state narrows it. Lines with no header update to guard them, or any other
 * precondition, count as editable in every state, and so does every state
 * named by a change approval on a write of the record or of its lines.
 */
function editableStates(
  definition: Pick<
    Extract<VersionedNormalizedApplicationPackage, { languageVersion: 'v6' }>,
    'operations' | 'relations'
  >,
  entityId: string,
  machine: { stateField: { fieldId: string } },
): Set<string> | 'every' {
  const updates = definition.operations.filter(
    (o) =>
      o.lifecycle === 'active' &&
      o.effect.kind === 'updateRecordEffect' &&
      o.effect.entity.targetId === entityId,
  );
  const hasLines = (definition.relations ?? []).some(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      r.targetEntity.targetId === entityId,
  );
  if (hasLines && updates.length === 0) return 'every';
  const states = new Set<string>();
  for (const update of updates) {
    // SIGNED-MOVE-1: "any of these states" names each state it allows.
    const any = anyOfTextEqualities(update.precondition);
    if (any && any.fieldId === machine.stateField.fieldId) {
      for (const state of any.values) states.add(state);
      continue;
    }
    const p = update.precondition as {
      kind?: unknown;
      operator?: unknown;
      field?: { targetId?: unknown };
      value?: { kind?: unknown; value?: unknown };
    };
    if (
      p?.kind !== 'fieldComparisonPredicate' ||
      p.operator !== 'equals' ||
      p.field?.targetId !== machine.stateField.fieldId ||
      p.value?.kind !== 'textValue' ||
      typeof p.value.value !== 'string'
    )
      return 'every';
    states.add(p.value.value);
  }
  // A change approval lets a staff-approved edit through a state the
  // precondition alone would refuse (the line update skips the header guard
  // when it carries one), so every state named by an approval on an active
  // write of the record or of its line tables counts as editable too.
  const tables = new Set([
    entityId,
    ...(definition.relations ?? [])
      .filter(
        (r) =>
          r.ownership === 'parentScopedChild' &&
          r.targetEntity.targetId === entityId,
      )
      .map((r) => r.sourceEntity.targetId),
  ]);
  for (const operation of definition.operations) {
    const approval = (operation as { changeApproval?: { whileIn?: unknown } })
      .changeApproval;
    const effect = operation.effect as { entity?: { targetId?: string } };
    if (
      operation.lifecycle !== 'active' ||
      !approval ||
      !tables.has(effect.entity?.targetId ?? '')
    )
      continue;
    if (!Array.isArray(approval.whileIn)) return 'every';
    for (const state of approval.whileIn as { targetId?: string }[])
      states.add(state.targetId ?? '');
  }
  return states;
}

function priorStateOnly(
  precondition: unknown,
  stateFieldId: string,
  fromStateId: string,
): boolean {
  const p = precondition as {
    kind?: unknown;
    operator?: unknown;
    field?: { targetId?: unknown };
    value?: { kind?: unknown; value?: unknown };
  };
  return (
    p?.kind === 'fieldComparisonPredicate' &&
    p.operator === 'equals' &&
    p.field?.targetId === stateFieldId &&
    p.value?.kind === 'textValue' &&
    p.value.value === fromStateId
  );
}

type V6Package = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type DocumentField = NonNullable<V6Package['documentFields']>[number];

/**
 * X14 4a-1: a signature slot signs the exact bytes of an active generated
 * template on its own record type, by one named contact designated through a
 * stored reference. Wider shapes (more signers, staff signers, uploads,
 * completion effects) are refused as "not yet" (slice 4b).
 */
function signatureSlotRefusal(
  definition: V6Package,
  templates: ReturnType<typeof compileDocumentTemplates>['templates'],
  slot: DocumentSignatureFieldDefinition,
  consents: Map<string, string>,
  consentOwners: Map<string, DocumentSignatureFieldDefinition>,
): string | null {
  const positions = slot.signers.map(({ position }) => position);
  if (new Set(positions).size !== positions.length)
    return 'Each signer of a signature slot needs its own position.';
  if (slot.signers.length !== 1 || positions[0] !== 1)
    return 'A signature slot with more than one signer is not yet supported: use one signer at position 1.';
  const namespace = slot.entityId.split(':')[0];
  if (
    [slot.fieldId, slot.consent.consentId, slot.signers[0]!.roleId].some(
      (id) => id.split(':')[0] !== namespace,
    )
  )
    return 'A signature slot, its consent and its signer role use IDs of the record type’s own namespace.';
  if (
    (definition.relations ?? []).some(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        r.sourceEntity.targetId === slot.entityId,
    )
  )
    return 'A signature slot cannot be placed on a line table; put it on the main record type.';
  const key = JSON.stringify([slot.consent.consentId, slot.consent.revision]);
  const terms = canonicalize({
    locale: slot.consent.locale,
    title: slot.consent.title,
    text: slot.consent.text,
  });
  if (consents.has(key) && consents.get(key) !== terms)
    return `Consent revision ${String(slot.consent.revision)} is already used with different wording; save the change as revision ${String(slot.consent.revision + 1)}.`;
  consents.set(key, terms);
  // SIGN-SLOT-CUSTOMIZE S1, L5 (C5): a consentId belongs to one slot only, so
  // one slot's revisions can never reuse another's numbers.
  const owner = consentOwners.get(slot.consent.consentId);
  if (owner)
    return `Each signature slot has its own consent; “${slot.consent.title}” is already used by the signature slot “${owner.label}”.`;
  consentOwners.set(slot.consent.consentId, slot);
  if (slot.lifecycle === 'retired' && slotReferenced(definition, slot.fieldId))
    return `A move waits for the signature slot “${slot.label}”, so the slot cannot be retired.`;
  // A retired slot is history (section 3.4): it keeps its label and its
  // consent number, and is exempt from the rules only new requests need.
  if (slot.lifecycle === 'retired') return null;
  const entity = definition.entities.find((e) => e.entityId === slot.entityId);
  const active = templates?.pointers.find(
    (p) => p.templateId === slot.source.templateId,
  );
  const revision = templates?.revisions.find(
    (r) => r.revisionId === active?.activeRevisionId,
  );
  // C15 and C14: retiring what an active slot stands on asks for the slot.
  if (entity && entity.lifecycle !== 'active')
    return `The signature slot “${slot.label}” is on this record type; retire the slot in the same change.`;
  if (active && active.activeRevisionId === null)
    return `The signature slot “${slot.label}” signs this template; retire the slot in the same change.`;
  if (
    entity?.lifecycle !== 'active' ||
    !revision ||
    revision.entityId !== slot.entityId ||
    revision.documentKind === 'customerStatement' ||
    isLabel(revision) ||
    isRowPaper(revision)
  )
    return 'A signature slot signs an active document template of its own record type.';
  const relation = definition.relations.find(
    (r) => r.relationId === slot.signers[0]!.party.relationId,
  );
  // C16: the signer link an active slot names cannot be retired under it.
  if (
    relation &&
    relation.lifecycle !== 'active' &&
    relation.sourceEntity.targetId === slot.entityId
  )
    return `The signature slot “${slot.label}” is signed by the contact named in this link; retire the slot in the same change.`;
  if (
    !relation ||
    relation.lifecycle !== 'active' ||
    relation.sourceEntity.targetId !== slot.entityId ||
    !relation.recipientScope ||
    relation.cardinality !== 'manyToOne' ||
    relation.ownership !== 'reference' ||
    !definition.entities.some(
      (e) =>
        e.entityId === relation.targetEntity.targetId &&
        e.lifecycle === 'active',
    )
  )
    return 'The signer must be a contact named on this record through a stored link designated for a contact.';
  const waiting = signedMoveGuards(definition).filter(
    ({ fieldId, targetId }) =>
      fieldId === slot.fieldId && targetId === slot.entityId,
  );
  // SIGNED-MOVE-1: a move may wait for the slot, and nothing else reads it.
  if (
    slotReferenced(
      definition,
      slot.fieldId,
      new Set(waiting.map(({ ruleId }) => ruleId)),
    )
  )
    return 'A signature slot cannot be used by a formula, rule, workflow, template or other field.';
  for (const guard of waiting) {
    const refusal = signedMoveRefusal(definition, slot, guard);
    if (refusal) return refusal;
  }
  return null;
}

/**
 * True when the slot's ID appears anywhere outside its own declaration. A
 * move guard whose whole predicate is "this slot is signed" is the one use
 * allowed; the caller names those rules.
 */
function slotReferenced(
  definition: V6Package,
  fieldId: string,
  waiting: ReadonlySet<string> = new Set(),
): boolean {
  const quoted = JSON.stringify(fieldId);
  return Object.entries(definition).some(
    ([key, value]) =>
      key !== 'documentFields' &&
      key !== 'customerLinks' &&
      JSON.stringify(
        key === 'formulaRules' && Array.isArray(value)
          ? (value as readonly { ruleId?: unknown }[]).filter(
              ({ ruleId }) => !waiting.has(String(ruleId)),
            )
          : (value ?? null),
      ).includes(quoted),
  );
}

/**
 * SIGNED-MOVE-1: what the customer signed must still be the record after the
 * move. So a move that waits for a signature changes no field itself, and
 * lands in a state where neither the record nor its lines can be edited (the
 * rule a customer decision already has).
 */
function signedMoveRefusal(
  definition: V6Package,
  slot: DocumentSignatureFieldDefinition,
  guard: { readonly boundOperationIds: readonly string[] },
): string | null {
  const machine = definition.stateMachines.find(
    (m) => m.lifecycle !== 'retired' && m.entity.targetId === slot.entityId,
  );
  const editable = machine
    ? editableStates(definition, slot.entityId, machine)
    : 'every';
  for (const operationId of guard.boundOperationIds) {
    const effect = definition.operations.find(
      (o) => o.operationId === operationId,
    )?.effect;
    const move =
      effect?.kind === 'transitionStateEffect'
        ? machine?.transitions.find(
            (t) => t.transitionId === effect.transition.targetId,
          )
        : undefined;
    if (!move)
      return `A rule waits for the signature “${slot.label}” on a move this record type does not have.`;
    // Values asked for with an approval are written by the same press.
    // A link that is filled in with the press makes another version of the
    // record, and the signature is of the one before.
    if (
      (move.argumentFields ?? move.approval?.argumentFields) ||
      move.conditions?.some((one) => one.kind === 'textGiven' && one.asks)
    )
      return `“${move.label}” waits for the signature “${slot.label}”, so it cannot also change fields of the record.`;
    if (editable === 'every' || editable.has(move.toState.targetId))
      return `“${move.label}” waits for the signature “${slot.label}”, so it must lead to a state where the record can no longer be edited.`;
  }
  return null;
}

function signLinkRefusal(
  fields: readonly DocumentField[],
  link: CustomerLinkDefinition,
): string | null {
  if (link.purpose.kind !== 'sign') return null;
  const { fieldId, templateId, position } = link.purpose;
  const slot = fields.find(
    (f): f is DocumentSignatureFieldDefinition =>
      f.type === 'signature' &&
      f.fieldId === fieldId &&
      f.entityId === link.entityId,
  );
  if (!slot)
    return 'A signing link names a signature slot of its own record type.';
  // C9: no new request on a retired slot (section 3.4).
  if (slot.lifecycle === 'retired')
    return `The contact link “${link.label}” asks for the retired signature slot “${slot.label}”; retire the link in the same change.`;
  if (slot.source.templateId !== templateId)
    return 'A signing link shares the same document template its signature slot signs.';
  const signer = slot.signers.find((s) => s.position === position);
  if (!signer)
    return `The signature slot has no signer at position ${String(position)}.`;
  if (signer.party.relationId !== link.contactRelationId)
    return 'A signing link goes to the contact the signature slot names as its signer.';
  return null;
}
