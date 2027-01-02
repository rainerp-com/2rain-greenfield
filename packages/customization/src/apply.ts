import { linkNames } from './starting-value-offers.js';
import { rulesNotSeenBefore, rulesWithoutUndo } from './row-rule-words.js';
import { rowRulesIn } from '../../canonical-model/src/row-rule.js';
import { startedLinkProblem } from '../../canonical-model/src/link-start.js';
import {
  pricesTellingCosts,
  restBesideRole,
  roleReadsProblem,
  workflowBesideRoleProblem,
} from '../../canonical-model/src/role-reads.js';
import { firstPageSources } from '../../canonical-model/src/first-page.js';
import { pagesProblem } from '../../canonical-model/src/own-page.js';
import {
  menuCountProblem,
  menuCountSources,
} from '../../canonical-model/src/menu-count.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { outsideFormProblem } from '../../canonical-model/src/outside-form.js';
import { erasingProblem } from '../../canonical-model/src/erasing.js';
import { outsidePageProblem } from '../../canonical-model/src/outside-page.js';
import { outsideViewProblem } from '../../canonical-model/src/outside-view.js';
import { stepDeadlineProblem } from '../../canonical-model/src/step-deadline.js';
import { placePlanProblem } from '../../canonical-model/src/place-plan.js';
import { declareJournalCostObject } from './apply/ledger-cost-object.js';
import { keepByNameFamilies } from './apply/declare-permission-by-name.js';
import type { ReplayOrigin } from './upgrade-diagnostics.js';
import { changeMemberTitle } from './change-member.js';
import {
  askingSteps,
  isBookingRule,
  retiredBookingRules,
  undecidedSteps,
} from './booking-rules.js';
import { declareBookingRule } from './apply/booking-rule.js';
import { retiredBookingClasses } from './booking-class.js';
import { retiredBookableResources } from './booking-slot.js';
import { supersededReports } from './report-revision.js';
import {
  type BoardApplyProblem,
  type BoardCheck,
  supersededBoardRevisions,
} from './board-revision.js';
import { historicalLayout, type LayoutReplay } from './layout-revision.js';
import {
  copyPlainData,
  normalizeApplicationPackage,
  type LayoutDefinition,
} from '@north-star/canonical-model';
import type {
  CustomizationPatch,
  SingleCustomizationPatch,
  UnsupportedCustomization,
} from './patch.js';
import { applyBookingStates, bookingStatesMessage } from './booking-states.js';
import { declareBookingClass } from './apply/booking-class.js';
import { settleKindRules } from './booking-slot-kind.js';
import {
  declareBookableResource,
  declareBookingSlot,
  addBookingSlotTasks,
} from './apply/booking-slot.js';
import { addCalculatedDisplayField } from './apply/calculated-display.js';
import { addChoice } from './apply/choice.js';
import {
  addDocumentDeclaration,
  amendSignatureConsent,
  applyDocumentTemplate,
  retireSignatureSlot,
  applyCustomerLink,
} from './apply/document.js';
import { addDerivedValue, headerReadsStatus } from './apply/derived-value.js';
import { declareOpenItemPosting } from './apply/open-item-posting.js';
import { addPostingRule, endPostingRule } from './apply/posting-rule.js';
import { declareDocumentTax } from './apply/document-tax.js';
import { declareDocumentMatch } from './apply/document-match.js';
import { addDateTimeField, addField } from './apply/field.js';
import { addLayoutRevision } from './apply/layout.js';
import { declareLifecycle, extendLifecycle } from './apply/lifecycle.js';
import { requireApproval } from './apply/approval.js';
import { addLinkedStep } from './apply/linked-step.js';
import { addLineTable } from './apply/line-table.js';
import { addPricedRecord } from './apply/priced-record.js';
import { settleCreditWords } from './credit-limit-draft.js';
import { unnamedTakenTotal } from './priced-bill-copies.js';
import {
  addLink,
  checkCreateTimeLinks,
  requiredLinksProblem,
  linkableLaterTypes,
} from './apply/link.js';
import { arrangeLayout, saveListView } from './apply/list-view.js';
import { settledChange, settleEngineParts } from './apply/engine-written.js';
import { addMapPlacement, addMapViewRevision } from './apply/map.js';
import { addMetricCard } from './apply/metric-card.js';
import {
  declareOpenItem,
  declareOpenItemApplication,
} from './apply/open-item.js';
import { narrowPermission } from './apply/permission.js';
import { saveStaffRole } from './apply/staff-role.js';
import { rebindArchivedPopup } from './popup-revision.js';
import { addPopupActionRevision } from './apply/popup.js';
import { addPresentationRevision } from './apply/presentation.js';
import { addRatePlanVersion } from './apply/rate-plan.js';
import { bindRatePlan } from './apply/billing-binding.js';
import { declareLineStock } from './apply/line-stock.js';
import { declareLineFill } from './apply/line-fill.js';
import { declareStructure } from './apply/structure.js';
import { declareItemFlow } from './apply/item-flow.js';
import { addTimeEntries, setTimeClockRules } from './apply/time-clock.js';
import { addWorkLog } from './apply/work-log.js';
import {
  billedOntoAnotherType,
  declareDocumentGeneration,
  declareCorrectedTimeCredit,
} from './apply/document-generation.js';
import { addRecordTemplateBindingRevision } from './apply/record-template.js';
import { addRecordType } from './apply/record-type.js';
import { addMeasureRevision, addReportRevision } from './apply/report.js';
import {
  type CustomizationRefusal,
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './apply/shared.js';
import { addValidation } from './apply/validation.js';
import { applyGuardMove } from './guard-move.js';
import { letGoStageProblem } from '../../canonical-model/src/bills-paid.js';
import { openedStagesProblem } from '../../canonical-model/src/opened-stages.js';
import { laterLinkProblem } from '../../canonical-model/src/link-later.js';
import { olderLinksProblem } from '../../canonical-model/src/older-links.js';
import { relationLabels } from './relation-labels.js';
import { keptTotalProblem } from '../../canonical-model/src/kept-records.js';
import { unpostedEntrances } from '../../canonical-model/src/posting-entrances.js';
import { mutualWaits } from '../../canonical-model/src/record-hold.js';
import {
  removeCompanyRule,
  saveLogicBlock,
  saveWorkflow,
  workflowNeverStarts,
} from './apply/workflow.js';
import {
  applyDescribed,
  askedOnce,
  describedBoardSupersession,
  isDescribedBoardRevision,
  isDescribedPatch,
} from './change-kinds/index.js';
export {
  TENANT_LOCAL_PREFIX,
  type CustomizationRefusalCode,
  type CustomizationRefusal,
  isTenantId,
  LIST_COLUMN_DISPLAY_LIMIT,
  RECORD_FIELD_DISPLAY_LIMIT,
  RECORD_ACTION_DISPLAY_LIMIT,
  RECORD_RELATED_DISPLAY_LIMIT,
  recordTypeEntityId,
  lineTableEntityId,
  slug,
} from './apply/shared.js';
export {
  ADD_LINK_LATER_CAPABILITY,
  addLinkLaterRefusal,
  checkCreateTimeLinks,
  linkableBuiltInHeader,
  linkableLaterTypes,
  linkableSharedBuiltIn,
  REQUIRED_LINK_LATER_CAPABILITY,
  requiredLinkLaterRefusal,
} from './apply/link.js';
export { isLineEntity, linkTarget, listColumnId } from './apply/editor.js';
export { DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY } from './apply/document-tax.js';
export { DOCUMENT_MATCH_TARGET_CAPABILITY } from './apply/document-match.js';

/**
 * Patch application: an ordered patch chain applied to the first-party
 * AUTHORED application package yields the tenant's authored package, which the
 * canonical model then normalizes into the child revision (ADR-0013, plan
 * §5.6). Normalized bytes do not re-normalize, so the authored form is the
 * only base a patch can be applied to; the caller proves the base by comparing
 * its normalization against the parent revision's stored bytes.
 *
 * Pure and deterministic: the same base and the same chain give the same bytes.
 */

/**
 * Plan §10.6 for v1. A tenant may add a field or arrange a list on its own
 * record types, and on these first-party masters and document headers, whose
 * rows people enter through generic operations. The published inventory
 * posting set names only single fields of them (`item.base_unit`,
 * `item.lifecycle`, `location.lifecycle`), never the whole record, and a new
 * field is never one of those. Every other first-party entity -- lines,
 * posted facts, balances, reservations, counts, settings, and records a
 * capability without a published set writes -- is treated as inside a Tier B
 * dependency set, and a patch targeting it is refused.
 */
export { CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS } from '@north-star/canonical-model';

export interface AppliedCustomization {
  readonly authored: Record<string, unknown>;
  /** Evaluator bindings for the permissions the chain declares (ADR AUTH). */
  readonly permissionBindings: readonly CustomPermissionBinding[];
  /** SMART-LIST-1: the last change with what it takes over of an engine
   * written into it; as it came when it takes over nothing. */
  readonly settled?: CustomizationPatch;
  readonly status: 'applied';
}

export interface CustomPermissionBinding {
  readonly action: string;
  readonly permissionId: string;
  readonly resource: string;
}

export type CustomizationApplication =
  | AppliedCustomization
  | CustomizationRefusal
  | (UnsupportedCustomization & { readonly patchIndex: number });

export function applyCustomizationPatches(
  base: Readonly<Json>,
  patches: readonly CustomizationPatch[],
  origins?: readonly ReplayOrigin[],
  checkLinksOnLastChange = false,
  recheckHeaderReads: typeof headerReadsStatus = headerReadsStatus,
  applier?: ChainApplier,
  /**
   * PUBLISH-SET-1: called with the authored package after each member of the
   * LAST change when it is a change set, for the set's member sections. The
   * whole chain is applied from the base then (no resume), so every member
   * runs.
   */
  onLastSetMember?: (memberIndex: number, authored: Readonly<Json>) => void,
  /**
   * BOOKING-EDGES-1 (review round 9): every change here is a recorded one,
   * applied again. What this packet newly asks of a change is asked when it
   * is saved, never of a recorded one: a company whose older change would be
   * refused today could otherwise never save another.
   */
  recorded = false,
  /**
   * WRITTEN-AT-APPLY-1: how many of the changes `base` already holds. They
   * are not applied again: they are only what later changes may ask about.
   * `base` is then the authored form of the stored release they made.
   */
  held = 0,
): CustomizationApplication {
  const decisions = chainDecisions(patches, origins);
  const resumed: ReturnType<ChainApplier[typeof resumeFrom]> = held
    ? {
        authored: structuredClone(base) as Json,
        previous: heldChanges(base, patches.slice(0, held), origins),
        length: held,
      }
    : onLastSetMember
      ? undefined
      : applier?.[resumeFrom](
          base,
          patches,
          origins,
          checkLinksOnLastChange,
          recheckHeaderReads,
          decisions,
        );
  const authored = resumed?.authored ?? (structuredClone(base) as Json);
  const previous: SingleCustomizationPatch[] = resumed?.previous ?? [];
  if (applier && !resumed) applier.work.fullReplays += 1;
  const takesOff = held ? takenOff(decisions, patches, held, origins) : [];
  const unknown = takesOff.find((kind) => !(kind in REMOVALS));
  if (unknown)
    return Object.freeze({
      status: 'refused' as const,
      code: 'CUSTOMIZE_TARGET_NOT_FOUND' as const,
      message: removalSentence,
      patchIndex: held,
    });
  /** BOOKING-EDGES-1: what waited for each other before the last change. */
  let waitedBefore: ReturnType<typeof mutualWaits> | undefined;
  /** JOB-RIGHT-1: actions that already went past a posting before it. */
  let unpostedBefore: ReturnType<typeof unpostedEntrances> | undefined;
  /** MARKUP-1: prices that already told a role their cost before it. */
  let toldBefore: ReturnType<typeof pricesTellingCosts> | undefined;
  /** BATCH-284: workflows that rested already for what a role is kept from. */
  let restedBefore: ReadonlySet<string> | undefined;
  /** SMART-LIST-1: what gave the rows of lists on first pages before it. */
  let givenBefore: ReadonlySet<string> | undefined;
  /** BANK-RULES-1: rules for rows whose undo did not run before it already. */
  let strandedBefore: ReadonlySet<string> | undefined;
  /** The rules for rows that were live before it. */
  let rowRulesBefore: ReadonlySet<string> | undefined;
  /** SMART-LIST-1: the members of the last change, as they are recorded. */
  const settledMembers: SingleCustomizationPatch[] = [];
  for (let index = resumed?.length ?? 0; index < patches.length; index += 1) {
    const change = patches[index]!;
    const members = change.kind === 'changeSet' ? change.patches : [change];
    if (!recorded && index === patches.length - 1) {
      waitedBefore = mutualWaits(authored);
      unpostedBefore = unpostedEntrances(authored);
      toldBefore = pricesTellingCosts(authored);
      // Only an entry of a role asks it; it takes the whole catalogue.
      if (members.some(({ kind }) => kind === 'declareRoleReads'))
        restedBefore = restBesideRole(authored);
      givenBefore = givenSources(authored);
      strandedBefore = new Set(
        rulesWithoutUndo(authored).map(({ ruleId }) => ruleId),
      );
      rowRulesBefore = new Set(
        rowRulesIn(authored).map(({ ruleId }) => ruleId),
      );
    }
    // BOOKING-EDGES-1: which steps asked who has the record before a change
    // that is being saved; a recorded change is applied as it was accepted.
    const askedBefore =
      !recorded &&
      checkLinksOnLastChange &&
      index === patches.length - 1 &&
      members.some((m) => m.kind === 'declareResourceBlock')
        ? askingSteps(authored)
        : undefined;
    // SHARED-RECORD-TYPE-1: a "use an existing record type" choice is
    // resolved into ordinary members before drafting; never applied as is.
    if (change.kind === 'changeSet' && change.reuse)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_REUSE_CHOICE_NEEDED' as const,
        message:
          'Resolve the "use an existing record type" choice before applying this change set.',
        patchIndex: index,
      });
    if (
      checkLinksOnLastChange &&
      index === patches.length - 1 &&
      members.some((m) => m.kind === 'addLink')
    ) {
      const headers = list(authored, 'relations')
        .filter((r) => r.ownership === 'parentScopedChild')
        .map((r) => String((r.targetEntity as Json).targetId));
      const problem = checkCreateTimeLinks(
        change,
        headers,
        linkableLaterTypes(authored),
      );
      if (problem) return { ...problem, patchIndex: index };
    }
    for (const [memberIndex, patch] of members.entries()) {
      let layoutReplay: LayoutReplay | undefined;
      const origin = origins?.[index];
      if (patch.kind === 'addLayoutRevision' && origin?.differentBase) {
        const parent = origin.parent as unknown as LayoutDefinition;
        layoutReplay = historicalLayout(parent, patch);
        if (!layoutReplay)
          return {
            status: 'refused',
            code: 'CUSTOMIZE_LAYOUT_CONFLICT',
            message: 'The recorded layout authoring parent is missing.',
            patchIndex: index,
            ...memberOf(change, memberIndex),
          };
      }
      const decision = decisions[index]![memberIndex]!;
      const effectivePatch = origin?.differentBase
        ? rebindArchivedPopup(authored, patch)
        : patch;
      if (applier) applier.work.patchApplications += 1;
      const standing =
        REMOVALS[patch.kind] === 'takesOff' &&
        'choices' in patch &&
        patch.choices === null
          ? JSON.stringify(authored)
          : undefined;
      // SMART-LIST-1: what a drafted change takes over of an engine is settled
      // here, once; a recorded one holds it.
      const settling = recorded
        ? { patch: effectivePatch }
        : settleEngineParts(authored, effectivePatch);
      if (index === patches.length - 1)
        settledMembers.push(
          'patch' in settling && settling.patch !== effectivePatch
            ? settling.patch
            : patch,
        );
      const asked =
        !recorded && index === patches.length - 1 && !origin?.differentBase
          ? askedOnce(authored, effectivePatch)
          : null;
      const outcome =
        'refusal' in settling
          ? settling.refusal
          : (asked ??
            applyOne(
              authored,
              settling.patch,
              previous,
              layoutReplay,
              decision.check ? { check: decision.check } : undefined,
              decision.identityOnly,
              members.slice(0, memberIndex),
            ));
      if (outcome)
        return Object.freeze({
          ...outcome,
          patchIndex: index,
          ...memberOf(change, memberIndex),
        });
      if (standing !== undefined) {
        // WRITTEN-AT-APPLY-1: a removal that takes nothing off is never
        // "done"; in a chain made again it may have been passed over.
        const problem =
          JSON.stringify(authored) === standing
            ? takesOff.includes(patch.kind)
              ? removalSentence
              : null
            : stillStands(
                JSON.parse(standing) as Json,
                authored,
                patch as never,
                previous,
              );
        if (problem)
          return Object.freeze({
            status: 'refused' as const,
            code:
              problem === removalSentence
                ? ('CUSTOMIZE_TARGET_NOT_FOUND' as const)
                : ('CUSTOMIZE_BOOKING_RULE_CONFLICT' as const),
            message: problem,
            patchIndex: index,
            ...memberOf(change, memberIndex),
          });
      }
      const undecided =
        askedBefore &&
        isBookingRule(effectivePatch) &&
        undecidedSteps(askedBefore, authored, effectivePatch);
      if (undecided)
        return Object.freeze({
          status: 'refused' as const,
          code: 'CUSTOMIZE_BOOKING_RULE_CONFLICT' as const,
          message: undecided,
          patchIndex: index,
          ...memberOf(change, memberIndex),
        });
      previous.push(effectivePatch);
      settleApplied(authored);
      if (
        onLastSetMember &&
        change.kind === 'changeSet' &&
        index === patches.length - 1
      )
        onLastSetMember(memberIndex, authored);
    }
  }
  // BILL-TAKEN-1: whichever way a new button was made, it names the line
  // total it compares with. A change already recorded is replayed as it is.
  if (!recorded && checkLinksOnLastChange && patches.length) {
    const last = patches.at(-1)!;
    const members = last.kind === 'changeSet' ? last.patches : [last];
    const message =
      unnamedTakenTotal(authored, members) ??
      members
        .map((member) => billedOntoAnotherType(authored, member))
        .find((said) => said !== null);
    if (message)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_DOCUMENT_GENERATION_INVALID' as const,
        message,
        patchIndex: patches.length - 1,
      });
    // STEP-REQUIRED-1: said when it is saved, not first at go-live.
    const links = requiredLinksProblem(authored, members);
    if (links)
      return Object.freeze({ ...links, patchIndex: patches.length - 1 });
    const idle = workflowNeverStarts(authored, members);
    if (idle) return Object.freeze({ ...idle, patchIndex: patches.length - 1 });
  }
  applier?.[keep](
    base,
    patches,
    origins,
    checkLinksOnLastChange,
    recheckHeaderReads,
    decisions,
    authored,
    previous,
  );
  // G16-LINKED-READS-S2 fix round (finding 6; round 2, item 1): a change
  // that breaks the package's header reads (a reclassified field, a new
  // reader of the lines, a server writer of the header) is refused at save
  // with the compile's sentence, not first at compile. One normalize and
  // bind per save, on the final candidate, so a save's cost does not grow
  // with the number of changes before it, and a change set is judged whole.
  if (patches.length > 0) {
    const headerReads = recheckHeaderReads(authored);
    if (headerReads.status === 'refused')
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_TARGET_NOT_FOUND' as const,
        message: headerReads.message,
        patchIndex: patches.length - 1,
      });
    // BOOKING-EDGES-1: two records that would wait for each other for good,
    // whichever of the two changes came last; the compiler asks it again. One
    // that was so before this change stops nothing: it may be live. Nor is a
    // recorded change asked.
    const waits = recorded ? [] : mutualWaits(authored);
    if (waits.length && !waitedBefore)
      return applyCustomizationPatches(
        base,
        patches,
        origins,
        checkLinksOnLastChange,
        recheckHeaderReads,
        undefined,
        undefined,
        recorded,
        held,
      );
    const waiting = waits.find(
      (one) => !waitedBefore?.some((before) => before.rule === one.rule),
    );
    if (waiting)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_GUARD_MOVE_INVALID' as const,
        message: waiting.rule,
        patchIndex: patches.length - 1,
      });
    // JOB-RIGHT-1: an action beside the one that posts, or a posting beside an
    // action, whichever came last. One that was so before is left as it is.
    const unposted = recorded ? [] : unpostedEntrances(authored);
    if (unposted.length && !unpostedBefore)
      return applyCustomizationPatches(
        base,
        patches,
        origins,
        checkLinksOnLastChange,
        recheckHeaderReads,
        undefined,
        undefined,
        recorded,
        held,
      );
    const skips = unposted.find(
      (one) => !unpostedBefore?.some((before) => before.key === one.key),
    );
    if (skips)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_POSTING_CONFLICT' as const,
        message: skips.rule,
        patchIndex: patches.length - 1,
      });
    // JOB-RIGHT-1: a rule that keeps a record beside a total that adds records
    // nothing keeps, whichever came last.
    const loose = recorded ? null : keptTotalProblem(authored);
    if (loose)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_KEPT_WHILE_INVALID' as const,
        message: loose.rule,
        patchIndex: patches.length - 1,
      });
    // BANK-RULES-1: a rule for rows and what its undo needs: Remove in the stage
    // its last step leaves, whichever came last.
    const stranded = recorded ? [] : rulesWithoutUndo(authored);
    const alone = recorded
      ? []
      : rowRulesIn(authored).filter((one) => one.alone);
    if (
      (stranded.length && !strandedBefore) ||
      (alone.length && !rowRulesBefore)
    )
      return applyCustomizationPatches(
        base,
        patches,
        origins,
        checkLinksOnLastChange,
        recheckHeaderReads,
        undefined,
        undefined,
        recorded,
        held,
      );
    const without =
      stranded.find(({ ruleId }) => !strandedBefore?.has(ruleId)) ??
      rulesNotSeenBefore(alone, rowRulesBefore);
    if (without)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_ROW_RULE_INVALID' as const,
        message: without.says,
        patchIndex: patches.length - 1,
      });
    // LINK-START-1: a link that is filled in by itself and is made to decide
    // something, whichever came last. Both ways out are named.
    const decides = recorded
      ? null
      : startedLinkProblem(authored, linkNames(authored));
    if (decides)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_STARTING_VALUE_INVALID' as const,
        message: decides,
        patchIndex: patches.length - 1,
      });
    // READ-SCOPE-1: a paper, a rule or a value that would show what a role is
    // kept from, whichever came last.
    const shown = recorded ? null : roleReadsProblem(authored, toldBefore);
    if (shown && !toldBefore)
      return applyCustomizationPatches(
        base,
        patches,
        origins,
        checkLinksOnLastChange,
        recheckHeaderReads,
        undefined,
        undefined,
        recorded,
        held,
      );
    if (shown)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_ROLE_READS_INVALID' as const,
        message: shown.rule,
        patchIndex: patches.length - 1,
      });
    // BATCH-284: a workflow beside a role that is kept from what it reads:
    // refused where one of the two is saved. After any other change, and in a
    // change that is only applied again, it rests.
    const last = patches.at(-1);
    const saving =
      recorded || !checkLinksOnLastChange
        ? []
        : last?.kind === 'changeSet'
          ? last.patches
          : last
            ? [last]
            : [];
    const roles = saving.flatMap((one) =>
      one.kind === 'declareRoleReads' ? [one] : [],
    );
    if (roles.length && !restedBefore)
      return applyCustomizationPatches(
        base,
        patches,
        origins,
        checkLinksOnLastChange,
        recheckHeaderReads,
        undefined,
        undefined,
        recorded,
        held,
      );
    const beside = workflowBesideRoleProblem(
      authored,
      {
        workflowIds: saving.flatMap((one) =>
          one.kind === 'saveWorkflow' && !('takenOff' in one.workflow)
            ? [one.workflow.workflowId]
            : [],
        ),
        roles,
      },
      restedBefore ?? new Set(),
    );
    if (beside)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_ROLE_READS_INVALID' as const,
        message: beside.rule,
        patchIndex: patches.length - 1,
      });
    // FIRST-PAGE-1: a part, a stage or a date taken away that a first page or
    // Late still needs, whichever came last.
    const deadline = recorded ? null : stepDeadlineProblem(authored);
    // SMART-LIST-1: with what gives the rows of a list on such a page. A source
    // that no engine declares any more, and that this change did not take away,
    // stops nothing.
    const given = recorded ? undefined : givenSources(authored);
    const gone = given
      ? leanedSources(authored).filter((id) => !given.has(id))
      : [];
    if (gone.length && !givenBefore)
      return applyCustomizationPatches(
        base,
        patches,
        origins,
        checkLinksOnLastChange,
        recheckHeaderReads,
      );
    const taken = new Set(gone.filter((id) => givenBefore?.has(id)));
    const page = recorded ? null : pagesProblem(authored, taken);
    if (deadline || page)
      return Object.freeze({
        status: 'refused' as const,
        code: deadline
          ? ('CUSTOMIZE_STEP_DEADLINE_INVALID' as const)
          : ('CUSTOMIZE_FIRST_PAGE_INVALID' as const),
        message: deadline?.message ?? page!.rule,
        patchIndex: patches.length - 1,
      });
    // OUTSIDE-1: a field, stage or link taken away, or a field that now tells
    // a cost, while it is shown outside; whichever came last.
    const outside = recorded ? null : outsideViewProblem(authored);
    if (outside)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_OUTSIDE_VIEW_INVALID' as const,
        message: outside.rule,
        patchIndex: patches.length - 1,
      });
    // OUTSIDE-1-C6: a new thing an action, an approval or a rule looks at.
    const outsideForm = recorded ? null : outsideFormProblem(authored);
    if (outsideForm)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_OUTSIDE_FORM_INVALID' as const,
        message: outsideForm.rule,
        patchIndex: patches.length - 1,
      });
    const outsidePage = recorded ? null : outsidePageProblem(authored);
    if (outsidePage)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_OUTSIDE_PAGE_INVALID' as const,
        message: outsidePage.rule,
        patchIndex: patches.length - 1,
      });
    // MENU-COUNT-1: the same for a number in the menu.
    const counted = recorded ? null : menuCountProblem(authored, taken);
    if (counted)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_MENU_COUNT_INVALID' as const,
        message: counted.rule,
        patchIndex: patches.length - 1,
      });
    // ROUTES-3: a field, link or stage taken away that a place plan reads.
    const placed = recorded ? null : placePlanProblem(authored);
    if (placed)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_PLACE_PLAN_INVALID' as const,
        message: placed.message,
        patchIndex: patches.length - 1,
      });
    // OUTSIDE-1, E: a field or stage taken away that a rule still names.
    const erasing = recorded ? null : erasingProblem(authored);
    if (erasing)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_ERASING_INVALID' as const,
        message: erasing.rule,
        patchIndex: patches.length - 1,
      });
    // GREEN-TAG-1 (review B1): an approval, a posting, an open amount or a
    // customer's signature or decision added after its stages were opened.
    // Asked of the change being saved, not of a recorded one.
    const settled = recorded ? null : openedStagesProblem(authored);
    if (settled)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_OPENED_STAGES_CONFLICT' as const,
        message: settled.rule,
        patchIndex: patches.length - 1,
      });
    // GOING-OUT-1: another way into the stage of the action that lets a record
    // go unpaid, whichever came last.
    const letGo = recorded ? null : letGoStageProblem(authored);
    if (letGo)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_GUARD_MOVE_INVALID' as const,
        message: letGo.rule,
        patchIndex: patches.length - 1,
      });
    // LINK-SET-LATER S3: a part on a link that may change, whichever came last.
    const fixed = recorded
      ? null
      : laterLinkProblem(authored, relationLabels(authored));
    if (fixed)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_LINK_LATER_INVALID' as const,
        message: fixed,
        patchIndex: patches.length - 1,
      });
    // CHANGE-JOIN-1: a link that an older record is asked for in an edit, and
    // that nobody could choose there, whichever came last.
    const unchosen = recorded
      ? null
      : olderLinksProblem(authored, relationLabels(authored));
    if (unchosen)
      return Object.freeze({
        status: 'refused' as const,
        code: 'CUSTOMIZE_LINK_LATER_INVALID' as const,
        message: unchosen.message,
        patchIndex: patches.length - 1,
      });
  }
  // A revision carrying a tenant patch is tenant-authored; the repository
  // checks the revision row against this value.
  if (patches.length > 0) {
    authored.package = {
      ...(authored.package as Json),
      provenance: 'tenantAuthored',
    };
  }
  return Object.freeze({
    authored,
    permissionBindings: customPermissionBindings(authored),
    ...(patches.length > 0 && {
      settled: settledChange(patches.at(-1)!, settledMembers),
    }),
    status: 'applied' as const,
  });
}

