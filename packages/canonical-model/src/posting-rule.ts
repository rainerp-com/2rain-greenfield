import { createHash } from 'node:crypto';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import type {
  PostingRuleDeclaration,
  PostingRuleLeg,
} from './posting-rule-schema.js';
import { buttonNamed } from './button-words.js';
import { minorText } from './money-text.js';

/**
 * POSTING-RULES-1: universal accounting rules for owner-built documents
 * (ADR-0093 §2). Four platform-owned steps, none of which names a module,
 * an industry or an account:
 *
 * 1. `postingRuleProblem` (compile): every role is a core role a rule may
 *    post (owner ruling 1: never a system-controlled role), every amount a
 *    stored exact number of the document or its own lines, both named steps
 *    generic transitions of the type, every dimension link company-scoped,
 *    and the rule balances for EVERY input: per amount term the debit and
 *    credit multiplicities are equal, or one `balance` leg takes what the
 *    others leave. A rule that cannot be proved balanced is refused.
 * 2. `postingRuleCatalog` (compile): what the posting kernel reads from the
 *    release (`platform.posting_rule_step`, migration 0210), re-derived and
 *    compared at admission.
 * 3. `planPostingRuleEntry` (the kernel's plan, stated in TypeScript for the
 *    preview and the proofs): on the post step, the legs; on the reverse
 *    step, the exact mirror of what the rule holds. A repeated post of the
 *    same content plans nothing; a changed one refuses (reverse first). It
 *    refuses an unbalanced result, a negative amount (owner ruling 3), a role
 *    for which no account is named and there is none or more than one in use
 *    (RULE-ACCOUNT-1, as a paper does), an account of another company, an inactive
 *    account, a fraction of a minor unit, a forward date and a closed date. It
 *    writes nothing: the posting kernel stays the only writer of journal rows.
 * 4. `postingRulePreview` / `postingRuleLegRows`: the journal the person
 *    confirms, and the rule as the approver reads it; a cash or bank role is
 *    always named on its own line (owner ruling 1).
 */

/**
 * A release with posting rules carries them in its query catalog; a runtime
 * that cannot run them must refuse the release, never serve it inert.
 */
export const POSTING_RULE_QUERY_READER = 22;

type Pkg = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = Pkg['fields'][number];
type Relation = Pkg['relations'][number];

export type {
  PostingRuleAmount,
  PostingRuleDeclaration,
  PostingRuleLeg,
} from './posting-rule-schema.js';
export { postingRuleSchemas } from './posting-rule-schema.js';

type RoleClass = 'asset' | 'liability' | 'equity' | 'income' | 'expense';
interface CoreRole {
  readonly roleClass: RoleClass;
  /** A cash or bank role: every preview names it on its own line. */
  readonly cash?: true;
}

const role = (name: string) => `northstar.ledger:role.${name}`;

/**
 * ADR-0093 §3 core roles a rule may post. Left out (owner ruling 1, taken by
 * the orchestrator 2026-12-18): every system-controlled role, namely the
 * customer and supplier subledger roles (receivable, payable, customer
 * deposits and credit, supplier prepayments and credit: only their open-item
 * owner posts them, and the kernel refuses them otherwise), retained earnings
 * (year-end close only), currency clearing and rounding difference (posted by
 * the platform's own arithmetic), the stock-designated roles (inventory
 * asset, cost of sales: the stock books writer under an origin claim), the
 * price difference (SUPPLIER-CREDIT-1: only returned goods post it), tax
 * roles (the tax lane assesses them) and the opening balance (opening entries
 * only). Cash and undeposited funds are allowed, always named in the preview.
 */
export const POSTING_RULE_ROLES: Readonly<Record<string, CoreRole>> =
  Object.freeze(
    Object.fromEntries(
      (
        [
          ['cash', 'asset', true],
          ['undeposited_funds', 'asset', true],
          ['prepaid_expense', 'asset'],
          ['fixed_asset', 'asset'],
          ['other_current_asset', 'asset'],
          ['deferred_revenue', 'liability'],
          ['accrued_liability', 'liability'],
          ['other_current_liability', 'liability'],
          ['loan', 'liability'],
          ['owner_equity', 'equity'],
          ['revenue', 'income'],
          ['other_income', 'income'],
          ['discounts_given', 'income'],
          ['expense', 'expense'],
          ['other_expense', 'expense'],
          ['bank_fees', 'expense'],
        ] as const
      ).map(([name, roleClass, cash]) => [
        role(name),
        Object.freeze(cash ? { roleClass, cash } : { roleClass }),
      ]),
    ),
  );

/** What the compiler knows about storage (the document-posting context). */
export interface PostingRuleContext {
  readonly companyOwnedEntity: (entityId: string) => boolean;
  /** The relation's foreign key carries the company on both ends. */
  readonly companyScopedRelation: (relationId: string) => boolean;
  /** The relation is stored as declared (column, ownership, nullability). */
  readonly storedLink: (relation: Relation) => boolean;
  /**
   * Fourth review: a platform engine moves this machine's state by its own
   * writer, outside the posting kernel (the compiler's KERNEL_MOVED_MACHINES).
   */
  readonly kernelMovedMachine: (machineId: string) => boolean;
}

/**
 * Orchestrator ruling 1 (fourth round): a customer link's Approve or Decline
 * moves the record by its own writer (migration 0127,
 * `platform.contact_decide`), never through the posting kernel or the
 * posted-record lock. So no decide link may take a posting rule's post step
 * or reverse step, or move a record into or out of the rule's posted state.
 * Both compile checks refuse the pairing: `postingRuleProblem` (reason
 * `postingRule.customerDecision`) and the compiler's
 * `customerDecisionRefusal` (this sentence).
 */
export const POSTING_RULE_CUSTOMER_DECISION_REFUSAL =
  "A customer's Approve or Decline may not take a posting rule's post or reverse step, or move a record into or out of the rule's posted state: the posting would be skipped.";

