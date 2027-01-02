import { oddRuleOfferTold } from './change-kinds/declare-odd-rule.js';
import { formulaFields } from './formula-fields.js';
import { formulaText, parseFormula } from './formula-text.js';
import { readySetLines } from './change-kinds/declare-ready-set.js';
import {
  enginePartLines,
  laterWords,
} from './change-kinds/declare-engine-part.js';
import { showWhenAnswers } from '../../canonical-model/src/layout.js';
import type { PopupOption } from '../../canonical-model/src/popup-actions.js';
import { workPlanChoices } from './work-plan-revision.js';
import { offeredBillsPaid } from './bills-paid-draft.js';
import type { PaidAmountRequirement } from './paid-amount-draft.js';
import { offeredCreditLimit } from './credit-limit-draft.js';
import { listedNamers } from './linked-has-draft.js';
import { draftedRecordFact, offeredRecordFacts } from './record-fact-draft.js';
import { draftCustomerLinkFromInput } from './customer-link.js';
import { changeKindDescriptor } from './change-kinds/index.js';
import { draftTemplateBinding } from './record-template-binding.js';
import {
  CONSENT_REVISION_UNREAD,
  consentAmendMembers,
  consentRevisionPlan,
} from './signature-consent.js';
import {
  consentWords,
  DEFAULT_SIGNS_AS,
  draftSignatureSlot,
  findSignatureSlot,
  resolveSignatureSlot,
} from './signature-slot-draft.js';
import {
  draftResourceBlock,
  draftResourceEligibility,
} from './booking-rules.js';
import { draftBookingClass } from './booking-class.js';
import {
  BookingSlotTasksDraft,
  draftBookableResource,
  draftBookingSlot,
} from './booking-slot.js';
import { draftBookingStates } from './booking-states.js';
import {
  draftLinkedStep,
  draftLinkedStepRemoval,
  listedForAssistant,
} from './linked-step.js';
import { draftLineStock } from './line-stock-draft.js';
import { draftRatePlanBinding } from './billing-binding-draft.js';
import { withUnusedTimeCredit } from './unused-time-draft.js';
import {
  draftDocumentGenerationFromInput,
  billingOffers,
  lineBillingKey,
} from './document-generation-draft.js';
import {
  draftOpenedRecord,
  draftOpenedRecordRemoval,
} from './opened-record.js';
import { draftSlotPeriod } from './booking-slot-period.js';
import { draftSlotStock } from './booking-slot-stock.js';
import { draftSlotCorrections } from './booking-slot-corrections.js';
import { draftSlotLate } from './booking-slot-late.js';
import { draftSlotLosses } from './booking-slot-losses.js';
import { draftSlotDates } from './booking-slot-dates.js';
import { draftSlotExchange } from './booking-slot-exchange.js';
import { draftSlotKind } from './booking-slot-kind.js';
import { draftSlotPause } from './booking-slot-pause.js';
import { draftSlotMoments } from './booking-slot-moments.js';
import { draftSlotStop } from './booking-slot-stop.js';
import { draftBookingSlotTasksChoice } from './booking-slot-tasks-draft.js';
import { draftReport, draftSourceReport } from './report-revision.js';
import {
  draftDocumentTemplate,
  draftDocumentTemplateRetirement,
} from './document-template-draft.js';
import { draftMeasure } from './measure-revision.js';
import { z } from 'zod';

import { placeToken } from '../../canonical-model/src/linked-names.js';
import { WorkflowDefinitionSchema } from '../../canonical-model/src/schemas.js';
import {
  workflowTriggerDrafterLines,
  type WorkflowEngineFactTarget,
  type WorkflowFileFieldTarget,
  type WorkflowTransitionTarget,
} from '../../canonical-model/src/workflow-trigger-events.js';
import type { WorkflowScheduleFieldTarget } from '../../canonical-model/src/workflow-schedule.js';
import type { ClockViewTarget } from '../../canonical-model/src/clock-start.js';
import type { WorkflowConditionFieldTarget } from '../../canonical-model/src/workflow-condition.js';
import {
  DRAFTER_CATALOG_KINDS,
  DRAFTER_KIND_NAMES,
  DRAFTER_SELECTION_SCHEMAS,
  CHANGE_SET_SELECTION_KINDS,
  CHANGE_SET_SELECTIONS,
  DRAFTER_KINDS,
  MAX_CHOSEN_DRAFTER_KINDS,
  NEED_KINDS,
  changeSetSelectionLines,
  drafterCatalogLines,
  drafterKindLines,
  drafterKindsOf,
  drafterToolSchema,
  isDrafterKind,
  linkedDocumentProposal,
  type LinkedDocumentProposal,
  offeredChangeSetSelections,
  offeredDrafterKinds,
  type ChangeSetSelectionKind,
  type DrafterKindName,
} from './ai-draft-kinds.js';
import { canonicalAuthoredProjection } from '@north-star/canonical-model';
import { catalogDefinition } from './document-generation-draft.js';
import {
  customerCreditRefundPreview,
  heldRecordTargets,
} from './customer-credit-refund.js';
import {
  ADDITION_BOXES,
  draftRecordAdditions,
  readableAdditionOffers,
  recordAdditionOffers,
  type RecordAdditionOffers,
  type RecordAdditions,
} from './record-additions.js';
import {
  draftLinkedDocument,
  draftCustomerReceipt,
  draftSettlement,
  draftSupplierSettlement,
  staffLineReferenceTargets,
  staffReceiptTargets,
  staffSettlementTargets,
} from './linked-document-draft.js';
import {
  distinctStaffReferences,
  type StaffLineReference,
} from '../../canonical-model/src/record-members.js';
import {
  ADD_LINK_LATER_CAPABILITY,
  REQUIRED_LINK_LATER_CAPABILITY,
  requiredLinkLaterRefusal,
  addLinkLaterRefusal,
  applyCustomizationPatches,
  checkCreateTimeLinks,
  isTenantId,
} from './apply.js';
import { appQualityOfChange } from './app-quality.js';
import { authoringRuleLines } from './authoring-rules.js';
import { calculatedDisplayDraft } from './calculated-display-draft.js';
import { withTotalPlaces } from './derived-value.js';
import {
  addressFieldMember,
  documentFieldMembers,
  mapPlacementMember,
  uploadCategoryMember,
} from './field-member-draft.js';
import { knownPartLines, layoutCommand } from './layout-revision.js';
import { draftMapRevision } from './map-revision.js';
import {
  AddDateTimeFieldSchema,
  parseCustomizationPatch,
  unsupported,
} from './patch.js';
import type { CustomizationPatch, UnsupportedCustomization } from './patch.js';
import { popupCommand, popupOptionId } from './popup-revision.js';
import { tickedOptionId } from './ticked-button.js';
import { presentationMember } from './presentation-revision.js';
import { offeredForms, type ServesForm } from './offered-forms.js';
import { customizationTargets, type CustomizationTargets } from './targets.js';
import {
  fieldComparisonValidationDraft,
  literalValidationDraft,
  oneOfSeveralValidationDraft,
  formulaValidationDraft,
  whenThenValidationDraft,
} from './validation-draft.js';
import { offeredFacts, WhenThen } from './when-then.js';
import {
  WorkflowDraftSchema,
  workflowOffInput,
  type WorkflowDraft,
} from './workflow-draft.js';

/**
 * AI drafting (CUSTOMIZE slice 4, plan §5.6's conversational channel): a
 * request in plain English becomes one typed change. The model answers only by
 * calling the single drafting tool; its input is the patch JSON, read through
 * the same Zod schema every channel uses. Text is never taken as a change. A
 * malformed patch, or a well-formed one the caller's check refuses (compile,
 * workflow type-check, lint and replay), gets at most two repair turns with
 * bounded, structured diagnostics (AI-BUILD-1 slice 2). A request outside the
 * supported kinds comes back as a typed `unsupported` naming what is missing,
 * and is never repaired. Nothing here records, compiles or activates anything.
 *
 * The model is any adapter with this shape -- the operations agent's
 * provider adapter, wrapped by the composition, or a scripted fake in tests.
 */
export interface DraftingToolCall {
  readonly id: string;
  readonly input: unknown;
  readonly name: string;
}

export type DraftingConversationEntry =
  | { readonly role: 'user'; readonly text: string }
  | {
      readonly providerContent?: unknown;
      readonly role: 'assistant';
      readonly text: string;
      readonly toolCalls: readonly DraftingToolCall[];
    }
  | {
      readonly results: readonly {
        readonly content: string;
        readonly id: string;
        readonly isError: boolean;
      }[];
      readonly role: 'tool';
    };

export interface DraftingModel {
  readonly modelId: string;
  next(request: {
    readonly conversation: readonly DraftingConversationEntry[];
    readonly system: string;
    readonly tools: readonly {
      readonly description: string;
      readonly inputSchema: Readonly<Record<string, unknown>>;
      readonly name: string;
    }[];
  }): Promise<{
    readonly providerContent?: unknown;
    readonly text: string;
    readonly toolCalls: readonly DraftingToolCall[];
  }>;
}

export const DRAFT_CUSTOMIZATION_TOOL = 'draft_customization' as const;
export function draftingToolInputSchema(): Readonly<Record<string, unknown>> {
  return TOOL.inputSchema;
}

export type DraftedRequest =
  | {
      readonly patch: CustomizationPatch;
      readonly status: 'parsed';
      /**
       * BUILDER-REFUND-CHOICE-LIVE-1: set only when the drafter rebuilt the
       * patch from a listed change-set selection, so the caller can save it
       * against the generation those choices were offered from.
       */
      readonly guided?: ChangeSetSelectionKind;
      /** AI-NEW-RECORD-1: the form choices behind a `linkedDocument` patch. */
      readonly proposal?: LinkedDocumentProposal;
      /** CONTRACT-DRAFT-1: what the drafter filled in unasked, to be said. */
      readonly assumed?: readonly string[];
    }
  | { readonly draft: WorkflowDraft; readonly status: 'workflowDraft' }
  | UnsupportedCustomization
  | { readonly issues: readonly string[]; readonly status: 'invalid' };

const WORKFLOW_ID_PATTERN = String(
  (
    z.toJSONSchema(WorkflowDefinitionSchema, { io: 'input' }) as unknown as {
      properties: { workflowId: { pattern: string } };
    }
  ).properties.workflowId.pattern,
);

/** A list that is there; a source is one only once a change makes it. */
const isMade = (list: CustomizationTargets['lists'][number]) =>
  !list.ofSource?.isNew;

function draftingTool(
  kinds: readonly DrafterKindName[] = DRAFTER_KIND_NAMES,
  askable: readonly DrafterKindName[] = [],
  selections: ReturnType<typeof offeredChangeSetSelections> = {},
) {
  const offered = kinds.includes('changeSet') ? selections : {};
  return Object.freeze({
    description: [
      'Draft one change as a single patch or as an ordered changeSet. Include only the keys of the chosen kind. Use kind "unsupported" with missingCapability if any part of the request cannot be drafted.',
      ...(askable.length
        ? [
            `Only the kinds chosen for this request are offered. If the request needs another drafting kind (${askable.join(', ')}), call the tool with {kind: "${NEED_KINDS}", ${NEED_KINDS}: [the kinds]} instead of drafting.`,
          ]
        : []),
      'Kinds, with their exact keys (key? is optional):',
      ...drafterKindLines(kinds),
      ...changeSetSelectionLines(offered),
      'Platform rules. A draft that breaks one is refused:',
      ...authoringRuleLines().map((rule) => `- ${rule}`),
      '- A calculated display needs its own draft. If a request combines it with another patch, report missingCapability "calculated displays in a grouped draft".',
      '- Validation needs its own draft. If a request combines validation with another patch, report missingCapability "validation in a grouped draft".',
      '- A rule on an action (guardMove) needs its own draft. If a request combines one with another patch, report missingCapability "move rules in a grouped draft".',
      '- Action permission patches need their own draft. If a request combines one with any other patch, report missingCapability "action permission changes in a grouped draft".',
      `- A link added to a record type that already exists must be optional (records saved before it keep it empty and cannot be given it yet); for a required one report missingCapability "${REQUIRED_LINK_LATER_CAPABILITY}"; the lines of a line table the owner built take an optional later link the same way; for a link on a built-in record type report missingCapability "${ADD_LINK_LATER_CAPABILITY}".`,
      '- If any requested part needs an unsupported capability, call the tool with {kind: "unsupported", missingCapability: "<name the exact missing capability>"}. Never omit or approximate part of a request.',
      '- Draft exactly what the person asked for: add no board, view, card, field, link or lifecycle they did not ask for.',
      '- Write labels the way the person would read them, with an initial capital.',
    ].join('\n'),
    inputSchema: drafterToolSchema(kinds, askable, offered),
    name: DRAFT_CUSTOMIZATION_TOOL,
  });
}

/** Every kind in one tool: the single-call form (tests, the eval's replay). */
const TOOL = draftingTool();

// ADR-0087: addDateTimeField's drafter keys, generated from the member's own
// schema (kept for the date-time suite; the tool includes them via
// ai-draft-kinds.ts).
const {
  kind: _dateTimeKind,
  label: _dateTimeLabel,
  required: _dateTimeRequired,
  ...dateTimeMemberProperties
} = (
  z.toJSONSchema(AddDateTimeFieldSchema) as {
    properties: Record<string, unknown>;
  }
).properties;
void _dateTimeKind;
void _dateTimeLabel;
void _dateTimeRequired;
export const DATE_TIME_DRAFTER_PROPERTIES = Object.freeze(
  dateTimeMemberProperties,
);

/**
 * STEPS-1 beside GREEN-TAG-1: both take something off an action, and either
 * may name an operation. What a listed step of the action names is that step;
 * anything else is the record the operation opens.
 */
export function draftStepOff(
  targets: Pick<
    CustomizationTargets,
    'linkedStepRemovals' | 'openedRecordRemovals'
  >,
  input: unknown,
) {
  const { link, operation } = input as {
    readonly link?: string;
    readonly operation?: string;
  };
  const steps = targets.linkedStepRemovals ?? [];
  return operation &&
    !link &&
    // STEPS-2: a step that posts what another makes has no link either.
    !steps.some((one) => !one.link && one.operation === operation)
    ? draftOpenedRecordRemoval(targets.openedRecordRemovals ?? [], operation)
    : draftLinkedStepRemoval(steps, input);
}

/** The drafting tool as the model is offered it (for tests and the eval). */
export const DRAFTING_TOOL: {
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly name: string;
} = TOOL;

const buttonInputs = (option: PopupOption) =>
  option.fields.map((f) => ({
    binding: f.id,
    label: f.label,
    sources: f.automatic ? ['entry', 'constant', 'record'] : ['entry'],
    ...(option.engine && f.type === 'text' && { pick: true }),
  }));

/** BOOKS-EASE-1: what a text question of an act can be picked from. */
function pickListLines(options: readonly PopupOption[]): string[] {
  const names = options.find(({ engine, lists }) => engine && lists)?.lists
    ?.names;
  return names?.length
    ? [
        `Lists an input with pick can be picked from, by name: ${JSON.stringify(names.map(({ label }) => label))}`,
      ]
    : [];
}