/**
 * WRITTEN-AT-APPLY-1: the kinds whose EARLIER change is passed over once a
 * later one supersedes or removes it (`MemberDecision`), and why the stored
 * design is right without passing it over again. A kind that is not here is
 * refused in words when that happens: its removal would change nothing.
 */
const REMOVALS: Readonly<
  Partial<
    Record<
      SingleCustomizationPatch['kind'],
      /** The removal takes off what the declaration wrote. */
      | 'takesOff'
      /** The later revision stands in its place; only its checks are passed. */
      | 'replaces'
      /** The declaration writes nothing into the design. */
      | 'wroteNothing'
    >
  >
> = Object.freeze({
  declareResourceBlock: 'takesOff',
  declareResourceEligibility: 'takesOff',
  declareBookingClass: 'takesOff',
  addReportRevision: 'replaces',
  addMeasureRevision: 'replaces',
  addRecordTemplateBindingRevision: 'replaces',
  addMapViewRevision: 'replaces',
  addCalendarViewRevision: 'replaces',
  addBoardViewRevision: 'replaces',
  addCalendarResourceRowsRevision: 'replaces',
  addTimelineViewRevision: 'replaces',
  addWorkPlan: 'replaces',
  declareBookableResource: 'wroteNothing',
});
const removalSentence =
  'This would take off something that stands in your live design, and the change does not take it out. Nothing was changed.';