/**
 * POSTING-RULES-2 (batch-246 review H1, orchestrator ruling 1: refuse): a
 * linked step runs B's move by the press's shared preparation and never calls
 * the posting kernel, so no linked step may take a posting rule's post or
 * reverse step, or move a record into or out of the rule's posted state.
 * Both compile checks refuse the pairing, whichever was added first:
 * `postingRuleProblem` (reason `postingRule.linkedStep`) and the compiler's
 * `linkedStepProblem` (this sentence).
 */
export const POSTING_RULE_LINKED_STEP_REFUSAL =
  "A linked step may not take a posting rule's post or reverse step, or move a record into or out of the rule's posted state: the posting would be skipped.";

/**
 * The ID of the first posting rule a declared linked move step would bypass,
 * or undefined. Every non-retired lifecycle's declared move steps are read
 * as written (not only the ones the linked-step admission accepts), so an
 * otherwise refused step cannot hide a bypass.
 */
export function linkedStepBypassesRule(definition: {
  readonly stateMachines: Pkg['stateMachines'];
  readonly operations: Pkg['operations'];
}): string | undefined {
  const rules =
    (definition as { postingRules?: readonly PostingRuleDeclaration[] })
      .postingRules ?? [];
  if (rules.length === 0) return undefined;
  const design = mergedSteps(definition);
  for (const machine of design.stateMachines) {
    if (machine.lifecycle === 'retired') continue;
    for (const transition of machine.transitions) {
      for (const step of stepsOfMove(design, transition)) {
        if (step.operationKind !== 'move' || !step.operationId) continue;
        for (const rule of rules) {
          const bypassed = customerDecisionBypassesRule(
            definition,
            rule.sourceTypeId,
            [step.operationId],
          );
          if (bypassed !== undefined) return bypassed;
        }
      }
    }
  }
  return undefined;
}

/**
 * The ID of the first posting rule on `entityId` that one of the decide
 * link's moves (`operationIds`) would bypass, or undefined. An operation that
 * is not a generic transition is the customer-link check's own refusal.
 */
export function customerDecisionBypassesRule(
  definition: {
    readonly stateMachines: Pkg['stateMachines'];
    readonly operations: Pkg['operations'];
  },
  entityId: string,
  operationIds: readonly string[],
): string | undefined {
  const rules =
    (definition as { postingRules?: readonly PostingRuleDeclaration[] })
      .postingRules ?? [];
  for (const rule of rules) {
    if (rule.sourceTypeId !== entityId) continue;
    const machine = machineOf(definition as Pkg, entityId);
    const posted = machine?.transitions.find(
      (t) => t.transitionId === rule.postStepId,
    )?.toState.targetId;
    for (const operationId of operationIds) {
      const operation = definition.operations.find(
        (o) => o.operationId === operationId,
      );
      if (operation?.effect.kind !== 'transitionStateEffect') continue;
      const transitionId = (
        operation.effect as { transition?: { targetId?: string } }
      ).transition?.targetId;
      const edge = machine?.transitions.find(
        (t) => t.transitionId === transitionId,
      );
      if (
        transitionId === rule.postStepId ||
        (rule.reverseStepId !== undefined &&
          transitionId === rule.reverseStepId) ||
        (posted !== undefined &&
          (edge?.fromState.targetId === posted ||
            edge?.toState.targetId === posted))
      )
        return rule.ruleId;
    }
  }
  return undefined;
}

export interface PostingRuleProblem {
  readonly ruleId: string;
  readonly reason: string;
}

/** Exact numbers a rule reads: precision at most 18 (whole minor units fit a
 * bigint) and at most 4 decimals. */
const RULE_AMOUNT = { precision: 18, scale: 4 } as const;

export function postingRulesOf(
  revision: VersionedNormalizedApplicationPackage,
): readonly PostingRuleDeclaration[] {
  if (revision.languageVersion !== 'v6') return [];
  return (
    (revision as Pkg & { postingRules?: readonly PostingRuleDeclaration[] })
      .postingRules ?? []
  );
}

export function hasPostingRules(definition: unknown): boolean {
  return (
    typeof definition === 'object' &&
    definition !== null &&
    Array.isArray((definition as { postingRules?: unknown }).postingRules) &&
    (definition as { postingRules: unknown[] }).postingRules.length > 0
  );
}

/**
 * The balance proof. Each leg's amount is a term: a header field, or a line
 * field (a per-line leg and a line sum of the same field are the same total).
 * Without a `balance` leg the rule balances for every input exactly when, for
 * every term, the debit legs and the credit legs read it equally often. With
 * one it balances by construction (it posts what the others leave; a negative
 * remainder refuses at posting, owner ruling 3).
 */
export function postingRuleBalances(legs: readonly PostingRuleLeg[]): boolean {
  if (legs.some((leg) => leg.amount.kind === 'balance')) return true;
  const net = new Map<string, number>();
  for (const leg of legs) {
    const amount = leg.amount;
    if (amount.kind === 'balance') continue;
    const term =
      amount.kind === 'lineSum' || leg.scope === 'line'
        ? 'line:' + amount.fieldId
        : 'header:' + amount.fieldId;
    net.set(term, (net.get(term) ?? 0) + (leg.side === 'debit' ? 1 : -1));
  }
  return [...net.values()].every((count) => count === 0);
}

interface CustomerLinkShape {
  readonly entityId: string;
  readonly purpose: {
    readonly kind: string;
    readonly approveOperationId?: string;
    readonly declineOperationId?: string;
  };
}

type Machine = Pkg['stateMachines'][number];
type Transition = Machine['transitions'][number];

/** The one active lifecycle of a type, or nothing. */
function machineOf(pkg: Pkg, type: string): Machine | undefined {
  const machines = pkg.stateMachines.filter(
    (m) => m.entity.targetId === type && m.lifecycle === 'active',
  );
  return machines.length === 1 ? machines[0] : undefined;
}

/**
 * A named step a rule may post on: a transition of the type's one lifecycle
 * that a generic, active transition operation performs (the press that calls
 * the posting kernel), and not one an open item's core moves.
 */
