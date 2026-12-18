import { createHash } from 'node:crypto';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';
import type {
  PostingRuleDeclaration,
  PostingRuleLeg,
} from './posting-rule-schema.js';

/**
 * POSTING-RULES-1: universal accounting rules for owner-built documents
 * (ADR-0093 §2). Three platform-owned steps, none of which names a module,
 * an industry or an account:
 *
 * 1. `postingRuleProblem` (compile): every role is a core role a rule may
 *    post, every amount a stored exact number of the document or its own
 *    lines, and the rule balances for EVERY input: per amount term the debit
 *    and credit multiplicities are equal, or one `balance` leg takes what the
 *    others leave. A rule that cannot be proved balanced is refused.
 * 2. `planPostingRuleEntry` (run time): the desired position of a document is
 *    its legs while it is in a posted state, otherwise nothing; the request is
 *    the DIFFERENCE from what the books already hold for it, so a replay
 *    plans nothing and leaving the posted states plans the exact mirror. It
 *    refuses an unbalanced result, a role the company has not mapped, an
 *    account of another company, an inactive account, a fraction of a minor
 *    unit and a closed date. It writes nothing: the posting kernel admits the
 *    request (the ledger writer stays the only writer of journal rows).
 * 3. `postingRulePreview`: the journal the person confirms, from the request.
 */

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
  readonly subledger?: 'customer' | 'supplier';
}

const role = (name: string) => `northstar.ledger:role.${name}`;

/**
 * ADR-0093 §3 core roles a rule may post. Left out on purpose: the
 * stock-designated roles (inventory asset, cost of sales: only the stock
 * books writer may touch them, under an origin claim), tax roles (they need a
 * tax-component qualifier the tax lane assesses) and the opening balance
 * (opening entries only).
 */
export const POSTING_RULE_ROLES: Readonly<Record<string, CoreRole>> =
  Object.freeze(
    Object.fromEntries(
      (
        [
          ['cash', 'asset'],
          ['undeposited_funds', 'asset'],
          ['receivable', 'asset', 'customer'],
          ['prepaid_expense', 'asset'],
          ['fixed_asset', 'asset'],
          ['other_current_asset', 'asset'],
          ['supplier_prepayments', 'asset', 'supplier'],
          ['supplier_credit', 'asset', 'supplier'],
          ['currency_clearing', 'asset'],
          ['payable', 'liability', 'supplier'],
          ['deferred_revenue', 'liability'],
          ['customer_deposits', 'liability', 'customer'],
          ['customer_credit', 'liability', 'customer'],
          ['accrued_liability', 'liability'],
          ['other_current_liability', 'liability'],
          ['loan', 'liability'],
          ['owner_equity', 'equity'],
          ['retained_earnings', 'equity'],
          ['revenue', 'income'],
          ['other_income', 'income'],
          ['discounts_given', 'income'],
          ['expense', 'expense'],
          ['other_expense', 'expense'],
          ['bank_fees', 'expense'],
          ['rounding_difference', 'expense'],
        ] as const
      ).map(([name, roleClass, subledger]) => [
        role(name),
        Object.freeze(subledger ? { roleClass, subledger } : { roleClass }),
      ]),
    ),
  );

/**
 * The compiler's refusal of a PROVED rule until the ledger admits rule
 * postings (POSTING-RULES-1 slice 2: the kernel admission, its reader rung
 * and the poster). A release that declared a rule the runtime ignores would
 * silently leave documents unposted.
 */
export const POSTING_RULE_ADMISSION_PENDING =
  'postingRule.kernelAdmissionPending' as const;