/** What a removal can drop whole, each with its own ID. */
const DROPPED = {
  operations: 'operationId',
  queries: 'queryId',
  permissions: 'permissionId',
  surfaces: 'surfaceId',
  fields: 'fieldId',
  relations: 'relationId',
} as const;

/**
 * WRITTEN-AT-APPLY-1 (code review, point 1): a removal never takes with it
 * what a LATER change wrote on the same thing: a rule that blocks a unit, a
 * condition, a limit to a stage. No list of kinds: the declaration is made
 * again on the design without it, and whatever is dropped may say no more
 * than that gives. Our own words may differ: they may be older ones.
 */
function stillStands(
  before: Json,
  after: Json,
  removal: SingleCustomizationPatch & { readonly choices: null },
  previous: readonly SingleCustomizationPatch[],
): string | null {
  const gone = Object.entries(DROPPED).flatMap(([table, key]) => {
    const left = new Set(list(after, table).map((row) => row[key]));
    return list(before, table)
      .filter((row) => !left.has(row[key]))
      .map((row) => ({ table, key, id: String(row[key]) }));
  });
  if (!gone.length) return null;
  const at = previous.findLastIndex(
    (patch) =>
      'choices' in patch && patch.choices && declares(patch, removal as Json),
  );
  const again = structuredClone(after);
  if (at < 0 || applyOne(again, previous[at]!, previous.slice(0, at)))
    return removalSentence;
  const [stood, written] = [before, again].map((design) => {
    const normalized = normalizeApplicationPackage(design) as unknown as Json;
    return new Map(
      gone.map(({ table, key, id }) => [
        id,
        list(normalized, table).find((row) => row[key] === id),
      ]),
    );
  });
  const changed = gone.filter(({ id }) =>
    saysMore(stood!.get(id), written!.get(id)),
  );
  if (!changed.length) return null;
  // Whose it is: the last change since that names the thing, or its role.
  const names = changed.flatMap(({ id }) => {
    const slot = (stood!.get(id)?.booking as Json | undefined)?.slotId;
    return [id, ...(slot ? [slot] : [])].map((name) => JSON.stringify(name));
  });
  const since = previous.slice(at + 1);
  const by = since.findLast(
    (patch, index) =>
      names.some((name) => JSON.stringify(patch).includes(name)) &&
      !(
        'choices' in patch &&
        (!patch.choices ||
          since
            .slice(index + 1)
            .some(
              (later) =>
                'choices' in later &&
                !later.choices &&
                declares(patch, later as Json),
            ))
      ),
  );
  if (!by) return removalSentence;
  if (by.kind === 'declareResourceBlock' && by.choices) {
    const label = (entity: string) =>
      String(
        list(before, 'entities').find((row) => row.entityId === entity)
          ?.label ?? entity,
      );
    return `The booking of ${label(by.choices.anchors[0]!.resourceEntity)} carries the rule that blocks ${label(by.targetId)}. Remove that rule first, then remove the booking.`;
  }
  return `“${changeMemberTitle(by)}” still stands on what this change takes off. Take that off first.`;
}