function genericStep(
  pkg: Pkg & {
    openItems?:
      | readonly {
          entityId: string;
          issue: { transitionId: string };
          void?: { transitionId: string } | undefined;
        }[]
      | undefined;
  },
  type: string,
  stepId: string,
): Transition | undefined {
  const machine = machineOf(pkg, type);
  const step = machine?.transitions.find((t) => t.transitionId === stepId);
  if (!step) return undefined;
  const performed = pkg.operations.some(
    (op) =>
      op.lifecycle === 'active' &&
      op.effect.kind === 'transitionStateEffect' &&
      (op.effect as { transition?: { targetId?: string } }).transition
        ?.targetId === stepId,
  );
  const core = pkg.openItems?.some(
    (item) =>
      item.entityId === type &&
      (item.issue.transitionId === stepId ||
        item.void?.transitionId === stepId),
  );
  // Review L4: a capability operation's state writer moves records without
  // the posting kernel, so a step whose edge a capability declares it moves
  // never carries a rule.
  const moved = pkg.operations.some(
    (op) =>
      op.lifecycle !== 'retired' &&
      op.effect.kind === 'registeredCapabilityEffect' &&
      (
        (op.effect as { transitions?: readonly { targetId?: string }[] })
          .transitions ?? []
      ).some((declared) => {
        const edge = machine?.transitions.find(
          (t) => t.transitionId === declared.targetId,
        );
        return (
          declared.targetId === stepId ||
          (edge !== undefined &&
            edge.fromState.targetId === step.fromState.targetId &&
            edge.toState.targetId === step.toState.targetId)
        );
      }),
  );
  return performed && !core && !moved ? step : undefined;
}

/**
 * Refuses (naming the rule and the reason) any posting rule that is not
 * provably safe: see the module comment. Run by the compiler beside the
 * document-posting admission, with the same storage context.
 */
export function postingRuleProblem(
  revision: VersionedNormalizedApplicationPackage,
  context: PostingRuleContext,
): PostingRuleProblem | undefined {
  const rules = postingRulesOf(revision);
  if (rules.length === 0) return undefined;
  const pkg = revision as Pkg & {
    costObjects?: readonly { entityId: string }[] | undefined;
    ledgerDimensions?:
      readonly { entityId: string; dimensionId: string }[] | undefined;
  };
  const fields = new Map<string, Field>(pkg.fields.map((f) => [f.fieldId, f]));
  const relation = (id: string | undefined) =>
    id === undefined
      ? undefined
      : pkg.relations.find(
          (r) => r.relationId === id && r.lifecycle === 'active',
        );
  const fieldOf = (entityId: string | undefined, id: string) => {
    const field = fields.get(id);
    return field &&
      field.lifecycle === 'active' &&
      field.entity.targetId === entityId
      ? field
      : undefined;
  };
  const amountField = (entityId: string | undefined, id: string) => {
    const type = fieldOf(entityId, id)?.fieldType as
      { kind?: string; precision?: number; scale?: number } | undefined;
    return (
      type?.kind === 'exactDecimalFieldType' &&
      typeof type.scale === 'number' &&
      typeof type.precision === 'number' &&
      type.scale <= RULE_AMOUNT.scale &&
      type.precision <= RULE_AMOUNT.precision
    );
  };
  const seenRules = new Set<string>();
  const seenTypes = new Set<string>();
  for (const rule of rules) {
    const refuse = (reason: string): PostingRuleProblem => ({
      ruleId: rule.ruleId,
      reason: 'postingRule.' + reason,
    });
    if (seenRules.has(rule.ruleId)) return refuse('duplicateRule');
    seenRules.add(rule.ruleId);
    // Slice 1: one rule per type (added rules with disjoint conditions are
    // ADR-0093 follow-ups; a replacement keeps the ID with a new version).
    if (seenTypes.has(rule.sourceTypeId)) return refuse('oneRulePerType');
    seenTypes.add(rule.sourceTypeId);
    const type = rule.sourceTypeId;
    // A document-posting engine owns all posting of its header type. An open
    // item type keeps its open-item posting: the rule posts other steps.
    if (
      pkg.operations.some(
        (op) =>
          (op as { documentPosting?: { header?: { entity?: string } } })
            .documentPosting?.header?.entity === type,
      )
    )
      return refuse('postedElsewhere');
    if (
      !pkg.entities.some(
        (e) => e.entityId === type && e.lifecycle === 'active',
      ) ||
      !context.companyOwnedEntity(type)
    )
      return refuse('source');
    let lineEntityId: string | undefined;
    if (rule.lineRelationId !== undefined) {
      const lines = relation(rule.lineRelationId);
      if (
        !lines ||
        lines.ownership !== 'parentScopedChild' ||
        lines.required !== true ||
        lines.targetEntity.targetId !== type ||
        lines.sourceEntity.targetId === type ||
        !context.companyScopedRelation(lines.relationId)
      )
        return refuse('lines');
      lineEntityId = lines.sourceEntity.targetId;
    }
    // Owner ruling 4: posting is per named step. Both steps are generic
    // transitions of the type's one lifecycle, and they differ.
    if (!genericStep(pkg, type, rule.postStepId)) return refuse('step');
    if (
      rule.reverseStepId !== undefined &&
      (rule.reverseStepId === rule.postStepId ||
        !genericStep(pkg, type, rule.reverseStepId))
    )
      return refuse('reverseStep');
    // Orchestrator ruling 2: only the reverse step takes a posted record out
    // of its posted state, and a capability's state writer never meets the
    // kernel's guard, so no capability may declare a move out of that state.
    const posted = machineOf(pkg, type)?.transitions.find(
      (t) => t.transitionId === rule.postStepId,
    )?.toState.targetId;
    // Orchestrator ruling (third round): the posted-record lock starts when a
    // record passes its post step, so no record may be created standing in
    // the posted state (it would be locked without having taken the step).
    if (posted === machineOf(pkg, type)?.initialState.targetId)
      return refuse('postedInitial');
    // Orchestrator ruling 1 (fourth round): a platform engine that moves the
    // type's machine by its own writer (sales order, purchase order,
    // bookkeeping draft) never meets the kernel, so its types take no rule.
    const machineId = machineOf(pkg, type)?.machineId;
    if (machineId !== undefined && context.kernelMovedMachine(machineId))
      return refuse('kernelMoved');
    // Orchestrator ruling 1 (fourth round): nor may a customer's decision
    // (migration 0127) take its post or reverse step or touch its posted state.
    if (
      (
        (pkg as { customerLinks?: readonly CustomerLinkShape[] })
          .customerLinks ?? []
      ).some(
        (link) =>
          link.entityId === type &&
          link.purpose.kind === 'decide' &&
          customerDecisionBypassesRule(pkg, type, [
            link.purpose.approveOperationId ?? '',
            link.purpose.declineOperationId ?? '',
          ]) === rule.ruleId,
      )
    )
      return refuse('customerDecision');
    // POSTING-RULES-2 (review H1): nor may a linked step, which runs B's move
    // without the posting kernel.
    if (linkedStepBypassesRule(pkg) === rule.ruleId)
      return refuse('linkedStep');
    if (
      pkg.operations.some(
        (op) =>
          op.lifecycle !== 'retired' &&
          op.effect.kind === 'registeredCapabilityEffect' &&
          (
            (op.effect as { transitions?: readonly { targetId?: string }[] })
              .transitions ?? []
          ).some(
            (declared) =>
              machineOf(pkg, type)?.transitions.find(
                (t) => t.transitionId === declared.targetId,
              )?.fromState.targetId === posted,
          ),
      )
    )
      return refuse('capabilityLeavesPosted');
    const date = fieldOf(type, rule.dateFieldId);
    if (
      date?.fieldType.kind !== 'dateFieldType' ||
      date.presence !== 'required'
    )
      return refuse('date');
    const currency = fieldOf(type, rule.currencyFieldId);
    const currencyType = currency?.fieldType as
      { kind?: string; maximumLength?: number } | undefined;
    if (
      !currency ||
      currencyType?.kind !== 'textFieldType' ||
      currencyType.maximumLength !== 3 ||
      currency.collation !== 'binary' ||
      currency.presence !== 'required'
    )
      return refuse('currency');
    const legIds = new Set<string>();
    let balanceLegs = 0;
    for (const leg of rule.legs) {
      const fail = (reason: string) => refuse(reason + ':' + leg.legId);
      if (legIds.has(leg.legId)) return fail('duplicateLeg');
      legIds.add(leg.legId);
      const core = POSTING_RULE_ROLES[leg.roleId];
      if (!core) return fail('role');
      const owner = leg.scope === 'line' ? lineEntityId : type;
      if (owner === undefined) return fail('lines');
      const amount = leg.amount;
      if (amount.kind === 'balance') {
        balanceLegs += 1;
        if (leg.scope !== 'header') return fail('balanceScope');
      } else if (amount.kind === 'lineSum') {
        if (
          leg.scope !== 'header' ||
          !amountField(lineEntityId, amount.fieldId)
        )
          return fail('amount');
      } else if (!amountField(owner, amount.fieldId)) return fail('amount');
      if (leg.dimensionRelationId !== undefined) {
        if (!dimensionOf(pkg, leg, owner, context)) return fail('dimension');
        if (core.roleClass !== 'income' && core.roleClass !== 'expense')
          return fail('dimension');
      }
    }
    if (balanceLegs > 1) return refuse('balanceLegs');
    if (
      !rule.legs.some((leg) => leg.side === 'debit') ||
      !rule.legs.some((leg) => leg.side === 'credit')
    )
      return refuse('sides');
    if (!postingRuleBalances(rule.legs)) return refuse('unbalanced');
  }
  return undefined;
}

