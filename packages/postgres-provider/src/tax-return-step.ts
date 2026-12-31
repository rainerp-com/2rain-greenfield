/**
 * TAX-BOXES-1: filing a tax return and taking it back, behind the catalogue. A
 * form is any report a company saved over the tax of the books whose named lines
 * are its boxes. This half runs that report as its own page does, sets the box
 * that says what is owed beside the tax accounts, and hands both to the database
 * (0455), which works everything out again under its locks, books one entry and
 * keeps the boxes. It knows no form, no box and no rate.
 */
import { WHOLE_ID } from '../../canonical-model/src/record-id.js';
import type { Pool } from 'pg';

import type { RegisteredReport } from '../../canonical-model/src/declared-report.js';
import { JOURNAL_ENGINE } from '../../canonical-model/src/journal-engine.js';
import { isOneOf } from '../../canonical-model/src/source-condition.js';
import {
  TAX_COLUMNS,
  TAX_ROWS_SOURCE,
} from '../../canonical-model/src/tax-sources.js';
import {
  REPORT_READER_POLICY,
  sourceChoicesOf,
} from '../../runtime/src/declared-report.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { booksRefused } from './books-refused.js';
import { ledgerOwnerType } from './ledger-owner-type.js';
import { formatMinor } from './ledger-statement-read.js';
import { recordChoices } from './record-choices.js';
import { readRecordLabels } from './record-labels.js';
import { withTrustedRequestRead } from './request-context.js';
import { TAX_RETURN } from './tax-return-apply.js';
import type {
  StepAnswers,
  StepAsking,
  StepDone,
  StepEngine,
  StepPart,
  StepRefused,
  StepThing,
} from './step-engines.js';

const refused = (reason: string, sentence?: string): StepRefused => ({
  kind: 'refused',
  reason,
  ...(sentence && { sentence }),
});

/** What the form can offer for one company. */
interface Offered {
  readonly today: string;
  readonly booksStart: string | null;
  readonly closedThrough: string | null;
  readonly offices: readonly {
    readonly id: string;
    readonly label: string;
    /** The day after the last return; null: none was filed yet. */
    readonly next: string | null;
    /** The currency of its last return that booked something; null: none did. */
    readonly currency: string | null;
    /** Without one, the currencies its tax stands in, the most papers first. */
    readonly currencies: readonly string[];
  }[];
  readonly accounts: readonly {
    readonly code: string;
    readonly label: string;
  }[];
}
interface Plan {
  readonly digest: string;
  /** The tax office as its rows name it. */
  readonly officeLabel: string;
  /** The fingerprint of every row it holds, taxed or not. */
  readonly rows: string;
  readonly currency: string;
  readonly minorUnit: number;
  readonly owedMinor: string;
  readonly legs: readonly {
    readonly accountId: string;
    readonly side: 'D' | 'C';
    readonly amount: number;
  }[];
  readonly names: Readonly<Record<string, string>>;
  /** The revision of the company's own record. */
  readonly revision: number;
  /** Money of these days that was paid by hand on the tax accounts. */
  readonly handMinor: string;
  /** Whether the books hold anything of this office in these days, in the
   * currency of the return. */
  readonly holds: boolean;
  readonly stands: readonly {
    readonly account: string;
    readonly tax: string;
    readonly stoodMinor: string;
    readonly movesMinor: string;
  }[];
  readonly late: Named;
  readonly byHand: Named;
  /** In another currency than the return: held, and in no box. */
  readonly apart: Named;
  readonly before: Named;
}
/** Entries by name: at most fifty of them, and how many there are. */
interface Named {
  readonly count: number;
  readonly rows: readonly {
    readonly entry: string;
    readonly day: string;
    readonly of: string | null;
    readonly taxMinor: string;
    readonly baseMinor: string;
    readonly currency: string;
    readonly minorUnit: number;
    /** Null where this person may not open the paper. */
    readonly type: string | null;
    readonly record: string | null;
  }[];
}
interface Told {
  readonly returnId: string;
  readonly company: string;
  readonly form: string;
  readonly office: string;
  readonly since: string;
  readonly through: string;
  readonly entry: string | null;
  readonly undone: boolean;
  readonly undoneEntry: string | null;
  readonly undo?: boolean;
}
interface UndoTold extends Told {
  readonly revision: number;
  readonly entryDay: string;
  readonly owedMinor: string;
  readonly currency: string;
  readonly minorUnit: number;
  readonly today: string;
  readonly closedThrough: string | null;
  readonly later: boolean;
}
interface Box {
  readonly id: string;
  readonly label: string;
  readonly amount: string;
}