/** Whether a change is the one a removal names: the same kind and target. */
const declares = (patch: SingleCustomizationPatch, removal: Json): boolean =>
  Object.entries(removal).every(
    ([key, value]) =>
      key === 'choices' ||
      JSON.stringify(value) === JSON.stringify((patch as Json)[key]),
  );

/** Whether a part says something the other does not; words are not asked. */
export function saysMore(stood: unknown, written: unknown): boolean {
  if (stood === undefined || stood === null) return false;
  if (typeof stood !== 'object')
    return typeof stood === 'string' && !/^[^\s:]+:[^\s:]+$/u.test(stood)
      ? typeof written !== 'string'
      : stood !== written;
  if (typeof written !== 'object' || written === null) return true;
  if (Array.isArray(stood))
    return (
      !Array.isArray(written) ||
      stood.length > written.length ||
      stood.some((value, index) => saysMore(value, written[index]))
    );
  return Object.entries(stood).some(([key, value]) =>
    saysMore(value, (written as Json)[key]),
  );
}

/** The kinds of the held changes that the new one passes over from now on. */
function takenOff(
  decisions: readonly (readonly MemberDecision[])[],
  patches: readonly CustomizationPatch[],
  held: number,
  origins: readonly ReplayOrigin[] | undefined,
): SingleCustomizationPatch['kind'][] {
  const stood = chainDecisions(patches.slice(0, held), origins);
  return stood.flatMap((members, index) =>
    members.flatMap((decision, member) => {
      const now = decisions[index]![member]!;
      const passedOver =
        (now.identityOnly && !decision.identityOnly) ||
        (now.check === 'identity' && decision.check !== 'identity');
      if (!passedOver) return [];
      const change = patches[index]!;
      return [
        (change.kind === 'changeSet' ? change.patches : [change])[member]!.kind,
      ];
    }),
  );
}