/**
 * The ledger dimension a leg's link names: a cost object type or a declared
 * kind. The link is a stored, required-or-optional to-one reference from the
 * leg's record. A company-owned target must be reached through a relation
 * whose key carries the company on both ends (review D3); a tenant-shared
 * target only as a declared ledger dimension kind (as `ledgerDimensions`
 * already allows). The kernel re-reads every member in the entry company.
 */
function dimensionOf(
  pkg: Pkg & {
    costObjects?: readonly { entityId: string }[] | undefined;
    ledgerDimensions?:
      readonly { entityId: string; dimensionId: string }[] | undefined;
  },
  leg: PostingRuleLeg,
  owner: string,
  context: PostingRuleContext | undefined,
): { dimensionId: string; entityId: string; relationId: string } | undefined {
  const link = pkg.relations.find(
    (r) => r.relationId === leg.dimensionRelationId && r.lifecycle === 'active',
  );
  if (
    !link ||
    link.sourceEntity.targetId !== owner ||
    link.cardinality !== 'manyToOne' ||
    link.ownership !== 'reference' ||
    (context && !context.storedLink(link))
  )
    return undefined;
  const target = link.targetEntity.targetId;
  const costObject = pkg.costObjects?.some((c) => c.entityId === target);
  const kind = pkg.ledgerDimensions?.find((d) => d.entityId === target);
  if (!costObject && !kind) return undefined;
  if (context) {
    const owned = context.companyOwnedEntity(target);
    if (owned && !context.companyScopedRelation(link.relationId))
      return undefined;
    if (!owned && (costObject || !kind)) return undefined;
  }
  return {
    dimensionId: costObject ? 'costObject' : kind!.dimensionId,
    entityId: target,
    relationId: link.relationId,
  };
}

// --------------------------------------------------------------- catalog

export interface PostingRuleCatalogStep {
  readonly transitionId: string;
  readonly fromStateId: string;
  readonly toStateId: string;
}

export interface PostingRuleCatalogEntry {
  readonly ruleId: string;
  readonly version: number;
  readonly sourceTypeId: string;
  readonly retired: boolean;
  /** Left out: a rule of before RULE-ACCOUNT-1, which is still. */
  readonly switchedOn?: 'made' | 'later';
  readonly stateFieldId: string;
  readonly post: PostingRuleCatalogStep;
  readonly reverse: PostingRuleCatalogStep | null;
  readonly dateFieldId: string;
  readonly currencyFieldId: string;
  readonly lines: {
    readonly relationId: string;
    readonly entityId: string;
  } | null;
  readonly legs: readonly {
    readonly legId: string;
    readonly side: 'D' | 'C';
    readonly roleId: string;
    readonly scope: 'header' | 'line';
    readonly amount:
      | { readonly kind: 'field' | 'lineSum'; readonly fieldId: string }
      | { readonly kind: 'balance' };
    readonly dimension: {
      readonly dimensionId: string;
      readonly entityId: string;
      readonly relationId: string;
    } | null;
  }[];
}

