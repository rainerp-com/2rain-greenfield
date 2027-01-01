import type { PoolClient } from 'pg';
import {
  booksOtherwise,
  currencySentence,
  dayInWords,
  ruleBooksWords,
  worthChanged,
  worthWords,
  type CurrencyWorth,
  type RuleBooks,
} from '../../canonical-model/src/currency-words.js';
import { accountKindLabel } from '../../canonical-model/src/account-kinds.js';
import { buttonNamed } from '../../canonical-model/src/button-words.js';
import {
  booksUnsaid,
  firstDayWords,
  type FirstDay,
} from '../../canonical-model/src/first-day-words.js';
import { postingRuleReadIds } from '../../canonical-model/src/posted-amounts.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { firstDayOfRecord } from './first-day.js';

/**
 * POSTING-RULES-1: the generic press's one call into the posting kernel.
 * After a company-owned record of a type an approved posting rule posts (or
 * one of its lines) has been written, in the same transaction and outside the
 * module role, `platform.posting_rule_step` (migration 0210) runs: on the
 * rule's post or reverse step it posts (the rule from that release, the
 * amounts from the stored document; the journal writer stays the only writer
 * of journal rows); on any other write it guards a posted record (an edit
 * that changes what the rule posted, an archive, or a step out of the posted
 * state other than the reverse step is refused). Any refusal rolls the write
 * back and is told to the person in a plain sentence.
 */

interface CatalogRule {
  readonly sourceTypeId?: unknown;
  readonly retired?: unknown;
  readonly stateFieldId?: unknown;
  readonly dateFieldId?: unknown;
  readonly currencyFieldId?: unknown;
  readonly lines?: {
    readonly entityId?: unknown;
    readonly relationId?: unknown;
  } | null;
  readonly post?: {
    readonly transitionId?: unknown;
    readonly toStateId?: unknown;
  };
  readonly reverse?: { readonly transitionId?: unknown } | null;
  readonly legs?: readonly {
    readonly scope?: unknown;
    readonly amount?: { readonly kind?: unknown; readonly fieldId?: unknown };
    readonly dimension?: { readonly relationId?: unknown } | null;
  }[];
}

/** What a write to this record type is to a rule of the query catalog. */
export type PostingRuleWrite = 'post' | 'reverse' | 'edit';

/**
 * `post` or `reverse` when the write is the rule's named step; `edit` for any
 * other write to the type a rule posts or to its lines (the kernel's guard);
 * null when no rule reads the type.
 */
export function postingRuleWriteOf(
  queryCatalog: unknown,
  entityId: string,
  transitionId: string | null,
): PostingRuleWrite | null {
  const rules = (
    queryCatalog as { postingRules?: { rules?: readonly CatalogRule[] } } | null
  )?.postingRules?.rules;
  if (!Array.isArray(rules)) return null;
  const header = rules.find((rule) => rule.sourceTypeId === entityId);
  if (header && transitionId !== null) {
    if (header.post?.transitionId === transitionId) return 'post';
    if (header.reverse?.transitionId === transitionId) return 'reverse';
  }
  return header || rules.some((rule) => rule.lines?.entityId === entityId)
    ? 'edit'
    : null;
}

/**
 * POSTING-RULES-3 (review M-2): the run-time backstop of the compile refusal
 * `POSTING_RULE_LINKED_STEP_REFUSAL`. A linked move never calls the posting
 * kernel, so it may not be a rule's post or reverse step, nor move a record
 * into or out of a rule's posted state. Ended rules count (an ended rule's
 * reverse still mirrors), as at compile.
 */
export function linkedMoveBypassesRule(
  queryCatalog: unknown,
  entityId: string,
  move: {
    readonly transitionId: string;
    readonly fromStateId: string;
    readonly toStateId: string;
  },
): boolean {
  const rules = (
    queryCatalog as { postingRules?: { rules?: readonly CatalogRule[] } } | null
  )?.postingRules?.rules;
  if (!Array.isArray(rules)) return false;
  return rules.some(
    (rule) =>
      rule.sourceTypeId === entityId &&
      (rule.post?.transitionId === move.transitionId ||
        rule.reverse?.transitionId === move.transitionId ||
        rule.post?.toStateId === move.fromStateId ||
        rule.post?.toStateId === move.toStateId),
  );
}

