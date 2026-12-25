/**
 * LOST-UNIT-1A: the page of "Report lost" and of its undo: its address, its
 * words and its markup. What happens and every figure are the server's
 * (`loss-report.ts` of the provider); nothing is worked out here.
 */
import {
  bookingVerb,
  personFacingRefusal,
} from '../../../packages/runtime/src/refusal-sentences.js';
import {
  issueAccountGuidance,
  ledgerRefusalSentence,
} from './ledger-refusals.js';
import { plainRefusalSentence } from './plain-refusals.js';

export const LOSS_REPORT_PARAMETER = 'lossReport';

export interface LossReview {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
}
type StockReview = LossReview & {
  readonly item: string;
  readonly place: string;
};
export interface LaterBookingLine {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string | null;
  readonly from: string;
  readonly to: string | null;
  readonly zone: string;
}
export interface LossFiguresPage {
  readonly lostOn: string;
  readonly day: string;
  readonly company: string;
  readonly unit: string;
  readonly record: string;
  readonly customer: string;
  readonly currency: string;
  readonly lines: readonly {
    readonly words: string;
    readonly amount: string;
    readonly kind: 'charge' | 'price' | 'other';
  }[];
  readonly total: string;
  readonly issue: LossReview;
  readonly stock: StockReview | null;
  readonly later: readonly LaterBookingLine[];
  readonly tooMuch: {
    readonly invoices: readonly string[];
    readonly words: readonly string[];
  } | null;
  /** Until when the rent runs, on the clock of the booking. */
  readonly until: { readonly at: string; readonly zone: string };
  readonly minimumLeft: string | null;
  /** No rent is owed until that day, and none was billed. */
  readonly noRent: boolean;
  readonly otherDrafts: number;
  readonly undoNeeds: readonly string[];
}
export interface UndoFiguresPage {
  readonly lostOn: string;
  readonly day: string;
  readonly unit: string;
  readonly record: string;
  readonly invoice: string;
  readonly total: string;
  readonly currency: string;
  readonly stock: StockReview | null;
}
interface Refused {
  readonly kind: 'refused';
  readonly message: string | null;
  readonly error?: unknown;
}
export type LossReviewed<Figures> =
  | {
      readonly kind: 'preview';
      readonly figures: Figures;
      readonly confirmation: {
        readonly digest: string;
        readonly token: string;
      };
    }
  | Refused;
export type LossPressed =
  | {
      readonly kind: 'done';
      readonly invoiceId: string;
      readonly invoice: string | null;
    }
  | Refused;
interface Given {
  readonly digest: string;
  readonly token: string;
  readonly requestKey: string;
}
export interface LossNamed {
  readonly entityId: string;
  readonly recordId: string;
  readonly label: string | null;
}
export interface LossNoticesPage {
  readonly reports: readonly {
    readonly lossId: string;
    readonly lostOn: string;
    readonly undone: boolean;
    readonly as: 'unit' | 'booking';
    readonly unit: string | null;
    readonly record: LossNamed;
    readonly invoice: LossNamed;
  }[];
  readonly waiting: readonly (LaterBookingLine & {
    readonly unit: string | null;
    readonly own: boolean;
  })[];
  readonly offers: readonly {
    readonly slotId: string;
    readonly missing: readonly string[];
  }[];
}
export interface LossAsk {
  readonly entityId: string;
  readonly recordId: string;
  /** The company its links are opened in, as the record's own page had it. */
  readonly company?: string | undefined;
}
export type LossDatedAsk = LossAsk & {
  readonly slotId: string;
  readonly lostOn: string | null;
};
export type LossPageAsk = LossAsk &
  (LossDatedAsk | { readonly lossId: string });
