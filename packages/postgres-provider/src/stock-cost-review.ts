import type { Pool } from 'pg';
import {
  STOCK_COST_ACTS,
  STOCK_COST_CAPABILITIES,
  stockCostSentence,
  type StockCostAct,
} from '../../canonical-model/src/stock-cost.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  bankDecimal,
  bankStepInputs,
  type BoundAction,
  type TaskOffers,
} from './bank-completion-review.js';
import { withTrustedRequestTransaction } from './request-context.js';
import type { TaskInputReview } from './stock-setup-review.js';

/**
 * FREIGHT-COST-1: the pages of "Add cost to stock" and its undo on a supplier
 * bill. Both read `platform.stock_cost_review` as the signed-in person: what
 * the bill charged, the received lines whose cost they may read, and what the
 * act would do to the cent. The confirmation binds the digest of exactly what
 * is shown; the ledger works it out again and refuses anything else.
 */
interface Received {
  readonly movement: string;
  readonly quantity: string;
  readonly unit: string;
  readonly currency: string;
  readonly cost: string;
  readonly day: string;
  readonly scale: number;
}
interface PlanLine {
  readonly movement: string;
  readonly quantity: string;
  readonly unit: string;
  readonly cost: string;
  readonly share: string;
  readonly stocked: string;
}
interface Plan {
  readonly digest: string;
  readonly currency: string;
  readonly scale: number;
  readonly amount: string;
  readonly date: string;
  /** Absent on an undo when this person may not read what items cost. */
  readonly stocked?: string;
  /** The journal line of the bill the cost comes from. */
  readonly line: number;
  readonly account: string;
  readonly accountLabel: string;
  readonly split: string;
  readonly lines: readonly PlanLine[];
  readonly gone: readonly {
    readonly record: string | null;
    readonly amount: string;
    /** SHOP-RESULT-2: the shop, department or place that took the goods. */
    readonly for?: string;
  }[];
}
/** An account the bill charged; `on` names the record it was for, null when that is not shown to this person. */
interface Charge {
  readonly code: string;
  readonly label: string;
  readonly on?: string | null;
  /** SHOP-RESULT-2: the shop, department or place that line was booked for. */
  readonly for?: string;
}
interface Answer {
  readonly act: StockCostAct;
  readonly sources?: readonly (Charge & {
    readonly line: number;
    readonly currency: string;
    readonly scale: number;
    readonly amount: string;
    readonly left: string;
  })[];
  readonly receipts?: readonly Received[];
  readonly partlyBack?: boolean;
  readonly words?: Readonly<
    Record<string, { item: string | null; document: string | null }>
  >;
  readonly additions?: readonly (Charge & {
    readonly addition: string;
    readonly currency: string;
    readonly scale: number;
    readonly amount: string;
    readonly date: string;
    readonly entry: number | string;
    readonly lines: number | string;
  })[];
  readonly plan?: Plan;
}

const refused = (message: string): TaskInputReview => ({
  kind: 'refused',
  message,
});
const UNREAD =
  'This could not be read. The bill may have changed, or you may not hold the right to do this.';
const LISTED = 100;
export const STOCK_COST_SPLITS: readonly {
  readonly value: string;
  readonly label: string;
}[] = [
  { value: 'value', label: 'By value: a dearer line takes more' },
  { value: 'quantity', label: 'By quantity: each unit takes the same' },
  { value: 'typed', label: 'I type the amount for each line' },
];

/** Six decimals at most, half up, without closing zeros: a cost of one unit. */
export function unitCost(
  minor: bigint,
  quantity: string,
  scale: number,
): string {
  const [whole = '0', part = ''] = quantity.split('.');
  const units = BigInt(whole + part);
  if (units <= 0n) return '';
  const places = Math.max(6, scale);
  const top =
    minor * 10n ** BigInt(part.length) * 10n ** BigInt(places - scale);
  const text = bankDecimal(String((2n * top + units) / (2n * units)), places);
  const [left, right = ''] = text.split('.');
  return `${left!}.${right.replace(/0+$/u, '').padEnd(scale, '0')}`.replace(
    /\.$/u,
    '',
  );
}