/**
 * The query-catalog member the posting kernel reads (migration 0210): every
 * rule with its compiled steps (from and to states), its state field, its
 * line table and its legs, sides as the journal states them. Admission
 * re-derives it from the definition and refuses a release whose catalog
 * differs; a release with rules needs `POSTING_RULE_QUERY_READER`.
 */
export function postingRuleCatalog(
  revision: VersionedNormalizedApplicationPackage,
): { readonly rules: readonly PostingRuleCatalogEntry[] } | undefined {
  const rules = postingRulesOf(revision);
  if (rules.length === 0) return undefined;
  const pkg = revision as Pkg;
  const stepOf = (type: string, id: string | undefined) => {
    if (id === undefined) return null;
    const step = machineOf(pkg, type)?.transitions.find(
      (t) => t.transitionId === id,
    );
    return step
      ? {
          transitionId: id,
          fromStateId: step.fromState.targetId,
          toStateId: step.toState.targetId,
        }
      : null;
  };
  return {
    rules: rules.map((rule) => {
      const machine = machineOf(pkg, rule.sourceTypeId);
      const lines =
        rule.lineRelationId === undefined
          ? undefined
          : pkg.relations.find((r) => r.relationId === rule.lineRelationId);
      return {
        ruleId: rule.ruleId,
        version: rule.version,
        sourceTypeId: rule.sourceTypeId,
        retired: rule.retired === true,
        ...(rule.switchedOn && { switchedOn: rule.switchedOn }),
        stateFieldId: machine?.stateField.fieldId ?? '',
        post: stepOf(rule.sourceTypeId, rule.postStepId) ?? {
          transitionId: rule.postStepId,
          fromStateId: '',
          toStateId: '',
        },
        reverse: stepOf(rule.sourceTypeId, rule.reverseStepId),
        dateFieldId: rule.dateFieldId,
        currencyFieldId: rule.currencyFieldId,
        lines: lines
          ? {
              relationId: lines.relationId,
              entityId: lines.sourceEntity.targetId,
            }
          : null,
        legs: rule.legs.map((leg) => ({
          legId: leg.legId,
          side: leg.side === 'debit' ? ('D' as const) : ('C' as const),
          roleId: leg.roleId,
          scope: leg.scope,
          amount: { ...leg.amount },
          dimension:
            leg.dimensionRelationId === undefined
              ? null
              : (dimensionOf(
                  pkg,
                  leg,
                  leg.scope === 'line'
                    ? (lines?.sourceEntity.targetId ?? '')
                    : rule.sourceTypeId,
                  undefined,
                ) ?? null),
        })),
      };
    }),
  };
}

// ---------------------------------------------------------------- run time

/** A to-one link value; `dimensionId` names the ledger kind of a dimension link. */
type Link = {
  entityId: string;
  recordId: string;
  dimensionId?: string;
} | null;

/** One document version, read under the posting lock (values as stored). */
export interface PostingDocumentSnapshot {
  readonly sourceTypeId: string;
  readonly recordId: string;
  readonly companyId: string;
  /** The header revision the step wrote. */
  readonly revision: number;
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly currency: string;
  /** Header exact numbers by field ID, as stored decimal text. */
  readonly values: Readonly<Record<string, string | null>>;
  /** Header to-one links by relation ID. */
  readonly links: Readonly<Record<string, Link>>;
  readonly lines: readonly {
    readonly lineId: string;
    readonly values: Readonly<Record<string, string | null>>;
    readonly links: Readonly<Record<string, Link>>;
  }[];
}

/** A company's explicit account designation: a role mapped to an account. */
export interface AccountDesignation {
  readonly companyId: string;
  readonly roleId: string;
  readonly accountId: string;
  readonly accountCode: string;
  /** The company that owns the account row. */
  readonly accountCompanyId: string;
  readonly active: boolean;
}

export interface PostingBooks {
  readonly companyId: string;
  readonly booksStart: string | null;
  readonly closedThrough: string | null;
  /** The company's business day now (YYYY-MM-DD). */
  readonly today: string;
  /** Minor units per known currency (the ledger's currency table). */
  readonly minorUnits: Readonly<Record<string, number>>;
  readonly designations: readonly AccountDesignation[];
  /** Every account by its own kind: where none is named, the only one in use
   * stands for it, and two are never chosen between. */
  readonly accounts?: readonly AccountDesignation[];
  /** The day a rule of before was switched on, by rule. */
  readonly rulesSince?: Readonly<Record<string, string>>;
}

export interface PostingEntryLine {
  readonly legId: string;
  /** The document line a per-line leg came from. */
  readonly lineId: string | null;
  readonly roleId: string;
  readonly accountId: string;
  readonly accountCode: string;
  readonly side: 'D' | 'C';
  /** Whole minor units of the entry currency, as decimal text (> 0). */
  readonly amountMinor: string;
  readonly dimension: {
    readonly dimensionId: string;
    readonly entityId: string;
    readonly recordId: string;
  } | null;
}

/** What the kernel is asked to admit: one balanced entry. */
export interface PostingEntryRequest {
  readonly companyId: string;
  readonly kind: 'posting';
  readonly reasonCode: 'postingRule.post' | 'postingRule.reverse';
  readonly date: string;
  readonly currency: string;
  readonly lines: readonly PostingEntryLine[];
  readonly provenance: {
    readonly sourceTypeId: string;
    readonly recordId: string;
    readonly sourceHeaderRevision: number;
    /** The rule's entry ordinal for this document (1, 2, ...). */
    readonly sourceLineSetVersion: number;
    readonly ruleId: string;
    readonly ruleVersion: number;
  };
  /**
   * Derived from WHAT is posted (review D2): company, document, rule, step,
   * the entry ordinal, date, currency and the digest of the planned lines.
   * A changed line or date gives a different key; the kernel's unique index
   * on (document, rule, ordinal) makes a raced duplicate collide.
   */
  readonly requestKey: string;
  /** Digest of exactly what the person confirms (preview). */
  readonly postingDigest: string;
}