export class PostingRuleRefusal extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

const kindName = (roleId: string) =>
  accountKindLabel(roleId.split('.').at(-1) ?? roleId);

/** The plain sentence for a kernel refusal (never a code alone). */
export function postingRuleRefusalMessage(
  raw: string,
  write: PostingRuleWrite = 'post',
  person: Pick<FirstDay, 'begun' | 'setsUp' | 'daySet'> | null = null,
): string {
  const colon = raw.indexOf(':');
  const reason = colon < 0 ? raw : raw.slice(0, colon);
  const detail = colon < 0 ? '' : raw.slice(colon + 1).trim();
  switch (reason) {
    case 'ledger.closedBooks':
      // Owner ruling 2 (corrected): a reversal is dated as the original and
      // never moved, so changing the date is no answer for the reverse step.
      return write === 'reverse'
        ? `This record was posted on a day in a period that is closed through ${detail}. Reopen that period before reversing it.`
        : `The books are closed through ${detail}. Reopen that period or change the date before taking this step.`;
    case 'postingRule.recordPosted':
      return 'This record is posted. Take its reverse step before changing it.';
    case 'postingRule.leftPosted':
      return 'This record is posted. Only its reverse step takes it out of its posted state; take that step first.';
    case 'postingRule.recordChanged':
      return 'This record changed while the step was taken. Read it again and retry.';
    case 'ledger.staleRelease':
      return 'The application changed while this step was taken. Read the record again and retry.';
    case 'postingRule.negativeAmount':
      return `An amount this step posts is negative (${detail}). Correct it: a posting rule never moves a negative amount to the other side.`;
    // RULE-ACCOUNT-1: what is missing, or which there are to choose between.
    case 'postingRule.roleUnmapped': {
      const [kind = '', currency] = detail.split('|');
      return `The company has no active account for “${kindName(kind)}”${currency ? ` that takes ${currency}` : ''}. Add one in the books, or switch one on, then take this step again. Nothing was booked.`;
    }
    case 'postingRule.roleAmbiguous': {
      const [kind = '', many = '', ...which] = detail.split('|');
      const more =
        Number(many) > 5 ? ` and ${String(Number(many) - 5)} more` : '';
      return `The company has ${many} active accounts for “${kindName(kind)}”: ${which.join('|')}${more}. Say which one is used with ${buttonNamed('nameAccount')}, or switch off the others, then take this step again. Nothing was booked.`;
    }
    case 'postingRule.roleSetAside':
      return `The only account for “${kindName(detail)}” is set aside for amounts between your own companies, so this step does not take it by itself. Say that it is used with ${buttonNamed('nameAccount')}, or add another and say that one. Nothing was booked.`;
    case 'postingRule.namedOff': {
      const [kind = '', ...account] = detail.split('|');
      return `Account ${account.join('|')} is the one that is used for “${kindName(kind)}”, and it is switched off. Switch it on again, or say another with ${buttonNamed('nameAccount')}, then take this step again. Nothing was booked.`;
    }
    // RULE-ACCOUNT-1: a rule of before, which nobody switched on; or a record
    // from before somebody did.
    case 'postingRule.still':
      return 'This step books by a rule that has never booked, and nobody has switched it on yet. Whoever may change that rule can do it in Customize, where the record type posts to the books: “This rule has never booked. Switch it on?”. Nothing was booked.';
    case 'postingRule.beforeSwitchedOn': {
      const [since = '', dated = ''] = detail.split('|');
      return `This record is dated ${dayInWords(dated)}, and the rule of this step was switched on on ${dayInWords(since)}. It never books an earlier day. Nothing was booked.`;
    }
    case 'postingRule.forwardDate':
      return 'The date is after today: the books do not post a future date.';
    case 'postingRule.dateChanged':
      return 'This record is already posted on another date. Take its reverse step first, then post again.';
    case 'postingRule.currencyChanged':
      return 'This record is already posted in another currency. Take its reverse step first, then post again.';
    case 'postingRule.alreadyPosted':
      return 'This record is already posted with other amounts. Take its reverse step first, then post again.';
    case 'postingRule.fractionalMinorUnit':
      return `An amount (${detail}) has more decimals than its currency allows.`;
    case 'postingRule.amountMissing':
      return `An amount this step posts is empty (${detail}).`;
    case 'postingRule.dateMissing':
      return 'The accounting date is empty.';
    case 'ledger.booksNotStarted':
      return firstDayWords('firstDay.step', person);
    case 'ledger.beforeBooksStart':
      // ADOPT-4: before their first day no date will do.
      return person && !person.begun
        ? firstDayWords('firstDay.step', person)
        : 'The date is before the books start.';
    case 'ledger.accountInactive':
      return 'An account designated for this posting is inactive.';
    case 'ledger.previewChanged':
    case 'ledger.roleMisfit':
      return 'An account designated for this posting is not of its role. Correct the designation in the books.';
    case 'ledger.controlRoleRefused':
      return 'A posting rule may not post a customer or supplier account.';
    case 'ledger.originClaimRequired':
      return 'An account of this posting is written by the stock of the company alone, so a step cannot book on it. Somebody who sets up the books has to say which other account is used. Nothing was booked.';
    case 'ledger.costObjectUnavailable':
    case 'ledger.dimensionUnavailable':
      return 'A line names a cost object or dimension this company cannot post to.';
    case 'ledger.unknownCurrency':
      return 'The currency is not one the books know.';
    // POSTING-RULES-3 (review M-1): the two guards a reverse step meets
    // beside the kernel (0199/0211, 0344). Neither names the deposit; the
    // asset's number stands there only for who may read the register.
    case 'bank.receiptDeposited':
      return "This record's money is in a bank deposit. Void the deposit first, then take this step.";
    case 'bank.paperLineBooked':
      return 'This record is on a line of the bank that something else booked already, so it would count twice. Ask who matches the bank: they undo that match, or take the record off the line.';
    case 'fixedAsset.sourceCapitalized':
    case 'fixedAsset.sourceDisposed':
      return detail;
    case 'postingRule.linkedStep':
      return "A linked step may not take a posting rule's post or reverse step, or move a record into or out of the rule's posted state: the posting would be skipped.";
    case 'ledger.oneEntryPerTransaction':
      return 'This step already wrote a journal entry; a posting rule cannot add a second.';
    default:
      // CURRENCY-1: a rate that is missing or old, or a currency that is not set
      // up, with the figures of the refusal.
      return (
        currencySentence(raw) ??
        `The posting rule refused this step (${reason}).`
      );
  }
}