/** The members of changes a stored release holds, as applying them left them. */
function heldChanges(
  authored: Readonly<Json>,
  patches: readonly CustomizationPatch[],
  origins: readonly ReplayOrigin[] | undefined,
): SingleCustomizationPatch[] {
  return patches.flatMap((change, index) =>
    (change.kind === 'changeSet' ? change.patches : [change]).map((member) =>
      origins?.[index]?.differentBase
        ? rebindArchivedPopup(authored as Json, member)
        : member,
    ),
  );
}

/**
 * PUBLISH-SET-1: a refusal inside a change set names the member, by its
 * index in the set and its plain title; a single change names none.
 */
function memberOf(
  change: CustomizationPatch,
  position: number,
): { readonly memberIndex?: number; readonly memberTitle?: string } {
  if (change.kind !== 'changeSet') return {};
  return {
    memberIndex: position,
    memberTitle: changeMemberTitle(change.patches[position]!),
  };
}

/** The sources of the lists that first pages show and the menu counts. */
const leanedSources = (authored: Json): readonly string[] => [
  ...firstPageSources(authored),
  ...menuCountSources(authored),
];

/** Of those sources, the ones an engine declares. */
function givenSources(authored: Json): ReadonlySet<string> {
  const shown = leanedSources(authored);
  if (shown.length === 0) return new Set();
  const { sources } = engineCatalogue(authored);
  return new Set(shown.filter((id) => sources.has(id)));
}