/**
 * What the books hold for one document under one rule: how many entries the
 * rule wrote for it, and the posted entry not yet mirrored, if any.
 */
export interface HeldPosition {
  readonly entries: number;
  readonly posted: {
    readonly date: string;
    readonly currency: string;
    readonly lines: readonly PostingEntryLine[];
  } | null;
}

export type PostingPlan =
  | { readonly status: 'post'; readonly request: PostingEntryRequest }
  | { readonly status: 'nothing' }
  | { readonly status: 'refused'; readonly reason: string };

const DECIMAL = /^(-?)([0-9]{1,20})(?:\.([0-9]{1,18}))?$/u;
const DAY = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/u;

/** Exact decimal text to signed whole minor units; never rounds. */
export function toMinorUnits(text: string, minor: number): bigint | null {
  const match = DECIMAL.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  const kept = fraction.slice(0, minor).padEnd(minor, '0');
  if (/[^0]/u.test(fraction.slice(minor))) return null;
  const value = BigInt(whole! + kept);
  return sign === '-' ? -value : value;
}

const sha256 = (text: string) =>
  createHash('sha256').update(text, 'utf8').digest('hex');

/**
 * The line text the request key digests, one line per journal line in entry
 * order: role, account, side, minor units and the dimension member. The
 * kernel (`platform.posting_rule_step`) builds the same text.
 */
export function postingLinesText(lines: readonly PostingEntryLine[]): string {
  return lines
    .map((line) =>
      [
        line.roleId,
        line.accountId,
        line.side,
        line.amountMinor,
        line.dimension
          ? `${line.dimension.dimensionId}:${line.dimension.entityId}:${line.dimension.recordId}`
          : '',
      ].join('|'),
    )
    .join('\n');
}

/** The request key; see `PostingEntryRequest.requestKey`. */
export function postingRequestKey(input: {
  readonly companyId: string;
  readonly sourceTypeId: string;
  readonly recordId: string;
  readonly ruleId: string;
  readonly ruleVersion: number;
  readonly step: 'post' | 'reverse';
  readonly ordinal: number;
  readonly date: string;
  readonly currency: string;
  readonly lines: readonly PostingEntryLine[];
}): string {
  return sha256(
    [
      input.companyId,
      input.sourceTypeId,
      input.recordId,
      input.ruleId,
      String(input.ruleVersion),
      input.step,
      String(input.ordinal),
      input.date,
      input.currency,
      sha256(postingLinesText(input.lines)),
    ].join('\n'),
  );
}

const sameLines = (
  left: readonly PostingEntryLine[],
  right: readonly PostingEntryLine[],
) => postingLinesText(left) === postingLinesText(right);

const signed = (line: PostingEntryLine) =>
  (line.side === 'D' ? 1n : -1n) * BigInt(line.amountMinor);

class Refusal extends Error {}

/**
 * Plans the entry the named step needs now under `rule`. See the module
 * comment; owner rulings 2 (a reversal is dated as the original and refused
 * while that period is closed) and 3 (negative amounts). A test twin of the
 * kernel's `platform.posting_rule_step`: nothing in the product calls it.
 */
export function planPostingRuleEntry(
  rule: PostingRuleDeclaration,
  document: PostingDocumentSnapshot,
  books: PostingBooks,
  held: HeldPosition,
  step: 'post' | 'reverse',
): PostingPlan {
  try {
    return plan(rule, document, books, held, step);
  } catch (error) {
    if (error instanceof Refusal)
      return { status: 'refused', reason: error.message };
    throw error;
  }
}

/** The legs of `rule` for `document`, in journal order (before any held). */
export function postingRuleLines(
  rule: PostingRuleDeclaration,
  document: PostingDocumentSnapshot,
  books: PostingBooks,
): PostingEntryLine[] {
  const refuse = (reason: string): never => {
    throw new Refusal('postingRule.' + reason);
  };
  const minor = books.minorUnits[document.currency];
  if (minor === undefined) refuse('unknownCurrency');
  const resolve = (roleId: string) => {
    // RULE-ACCOUNT-1: a rule of before books nothing until somebody switches it
    // on, and then nothing of an earlier day.
    const since =
      rule.switchedOn === 'later' ? books.rulesSince?.[rule.ruleId] : '';
    if (!rule.switchedOn || since === undefined) refuse('still');
    if (document.date < since!) refuse('beforeSwitchedOn');
    const its = (d: AccountDesignation) =>
      d.companyId === document.companyId && d.roleId === roleId;
    const named = books.designations.filter(its);
    const mapped = named.length
      ? named
      : (books.accounts ?? []).filter((a) => its(a) && a.active);
    if (mapped.length === 0) refuse('roleUnmapped:' + roleId);
    if (mapped.length > 1) refuse('roleAmbiguous:' + roleId);
    const account = mapped[0]!;
    if (account.accountCompanyId !== document.companyId)
      refuse('foreignAccount:' + roleId);
    if (!account.active) refuse('accountInactive:' + roleId);
    return account;
  };
  const amountOf = (text: string | null | undefined, where: string) => {
    if (text === null || text === undefined) refuse('amountMissing:' + where);
    if (!DECIMAL.test(text!)) refuse('amountInvalid:' + where);
    const value = toMinorUnits(text!, minor!);
    if (value === null) refuse('fractionalMinorUnit:' + where);
    // Owner ruling 3: a negative amount is refused, never flipped.
    if (value! < 0n) refuse('negativeAmount:' + where);
    return value!;
  };
  const lines: PostingEntryLine[] = [];
  let net = 0n;
  const push = (
    leg: PostingRuleLeg,
    lineId: string | null,
    value: bigint,
    links: Readonly<Record<string, Link>>,
  ) => {
    if (!POSTING_RULE_ROLES[leg.roleId]) refuse('role:' + leg.legId);
    net += leg.side === 'debit' ? value : -value;
    if (value === 0n) return;
    const account = resolve(leg.roleId);
    const member =
      leg.dimensionRelationId === undefined
        ? null
        : (links[leg.dimensionRelationId] ?? null);
    lines.push({
      legId: leg.legId,
      lineId,
      roleId: leg.roleId,
      accountId: account.accountId,
      accountCode: account.accountCode,
      side: leg.side === 'debit' ? 'D' : 'C',
      amountMinor: value.toString(),
      dimension: member
        ? {
            dimensionId: member.dimensionId ?? 'costObject',
            entityId: member.entityId,
            recordId: member.recordId,
          }
        : null,
    });
  };
  const ordered = [...document.lines].sort((a, b) =>
    a.lineId < b.lineId ? -1 : a.lineId > b.lineId ? 1 : 0,
  );
  for (const leg of rule.legs) {
    const amount = leg.amount;
    if (amount.kind === 'balance') continue;
    if (leg.scope === 'line') {
      for (const line of ordered)
        push(
          leg,
          line.lineId,
          amountOf(line.values[amount.fieldId], leg.legId + '@' + line.lineId),
          line.links,
        );
    } else if (amount.kind === 'lineSum') {
      let total = 0n;
      for (const line of ordered)
        total += amountOf(
          line.values[amount.fieldId],
          leg.legId + '@' + line.lineId,
        );
      push(leg, null, total, document.links);
    } else
      push(
        leg,
        null,
        amountOf(document.values[amount.fieldId], leg.legId),
        document.links,
      );
  }
  const balance = rule.legs.find((leg) => leg.amount.kind === 'balance');
  if (balance) {
    // What the other legs leave, on the balance leg's own side.
    const rest = balance.side === 'debit' ? -net : net;
    if (rest < 0n) refuse('negativeAmount:' + balance.legId);
    push(balance, null, rest, document.links);
  }
  if (net !== 0n) refuse('unbalanced');
  // Journal order: the rule's leg order with the balance leg last, then
  // document line (the kernel builds the same order).
  const order = (line: PostingEntryLine) =>
    line.legId === balance?.legId
      ? rule.legs.length
      : rule.legs.findIndex((leg) => leg.legId === line.legId);
  return lines.sort(
    (a, b) =>
      order(a) - order(b) ||
      ((a.lineId ?? '') < (b.lineId ?? '')
        ? -1
        : (a.lineId ?? '') > (b.lineId ?? '')
          ? 1
          : 0),
  );
}

