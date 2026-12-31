/**
 * BANK-RULES-1, slice 3: the bank's answer to "could something open be this row
 * instead?". Beside many lines at once it holds every open entry of their accounts,
 * every open paper of any type, the same money the other way round on another own
 * account, and what the company said of each account; `open-beside.ts` compares. Whose
 * an entry is, is read of every type of open items, also of those that pay. A paper, or
 * whose entry it is, that this person may not read is told as not seen, and then no line
 * it could be is free.
 */
import type { Pool } from 'pg';

import {
  isOpenItemIssue,
  type OpenItemTypeBinding,
} from '../../canonical-model/src/open-item.js';
import { spokenWords } from '../../canonical-model/src/find-parts.js';
import {
  type Beside,
  openBeside,
  type OpenThing,
} from '../../canonical-model/src/open-beside.js';
import { LEDGER_CASH_ROLE } from '../../canonical-model/src/settling-document.js';
import {
  trustedContextForRequestRuntimeView,
  type CurrentPolicyGateway,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { storageOf } from './charge-so-far.js';
import {
  type OpenPaper,
  readPapers,
  readsPapers,
  ruleOf,
  type SaidOfAccount,
} from './match-papers.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import { recordLabelFields } from './record-labels.js';
import {
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';
import type { RowAsked, RowHost, RowsBeside } from './row-hosts.js';
import { centsOf, placesOf, shownCents, sizeOf } from './row-rule-judge.js';

/** Of one type of papers, and of the entries; more is said, and no line is free. */
const READ_MOST = 5_000;

interface Told {
  readonly books: {
    readonly start: string | null;
    readonly closed: string | null;
  } | null;
  readonly lines: readonly {
    readonly lineId: string;
    readonly accountId: string;
    readonly finished: boolean;
    /** What of it is not matched yet. */
    readonly left: string;
  }[];
  /** What the company said of matching on each; null: nothing. */
  readonly accounts: Readonly<
    Record<
      string,
      | (SaidOfAccount & {
          readonly difference?: { readonly most: string };
        })
      | null
    >
  >;
  /** There is another own company whose lines were not looked at. */
  readonly elsewhere: boolean;
  readonly own: readonly {
    readonly accountId: string;
    readonly code: string;
    readonly label: string;
  }[];
  readonly moves: readonly {
    readonly lineId: string;
    readonly day: string;
    readonly label: string;
    readonly other: boolean;
  }[];
  readonly more: boolean;
  readonly entries: readonly {
    readonly entryId: string;
    readonly number: number;
    readonly accountId: string;
    readonly currency: string;
    readonly day: string;
    readonly left: string;
    readonly entityId: string | null;
    readonly recordId: string | null;
  }[];
}
interface Open extends OpenThing {
  /** "Entry 212 of 850.00 from 2026-04-20". */
  readonly says: string;
}
/** A type of papers, and the sign of the money that settles one. */
interface PaperType {
  readonly item: OpenItemTypeBinding;
  readonly partyEntityId: string;
  readonly sign: 1n | -1n;
  /** It pays: it is in the books already, as an entry of the account, and no open
   * paper beside that. Only whose the entry is, is read of it. */
  readonly pays: boolean;
}

export const bankBeside =
  (options: {
    readonly pool: Pool;
    readonly policy: CurrentPolicyGateway;
    readonly queryGateway: Pick<SemanticQueryGateway, 'authorizeWholeTypes'>;
    /** What a type is called, for a person. */
    readonly typeLabel: (view: RequestRuntimeView, entityId: string) => string;
  }): NonNullable<RowHost['beside']> =>
  async (view, company, rows) => {
    const { pool, policy, queryGateway, typeLabel } = options;
    const asks = new Map<string, string>();
    const alone = new Map<string, string>();
    const all = (sentence: string): RowsBeside => ({
      asks: new Map(rows.map(({ key }) => [key, sentence])),
      alone,
      seen: {},
    });
    if (!rows.length) return { asks, alone, seen: {} };
    const context = trustedContextForRequestRuntimeView(view);
    const { told } = (
      await withTrustedRequestTransaction(
        pool,
        context,
        (client) =>
          client.query<{ told: Told | null }>(
            'SELECT platform.bank_rows_open($1,$2,$3,$4) AS told',
            [
              company,
              view.release.releaseId,
              view.pointer.fence,
              rows.map(({ key }) => key),
            ],
          ),
        'read committed',
      )
    ).rows[0]!;
    if (!told)
      return all('You may not match lines of the bank in this company.');

    // ---- The papers -----------------------------------------------------------
    const target = await storageOf(pool, view);
    const types = new Map<string, PaperType>();
    for (const one of parsePinnedOperationCatalog(
      view.projections.operation.payload,
    )) {
      const binding = 'openItem' in one ? one.openItem : undefined;
      if (one.lifecycle !== 'active' || !isOpenItemIssue(binding)) continue;
      const { item } = binding;
      const partyEntityId = target.relations.find(
        ({ relationId }) => relationId === item.counterpartyRelationId,
      )?.targetEntityId;
      if (partyEntityId)
        types.set(item.entityId, {
          item,
          partyEntityId,
          sign:
            (item.direction === 'receivable') === (item.side === 'debit')
              ? 1n
              : -1n,
          pays:
            item.posting?.counterRole.allowedRoleIds.includes(
              LEDGER_CASH_ROLE,
            ) ?? false,
        });
    }
    let kept = false;
    /** Types that pay, whose open entries are nobody's to this person. */
    const keptTypes = new Set<string>();
    const readable: PaperType[] = [];
    for (const type of types.values())
      if (
        await readsPapers(
          policy,
          queryGateway,
          view,
          company,
          [type.item],
          type.partyEntityId,
        )
      )
        readable.push(type);
      else if (type.pays) keptTypes.add(type.item.entityId);
      else kept = true;
    const keptOn = new Set(
      told.entries.flatMap(({ entityId, accountId, currency }) =>
        entityId !== null && keptTypes.has(entityId)
          ? [`${accountId} ${currency}`]
          : [],
      ),
    );
    const currencies = [...new Set(rows.map(({ currency }) => currency))];
    const papers = new Map<string, Open[]>();
    const whose = new Map<string, OpenPaper>();
    const named = told.entries.flatMap(({ recordId }) =>
      recordId ? [recordId] : [],
    );
    let many = told.more;
    let looked = 0;
    await withTrustedRequestRead(pool, context, (client) =>
      withModuleRuntimeRole(client, async () => {
        for (const { item, partyEntityId, sign, pays } of readable) {
          const how = {
            items: [item],
            partyEntityId,
            nameFieldId: recordLabelFields(view, partyEntityId).title!,
          };
          for (const currency of pays ? [] : currencies) {
            const minorUnit = placesOf(currency)!;
            const found = await readPapers(client, target, how, company, {
              currency,
              minorUnit,
              near: rows[0]!.day ?? '1900-01-01',
              most: READ_MOST,
            });
            many ||= found.length > READ_MOST;
            looked += found.length;
            const open = papers.get(currency) ?? [];
            papers.set(currency, open);
            for (const { left, party, partyId, number, day } of found)
              open.push({
                amount: Number(sign * left),
                party: partyId,
                name: party,
                number: number || null,
                says: `${typeLabel(view, item.entityId)}${number ? ` ${number}` : ''} of ${party}, ${shownCents(left, minorUnit)}${day ? ` from ${day}` : ''},`,
              });
          }
          if (named.length)
            for (const one of await readPapers(client, target, how, company, {
              only: named,
              most: named.length,
            }))
              whose.set(one.recordId, one);
        }
      }),
    );

    // ---- Each row beside it ---------------------------------------------------
    const lines = new Map(told.lines.map((one) => [one.lineId, one]));
    const moves = new Map(told.moves.map((one) => [one.lineId, one]));
    const finders = new Map<string, ReturnType<typeof openBeside<Open>>>();
    const finderOf = (accountId: string, currency: string) => {
      const key = `${accountId} ${currency}`;
      const known = finders.get(key);
      if (known) return known;
      const finder = openBeside<Open>([
        ...told.entries
          .filter(
            (one) => one.accountId === accountId && one.currency === currency,
          )
          .map((one): Open => {
            const of = one.recordId ? whose.get(one.recordId) : undefined;
            return {
              amount: Number(one.left),
              party: of?.partyId ?? null,
              name: of?.party ?? null,
              number: of?.number || null,
              says: `Entry ${String(one.number)}${of ? ` of ${of.party}` : ''}, ${shownCents(BigInt(one.left), placesOf(currency)!)} from ${one.day},`,
            };
          }),
        ...(papers.get(currency) ?? []),
      ]);
      finders.set(key, finder);
      return finder;
    };
    for (const row of rows) {
      const line = lines.get(row.key);
      const why = line
        ? whyNot(
            row,
            line,
            told,
            moves.get(row.key),
            kept
              ? 'You may not see every open paper of this company, so one of them may be this.'
              : keptOn.has(`${line.accountId} ${row.currency}`)
                ? 'You may not see whose every open entry of this account is, so some of them may be this.'
                : null,
            many,
            () =>
              finderOf(
                line.accountId,
                row.currency,
              )({
                amount: Number(row.cents),
                text: row.words,
                within: allowedOn(told.accounts[line.accountId], row),
              }),
          )
        : 'This line is not open any more.';
      if (why) asks.set(row.key, why);
      if (!line) continue;
      if (told.elsewhere) alone.set(row.key, ELSEWHERE);
      const said = told.accounts[line.accountId];
      // Nothing said does not stop a rule that has a yes of its own.
      if (!said) continue;
      const rule = ruleOf(said, placesOf(row.currency)!);
      if (!rule.byItself)
        alone.set(
          row.key,
          'For this account your company asks a person every time.',
        );
      else if (rule.upTo !== null && sizeOf(row.cents) > BigInt(rule.upTo))
        alone.set(
          row.key,
          `For this account your company asks a person above ${shownCents(BigInt(rule.upTo), placesOf(row.currency)!)}.`,
        );
    }
    return {
      asks,
      alone,
      ...(told.elsewhere && { notes: [ELSEWHERE] }),
      seen: {
        entries: told.entries.length,
        papers: looked,
        moves: told.moves.length,
      },
    };
  };

const ELSEWHERE =
  'Not every other company of yours was looked at: you may not match with the bank there, or nothing is set up between the two. Money that came from there or went there may be among these.';
/** The largest difference the company lets pass in a match on this account: the same
 * money, as the button that matches has it, whoever may book the difference. */
function allowedOn(
  said: Told['accounts'][string] | undefined,
  { cents, currency }: RowAsked,
): number {
  const most = centsOf(said?.difference?.most ?? '0', placesOf(currency)!);
  const size = sizeOf(cents);
  return most === null ? 0 : Number(most < size ? most : size - 1n);
}

/** The first thing that stands in the way of one line, in a sentence. */
function whyNot(
  row: RowAsked,
  line: Told['lines'][number],
  { books, own }: Told,
  move: Told['moves'][number] | undefined,
  /** Why something open was not seen. */
  kept: string | null,
  many: boolean,
  find: () => Beside<Open> | null,
): string | null {
  if (line.finished)
    return 'It is on a bank statement that is finished. Reopen the statement first.';
  if (BigInt(line.left) !== row.cents)
    return 'A part of it is matched already. Match what is left of it by hand.';
  if (books?.closed && row.on !== null && row.on <= books.closed)
    return `The books are closed through ${books.closed}. Book it by hand on an open day.`;
  if (books?.start && row.on !== null && row.on < books.start)
    return 'The books of this company start later than its day.';
  if (move)
    return `The same amount goes the other way on ${move.other ? 'an account of another company of yours' : `“${move.label}”`} on ${move.day}: it may be money between your own accounts. Match the two lines.`;
  const said = ` ${spokenWords(row.words)} `;
  const account = own.find(
    ({ accountId, code, label }) =>
      accountId !== line.accountId &&
      (row.goesTo.includes(code) ||
        (spokenWords(label).length >= 4 &&
          said.includes(` ${spokenWords(label)} `))),
  );
  if (account)
    return `It may be money between your own accounts: “${account.label}” is one of them. Match it with the line there, or book it by hand.`;
  const found = find();
  if (found) {
    const [first, ...more] = found.of;
    switch (found.why) {
      case 'equal':
        return `${first!.says} is open. It may be this.`;
      case 'several':
        return `${first!.says} and ${String(more.length)} more of the same are open and come to this amount together. It may be them.`;
      case 'number':
        return `Its text names ${first!.number!}. ${first!.says} is open.`;
      case 'name':
        return `Its text names ${first!.name!}. ${first!.says} is open, and this may pay a part of it.`;
      case 'tooMany':
        return `So much is open of ${first!.name ?? 'one party'} that not everything could be tried.`;
    }
  }
  if (kept) return kept;
  if (many)
    return 'More is open than could be looked at, so something of it may be this.';
  return null;
}