export interface LossReportPageGateway {
  preview(
    view: never,
    ask: LossAsk & { slotId: string; lostOn: string },
  ): Promise<LossReviewed<LossFiguresPage>>;
  confirm(
    view: never,
    ask: LossAsk & { slotId: string; lostOn: string },
    given: Given,
  ): Promise<LossPressed>;
  previewUndo(
    view: never,
    ask: LossAsk & { lossId: string },
  ): Promise<LossReviewed<UndoFiguresPage>>;
  confirmUndo(
    view: never,
    ask: LossAsk & { lossId: string },
    given: Given,
  ): Promise<LossPressed>;
  notices(
    view: never,
    entityId: string,
    recordId: string,
  ): Promise<LossNoticesPage | null>;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const ID = /^[a-z][a-z0-9.]*:[a-z][A-Za-z0-9._-]*$/u;
export function readLossReportAsk(url: URL): LossPageAsk | null {
  const get = (key: string) => url.searchParams.get(key) ?? '';
  const [recordId, entityId] = [get(LOSS_REPORT_PARAMETER), get('type')];
  const [slotId, lossId, lostOn] = [get('slot'), get('loss'), get('lostOn')];
  if (!UUID.test(recordId) || !ID.test(entityId)) return null;
  const at = {
    entityId,
    recordId,
    ...(UUID.test(get('company')) && { company: get('company') }),
  };
  if (lossId) return UUID.test(lossId) ? { ...at, lossId } : null;
  return ID.test(slotId)
    ? { ...at, slotId, lostOn: lostOn.trim() || null }
    : null;
}
export function lossReportHref(ask: LossPageAsk): string {
  const query = new URLSearchParams({
    [LOSS_REPORT_PARAMETER]: ask.recordId,
    type: ask.entityId,
    ...(ask.company && { company: ask.company }),
    ...('lossId' in ask
      ? { loss: ask.lossId }
      : { slot: ask.slotId, ...(ask.lostOn && { lostOn: ask.lostOn }) }),
  });
  return `/?${query.toString()}`;
}

/** Why nothing was done, in words, whichever engine said no. */
export function lossRefusalWords({ message, error }: Refused): string {
  if (message !== null) return message;
  const nothing = 'Nothing was done.';
  let button: string | null = null;
  for (
    let at: unknown = error, depth = 0;
    at && depth < 8;
    at = (at as { cause?: unknown }).cause, depth += 1
  ) {
    const one = at as Error & { button?: string; sentence?: string };
    if (one.name === 'LossStepRefusal') {
      button = one.button ?? null;
      continue;
    }
    if (one.name === 'SemanticOperationPolicyDeniedError')
      return `${nothing} You may not use “${button ?? 'one of its steps'}”, and this needs every right it does. Ask somebody who may do all of it.`;
    if (one.name === 'LineStockDraftRefusal')
      return `${nothing} ${one.message}`;
    const tax =
      /^ledger\.unmappedRole: northstar\.ledger:role\.tax_payable (\S+)$/u.exec(
        one.message,
      )?.[1];
    if (tax)
      return `${nothing} No account is set up for the tax ${tax}. Ask your bookkeeper to choose the account of that tax for this company, then try again.`;
    const words =
      ledgerRefusalSentence(at) ??
      issueAccountGuidance(at) ??
      plainRefusalSentence(at) ??
      personFacingRefusal(at, { operation: bookingVerb('return') })?.sentence;
    if (words) return `${nothing} ${words}`;
    if (typeof one.sentence === 'string') return `${nothing} ${one.sentence}`;
  }
  return button === null
    ? `${nothing} Try again; if it goes on, tell whoever looks after the application.`
    : `${nothing} “${button}”, one of its steps, was refused for a reason this page cannot name. Tell whoever looks after the application what you tried.`;
}

/** A stock entry as a person reads it: which goods, from where, at what cost.
 * What the engine adds for costs that are not whole is shown when they are not. */
export const goodsReview = ({ columns, rows }: LossReview): LossReview => {
  const whole = rows.every(
    (row) => row[columns.indexOf('Coverage')] === 'complete',
  );
  const left = whole ? ['Coverage', 'Uncovered quantity', 'Cost object'] : [];
  const kept = columns.flatMap((name, at) => (left.includes(name) ? [] : [at]));
  return {
    columns: kept.map((at) =>
      columns[at] === 'Frozen value' ? 'Cost' : columns[at]!,
    ),
    rows: rows.map((row) =>
      kept.map((at) =>
        columns[at] === 'Frozen value'
          ? (row[at] ?? '').replace(/ -(?=\d)/gu, ' ')
          : (row[at] ?? ''),
      ),
    ),
  };
};
/** An instant as the wall clock of the booking says it. */
const wall = (instant: string, zone: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(instant));
/** Until which day and hour the rent is charged: a whole day where the loss is
 * of an earlier one, else the moment it was read, as a Return pressed then. */
export const lossUntil = ({
  until: { at, zone },
  lostOn,
  day,
  noRent,
}: Pick<LossFiguresPage, 'until' | 'lostOn' | 'day'> &
  Partial<Pick<LossFiguresPage, 'noRent'>>): string =>
  noRent
    ? 'No rent is owed until then: its price rule charges no time before it was lost.'
    : lostOn < day && wall(at, zone).endsWith('23:59')
      ? `Rent is charged until the end of ${lostOn} (${zone}).`
      : `Rent is charged until ${wall(at, zone)} (${zone}), as with a Return pressed now.`;
export const lossSpan = ({ from, to, zone }: LaterBookingLine) =>
  `${wall(from, zone)} to ${to ? wall(to, zone) : 'no end agreed'}`;
/** A lost unit's own stage is not its state: the badge beside its name says
 * Lost while the report stands. */
export const lossBadge = (page: string, told: LossNoticesPage): string =>
  told.reports.some((one) => one.as === 'unit' && !one.undone)
    ? page.replace(
        /<span class="composition-business-status"[^>]*>[^<]*<\/span>/u,
        '<span class="composition-business-status" data-status-role="blocked" data-lost>Lost</span>',
      )
    : page;