/** The evaluator binding every tenant-declared permission needs to compile. */
export function customPermissionBindings(
  authored: Readonly<Json>,
): readonly CustomPermissionBinding[] {
  return Object.freeze(
    list(authored, 'permissions')
      .filter((permission) => isTenantId(String(permission.permissionId ?? '')))
      .map((permission) =>
        Object.freeze({
          action: String(permission.action),
          permissionId: String(permission.permissionId),
          resource: String((permission.resource as Json).targetId),
        }),
      ),
  );
}

/**
 * WRITTEN-AT-APPLY-1: a booking rule or a reservable class that a later change
 * takes off is MADE as it was recorded, both where a chain is applied and
 * where a platform upgrade replays it. What was drafted on it in between (a
 * limit, a restriction) finds it, and its removal takes off what it wrote.
 * False, with nothing written: this base no longer carries what it names, and
 * it is passed over.
 */
function madeAsRecorded(
  authored: Json,
  patch: SingleCustomizationPatch,
  previous: readonly SingleCustomizationPatch[],
): boolean {
  if (!(isBookingRule(patch) || patch.kind === 'declareBookingClass'))
    return false;
  if (!patch.choices) return false;
  const made = structuredClone(authored);
  if (applyOne(made, patch, previous)) return false;
  Object.assign(authored, made);
  return true;
}