const lineWords = (answer: Answer, line: { readonly movement: string }) => {
  const words = answer.words?.[line.movement];
  return {
    item: words?.item ?? 'Product not shown to you',
    document: words?.document ?? 'Arrival not shown to you',
  };
};
const money = (currency: string, minor: string, scale: number) =>
  `${currency} ${bankDecimal(minor, scale)}`;

const chargeWords = (charge: Charge) =>
  `${charge.code} ${charge.label}${charge.on === undefined ? '' : ` for ${charge.on ?? 'a record not shown to you'}`}${charge.for === undefined ? '' : ` (${charge.for})`}`;

/** The table of an addition: every line's part to the cent and its new unit cost. */
export function additionTable(answer: Answer, plan: Plan) {
  const shown = (minor: string) => bankDecimal(minor, plan.scale);
  return {
    columns: [
      'Received goods',
      'Quantity',
      `Cost before (${plan.currency})`,
      'Added',
      'Cost after',
      'Per unit before',
      'Per unit after',
      'Of the added cost, in stock',
      'Already gone',
    ],
    rows: plan.lines.map((line) => {
      const { item, document } = lineWords(answer, line);
      const cost = BigInt(line.cost);
      const after = cost + BigInt(line.share);
      return [
        `${item}, ${document}`,
        `${line.quantity} ${line.unit}`,
        shown(line.cost),
        shown(line.share),
        shown(String(after)),
        unitCost(cost, line.quantity, plan.scale),
        unitCost(after, line.quantity, plan.scale),
        shown(line.stocked),
        shown(String(BigInt(line.share) - BigInt(line.stocked))),
      ];
    }),
  };
}

export function additionSummary(plan: Plan, charge: Charge): string {
  const stocked = plan.stocked ?? '0';
  const gone = BigInt(plan.amount) - BigInt(stocked);
  const at = (minor: string | bigint) =>
    money(plan.currency, String(minor), plan.scale);
  const whose = new Map<string, bigint>();
  if (plan.gone.some((g) => g.for !== undefined))
    for (const g of plan.gone)
      if (g.amount !== '0')
        whose.set(
          g.for ?? 'not marked',
          (whose.get(g.for ?? 'not marked') ?? 0n) + BigInt(g.amount),
        );
  const jobs = plan.gone.filter((g) => g.record !== null && g.amount !== '0');
  return (
    `${at(plan.amount)} moves out of ${chargeWords(charge)} on ${plan.date}: ` +
    `${at(stocked)} into stock and ${at(gone)} into cost of sales, for goods already gone.` +
    (jobs.length
      ? ` ${at(jobs.reduce((sum, g) => sum + BigInt(g.amount), 0n))} of that counts on the records the goods were taken for.`
      : '') +
    (whose.size
      ? ` It is the cost of ${[...whose].map(([name, minor]) => `${name}: ${at(minor)}`).join('; ')}.`
      : '')
  );
}

/** The typed amounts beside the ticked lines, or why they do not fit. */
export function typedShares(
  picked: readonly string[],
  typed: string,
): readonly string[] | null {
  const amounts = typed
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return amounts.length === picked.length &&
    amounts.every((a) => /^\d{1,13}(?:\.\d+)?$/u.test(a))
    ? picked.map((line, index) => `${line}=${amounts[index]!}`)
    : null;
}