/** The database's reason, as one of the entry's own, in its exact words. */
function reasonOf(error: unknown, words: 'filed' | 'taken back'): StepRefused {
  const message = error instanceof Error ? error.message : '';
  const [, code = '', detail = ''] =
    /^(?:taxReturn|ledger)\.([A-Za-z]+)(?:: (.*))?$/su.exec(message) ?? [];
  const nothing = `Nothing was ${words}.`;
  switch (code) {
    case 'changed':
    case 'staleRelease':
    case 'stalePolicy':
      return refused('changed');
    case 'unavailable':
      return refused('notAllowed');
    case 'booksNotStarted':
      return refused(
        'days',
        `The books of this company have not started, or hold nothing yet. ${nothing}`,
      );
    case 'officeUnknown':
      return refused('office');
    case 'days':
      return refused(
        'days',
        `Give a first and a last day, the first not after the last and not before ${detail}, when the books start. ${nothing}`,
      );
    case 'notOver':
      return refused(
        'notOver',
        `Today is ${detail}. A return is filed when its last day is over. ${nothing}`,
      );
    case 'notNext':
      return refused(
        'notNext',
        `The next return of this tax office starts on ${detail}, the day after the last one that was filed. ${nothing}`,
      );
    case 'entryDay': {
      const [first, last] = detail.split(' ');
      return refused(
        'day',
        `The entry stands on a day from ${String(first)} to ${String(last)}. ${nothing}`,
      );
    }
    case 'closed':
    case 'closedBooks':
      return refused(
        'closed',
        `The books are closed through ${detail}. Name a later day for the entry, or ask who may to open that month again. ${nothing}`,
      );
    case 'account':
    case 'accountInactive':
      return refused('account');
    case 'currencies': {
      const { own, papers, credited, returns, since, through } = JSON.parse(
        detail,
      ) as {
        readonly own: string;
        readonly papers: string;
        readonly credited: boolean;
        readonly returns: number;
        readonly since: string | null;
        readonly through: string | null;
      };
      const other = !returns
        ? `If this return should be in another currency, choose that one on the form; then the papers in ${own} are the ones to void.`
        : `The returns filed so far are in ${own}. If they should be in another currency, take ${returns === 1 ? `the return of ${String(since)} to ${String(through)}` : `the last ${String(returns)} returns, from ${String(since)} on,`} back first${returns === 1 ? '' : ', the latest one first'}.`;
      return refused(
        'currencies',
        `This return is in ${own}, and tax in another currency can be in none of its boxes: ${papers}. The books hold no rate for it. Void each of these papers${credited ? ', a credit before the paper it credits' : ''}, or turn the entry back if it was made by hand, and ask your accountant how to enter it in ${own}. What was taken back no longer stops a return. ${other} ${nothing}`,
      );
    }
    case 'currency':
      return refused('currency');
    case 'notTied':
      return refused(
        'notTied',
        `The tax of ${detail} is not what the books hold for it. Open “Trial balance” on the page of this company, press the tax account and find the entry by its number. Put it right first. ${nothing}`,
      );
    case 'boxDiffers':
      return refused('box');
    case 'laterFiled':
      return refused('later');
    case 'undone':
      return refused('undone');
    case 'undoDay':
      return refused(
        'day',
        `Name a day from ${detail}, the day of its entry, up to today. ${nothing}`,
      );
    default: {
      // Two that file the same days at once: the second finds them filed.
      if (
        error instanceof Error &&
        'code' in error &&
        (error.code === '23P01' || error.code === '23505')
      )
        return refused('changed');
      const books = booksRefused(error);
      if (books) return refused('refused', books);
      throw error;
    }
  }
}

const currencyChoices = (currencies: readonly string[]) =>
  currencies.map((id, at) => ({
    id,
    label: id,
    ...(at === 0 && { detail: 'most of its papers with tax' }),
  }));