function plan(
  rule: PostingRuleDeclaration,
  document: PostingDocumentSnapshot,
  books: PostingBooks,
  held: HeldPosition,
  step: 'post' | 'reverse',
): PostingPlan {
  const refuse = (reason: string): never => {
    throw new Refusal('postingRule.' + reason);
  };
  if (document.sourceTypeId !== rule.sourceTypeId) refuse('wrongType');
  if (books.companyId !== document.companyId) refuse('companyMismatch');
  if (!DAY.test(document.date) || !DAY.test(books.today)) refuse('date');
  let date: string;
  let currency: string;
  let lines: PostingEntryLine[];
  if (step === 'post') {
    // An ended rule's post step no longer posts (endPostingRule).
    if (rule.retired) return { status: 'nothing' };
    lines = postingRuleLines(rule, document, books);
    date = document.date;
    currency = document.currency;
    if (held.posted) {
      // Posted and not yet mirrored: the same content is a replay (nothing);
      // anything else must be reversed first, never silently left behind.
      if (held.posted.currency !== currency) refuse('currencyChanged');
      if (held.posted.date !== date) refuse('dateChanged');
      if (!sameLines(held.posted.lines, lines)) refuse('alreadyPosted');
      return { status: 'nothing' };
    }
    if (lines.length === 0) return { status: 'nothing' };
    if (date > books.today) refuse('forwardDate');
  } else {
    if (!held.posted) return { status: 'nothing' };
    // Owner ruling 2 (corrected by the orchestrator): the mirror is dated as
    // the original; refused while that period is closed; never moved.
    currency = held.posted.currency;
    date = held.posted.date;
    lines = held.posted.lines.map((line) => ({
      ...line,
      side: line.side === 'D' ? ('C' as const) : ('D' as const),
    }));
  }
  if (lines.reduce((sum, line) => sum + signed(line), 0n) !== 0n)
    refuse('unbalanced');
  // No upper bound: a document with many lines posts every one (the kernel has none).
  if (lines.length < 2) refuse('lineCount');
  if (books.booksStart === null) refuse('booksNotStarted');
  if (date < books.booksStart!) refuse('beforeBooksStart');
  if (books.closedThrough !== null && date <= books.closedThrough)
    refuse('closedPeriod');
  const ordinal = held.entries + 1;
  const requestKey = postingRequestKey({
    companyId: document.companyId,
    sourceTypeId: document.sourceTypeId,
    recordId: document.recordId,
    ruleId: rule.ruleId,
    ruleVersion: rule.version,
    step,
    ordinal,
    date,
    currency,
    lines,
  });
  return {
    status: 'post',
    request: {
      companyId: document.companyId,
      kind: 'posting',
      reasonCode: step === 'post' ? 'postingRule.post' : 'postingRule.reverse',
      date,
      currency,
      lines,
      provenance: {
        sourceTypeId: document.sourceTypeId,
        recordId: document.recordId,
        sourceHeaderRevision: document.revision,
        sourceLineSetVersion: ordinal,
        ruleId: rule.ruleId,
        ruleVersion: rule.version,
      },
      requestKey,
      postingDigest: sha256(
        JSON.stringify([requestKey, date, currency, lines]),
      ),
    },
  };
}

/** What is held after the kernel admits `request` (the books afterwards). */
export function holdPosted(
  held: HeldPosition,
  request: PostingEntryRequest,
): HeldPosition {
  return {
    entries: held.entries + 1,
    posted:
      request.reasonCode === 'postingRule.post'
        ? {
            date: request.date,
            currency: request.currency,
            lines: request.lines,
          }
        : null,
  };
}

export const NOTHING_HELD: HeldPosition = Object.freeze({
  entries: 0,
  posted: null,
});