/** What the compiler knows about storage (the document-posting context). */
export interface PostingRuleContext {
  readonly companyOwnedEntity: (entityId: string) => boolean;
  /** The relation's foreign key carries the company on both ends. */
  readonly companyScopedRelation: (relationId: string) => boolean;
  /** The relation is stored as declared (column, ownership, nullability). */
  readonly storedLink: (relation: Relation) => boolean;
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
 * one it balances by construction (it posts what the others leave, on the
 * opposite side when negative).
 */
export function postingRuleBalances(
  legs: readonly PostingRuleLeg[],
): boolean {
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
    openItems?: readonly { entityId: string }[];
    openItemPostings?: readonly { openItemEntityId: string }[];
    costObjects?: readonly { entityId: string }[];
    ledgerDimensions?: readonly { entityId: string }[];
  };
  const fields = new Map<string, Field>(pkg.fields.map((f) => [f.fieldId, f]));
  const relation = (id: string | undefined) =>
    id === undefined
      ? undefined
      : pkg.relations.find((r) => r.relationId === id && r.lifecycle === 'active');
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
      | { kind?: string; precision?: number; scale?: number }
      | undefined;
    return (
      type?.kind === 'exactDecimalFieldType' &&
      typeof type.scale === 'number' &&
      typeof type.precision === 'number' &&
      type.scale <= RULE_AMOUNT.scale &&
      type.precision <= RULE_AMOUNT.precision
    );
  };
  const dimensionTargets = new Set([
    ...(pkg.costObjects ?? []).map((c) => c.entityId),
    ...(pkg.ledgerDimensions ?? []).map((d) => d.entityId),
  ]);
  const seenRules = new Set<string>();
  const seenTypes = new Set<string>();
  for (const rule of rules) {
    const refuse = (reason: string): PostingRuleProblem => ({
      ruleId: rule.ruleId,
      reason: 'postingRule.' + reason,
    });
    if (seenRules.has(rule.ruleId)) return refuse('duplicateRule');
    seenRules.add(rule.ruleId);
    // Slice 1: one rule per type (added rules with disjoint conditions and
    // successors are ADR-0093 follow-ups).
    if (seenTypes.has(rule.sourceTypeId)) return refuse('oneRulePerType');
    seenTypes.add(rule.sourceTypeId);
    const type = rule.sourceTypeId;
    if (
      pkg.openItems?.some((i) => i.entityId === type) ||
      pkg.openItemPostings?.some((p) => p.openItemEntityId === type) ||
      pkg.operations.some(
        (op) =>
          (op as { documentPosting?: { header?: { entity?: string } } })
            .documentPosting?.header?.entity === type,
      )
    )
      return refuse('postedElsewhere');
    if (
      !pkg.entities.some((e) => e.entityId === type && e.lifecycle === 'active') ||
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
    // The posted states belong to the one lifecycle of the type.
    const machines = pkg.stateMachines.filter(
      (m) => m.entity.targetId === type,
    );
    const states = new Set<string>(
      machines.length === 1 ? machines[0]!.states.map((x) => x.stateId) : [],
    );
    if (
      new Set(rule.postedStates).size !== rule.postedStates.length ||
      rule.postedStates.some((s) => !states.has(s))
    )
      return refuse('state');
    const date = fieldOf(type, rule.dateFieldId);
    if (date?.fieldType.kind !== 'dateFieldType' || date.presence !== 'required')
      return refuse('date');
    const currency = fieldOf(type, rule.currencyFieldId);
    const currencyType = currency?.fieldType as
      | { kind?: string; maximumLength?: number }
      | undefined;
    if (
      !currency ||
      currencyType?.kind !== 'textFieldType' ||
      currencyType.maximumLength !== 3 ||
      currency.collation !== 'binary' ||
      currency.presence !== 'required'
    )
      return refuse('currency');
    if (rule.partyRelationId !== undefined) {
      const party = relation(rule.partyRelationId);
      if (
        !party ||
        party.sourceEntity.targetId !== type ||
        party.cardinality !== 'manyToOne' ||
        party.ownership !== 'reference' ||
        party.required !== true ||
        !context.storedLink(party)
      )
        return refuse('party');
    }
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
        if (leg.scope !== 'header' || !amountField(lineEntityId, amount.fieldId))
          return fail('amount');
      } else if (!amountField(owner, amount.fieldId)) return fail('amount');
      // A subledger role posts only with the document's party, so its owner
      // records the open item; no other role carries one.
      if ((core.subledger !== undefined) !== (leg.openItem === true))
        return fail('openItem');
      if (
        leg.openItem &&
        (leg.scope !== 'header' || rule.partyRelationId === undefined)
      )
        return fail('openItem');
      if (leg.dimensionRelationId !== undefined) {
        const link = relation(leg.dimensionRelationId);
        if (
          (core.roleClass !== 'income' && core.roleClass !== 'expense') ||
          !link ||
          link.sourceEntity.targetId !== owner ||
          link.cardinality !== 'manyToOne' ||
          link.ownership !== 'reference' ||
          !context.storedLink(link) ||
          !dimensionTargets.has(link.targetEntity.targetId)
        )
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

// ---------------------------------------------------------------- run time

/** One document version, read under the posting lock (values as stored). */
export interface PostingDocumentSnapshot {
  readonly sourceTypeId: string;
  readonly recordId: string;
  readonly companyId: string;
  /** The source version the posting reads (the header revision). */
  readonly revision: number;
  /** The lifecycle state ID the document is in. */
  readonly state: string;
  /** YYYY-MM-DD. */
  readonly date: string;
  readonly currency: string;
  /** Header exact numbers by field ID, as stored decimal text. */
  readonly values: Readonly<Record<string, string | null>>;
  /** Header to-one links by relation ID. */
  readonly links: Readonly<
    Record<string, { entityId: string; recordId: string } | null>
  >;
  readonly lines: readonly {
    readonly lineId: string;
    readonly values: Readonly<Record<string, string | null>>;
    readonly links: Readonly<
      Record<string, { entityId: string; recordId: string } | null>
    >;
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
  /** Minor units per known currency (the ledger's currency table). */
  readonly minorUnits: Readonly<Record<string, number>>;
  readonly designations: readonly AccountDesignation[];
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
  readonly party: { entityId: string; recordId: string } | null;
  readonly subledger: 'customer' | 'supplier' | null;
  readonly dimension: { entityId: string; recordId: string } | null;
}

/** What the kernel is asked to admit: one balanced entry. */
export interface PostingEntryRequest {
  readonly companyId: string;
  readonly kind: 'posting';
  readonly date: string;
  readonly currency: string;
  readonly lines: readonly PostingEntryLine[];
  readonly provenance: {
    readonly sourceTypeId: string;
    readonly recordId: string;
    readonly sourceVersion: number;
    readonly ruleId: string;
    readonly ruleVersion: number;
  };
  /** One key per (document version, rule version): the kernel's backstop. */
  readonly requestKey: string;
  /** Digest of exactly what the person confirms (preview). */
  readonly postingDigest: string;
}

/** What the books already hold for one document under one rule. */
export interface HeldPosition {
  readonly currency: string;
  readonly lines: readonly PostingEntryLine[];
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

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

const keyOf = (line: Omit<PostingEntryLine, 'side' | 'amountMinor'>) =>
  JSON.stringify([
    line.legId,
    line.lineId,
    line.roleId,
    line.accountId,
    line.party?.entityId ?? null,
    line.party?.recordId ?? null,
    line.dimension?.entityId ?? null,
    line.dimension?.recordId ?? null,
  ]);

const signed = (line: PostingEntryLine) =>
  (line.side === 'D' ? 1n : -1n) * BigInt(line.amountMinor);

class Refusal extends Error {}

/**
 * Plans the entry a document needs now under `rule`: its desired position
 * minus what `held` already posts. See the module comment.
 */
export function planPostingRuleEntry(
  rule: PostingRuleDeclaration,
  document: PostingDocumentSnapshot,
  books: PostingBooks,
  held: HeldPosition | null,
): PostingPlan {
  try {
    return plan(rule, document, books, held);
  } catch (error) {
    if (error instanceof Refusal)
      return { status: 'refused', reason: error.message };
    throw error;
  }
}

function plan(
  rule: PostingRuleDeclaration,
  document: PostingDocumentSnapshot,
  books: PostingBooks,
  held: HeldPosition | null,
): PostingPlan {
  const refuse = (reason: string): never => {
    throw new Refusal('postingRule.' + reason);
  };
  if (document.sourceTypeId !== rule.sourceTypeId) refuse('wrongType');
  if (books.companyId !== document.companyId) refuse('companyMismatch');
  if (!DAY.test(document.date)) refuse('date');
  const minor = books.minorUnits[document.currency];
  if (minor === undefined) refuse('unknownCurrency');
  if (held && held.lines.length > 0 && held.currency !== document.currency)
    refuse('currencyChanged');
  const desired: PostingEntryLine[] = [];
  if (rule.postedStates.includes(document.state)) {
    const resolve = (roleId: string) => {
      const mapped = books.designations.filter(
        (d) => d.companyId === document.companyId && d.roleId === roleId,
      );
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
      const value = toMinorUnits(text!, minor!);
      if (value === null) refuse('fractionalMinorUnit:' + where);
      return value!;
    };
    let others = 0n;
    const push = (
      leg: PostingRuleLeg,
      lineId: string | null,
      value: bigint,
      dimension: { entityId: string; recordId: string } | null,
    ) => {
      const core = POSTING_RULE_ROLES[leg.roleId];
      if (!core) refuse('role:' + leg.legId);
      const sign = leg.side === 'debit' ? value : -value;
      others += sign;
      if (sign === 0n) return;
      const account = resolve(leg.roleId);
      const party = leg.openItem
        ? (document.links[rule.partyRelationId ?? ''] ?? null)
        : null;
      if (leg.openItem && !party) refuse('partyMissing:' + leg.legId);
      desired.push({
        legId: leg.legId,
        lineId,
        roleId: leg.roleId,
        accountId: account.accountId,
        accountCode: account.accountCode,
        side: sign > 0n ? 'D' : 'C',
        amountMinor: (sign > 0n ? sign : -sign).toString(),
        party,
        subledger: core!.subledger ?? null,
        dimension,
      });
    };
    const link = (
      links: PostingDocumentSnapshot['links'],
      leg: PostingRuleLeg,
    ) =>
      leg.dimensionRelationId === undefined
        ? null
        : (links[leg.dimensionRelationId] ?? null);
    for (const leg of rule.legs) {
      const amount = leg.amount;
      if (amount.kind === 'balance') continue;
      if (leg.scope === 'line') {
        for (const line of document.lines)
          push(
            leg,
            line.lineId,
            amountOf(line.values[amount.fieldId], leg.legId + '@' + line.lineId),
            link(line.links, leg),
          );
      } else if (amount.kind === 'lineSum') {
        let total = 0n;
        for (const line of document.lines)
          total += amountOf(
            line.values[amount.fieldId],
            leg.legId + '@' + line.lineId,
          );
        push(leg, null, total, link(document.links, leg));
      } else
        push(
          leg,
          null,
          amountOf(document.values[amount.fieldId], leg.legId),
          link(document.links, leg),
        );
    }
    const balance = rule.legs.find((leg) => leg.amount.kind === 'balance');
    if (balance) {
      // What the other legs leave, stated on the balance leg's own side.
      const rest = -others;
      push(
        balance,
        null,
        balance.side === 'debit' ? rest : -rest,
        link(document.links, balance),
      );
    }
    if (others !== 0n) refuse('unbalanced');
  }
  // The difference from what is held, line by line (net per identity).
  const net = new Map<string, { line: PostingEntryLine; amount: bigint }>();
  const add = (line: PostingEntryLine, factor: bigint) => {
    const key = keyOf(line);
    const entry = net.get(key) ?? { line, amount: 0n };
    entry.amount += factor * signed(line);
    net.set(key, entry);
  };
  for (const line of desired) add(line, 1n);
  for (const line of held?.lines ?? []) add(line, -1n);
  const lines: PostingEntryLine[] = [...net.values()]
    .filter((entry) => entry.amount !== 0n)
    .map(({ line, amount }) => ({
      ...line,
      side: amount > 0n ? ('D' as const) : ('C' as const),
      amountMinor: (amount > 0n ? amount : -amount).toString(),
    }))
    .sort((left, right) => {
      // The rule's leg order, then document line, then identity.
      const order = (line: PostingEntryLine) => {
        const index = rule.legs.findIndex((leg) => leg.legId === line.legId);
        return index < 0 ? rule.legs.length : index;
      };
      const a = [order(left), left.lineId ?? '', keyOf(left)] as const;
      const b = [order(right), right.lineId ?? '', keyOf(right)] as const;
      if (a[0] !== b[0]) return a[0] - b[0];
      if (a[1] !== b[1]) return a[1] < b[1] ? -1 : 1;
      return a[2] < b[2] ? -1 : a[2] > b[2] ? 1 : 0;
    });
  if (lines.length === 0) return { status: 'nothing' };
  if (lines.reduce((sum, line) => sum + signed(line), 0n) !== 0n)
    refuse('unbalanced');
  if (lines.length < 2 || lines.length > 200) refuse('lineCount');
  if (books.booksStart === null) refuse('booksNotStarted');
  if (document.date < books.booksStart!) refuse('beforeBooksStart');
  if (books.closedThrough !== null && document.date <= books.closedThrough)
    refuse('closedPeriod');
  const provenance = {
    sourceTypeId: document.sourceTypeId,
    recordId: document.recordId,
    sourceVersion: document.revision,
    ruleId: rule.ruleId,
    ruleVersion: rule.version,
  };
  const requestKey = digest([
    document.companyId,
    provenance.sourceTypeId,
    provenance.recordId,
    provenance.sourceVersion,
    provenance.ruleId,
    provenance.ruleVersion,
  ]);
  return {
    status: 'post',
    request: {
      companyId: document.companyId,
      kind: 'posting',
      date: document.date,
      currency: document.currency,
      lines,
      provenance,
      requestKey,
      postingDigest: digest([
        requestKey,
        document.date,
        document.currency,
        lines,
      ]),
    },
  };
}

/** Adds a posted request to what is held (the books after the kernel admits it). */
export function holdPosted(
  held: HeldPosition | null,
  request: PostingEntryRequest,
): HeldPosition {
  return {
    currency: request.currency,
    lines: [...(held?.lines ?? []), ...request.lines],
  };
}

export interface PostingPreviewRow {
  readonly accountCode: string;
  readonly role: string;
  readonly debit: string;
  readonly credit: string;
  readonly party: string | null;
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
  readonly postingDigest: string;
} {
  const money = (value: bigint) => {
    const text = value.toString().padStart(minor + 1, '0');
    return minor === 0
      ? text
      : text.slice(0, -minor) + '.' + text.slice(-minor);
  };
  let debit = 0n;
  let credit = 0n;
  const rows = request.lines.map((line) => {
    const amount = BigInt(line.amountMinor);
    if (line.side === 'D') debit += amount;
    else credit += amount;
    const name = line.roleId.split('.').at(-1)!.replaceAll('_', ' ');
    return {
      accountCode: line.accountCode,
      role: name.charAt(0).toUpperCase() + name.slice(1),
      debit: line.side === 'D' ? money(amount) : '',
      credit: line.side === 'C' ? money(amount) : '',
      party: line.party?.recordId ?? null,
      dimension: line.dimension?.recordId ?? null,
    };
  });
  return {
    date: request.date,
    currency: request.currency,
    rows,
    totalDebit: money(debit),
    totalCredit: money(credit),
    postingDigest: request.postingDigest,
  };
}