/** Posts the step's entry (or nothing), or guards a posted record, through the kernel. */
export async function postRuleStep(
  client: PoolClient,
  releaseId: string,
  entityId: string,
  transitionId: string | null,
  recordId: string,
  company: string,
  write: PostingRuleWrite = 'post',
): Promise<void> {
  // BOOKS-WORDS-1: asked first, because nothing can be read after a refusal.
  const day =
    write === 'post'
      ? await firstDayOfRecord(client, releaseId, entityId, recordId, company)
      : null;
  try {
    await client.query('SELECT platform.posting_rule_step($1,$2,$3,$4,$5)', [
      releaseId,
      entityId,
      transitionId,
      recordId,
      company,
    ]);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (/^(postingRule|ledger|bank|fixedAsset)\.[A-Za-z]+/u.test(message))
      throw new PostingRuleRefusal(
        message.split(':')[0]!,
        refusalWords(message, write, day),
      );
    throw error;
  }
}

/** A refusal in words, for this person. Without a first day it cannot be done,
 * whatever else is missing: an account, a rate or a date. Only a stale page is
 * worth another try. */
const refusalWords = (
  message: string,
  write: PostingRuleWrite,
  day: FirstDay | null,
): string =>
  day &&
  booksUnsaid(day) &&
  !/^(?:ledger\.staleRelease|postingRule\.recordChanged)/u.test(message)
    ? firstDayWords('firstDay.step', day)
    : postingRuleRefusalMessage(message, write, day);