const roleName = (roleId: string) => {
  const name = roleId.split('.').at(-1)!.replaceAll('_', ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
};

/** Owner ruling 1: the sentence every preview shows for a cash or bank role. */
export function postingRuleCashNotice(
  roleIds: readonly string[],
): string | null {
  const cash = [...new Set(roleIds)].filter(
    (id) => POSTING_RULE_ROLES[id]?.cash,
  );
  return cash.length === 0
    ? null
    : 'This posting moves money in ' +
        cash.map(roleName).join(' and ') +
        ' outside the payment path.';
}

export interface PostingPreviewRow {
  readonly accountCode: string;
  readonly role: string;
  readonly debit: string;
  readonly credit: string;
  readonly dimension: string | null;
}

/** The journal the person confirms before the post (amounts in currency units). */
export function postingRulePreview(
  request: PostingEntryRequest,
  minor: number,
): {
  readonly date: string;
  readonly currency: string;
  readonly rows: readonly PostingPreviewRow[];
  readonly totalDebit: string;
  readonly totalCredit: string;
  readonly cashNotice: string | null;
  readonly postingDigest: string;
} {
  const money = (value: bigint) => minorText(value, minor);
  let debit = 0n;
  let credit = 0n;
  const rows = request.lines.map((line) => {
    const amount = BigInt(line.amountMinor);
    if (line.side === 'D') debit += amount;
    else credit += amount;
    return {
      accountCode: line.accountCode,
      role: roleName(line.roleId),
      debit: line.side === 'D' ? money(amount) : '',
      credit: line.side === 'C' ? money(amount) : '',
      dimension: line.dimension?.recordId ?? null,
    };
  });
  return {
    date: request.date,
    currency: request.currency,
    rows,
    totalDebit: money(debit),
    totalCredit: money(credit),
    cashNotice: postingRuleCashNotice(request.lines.map((l) => l.roleId)),
    postingDigest: request.postingDigest,
  };
}

/** A rule as the approver reads it on the review card, one row per leg. */
export function postingRuleLegRows(
  legs: readonly PostingRuleLeg[],
  label: (id: string) => string = (id) => id,
): {
  readonly rows: readonly {
    readonly side: 'Debit' | 'Credit';
    readonly role: string;
    readonly amount: string;
    readonly perLine: boolean;
  }[];
  readonly cashNotice: string | null;
} {
  return {
    rows: legs.map((leg) => ({
      side: leg.side === 'debit' ? 'Debit' : 'Credit',
      role: roleName(leg.roleId),
      amount:
        leg.amount.kind === 'balance'
          ? 'what the other lines leave'
          : leg.amount.kind === 'lineSum'
            ? 'total of ' + label(leg.amount.fieldId) + ' on the lines'
            : (leg.scope === 'line' ? 'each line: ' : '') +
              label(leg.amount.fieldId),
      perLine: leg.scope === 'line',
    })),
    cashNotice: postingRuleCashNotice(legs.map((leg) => leg.roleId)),
  };
}

/**
 * BATCH-249C (review R3): the one sentence an owner reads wherever a rule
 * would replace one in force or ended. Records the earlier rule posted stand
 * where its post step left them and only its reverse step takes them back,
 * so a new rule keeps both steps (steps given by label). The fuller freedom
 * is filed as POSTING-RULE-STEPS-1.
 */
export function postingRuleKeepsStepsSentence(
  postStep: string,
  reverseStep: string | undefined,
): string {
  return `A new rule keeps the step that posts (“${postStep}”) and ${
    reverseStep === undefined
      ? 'no step that reverses'
      : `the step that reverses (“${reverseStep}”)`
  }, as the rule before it: records that rule posted stay where its step left them until its reverse step. Accounts, amounts, dates and dimensions may change.`;
}

/**
 * POSTING-RULES-3: the rule in one plain sentence, the same words on the
 * Customize form's preview and on the review card ("On Forfeit: debit Other
 * current liability, credit Other income, both the Kept amount. Restore
 * writes the exact opposite."). `label` turns a field or link ID into its
 * label; the steps are given by label.
 */
export function postingRuleSentence(
  rule: {
    readonly postStep: string;
    readonly reverseStep?: string | undefined;
    readonly legs: readonly PostingRuleLeg[];
  },
  label: (id: string) => string = (id) => id,
): string {
  const amountOf = (leg: PostingRuleLeg) =>
    leg.amount.kind === 'balance'
      ? 'what the other lines leave'
      : leg.amount.kind === 'lineSum'
        ? `the total of ${label(leg.amount.fieldId)} on the lines`
        : leg.scope === 'line'
          ? `each line's ${label(leg.amount.fieldId)}`
          : `the ${label(leg.amount.fieldId)} amount`;
  const roleOf = (leg: PostingRuleLeg) =>
    `${leg.side} ${roleName(leg.roleId)}` +
    (leg.dimensionRelationId === undefined
      ? ''
      : ` (cost dimension: ${label(leg.dimensionRelationId)})`);
  const amounts = new Set(rule.legs.map(amountOf));
  const shared = amounts.size === 1 && rule.legs.length > 1;
  const legs = shared
    ? `${rule.legs.map(roleOf).join(', ')}, ${rule.legs.length === 2 ? 'both' : 'all'} ${[...amounts][0]!}`
    : rule.legs.map((leg) => `${roleOf(leg)} ${amountOf(leg)}`).join(', ');
  return `On ${rule.postStep}: ${legs}. ${
    rule.reverseStep === undefined
      ? 'No step reverses it.'
      : `${rule.reverseStep} writes the exact opposite.`
  }`;
}

/** RULE-ACCOUNT-1: where each line of a rule goes, said to whoever makes or approves it. */
export const postingRuleAccountsSentence = (): string =>
  `Each line goes to the account that somebody named for its role with ${buttonNamed('nameAccount')}, or else to the only one in use. With two in use and none named the step is refused, and nothing is booked.`;
/** Of a rule that stood in a design before that, on its own page. */
export const POSTING_RULE_STILL_QUESTION =
  'This rule has never booked. Switch it on?';
/** What the yes to it means, for who gives it and for who approves it. */
export const POSTING_RULE_SWITCHES_ON_SENTENCE =
  'Until now this rule has never booked. It starts on the day this change goes live: it books records dated that day or later. It never books a record with an earlier date; the step of such a record stays refused.';
