/**
 * Customize patch application, document (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { copyEngineButtons } from './engine-buttons.js';
import {
  CUSTOMER_DECISION_CALCULATION_REFUSAL,
  CUSTOMER_DECISION_STOCK_REFUSAL,
  customerDecisionStaffOnly,
} from '../../../canonical-model/src/line-stock.js';
import { customerLinkLifeRefusal } from '../../../canonical-model/src/documents.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { customerDecisionBookingRefusal } from '../../../canonical-model/src/cancel-effects.js';
import { recordFollowerProblem } from '../../../canonical-model/src/record-follower.js';
import { lockedStatesOf } from '../../../canonical-model/src/locked-stages.js';
import { statePrecondition } from './editor.js';
import { editLimitOf, rulesWaitingFor, signedStates } from '../signed-terms.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
  slug,
  version,
} from './shared.js';

export function applyDocumentTemplate(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addDocumentTemplateRevision' | 'retireDocumentTemplate' }
  >,
): Outcome | null {
  const pointers = authored.documentTemplatePointers
    ? list(authored, 'documentTemplatePointers')
    : [];
  const revisions = authored.documentTemplateRevisions
    ? list(authored, 'documentTemplateRevisions')
    : [];
  const pointer = pointers.find(
    ({ templateId }) => templateId === patch.templateId,
  );
  if (
    pointer?.activeRevisionId === null ||
    (pointer?.activeRevisionId ?? null) !== patch.previousRevisionId
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose the current active template revision.',
    );
  }

  if (patch.retireCustomerLinks) {
    const links = authored.customerLinks ? list(authored, 'customerLinks') : [];
    const retired = new Set<string>(patch.retireCustomerLinks);
    if (
      ![...retired].every((id) =>
        links.some(
          (l) =>
            l.definitionId === id &&
            (l.purpose as Json).templateId === patch.templateId &&
            (l.purpose as Json).revisionId === patch.previousRevisionId,
        ),
      )
    )
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        'Choose customer links on the template revision being changed.',
      );
    authored.customerLinks = links.filter(
      (l) => !retired.has(String(l.definitionId)),
    );
  }
  if (patch.kind === 'retireDocumentTemplate') {
    // YEAR-SLIPS-1: a report that makes its papers by it would have none.
    const used = list(authored, 'surfaces').some(
      (one) =>
        one.lifecycle !== 'retired' &&
        (
          one.report as
            | { body?: { engine?: { papers?: { layout?: unknown } } } }
            | undefined
        )?.body?.engine?.papers?.layout === patch.templateId,
    );
    if (used)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        // Not by its name: whoever changes layouts may not see every report.
        'A report makes a paper for each row by this layout. Choose another layout on that report, or take “A paper for each row” off it, first.',
      );
    pointer!.activeRevisionId = null;
    return null;
  }

  const { templateId, revisionId } = patch;
  if (
    ![templateId, revisionId].every(
      (id) => isTenantId(id) && id.split(':')[0] === namespaceOf(authored),
    ) ||
    revisions.some((revision) => revision.revisionId === revisionId)
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use unique stable tenant IDs for the template and revision.',
    );
  }
  authored.documentTemplateRevisions = [
    ...revisions,
    {
      schemaVersion: version,
      templateId,
      revisionId,
      entityId: patch.entityId,
      label: patch.label,
      documentKind: patch.documentKind,
      ...(patch.statementSource && { statementSource: patch.statementSource }),
      headerQueryId: patch.headerQueryId,
      identityFieldId: patch.identityFieldId,
      currencyFieldId: patch.currencyFieldId,
      format: patch.format,
      layout: patch.layout,
      pageNumbers: patch.pageNumbers,
    },
  ];
  authored.documentTemplatePointers = [
    ...pointers.filter((pointer) => pointer.templateId !== templateId),
    {
      schemaVersion: version,
      templateId,
      activeRevisionId: revisionId,
    },
  ];
  return null;
}

export function addDocumentDeclaration(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addDocumentField' | 'addUploadCategory' }
  >,
): Outcome | null {
  const { kind, ...declaration } = patch;
  const collection =
    kind === 'addDocumentField' ? 'documentFields' : 'documentCategories';
  const idKey = kind === 'addDocumentField' ? 'fieldId' : 'categoryId';
  if (
    !list(authored, 'entities').some(
      (entity) => entity.entityId === declaration.entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose an existing record type.',
    );
  const id = kind === 'addDocumentField' ? patch.fieldId : patch.categoryId;
  if (!isTenantId(id) || id.split(':')[0] !== namespaceOf(authored))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a stable tenant ID for this declaration.',
    );
  const declarations = authored[collection] ? list(authored, collection) : [];
  // C11 [A10, K8]: only an active slot holds a name, compared by its slug, so
  // two names that mint the same ID never reach the duplicate-ID sentence.
  const taken =
    patch.kind === 'addDocumentField' &&
    patch.type === 'signature' &&
    declarations.find(
      (item) =>
        item.type === 'signature' &&
        item.lifecycle !== 'retired' &&
        item.entityId === declaration.entityId &&
        slug(String(item.label)) === slug(patch.label),
    );
  if (taken)
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      `An active signature slot named “${String(taken.label)}” already exists on ${entityLabel(authored, String(declaration.entityId))}; choose another name or retire that slot first.`,
    );
  if (declarations.some((item) => item[idKey] === id))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This document declaration already exists.',
    );
  authored[collection] = [
    ...declarations,
    { ...declaration, schemaVersion: version },
  ];
  return null;
}

function entityLabel(authored: Json, entityId: string): string {
  return String(
    list(authored, 'entities').find((entity) => entity.entityId === entityId)
      ?.label ?? 'this record type',
  );
}

/** The signature slot a member names, or the refusal C18 (design note 4.4). */
function signatureSlot(
  authored: Json,
  fieldId: string,
): { slot: Json } | Outcome {
  const fields = authored.documentFields
    ? list(authored, 'documentFields')
    : [];
  const field = fields.find((item) => item.fieldId === fieldId);
  if (field?.type === 'signature') return { slot: field };
  return refusal(
    'CUSTOMIZE_TARGET_NOT_FOUND',
    field
      ? `There is no signature slot “${String(field.label)}” on ${entityLabel(authored, String(field.entityId))} to change.`
      : 'There is no such signature slot to change.',
  );
}