/** What the step fills in, by field; null once it stands in the record. */
export type StepAnswered = Readonly<Record<string, unknown>> | null;

/** CURRENCY-1, RULE-ACCOUNT-1: read before the yes to a step a rule posts on: the day, the
 * accounts and the amounts it books, and in another currency the rate and the worth at home;
 * or the refusal the step would meet. Null where it has nothing to book. `amount` is false for
 * who may not see a figure the rule adds up. `abroad`: only what is in another currency. */
export async function ruleWorthWords(
  client: PoolClient,
  releaseId: string,
  operationId: string,
  recordId: string,
  company: string,
  amount: boolean,
  answers: StepAnswered = null,
  abroad = false,
): Promise<string | null> {
  const told = await ruleWorthOf(
    client,
    releaseId,
    operationId,
    recordId,
    company,
    answers,
  );
  return told && !(abroad && told.home) ? told.said[amount ? 0 : 1] : null;
}
type RuleTold = RuleBooks &
  Partial<Omit<CurrencyWorth, 'rateId'>> & { readonly rateId?: string };
/** The same sentence with its amounts, and as it is said to who may not see them. */
async function ruleWorthOf(
  client: PoolClient,
  releaseId: string,
  operationId: string,
  recordId: string,
  company: string,
  answers: StepAnswered = null,
): Promise<{
  readonly said: readonly [string, string];
  readonly home: boolean;
} | null> {
  const told = (
    await client.query<{
      told:
        | RuleTold
        | {
            readonly refused: string;
            readonly home: boolean;
            readonly type: string;
          }
        | null;
    }>('SELECT platform.posting_rule_worth_read($1,$2,$3,$4,$5) AS told', [
      releaseId,
      operationId,
      recordId,
      company,
      answers && JSON.stringify(answers),
    ])
  ).rows[0]!.told;
  if (!told) return null;
  if ('refused' in told) {
    const why = refusalWords(
      told.refused,
      'post',
      await firstDayOfRecord(client, releaseId, told.type, recordId, company),
    );
    return { said: [why, why], home: told.home };
  }
  const books = ruleBooksWords(told);
  return told.rateId === undefined
    ? { said: books, home: true }
    : {
        said: [
          `Booked as ${worthWords(told.paper, told as RuleTold & CurrencyWorth)} ${books[0]}`,
          `This is booked in ${told.paper} at ${told.rate!} of ${told.day!}, and in ${told.currency!} beside it. ${books[1]}`,
        ],
        home: false,
      };
}

/** CURRENCY-1, RULE-ACCOUNT-1: after the entry is written, in its transaction, where its
 * writer keeps every rate and account of the company as it is until the end. What is compared
 * is told from the lines of that entry: a person's yes holds for the sentence they read and
 * for no other. In another currency somebody has to have read it; in the money of the books a
 * door with nobody at it goes on as before. */
export async function requireRuleWorthRead(
  client: PoolClient,
  releaseId: string,
  operationId: string,
  recordId: string,
  company: string,
  seen: string | undefined,
  mayReadAmount: boolean,
): Promise<void> {
  const booked = await ruleWorthOf(
    client,
    releaseId,
    operationId,
    recordId,
    company,
  );
  if (seen === undefined) {
    if (!booked || booked.home) return;
    throw new PostingRuleRefusal(
      'postingRule.worthUnread',
      'This step books an amount in another currency, and nobody read its rate and what it is worth. Open the record, press the step there and read it first. Nothing was booked.',
    );
  }
  if (!booked)
    throw new PostingRuleRefusal(
      'postingRule.worthChanged',
      'What this step books changed since you read it, so nothing was booked. Look again.',
    );
  if (booked.said[1] === seen) return;
  // The sentence submitted with the press may be stale or invented. Only the
  // person's current rights for the company of the write choose the figures.
  const now = booked.said[mayReadAmount ? 0 : 1];
  if (mayReadAmount && now === seen) return;
  throw new PostingRuleRefusal(
    'postingRule.worthChanged',
    booked.home ? booksOtherwise(now) : worthChanged([now]),
  );
}