/**
 * WRITTEN-AT-APPLY-1: what every design settles after each member applied to
 * it, at a save and at a platform upgrade alike.
 */
export function settleApplied(authored: Json): void {
  // KIND-COUNT-1: asking by kind keeps the rules of its role.
  settleKindRules(authored);
  // LABOUR-COST-1 (owner ruling 4): a permission minted for a record type
  // given by name only is born given by name only.
  keepByNameFamilies(authored);
  settleCreditWords(authored);
}

export function applyOne(
  authored: Json,
  patch: SingleCustomizationPatch,
  previous: readonly SingleCustomizationPatch[],
  layoutReplay?: LayoutReplay,
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined } = {
    check: 'authoring',
  },
  /**
   * Replay a superseded report or presentation revision by identity only
   * (rule 10); a booking rule or class taken off later only where it can no
   * longer be made (`madeAsRecorded`).
   */
  identityOnly = false,
  /** The members of the same change set applied before `patch`. */
  changeSetBefore: readonly SingleCustomizationPatch[] = [],
): Outcome | null {
  if (identityOnly && madeAsRecorded(authored, patch, previous)) return null;
  // CHANGE-KIND-SCAFFOLD-1: every descriptor kind dispatches to its apply.
  if (isDescribedPatch(patch))
    return applyDescribed(authored, patch, {
      previous,
      board,
      identityOnly,
      changeSetBefore,
      addField,
      make: (into, patches) => {
        for (const one of patches) {
          const refused = applyOne(into, one, previous);
          if (refused) return refused;
        }
        return null;
      },
      correctedTimeCredit: declareCorrectedTimeCredit,
    });
  switch (patch.kind) {
    case 'addDateTimeField':
      return addDateTimeField(authored, patch, previous);
    case 'addAddressField':
      return addField(authored, patch, previous);
    case 'addMapPlacement':
      return addMapPlacement(authored, patch);
    case 'addRatePlanVersion':
      return addRatePlanVersion(authored, patch);
    case 'bindRatePlan':
      return bindRatePlan(authored, patch, previous);
    case 'declareLineStock':
      return declareLineStock(authored, patch, previous);
    case 'declareLineFill':
      return declareLineFill(authored, patch);
    case 'declareStructure':
      return declareStructure(authored, patch);
    case 'declareItemFlow':
      return declareItemFlow(authored, patch);
    case 'addTimeEntries':
      return addTimeEntries(authored, patch, previous);
    case 'setTimeClockRules':
      return setTimeClockRules(authored, patch, previous);
    case 'addWorkLog':
      return addWorkLog(authored, patch, previous);
    case 'declareDocumentGeneration':
      return declareDocumentGeneration(authored, patch);
    case 'addRecordType':
      return patch.pricedLines
        ? addPricedRecord(authored, patch, patch.pricedLines)
        : addRecordType(authored, patch);
    case 'addField':
      return addField(authored, patch, previous);
    case 'addChoice':
      return addChoice(authored, patch.enumField, patch.option);
    case 'addLink':
      return addLink(authored, patch);
    case 'addLineTable':
      return addLineTable(authored, patch);
    case 'declareLifecycle':
      return declareLifecycle(authored, patch);
    case 'extendLifecycle':
      return extendLifecycle(authored, patch);
    case 'requireApproval':
      return requireApproval(authored, patch);
    case 'addLinkedStep':
      return addLinkedStep(authored, patch);
    case 'declareJournalCostObject':
      return declareJournalCostObject(authored, patch);
    case 'declareOpenItemPosting':
      return declareOpenItemPosting(authored, patch, previous);
    case 'addPostingRule':
      return addPostingRule(authored, patch);
    case 'endPostingRule':
      return endPostingRule(authored, patch);
    case 'declareResourceBlock':
    case 'declareResourceEligibility':
      return declareBookingRule(authored, patch, previous, identityOnly);
    case 'declareBookingClass':
      return declareBookingClass(authored, patch, previous, identityOnly);
    case 'declareBookableResource':
      return declareBookableResource(authored, patch, previous, identityOnly);
    case 'declareBookingSlot':
      return declareBookingSlot(authored, patch, previous);
    case 'addBookingSlotTasks':
      return addBookingSlotTasks(authored, patch, previous);
    case 'limitBookingStates': {
      // BOOKING-SLOT-UI slice 3 (§3.6): the role's state limit.
      const problem = applyBookingStates(authored, patch, previous);
      return problem
        ? refusal(
            'CUSTOMIZE_BOOKING_STATES_CONFLICT',
            bookingStatesMessage(problem),
          )
        : null;
    }
    case 'declareDocumentTax':
      return declareDocumentTax(authored, patch, previous);
    case 'declareDocumentMatch':
      return declareDocumentMatch(authored, patch);
    case 'addRecordTemplateBindingRevision':
      return addRecordTemplateBindingRevision(authored, patch, previous, board);
    case 'addMapViewRevision':
      return addMapViewRevision(authored, patch, previous, board);
    case 'addReportRevision':
      return addReportRevision(authored, patch, previous, identityOnly);
    case 'addMeasureRevision':
      return addMeasureRevision(authored, patch, previous, identityOnly);
    case 'addPresentationRevision':
      return addPresentationRevision(authored, patch, previous, identityOnly);
    case 'addPopupActionRevision':
      return addPopupActionRevision(authored, patch, previous);
    case 'addLayoutRevision':
      return addLayoutRevision(authored, patch, previous, layoutReplay);
    case 'arrangeLayout':
      return arrangeLayout(authored, patch);
    case 'saveListView':
      return saveListView(authored, patch);
    case 'addMetricCard':
      return addMetricCard(authored, patch);
    case 'declareOpenItem':
      return declareOpenItem(authored, patch);
    case 'declareOpenItemApplication':
      return declareOpenItemApplication(authored, patch);
    case 'declareCustomerLink':
      return applyCustomerLink(authored, patch);
    case 'addDocumentTemplateRevision':
    case 'retireDocumentTemplate':
      return applyDocumentTemplate(authored, patch);
    case 'saveWorkflow':
      return saveWorkflow(authored, patch);
    case 'saveLogicBlock':
      return saveLogicBlock(authored, patch);
    case 'removeCompanyRule':
      return removeCompanyRule(authored, patch);
    case 'addDocumentField':
    case 'addUploadCategory':
      return addDocumentDeclaration(authored, patch);
    case 'amendSignatureConsent':
      return amendSignatureConsent(authored, patch, changeSetBefore);
    case 'retireSignatureSlot':
      return retireSignatureSlot(authored, patch);
    case 'addDerivedValue':
      return addDerivedValue(authored, patch);
    case 'addCalculatedDisplayField':
      return addCalculatedDisplayField(authored, patch);
    case 'addValidation':
      return addValidation(authored, patch);
    case 'guardMove':
      return applyGuardMove(authored, patch);
    case 'narrowPermission':
    case 'unNarrowPermission':
      return narrowPermission(authored, patch);
    case 'saveStaffRole':
      return saveStaffRole(authored, patch);
  }
}