/**
 * SIGN-SLOT-CUSTOMIZE S1, section 3.2: new consent words under a higher
 * revision. The consentId stays; the refusals run in the note's order.
 */
export function amendSignatureConsent(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'amendSignatureConsent' }>,
  /** The members of this change set applied before `patch`, never earlier releases. */
  changeSetBefore: readonly SingleCustomizationPatch[] = [],
): Outcome | null {
  const found = signatureSlot(authored, patch.fieldId);
  if (!('slot' in found)) return found;
  const { slot } = found;
  const label = String(slot.label);
  const consent = slot.consent as Json;
  const current = Number(consent.revision);
  if (slot.lifecycle === 'retired')
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      `The signature slot “${label}” is retired, so its consent cannot change.`,
    );
  if (patch.fromRevision !== current)
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      `The consent of “${label}” changed while this form was open (it is now revision ${String(current)}); open Change consent wording again.`,
    );
  if (patch.revision <= patch.fromRevision)
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      `The new consent revision must be higher than revision ${String(patch.fromRevision)}; save it as revision ${String(patch.fromRevision + 1)}.`,
    );
  if (patch.revision - patch.fromRevision > 1000)
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      `A consent revision can rise by at most 1,000 at a time; save it as revision ${String(patch.fromRevision + 1)}.`,
    );
  // K11: a step-up continuation (the member just applied in this change set
  // raised this slot to these words at this fromRevision) carries the same
  // words on purpose. A change set is one release; an earlier release's amend
  // is never a continuation, so saving its words again is C7 (fix round 1 F2).
  const prior = changeSetBefore.at(-1);
  const continuation =
    prior?.kind === 'amendSignatureConsent' &&
    prior.fieldId === patch.fieldId &&
    prior.revision === patch.fromRevision;
  if (
    !continuation &&
    patch.locale === consent.locale &&
    patch.title === consent.title &&
    patch.text === consent.text
  )
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      'The consent wording is unchanged, so there is nothing to save.',
    );
  slot.consent = {
    consentId: consent.consentId,
    revision: patch.revision,
    locale: patch.locale,
    title: patch.title,
    text: patch.text,
  };
  return null;
}

/**
 * SIGN-SLOT-CUSTOMIZE S1, section 3.3: the slot is retired, never removed, so
 * its receipts keep a label and its consent numbers cannot come back. The
 * sign links named are removed with it; one left behind meets C9.
 */