type StorageEntity = StorageTargetPayloadV1['entities'][number];

/** The write the shared mutation preparation is about to make, as it will be written. */
export interface PostingRuleLockWrite {
  readonly effectKind: string;
  readonly company: () => Promise<string | null>;
  /** The step a move takes (null for every other write). */
  readonly transitionId: string | null;
  readonly recordId: string;
  readonly patch: Readonly<Record<string, unknown>>;
  readonly relations: Readonly<Record<string, string>>;
  readonly linkSet?:
    Readonly<{ relationId: string; target: string | null }> | undefined;
}

const readsLines = (rule: CatalogRule) =>
  rule.lines != null &&
  (rule.legs ?? []).some(
    (leg) => leg.scope === 'line' || leg.amount?.kind === 'lineSum',
  );

const lockRefusal = (reason: 'recordPosted' | 'leftPosted') =>
  new PostingRuleRefusal(
    'postingRule.' + reason,
    postingRuleRefusalMessage('postingRule.' + reason, 'edit'),
  );

const quote = (identifier: string) => `"${identifier.replaceAll('"', '""')}"`;

/**
 * POSTING-RULES-1, orchestrator rulings (third round): the posted-record
 * lock, enforced in the one place every press write of a record passes
 * through -- the generic press's shared mutation preparation (create,
 * update, move, set link, archive and restore; line fill, template and
 * raised lines, progress source lines, and the lines a header edit
 * re-derives all prepare through it) -- against the row as it will be
 * written, before anything is written.
 *
 * The lock starts when a record stands in its active rule's posted state
 * (the post step's to-state; the compiler refuses a rule whose posted state
 * is the initial one, so no record is created there), whether or not any
 * amount posted, and lasts until its reverse step. While it holds, a write
 * that changes a link the rule reads (a header or line dimension, a line's
 * link to its document), an archive, for a rule that reads lines a line
 * added, archived or restored, or a step out of the posted state other than
 * the reverse step is refused with a sentence.
 *
 * POSTING-RULES-2 (batch-246 review M1): a FIELD the rule reads (date,
 * currency, a header or line amount) and every value a stored formula or
 * calculation computes it from are frozen by the platform's one derivation
 * (`frozenValueIds` / `postedAmountRules` over the query catalog's rules,
 * `refuseFrozenValueWrite`, earlier in the same preparation), for an active
 * or an ended rule alike, with this lock's sentence; the field comparison
 * this lock made is gone. The links it compares are the same derivation's
 * (`postingRuleReadIds`). What an ended rule posted stays guarded by the
 * kernel's held-entry check after the write.
 */