/** How one member is replayed, which depends on the whole chain it is in. */
interface MemberDecision {
  readonly check?: BoardCheck;
  readonly identityOnly: boolean;
}

/**
 * Per change, per member: the board check and the identity-only replay. Both
 * read sets over the whole chain (a later revision supersedes an earlier one,
 * a later declaration retires an earlier one), so a member's decision can
 * change when the chain grows.
 */
function chainDecisions(
  patches: readonly CustomizationPatch[],
  origins: readonly ReplayOrigin[] | undefined,
): readonly (readonly MemberDecision[])[] {
  const superseded: Partial<Record<string, ReadonlySet<string>>> = {
    ...describedBoardSupersession(() => supersededBoardRevisions(patches)),
    addMapViewRevision: supersededBoardRevisions(patches),
    addRecordTemplateBindingRevision: supersededBoardRevisions(
      patches,
      'addRecordTemplateBindingRevision',
    ),
  };
  const pastReports = supersededReports(patches);
  const retiredRules = retiredBookingRules(patches);
  const retiredClasses = retiredBookingClasses(patches);
  const retiredResources = retiredBookableResources(patches);
  return patches.map((change, index) =>
    (change.kind === 'changeSet' ? change.patches : [change]).map(
      (patch): MemberDecision => {
        const origin = origins?.[index];
        const check =
          isDescribedBoardRevision(patch) ||
          patch.kind === 'addRecordTemplateBindingRevision' ||
          patch.kind === 'addMapViewRevision'
            ? superseded[patch.kind]?.has(patch.revisionId)
              ? ('identity' as const)
              : origin?.differentBase
                ? ('structural' as const)
                : ('authoring' as const)
            : undefined;
        const identityOnly =
          ((patch.kind === 'addReportRevision' ||
            patch.kind === 'addMeasureRevision') &&
            pastReports.has(patch.revisionId)) ||
          (isBookingRule(patch) && retiredRules.has(patch)) ||
          (patch.kind === 'declareBookingClass' && retiredClasses.has(patch)) ||
          (patch.kind === 'declareBookableResource' &&
            retiredResources.has(patch));
        return check ? { check, identityOnly } : { identityOnly };
      },
    ),
  );
}

const resumeFrom = Symbol('resumeFrom');
const keep = Symbol('keep');

/**
 * COMPILE-PERF-2: one isolated compile request applies every prefix of its
 * chain (steps[i] applies chain[0..i]), and each prefix replays every change
 * before it from the base, so replay work grew with the square of the chain.
 * An applier remembers the package as it stood after the last prefix it
 * applied and continues from there when the next call is that prefix plus
 * more changes: the same base and origins objects, the same change objects,
 * the same link-check and header-read settings, and the same replay decision
 * for every change already applied. Anything else replays from the base, as
 * before. The continued package is the one a replay builds: the same changes
 * applied, in order, with the same arguments, to the same package (a private
 * copy taken before the header-read check and the provenance stamp). A
 * remembered package is used once; a refusal leaves nothing to continue.
 * Only the isolated worker creates one, for the life of one request.
 */
export interface ChainApplier {
  /** Work counters, for the chain-work budget test. */
  readonly work: { patchApplications: number; fullReplays: number };
  [resumeFrom](
    base: Readonly<Json>,
    patches: readonly CustomizationPatch[],
    origins: readonly ReplayOrigin[] | undefined,
    checkLinks: boolean,
    recheck: typeof headerReadsStatus,
    decisions: readonly (readonly MemberDecision[])[],
  ):
    | {
        readonly authored: Json;
        readonly previous: SingleCustomizationPatch[];
        readonly length: number;
      }
    | undefined;
  [keep](
    base: Readonly<Json>,
    patches: readonly CustomizationPatch[],
    origins: readonly ReplayOrigin[] | undefined,
    checkLinks: boolean,
    recheck: typeof headerReadsStatus,
    decisions: readonly (readonly MemberDecision[])[],
    authored: Json,
    previous: readonly SingleCustomizationPatch[],
  ): void;
}

export function createChainApplier(): ChainApplier {
  let kept:
    | {
        readonly base: Readonly<Json>;
        readonly patches: readonly CustomizationPatch[];
        readonly origins: readonly ReplayOrigin[] | undefined;
        readonly checkLinks: boolean;
        readonly recheck: typeof headerReadsStatus;
        readonly decisions: readonly string[];
        readonly authored: Json;
        readonly previous: readonly SingleCustomizationPatch[];
      }
    | undefined;
  const decisionKeys = (decisions: readonly (readonly MemberDecision[])[]) =>
    decisions.map((members) =>
      members
        .map(
          (decision) =>
            `${decision.check ?? '-'}/${decision.identityOnly ? 1 : 0}`,
        )
        .join(','),
    );
  return {
    work: { patchApplications: 0, fullReplays: 0 },
    [resumeFrom](base, patches, origins, checkLinks, recheck, decisions) {
      const state = kept;
      kept = undefined;
      if (
        !state ||
        state.base !== base ||
        state.origins !== origins ||
        state.checkLinks !== checkLinks ||
        state.recheck !== recheck ||
        patches.length <= state.patches.length
      )
        return undefined;
      const keys = decisionKeys(decisions);
      for (let index = 0; index < state.patches.length; index += 1)
        if (
          patches[index] !== state.patches[index] ||
          keys[index] !== state.decisions[index]
        )
          return undefined;
      return {
        authored: state.authored,
        previous: [...state.previous],
        length: state.patches.length,
      };
    },
    [keep](
      base,
      patches,
      origins,
      checkLinks,
      recheck,
      decisions,
      authored,
      previous,
    ) {
      kept = {
        base,
        patches: [...patches],
        origins,
        checkLinks,
        recheck,
        decisions: decisionKeys(decisions),
        authored: copyPlainData(authored),
        previous: [...previous],
      };
    },
  };
}