export function retireSignatureSlot(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'retireSignatureSlot' }>,
): Outcome | null {
  const found = signatureSlot(authored, patch.fieldId);
  if (!('slot' in found)) return found;
  const { slot } = found;
  if (slot.lifecycle === 'retired')
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      `The signature slot “${String(slot.label)}” is already retired.`,
    );
  if (patch.retireCustomerLinks) {
    const links = authored.customerLinks ? list(authored, 'customerLinks') : [];
    const retired = new Set<string>(patch.retireCustomerLinks);
    if (
      ![...retired].every((id) =>
        links.some(
          (link) =>
            link.definitionId === id &&
            (link.purpose as Json).kind === 'sign' &&
            (link.purpose as Json).fieldId === patch.fieldId,
        ),
      )
    )
      return refusal(
        'CUSTOMIZE_SIGNATURE_CONFLICT',
        'Choose only contact links that ask for this signature slot.',
      );
    const kept = links.filter(
      (link) => !retired.has(String(link.definitionId)),
    );
    // The package lists customer links only when it has one.
    if (kept.length) authored.customerLinks = kept;
    else delete authored.customerLinks;
  }
  // SIGNED-MOVE-1: the rules that wait for the slot go with it, each named
  // like its links, and the edit limit they brought goes too.
  const entityId = String(slot.entityId);
  const waiting = rulesWaitingFor(authored as never, entityId, patch.fieldId);
  const named = new Set<string>(patch.retireRules);
  if (![...named].every((id) => waiting.some(({ ruleId }) => ruleId === id)))
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      'Choose only rules on an action that wait for this signature slot.',
    );
  if (waiting.some(({ ruleId }) => !named.has(String(ruleId))))
    return refusal(
      'CUSTOMIZE_SIGNATURE_CONFLICT',
      `A move waits for the signature slot “${String(slot.label)}”; retire that rule in the same change.`,
    );
  if (named.size) {
    const kept = list(authored, 'formulaRules').filter(
      ({ ruleId }) => !named.has(String(ruleId)),
    );
    // The package lists rules only when it has one.
    if (kept.length) authored.formulaRules = kept;
    else delete authored.formulaRules;
    settleEditLimits(authored, entityId);
  }
  slot.lifecycle = 'retired';
  return null;
}

export function applyCustomerLink(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareCustomerLink' }>,
): Outcome | null {
  const links = authored.customerLinks ? list(authored, 'customerLinks') : [];
  if (
    !isTenantId(patch.definitionId) ||
    patch.definitionId.split(':')[0] !== namespaceOf(authored)
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a stable tenant ID for the customer link.',
    );
  if (links.some((link) => link.definitionId === patch.definitionId))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This customer link already exists.',
    );
  const recordQueries = list(authored, 'queries').filter(
    (q) =>
      (q.sourceEntity as Json).targetId === patch.entityId &&
      q.queryType === 'get',
  );
  for (const surface of list(authored, 'surfaces').filter(
    (s) =>
      s.surfaceRole === 'record' &&
      recordQueries.some((q) => q.queryId === (s.dataSource as Json).targetId),
  )) {
    const slots = surface.slots as Json[];
    for (const name of ['commandBar', 'activity']) {
      if (slots.length && !slots.some((s) => s.slot === name))
        slots.push({
          ...slots[0],
          slot: name,
          slotId:
            String(surface.surfaceId).replace(':surface.', ':slot.') +
            '_contact_' +
            name.toLowerCase(),
          orderKey: Math.max(...slots.map((s) => Number(s.orderKey))) + 10,
        });
    }
  }
  const life = customerLinkLifeRefusal(patch);
  if (life) return refusal('CUSTOMIZE_TARGET_NOT_FOUND', life);
  if (patch.purpose.kind === 'decide') {
    // HOLD-WRITERS-1 (review H1): the same sentence compile gives.
    for (const operationId of [
      patch.purpose.approveOperationId,
      patch.purpose.declineOperationId,
    ]) {
      const staffOnly = customerDecisionStaffOnly(
        authored,
        patch.entityId,
        operationId,
      );
      if (staffOnly)
        return refusal(
          'CUSTOMIZE_TARGET_NOT_FOUND',
          staffOnly === 'stock'
            ? CUSTOMER_DECISION_STOCK_REFUSAL
            : CUSTOMER_DECISION_CALCULATION_REFUSAL,
        );
    }
    // CANCEL-EFFECTS-1 (ruling 4): a customer cannot cancel the record's
    // bookings, so a decide link may not use a move that needs them gone.
    const booked = customerDecisionBookingRefusal(authored, patch.entityId, [
      patch.purpose.approveOperationId,
      patch.purpose.declineOperationId,
    ]);
    if (booked) return refusal('CUSTOMIZE_TARGET_NOT_FOUND', booked);
    const locked = lockDecidedRecord(
      authored,
      patch.entityId,
      patch.purpose.approveOperationId,
      patch.purpose.declineOperationId,
    );
    if (locked) return locked;
  }
  authored.customerLinks = [
    ...links,
    {
      schemaVersion: version,
      definitionId: patch.definitionId,
      label: patch.label,
      entityId: patch.entityId,
      contactRelationId: patch.contactRelationId,
      maximumLifetimeHours: patch.maximumLifetimeHours,
      ...(patch.readableDays === undefined
        ? {}
        : { readableDays: patch.readableDays }),
      purpose: patch.purpose,
    },
  ];
  // RECORD-FOLLOWS-1: nobody of the company reads what follows that answer.
  const follower = recordFollowerProblem(authored);
  if (follower) return refusal('CUSTOMIZE_FOLLOWER_INVALID', follower);
  copyEngineButtons(authored, patch.buttons);
  return null;
}