export async function requirePostingRuleUnlocked(
  client: PoolClient,
  queryCatalog: unknown,
  storage: StorageTargetPayloadV1,
  entity: StorageEntity,
  write: PostingRuleLockWrite,
): Promise<void> {
  const rules = (
    queryCatalog as { postingRules?: { rules?: readonly CatalogRule[] } } | null
  )?.postingRules?.rules;
  if (!Array.isArray(rules)) return;
  const live = rules.filter((rule) => rule.retired !== true);
  const header = live.find((rule) => rule.sourceTypeId === entity.entityId);
  const rule =
    header ??
    live.find(
      (candidate) =>
        candidate.lines?.entityId === entity.entityId && readsLines(candidate),
    );
  if (!rule) return;
  const kind = write.effectKind;
  if (header && kind === 'createRecordEffect') return;
  const columnOf = (target: StorageEntity, fieldId: unknown) => {
    const column = target.columns.find(
      (candidate) => candidate.canonicalFieldId === fieldId,
    );
    if (!column)
      throw new Error(`posting rule field ${String(fieldId)} is not stored`);
    return column.physicalName;
  };
  const relationColumn = (relationId: unknown) => {
    const relation = storage.relations.find(
      (candidate) =>
        candidate.relationId === relationId &&
        candidate.sourceEntityId === entity.entityId,
    );
    if (!relation)
      throw new Error(`posting rule link ${String(relationId)} is not stored`);
    return relation.relationColumn.physicalName;
  };
  // The links the rule reads that start at the written record (its
  // document's dimension links, or a line's dimension links and its link to
  // the document), from the one derivation of what a rule reads.
  const reads = postingRuleReadIds(rule);
  const readRelations = new Set<unknown>(
    storage.relations
      .filter(
        (relation) =>
          relation.sourceEntityId === entity.entityId &&
          reads.has(relation.relationId),
      )
      .map((relation) => relation.relationId),
  );
  // The row and its parent are in the same locked company. A record ID
  // alone can name another company's document, even when it names a line.
  const company = await write.company();
  if (!company)
    throw new Error('a posting rule needs the company of its write');
  const scope = (source: StorageEntity) => {
    if (!source.legalEntity)
      throw new Error('a posting rule needs company-owned storage');
    return `tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id()
             AND ${quote(source.legalEntity.column)} = $2`;
  };
  let documentId: string | null = write.recordId;
  let changed = false;
  if (kind === 'createRecordEffect')
    documentId = write.relations[String(rule.lines?.relationId)] ?? null;
  else {
    // The written values against the stored row, compared in the column's
    // own type (a parameter takes the type of the column it is compared to).
    const values: unknown[] = [write.recordId, company];
    const distinct: string[] = [];
    const links: Record<string, string | null> = { ...write.relations };
    if (write.linkSet) links[write.linkSet.relationId] = write.linkSet.target;
    for (const [relationId, target] of Object.entries(links))
      if (readRelations.has(relationId)) {
        values.push(target);
        distinct.push(
          `${quote(relationColumn(relationId))} IS DISTINCT FROM $${values.length}::uuid`,
        );
      }
    const row = (
      await client.query<{
        document: string | null;
        archived: boolean;
        changed: boolean;
      }>(
        `SELECT ${header ? quote(entity.recordIdentity.column) : quote(relationColumn(rule.lines?.relationId))}::text AS document,
                ${quote(entity.archive.archivedAtColumn)} IS NOT NULL AS archived,
                ${distinct.length ? distinct.join(' OR ') : 'false'} AS changed
           FROM north_star_module.${quote(entity.physicalTableName)}
          WHERE ${scope(entity)} AND ${quote(entity.recordIdentity.column)} = $1 FOR NO KEY UPDATE`,
        values,
      )
    ).rows[0];
    if (!row) return;
    // An archived document is not posted-and-standing (an archive of a
    // posted one is refused below); a restore of a live line writes nothing.
    if (header ? row.archived : kind === 'restoreRecordEffect' && !row.archived)
      return;
    documentId = row.document;
    changed = row.changed;
  }
  if (documentId === null) return;
  const documentEntity = header
    ? entity
    : storage.entities.find(
        (candidate) => candidate.entityId === rule.sourceTypeId,
      );
  if (!documentEntity) throw new Error('posting rule document is not stored');
  const document = (
    await client.query<{ state: string | null; archived: boolean }>(
      `SELECT ${quote(columnOf(documentEntity, rule.stateFieldId))}::text AS state,
              ${quote(documentEntity.archive.archivedAtColumn)} IS NOT NULL AS archived
         FROM north_star_module.${quote(documentEntity.physicalTableName)}
        WHERE ${scope(documentEntity)} AND ${quote(documentEntity.recordIdentity.column)} = $1${header ? '' : ' FOR SHARE'}`,
      [documentId, company],
    )
  ).rows[0];
  if (!document || document.archived || document.state !== rule.post?.toStateId)
    return;
  if (header && kind === 'archiveRecordEffect')
    throw lockRefusal('recordPosted');
  if (header && kind === 'transitionStateEffect') {
    if (write.transitionId !== rule.reverse?.transitionId)
      throw lockRefusal('leftPosted');
    return;
  }
  if (
    !header &&
    (kind === 'createRecordEffect' ||
      kind === 'archiveRecordEffect' ||
      kind === 'restoreRecordEffect')
  )
    throw lockRefusal('recordPosted');
  if (changed) throw lockRefusal('recordPosted');
}