/** The Post of the design's own journal, by whose right a return is filed. */
const journalPost = (view: RequestRuntimeView): string | undefined =>
  parsePinnedOperationCatalog(view.projections.operation.payload).find(
    (operation) =>
      operation.lifecycle === 'active' &&
      (operation as { documentPosting?: { engine?: string } }).documentPosting
        ?.engine === JOURNAL_ENGINE,
  )?.operationId;

export function taxReturnEngines({
  pool,
  queryGateway,
  operationGateway,
  mediation,
}: {
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
  readonly operationGateway: Pick<SemanticOperationGateway, 'invoke'>;
  readonly mediation: SemanticOperationMediationAuthority;
}): readonly StepEngine[] {
  const gate = (view: RequestRuntimeView) => [
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
  ];
  const ask = async <T>(
    view: RequestRuntimeView,
    text: string,
    values: readonly unknown[],
  ): Promise<T | null> =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (await client.query<{ told: T | null }>(text, [...values])).rows[0]
          ?.told ?? null,
    );
  /** One press, by the journal's own Post and its single-use confirmation. The
   * person's one yes covers all of what is said. */
  const press = async (
    view: RequestRuntimeView,
    company: string,
    revision: number,
    requestKey: string,
    said: Readonly<Record<string, unknown>>,
  ): Promise<Told> => {
    const operationId = journalPost(view)!;
    const input = {
      recordId: company,
      expectedRevision: revision,
      arguments: { [TAX_RETURN]: JSON.stringify(said) },
    };
    const answer = await operationGateway.invoke(
      view as never,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        idempotencyKey: requestKey,
        confirmationGrant: mediation.issueConfirmationGrant(
          view as never,
          operationId,
          input,
        ),
      },
      mediation.issueInvocation(view as never, 'UI', company),
    );
    const told =
      answer.outcome === 'succeeded' ? await didBy(view, requestKey) : null;
    if (!told) throw new Error('ledger.unavailable');
    return told;
  };
  const didBy = (view: RequestRuntimeView, requestKey: string) =>
    ask<Told>(view, 'SELECT platform.tax_return_did($1) AS told', [requestKey]);
  /** What a return of these days would hold; without days, what is offered. */
  const review = <T>(
    view: RequestRuntimeView,
    company: string,
    days: readonly (string | null)[] = [null, null, null, null, null],
    hand = false,
    currency: string | null = null,
  ) =>
    ask<T>(
      view,
      'SELECT platform.tax_return_review($1,$2,$3,$4,$5,$6::date,$7::date,$8,$9::date,$10,$11) AS told',
      [company, ...gate(view), ...days, hand, currency],
    );
  const companies = async (view: RequestRuntimeView) =>
    withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ id: string }>(
            'SELECT platform.tax_return_companies($1,$2,$3)::text AS id',
            gate(view),
          )
        ).rows.map(({ id }) => id),
    );
  const mayIn = async (view: RequestRuntimeView, company: string) =>
    WHOLE_ID.test(company) && (await companies(view)).includes(company);

  /** The reports of this release that can be a form: over the tax of the books,
   * with named lines. */
  const formsOf = (view: RequestRuntimeView): readonly RegisteredReport[] => {
    const { groupedReports = [] } = view.projections.query
      .payload as unknown as {
      readonly groupedReports?: readonly RegisteredReport[];
    };
    return groupedReports.filter((report) => {
      const choices = sourceChoicesOf(report);
      return (
        choices?.sourceId === TAX_ROWS_SOURCE &&
        choices.rows.kind === 'lines' &&
        !choices.rows.against
      );
    });
  };
  /** Entries by name as tables: a paper by what this person reads it under, one
   * they may not open by its entry alone. */
  const namesOf = async (
    view: RequestRuntimeView,
    company: string,
    /** The currency of the return: an amount in another one says so. */
    currency: string,
    all: readonly Named[],
  ) => {
    const ids = new Map<string, string[]>();
    for (const { type, record } of all.flatMap(({ rows }) => rows))
      if (type && record) ids.set(type, [...(ids.get(type) ?? []), record]);
    const labels = new Map<string, string>();
    for (const [type, records] of ids)
      for (const [id, label] of await readRecordLabels(
        queryGateway,
        view as never,
        type,
        records,
        company,
      ))
        labels.set(`${type} ${id}`, label);
    return (title: string, { count, rows }: Named, late = false): StepPart[] =>
      rows.length
        ? [
            {
              kind: 'table',
              title: `${title}: ${String(count)}${count > rows.length ? `, the first ${String(rows.length)} by name` : ''}`,
              columns: [
                { label: 'Paper' },
                { label: 'Entry' },
                { label: 'Day' },
                ...(late ? [{ label: 'Days it belongs to' }] : []),
                { label: 'Sold or bought', figures: true as const },
                { label: 'Tax to pay', figures: true as const },
              ],
              rows: rows.map((one) => {
                const text = (minor: string) =>
                  `${formatMinor(minor, one.minorUnit)}${one.currency === currency ? '' : ` ${one.currency}`}`;
                return [
                  one.type && one.record
                    ? {
                        entityId: one.type,
                        recordId: one.record,
                        company,
                        label: labels.get(`${one.type} ${one.record}`)!,
                      }
                    : 'Not shown to you, or written by hand',
                  one.entry,
                  one.day,
                  ...(late ? [one.of ?? ''] : []),
                  one.baseMinor === '0' ? '' : text(one.baseMinor),
                  text(one.taxMinor),
                ];
              }),
            },
          ]
        : [];
  };
  /** The boxes of a form for these days, read as its own page reads them. */
  const boxesOf = async (
    view: RequestRuntimeView,
    form: RegisteredReport,
    company: string,
    from: string,
    through: string,
    { officeLabel, holds, currency }: Plan,
  ): Promise<{ readonly boxes: readonly Box[] } | StepRefused> => {
    const answer = await queryGateway.invokeGrouped(view as never, {
      queryId: form.queryId,
      company,
      parameters: { from, through },
      pageSize: REPORT_READER_POLICY.page,
      // A return is of one tax office: a form over several brings no other's rows.
      within: isOneOf(TAX_COLUMNS.office, [officeLabel]),
    });
    if (answer.kind !== 'source')
      return refused(
        'form',
        answer.kind === 'refused'
          ? `${answer.why} Nothing was filed.`
          : undefined,
      );
    const [time] = answer.times;
    if (time?.from !== from || time.through !== through) return refused('form');
    // The part of the return's own currency; what is in another is named beside it.
    // No row at all: the page still shows its boxes, at nothing.
    const part = answer.parts.find(({ per }) => per === currency);
    if (holds && !part)
      return refused(
        'form',
        `This form shows nothing of “${officeLabel}”, and the books hold something for it in these days. Choose the form of this tax office. Nothing was filed.`,
      );
    const { rows } = sourceChoicesOf(form)!;
    if (rows.kind !== 'lines') return refused('form');
    const shown = (part?.rows ?? []).filter(({ kind }) => kind !== 'total');
    const amount = (row: (typeof shown)[number] | undefined) => {
      const cell = row?.cells[0]?.[0];
      if (!row) return '0';
      return cell && !cell.hidden && !cell.unknown && cell.amounts.length === 1
        ? cell.amounts[0]!.value
        : null;
    };
    // Each box the form names, also one the page leaves out because it is
    // empty; then what fits none of them, under its own name.
    const all = [
      ...rows.lines.map((line) => ({
        id: line.lineId,
        label: line.label,
        amount: amount(shown.find(({ lineId }) => lineId === line.lineId)),
      })),
      ...shown
        .filter(({ lineId }) => lineId === undefined)
        .map((row, at) => ({
          id: `other_${String(at + 1)}`,
          label: row.keys[0] ?? rows.rest,
          amount: amount(row),
        })),
    ];
    const boxes = all.flatMap((box) =>
      box.amount === null ? [] : [{ ...box, amount: box.amount }],
    );
    return boxes.length === all.length ? { boxes } : refused('form');
  };
  const done = (told: Told, undo: boolean): StepDone => ({
    kind: 'done',
    says: [
      undo
        ? `The return ${told.form} for ${told.since} to ${told.through} is taken back.${told.undoneEntry ? ` Entry ${told.undoneEntry} turns entry ${String(told.entry)} back.` : ''}`
        : `${told.form} for ${told.since} to ${told.through} is filed and kept.${told.entry ? ` Entry ${told.entry} holds what is owed.` : ' There was no tax to book.'}`,
      ...(undo
        ? []
        : [
            'Nothing was sent: hand it in to the tax office yourself, and pay from your bank.',
          ]),
    ],
  });
  const did =
    (undo: boolean) =>
    async (view: RequestRuntimeView, _thing: StepThing, requestKey: string) => {
      const told = await didBy(view, requestKey);
      return told && told.undo === undo ? done(told, undo) : null;
    };

  const file: StepEngine = {
    kind: 'fileTaxReturn',
    may: async (view, _thing, { company }) =>
      company
        ? mayIn(view, company)
        : formsOf(view).length > 0 && (await companies(view)).length > 0,
    companies,
    did: did(false),
    async read(view, thing, answers, { filled }) {
      const forms = formsOf(view);
      if (!forms.length) return refused('noForm');
      const allowed = await companies(view);
      if (!allowed.length) return refused('notAllowed');
      const form =
        forms.find(({ queryId }) => queryId === answers.form) ??
        (forms.length === 1 && !answers.form ? forms[0] : undefined);
      const asking = async (problem: string | null): Promise<StepAsking> => {
        const type = ledgerOwnerType(view);
        const named = type
          ? (await recordChoices(queryGateway, view, type, [], allowed)).filter(
              ({ id }) => allowed.includes(id),
            )
          : [];
        const company =
          answers.company ||
          (named.length === 1
            ? named[0]!.id
            : named.find(({ id }) => id === thing.company)?.id) ||
          '';
        const offered = allowed.includes(company)
          ? await review<Offered>(view, company)
          : null;
        const office =
          offered?.offices.find(({ id }) => id === answers.office) ??
          (offered?.offices.length === 1 ? offered.offices[0] : undefined);
        const rows = form && sourceChoicesOf(form)!.rows;
        const currencies = office?.currencies ?? [];
        return {
          kind: 'ask',
          parts: [],
          starts: {
            ...(company && { company }),
            ...(form && { form: form.queryId }),
            ...(office && { office: office.id }),
            ...(office?.next && { from: office.next }),
            ...(currencies[0] && { currency: currencies[0] }),
            ...(offered?.accounts.length === 1 && {
              account: offered.accounts[0]!.code,
            }),
          },
          choices: {
            company: named,
            form: forms.map(({ queryId, label }) => ({ id: queryId, label })),
            box:
              rows?.kind === 'lines'
                ? rows.lines.map(({ lineId, label }) => ({ id: lineId, label }))
                : [],
            office: (offered?.offices ?? []).map(({ id, label, next }) => ({
              id,
              label,
              detail: next ? `next from ${next}` : 'none filed yet',
            })),
            account: (offered?.accounts ?? []).map(({ code, label }) => ({
              id: code,
              label: `${code} ${label}`,
            })),
            currency: currencyChoices(currencies),
          },
          // One currency is no question.
          ...(currencies.length < 2 && {
            closed: {
              currency: !office
                ? 'It is asked for an office whose tax is in more than one'
                : (office.currency ??
                  currencies[0] ??
                  'The one your books hold most of'),
            },
          }),
          hints: [
            'The entry stands on the last day of the return, unless you name another day.',
            ...(offered && !offered.accounts.length
              ? [
                  'This company has no account of the kind “Other current debts” yet. Add one, such as “Tax owed to the tax office”, on the company page first.',
                ]
              : []),
          ],
          problem,
        };
      };
      if (!filled) return asking(null);
      const {
        company = '',
        box = '',
        office = '',
        from = '',
        through = '',
        account = '',
      } = answers;
      const day = answers.day || through;
      if (!form) return refused('form');
      if (!allowed.includes(company)) return refused('notAllowed');
      const days = [office, from, through, account, day];
      // Tax in more than one currency, and no return yet that says which: asked.
      const currencies =
        (await review<Offered>(view, company))?.offices.find(
          ({ id }) => id === office,
        )?.currencies ?? [];
      const currency = answers.currency || null;
      if (currencies.length > 1 && !currency)
        return asking(
          `The tax of this office stands in ${currencies.join(' and in ')}. Choose the currency of this return: tax in another one can be in none of its boxes. Nothing was filed.`,
        );
      const planned = async (hand = false): Promise<Plan | StepRefused> => {
        try {
          return (
            (await review<Plan>(view, company, days, hand, currency)) ??
            refused('notAllowed')
          );
        } catch (error) {
          return reasonOf(error, 'filed');
        }
      };
      // The form is read between two equal answers of the tax accounts, so both
      // speak of the same entries.
      const bare = await planned();
      if ('kind' in bare) return bare;
      const read = await boxesOf(view, form, company, from, through, bare);
      if ('kind' in read) return read;
      const { boxes } = read;
      const { currency: kept, minorUnit } = bare;
      const owedBox = boxes.find(({ id }) => id === box);
      if (!owedBox) return refused('box', 'Choose a box of this form.');
      const amount = (minor: string | number | bigint) =>
        formatMinor(String(minor), minorUnit);
      // Money paid by hand belongs to it only where the box counts it. The box
      // says so by its amount: with it or without it, or it is not what is owed.
      const both = BigInt(bare.owedMinor) + BigInt(bare.handMinor);
      const hand =
        bare.handMinor !== '0' && sameAmount(owedBox.amount, amount(both));
      if (!hand && !sameAmount(owedBox.amount, amount(bare.owedMinor)))
        return refused(
          'box',
          `“${owedBox.label}” says ${owedBox.amount} ${kept}, and the tax accounts of this office say ${amount(bare.owedMinor)} for these days: tax to pay less what is claimed back. A box is missing something, or counts something twice. Nothing was filed.`,
        );
      const plan = await planned(hand);
      if ('kind' in plan) return plan;
      if (plan.rows !== bare.rows) return refused('changed');
      const { legs, late, byHand, apart, before } = plan;
      const owed = amount(plan.owedMinor);
      const said = {
        act: 'file',
        office,
        hand,
        since: from,
        through,
        account,
        entryDay: day,
        ...(currency && { currency }),
        digest: plan.digest,
        formId: form.queryId,
        formLabel: form.label,
        form: sourceChoicesOf(form),
        boxes,
        owedBox: box,
      };
      const named = await namesOf(view, company, kept, [
        late,
        byHand,
        apart,
        before,
      ]);
      const parts: StepPart[] = [
        {
          kind: 'facts',
          rows: [
            { label: 'Form', value: form.label },
            { label: 'Days', value: `${from} to ${through}` },
            { label: `Owed ${kept}`, value: owed },
          ],
        },
        {
          kind: 'table',
          title: 'What is kept, box by box',
          columns: [
            { label: 'Box' },
            { label: `Amount ${kept}`, figures: true as const },
          ],
          rows: boxes.map((one) => [one.label, one.amount]),
        },
        ...named('Late, of days that were filed', late, true),
        ...named(
          hand ? 'Paid by hand' : 'Paid by hand: it stays on the tax account',
          byHand,
        ),
        ...named(
          'In another currency, and in no box; if your form asks for them, add them yourself',
          apart,
        ),
        ...named(
          'Older than the first return kept here, or brought over, and in none: was this reported before? Ask your accountant',
          before,
        ),
        ...(legs.length
          ? [
              {
                kind: 'table' as const,
                title: `What is posted on ${day}`,
                columns: [
                  { label: 'Account' },
                  { label: `Debit ${kept}`, figures: true as const },
                  { label: `Credit ${kept}`, figures: true as const },
                ],
                rows: legs.map((leg) => [
                  plan.names[leg.accountId]!,
                  leg.side === 'D' ? amount(leg.amount) : '',
                  leg.side === 'C' ? amount(leg.amount) : '',
                ]),
              },
            ]
          : []),
        ...(plan.stands.length
          ? [
              {
                kind: 'table' as const,
                title: `The tax accounts of this office on ${day}`,
                columns: [
                  { label: 'Account' },
                  { label: 'Tax' },
                  { label: `Stands at ${kept}`, figures: true as const },
                  { label: 'This return moves', figures: true as const },
                  { label: 'Stays', figures: true as const },
                ],
                rows: plan.stands.map((one) => [
                  one.account,
                  one.tax,
                  amount(one.stoodMinor),
                  amount(one.movesMinor),
                  amount(
                    String(BigInt(one.stoodMinor) - BigInt(one.movesMinor)),
                  ),
                ]),
              },
            ]
          : []),
        {
          kind: 'follows',
          sentences: [
            'These figures are kept as they stand. A paper that comes later with a day in these days counts in the next return, by name.',
            'Nothing is sent and nothing is paid. Whether a form is right is for your accountant to say.',
          ],
        },
      ];
      return {
        kind: 'review',
        parts,
        agreed: { company, revision: plan.revision, ...said },
        locks: null,
        run: async ({ requestKey }) => {
          try {
            return done(
              await press(view, company, plan.revision, requestKey, said),
              false,
            );
          } catch (error) {
            return reasonOf(error, 'filed');
          }
        },
      };
    },
  };

  const undoOf = (view: RequestRuntimeView, { company, rowId }: StepThing) =>
    company && rowId && WHOLE_ID.test(company) && WHOLE_ID.test(rowId)
      ? ask<UndoTold>(
          view,
          'SELECT platform.tax_return_undo_review($1,$2,$3,$4,$5) AS told',
          [company, ...gate(view), rowId],
        )
      : Promise.resolve(null);
  const undo: StepEngine = {
    kind: 'undoTaxReturn',
    may: async (view, thing) =>
      thing.rowId
        ? (await undoOf(view, thing)) !== null
        : thing.company
          ? mayIn(view, thing.company)
          : (await companies(view)).length > 0,
    there: async (view, thing) => {
      if (!thing.rowId) return {};
      const told = await undoOf(view, thing);
      return told && !told.undone && !told.later ? {} : null;
    },
    did: did(true),
    async read(view, thing, answers: StepAnswers, { filled }) {
      const told = await undoOf(view, thing);
      if (!told) return refused('notFound');
      if (told.undone) return refused('undone');
      if (told.later) return refused('later');
      const facts: StepPart = {
        kind: 'facts',
        rows: [
          { label: 'Form', value: told.form },
          { label: 'Tax office', value: told.office },
          { label: 'Days', value: `${told.since} to ${told.through}` },
          {
            label: `Owed ${told.currency}`,
            value: formatMinor(told.owedMinor, told.minorUnit),
          },
          ...(told.entry
            ? [
                {
                  label: 'Its entry',
                  value: `${told.entry} of ${told.entryDay}`,
                },
              ]
            : []),
        ],
      };
      if (!filled)
        return {
          kind: 'ask',
          parts: [facts],
          starts: { day: told.today },
          problem: null,
        };
      const { day = '' } = answers;
      if (day < told.entryDay || day > told.today)
        return reasonOf(
          new Error(`taxReturn.undoDay: ${told.entryDay}`),
          'taken back',
        );
      if (told.closedThrough !== null && day <= told.closedThrough)
        return reasonOf(
          new Error(`taxReturn.closed: ${told.closedThrough}`),
          'taken back',
        );
      return {
        kind: 'review',
        parts: [
          facts,
          {
            kind: 'follows',
            sentences: [
              ...(told.entry
                ? [`Entry ${told.entry} is turned back on ${day}, whole.`]
                : []),
              'Its days are open again, and what it held counts for the next return of this tax office.',
              'It stays on the list as taken back. Tell the tax office yourself if it was handed in.',
            ],
          },
        ],
        agreed: { ...told, day },
        locks: null,
        run: async ({ requestKey }) => {
          try {
            return done(
              await press(view, told.company, told.revision, requestKey, {
                act: 'undo',
                return: told.returnId,
                day,
              }),
              true,
            );
          } catch (error) {
            return reasonOf(error, 'taken back');
          }
        },
      };
    },
  };
  return [file, undo];
}

/** Two exact decimals of one currency: "5" is "5.00". */
function sameAmount(a: string, b: string): boolean {
  const plain = (value: string) => {
    const [whole = '0', part = ''] = value.split('.');
    let rest = part;
    while (rest.endsWith('0')) rest = rest.slice(0, -1);
    const text = rest ? `${whole}.${rest}` : whole;
    return text === '-0' ? '0' : text;
  };
  return plain(a) === plain(b);
}