export function stockCostTaskInputReview(pool: Pool) {
  const boundAct = (view: RequestRuntimeView, action: BoundAction) => {
    for (const act of STOCK_COST_ACTS) {
      const inputOf = bankStepInputs(
        view,
        action,
        STOCK_COST_CAPABILITIES[act],
      );
      if (inputOf)
        return {
          act,
          inputOf,
          operationId: action.steps[0]!.operation.targetId,
        };
    }
    return null;
  };
  const read = (
    view: RequestRuntimeView,
    operationId: string,
    record: string,
    args: Readonly<Record<string, string>> | null,
  ) =>
    withTrustedRequestTransaction(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) =>
        (
          await client.query<{ r: Answer }>(
            'SELECT platform.stock_cost_review($1,$2,$3,$4) AS r',
            [
              view.release.releaseId.toLowerCase(),
              operationId,
              record.toLowerCase(),
              args && JSON.stringify(args),
            ],
          )
        ).rows[0]!.r,
    );
  return {
    suggestions: async () => null,
    async offers(
      view: RequestRuntimeView,
      action: BoundAction,
      record: string,
    ): Promise<TaskOffers | null> {
      const bound = boundAct(view, action);
      if (!bound) return null;
      const answer = await read(view, bound.operationId, record, null);
      const inputs: Record<string, TaskOffers['inputs'][string]> = {};
      const offer = (
        argument: string,
        many: boolean,
        options: readonly { value: string; label: string }[],
      ) => {
        const input = bound.inputOf.get(argument);
        if (input) inputs[input] = { many, options };
      };
      if (bound.act === 'undo') {
        const additions = answer.additions ?? [];
        offer(
          'addition',
          false,
          additions.map((a) => ({
            value: a.addition,
            label: `${a.date} · ${money(a.currency, a.amount, a.scale)} from ${chargeWords(a)} over ${String(a.lines)} received ${Number(a.lines) === 1 ? 'line' : 'lines'} · journal entry ${String(a.entry)}`,
          })),
        );
        return {
          note: additions.length
            ? 'Choose the added cost to take out again.'
            : 'No cost of this bill is in stock.',
          inputs,
        };
      }
      const sources = answer.sources ?? [];
      const receipts = answer.receipts ?? [];
      offer(
        'charge',
        false,
        sources.map((s) => ({
          value: String(s.line),
          label: `${chargeWords(s)} · ${money(s.currency, s.left, s.scale)} left of ${money(s.currency, s.amount, s.scale)}`,
        })),
      );
      offer(
        'receipts',
        true,
        receipts.slice(0, LISTED).map((r) => {
          const { item, document } = lineWords(answer, r);
          return {
            value: r.movement,
            label: `${r.quantity} ${r.unit} of ${item} · ${document} · ${r.day} · ${money(r.currency, r.cost, r.scale)}`,
          };
        }),
      );
      offer('split', false, STOCK_COST_SPLITS);
      return {
        note:
          (sources.length
            ? `This bill charged ${sources.map((s) => `${money(s.currency, s.amount, s.scale)} to ${chargeWords(s)}, of which ${money(s.currency, s.left, s.scale)} is not in stock yet`).join('; ')}.`
            : stockCostSentence('stockCost.nothingCharged')!) +
          (receipts.length > LISTED
            ? ` The newest ${String(LISTED)} received lines are listed.`
            : '') +
          (answer.partlyBack
            ? ' Arrivals of which goods went back to the supplier are not listed.'
            : '') +
          (receipts.length
            ? ''
            : ' No received goods with a cost in the books are here for you to choose.'),
        inputs,
      };
    },
    async review(
      view: RequestRuntimeView,
      action: BoundAction,
      record: string,
      inputs: Readonly<Record<string, string>>,
    ): Promise<TaskInputReview | null> {
      const bound = boundAct(view, action);
      if (!bound) return null;
      const typedIn = (argument: string) => {
        const input = bound.inputOf.get(argument);
        return input ? (inputs[input] ?? '').trim() : '';
      };
      const digestInput = bound.inputOf.get('digest');
      if (!digestInput) return null;
      const args: Record<string, string> = {};
      if (bound.act === 'undo') args.addition = typedIn('addition');
      else {
        args.amount = typedIn('amount');
        args.split = typedIn('split');
        if (typedIn('charge')) args.charge = typedIn('charge');
        const picked = typedIn('receipts')
          .split(',')
          .map((one) => one.trim().split('=')[0]!)
          .filter((one) => one !== '');
        if (args.split === 'typed') {
          const shares = typedShares(picked, typedIn('typed'));
          if (!shares)
            return refused(
              `Type one amount for each ticked line, in the order listed, separated by semicolons: ${String(picked.length)} ${picked.length === 1 ? 'amount' : 'amounts'}, for example 12.50${picked.length > 1 ? '; 7.50' : ''}.`,
            );
          args.receipts = shares.join(',');
        } else {
          if (typedIn('typed'))
            return refused(
              'Amounts are typed only when you choose to type them. Clear them, or choose "I type the amount for each line".',
            );
          args.receipts = picked.join(',');
        }
      }
      let answer: Answer;
      try {
        answer = await read(view, bound.operationId, record, args);
      } catch (error) {
        return refused(
          await sentence(error, () =>
            read(view, bound.operationId, record, null),
          ),
        );
      }
      const plan = answer.plan;
      if (!plan) return refused(UNREAD);
      const typedDigest = typedIn('digest');
      if (typedDigest !== '' && typedDigest !== plan.digest)
        return refused(
          'Something changed since you reviewed this. Leave the review code empty: the review fills it.',
        );
      const bind: Record<string, string> = { [digestInput]: plan.digest };
      const shown: Record<string, string> = {
        [digestInput]: 'Filled in: this confirms exactly what is shown here',
      };
      const show = (argument: string, words: string, value?: string) => {
        const input = bound.inputOf.get(argument);
        if (!input) return;
        shown[input] = words;
        if (value !== undefined) bind[input] = value;
      };
      const amount = money(plan.currency, plan.amount, plan.scale);
      if (bound.act === 'undo') {
        show('addition', `${amount} of ${plan.date}`);
        return {
          kind: 'reviewed',
          inputs: bind,
          shown,
          notice: `${
            plan.stocked === undefined
              ? `The cost leaves stock and cost of sales again as it went in, on ${plan.date}`
              : `${money(plan.currency, plan.stocked, plan.scale)} leaves stock and ${money(plan.currency, String(BigInt(plan.amount) - BigInt(plan.stocked)), plan.scale)} leaves cost of sales again, on ${plan.date}`
          }. The whole ${amount} goes back to the charge it came from.`,
        };
      }
      const charge = answer.sources?.find((s) => s.line === plan.line) ?? {
        code: plan.account,
        label: plan.accountLabel,
      };
      show('charge', chargeWords(charge), String(plan.line));
      show('amount', amount);
      show(
        'receipts',
        `${String(plan.lines.length)} received ${plan.lines.length === 1 ? 'line' : 'lines'}, below`,
        args.receipts,
      );
      show(
        'split',
        STOCK_COST_SPLITS.find((s) => s.value === plan.split)?.label ?? '',
      );
      if (plan.split !== 'typed') show('typed', 'Not used');
      return {
        kind: 'reviewed',
        inputs: bind,
        shown,
        table: {
          summary: additionSummary(plan, charge),
          ...additionTable(answer, plan),
        },
      };
    },
  };
}

/** The ledger's refusal in words, amounts in the bill's own currency. */
async function sentence(
  error: unknown,
  offered: () => Promise<Answer>,
): Promise<string> {
  const message = error instanceof Error ? error.message : '';
  if (!/\bstockCost\./u.test(message)) return UNREAD;
  const source = (await offered().catch(() => null))?.sources?.[0];
  return (
    stockCostSentence(message, (minor) =>
      source && /^\d+$/u.test(minor)
        ? money(source.currency, minor, source.scale)
        : minor,
    ) ?? UNREAD
  );
}