export function draftingSystemPrompt(targets: CustomizationTargets): string {
  const parts = targets.enginePartOffers ?? [];
  return [
    "You turn a business person's request for a change to their ERP into exactly one typed change.",
    `Answer ONLY by calling the ${DRAFT_CUSTOMIZATION_TOOL} tool, exactly once. Never answer in text.`,
    'The kinds and their exact keys are in the tool description. Use only the IDs listed below, or the predictable ID of a record type created earlier in the same change set.',
    '',
    ...(parts.length
      ? [
          'Ready parts (declareEnginePart; part and page exactly as listed, show true to add, false to take off):',
          ...enginePartLines(parts),
        ]
      : []),
    ...(targets.readySetOffers?.length
      ? [
          'Ready-made sets (declareReadySet): the acts one may hold, with what each asks (* must be answered), and the sets there are:',
          ...readySetLines(targets.readySetOffers),
        ]
      : []),
    ...(targets.customerCreditRefunds?.length
      ? [
          'Customer credits that can be refunded in cash (changeSet selection customerCreditRefund; credit is the credit ID):',
          ...targets.customerCreditRefunds.map((choice) =>
            JSON.stringify({
              credit: choice.credit,
              label: choice.label,
              customer: choice.customerLabel,
            }),
          ),
          ...(targets.heldMoneyTargets?.length
            ? [
                'Record types money can be held for (changeSet selection customerCreditHold; heldFor is the ID, credit one of the customer credits above):',
                ...targets.heldMoneyTargets.map((choice) =>
                  JSON.stringify({
                    heldFor: choice.target,
                    label: choice.label,
                  }),
                ),
              ]
            : []),
        ]
      : []),
    ...(targets.supplierMoney?.length
      ? [
          'Money paid to a supplier, and supplier credits (changeSet selection supplierMoney; credit is the ID; only one with paidMoney true can stand as paid in advance):',
          ...targets.supplierMoney.map((choice) =>
            JSON.stringify({
              credit: choice.credit,
              label: choice.label,
              supplier: choice.customerLabel,
              paidMoney: choice.supplier === 'paid',
            }),
          ),
        ]
      : []),
    ...(targets.supplierSettlements?.length
      ? [
          'Supplier record types a bill and payment can be linked to (changeSet selection supplierSettlement; target is the ID):',
          ...targets.supplierSettlements.map((choice) =>
            JSON.stringify({ target: choice.target, label: choice.label }),
          ),
        ]
      : []),
    ...(targets.customerReceipts?.length
      ? [
          'Customer invoice record types a receipt can be linked to; receipts wait in undeposited funds for a bank deposit (changeSet selection customerReceipt; target is the ID):',
          ...targets.customerReceipts.map((choice) =>
            JSON.stringify({ target: choice.target, label: choice.label }),
          ),
        ]
      : []),
    ...(targets.creditNotes?.length
      ? [
          'Bill and invoice record types a credit note can be applied to (changeSet selection creditNote; target is the ID):',
          ...targets.creditNotes.map((choice) =>
            JSON.stringify({
              target: choice.target,
              label: choice.label,
              direction: choice.direction,
              ...(choice.goods && { goods: true }),
            }),
          ),
        ]
      : []),
    ...(targets.recordAdditions?.length
      ? [
          'Existing record types that can gain clocked time, the cost of taken stock, returns of part of a slip, a drafted credit for billed goods that came back, ordering for their lines, a customer invoice or goods that go back to the supplier (changeSet selection recordAdditions; target is the ID; "together" boxes need another one with them):',
          ...targets.recordAdditions.map((offer) =>
            JSON.stringify({
              target: offer.entityId,
              label: offer.label,
              ...ADDITION_BOXES.reduce(
                (boxes, box) =>
                  offer[box]?.state === 'offered'
                    ? {
                        ...boxes,
                        [box]: offer[box].why ? 'together' : 'offered',
                      }
                    : boxes,
                {},
              ),
              ...(offer.orderedOn?.state === 'offered' && {
                orderedOn: offer.orderedOn.choices.map(
                  ({ recordType, label }) => ({ recordType, label }),
                ),
              }),
              ...(offer.direct?.state === 'offered' && {
                direct: offer.direct.choices.map(({ address, label }) => ({
                  address,
                  label,
                })),
              }),
              ...(offer.goodsBack?.state === 'offered' && {
                goodsBack: 'offered',
              }),
              ...(offer.finishedGoods?.state === 'offered' && {
                finishedGoods: offer.finishedGoods.choices.length
                  ? offer.finishedGoods.choices
                  : 'offered',
              }),
              ...(offer.invoice.state === 'offered' && {
                invoice: offer.invoice.choices.map(
                  ({ amount, amountLabel, customer, customerLabel }) => ({
                    amount,
                    amountLabel,
                    customer,
                    customerLabel,
                  }),
                ),
                ...(offer.invoice.stages && {
                  stages: offer.invoice.stages.map(({ label, cancelled }) => ({
                    label,
                    ...(cancelled && { cancelled }),
                  })),
                }),
              }),
            }),
          ),
        ]
      : []),
    ...(targets.linkedDocuments
      ? [
          'The new record type is linked to this one (changeSet selection linkedDocument; do not name it yourself):',
          JSON.stringify({ label: targets.linkedDocuments.parent.label }),
          'Record types its records or lines may link to (target is the ID):',
          ...(targets.linkedDocuments.links.length
            ? targets.linkedDocuments.links.map((choice) =>
                JSON.stringify({ target: choice.target, label: choice.label }),
              )
            : ['(none)']),
        ]
      : []),
    ...(targets.customerLinkTargets?.length
      ? [
          'Published customer update choices',
          ...targets.customerLinkTargets.map((t) => JSON.stringify(t)),
        ]
      : []),
    // AI-BUILDER-PARITY-1: the Customize screen's Request files choices.
    ...(targets.customerUploadTargets?.length
      ? [
          'Files a contact can be asked to upload (declareCustomerLink with fieldId and categoryIds):',
          ...targets.customerUploadTargets.map((t) => JSON.stringify(t)),
        ]
      : []),
    ...(targets.calculatedDisplayTargets?.length
      ? [
          'Calculated display targets:',
          ...targets.calculatedDisplayTargets.map((target) =>
            JSON.stringify(target),
          ),
        ]
      : []),
    ...(targets.permissionRoleKeys?.length && targets.permissionActions?.length
      ? [
          'Role keys for action restrictions:',
          ...targets.permissionRoleKeys.map(
            (key) =>
              `- ${key}${targets.permissionRoleLabels?.[key] ? ` — ${targets.permissionRoleLabels[key]}` : ''}`,
          ),
          'Actions for role restrictions:',
          ...targets.permissionActions.map(
            ({ id, label }) => `- ${id} — ${label}`,
          ),
          ...(targets.permissionRestrictions?.length
            ? [
                'Existing action restrictions:',
                ...targets.permissionRestrictions.map(
                  ({ operationId, roleKey }) =>
                    `- ${operationId} for ${roleKey}`,
                ),
              ]
            : []),
          '',
        ]
      : []),
    // CODE-SCREEN-1: the program and what it draws, never a row or a picture.
    ...(targets.drawings?.length
      ? [
          'Drawings of views (saveLogicBlock with draws), as they are now:',
          ...targets.drawings.map((block) =>
            JSON.stringify({ ...block, compiled: undefined, idle: undefined }),
          ),
          '',
        ]
      : []),
    ...(targets.metricLists?.length
      ? [
          'Metric card targets:',
          ...targets.metricLists.map(
            (target) =>
              `- ${target.surfaceId} "${target.label}"${target.views
                .map((view) => `; view ${view.viewId} "${view.label}"`)
                .join('')}${target.measures
                .map((field) => `; sum ${field.fieldId} "${field.label}"`)
                .join('')}`,
          ),
          '',
        ]
      : []),
    ...(targets.validationTargets?.length
      ? [
          'Record types and fields that support validation:',
          ...targets.validationTargets.map(
            ({
              entityId,
              label,
              fields,
              relatedFields,
              headerFields,
              linkFields,
              totals,
              actions,
              facts,
              otherKinds,
            }) =>
              `- ${entityId} — ${label}: ${fields.map(({ fieldId, label: fieldLabel, valueType }) => `${fieldId} "${fieldLabel}" (${valueType.kind})`).join(', ')}${relatedFields?.length ? `. Related fields ${relatedFields.map(({ fieldId, relationId, label: fieldLabel, valueType }) => `${relationId} → ${fieldId} "${fieldLabel}" (${valueType.kind})`).join(', ')}` : ''}${headerFields?.length ? `. Header numbers ${headerFields.map(({ fieldId, relationId, label: fieldLabel, date }) => `${relationId} → ${fieldId} "${fieldLabel}"${date ? ' (date)' : ''}`).join(', ')}` : ''}${linkFields?.length ? `. Linked numbers ${linkFields.map(({ fieldId, relationId, link, label: fieldLabel, date }) => `${relationId} (${link}) → ${fieldId} "${fieldLabel}"${date ? ' (date)' : ''}`).join(', ')}` : ''}${totals?.length ? `. Totals ${totals.map(({ fieldId, label: totalLabel, valueType }) => `${fieldId} "${totalLabel}" (${valueType.kind})`).join(', ')}` : ''}${actions?.length ? `. Actions ${actions.map((one) => `${one.operationIds[0]!} "${one.label}"`).join(', ')}` : ''}${offeredFacts(facts)}${offeredChoices(otherKinds)}`,
          ),
        ]
      : []),
    ...(targets.guardMoves?.length
      ? [
          'Move rule targets (guardMove): record type, its actions, its links to record types with stages, its signature slots:',
          ...targets.guardMoves.map(
            ({
              entityId,
              label,
              moves,
              linkedLifecycles,
              booked,
              stocked,
              holders,
              lineAnswers,
              parts,
              clocks,
              partsBill,
              creditLimit,
              billsPaid,
              signatures,
              files,
              facts: whenThen,
              ...facts
            }) =>
              `- ${entityId} — ${label}${booked ? ` (booked by other records: notBooked and nobodyHas are possible. ${holders ?? ''})` : ''}${stocked ? ' (stock: stockLeaves is possible)' : ''}${parts ? ' (its lines are taken from stock: partsTaken and partsBack are possible)' : ''}${clocks ? ' (people clock in on it: clocksStopped is possible)' : ''}${partsBill ? ' (a button bills what was taken: partsBilled is possible)' : ''}${lineAnswers?.length ? `. Lines with answers ${lineAnswers.map((t) => `${t.relationId} "${t.label}"${t.stays ? ' (stays is possible)' : ''}: yes/no ${t.flags.map((f) => `${f.fieldId} "${f.label}"`).join(', ') || 'none'}; choices ${t.choices.map((c) => `${c.fieldId} "${c.label}" (${c.options.map((o) => o.label).join(', ')})`).join(', ')}`).join('; ')}` : ''}${offeredRecordFacts(facts)}${offeredFacts(whenThen)}${offeredCreditLimit(creditLimit)}${offeredBillsPaid(billsPaid)}. Actions ${moves.map((m) => `${m.operationId} "${m.label}" (to ${m.to})`).join(', ')}. Links ${linkedLifecycles.map((l) => `${l.link} → ${l.targetLabel}: stages ${l.states.map((s) => `${s.stateId} "${s.label}"`).join(', ')}`).join('; ')}${signatures?.length ? `. Signature slots ${signatures.map((s) => `${s.field} "${s.label}" (signed by ${s.signerLabel})`).join(', ')}` : ''}${files?.length ? `. Files fields an action can need a file in (filesGiven is possible) ${files.map((f) => `${f.fieldId} "${f.label}"`).join(', ')}` : ''}`,
          ),
          ...[listedNamers(targets.guardMoves)].filter(Boolean),
        ]
      : []),
    ...(targets.journalCostObjectTargets?.length
      ? [
          'Manual journal operations for a cost object',
          ...targets.journalCostObjectTargets.map(
            (t) => t.label + ' (' + t.operationId + ')',
          ),
        ]
      : []),
    ...(targets.costObjectTargets?.length
      ? [
          'Record types that can collect costs without a manual journal (declareJournalCostObject with kind and entityId alone):',
          ...targets.costObjectTargets.map(
            (t) => '- ' + t.entityId + ' — ' + t.label,
          ),
        ]
      : []),
    ...(targets.postingTargets?.length
      ? [
          'Posting targets and their allowed counter roles:',
          ...targets.postingTargets.map(
            (t) =>
              `- ${t.entityId} — ${t.label}, ${t.lined ? 'lines' : 'entered amount'}: ${t.roleIds.join(', ')}${t.recognizable ? ' (lines may be recognized over time)' : ''}${t.spreadable ? ' (costs may be spread over months)' : ''}${t.creditLinks?.length ? ' (credit links: ' + t.creditLinks.map((l) => l.relationId).join(', ') + ')' : ''}` +
              (t.costObjectLinks?.length
                ? `; line links to a cost-object record (costObjectLink): ${t.costObjectLinks.map((l) => `${l.relationId} (${l.label})`).join(', ')}`
                : ''),
          ),
        ]
      : []),
    ...(targets.lineAccountTargets?.length
      ? [
          'Types that post, whose lines may say which account they go to (declareOpenItemPosting with lineAccounts, and exactly these roles):',
          ...targets.lineAccountTargets.map(
            (t) =>
              `- ${t.entityId} — ${t.label}, defaultRoleId ${t.defaultRoleId}, allowedRoleIds ${t.roleIds.join(', ')}, lineChoosesAccount ${String(t.chosen)}`,
          ),
        ]
      : []),
    ...(targets.postingRuleTargets?.length
      ? [
          'Record types a posting rule may post (addPostingRule, endPostingRule), with the IDs it may name:',
          ...targets.postingRuleTargets.map((target) => JSON.stringify(target)),
        ]
      : []),
    ...(targets.documentTaxTargets?.length
      ? [
          'Taxable document types (declareDocumentTax):',
          ...targets.documentTaxTargets.map(
            (target) =>
              `- ${target.entityId} — ${target.label} (${target.takesLinesOf ? `a credit that takes back lines of ${target.takesLinesOf}: only in one changeSet with it, never set taxPoint` : target.side === 'credit' ? 'a credit: set taxPoint true' : 'a charge'}; ${target.direction === 'payable' ? 'input tax' : 'output tax'})${target.makers?.length ? `; draft its lines and name no tax code yet (lineCodes maker): ${target.makers.map((m) => `${m.maker} is ${m.label}`).join('; ')}` : ''}`,
          ),
        ]
      : []),
    // SALES-TAX-T4A: taxed invoices the company's tax rules can answer for.
    ...(targets.taxRules?.length
      ? [
          'Taxed invoice types that can work with tax rules (declareDocumentTax with rules and lineCodes kind; no other key):',
          ...targets.taxRules.map((target) => JSON.stringify(target)),
        ]
      : []),
    ...(targets.documentMatchTargets?.length
      ? [
          'Matchable document types (declareDocumentMatch), with the IDs it may name:',
          ...targets.documentMatchTargets.map((target) =>
            JSON.stringify(target),
          ),
        ]
      : []),
    ...(targets.bookingRules?.blocks.length
      ? [
          'Resource block targets (fields block by status; a named resource can also carry a plan: working hours, days off from a listed record type, a capacity from a listed whole-number field, overbooking under its own Overbook permission, which no role holds, not even one with every permission, until the owner grants it by name):',
          ...targets.bookingRules.blocks.map((block) =>
            JSON.stringify({
              resourceEntity: block.resourceEntity,
              label: block.label,
              fields: block.fields,
              current: block.current?.predicate,
              ...(block.steps.length ? { steps: block.steps } : {}),
              ...(block.laterValues.length
                ? { laterValues: block.laterValues }
                : {}),
              ...(block.canPlan
                ? {
                    capacityFields: block.capacityFields,
                    timeOffSources: block.timeOffSources,
                    currentPlan:
                      (block.current && 'plan' in block.current
                        ? block.current.plan
                        : undefined) ?? null,
                  }
                : {}),
            }),
          ),
        ]
      : []),
    ...(targets.bookingRules?.eligibility.length
      ? [
          'Resource eligibility targets:',
          ...targets.bookingRules.eligibility.map(
            ({
              holdOperationId,
              owner,
              resource,
              candidate,
              workFields,
              fields,
              related,
              current,
            }) =>
              JSON.stringify({
                holdOperationId,
                owner,
                resource,
                candidate,
                workFields,
                fields,
                related,
                current,
              }),
          ),
        ]
      : []),
    ...(targets.bookingClasses?.length
      ? [
          'Record types for class reservations (detail query and update permission IDs):',
          ...targets.bookingClasses.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookableResources?.length
      ? [
          'Record types you can make bookable by named record (detail query IDs):',
          ...targets.bookableResources.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingOwners?.length
      ? [
          'Company-owned record types that can book a named resource in a role (detail query and update permission IDs):',
          ...targets.bookingOwners.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingStates?.length
      ? [
          'Booking roles whose owner has states, for limitBookingStates (slotId, owner states by label, current limit or null when open, whether leaving them needs the booking given back):',
          ...targets.bookingStates.map((o) =>
            JSON.stringify({
              slotId: o.slotId,
              role: o.roleLabel,
              owner: o.ownerLabel,
              states: o.states.map((s) => s.label),
              current:
                o.current?.map(
                  (c) => o.states.find((s) => s.stateId === c)?.label ?? c,
                ) ?? null,
              release: o.releases,
              canRelease: o.canRelease,
            }),
          ),
        ]
      : []),
    ...(targets.bookingSets?.length
      ? [
          'Owners with declared booking roles, for a booking set (roles in slot order with scheduled or tracked, existing sets):',
          ...targets.bookingSets.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.linkedSteps?.length
      ? [
          'Linked step targets (addLinkedStep): a record type, its moves a person confirms (needsApproval: its approval then covers the step too), and the steps on the record a link names (link and operation IDs); does lists the steps the move does already, up to ten, and a new one runs last; press, where a step has it, is copied as it stands:',
          ...targets.linkedSteps.map(listedForAssistant),
        ]
      : []),
    ...(targets.openedRecords?.length
      ? [
          'Steps that can open a record (addLinkedStep with operation and opens): the step, the record type it opens, its links back, what can be copied into each field (from), line tables (key) and first moves:',
          ...targets.openedRecords.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.openedRecordRemovals?.length
      ? [
          'Steps that open a record today (addLinkedStep with operation and remove true takes it off):',
          ...targets.openedRecordRemovals.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.linkedStepRemovals?.length
      ? [
          'Linked steps moves do today (addLinkedStep with remove true takes one off; name entity and action, and link and operation where they are listed):',
          ...targets.linkedStepRemovals.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.lineStock?.length
      ? [
          "Lines that can take stock (declareLineStock): lines, Item links, quantity and unit fields, Location links on the lines or the record, and the record's moves (optional hold: on = moves that hold stock for open lines, never one with toStart or ends; releaseOn = moves that release it; moves with toStart or ends always release):",
          ...targets.lineStock.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.documentGenerations?.length
      ? [
          'Buttons that create one record from another (declareDocumentGeneration): the record type pressed on (source), the type created (entity), its links back, the states the button may be limited to, and the header and line copies (to, required, from IDs). One listed with beside has a first button already: give this one its own name and copyLines from a listed line table. One listed with forEach makes one for each record that names the pressed one: add forEachLinked {link, states: listed forEach states} and no copyLines:',
          ...targets.documentGenerations.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.pressUndos?.length
      ? [
          'Presses a button can undo (declareDocumentGeneration with only label and undo: {press, back? one of backs when any are listed}):',
          ...targets.pressUndos.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.lineMoves?.length
      ? [
          'Lines a button can move to another open record or a new one (declareDocumentGeneration with only label and moveLines: {lines, whenStates: the stages both records must be in, required when any are listed, same?: listed choices both must have alike, copy?: listed choices a new one copies}):',
          ...targets.lineMoves.map((o) => JSON.stringify(o)),
        ]
      : []),
    // AI-BUILDER-PARITY-1: the Customize screen's billing button choices.
    ...(billingOffers(targets).length
      ? [
          "Billing buttons that draft a separate invoice from a record's lines (declareDocumentGeneration with label and billMapping; whenStates optionally lists the stages it is billed in, from stages; billWords lists what each line can say, the suggestion is used when it is left out):",
          ...billingOffers(targets).map((t) =>
            JSON.stringify({
              billMapping: lineBillingKey(t),
              description: t.description,
              ...(t.words && { billWords: t.words }),
              ...(t.stages && { stages: t.stages }),
              ...(t.discounts?.length && {
                billDiscounts: t.discounts.map((d) => ({
                  into: d.into,
                  label: d.intoLabel,
                  from: d.from,
                  preselected: d.preselected ?? null,
                })),
              }),
              ...((t.taken?.totals.length ?? 0) > 1 && {
                billTotal: t.taken!.totals,
              }),
              ...(t.roles && { billRole: t.roles }),
            }),
          ),
        ]
      : []),
    // INVOICE-WORDS-1: the words of a button that is already live.
    ...(targets.wordedButtons?.length
      ? [
          'Live billing buttons whose invoice lines can say what is billed (declareDocumentGeneration with kind, the listed label and buttonWords: {button, billed, words?}; words from the listed offer, left out for its suggestion, null to say nothing):',
          ...targets.wordedButtons.map((t) => JSON.stringify(t)),
        ]
      : []),
    // SMALL-GAPS-275: the stages in which a record is ready to bill.
    ...(targets.readyButtons?.length
      ? [
          'Live billing buttons whose records can stand on the list “Ready to bill” (declareDocumentGeneration with kind, the listed label and readyToBill: {button, states}; states are the listed stages that mean the work is done, none takes them off it):',
          ...targets.readyButtons.map((t) => JSON.stringify(t)),
        ]
      : []),
    // FACTS-OF-DATES-1: what must hold of the record for a button.
    ...(targets.conditionButtons?.length
      ? [
          'Live buttons that can be there only while something holds of their record (declareDocumentGeneration with kind, the listed label and buttonWhen: {button, facts}; facts are up to three, all must hold: {kind: "choice", field, options}, {kind: "link", link, is: "filled" | "empty"}, {kind: "field", field, is} or {kind: "yes", field}, listed IDs only; none takes the condition off):',
          ...targets.conditionButtons.map((t) => JSON.stringify(t)),
        ]
      : []),
    // OUTSIDE-1-A5: what the answers of a copied choice become.
    ...(targets.answerButtons?.length
      ? [
          'Live buttons that copy a choice (declareDocumentGeneration with kind, the listed label and buttonAnswers: {button, to, map: [{from, to}]}, one pair for every listed answer; an answer without now was added since and has no partner yet):',
          ...targets.answerButtons.map((t) => JSON.stringify(t)),
        ]
      : []),
    // OUTSIDE-1-A6: which files go along.
    ...(targets.fileButtons?.length
      ? [
          'Live buttons that can take files along (declareDocumentGeneration with kind, the listed label and buttonFiles: {button, files: [{from: {field, kind?}, to: {field, kind?}}], whenLeft?}; from a listed place, to one of its into; every place not said stops going, none takes all off; whenLeft stop, the default, makes nothing when a file may not be opened or added or is not checked yet, goOn makes the record without it; one taken off or refused by the check never stops):',
          ...targets.fileButtons.map((t) => JSON.stringify(t)),
        ]
      : []),
    // STAGE-BILLS-1: what the lines of a live billing button are.
    ...(targets.billRules?.length
      ? [
          'Live billing buttons whose lines can say what they are (declareDocumentGeneration with kind, the listed label and lineRules: {button, rules}; rules null takes all off, or {marks?: {fieldId: a listed choice, agreed?, extra?, never?: its option IDs, waits?: [{optionId, until: {kind: back} when books, or {kind: linked, relationId and stateIds from waitsFor}}]}, difference?: {expectedFieldId, actualFieldId: two listed costs, percent, words?, bought?: {relationId: a listed bought link: where nobody typed the actual cost it is what the supplier billed}}, deposit?: {fieldId, relationId?: link, currencyFieldId?: currency} from deposits, upTo?: [{stateId from stages, percent}], workedOut?: [one line of the bill worked out from its other lines, only when worked is listed: {id: a short lower-case word of your own that no other has and that stays the same when the line is changed, name: what the customer reads, amount: {kind: percent of the amounts or perHour, an amount for each hour billed, value: {number: "6"} or {fieldId from numbers}}, of: which lines count: {kind: time} when time, or {kind: lines, relationId from lists, only?: {fieldId, optionIds: a listed choice of that list and its answers}, hoursFieldId?: from its hours, always with perHour and never with percent}, unless?: {relationId, fieldId, optionIds}: none where the record has such a line, because a person typed it, describeFieldId from texts, role?: {roleId} when roles are listed, taxCode?: {code} only when taxed}]}; agreed only where mayTotal; everything left out is taken off):',
          ...targets.billRules.map((t) => JSON.stringify(t)),
        ]
      : []),
    // HOURS-TO-BILL-1: the Customize screen's clocked-time button choices.
    ...(targets.timeBilling?.length
      ? [
          'Buttons that bill the time clocked on a record (declareDocumentGeneration with label, whenStates? (from stages: the stages it is billed in; never with approvedStates) and time: {mapping, rate, rounding: exact or quarterHourUp, detail: entry, person or total, approvedStates?, describe?, roleId? when roles are listed, taxCode? when taxed}); copy mapping and rate exactly:',
          ...targets.timeBilling.map((t) => JSON.stringify(t)),
        ]
      : []),
    // RATED-SOURCES-1: the Customize screen's collect button choices.
    ...(targets.collect?.length
      ? [
          "Invoice types a collect button can be put on (declareDocumentGeneration with label and collect: {invoice, period: {from, to} two listed invoice dates, sources: one per listed record type}). Per record type: entity, counterparty (a listed customer link), currency ({fieldId} a listed currency field, or {code}), states (listed states that make it billable), earned (a listed date), quantity ({fieldId} a listed number, stored or calculated, or {start, end} two listed instants measured in hours), price ({fieldId} a listed number or amount; {via, fieldId} a listed linked price; or {expression, lookups?} a price formula: number terms over listed numbers of the record and up to 2 lookups {table, value, from?, on?, match?} in a listed rate table: value the row's price (read by the expression as { kind: 'field', fieldId: value }), from where each band starts, on the record number that picks the band (default the quantity), match up to 2 {table, record} listed keys of the same kind that pick the record's rows, such as a zone or a rate sheet), roleId (a listed role, when roles are listed), taxCode when taxed, copy up to 2 {from, to}:",
          ...targets.collect.map((t) => JSON.stringify(t)),
        ]
      : []),
    ...(targets.bookingSlotTasks?.length
      ? [
          "Booking roles whose owner's page lacks their Tasks (addBookingSlotTasks):",
          ...targets.bookingSlotTasks.map((o) =>
            JSON.stringify({
              slotId: o.slotId,
              owner: o.ownerLabel,
              role: o.roleLabel,
              missing: o.missing,
            }),
          ),
        ]
      : []),
    ...(targets.bookingSlotStock?.length
      ? [
          'Booking roles that track hand-over and return, for the stock each moves (addBookingSlotTasks with action linkStock or unlinkStock): the Item links (items) and Location links (locations) of the booked record (mayBeEmpty: a record that leaves it empty cannot be handed over), the roles changed with it (together), what it moves today (linked), and why it cannot be linked as the app is now (problem):',
          ...targets.bookingSlotStock.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotPeriods?.length
      ? [
          'Booking roles whose Hold can start from two dates of the record that books (addBookingSlotTasks with action takePeriod or leavePeriod): its date-and-time fields (dates) and the two it takes today (taken):',
          ...targets.bookingSlotPeriods.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotExchange?.length
      ? [
          'Booking roles that track hand-over and return, for exchanging the booked record while the booking goes on (addBookingSlotTasks with action allowExchange or stopExchange): whether it can be exchanged today (allowed), whether it moves stock (movesStock), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotExchange.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotDates?.length
      ? [
          'Booking roles whose dates a person could change on the page of the record that books (addBookingSlotTasks with action allowDates or stopDates): the date-and-time fields of that record that can follow (dates), the two that should (suggested), what is allowed today (allowed), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotDates.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotLate?.length
      ? [
          'Booking roles for a hand-over after the booked end, with a new end (addBookingSlotTasks with action allowLate or stopLate): the dates of the record that change with it (follows), whether it can today (allowed), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotLate.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotCorrections?.length
      ? [
          'Booking roles that track hand-over and return, for putting right what was recorded of one (addBookingSlotTasks with action allowCorrections or stopCorrections): whether it can be corrected today (allowed), how many days back (days), the right it asks (right), whether it moves stock (movesStock), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotCorrections.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotLosses?.length
      ? [
          'Booking roles that track hand-over and return, for saying that the booked one is lost (addBookingSlotTasks with action allowLosses or stopLosses): whether it can today (allowed), the right it asks (right) and whether its hand-over moves stock (movesStock). It adds no button: an action then does it as a step:',
          ...targets.bookingSlotLosses.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.workPlans?.length
      ? [
          'Record types for a work plan (addWorkPlan), with the links, fields and stages it may name, whether a link’s machine or person has working hours, and its existing plan:',
          ...targets.workPlans.map((o) =>
            JSON.stringify({
              entity: o.entityId,
              label: o.label,
              links: o.links.map(
                ({ id, label, resourceLabel, hasHours, hours, says }) => ({
                  id,
                  label,
                  resourceLabel,
                  hasHours,
                  hours,
                  ...(says.length && {
                    says: says.map((c) => ({ id: c.id, label: c.label })),
                  }),
                }),
              ),
              neededFields: o.hours,
              dates: o.dates,
              wholeNumbers: o.numbers,
              waitsFor: o.waits,
              writtenDates: o.written.map((d) => d.id),
              says: o.says.map((c) => ({ id: c.id, label: c.label })),
              stages: o.stages,
              plan: o.plan
                ? {
                    surface: o.plan.surfaceId,
                    label: o.plan.label,
                    lifecycle: o.plan.lifecycle,
                    choices: workPlanChoices(o.plan.body),
                  }
                : null,
            }),
          ),
        ]
      : []),
    ...(targets.bookingSlotDownTime?.length
      ? [
          'Booking roles that track hand-over and return, for recording when the booked record did not work, so that time is not charged (addBookingSlotTasks with action recordDownTime or stopDownTime): whether it is recorded today (recorded), how many days late it may be entered (lateDays), and why it cannot be as the app is now (problem):',
          ...targets.bookingSlotDownTime.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotChargeStop?.length
      ? [
          'Booking roles that track hand-over and return, for stopping the charge before the booked record is back (addBookingSlotTasks with action allowChargeStop or removeChargeStop): whether it can today (allowed), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotChargeStop.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotKinds?.length
      ? [
          'Booking roles that book one thing by its name, for asking for some of a kind as well (addBookingSlotTasks with action askByKind or stopByKind): the record types that can be the kinds (kinds), the dates of the thing from which it can count (days), what is chosen today (byKind), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotKinds.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.bookingSlotMoments?.length
      ? [
          'Booking roles that track hand-over and return, for recording that the booked record was collected and is on its way back, and for putting right when its charge stopped or it was collected (addBookingSlotTasks with action allowCollection, with placeOut, placeOnTheWay and placeHome for the company’s own names of where it is, or removeCollection): the names it has today (allowed), how many days back a moment can be put right (days), the right that asks (right), and why it cannot be allowed as the app is now (problem):',
          ...targets.bookingSlotMoments.map((o) => JSON.stringify(o)),
        ]
      : []),
    ...(targets.timelines?.length
      ? [
          'Record types for a timeline grouped by a link (links, start and finish fields with their kind, facts, existing timelines):',
          ...targets.timelines.map((t) =>
            JSON.stringify({
              entity: t.entityId,
              type: t.ownerLabel,
              links: t.links.map((l) => ({
                relationId: l.relationId,
                label: l.label,
                rows: l.rowLabel,
              })),
              dates: t.points.map((p) => ({
                fieldId: p.point.fieldId,
                label: p.label,
                kind: p.point.granularity,
              })),
              facts: t.facts.map((f) => ({
                fieldId: f.fieldId,
                label: f.label,
              })),
              timelines: t.views.map((v) => ({
                surface: v.surfaceId,
                label: v.label,
                lifecycle: v.lifecycle,
              })),
            }),
          ),
        ]
      : []),
    ...(targets.queryLists?.length
      ? [
          'Lists a query can read (saveLogicBlock with looksUp): the list, its record type, its fields (of; fills is the type of the input column) and links:',
          ...targets.queryLists.map((one) => JSON.stringify(one)),
        ]
      : []),
    ...(targets.querySources?.length
      ? [
          "Rows of the platform's own a query can read (from {kind: 'source', sourceId: source}; never narrowed by only):",
          ...targets.querySources.map((one) => JSON.stringify(one)),
        ]
      : []),
    ...(targets.programs?.length
      ? [
          'Calculations and queries of this company (saving the same logicBlockId again is the next version of one):',
          ...targets.programs.map(({ logicBlockId, label, looksUp }) =>
            JSON.stringify({
              logicBlockId,
              label,
              is: looksUp ? 'query' : 'calculation',
            }),
          ),
        ]
      : []),
    ...(targets.ratePlanBindings
      ? [
          'Rate plan binding targets (bindRatePlan): unbound plan versions with their components, record types with their customer, currency, date-time, quantity, text fields and tracked roles, and invoice types with their posting roles:',
          JSON.stringify(targets.ratePlanBindings),
        ]
      : []),
    ...(targets.resourceRows?.length
      ? [
          'Owners with declared booking roles, for a resource-row calendar (roles in slot order, offered facts, existing calendars):',
          ...targets.resourceRows.map((o) => JSON.stringify(o)),
        ]
      : []),
    'Record types you can add a field to:',
    ...targets.recordTypes.map(
      (entity) =>
        `- ${entity.entityId} — ${entity.label}${entity.parent ? ` (line table on ${entity.parent.entityId})` : ''}`,
    ),
    ...(targets.childLifecycles?.length
      ? [
          'Stages a total may count by (addDerivedValue total stages, by name):',
          ...targets.childLifecycles.map(
            (offer) =>
              `- ${offer.entityId} — ${offer.label}: ${offer.stages.join(', ')}`,
          ),
        ]
      : []),
    ...(targets.unshownTotals?.length
      ? [
          'Totals that exist and are not shown everywhere they could be (addDerivedValue value { kind: "show", label, showOn }):',
          ...targets.unshownTotals.map(
            ({ entityId, label, missing }) =>
              `- ${entityId} — "${label}": not on ${missing.join(', ')}`,
          ),
        ]
      : []),
    // TIME-TOTALS-1 (A9): the existing time-entries catalog, no new one.
    ...(targets.timeEntries?.some((offer) => offer.declared && !offer.day)
      ? [
          'Record types with clock-in time a total may add up (addDerivedValue total source { kind: "timeEntries" }: hours, with a running clock up to now, or a count of ended entries):',
          ...targets.timeEntries
            .filter((offer) => offer.declared && !offer.day)
            .map((offer) => `- ${offer.entityId} — ${offer.label}`),
        ]
      : []),
    ...(targets.madeTotals?.length
      ? [
          'What a button makes (addDerivedValue total source { kind: "made", entityId }): record, then each type its button makes; "billed" takes no aggregandFieldId, otherwise one of "fields":',
          ...targets.madeTotals.map(({ entityId, label, makes }) =>
            JSON.stringify({
              record: entityId,
              label,
              makes: makes.map((m) => ({
                entityId: m.entityId,
                label: m.label,
                billed: m.billed,
                fields: m.fields,
                leftOf: m.leftOf,
              })),
            }),
          ),
        ]
      : []),
    ...(targets.bookedTimes?.length
      ? [
          'Booking roles whose real time can be counted (addDerivedValue total source { kind: "booking", slotId, count }):',
          ...targets.bookedTimes.map((offer) => JSON.stringify(offer)),
        ]
      : []),
    // LINE-HOST-1: the hours people clock on the lines of a record.
    ...(targets.clockedLines?.length
      ? [
          'Lines people clock on. The record adds their hours with an addDerivedValue total: relationId is its line table\'s parent link and aggregandFieldId the lines\' own hours total. When the lines have none ("hours": null), put a total on the lines with source { kind: "timeEntries" } before it in the same changeSet. Name that first total "hoursName", which is free. Draft these only where "canAdd" is true; where it is false the server writes these lines itself: say that their hours cannot be added up on the record. "madeNotPlaced" names a total that exists and stands nowhere: place it with value { kind: "show", label, showOn } instead of making a second one. When "maximumLines" is given, state it on the total. Time on lines has no pay rate and cannot be billed:',
          ...targets.clockedLines.map(({ entityId, label, parent, ...lines }) =>
            JSON.stringify({
              lines: entityId,
              label,
              record: parent.entityId,
              relationId: parent.relationId,
              hours: lines.hoursFieldId,
              ...(lines.hoursFieldId === null &&
                lines.addable && { hoursName: lines.hoursName }),
              canAdd: lines.addable,
              shownOnRecord: lines.shown,
              ...(lines.unplaced !== null && {
                madeNotPlaced: lines.unplaced,
              }),
              ...(lines.maximumLines !== null && {
                maximumLines: lines.maximumLines,
              }),
            }),
          ),
        ]
      : []),
    'Linkable record types:',
    ...(targets.linkTargets ?? []).map(
      (target) =>
        `- ${target.entityId} — ${target.label}${target.companyOwned ? ' (company owned)' : ''}`,
    ),
    ...(targets.builtInLinkSources?.length
      ? [
          'Built-in records that may take a later addLink (entity), optional only, whose target is a record type you built (custom_); a shared one links only to a target that is not company owned:',
          ...targets.builtInLinkSources.map(
            (source) =>
              `- ${source.entityId} — ${source.label}${source.sharedTargetsOnly ? ' (shared)' : ''}`,
          ),
        ]
      : []),
    ...(targets.approverRoles?.length
      ? [
          'Staff roles an approval may name (requireApproval approver.roleKey), with the permissions each holds:',
          ...targets.approverRoles.map(
            ({ roleKey, label, permissions }) =>
              `- ${roleKey} — ${label}: ${permissions === 'all' ? 'all, except those given by name only' : permissions.join(', ')}`,
          ),
        ]
      : []),
    ...(targets.approvedMoves?.length
      ? [
          'Moves that need an approval now (requireApproval; to change only who approves, repeat the same entity, action and requesterMayDecide):',
          ...targets.approvedMoves.map(
            (move) =>
              `- ${move.entityId} "${move.action}" — ${move.label}: approver ${move.inOrder ? 'in steps (inOrder), each by its own condition' : move.byLines ? (move.byAmount ? 'by its lines and by amount' : 'by its lines') : move.byAmount ? 'by amount' : (move.roleKey ?? 'not named (anyone who may approve)')}, requesterMayDecide ${String(move.requesterMayDecide)}`,
          ),
        ]
      : []),
    ...(targets.comparedLines?.length
      ? [
          'Lines an approval may look at (requireApproval lines: relationId, then in each check fieldId, and through with againstFieldId):',
          ...targets.comparedLines.map(
            ({
              entityId,
              relationId,
              label,
              figures,
              against,
              units,
              againstUnits,
            }) =>
              `- ${entityId} lines ${relationId} — ${label}: figures ${figures.map((one) => `${one.fieldId} "${one.label}"`).join(', ')}; against ${against.map((one) => `[${one.through.join(' > ')}] ${one.fieldId} "${one.label}"`).join(', ')}; texts that may be the unit of a figure ${units.map((one) => `${one.fieldId} "${one.label}"`).join(', ') || 'none'}; units there ${againstUnits.map((one) => `[${one.through.join(' > ')}] ${one.fieldId} "${one.label}"`).join(', ') || 'none'}`,
          ),
        ]
      : []),
    // SIGNIN-PAGE-1: only the signed-in page's drafter lists these.
    ...(targets.namedMoves?.length
      ? [
          'Moves and stages of the record types (a change names a move by its label):',
          ...targets.namedMoves.map(
            ({ entityId, label, moves, stages }) =>
              `- ${entityId} — ${label}: moves ${moves.map((move) => JSON.stringify(move)).join(', ')}; stages ${stages.map((stage) => JSON.stringify(stage)).join(', ')}`,
          ),
        ]
      : []),
    'Choice fields you can add a choice to:',
    ...(targets.choiceFields.length === 0
      ? ['- (none yet)']
      : targets.choiceFields.map(
          (field) =>
            `- ${field.fieldId} — ${field.label} (${field.options.join(', ')})`,
        )),
    'Forms (arrangeLayout upFront lists the added fields to show up front; other optional added fields wait under More details):',
    ...(targets.forms ?? []).map(
      (form) =>
        `- ${form.surfaceId} — ${form.label}: ${form.fields.map((field) => `${field.fieldId} "${field.label}"`).join(', ')}`,
    ),
    ...(targets.templateBindings ?? []).map(
      ({ label, frame, contexts, columns }) =>
        JSON.stringify({
          label,
          formId: frame.formId,
          contexts,
          fields: columns.map(({ fieldId, label, required }) => ({
            fieldId,
            label,
            required,
          })),
        }),
    ),
    'Report sources (collection, eligible fields, and active reports):',
    ...(targets.reports ?? []).map((target) =>
      JSON.stringify({
        source: target.source.listSurfaceId,
        label: target.label,
        reportFields: target.fields.map((f) => ({
          fieldId: f.operand.fieldId,
          label: f.label,
          type: f.operand.type,
          sum: !!(f.operand.currency || f.operand.unitId),
          dateRange: !!f.operand.basis,
        })),
        existing: target.reports
          .filter((r) => r.lifecycle === 'active')
          .map((r) => ({ id: r.revision.reportId, label: r.label })),
        // REPORTS-1 slice 2, generated from the same offer the compiler checks.
        grain: target.grain,
        links: target.links.map((l) => ({
          titleFieldId: l.titleFieldId,
          via: l.link.via,
          label: l.label,
          parent: l.parent,
          fields: l.fields.map((f) => ({
            fieldId: f.operand.fieldId,
            label: f.label,
            type: f.operand.type,
          })),
        })),
        approvedMeasures: target.measures.map((m) => ({
          measureId: m.measureId,
          contractDigest: m.contractDigest,
          label: m.label,
        })),
        namedMeasures: target.namedMeasures
          .filter((m) => m.lifecycle === 'active')
          .map((m) => ({
            measureId: m.revision.measureId,
            label: m.label,
            status: m.revision.status,
          })),
      }),
    ),
    ...sourceReportLines(targets.sourceReports),
    ...(targets.presentation?.length
      ? [
          "Lists and record pages whose look can change (surface, values with type and options, columns or the page's own parts, current rules and drop-downs):",
          ...targets.presentation.map((t) =>
            JSON.stringify({
              surface: t.surfaceId,
              label: t.label,
              values: t.operands.map((o) => ({
                fieldId: o.fieldId,
                label: o.label,
                type: o.type.kind,
                ...(o.options
                  ? { options: o.options.map((x) => x.label) }
                  : {}),
              })),
              columns: t.columns.map((c) => c.fieldId),
              ...(t.page
                ? {
                    page: {
                      fields: t.page.fields,
                      sections: t.page.sections,
                      lineTables: t.page.tables.map((table) => ({
                        id: table.id,
                        label: table.label,
                        columns: table.columns,
                        values: (t.lines?.[table.id] ?? []).map((o) => ({
                          fieldId: o.fieldId,
                          label: o.label,
                          type: o.type.kind,
                          ...(o.options
                            ? { options: o.options.map((x) => x.label) }
                            : {}),
                        })),
                      })),
                      buttons: t.page.buttons,
                      stages: t.page.stages,
                      listButtons: t.page.listButtons,
                    },
                  }
                : {}),
              current: (t.current?.status === 'active'
                ? [...t.current.toneRules, ...(t.current.states ?? [])]
                : []
              ).map((r) => r.reason.text),
              ...(t.current?.status === 'active' && t.current.buttons
                ? {
                    currentButtons: t.current.buttons,
                    currentMenus: t.current.menus ?? [],
                  }
                : {}),
              ...(t.current?.status === 'active' && t.current.nextSteps
                ? { currentNextSteps: t.current.nextSteps }
                : {}),
            }),
          ),
        ]
      : []),
    ...(targets.popupActions?.length
      ? [
          // An act is told once, and then only where it can stand: the asks of
          // an act are the same on every page.
          ...[
            ...new Map(
              targets.popupActions.flatMap((o) =>
                o.engine && !o.idle ? [[o.engine.kind, o] as const] : [],
              ),
            ).values(),
          ].map((o) =>
            JSON.stringify({
              act: o.engine!.kind,
              operation: o.label,
              does: o.engine!.button.does,
              on: o.engine!.button.on,
              inputs: buttonInputs(o),
            }),
          ),
          ...targets.popupActions
            .filter(({ idle }) => !idle)
            .map((o) =>
              JSON.stringify({
                option: popupOptionId(o),
                page: o.page,
                ...(o.everyPage && { everyPage: true }),
                ...(o.engine
                  ? { act: o.engine.kind }
                  : { operation: o.label, inputs: buttonInputs(o) }),
                recordFields: o.sources.map((s) => ({
                  fieldId: s.id,
                  label: s.label,
                })),
              }),
            ),
          ...pickListLines(targets.popupActions),
        ]
      : []),
    ...(targets.tickedButtons?.length
      ? [
          'Lists whose ticked rows can have a button (option, page, actions with what each always asks, fields a person may type, numbers to add up, buttons there now):',
          ...targets.tickedButtons.map((o) =>
            JSON.stringify({
              option: tickedOptionId(o),
              page: o.page,
              actions: o.type.entries.map((e) => ({
                action: e.operationId,
                label: e.name,
                together: e.ticked.together,
                ...(e.mustAsk.length ? { mustAsk: e.mustAsk } : {}),
                ...(e.ownAsks?.length
                  ? {
                      mayAsk: e.ownAsks.map(({ fieldId, label }) => ({
                        id: fieldId,
                        label,
                      })),
                    }
                  : {}),
              })),
              ...(o.type.entries.some((e) => e.mayAsk)
                ? {
                    fields: o.type.fields.map((f) => ({
                      id: f.fieldId,
                      label: f.label,
                    })),
                  }
                : {}),
              numbers: o.type.figures.map((f) => ({
                id: f.fieldId,
                label: f.label,
              })),
              buttons: o.existing.map(({ revision }) => ({
                label: revision.label.text,
                actionId: revision.actionId,
                predecessor: revision.revisionId,
              })),
            }),
          ),
        ]
      : []),
    'Map collections (list surface, collection, direct Address fields, route-order fields, group fields, day fields, saved views):',
    ...(targets.maps ?? []).map((t) =>
      JSON.stringify({
        surface: t.frame.listSurfaceId,
        collection: t.listLabel,
        addresses: t.addresses,
        order: t.orders,
        groups: t.groups,
        dates: t.dates,
        savedViews: t.savedViews,
      }),
    ),
    'Calendar collections (List, record type, source fields and key facts):',
    ...(targets.calendars ?? []).map((t) =>
      JSON.stringify({
        surface: t.frame.listSurfaceId,
        entity: t.frame.entityId,
        points: t.points,
        facts: t.facts,
      }),
    ),
    'Board collections (list surface, stages, moves by operation ID, facts by field ID):',
    ...(targets.boards ?? []).map(
      (t) =>
        t.frame.listSurfaceId +
        ' ' +
        t.listLabel +
        ' stages: ' +
        t.stages.map((stage) => stage.stateId + ' ' + stage.label).join(', ') +
        '; moves: ' +
        (t.moves
          .map(
            (m) =>
              m.operationId +
              ' ' +
              m.label +
              ' (' +
              m.fromStateId +
              ' -> ' +
              m.toStateId +
              ')',
          )
          .join(', ') || 'none') +
        '; facts: ' +
        (t.facts.map((f) => f.fieldId + ' ' + f.label).join(', ') || 'none') +
        '; default facts: ' +
        (t.defaultFacts.join(', ') || 'none'),
    ),
    'Layouts (surface, mode, then sections with their fields, then blocks):',
    ...(targets.layouts ?? []).map(
      (t) =>
        t.body.surfaceId +
        ' ' +
        t.body.mode +
        ' ' +
        (t.closed ? '(only parts and their place) ' : '') +
        (t.closed ? [] : t.body.sections)
          .map(
            (s) =>
              s.id +
              ' ' +
              s.label.text +
              ' [' +
              s.fields.map((f) => f.id + ' ' + f.label.text).join(', ') +
              ']',
          )
          .concat(t.body.blocks.map((b) => b.id + ' ' + b.label.text))
          .concat(
            (t.answers ?? []).map(
              (one) =>
                'answers of ' +
                one.field +
                ': ' +
                one.values.map((v) => `${v.value} "${v.label}"`).join(', '),
            ),
            (t.body.showWhen ?? []).map((rule) => {
              const asked = showWhenAnswers(rule);
              return `${rule.field} shows only when ${asked?.on ?? 'another field'} is ${asked?.values.join(' or ') ?? 'answered'}`;
            }),
          )
          .concat(knownPartLines(t))
          .join('; '),
    ),
    'Lists you can arrange:',
    ...targets.lists
      .filter(isMade)
      .map(
        (list) =>
          `- ${list.surfaceId} — ${list.label}: ${list.columns
            .map(
              (column) =>
                `${column.fieldId} "${column.label}"${column.hidden ? ' (available, hidden)' : ''}`,
            )
            .join(', ')}`,
      ),
    'Saved view targets:',
    ...targets.lists.flatMap((list) =>
      list.savedView
        ? [
            `- ${list.surfaceId} — ${list.label}: ${list.savedView.columns.map((column) => `${column.columnId} "${column.label}"${column.title ? ' (required title)' : ''}${column.sortable ? ' (sortable)' : ''}${column.extra ? ' (a figure, not shown yet)' : ''}`).join(', ')}`,
            ...(list.ofSource
              ? [
                  `  ${list.ofSource.isNew ? 'A source, not a list yet' : 'Rows an engine gives'}: ${list.ofSource.row}`,
                ]
              : []),
            ...(list.savedView.columns.some(({ adds }) => adds)
              ? [
                  `  Can be added up: ${list.savedView.columns.flatMap(({ adds, columnId }) => (adds ? [columnId] : [])).join(', ')}`,
                ]
              : []),
            ...(list.views ?? []).map(
              (view) => `  Has the view ${view.viewId} "${view.label}"`,
            ),
            ...list.savedView.filters.map(
              (filter) =>
                `  Filter ${filter.field} "${filter.label}": ${filter.options.map((option) => `${option.value} "${option.label}"`).join(', ')}`,
            ),
            ...(list.savedView.choices ?? []).map(
              (choice) =>
                `  ${choice.status ? 'Status' : 'Choice'} ${choice.field} "${choice.label}": ${choice.options.map((option) => `${option.value} "${option.label}"`).join(', ')}`,
            ),
            ...(list.savedView.mine ?? []).map(
              (link) => `  Mine link ${link.field} "${link.label}"`,
            ),
            ...(list.savedView.linked ?? []).map(
              (choice) =>
                `  Linked ${choice.link} "${choice.linkLabel}" ${choice.field} "${choice.label}": ${choice.options.map((option) => `${option.value} "${option.label}"`).join(', ')}`,
            ),
            ...(list.savedView.compared ?? []).map(
              ({ operand, label, kind, currency, options }) =>
                `  Condition value ${JSON.stringify(operand)} "${label}" (${kind}${currency ? `, ${currency.kind === 'fixed' ? currency.code : currency.codes.join(' or ')}` : ''})${options ? `: ${options.map((option) => `${option.optionId} "${option.label}"`).join(', ')}` : ''}`,
            ),
          ]
        : [],
    ),
    ...documentTemplatePromptLines(targets),
    ...(targets.lineFills?.length
      ? [
          'Line fill offers (a record whose lines can be filled from the lines of the record a link names):',
          ...targets.lineFills.map(
            (o) =>
              `- ${o.recordLabel} targetLines ${o.lines} from link ${o.sourceLink} (${o.sourceLabel}) lines ${o.sourceLines}; quantity ${o.quantities.map((c) => `${c.id} "${c.label}"`).join(', ')}; batch ${o.batches.map((c) => `${c.id} "${c.label}"`).join(', ') || 'none'}; states ${o.states.map((c) => `${c.id} "${c.label}"`).join(', ')}; copy ${o.pairs.map((c) => `${c.id} "${c.label}"${c.number ? ' (number)' : c.amount ? ' (amount)' : ''}`).join(', ')}`,
          ),
        ]
      : []),
    ...(targets.documentTargets?.length
      ? [
          'Files targets (record types that can have a files field):',
          ...targets.documentTargets.map(
            (target) => `- ${target.entityId} — ${target.label}`,
          ),
        ]
      : []),
    ...(targets.documentFields?.length
      ? [
          'Files fields (can gain an upload category):',
          ...targets.documentFields.map(
            (field) =>
              `- ${field.fieldId} — ${field.label} on ${field.entityId}`,
          ),
        ]
      : []),
    ...(targets.signatureTargets?.length
      ? [
          'Signature targets (record types a signature slot can be signed on):',
          ...targets.signatureTargets.map(
            (t) =>
              `- ${t.entityId} — ${t.label}; templates ${t.templates.map((d) => `${d.revisionId} "${d.label}" (${d.locale})`).join(', ')}; signers ${t.signers.map((r) => `${r.relationId} "${r.label}" (a ${r.contactLabel})`).join(', ')}`,
          ),
        ]
      : []),
    ...(targets.signatureSlots?.length
      ? [
          'Signature slots (their consent wording can change):',
          ...targets.signatureSlots.map(
            (slot) =>
              `- ${slot.fieldId} — ${slot.label} on ${slot.entityId} (${slot.entityLabel}); consent "${slot.consentTitle}" revision ${String(slot.revision)} (${slot.locale})`,
          ),
        ]
      : []),
  ].join('\n');
}

/** At most this many repair turns follow the first draft (AI-BUILD-1 slice 2). */
export const MAXIMUM_DRAFT_REPAIRS = 2;
const MAXIMUM_DIAGNOSTICS = 8;
const MAXIMUM_DIAGNOSTIC_LENGTH = 400;

export type DraftCheckResult<T> =
  | { readonly status: 'accepted'; readonly value: T }
  /** Fed back to the model as structured diagnostics; `value` is returned if no turn is left. */
  | {
      readonly status: 'repair';
      readonly diagnostics: readonly string[];
      readonly value: T;
    }
  /** Never repaired: authority, staleness, or a refusal the platform owns. */
  | { readonly status: 'final'; readonly value: T };

export type CheckableDraft = Extract<
  DraftedRequest,
  { status: 'parsed' | 'workflowDraft' }
>;

export interface DraftingOptions<T> {
  /** Repair turns after the first draft; default MAXIMUM_DRAFT_REPAIRS. */
  readonly maximumRepairs?: number;
  /**
   * The caller's verification of a well-formed draft (compile, workflow
   * type-check, lint and replay). A `repair` result is fed back to the model
   * as the tool result of its call.
   */
  readonly check?: (draft: CheckableDraft) => Promise<DraftCheckResult<T>>;
  /**
   * The live release's definition, so a change-set member can choose targets
   * created by the members before it (a board or map on a new record type).
   */
  readonly definition?: Readonly<Record<string, unknown>>;
  /** CHAT-BLOCK-1: what a page of this server shows by its form, also after an
   * earlier member; absent, nothing. */
  readonly servesForm?: ServesForm | undefined;
  /** Rules generated from the workflow compiler, stated with the SDK. */
  readonly workflowRules?: readonly string[];
  /**
   * SIGN-SLOT-CUSTOMIZE S3: the highest stored revision of a consent in the
   * session's tenant (platform.consent_revision_floor); null when unreadable.
   * Without it no signature slot or consent change is drafted (C10).
   */
  readonly consentRevisionFloor?: (consentId: string) => Promise<number | null>;
  /**
   * BUILDER-REFUND-CHOICE-1: the record types the signed-in author can read
   * now, filled only by the trusted provider (the second argument of
   * customerCreditRefundPreview). With `definition`, the drafter offers the
   * customer credit refund selection over exactly the credits eligible for
   * this author; absent, no refund selection is offered or accepted.
   */
  readonly refundReadable?: readonly StaffLineReference[];
  /** BILL-CONTROL-1: the same reader's supplier payments and credits too. */
  readonly supplierMoney?: boolean;
  /**
   * BUILDER-SUPPLIER-SELECTION-1: the record types the signed-in author can
   * read now, filled only by the trusted provider, as for the manual supplier
   * settlement. With `definition`, the drafter offers the supplier settlement
   * selection over the active supplier types in this list; absent, none is
   * offered or accepted.
   */
  readonly supplierReadable?: readonly StaffLineReference[];
  /**
   * BANK-RECONCILIATION-1: the record types the signed-in author can read
   * now, filled only by the trusted provider, as for the manual receipt form.
   * With `definition`, the drafter offers the customer receipt selection over
   * the customer invoice types in this list; absent, none is offered.
   */
  readonly receiptReadable?: readonly StaffLineReference[];
  /**
   * SIGNIN-PAGE-1: the only kinds offered and accepted (the signed-in page's
   * open kinds). Absent, every catalog kind.
   */
  readonly kinds?: readonly DrafterKindName[];
  readonly signal?: AbortSignal;
}

/** The catalog kinds this request may use. */
const catalogKinds = (options: Pick<DraftingOptions<never>, 'kinds'>) =>
  options.kinds
    ? DRAFTER_CATALOG_KINDS.filter((kind) => options.kinds!.includes(kind))
    : DRAFTER_CATALOG_KINDS;

export interface CheckedDraft<T> {
  readonly status: 'checked';
  readonly value: T;
  /** Repair turns used before this outcome (0 = the first draft). */
  readonly repairs: number;
}

/** Diagnostics as the model reads them: at most 8, each at most 400 characters. */
export function boundedDiagnostics(issues: readonly string[]): string[] {
  const unique = [...new Set(issues.map((issue) => issue.trim()))].filter(
    Boolean,
  );
  const shown = unique
    .slice(0, MAXIMUM_DIAGNOSTICS)
    .map((issue) =>
      issue.length > MAXIMUM_DIAGNOSTIC_LENGTH
        ? `${issue.slice(0, MAXIMUM_DIAGNOSTIC_LENGTH)}…`
        : issue,
    );
  if (unique.length > shown.length)
    shown.push(`(${String(unique.length - shown.length)} more not shown)`);
  return shown;
}

/** CODE-FLOW-1: only where the company has one. */
const workflowOffLine = (workflowIds: readonly string[] = []): string =>
  workflowIds.length
    ? `\nWorkflows there are today: ${workflowIds.join(', ')}. To take one off, send saveWorkflow with workflow {workflowId, takenOff:true} and neither body nor fixtures. To change one, save it again with its workflowId.`
    : '';

export function workflowPromptSection(
  sdk: string,
  rules: readonly string[] = [],
  recordTypes: readonly string[] = [],
  transitions: readonly WorkflowTransitionTarget[] = [],
  engineFacts: readonly WorkflowEngineFactTarget[] = [],
  scheduleFields: readonly WorkflowScheduleFieldTarget[] = [],
  conditionFields: readonly WorkflowConditionFieldTarget[] = [],
  oldStart = false,
  clockViews: readonly ClockViewTarget[] = [],
  fileFields: readonly WorkflowFileFieldTarget[] = [],
): string {
  return [
    'For a workflow use saveWorkflow with workflow {schemaVersion:"v6", workflowId, trigger, grants:{operations,queries,proposes?,reads?,states?}}, a TypeScript body and fixtures. grants.reads names the rows and figures of engines the body reads with sdk.query (those whose query call below answers with columns). The trigger is one of these members:',
    ...workflowTriggerDrafterLines(
      recordTypes,
      transitions,
      engineFacts,
      scheduleFields,
      conditionFields,
      oldStart,
      clockViews,
      fileFields,
    ).map((line) => `- ${line}`),
    `workflowId matches ${WORKFLOW_ID_PATTERN}: lowercase letters, digits and hyphens, starting with a letter (no underscores).`,
    ...rules,
    'Each fixture has the trigger\'s event and effects in execution order {call, result}. Use the exact canonical IDs in these SDK declarations and declare only the calls the body makes. Sleep uses milliseconds (up to 90 days) and yields null. For requests to wait for something outside this application (a reply, a payment provider, a delivery company), return unsupported with missingCapability "durable external-event waits (named gap)". requestApproval yields a boolean. Never call operations or read live records to test a draft.',
    'First ask whether a button, an action that also does other steps, a reminder rule, a list or a report does it: then answer with that and write no workflow.',
    'A body itself only makes records (sdk.operation on a create). Every other act (a move, an edit, a bill, a posting, a record made by a button) it proposes: list the act in grants.proposes and call sdk.propose(act, input, says), which gives a ticket at once and goes on; a person who may do it reads the figures and says yes or no, each proposal by itself. A proposal is a prepared press and NOT an approval: "done" says the act was done, never that somebody agreed to what it rests on; when a person has to approve something, the approval belongs on the act itself. sdk.waitFor([...]) gives {branch, tickets}: the first ticket that is answered, else the first other branch that is met (milliseconds, a day of the company, or a record saved after a revision that was read before), and how every ticket it names stands. Wait for or withdraw every proposal before the body ends; an open one lapses with the run. Set grants.proposes (it may be empty) to use waitFor. In a fixture propose yields the number of its own place among the effects, counted from 0 (or the ticket of the same proposal that is still open), withdraw "withdrawn" or the answer that came first, and a ticket is {ticket, answer:"open"|"done"|"declined"|"withdrawn"|"lapsed", recordId}: recordId is the record of a done act and null otherwise.',
    'Write grants.states in the same step: what the workflow states about itself, and every call is held to it, in the fixtures and at every run. {fills:[{act, always, perhaps}], waits:[...]}: fills has, for each act the body starts or proposes with values, the field and link IDs it fills in every time and those it may leave out (acts and IDs sorted); waits lists, sorted by for, {for:"answer", atMostDays?, untilDay?}, {for:"day"}, {for:"record", atMostDays?, untilDay?} and {for:"time", atMostDays}: atMostDays (1 to 90) says after how many days it goes on without; untilDay:true says that a day branch ends it; leave both out only when it waits until somebody answers.',
    'Where the person wants such an act done without anybody being asked, the workflow still proposes it, and workflow.wishes says so: [{act (one of grants.proposes), because (one line: why nobody has to read each one), aDay, amountFieldId?, mostOne?, mostDay?, currency?, unit? (of goods: the unit they are counted in), fills? (of a change: the fields the body sets)}]. It allows nothing: an owner reads it under “Let a program do something by itself”, chooses the numbers and signs with a passkey, and until then a person is asked every time. Say in your answer which act needs that yes and with which numbers. Put in only numbers the person gave; without how many a day write no wish, and say that the owner chooses it there. You never sign, set or widen one, and never say that it is done by itself already.',
    'grants.papers lets a workflow that an email or a file starts read it into DRAFTS with all their lines: sdk.readPaper({file, as}), file counted from 1 and as a record type, yields {outcome:"made"|"there"|"refused", recordId, reason, doubts}; doubts counts the places of a draft that a person has to look at, so tell somebody when it is not 0. Each entry is {recordTypeId, fills, mostADay, sharePercent, file?:{fieldId,categoryId}, sender?:{relationId,fieldId}, account?:{relationId,fieldId}}: fills lists the fields and links a paper may fill, also of its lines; mostADay papers and sharePercent of the monthly limit bound the cost; sender (only where an email starts it) and account name the field of the linked record that holds their address or account number, for comparing. Put a bank field in fills only when it was asked for by name.',
    sdk,
  ].join('\n');
}

/**
 * The guided choices, recomputed for this author
 * from the live definition and the provider's readable list; a list the
 * caller put on the targets is never trusted.
 */
function withGuidedChoices<T>(
  targets: CustomizationTargets,
  options: DraftingOptions<T>,
): CustomizationTargets {
  const {
    customerCreditRefunds: _ignored,
    heldMoneyTargets: _held,
    supplierMoney: _supplierMoney,
    supplierSettlements: _planted,
    customerReceipts: _receipts,
    creditNotes: _credits,
    recordAdditions: _additions,
    linkedDocuments: _documents,
    ...rest
  } = targets;
  void _ignored;
  void _held;
  void _supplierMoney;
  void _planted;
  void _receipts;
  void _credits;
  void _additions;
  void _documents;
  const suppliers =
    options.definition && options.supplierReadable
      ? supplierSettlementChoices(options.definition, options.supplierReadable)
      : [];
  const invoices =
    options.definition && options.receiptReadable
      ? customerReceiptChoices(options.definition, options.receiptReadable)
      : [];
  const credits =
    options.definition && options.receiptReadable
      ? creditNoteChoices(options.definition, options.receiptReadable)
      : [];
  const additions =
    options.definition && options.receiptReadable
      ? recordAdditionChoices(options.definition, options.receiptReadable)
      : [];
  const withSuppliers = {
    ...rest,
    ...(credits.length ? { creditNotes: credits } : {}),
    ...(suppliers.length ? { supplierSettlements: suppliers } : {}),
    ...(invoices.length ? { customerReceipts: invoices } : {}),
    ...(additions.length ? { recordAdditions: additions } : {}),
  };
  if (!options.definition || !options.refundReadable) return withSuppliers;
  const { choices } = customerCreditRefundPreview(
    options.definition,
    options.refundReadable,
    undefined,
    options.supplierMoney === true,
  );
  const ours = choices.filter((choice) => choice.supplier);
  const theirs = choices.filter((choice) => !choice.supplier);
  const heldTargets = heldRecordTargets(
    options.definition,
    options.receiptReadable ?? [],
  );
  return {
    ...withSuppliers,
    ...(ours.length ? { supplierMoney: ours } : {}),
    ...(theirs.length
      ? {
          customerCreditRefunds: theirs,
          ...(heldTargets.length ? { heldMoneyTargets: heldTargets } : {}),
        }
      : {}),
  };
}

/**
 * OWNER-PURCHASE-2: the bill and invoice types the Customize credit form
 * offers (staffSettlementTargets), over the same readable list.
 */
function creditNoteChoices(
  definition: Readonly<Record<string, unknown>>,
  readable: readonly StaffLineReference[],
) {
  return staffSettlementTargets(
    canonicalAuthoredProjection(catalogDefinition(definition)),
    readable,
  ).flatMap(({ target, label, direction, recognized, goods }) => {
    if (recognized) return [];
    const shown = label
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .normalize('NFC')
      .replace(/\s+/gu, ' ')
      .trim();
    return shown
      ? [
          {
            target,
            label: shown,
            direction,
            ...(goods && { goods: true as const }),
          },
        ]
      : [];
  });
}

/**
 * BANK-RECONCILIATION-1: the customer invoice types the manual Builder's
 * receipt form offers (staffReceiptTargets) that the provider lists as
 * readable for this author, named from the definition as for suppliers.
 */
function customerReceiptChoices(
  definition: Readonly<Record<string, unknown>>,
  readable: readonly StaffLineReference[],
): StaffLineReference[] {
  const visible = distinctStaffReferences(
    staffReceiptTargets(
      canonicalAuthoredProjection(catalogDefinition(definition)),
      readable,
    ).map(({ target, label }) => ({ target, label })),
  ).flatMap(({ target, label }) => {
    const shown = label
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .normalize('NFC')
      .replace(/\s+/gu, ' ')
      .trim();
    return shown ? [{ target, label: shown }] : [];
  });
  // Worded apart from the supplier list's return, which a control targets.
  const choices = distinctStaffReferences(visible);
  return choices;
}

/**
 * BUILDER-EXISTING-1: the existing record types the provider lists as
 * readable for this author that "Add to <record type>" still offers a box
 * for, with the customers this author can read.
 */
function recordAdditionChoices(
  definition: Readonly<Record<string, unknown>>,
  readable: readonly StaffLineReference[],
): RecordAdditionOffers[] {
  const authored = canonicalAuthoredProjection(catalogDefinition(definition));
  return distinctStaffReferences(readable).flatMap(({ target }) => {
    const offer = readableAdditionOffers(
      recordAdditionOffers(authored, target),
      readable,
    );
    return offer &&
      [
        offer.timeEntries,
        offer.recordCost,
        offer.partReturns,
        offer.returnCredit,
        offer.orderedOn,
        offer.invoice,
        offer.direct,
        offer.goodsBack,
        offer.finishedGoods,
      ].some((box) => box?.state === 'offered')
      ? [offer]
      : [];
  });
}

/**
 * BUILDER-SUPPLIER-SELECTION-1: the active supplier record types the manual
 * Builder offers (staffLineReferenceTargets) that the provider lists as
 * readable for this author. Names come from the definition, never the
 * caller; an ambiguous or unsafe name is left out, and the rest are shown
 * without control or format characters.
 */
function supplierSettlementChoices(
  definition: Readonly<Record<string, unknown>>,
  readable: readonly StaffLineReference[],
): StaffLineReference[] {
  const allowed = new Set(readable.map((r) => r.target));
  const visible = distinctStaffReferences(
    staffLineReferenceTargets(
      canonicalAuthoredProjection(catalogDefinition(definition)),
    )
      .filter((t) => allowed.has(t.target))
      .map(({ target, label }) => ({ target, label })),
  ).flatMap(({ target, label }) => {
    const shown = label
      .replace(/[\p{Cc}\p{Cf}]/gu, '')
      .normalize('NFC')
      .replace(/\s+/gu, ' ')
      .trim();
    return shown ? [{ target, label: shown }] : [];
  });
  // Control removal can collapse two otherwise distinct display names.
  // Check both before (including bidi controls) and after rendering.
  return distinctStaffReferences(visible);
}

/**
 * Two-stage drafting (DRAFT-BUDGET-1). The full tool describes every
 * Customize member and grows with each one, so a request first reads only the
 * compact catalog (a name and a one-line purpose per kind, generated from the
 * same table) and chooses the kinds it needs; the draft then reads the full
 * descriptions and schemas of those kinds alone. A kind the first stage did
 * not choose is never accepted from the second; the second may ask once for
 * further kinds by name, and is then offered exactly those as well. Every
 * refusal, repair and check below is the single-call path's, unchanged.
 */
export async function draftPatchFromRequest<T = never>(
  model: DraftingModel,
  request: string,
  targets: CustomizationTargets,
  options: DraftingOptions<T> = {},
): Promise<DraftedRequest | CheckedDraft<T>> {
  const text = request.trim();
  if (text === '') {
    return { issues: ['the request is empty'], status: 'invalid' };
  }
  targets = withGuidedChoices(targets, options);
  const chosen = await chooseDrafterKinds(model, text, targets, options);
  if (chosen.status !== 'chosen') return chosen;
  let kinds = chosen.kinds;
  for (let round = 0; ; round += 1) {
    const askable =
      round === 0
        ? catalogKinds(options).filter((kind) => !kinds.includes(kind))
        : [];
    const drafted = await draftWithKinds(
      model,
      text,
      targets,
      options,
      kinds,
      askable,
    );
    if (drafted.status !== NEED_KINDS) return drafted;
    kinds = DRAFTER_CATALOG_KINDS.filter(
      (kind) => kinds.includes(kind) || drafted.kinds.includes(kind),
    );
  }
}

/**
 * AI-NEW-RECORD-1: plain English to the choices of the signed-in Builder's
 * form "New record with lines". The model is offered that one selection over
 * exactly the links the author may read (the trusted provider's list) and is
 * told of no other record type. The result is what the person would have typed:
 * the page fills the form with it, and the person's own Preview and Save run
 * unchanged. Nothing here records, compiles or saves.
 */
export async function proposeLinkedDocument(
  model: DraftingModel,
  request: string,
  options: {
    readonly definition: Readonly<Record<string, unknown>>;
    readonly parent: StaffLineReference;
    readonly readable: readonly StaffLineReference[];
    readonly signal?: AbortSignal;
  },
): Promise<
  | (LinkedDocumentProposal & { readonly status: 'proposed' })
  | UnsupportedCustomization
  | { readonly issues: readonly string[]; readonly status: 'invalid' }
> {
  const text = request.trim();
  if (text === '')
    return { issues: ['the request is empty'], status: 'invalid' };
  const linkedDocument = {
    parent: options.parent,
    links: supplierSettlementChoices(options.definition, options.readable),
  };
  const drafted = await draftWithKinds(
    model,
    text,
    {
      recordTypes: [],
      choiceFields: [],
      lists: [],
      linkedDocuments: linkedDocument,
    },
    {
      definition: options.definition,
      ...(options.signal && { signal: options.signal }),
    },
    ['changeSet'],
    [],
    linkedDocument,
  );
  if (drafted.status === 'parsed' && drafted.proposal)
    return { status: 'proposed', ...drafted.proposal };
  if (drafted.status === 'unsupported' || drafted.status === 'invalid')
    return drafted;
  return {
    status: 'invalid',
    issues: ['the answer was not a new record with lines'],
  };
}

export const CHOOSE_CUSTOMIZATION_KINDS_TOOL =
  'choose_customization_kinds' as const;

/** The first stage's tool: a list of catalog kind names, nothing else. */
export function kindChoiceTool(
  names: readonly string[] = DRAFTER_CATALOG_KINDS,
): {
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
  readonly name: string;
} {
  return Object.freeze({
    description:
      'Name every kind of change the request needs before it is drafted. A request with several parts lists a kind for each part (they are drafted together); when unsure between kinds, list each.',
    inputSchema: Object.freeze({
      type: 'object',
      properties: {
        kinds: {
          type: 'array',
          items: { type: 'string', enum: [...names] },
          minItems: 1,
          maxItems: MAX_CHOSEN_DRAFTER_KINDS,
        },
      },
      required: ['kinds'],
    }),
    name: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  });
}

export const KIND_CHOICE_TOOL = kindChoiceTool();

/** The first stage's system prompt: the catalog and the record type names. */
export function kindChoiceSystemPrompt(
  targets: CustomizationTargets,
  catalog: readonly string[] = drafterCatalogLines(),
): string {
  return [
    "You read a business person's request for a change to their ERP and choose which kinds of change will draft it. You do not draft it.",
    `Answer ONLY by calling the ${CHOOSE_CUSTOMIZATION_KINDS_TOOL} tool, exactly once. Never answer in text.`,
    'List every kind any part of the request needs; an extra kind is harmless, a missing one is not. If none fits, list the closest: the drafting step refuses what cannot be drafted.',
    'Kinds:',
    ...catalog,
    ...(targets.customerCreditRefunds?.length
      ? [
          'A cash refund of a customer credit, or money received from a customer and held for a record, is drafted as one guided change set: choose declareOpenItem and declareOpenItemApplication for it.',
        ]
      : []),
    ...(targets.supplierMoney?.length
      ? [
          'Money paid to a supplier in advance, or paid back by a supplier, is drafted as one guided change set: choose declareOpenItem and declareOpenItemApplication for it.',
        ]
      : []),
    ...(targets.supplierSettlements?.length
      ? [
          'Supplier bills, payments and their application are drafted as one guided change set: choose declareOpenItem and declareOpenItemApplication for them.',
        ]
      : []),
    ...(targets.customerReceipts?.length
      ? [
          'Customer receipts deposited to the bank later, and their application to invoices, are drafted as one guided change set: choose declareOpenItem and declareOpenItemApplication for them.',
        ]
      : []),
    ...(targets.creditNotes?.length
      ? [
          'Credit notes from a supplier or to a customer, and their application to bills or invoices, are drafted as one guided change set: choose declareOpenItem and declareOpenItemApplication for them.',
        ]
      : []),
    ...(targets.recordAdditions?.length
      ? [
          'Clocked time, the cost of taken stock and a customer invoice for a record type that exists already are drafted as one guided change set: choose declareJournalCostObject and declareOpenItem for them. So is letting goods of an arrival go back to the supplier: choose declareLifecycle for it.',
        ]
      : []),
    `Record types today: ${targets.recordTypes.map((entity) => entity.label).join(', ') || '(none)'}.`,
  ].join('\n');
}

type KindChoice =
  | { readonly status: 'chosen'; readonly kinds: readonly DrafterKindName[] }
  | Extract<DraftedRequest, { status: 'invalid' }>;

/** Reads a first-stage answer: known catalog kinds only, at most the cap. */
export function readKindChoice(
  input: unknown,
  catalog: readonly string[] = DRAFTER_CATALOG_KINDS,
): KindChoice {
  const listed = (input as { kinds?: unknown } | null)?.kinds;
  if (!Array.isArray(listed) || listed.length === 0)
    return { status: 'invalid', issues: ['list at least one kind'] };
  const names = [...new Set(listed)].filter((kind) => kind !== 'changeSet');
  const unknown = names.filter(
    (kind) => !isDrafterKind(kind) || !catalog.includes(kind),
  );
  if (unknown.length)
    return {
      status: 'invalid',
      issues: [
        `unknown kind ${unknown.map((kind) => JSON.stringify(kind)).join(', ')}; choose only kinds from the list`,
      ],
    };
  if (names.length === 0)
    return { status: 'invalid', issues: ['list at least one kind'] };
  if (names.length > MAX_CHOSEN_DRAFTER_KINDS)
    return {
      status: 'invalid',
      issues: [`choose at most ${String(MAX_CHOSEN_DRAFTER_KINDS)} kinds`],
    };
  return {
    status: 'chosen',
    kinds: DRAFTER_CATALOG_KINDS.filter((kind) => names.includes(kind)),
  };
}

async function chooseDrafterKinds<T>(
  model: DraftingModel,
  text: string,
  targets: CustomizationTargets,
  options: DraftingOptions<T>,
): Promise<KindChoice> {
  const names = catalogKinds(options);
  const system = kindChoiceSystemPrompt(
    targets,
    options.kinds &&
      drafterCatalogLines(
        Object.fromEntries(names.map((kind) => [kind, DRAFTER_KINDS[kind]])),
      ),
  );
  const tool = options.kinds ? kindChoiceTool(names) : KIND_CHOICE_TOOL;
  const calls =
    1 + Math.min(1, options.maximumRepairs ?? MAXIMUM_DRAFT_REPAIRS);
  const conversation: DraftingConversationEntry[] = [{ role: 'user', text }];
  let last: KindChoice = {
    issues: ['the model chose no kind of change'],
    status: 'invalid',
  };
  for (let turn = 0; turn < calls; turn += 1) {
    options.signal?.throwIfAborted();
    const answer = await model.next({
      conversation,
      system,
      tools: [tool],
    });
    conversation.push({
      ...(answer.providerContent !== undefined
        ? { providerContent: answer.providerContent }
        : {}),
      role: 'assistant',
      text: answer.text,
      toolCalls: answer.toolCalls,
    });
    const call = answer.toolCalls.find(
      (candidate) => candidate.name === CHOOSE_CUSTOMIZATION_KINDS_TOOL,
    );
    if (!call) {
      last = {
        issues: ['the model answered in text instead of choosing kinds'],
        status: 'invalid',
      };
      conversation.push({
        role: 'user',
        text: `Call the ${CHOOSE_CUSTOMIZATION_KINDS_TOOL} tool; do not answer in text.`,
      });
      continue;
    }
    const choice =
      answer.toolCalls.length === 1
        ? readKindChoice(call.input, names)
        : {
            status: 'invalid' as const,
            issues: ['choose the kinds in one tool call'],
          };
    if (choice.status === 'chosen') return choice;
    last = choice;
    conversation.push({
      results: answer.toolCalls.map((candidate) => ({
        content:
          candidate.id === call.id
            ? [
                'The choice was not accepted:',
                ...boundedDiagnostics(choice.issues).map(
                  (issue) => `- ${issue}`,
                ),
                `Call the ${CHOOSE_CUSTOMIZATION_KINDS_TOOL} tool again.`,
              ].join('\n')
            : `Ignored: call only the ${CHOOSE_CUSTOMIZATION_KINDS_TOOL} tool.`,
        id: candidate.id,
        isError: true,
      })),
      role: 'tool',
    });
  }
  return last;
}

// Record and field changes need the current record, link, form and file
// choices. Sending every report, workflow and posting target with them can
// exhaust the conversation before the first draft. Filter only prompt context,
// never the targets used for admission. Recompute after a request for more
// kinds. Mixed requests keep the shared catalog but only need report,
// presentation and saved view details when those tools are offered.
const recordKinds = new Set<DrafterKindName>([
  'addRecordType',
  'addLineTable',
  'addLink',
  'addField',
  'addChoice',
  'addDocumentField',
  'addUploadCategory',
  'addDateTimeField',
  'addAddressField',
]);

/** BOOKS-REPORT-1: what a report over the rows of an engine, or of a list, can
 * be made of: the same sources and columns as on the form. */
function sourceReportLines(
  reports: CustomizationTargets['sourceReports'],
): readonly string[] {
  if (!reports?.hosts.length) return [];
  return [
    'sourceReports.hosts (a list the report stands beside, and its reports):',
    ...reports.hosts.map(({ source, label, reports: beside }) =>
      JSON.stringify({
        listSurfaceId: source.listSurfaceId,
        label,
        existing: beside
          .filter((r) => r.lifecycle === 'active')
          .map((r) => ({
            id: r.revision.reportId,
            label: r.label,
            sourceId:
              'engine' in r.revision.body
                ? r.revision.body.engine.sourceId
                : undefined,
          })),
      }),
    ),
    'sourceReports.sources (what one row is; movements have a period, the others a day or now; each column with its kind; + means it can be added up):',
    ...reports.sources.names.flatMap(({ sourceId }) => {
      const source = reports.sources.of(sourceId);
      if (!source) return [];
      return [
        `- ${sourceId} — ${source.label}: ${source.row}; ${source.speaksOf}; ${source.columns
          .map(
            ({ columnId, label, value, adds }) =>
              `${columnId} "${label}" ${value.kind}${value.kind === 'record' && value.code ? ' with code' : ''}${adds ? '+' : ''}${
                value.kind === 'choice'
                  ? ` (${value.options.map((o) => `${o.optionId} "${o.label}"`).join(', ')})`
                  : ''
              }`,
          )
          .join(', ')}${(source.chooses ?? [])
          .map(
            ({ choiceId, label, words, options }) =>
              `; every report must say in chosen ${choiceId} "${label}": ${options.map((o) => `${o.optionId} "${o.label}"`).join(' or ')} (${words})`,
          )
          .join('')}`,
      ];
    }),
  ];
}

function draftContext(
  targets: CustomizationTargets,
  kinds: readonly DrafterKindName[],
): CustomizationTargets {
  if (!kinds.every((kind) => recordKinds.has(kind))) {
    const selected = new Set(kinds);
    const { sourceReports, ...rest } = targets;
    return {
      ...rest,
      ...(selected.has('addReportRevision') ||
      selected.has('addMeasureRevision')
        ? {}
        : { reports: [] }),
      ...(sourceReports &&
        selected.has('addReportRevision') && { sourceReports }),
      // EXPLAIN-1: long, and only a rule for odd entries needs it.
      oddRuleOffers: selected.has('declareOddRule')
        ? (targets.oddRuleOffers ?? []).map(oddRuleOfferTold)
        : [],
      ...(selected.has('addPresentationRevision') ? {} : { presentation: [] }),
      // BOOKS-PARTS-1: every part on every page; only its own kind needs it.
      ...(selected.has('declareEnginePart') ? {} : { enginePartOffers: [] }),
      // BOOKS-START-1: the same.
      ...(selected.has('declareReadySet') ? {} : { readySetOffers: [] }),
      // CODE-READ-1: long, and only a query needs it.
      ...(selected.has('saveLogicBlock')
        ? {}
        : { queryLists: [], querySources: [], programs: [] }),
      lists: selected.has('saveListView')
        ? targets.lists
        : targets.lists.filter(isMade).map(({ surfaceId, label, columns }) => ({
            surfaceId,
            label,
            columns,
          })),
    };
  }
  return {
    recordTypes: targets.recordTypes,
    choiceFields: targets.choiceFields,
    lists: [],
    linkTargets: targets.linkTargets ?? [],
    documentTargets: targets.documentTargets ?? [],
    documentFields: targets.documentFields ?? [],
    signatureTargets: targets.signatureTargets ?? [],
    forms: targets.forms ?? [],
  };
}

async function draftWithKinds<T>(
  model: DraftingModel,
  text: string,
  targets: CustomizationTargets,
  options: DraftingOptions<T>,
  kinds: readonly DrafterKindName[],
  askable: readonly DrafterKindName[],
  /** AI-NEW-RECORD-1: set only by `proposeLinkedDocument`. */
  linkedDocument?: NonNullable<CustomizationTargets['linkedDocuments']>,
): Promise<
  | DraftedRequest
  | CheckedDraft<T>
  | {
      readonly status: typeof NEED_KINDS;
      readonly kinds: readonly DrafterKindName[];
    }
> {
  const offered = offeredDrafterKinds(kinds);
  const tool = draftingTool(
    offered,
    askable,
    offeredChangeSetSelections(targets),
  );
  const system =
    draftingSystemPrompt(draftContext(targets, kinds)) +
    (targets.workflowSdk && kinds.includes('saveWorkflow')
      ? `\n${workflowPromptSection(
          targets.workflowSdk,
          options.workflowRules,
          (targets.linkTargets ?? [])
            .filter(
              ({ companyOwned, entityId }) =>
                companyOwned &&
                (targets.workflowRecordTypeIds ?? []).includes(entityId),
            )
            .map(
              ({ entityId, label }) => `${entityId} (${JSON.stringify(label)})`,
            ),
          // Only states of admissible machines, on company-owned types the
          // release creates: the compiler's rule, never a model guess.
          (targets.workflowTransitionTargets ?? []).filter(({ recordTypeId }) =>
            (targets.linkTargets ?? []).some(
              ({ companyOwned, entityId }) =>
                companyOwned &&
                entityId === recordTypeId &&
                (targets.workflowRecordTypeIds ?? []).includes(entityId),
            ),
          ),
          // Only facts an engine binding declares on such a type, and only
          // values no timer enters: the compiler's rule.
          (targets.workflowEngineFactTargets ?? []).filter(
            ({ recordTypeId, values }) =>
              values.length > 0 &&
              (targets.linkTargets ?? []).some(
                ({ companyOwned, entityId }) =>
                  companyOwned &&
                  entityId === recordTypeId &&
                  (targets.workflowRecordTypeIds ?? []).includes(entityId),
              ),
          ),
          // Only date fields of such a type, with the contract to pin.
          (targets.workflowScheduleFieldTargets ?? []).filter(
            ({ recordTypeId, fields }) =>
              fields.length > 0 &&
              (targets.linkTargets ?? []).some(
                ({ companyOwned, entityId }) =>
                  companyOwned &&
                  entityId === recordTypeId &&
                  (targets.workflowRecordTypeIds ?? []).includes(entityId),
              ),
          ),
          // Only fields the condition binder admits, of such a type.
          (targets.workflowConditionFieldTargets ?? []).filter(
            ({ recordTypeId, fields }) =>
              fields.length > 0 &&
              (targets.linkTargets ?? []).some(
                ({ companyOwned, entityId }) =>
                  companyOwned &&
                  entityId === recordTypeId &&
                  (targets.workflowRecordTypeIds ?? []).includes(entityId),
              ),
          ),
          targets.workflowOldStart,
          // Only saved views of such a type that keep to something.
          (targets.workflowClockViewTargets ?? []).filter(({ recordTypeId }) =>
            (targets.linkTargets ?? []).some(
              ({ companyOwned, entityId }) =>
                companyOwned &&
                entityId === recordTypeId &&
                (targets.workflowRecordTypeIds ?? []).includes(entityId),
            ),
          ),
          (targets.workflowFileFieldTargets ?? []).filter(({ recordTypeId }) =>
            (targets.workflowRecordTypeIds ?? []).includes(recordTypeId),
          ),
        )}${workflowOffLine(targets.workflowIds)}`
      : '');
  const context: DraftContext = {
    targetsAfter: options.definition
      ? targetsAfter(options.definition, options.servesForm)
      : undefined,
    definitionAfter: options.definition
      ? definitionAfter(options.definition)
      : undefined,
    definition: options.definition,
    consentFloors: new Map(),
    refundReadable: options.refundReadable,
    supplierMoney: options.supplierMoney,
    supplierReadable: options.supplierReadable,
    receiptReadable: options.receiptReadable,
    linkedDocument,
  };
  const calls = 1 + (options.maximumRepairs ?? MAXIMUM_DRAFT_REPAIRS);
  const conversation: DraftingConversationEntry[] = [{ role: 'user', text }];
  let last: DraftedRequest | CheckedDraft<T> = {
    issues: ['the model proposed no change'],
    status: 'invalid',
  };
  // APP-QUALITY-1: a change that works and reads badly goes back once, while a
  // turn is left. What worked is kept: if the next one does not, it stands.
  let working: CheckableDraft | undefined;
  let reads: readonly string[] = [];
  for (let turn = 0; turn < calls; turn += 1) {
    options.signal?.throwIfAborted();
    const answer = await model.next({ conversation, system, tools: [tool] });
    conversation.push({
      ...(answer.providerContent !== undefined
        ? { providerContent: answer.providerContent }
        : {}),
      role: 'assistant',
      text: answer.text,
      toolCalls: answer.toolCalls,
    });
    const call = answer.toolCalls.find(
      (candidate) => candidate.name === DRAFT_CUSTOMIZATION_TOOL,
    );
    if (!call) {
      last = {
        issues: ['the model answered in text instead of proposing a change'],
        status: 'invalid',
      };
      conversation.push({
        role: 'user',
        text: `Call the ${DRAFT_CUSTOMIZATION_TOOL} tool; do not answer in text.`,
      });
      continue;
    }
    if (answer.toolCalls.length === 1 && kindOf(call.input) === NEED_KINDS) {
      const wanted = (call.input as { needKinds?: unknown }).needKinds;
      const asked = Array.isArray(wanted)
        ? [...new Set(wanted)].filter((kind): kind is DrafterKindName =>
            askable.includes(kind as DrafterKindName),
          )
        : [];
      if (
        asked.length &&
        Array.isArray(wanted) &&
        asked.length === new Set(wanted).size
      )
        return { status: NEED_KINDS, kinds: asked };
    }
    const notOffered = drafterKindsOf(call.input).filter(
      (kind) => !(offered as readonly string[]).includes(kind),
    );
    const outcome: DraftedRequest =
      answer.toolCalls.length !== 1
        ? {
            status: 'invalid' as const,
            issues: ['propose the complete change in one tool call'],
          }
        : notOffered.length
          ? {
              status: 'invalid' as const,
              issues: [
                `${notOffered.map((kind) => JSON.stringify(kind)).join(', ')} ${notOffered.length === 1 ? 'is' : 'are'} not offered for this request; use only ${offered.join(', ')}${askable.length ? `, or ask for another kind with kind "${NEED_KINDS}"` : ''}.`,
              ],
            }
          : (await readConsentFloors(call.input, targets, context, options),
            readToolInput(call.input, targets, context));
    // A refusal is the model's (or the platform's) judgement: never repaired.
    if (outcome.status === 'unsupported') {
      if (!working) return outcome;
      break;
    }
    let diagnostics: readonly string[];
    if (outcome.status === 'invalid') {
      last = outcome;
      diagnostics = outcome.issues;
    } else if (
      !working &&
      turn + 1 < calls &&
      (reads = readsBadly(outcome, options)).length
    ) {
      working = outcome;
      last = outcome;
      diagnostics = reads;
    } else if (!options.check) {
      return outcome;
    } else {
      options.signal?.throwIfAborted();
      const checked = await options.check(outcome);
      const result = {
        status: 'checked' as const,
        value: checked.value,
        repairs: turn,
      };
      if (checked.status !== 'repair') return result;
      last = result;
      diagnostics = checked.diagnostics;
    }
    const shown = boundedDiagnostics(diagnostics);
    conversation.push({
      results: [
        ...answer.toolCalls.map((candidate) => ({
          content:
            candidate.id === call.id
              ? [
                  'The change was not accepted:',
                  ...shown.map((issue) => `- ${issue}`),
                  `Call the ${DRAFT_CUSTOMIZATION_TOOL} tool again with a corrected change that still does everything the person asked.`,
                ].join('\n')
              : 'Ignored: call only the drafting tool.',
          id: candidate.id,
          isError: true,
        })),
      ],
      role: 'tool',
    });
  }
  if (!working) return last;
  // The wording was asked for twice and the change is right as it was first.
  if (!options.check) return working;
  const { value } = await options.check(working);
  return { status: 'checked', value, repairs: 0 };
}

/** APP-QUALITY-1: what would stand on a screen that should not, for the model
 * to mend before a person sees it. Only what the change itself brings. */
function readsBadly<T>(
  outcome: CheckableDraft,
  { definition }: DraftingOptions<T>,
): readonly string[] {
  if (outcome.status !== 'parsed' || outcome.guided || !definition) return [];
  return appQualityOfChange(definition, outcome.patch).map(
    ({ says, cure }) => `${says} ${cure}`,
  );
}

// ---------------------------------------------------------------- tool input

interface DraftContext {
  /** Targets on the live release plus the change-set members before one. */
  readonly targetsAfter?:
    ((prior: readonly unknown[]) => CustomizationTargets | null) | undefined;
  /** X17-S4a: the catalog itself, for a member whose body is produced from it. */
  readonly definitionAfter?:
    | ((prior: readonly unknown[]) => Readonly<Record<string, unknown>> | null)
    | undefined;
  /** S3: the live definition, for a signature slot's minted IDs. */
  readonly definition?: Readonly<Record<string, unknown>> | undefined;
  /** S3: stored consent maxima read before this turn's selections expand. */
  readonly consentFloors?: Map<string, number | null>;
  /** BUILDER-REFUND-CHOICE-1: DraftingOptions.refundReadable. */
  readonly refundReadable?: readonly StaffLineReference[] | undefined;
  /** BILL-CONTROL-1: DraftingOptions.supplierMoney. */
  readonly supplierMoney?: boolean | undefined;
  /** BUILDER-SUPPLIER-SELECTION-1: DraftingOptions.supplierReadable. */
  readonly supplierReadable?: readonly StaffLineReference[] | undefined;
  /** BANK-RECONCILIATION-1: DraftingOptions.receiptReadable. */
  readonly receiptReadable?: readonly StaffLineReference[] | undefined;
  /** AI-NEW-RECORD-1: the opened record type and the author's readable links. */
  readonly linkedDocument?:
    NonNullable<CustomizationTargets['linkedDocuments']> | undefined;
}

/**
 * CROSS-RECORD-RULES §2.4: a drafted move rule is a choice of listed IDs; it
 * becomes the member by labels, so the model never types a label or an ID it
 * was not offered.
 */
function guardMoveMember(
  { askedWhen, ...req }: Record<string, unknown>,
  targets: CustomizationTargets,
): unknown {
  const member = guardMoveRequirement(req, targets);
  // OUTSIDE-1-A1: the same member as the form writes, whatever it asks.
  return askedWhen === undefined ? member : { ...member, askedWhen };
}
function guardMoveRequirement(
  req: Record<string, unknown>,
  targets: CustomizationTargets,
): Record<string, unknown> {
  const target = targets.guardMoves?.find((t) => t.entityId === req.entity);
  const move = target?.moves.find((m) => m.operationId === req.action);
  const otherwise =
    req.otherwise === 'warn' ? { otherwise: 'warn' as const } : {};
  // FACTS-1: the records that link here, or a count of the lines.
  const fact = draftedRecordFact(req, target);
  if (fact) {
    if (!target || !move)
      throw new Error('Choose a listed record type and a listed action.');
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: fact,
      ...otherwise,
    };
  }
  // GOING-OUT-1: its bills are paid.
  if (req.billsPaid !== undefined) {
    const { letThrough, ...wanted } = req.billsPaid as {
      share?: string;
      amount?: PaidAmountRequirement;
      held?: string[];
      atOut?: true;
      letThrough?: { action: string; reason: string };
    };
    const through = target?.moves.find(
      (m) => m.operationId === letThrough?.action,
    );
    if (
      !target?.billsPaid ||
      !move ||
      (letThrough && !through) ||
      (wanted.atOut && !target.billsPaid.goesOut) ||
      Object.keys(req).some(
        (key) =>
          !['entity', 'kind', 'action', 'billsPaid', 'otherwise'].includes(
            key,
          ) && req[key] !== undefined,
      ) ||
      req.otherwise === 'warn'
    )
      throw new Error(
        'Choose a listed record type whose bills can be waited for, listed actions, and nothing else to wait for; it refuses, it never warns.',
      );
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: {
        kind: 'billsPaid',
        ...wanted,
        ...(letThrough && through
          ? { letThrough: { action: through.label, reason: letThrough.reason } }
          : {}),
      },
    };
  }
  // GREEN-TAG-1: conditions on the record's own lines, parts and clocks.
  if (req.creditLimit !== undefined) {
    const wanted = req.creditLimit as {
      customer: string;
      limit: string;
      amount: string;
      lines?: string;
      agreed: string[];
      letThrough?: { action: string; reason: string };
    };
    const through = target?.moves.find(
      (m) => m.operationId === wanted.letThrough?.action,
    );
    if (
      !target?.creditLimit ||
      !move ||
      (wanted.letThrough && !through) ||
      [
        'link',
        'states',
        'whenEmpty',
        'notBooked',
        'linesIn',
        'partsTaken',
        'clocksStopped',
        'partsBack',
        'partsBilled',
        'signature',
        'filesGiven',
        'message',
      ].some((key) => req[key] !== undefined) ||
      req.otherwise === 'warn'
    )
      throw new Error(
        'Choose a listed record type with a credit limit, listed actions, and nothing else to wait for; it refuses, it never warns.',
      );
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: {
        kind: 'creditLimit',
        customer: wanted.customer,
        limit: wanted.limit,
        amount: {
          field: wanted.amount,
          ...(wanted.lines ? { lines: wanted.lines } : {}),
        },
        agreed: wanted.agreed,
        ...(wanted.letThrough && through
          ? {
              letThrough: {
                action: through.label,
                reason: wanted.letThrough.reason,
              },
            }
          : {}),
      },
    };
  }
  const own = [
    'linesIn',
    'partsTaken',
    'clocksStopped',
    'partsBack',
    'partsBilled',
  ].filter((kind) => req[kind]);
  if (own.length) {
    if (
      own.length > 1 ||
      !target ||
      !move ||
      req.link ||
      req.states ||
      req.notBooked
    )
      throw new Error(
        'Choose a listed record type, one of its listed actions and one condition; a condition on its own lines, parts or clocks names no link or stages.',
      );
    const lines = req.linesIn as
      | {
          lines: string;
          when?: string;
          field: string;
          answers: string[];
          whenNone?: 'allow';
          stays?: true;
        }
      | undefined;
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: lines ? { kind: 'linesIn', ...lines } : { kind: own[0]! },
      ...otherwise,
    };
  }
  const message =
    typeof req.message === 'string' && req.message.trim()
      ? { message: req.message.trim() }
      : {};
  if (req.then !== undefined) {
    if (
      !target?.facts ||
      !move ||
      [
        'link',
        'states',
        'whenEmpty',
        'notBooked',
        'signature',
        'filesGiven',
      ].some((key) => req[key] !== undefined) ||
      req.otherwise === 'warn'
    )
      throw new Error(
        'Choose a listed record type, one of its listed actions and listed facts for when and then, with nothing else to wait for and no warning.',
      );
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: {
        kind: 'whenThen',
        ...(req.when === undefined ? {} : { when: req.when }),
        then: req.then,
      },
      ...message,
    };
  }
  if (req.filesGiven !== undefined) {
    const files = target?.files?.find((one) => one.fieldId === req.filesGiven);
    if (
      !target ||
      !move ||
      !files ||
      ['link', 'states', 'whenEmpty', 'notBooked', 'signature'].some(
        (key) => req[key] !== undefined,
      ) ||
      req.otherwise === 'warn'
    )
      throw new Error(
        'Choose a listed record type, one of its listed actions and one of its listed files fields, with nothing else to wait for and no warning.',
      );
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: { kind: 'filesGiven', field: files.fieldId },
      ...message,
    };
  }
  if (req.signature !== undefined) {
    const signature = target?.signatures?.find(
      (s) => s.field === req.signature,
    );
    if (
      !target ||
      !move ||
      !signature ||
      req.link !== undefined ||
      req.states !== undefined ||
      req.whenEmpty !== undefined ||
      req.notBooked !== undefined ||
      req.otherwise === 'warn'
    )
      throw new Error(
        'Choose a listed record type, one of its listed actions and one of its listed signature slots, with no link, stages or warning.',
      );
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: { kind: 'signed', field: signature.field },
      ...message,
    };
  }
  if (req.notBooked === true) {
    if (!target?.booked || !move || req.link || req.states)
      throw new Error(
        'Choose a listed record type that other records book, and one of its listed actions; no link or stages.',
      );
    if (req.stockLeaves && !(req.nobodyHas && target.stocked))
      throw new Error(
        'Say how the stock leaves only for a type listed as stock, with nobodyHas.',
      );
    return {
      kind: 'guardMove',
      entity: target.entityId,
      action: move.label,
      requires: {
        kind: 'notBooked',
        ...(req.nobodyHas ? { nobodyHas: true } : {}),
        ...(req.stockLeaves ? { stockLeaves: req.stockLeaves } : {}),
      },
      ...otherwise,
    };
  }
  const link = target?.linkedLifecycles.find((l) => l.link === req.link);
  const states = Array.isArray(req.states) ? req.states.map(String) : [];
  const labels = states.map(
    (stateId) => link?.states.find((s) => s.stateId === stateId)?.label,
  );
  if (!target || !move || !link || !labels.length || labels.some((l) => !l))
    throw new Error(
      'Choose a listed record type, one of its listed actions and links, and stages listed for that link.',
    );
  return {
    kind: 'guardMove',
    entity: target.entityId,
    action: move.label,
    requires: {
      kind: 'linkedIn',
      link: link.link,
      states: labels,
      ...(req.whenEmpty === 'allow' ? { whenEmpty: 'allow' } : {}),
    },
    ...otherwise,
    ...message,
  };
}

function definitionAfter(definition: Readonly<Record<string, unknown>>) {
  return (prior: readonly unknown[]) => {
    const patches: CustomizationPatch[] = [];
    for (const member of prior) {
      const parsed = parseCustomizationPatch(member);
      if (parsed.status !== 'parsed') return null;
      patches.push(parsed.patch);
    }
    const applied = applyCustomizationPatches(definition, patches);
    return applied.status === 'applied' ? applied.authored : null;
  };
}

function targetsAfter(
  definition: Readonly<Record<string, unknown>>,
  serves: ServesForm | undefined,
) {
  return (prior: readonly unknown[]): CustomizationTargets | null => {
    const patches: CustomizationPatch[] = [];
    for (const member of prior) {
      const parsed = parseCustomizationPatch(member);
      if (parsed.status !== 'parsed') return null;
      patches.push(parsed.patch);
    }
    const applied = applyCustomizationPatches(definition, patches);
    return applied.status === 'applied'
      ? offeredForms(
          customizationTargets(
            applied.authored as unknown as Parameters<
              typeof customizationTargets
            >[0],
          ),
          applied.authored,
          serves,
        )
      : null;
  };
}

const kindOf = (input: unknown) =>
  input && typeof input === 'object'
    ? (input as { kind?: unknown }).kind
    : undefined;

/** FORMULAS-1: the choices a formula reads and fills, with their options. */
const offeredChoices = (
  kinds: NonNullable<
    CustomizationTargets['validationTargets']
  >[number]['otherKinds'],
): string => {
  const own = (kinds ?? []).filter(
    ({ holds, relationId }) => holds === 'choice' && relationId === undefined,
  );
  return own.length
    ? `. Choices for a formula ${own.map(({ label, fieldId, options }) => `${fieldId} "${label}" (${(options ?? []).map((one) => one.label).join(' | ')})`).join(', ')}`
    : '';
};

const sameLabel = (a: unknown, b: unknown) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * One drafted member as the patch member(s) it stands for. Choice-shaped
 * kinds are converted here; every other kind passes through unchanged and is
 * read by the patch parser.
 */
function convertMember(
  input: unknown,
  base: CustomizationTargets,
  context: DraftContext,
  prior: readonly unknown[],
): unknown[] {
  const req = (input ?? {}) as Record<string, unknown>;
  const local = () =>
    (prior.length ? context.targetsAfter?.(prior) : null) ?? base;
  // CHANGE-KIND-SCAFFOLD-1: a descriptor kind converts its own member.
  const toMembers = changeKindDescriptor(kindOf(input))?.drafter.toMembers;
  if (toMembers)
    return toMembers({
      input,
      req,
      base,
      local,
      definitionAfter: context.definitionAfter,
      prior,
    });
  switch (kindOf(input)) {
    // TOTALS-SHOWN-1: a total the request says nothing more about is seen,
    // as the forms' two boxes are ticked until a person clears them.
    case 'addDerivedValue':
      return spokenFormula(req, local()).map(withTotalPlaces);
    case 'declareLineFill':
      return [lineFillMember(req, local())];
    case 'addValidation':
      return [validationMember(req, base)];
    case 'guardMove':
      return [guardMoveMember(req, base)];
    case 'addCalculatedDisplayField':
      return [calculatedDisplayMember(req, base)];
    case 'addLayoutRevision': {
      const target = base.layouts?.find(
        (t) => t.body.surfaceId === req.surface && t.body.mode === req.mode,
      );
      if (!target || !req.layoutEdit || typeof req.layoutEdit !== 'object')
        throw new Error('Choose a declared layout and edit.');
      return [
        layoutCommand(
          target,
          req.layoutEdit as Parameters<typeof layoutCommand>[1],
        ),
      ];
    }
    case 'addRecordTemplateBindingRevision':
      return [
        draftTemplateBinding(
          local().templateBindings ?? [],
          req.templateBinding,
        ),
      ];
    case 'declareResourceBlock':
      return [
        draftResourceBlock(
          local().bookingRules ?? {
            blocks: [],
            eligibility: [],
            optionalChoices: [],
          },
          input,
        ),
      ];
    case 'declareResourceEligibility':
      return [
        draftResourceEligibility(
          local().bookingRules ?? {
            blocks: [],
            eligibility: [],
            optionalChoices: [],
          },
          input,
        ),
      ];
    case 'declareBookingClass':
      return [draftBookingClass(local().bookingClasses ?? [], input)];
    case 'declareBookableResource':
      return [draftBookableResource(local().bookableResources ?? [], input)];
    // BOOKING-SLOT-UI slice 3: when a listed role may be booked.
    case 'limitBookingStates':
      return draftBookingStates(local().bookingStates ?? [], input);
    case 'declareBookingSlot':
      return [
        draftBookingSlot(
          local().bookableResources ?? [],
          local().bookingOwners ?? [],
          input,
          prior,
        ),
      ];
    case 'addReportRevision': {
      const { report } =
        DRAFTER_SELECTION_SCHEMAS.addReportRevision.parse(input);
      const overEngines = local().sourceReports;
      const chosen = overEngines?.hosts.find(
        (host) =>
          host.source.listSurfaceId === report.listSurfaceId &&
          (report.engine !== undefined ||
            host.reports.some((r) => r.revision.reportId === report.reportId)),
      );
      if (overEngines && chosen)
        return [
          draftSourceReport(
            overEngines,
            report.listSurfaceId,
            report.label,
            report.engine,
            report.reportId,
            report.status,
          ),
        ];
      const target = local().reports?.find(
        (candidate) => candidate.source.listSurfaceId === report.listSurfaceId,
      );
      if (!target) throw new Error('Choose an available report source.');
      return [
        draftReport(
          target,
          report.label,
          report.choices,
          report.reportId,
          report.status,
        ),
      ];
    }
    case 'addMeasureRevision': {
      const { measure } =
        DRAFTER_SELECTION_SCHEMAS.addMeasureRevision.parse(input);
      const target = local().reports?.find(
        (candidate) => candidate.source.listSurfaceId === measure.listSurfaceId,
      );
      if (!target) throw new Error('Choose an available report source.');
      return [
        draftMeasure(
          target,
          measure.label,
          measure.status,
          measure.operator,
          measure.measureId,
          measure.filters,
        ),
      ];
    }
    case 'addPresentationRevision':
      return [presentationMember(local().presentation ?? [], input)];
    case 'addPopupActionRevision':
      return [
        popupCommand(
          base.popupActions ?? [],
          req.button,
          base.tickedButtons ?? [],
        ),
      ];
    case 'addLinkedStep':
      return [
        (input as { opens?: unknown }).opens !== undefined
          ? draftOpenedRecord(
              local().openedRecords ?? [],
              String(req.operation),
              req.opens,
            )
          : (input as { remove?: unknown }).remove === true
            ? draftStepOff(local(), input)
            : draftLinkedStep(local().linkedSteps ?? [], input),
      ];
    case 'declareLineStock':
      return [draftLineStock(local().lineStock ?? [], input)];
    case 'declareDocumentGeneration':
      // AI-BUILDER-PARITY-1: the create-from and the billing button, by the
      // builders the Customize screen calls.
      return [draftDocumentGenerationFromInput(local(), input)];
    case 'addBookingSlotTasks': {
      // UNIT-STOCK-2: the same change kind also says what stock a role moves.
      const { bookingSlotTasks: setting } = BookingSlotTasksDraft.parse(input);
      if (
        setting.action === 'allowExchange' ||
        setting.action === 'stopExchange'
      )
        return [draftSlotExchange(local().bookingSlotExchange ?? [], setting)];
      if (
        setting.action === 'allowCorrections' ||
        setting.action === 'stopCorrections'
      )
        return [
          draftSlotCorrections(local().bookingSlotCorrections ?? [], setting),
        ];
      if (setting.action === 'allowLosses' || setting.action === 'stopLosses')
        return [draftSlotLosses(local().bookingSlotLosses ?? [], setting)];
      if (setting.action === 'allowLate' || setting.action === 'stopLate')
        return [draftSlotLate(local().bookingSlotLate ?? [], setting)];
      if (setting.action === 'allowDates' || setting.action === 'stopDates')
        return [draftSlotDates(local().bookingSlotDates ?? [], setting)];
      if (
        setting.action === 'recordDownTime' ||
        setting.action === 'stopDownTime'
      )
        return [draftSlotPause(local().bookingSlotDownTime ?? [], setting)];
      if (
        setting.action === 'allowChargeStop' ||
        setting.action === 'removeChargeStop'
      )
        return [draftSlotStop(local().bookingSlotChargeStop ?? [], setting)];
      if (setting.action === 'askByKind' || setting.action === 'stopByKind')
        return [draftSlotKind(local().bookingSlotKinds ?? [], setting)];
      if (
        setting.action === 'allowCollection' ||
        setting.action === 'removeCollection'
      )
        return [draftSlotMoments(local().bookingSlotMoments ?? [], setting)];
      return setting.action === 'add'
        ? [draftBookingSlotTasksChoice(local().bookingSlotTasks ?? [], input)]
        : setting.action === 'takePeriod' || setting.action === 'leavePeriod'
          ? [draftSlotPeriod(local().bookingSlotPeriods ?? [], setting)]
          : draftSlotStock(local().bookingSlotStock ?? [], setting);
    }
    case 'bindRatePlan': {
      // FEE-28-1: a plan of the same change that is refused is not listed; its
      // own reason is the answer, not that there is no such plan.
      for (const plan of prior.filter(
        (member) => kindOf(member) === 'addRatePlanVersion',
      )) {
        const parsed = parseCustomizationPatch(plan);
        if (parsed.status === 'invalid')
          throw new Error(parsed.issues.join('; '));
      }
      const targets = local().ratePlanBindings ?? {
        plans: [],
        billedTypes: [],
        invoices: [],
      };
      return [
        ...withUnusedTimeCredit(targets, draftRatePlanBinding(targets, input)),
      ];
    }
    case 'addDocumentTemplateRevision':
      return [
        draftDocumentTemplate(local().documentTemplateTargets ?? [], input),
      ];
    case 'retireDocumentTemplate':
      return [
        draftDocumentTemplateRetirement(
          local().documentTemplateTargets ?? [],
          input,
        ),
      ];
    case 'addAddressField': {
      if (typeof req.entity !== 'string' || typeof req.label !== 'string')
        throw new Error('An address field names a record type and a label.');
      return [addressFieldMember(req.entity, req.label, req.required === true)];
    }
    case 'addMapPlacement':
      return [mapMember(req, local(), prior)];
    case 'addMapViewRevision':
      return [mapViewMember(req, base)];
    case 'declareCustomerLink':
      // AI-BUILDER-PARITY-1: update, decide, sign and request files, by the
      // builders the Customize screen calls.
      return [draftCustomerLinkFromInput(local(), input)];
    case 'amendSignatureConsent':
      return consentChangeMembers(req, base, context);
    case 'addDocumentField': {
      if (req.type === 'signature')
        return signatureSlotMembers(req, base, context, prior);
      if (typeof req.entity !== 'string' || typeof req.label !== 'string')
        throw new Error('A files field names a record type and a label.');
      return documentFieldMembers(req.entity, req.label, {
        required: req.required === true,
        ...(typeof req.maxCount === 'number' ? { maxCount: req.maxCount } : {}),
        ...(Array.isArray(req.categories)
          ? { categories: req.categories.map(String) }
          : {}),
        ...(req.accepted === 'images' ? { accepted: 'images' as const } : {}),
      });
    }
    case 'addUploadCategory': {
      const field =
        base.documentFields?.find(
          (f) =>
            f.fieldId === req.filesField || sameLabel(f.label, req.filesField),
        ) ??
        prior
          .filter((m) => kindOf(m) === 'addDocumentField')
          .map((m) => m as { fieldId: string; entityId: string; label: string })
          .find(
            (f) =>
              f.fieldId === req.filesField ||
              sameLabel(f.label, req.filesField),
          );
      if (!field || typeof req.label !== 'string')
        throw new Error('Choose a listed files field and name the category.');
      return [
        uploadCategoryMember(
          field.entityId,
          field.fieldId,
          field.label,
          req.label,
          typeof req.maxCount === 'number' ? req.maxCount : 1,
          req.accepted === 'images' ? 'images' : 'files',
        ),
      ];
    }
    default:
      return [input];
  }
}

function mapViewMember(
  req: Record<string, unknown>,
  targets: CustomizationTargets,
) {
  const target = targets.maps?.find(
    (t) => t.frame.listSurfaceId === req.surface,
  );
  if (!target)
    throw new Error('Choose a listed map collection with a direct Address.');
  return draftMapRevision(
    target,
    req as Parameters<typeof draftMapRevision>[1],
  );
}

function mapMember(
  req: Record<string, unknown>,
  targets: CustomizationTargets,
  prior: readonly unknown[],
) {
  const added = prior
    .filter((m) => kindOf(m) === 'addAddressField')
    .map((m) => m as { fieldId: string; label: string })
    .find((m) => sameLabel(m.label, req.addressField));
  const fieldId =
    added?.fieldId ??
    (typeof req.addressField === 'string' ? req.addressField : '');
  const holds = (sections: readonly { fields: readonly { id: string }[] }[]) =>
    sections.some((s) => s.fields.some((f) => f.id === fieldId));
  const layouts = (targets.layouts ?? []).filter(
    (t) =>
      t.body.mode === 'detail' &&
      !t.closed &&
      (req.surface === undefined || t.body.surfaceId === req.surface),
  );
  const layout =
    layouts.find((t) => holds(t.body.sections)) ??
    (req.surface !== undefined ? layouts[0] : undefined);
  if (!fieldId || !layout)
    throw new Error(
      'Choose an Address field and its record page; the field may be an addAddressField earlier in this change set.',
    );
  const section =
    (typeof req.sectionId === 'string'
      ? layout.body.sections.find((s) => s.id === req.sectionId)
      : undefined) ??
    layout.body.sections.find((s) => s.fields.some((f) => f.id === fieldId)) ??
    layout.body.sections[0];
  if (!section) throw new Error('The record page has no section for a map.');
  return mapPlacementMember(fieldId, layout.body.surfaceId, section.id);
}

/** BOM-1: a line fill choice as its member, only over a listed offer. */
function lineFillMember(
  input: Record<string, unknown>,
  targets: CustomizationTargets,
): unknown {
  const offer = targets.lineFills?.find(
    (o) =>
      o.sourceLink === input.sourceLink &&
      o.lines === input.targetLines &&
      o.sourceLines === input.sourceLines,
  );
  if (!offer)
    throw new Error('Choose a listed line fill offer: its link and lines.');
  const has = (choices: readonly { id: string }[], value: unknown) =>
    choices.some((c) => c.id === value);
  if (!has(offer.quantities, input.quantity))
    throw new Error('Choose a listed quantity field of this offer.');
  if (input.batch !== undefined && !has(offer.batches, input.batch))
    throw new Error('Choose a listed batch field of this offer.');
  const states = Array.isArray(input.states) ? input.states : [];
  if (!states.length || !states.every((s) => has(offer.states, s)))
    throw new Error('Choose listed states of this offer.');
  const copy = Array.isArray(input.copy)
    ? (input.copy as { to?: unknown; multiply?: unknown }[])
    : [];
  const chosen = copy.map((choice) => {
    const pair = offer.pairs.find((p) => p.id === choice.to);
    if (!pair || (choice.multiply === true && !pair.number))
      throw new Error(
        'Copy only listed fields of this offer; multiply only a listed number.',
      );
    return { pair, scaled: choice.multiply === true };
  });
  const amounts = chosen.flatMap(({ pair }) =>
    pair.amount ? [{ from: pair.from, to: pair.id }] : [],
  );
  const map = chosen.flatMap(({ pair, scaled }) =>
    pair.amount ? [] : [{ from: pair.from, to: pair.id, scaled }],
  );
  if (!map.length)
    throw new Error('Copy at least one listed field beside the amounts.');
  return {
    kind: 'declareLineFill',
    schemaVersion: 'v6',
    recordType: offer.recordType,
    lines: offer.lines,
    sourceLink: offer.sourceLink,
    sourceLines: offer.sourceLines,
    quantity: input.quantity,
    ...(input.batch === undefined ? {} : { batch: input.batch }),
    map,
    states,
    ...(input.append === true ? { mode: 'append' } : {}),
    ...(input.roundUp === true ? { round: 'up' } : {}),
    ...(amounts.length ? { amounts } : {}),
  };
}

/**
 * FORMULAS-1: a formula the assistant wrote as text, read by the same reader as
 * one a person types: the members it stands for, the totals it adds up first.
 */
function spokenFormula(
  input: Record<string, unknown>,
  targets: CustomizationTargets,
): Record<string, unknown>[] {
  const value = input.value as Record<string, unknown> | undefined;
  const spoken = value?.expression as
    { readonly kind?: unknown; readonly value?: unknown } | undefined;
  if (
    spoken?.kind !== 'textLiteral' ||
    typeof spoken.value !== 'string' ||
    !spoken.value.trimStart().startsWith('=')
  )
    return [input];
  const target = targets.validationTargets?.find(
    ({ entityId }) => entityId === input.entity,
  );
  if (!target)
    throw new Error('Choose a record type whose fields a formula may read.');
  const { picker, fillable } = formulaFields(target);
  const typed = spoken.value.trim();
  const parsed = parseFormula(
    typed,
    picker,
    fillable.find(({ fieldId }) => fieldId === value!.fieldId),
    true,
  );
  if (parsed.status === 'refused') throw new Error(parsed.message);
  return [
    ...(parsed.aggregates ?? []).map((entry) => ({
      ...input,
      value: {
        kind: 'total',
        label: entry.label,
        relationId: entry.relationId,
        operator: entry.operator,
        ...(entry.aggregandFieldId
          ? { aggregandFieldId: entry.aggregandFieldId }
          : {}),
        ...(entry.where ? { where: [...entry.where] } : {}),
        // It only feeds the formula, which is the one shown.
        showOn: [],
      },
    })),
    {
      ...input,
      value: {
        ...value,
        expression: parsed.term,
        ...(typed === formulaText(parsed.term, picker, parsed.aggregates)
          ? {}
          : { typed }),
        ...(value!.kind === 'derivedTotal' &&
        parsed.gives &&
        parsed.gives !== 'choice'
          ? { gives: parsed.gives }
          : {}),
      },
    },
  ];
}

function validationMember(
  input: Record<string, unknown>,
  targets: CustomizationTargets,
): unknown {
  const selection = input.validation;
  const target = targets.validationTargets?.find(
    ({ entityId }) => entityId === input.entity,
  );
  if (!target || !selection || typeof selection !== 'object')
    throw new Error('Choose a record type and field available for validation.');
  const choice = selection as Record<string, unknown>;
  const fieldId = String(choice.fieldId ?? '');
  const message = String(choice.message ?? '');
  const action = typeof choice.action === 'string' ? choice.action : undefined;
  if (
    action &&
    ['whenThen', 'atLeastOne', 'formula'].includes(String(choice.check))
  )
    throw new Error(
      'Only a number check or a comparison is asked at an action here; guardMove has the others.',
    );
  if (choice.check === 'whenThen') {
    const rule = WhenThen.safeParse({
      ...(choice.when === undefined ? {} : { when: choice.when }),
      then: choice.then,
    });
    if (!rule.success)
      throw new Error('Choose listed facts for when and then.');
    return whenThenValidationDraft(target, { rule: rule.data, message });
  }
  if (!message)
    throw new Error('Write the message a person reads when it is refused.');
  if (choice.check === 'formula')
    return formulaValidationDraft(target, {
      formula: String(choice.formula ?? ''),
      message,
      passes: (choice.passes ?? {}) as Record<string, string>,
      refused: (choice.refused ?? {}) as Record<string, string>,
    });
  if (choice.check === 'atLeastOne')
    return oneOfSeveralValidationDraft(target, {
      fieldIds: ((choice.fieldIds ?? []) as unknown[]).map(String),
      message,
    });
  return choice.check === 'compareFields'
    ? fieldComparisonValidationDraft(target, {
        fieldId,
        message,
        operator: String(choice.operator ?? ''),
        otherFieldId: String(choice.otherFieldId ?? ''),
        ...(typeof choice.relationId === 'string'
          ? { relationId: choice.relationId }
          : {}),
        action,
      })
    : literalValidationDraft(target, {
        fieldId,
        action,
        check: String(choice.check ?? ''),
        limit: String(choice.limit ?? ''),
        message,
      });
}

function calculatedDisplayMember(
  input: Record<string, unknown>,
  targets: CustomizationTargets,
): unknown {
  const target = targets.calculatedDisplayTargets?.find(
    ({ recordSurfaceId }) => input.surface === recordSurfaceId,
  );
  const calculation = input.calculation;
  if (!target || !calculation || typeof calculation !== 'object')
    throw new Error(
      'Choose a record page from the calculated display targets.',
    );
  const choice = calculation as Record<string, unknown>;
  return calculatedDisplayDraft(target, {
    label: String(choice.label ?? ''),
    operator: String(choice.operator ?? ''),
    leftFieldId: String(choice.leftFieldId ?? ''),
    rightFieldId: String(choice.rightFieldId ?? ''),
    listSurfaceId: String(choice.listSurfaceId ?? ''),
  });
}

// ------------------------------------------------- SIGN-SLOT-CUSTOMIZE S3

/** The selection as the New signature slot choices (§5.5). */
function signatureChoice(req: Record<string, unknown>) {
  const pick = (from: string, to: string) =>
    typeof req[from] === 'string' ? { [to]: req[from] } : {};
  return {
    kind: 'addSignatureSlot',
    entityId: String(req.entity ?? ''),
    ...pick('template', 'revisionId'),
    ...pick('signer', 'contactRelationId'),
    ...pick('label', 'label'),
    ...pick('signerLabel', 'signerLabel'),
    ...pick('capacityLabel', 'capacityLabel'),
    ...pick('consentTitle', 'consentTitle'),
    consentText: String(req.consentText ?? ''),
    ...pick('locale', 'locale'),
    ...pick('linkLabel', 'linkLabel'),
  };
}

/** What a draft holds that nobody asked for, in words for the person. */
function assumedWords(input: unknown): readonly string[] {
  const patches = (input as { patches?: unknown } | null)?.patches;
  const members: unknown[] =
    kindOf(input) === 'changeSet' && Array.isArray(patches) ? patches : [input];
  const later = members.flatMap(laterWords);
  if (later.length) return later;
  return members.some((member) => {
    const req = member as Record<string, unknown> | null;
    return (
      kindOf(member) === 'addDocumentField' &&
      req?.type === 'signature' &&
      req.capacityLabel === undefined
    );
  })
    ? [
        `You did not say what the signer signs as, so the draft says “${DEFAULT_SIGNS_AS}”, which fits a person who signs for a company. For a private person, ask again and give the words, such as “Customer”.`,
      ]
    : [];
}

/** The consent IDs this turn's selections need a stored maximum for. */
function wantedConsentIds(
  input: unknown,
  targets: CustomizationTargets,
  definition: Readonly<Record<string, unknown>> | undefined,
): string[] {
  const patches = (input as { patches?: unknown } | null)?.patches;
  const members: unknown[] =
    kindOf(input) === 'changeSet' && Array.isArray(patches) ? patches : [input];
  const ids: string[] = [];
  for (const member of members) {
    const req = (member ?? {}) as Record<string, unknown>;
    try {
      if (kindOf(member) === 'addDocumentField' && req.type === 'signature')
        ids.push(
          resolveSignatureSlot(
            (definition ?? {}) as never,
            targets.signatureTargets ?? [],
            signatureChoice(req),
          ).ids.consentId,
        );
      else if (kindOf(member) === 'amendSignatureConsent') {
        const slot = findSignatureSlot(
          targets.signatureSlots ?? [],
          req.slot,
          req.entity,
        );
        if (slot) ids.push(slot.consentId);
      }
    } catch {
      // The expansion refuses it with its own sentence.
    }
  }
  return ids;
}

async function readConsentFloors<T>(
  input: unknown,
  targets: CustomizationTargets,
  context: DraftContext,
  options: DraftingOptions<T>,
): Promise<void> {
  for (const consentId of wantedConsentIds(
    input,
    targets,
    context.definition,
  )) {
    if (context.consentFloors?.has(consentId)) continue;
    context.consentFloors?.set(
      consentId,
      options.consentRevisionFloor
        ? await options.consentRevisionFloor(consentId)
        : null,
    );
  }
}

function signatureSlotMembers(
  req: Record<string, unknown>,
  base: CustomizationTargets,
  context: DraftContext,
  prior: readonly unknown[],
): unknown[] {
  const live = (context.definition ?? {}) as Parameters<
    typeof resolveSignatureSlot
  >[0];
  // Fix round 1 P7: a sign link drafted earlier in this change set holds its
  // name too, so a second slot's default link name is its own.
  const drafted = prior.filter(
    (member) => kindOf(member) === 'declareCustomerLink',
  ) as Record<string, unknown>[];
  const definition = drafted.length
    ? { ...live, customerLinks: [...(live.customerLinks ?? []), ...drafted] }
    : live;
  const choice = signatureChoice(req);
  const { ids } = resolveSignatureSlot(
    definition,
    base.signatureTargets ?? [],
    choice,
  );
  const plan = consentRevisionPlan(
    0,
    context.consentFloors?.get(ids.consentId) ?? null,
  );
  if (!plan) throw new Error(CONSENT_REVISION_UNREAD);
  const change = draftSignatureSlot(
    definition,
    base.signatureTargets ?? [],
    base.customerLinkTargets ?? [],
    choice,
    plan.next,
  ) as { patches: unknown[] };
  return change.patches;
}

function consentChangeMembers(
  req: Record<string, unknown>,
  base: CustomizationTargets,
  context: DraftContext,
): unknown[] {
  const slot = findSignatureSlot(
    base.signatureSlots ?? [],
    req.slot,
    req.entity,
  );
  if (!slot || typeof req.consentText !== 'string')
    throw new Error(
      'Choose a listed signature slot and write the new consent text.',
    );
  const plan = consentRevisionPlan(
    slot.revision,
    context.consentFloors?.get(slot.consentId) ?? null,
  );
  if (!plan) throw new Error(CONSENT_REVISION_UNREAD);
  return consentAmendMembers(slot.fieldId, slot.revision, plan, {
    locale: typeof req.locale === 'string' ? req.locale : slot.locale,
    title: (typeof req.consentTitle === 'string'
      ? req.consentTitle
      : slot.consentTitle
    ).normalize('NFC'),
    text: consentWords(req.consentText),
  });
}

/**
 * BUILDER-REFUND-CHOICE-1: a change set drafted as one typed selection. Kept
 * apart from raw member parsing: the members are rebuilt here with the
 * builder Customize uses, from the live definition and the author's readable
 * list, and every ID the model named is checked against the recomputed
 * choices, never taken from the input.
 */
function readChangeSetSelection(
  input: Record<string, unknown>,
  context: DraftContext,
): DraftedRequest {
  const invalid = (issue: string): DraftedRequest => ({
    status: 'invalid',
    issues: [issue],
  });
  if (Object.keys(input).sort().join() !== 'kind,selection')
    return invalid(
      'selection: a guided change set has only kind and selection, never patches.',
    );
  const selection = input.selection as Record<string, unknown> | null;
  const kind = selection?.kind;
  if (
    typeof kind !== 'string' ||
    !(CHANGE_SET_SELECTION_KINDS as readonly string[]).includes(kind)
  )
    return invalid(
      `selection.kind: use one of ${CHANGE_SET_SELECTION_KINDS.join(', ')}.`,
    );
  return CHANGE_SET_SELECTION_READERS[kind as ChangeSetSelectionKind](
    selection as Record<string, unknown>,
    context,
    invalid,
  );
}

const CHANGE_SET_SELECTION_READERS: Readonly<
  Record<
    ChangeSetSelectionKind,
    (
      selection: Record<string, unknown>,
      context: DraftContext,
      invalid: (issue: string) => DraftedRequest,
    ) => DraftedRequest
  >
> = {
  customerCreditRefund(selection, context, invalid) {
    if (!context.definition || !context.refundReadable)
      return invalid(
        'selection: no customer credit can be refunded here; draft another change or report unsupported.',
      );
    const { kind: _kind, ...request } = selection;
    void _kind;
    // The provider reads a normalized release. Like the form, apply the
    // generated members to its editable definition, without compiled pins.
    const preview = customerCreditRefundPreview(
      canonicalAuthoredProjection(catalogDefinition(context.definition)),
      context.refundReadable,
      request,
    );
    if (preview.status !== 'preview')
      return invalid(
        `selection: ${preview.status === 'invalid' ? preview.reason : 'choose a listed customer credit, the two names and the prefix.'}`,
      );
    const parsed = parseCustomizationPatch(preview.change);
    return parsed.status === 'parsed'
      ? {
          status: 'parsed',
          patch: parsed.patch,
          guided: 'customerCreditRefund',
        }
      : invalid('selection: the refund does not parse.');
  },
  customerCreditHold(selection, context, invalid) {
    if (!context.definition || !context.refundReadable)
      return invalid(
        'selection: no customer credit can be held here; draft another change or report unsupported.',
      );
    const { kind: _kind, ...request } = selection;
    void _kind;
    if (typeof request.heldFor !== 'string')
      return invalid(
        'selection: heldFor names the listed record type the money is held for.',
      );
    const { refundReadable } = context;
    const credits = customerCreditRefundPreview(
      context.definition,
      refundReadable,
    ).choices;
    if (!credits.some(({ credit }) => credit === request.credit))
      return invalid('selection: choose a listed customer credit.');
    // Both lists are the provider's own reads for this author.
    const readable = [
      ...refundReadable,
      ...(context.receiptReadable ?? []).filter(
        ({ target }) => !refundReadable.some((r) => r.target === target),
      ),
    ];
    const preview = customerCreditRefundPreview(
      canonicalAuthoredProjection(catalogDefinition(context.definition)),
      readable,
      request,
    );
    if (preview.status !== 'preview')
      return invalid(
        `selection: ${preview.status === 'invalid' ? preview.reason : 'choose a listed customer credit and record type, the two names and the prefix.'}`,
      );
    const parsed = parseCustomizationPatch(preview.change);
    return parsed.status === 'parsed'
      ? { status: 'parsed', patch: parsed.patch, guided: 'customerCreditHold' }
      : invalid('selection: the hold does not parse.');
  },
  supplierMoney(selection, context, invalid) {
    if (
      !context.definition ||
      !context.refundReadable ||
      !context.supplierMoney
    )
      return invalid(
        'selection: no money paid to a supplier can be set up here; draft another change or report unsupported.',
      );
    const { kind: _kind, ...request } = selection;
    void _kind;
    const authored = canonicalAuthoredProjection(
      catalogDefinition(context.definition),
    );
    const preview = customerCreditRefundPreview(
      authored,
      context.refundReadable,
      request,
      true,
    );
    if (preview.status !== 'preview' || !preview.refund.supplier)
      return invalid(
        `selection: ${preview.status === 'invalid' ? preview.reason : 'choose a listed supplier payment, the two names and the prefix.'}`,
      );
    const parsed = parseCustomizationPatch(preview.change);
    return parsed.status === 'parsed'
      ? { status: 'parsed', patch: parsed.patch, guided: 'supplierMoney' }
      : invalid('selection: the change does not parse.');
  },
  supplierSettlement(selection, context, invalid) {
    if (!context.definition || !context.supplierReadable)
      return invalid(
        'selection: no supplier settlement can be set up here; draft another change or report unsupported.',
      );
    const offered = offeredChangeSetSelections({
      supplierSettlements: supplierSettlementChoices(
        context.definition,
        context.supplierReadable,
      ),
    }).supplierSettlement;
    if (!offered || !offered.some((id) => id === selection.target))
      return invalid(
        'selection: target is not a supplier type you can use; choose a listed one.',
      );
    const request = CHANGE_SET_SELECTIONS.supplierSettlement
      .input(offered)
      .safeParse(selection);
    if (!request.success)
      return invalid(
        'selection: use exactly kind, target, label, prefix, paymentLabel, paymentPrefix and applicationLabel with number prefixes in capitals.',
      );
    const change = draftSupplierSettlement(
      canonicalAuthoredProjection(catalogDefinition(context.definition)),
      request.data.label,
      request.data,
    );
    if (!change)
      return invalid(
        'selection: use three different names of at most 80 characters and two different number prefixes in capitals.',
      );
    const parsed = parseCustomizationPatch(change);
    return parsed.status === 'parsed'
      ? { status: 'parsed', patch: parsed.patch, guided: 'supplierSettlement' }
      : invalid('selection: the supplier settlement does not parse.');
  },
  customerReceipt(selection, context, invalid) {
    if (!context.definition || !context.receiptReadable)
      return invalid(
        'selection: no customer receipt can be set up here; draft another change or report unsupported.',
      );
    const offered = offeredChangeSetSelections({
      customerReceipts: customerReceiptChoices(
        context.definition,
        context.receiptReadable,
      ),
    }).customerReceipt;
    if (!offered || !offered.some((id) => id === selection.target))
      return invalid(
        'selection: target is not a customer invoice type you can use; choose a listed one.',
      );
    const request = CHANGE_SET_SELECTIONS.customerReceipt
      .input(offered)
      .safeParse(selection);
    if (!request.success)
      return invalid(
        'selection: use exactly kind, target, label, prefix, applicationLabel and optionally goesTo, with the number prefix in capitals.',
      );
    // The same builder as the Customize receipt form (draftSettlement for a
    // receivable target), so the reviewed change is the form's change.
    const change = draftCustomerReceipt(
      canonicalAuthoredProjection(catalogDefinition(context.definition)),
      request.data.label,
      request.data,
    );
    if (!change)
      return invalid(
        'selection: use two different names of at most 80 characters and a number prefix in capitals.',
      );
    const parsed = parseCustomizationPatch(change);
    return parsed.status === 'parsed'
      ? { status: 'parsed', patch: parsed.patch, guided: 'customerReceipt' }
      : invalid('selection: the customer receipt does not parse.');
  },
  creditNote(selection, context, invalid) {
    if (!context.definition || !context.receiptReadable)
      return invalid(
        'selection: no credit note can be set up here; draft another change or report unsupported.',
      );
    const offered = offeredChangeSetSelections({
      creditNotes: creditNoteChoices(
        context.definition,
        context.receiptReadable,
      ),
    }).creditNote;
    if (!offered || !offered.some((id) => id === selection.target))
      return invalid(
        'selection: target is not a bill or invoice type you can use; choose a listed one.',
      );
    const request = CHANGE_SET_SELECTIONS.creditNote
      .input(offered)
      .safeParse(selection);
    if (!request.success)
      return invalid(
        'selection: use exactly kind, target, label, prefix, applicationLabel and creditRole with the number prefix in capitals.',
      );
    // The Customize credit form's own builder, so approval replays it.
    const change = draftSettlement(
      canonicalAuthoredProjection(catalogDefinition(context.definition)),
      request.data.label,
      request.data,
    );
    if (!change)
      return invalid(
        'selection: use two different names of at most 80 characters and expense or other_expense for a payable document, revenue or discounts_given for a receivable one.',
      );
    const parsed = parseCustomizationPatch(change);
    return parsed.status === 'parsed'
      ? { status: 'parsed', patch: parsed.patch, guided: 'creditNote' }
      : invalid('selection: the credit note does not parse.');
  },
  recordAdditions(selection, context, invalid) {
    if (!context.definition || !context.receiptReadable)
      return invalid(
        'selection: nothing can be added to a record type here; draft another change or report unsupported.',
      );
    const listed = recordAdditionChoices(
      context.definition,
      context.receiptReadable,
    );
    const offered = offeredChangeSetSelections({
      recordAdditions: listed,
    }).recordAdditions;
    const offer = listed.find((o) => o.entityId === selection.target);
    if (!offered || !offer)
      return invalid(
        'selection: target is not a record type something can be added to; choose a listed one.',
      );
    const request = CHANGE_SET_SELECTIONS.recordAdditions
      .input(offered)
      .safeParse(selection);
    if (!request.success)
      return invalid(
        'selection: use only kind, target, timeEntries, recordCost, partReturns, returnCredit, orderedOn, direct, goodsBack, finishedGoods and invoice, as described.',
      );
    const { kind: _kind, target, ...boxes } = request.data;
    void _kind;
    if (
      boxes.invoice &&
      !offer.invoice.choices.some(
        (c) =>
          c.amount === boxes.invoice?.amount &&
          c.customer === boxes.invoice.customer,
      )
    )
      return invalid('selection: invoice uses a listed amount and customer.');
    if (
      boxes.orderedOn &&
      !offer.orderedOn?.choices.some(
        (c) => c.recordType === boxes.orderedOn?.recordType,
      )
    )
      return invalid('selection: orderedOn uses a listed order type.');
    // The same builder as the Customize form, so the saved proposal opens in
    // it and the reviewed change is the form's change.
    const change = draftRecordAdditions(
      canonicalAuthoredProjection(catalogDefinition(context.definition)),
      target,
      boxes as RecordAdditions,
    );
    if (!change)
      return invalid(
        'selection: choose at least one box listed for this record type (one listed as together needs another), with new, different names and prefixes.',
      );
    const parsed = parseCustomizationPatch(change);
    return parsed.status === 'parsed'
      ? { status: 'parsed', patch: parsed.patch, guided: 'recordAdditions' }
      : invalid('selection: the additions do not parse.');
  },
  linkedDocument(selection, context, invalid) {
    if (!context.definition || !context.linkedDocument)
      return invalid(
        'selection: a new record with lines is proposed from its own form in the signed-in Builder; draft another change or report unsupported.',
      );
    const { parent, links } = context.linkedDocument;
    for (const role of ['headerReference', 'reference'] as const) {
      const link = selection[role] as { target?: unknown } | undefined;
      if (link && !links.some((choice) => choice.target === link.target))
        return invalid(
          `selection.${role}: target is not a record type you can link to; choose a listed one.`,
        );
    }
    const request = CHANGE_SET_SELECTIONS.linkedDocument
      .input([parent.target, ...links.map((link) => link.target)])
      .safeParse(selection);
    if (!request.success)
      return invalid(
        `selection: ${request.error.issues
          .map((issue) => `${issue.path.join('.') || 'keys'}: ${issue.message}`)
          .join('; ')}`,
      );
    const proposal = linkedDocumentProposal(request.data);
    // The form's own builder and the preview's own model check, so a proposal
    // the form would refuse goes back to the model instead of to the person.
    const base = canonicalAuthoredProjection(
      catalogDefinition(context.definition),
    ) as unknown as Record<string, unknown>;
    const parsed = parseCustomizationPatch(
      draftLinkedDocument(
        base,
        parent.target,
        proposal.label,
        proposal.fieldType,
        proposal.document,
      ),
    );
    const applied =
      parsed.status === 'parsed' &&
      applyCustomizationPatches(base, [parsed.patch], undefined, true);
    return parsed.status === 'parsed' && applied && applied.status === 'applied'
      ? {
          status: 'parsed',
          patch: parsed.patch,
          guided: 'linkedDocument',
          proposal,
        }
      : invalid(
          'selection: the form does not accept these choices together. Give the record type, line table and every field a new, different name (Name, Currency, Description and Line number are taken), and combine stock, invoice and the boxes only as described.',
        );
  },
};

function readToolInput(
  input: unknown,
  targets: CustomizationTargets,
  context: DraftContext = {},
): DraftedRequest {
  if (
    input &&
    typeof input === 'object' &&
    'kind' in input &&
    input.kind === 'saveWorkflow'
  ) {
    if (!targets.workflowSdk)
      return unsupported(
        'workflow',
        'No callable workflow targets are available.',
      );
    const off = workflowOffInput(input);
    if (off) {
      const { workflowId } = off.workflow;
      return targets.workflowIds?.includes(workflowId)
        ? { status: 'parsed', patch: off }
        : {
            status: 'invalid',
            issues: [
              `workflow.workflowId: there is no workflow ${workflowId}; use a listed one.`,
            ],
          };
    }
    const parsed = WorkflowDraftSchema.safeParse(input);
    return parsed.success
      ? { status: 'workflowDraft', draft: parsed.data }
      : {
          status: 'invalid',
          issues: parsed.error.issues.map(
            ({ path, message }) => `${path.join('.')}: ${message}`,
          ),
        };
  }
  if (
    typeof input === 'object' &&
    input !== null &&
    (input as { kind?: unknown }).kind === 'unsupported'
  ) {
    const missing = (input as { missingCapability?: unknown })
      .missingCapability;
    if (missing === ADD_LINK_LATER_CAPABILITY) return addLinkLaterRefusal();
    if (missing === REQUIRED_LINK_LATER_CAPABILITY)
      return requiredLinkLaterRefusal();
    return unsupported(
      typeof missing === 'string' && missing.trim() !== ''
        ? missing.trim().slice(0, 80)
        : 'unnamed',
      `Drafting requires ${typeof missing === 'string' && missing.trim() !== '' ? missing.trim().slice(0, 80) : 'an unnamed capability'}, which is not supported yet.`,
    );
  }
  if (
    kindOf(input) === 'changeSet' &&
    Object.hasOwn(input as object, 'selection')
  )
    return readChangeSetSelection(input as Record<string, unknown>, context);
  let change: unknown;
  try {
    const patches = (input as { patches?: unknown } | null)?.patches;
    if (kindOf(input) === 'changeSet' && Array.isArray(patches)) {
      const members: unknown[] = [];
      for (const member of patches)
        members.push(...convertMember(member, targets, context, members));
      // SHARED-RECORD-TYPE-1: a proposed reuse choice passes through as is.
      const reuse = (input as { reuse?: unknown }).reuse;
      change = {
        kind: 'changeSet',
        patches: members,
        ...(reuse === undefined ? {} : { reuse }),
      };
    } else {
      const members = convertMember(input, targets, context, []);
      change =
        members.length === 1
          ? members[0]
          : { kind: 'changeSet', patches: members };
    }
  } catch (error) {
    return {
      status: 'invalid',
      issues: [error instanceof Error ? error.message : String(error)],
    };
  }
  const parsed = parseCustomizationPatch(change);
  if (parsed.status === 'unsupported') return parsed;
  if (parsed.status === 'invalid')
    return { issues: parsed.issues, status: 'invalid' };
  const assumed = assumedWords(input);
  return (
    checkCreateTimeLinks(
      parsed.patch,
      targets.recordTypes.flatMap((type) =>
        type.parent ? [type.parent.entityId] : [],
      ),
      new Set([
        ...targets.recordTypes
          .filter((type) => !type.parent && isTenantId(type.entityId))
          .map((type) => type.entityId),
        ...(targets.builtInLinkSources ?? []).map((source) => source.entityId),
      ]),
    ) ?? {
      patch: parsed.patch,
      status: 'parsed',
      ...(assumed.length ? { assumed } : {}),
    }
  );
}

/**
 * DRAFTER-COVERAGE slice 1: the document template targets as the drafter
 * reads them: each record type's header fields (one query), line tables with
 * their columns, and its active templates with their current layout. Labels
 * are quoted as data.
 */
export function documentTemplatePromptLines(
  targets: CustomizationTargets,
): string[] {
  const listed = targets.documentTemplateTargets ?? [];
  if (!listed.length) return [];
  const fields = (choices: readonly { fieldId: string; label: string }[]) =>
    choices
      .map(({ fieldId, label }) => `${fieldId} ${JSON.stringify(label)}`)
      .join(', ');
  // PAPER-NAMES-1: every link a paper can follow, once. The fields at its end
  // stand with their own record type.
  const links = new Map<string, string>();
  for (const { queries, tables, linked = [] } of listed)
    for (const { names = [] } of [
      ...queries,
      ...tables,
      ...linked,
      ...linked.flatMap(({ lines }) => lines),
    ])
      for (const { place } of names)
        for (const { relationId, queryId } of place.via)
          links.set(relationId, queryId);
  const targetsLines = [
    'Document template targets (addDocumentTemplateRevision, retireDocumentTemplate); the columns of linked records, and of what stands under each, are the fields listed with their own record type:',
    ...listed.flatMap((target) => [
      `- ${target.entityId} — ${JSON.stringify(target.label)}`,
      ...target.queries.map(
        (query) =>
          `  Header fields (${query.queryId}): ${fields(query.fields)}`,
      ),
      ...target.queries.flatMap((query) =>
        query.worked
          ? [
              `  Worked-out figures (${query.queryId}), for "under" only: ${fields(query.worked)}`,
            ]
          : [],
      ),
      ...target.tables.map(
        (table) =>
          `  Line table ${table.relationId} (query ${table.queryId}) ${JSON.stringify(table.label)}: ${fields(table.fields)}`,
      ),
      // The columns are not repeated: each stands with its own record type.
      ...(target.linked ?? []).map(
        (table) =>
          `  Linked records ${table.relationId} (${table.queryId})${table.stages ? `, stages ${table.stages.map(({ label }) => JSON.stringify(label)).join(' ')}` : ''}${table.lines.length ? `; under each ${table.lines.map((line) => `${line.relationId} (${line.queryId})`).join(', ')}` : ''}`,
      ),
      ...(target.codes ? ['  Its code to scan can be printed.'] : []),
      ...target.templates.map((revision) => {
        const linked = (target.linkedPublications ?? []).some(
          (link) => link.revisionId === revision.revisionId,
        );
        const layout = revision.layout
          .map((block) =>
            block.kind === 'field'
              ? `field ${placeToken(block)}${block.empty ? ` (${block.empty} when empty)` : ''}`
              : block.kind === 'table'
                ? `table ${block.parentRelationId} [${block.columns.map((column) => `${placeToken(column)}${column.empty ? ' (needed)' : ''}`).join(', ')}]${block.order ? ` by ${placeToken(block.order)} ${block.order.direction}` : ''}`
                : block.kind === 'worked'
                  ? `worked-out figure ${block.fieldId}`
                  : block.kind === 'linkedTable'
                    ? `linked records ${block.relationId} [${block.columns.map(placeToken).join(', ')}]${block.order ? ` by ${block.order.fieldId} ${block.order.direction}` : ''}${block.sum ? ` sum ${block.sum.fieldId}` : ''}${block.leaveOut ? ` without stages ${block.leaveOut.join(' ')}` : ''}${block.lines ? ` with ${block.lines.relationId} [${block.lines.columns.map(placeToken).join(', ')}] under each` : ''}`
                    : block.kind === 'row'
                      ? `the figures of the row, ${JSON.stringify(block.label)}`
                      : block.kind === 'company'
                        ? `company field ${block.fieldId}`
                        : block.kind === 'code'
                          ? `the code as ${block.draw === 'bars' ? 'bars' : block.draw === 'link' ? 'a QR code with an address' : 'a QR code'}`
                          : `${block.kind} ${JSON.stringify(block.text)}`,
          )
          .join('; ');
        return `  Template ${revision.templateId} ${JSON.stringify(revision.label)} (${revision.documentKind}${linked ? ', published by customer links: change in Customize' : ''}): ${layout}`;
      }),
    ]),
  ];
  // One list: a paper of any type prints the same company.
  const company = listed.find((one) => one.company)?.company;
  return [
    ...targetsLines,
    ...(company
      ? [`Company fields, for documentKind reportRow only: ${fields(company)}`]
      : []),
    ...(links.size
      ? [
          `A paper may print a field of a linked record: write link>field, or link>link>field, where a header field or a column is asked for; never an amount. The fields are those listed with the record type the link leads to. Links: ${[...links].map(([relation, query]) => `${relation} → ${query}`).join(', ')}`,
        ]
      : []),
  ];
}