/**
 * FAB-GAPS-2 (row 12): a customer decision needs the record locked once
 * decided, so an approved version cannot change without a fresh decision
 * (compiler `customerDecisionRefusal`). A record with a line table already
 * has that rule: its header (and so its lines) can be changed only in its
 * first state (`editorLifecycle`). A record WITHOUT lines had no edit rule,
 * so its decide link compiled only once a line table was added. Here the
 * decide link gives such a record the same rule: it can be changed only in
 * its first state. When a decision would land the record back in that state
 * the lock cannot hold, and the owner gets the reason in a sentence.
 */
function lockDecidedRecord(
  authored: Json,
  entityId: string,
  approveOperationId: string,
  declineOperationId: string,
): Outcome | null {
  const terms = recordTerms(authored, entityId);
  if (!terms) return null;
  const { machine, initial } = terms;
  const states = machine.states as Json[];
  const label = (stateId: string) =>
    String(states.find((state) => state.stateId === stateId)?.label ?? stateId);
  for (const operationId of [approveOperationId, declineOperationId]) {
    const operation = list(authored, 'operations').find(
      (o) => o.operationId === operationId,
    );
    const transitionId = (
      (operation?.effect as Json | undefined)?.transition as Json | undefined
    )?.targetId;
    const move = (machine.transitions as Json[]).find(
      (t) => t.transitionId === transitionId,
    );
    if (move && (move.toState as Json).targetId === initial)
      return refusal(
        'CUSTOMIZE_TARGET_NOT_FOUND',
        `A customer decision locks the record once decided, so it can be changed only while “${label(initial)}”. Choose moves that leave “${label(initial)}” for another state; “${String(move.label)}” returns to it.`,
      );
  }
  lockRecordTerms(authored, entityId);
  return null;
}

/**
 * What the lock needs of an owner-built record with stages: its lifecycle, its
 * first state and its edit. Null when there is nothing to lock here: another
 * package's type, a type without stages, or one with lines, whose header (and
 * so its lines) already has the rule (`editorLifecycle`).
 */
function recordTerms(authored: Json, entityId: string) {
  const namespace = namespaceOf(authored);
  if (!isTenantId(entityId) || !entityId.startsWith(`${namespace}:entity.`))
    return null;
  const hasLines = list(authored, 'relations').some(
    (r) =>
      r.ownership === 'parentScopedChild' &&
      (r.targetEntity as Json).targetId === entityId,
  );
  const machine = list(authored, 'stateMachines').find(
    (m) => (m.entity as Json).targetId === entityId,
  );
  const local = entityId.split(':entity.')[1]!;
  const update = list(authored, 'operations').find(
    (o) => o.operationId === `${namespace}:operation.${local}_update`,
  );
  if (hasLines || !machine || !update) return null;
  return {
    machine,
    update,
    initial: String((machine.initialState as Json).targetId),
    stateField: `${namespace}:derived_state_field.${String(machine.machineId).split(':')[1]}`,
  };
}

/**
 * The record can be edited only in its first state once a contact decides it
 * (FAB-GAPS-2). An edit rule the record already has is kept, but the wider
 * limit of a move that waits for a signature gives way to this one.
 */
function lockRecordTerms(authored: Json, entityId: string): void {
  const terms = recordTerms(authored, entityId);
  if (!terms) return;
  const { initial, stateField, update } = terms;
  if (editLimitOf(update.precondition).kind !== 'other')
    update.precondition = statePrecondition(stateField, initial);
}

/**
 * SIGNED-MOVE-1 (review B1): the edits of a record whose move waits for a
 * signature stop in the state the move reaches and after it. With no such
 * rule left the limit goes. An edit rule the record has for another reason is
 * kept; the compiler then checks where the move lands.
 *
 * BOOKED-STAGES-1: the stages the owner locked join them, and stay when the
 * signature rule goes. A record with lines is edited in its first stage only,
 * lines included, which no stage can lock, so it already holds every lock.
 */
export function settleEditLimits(authored: Json, entityId: string): void {
  const terms = recordTerms(authored, entityId);
  if (!terms) return;
  const { machine, stateField, update } = terms;
  if (editLimitOf(update.precondition).kind === 'other') return;
  const closed = new Set([
    ...signedStates(authored as never, entityId),
    ...lockedStatesOf(machine),
  ]);
  if (closed.size)
    update.precondition = {
      kind: 'anyPredicate',
      schemaVersion: version,
      terms: (machine.states as Json[])
        .map((state) => String(state.stateId))
        .filter((state) => !closed.has(state))
        .map((state) => statePrecondition(stateField, state)),
    };
  else if (update.precondition !== undefined) delete update.precondition;
}
