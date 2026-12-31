/**
 * GOING-OUT-1: "only when it is paid", as Customize, the assistant and the
 * approver say it. Like the credit limit it stands on every action into the
 * same stage, so no second action leads past it, and one action the company
 * names may let a record go all the same: with a right of its own and a text
 * for the reason.
 */
import { z } from 'zod';

import {
  amountPayers,
  billsPaidOffer,
  billsPaidProblem,
  letGoStageProblem,
  letThroughStages,
  paidShareText,
  type BillsPaidDeclaration,
  type BillsPaidOffer,
} from '../../canonical-model/src/bills-paid.js';
import type { PaidAmount } from '../../canonical-model/src/paid-amount-schema.js';
import {
  MAX_MOVE_CONDITIONS,
  type MoveConditionDefinition,
} from '../../canonical-model/src/move-condition.js';
import {
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { rolesWith } from './credit-limit-draft.js';
import {
  amountAsked,
  amountCounts,
  amountWords,
  DRAFTER_PAID_AMOUNT,
  offeredAmounts,
  PAID_AMOUNT_GUIDANCE,
  PaidAmountRequirement,
} from './paid-amount-draft.js';
import { recordFactCondition } from './record-fact-draft.js';

const id = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);

export const BillsPaidRequirement = z.strictObject({
  kind: z.literal('billsPaid'),
  /** So many percent of what is billed; absent, all of it. */
  share: z.string().min(1).max(8).optional(),
  /** OUTSIDE-1-A7: or so much, whatever its bills come to. */
  amount: PaidAmountRequirement.optional(),
  /** The kinds of held money (record types) that count as paid; absent, none. */
  held: z.array(id).min(1).max(64).optional(),
  /** Asked again when it is handed over or its stock is taken. */
  atOut: z.literal(true).optional(),
  /** Another action (label) lets one record go unpaid. */
  letThrough: z
    .strictObject({
      action: label,
      /** The text (field ID) of the record that holds the reason. */
      reason: id,
    })
    .optional(),
});
export type BillsPaidRequirement = z.infer<typeof BillsPaidRequirement>;

const same = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase();
const joined = (labels: readonly string[], word: string) =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} ${word} ${labels.at(-1)!}`;
const labelOf = (source: unknown, entityId: string) =>
  String(
    rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** Puts the condition on the design, or says why it cannot be asked. */
export function applyBillsPaid(
  source: unknown,
  machine: Json,
  chosen: Json,
  requires: BillsPaidRequirement,
): string | null {
  const entityId = target(machine.entity);
  const type = labelOf(source, entityId);
  const action = String(chosen.label);
  const offer = billsPaidOffer(source, entityId);
  if (!offer || (offer.unbilled && !requires.amount))
    return `No button and no price rule bills a customer from ${type}, so there is no bill to wait for. Add how ${type} is billed first.`;
  const share =
    requires.share === undefined ? undefined : paidShareText(requires.share);
  if (share === null)
    return 'The share that has to be paid is a percentage above 0 and below 100, with at most four decimals. Leave it empty for all of it.';
  if (requires.amount && share !== undefined)
    return 'Say either a share of its bills or an amount, not both.';
  const amount: PaidAmount | string | undefined =
    requires.amount && amountAsked(offer, type, requires.amount);
  if (typeof amount === 'string') return amount;
  if (requires.atOut && !offer.goesOut)
    return `Nothing of ${type} goes out: no booking of it is handed over, and its lines are not taken from stock.`;
  const held = [...new Set(requires.held ?? [])].sort();
  if (held.some((id) => !offer.held.some((one) => one.entityId === id)))
    return offer.held.length
      ? `Only money that is held for ${type} can count as paid: ${joined(
          offer.held.map((one) => one.label),
          'or',
        )}.`
      : `No kind of money is held for ${type}, so none can count as paid.`;
  const moves = rows(machine, 'transitions');
  const into = (move: Json) => target(move.toState) === target(chosen.toState);
  const through = requires.letThrough
    ? moves.find((move) =>
        same(String(move.label), requires.letThrough!.action),
      )
    : undefined;
  if (requires.letThrough) {
    if (!through || through === chosen)
      return `Name another action of ${type} than “${action}” that lets one go unpaid, and add it to the stages of ${type} first.`;
    if (target(through.permission) === target(chosen.permission))
      return `“${String(through.label)}” has the same right as “${action}”, so everybody who may do one could do the other. Name an action with a right of its own.`;
    if (requires.atOut && into(through))
      return `“${String(through.label)}” leads to the same stage as “${action}”, so nobody could tell afterwards which ${type} was let go unpaid, and it would be stopped when it goes out. Let “${String(through.label)}” lead to a stage of its own.`;
    const shared =
      requires.atOut && letGoStageProblem(source, { entityId, also: through });
    if (shared) return shared.rule;
  }
  const condition = (
    otherwise: BillsPaidDeclaration['otherwise'],
  ): BillsPaidDeclaration => ({
    kind: 'billsPaid',
    ...(share === undefined ? {} : { share }),
    ...(amount ? { amount } : {}),
    ...(held.length ? { held } : {}),
    ...(requires.atOut && otherwise === 'refuse' ? { atOut: true } : {}),
    otherwise,
  });
  const wrong = billsPaidProblem(source, entityId, condition('refuse'));
  if (wrong) return `This cannot be asked of ${type}: ${wrong}.`;
  const reason =
    through && requires.letThrough
      ? recordFactCondition(
          source,
          entityId,
          type,
          { kind: 'textGiven', field: requires.letThrough.reason },
          'refuse',
          {
            action: String(through.label),
            from: target(through.fromState),
            stage: String(
              rows(machine, 'states').find(
                (s) => s.stateId === target(through.fromState),
              )?.label,
            ),
          },
        )
      : null;
  if (typeof reason === 'string') return reason;
  const asks = (move: Json) =>
    rows(move, 'conditions').some((one) => one.kind === 'billsPaid');
  const open = moves.filter(
    (move) => (into(move) || move === through) && !asks(move),
  );
  if (!open.includes(chosen) || (through && !open.includes(through)))
    return `“${String((open.includes(chosen) ? through! : chosen).label)}” on ${type} already looks at whether its bills are paid.`;
  for (const move of open) {
    const had = rows(move, 'conditions');
    const added: MoveConditionDefinition[] = [
      condition(move === through ? 'warn' : 'refuse') as never,
      ...(move === through &&
      reason &&
      !had.some((one) => JSON.stringify(one) === JSON.stringify(reason))
        ? [reason]
        : []),
    ];
    if (had.length + added.length > MAX_MOVE_CONDITIONS)
      return `“${String(move.label)}” on ${type} already looks at too many things.`;
    move.conditions = [...had, ...added];
  }
  return null;
}

/** The sentence the approver, the form and the assistant read. */
export function billsPaidSentence(
  source: unknown,
  entityId: string,
  actions: readonly string[],
  condition: BillsPaidDeclaration,
): string {
  const type = labelOf(source, entityId);
  const moves = joined(actions, 'and');
  const machine = rows(source, 'stateMachines').find(
    (m) => m.lifecycle !== 'retired' && target(m.entity) === entityId,
  );
  const own = rows(machine, 'transitions').filter((move) =>
    actions.includes(String(move.label)),
  );
  const { amount } = condition;
  const what = amount
    ? amountWords(source, amount)
    : condition.share === undefined
      ? 'all that its bills come to'
      : `${condition.share} % of what its bills come to`;
  if (condition.otherwise === 'warn') {
    const roles = [...new Set(own.flatMap((move) => rolesWith(source, move)))];
    return `${moves} on ${type} lets one ${type} record go although ${what} is not paid. The person reads the figures first and gives a reason; if the figures change before the yes, it is asked again; the action, the person and the reason stay in the record's history. Who may do it is a right of its own: ${roles.length ? `the ${roles.length > 1 ? 'roles' : 'role'} ${joined(roles, 'and')} ${roles.length > 1 ? 'have' : 'has'} it now` : 'no role has it now'}, and you give it to a role or take it away under staff roles.`;
  }
  const offer = billsPaidOffer(source, entityId);
  const stages = condition.atOut
    ? letThroughStages(source, entityId, condition)
    : [];
  const free = rows(machine, 'transitions').filter((move) =>
    stages.includes(target(move.toState)),
  );
  const kinds = (counts: boolean) =>
    (offer?.held ?? [])
      .filter((one) => (condition.held ?? []).includes(one.entityId) === counts)
      .map((one) => one.label);
  const [counted, apart] = [kinds(true), kinds(false)];
  return [
    `${moves} on ${type} is refused until ${what} is paid.`,
    amount
      ? amountCounts(amount, type, amountPayers(source, entityId))
      : `What counts is every issued bill that a button or a price rule made from the record or its lines, whole, also where it bills other records too. A bill in draft, or none at all, is not enough. A payment that was taken back does not count, a credit note or a write-off lowers what has to be paid and is no payment, and nothing is converted from another currency.`,
    ...(counted.length
      ? [
          `Money held for the record as ${joined(counted, 'and')} counts as paid.`,
        ]
      : []),
    ...(apart.length
      ? [
          `Money held for it as ${joined(apart, 'or')} does not count${amount ? '' : ': the bills have to be paid beside it'}.`,
        ]
      : []),
    ...(condition.atOut
      ? [
          `It is asked again, at that very moment, when a booking of the ${type} is handed over, when what is out is exchanged for another one, or when its stock is taken, whoever or whatever does it${
            free.length
              ? `; not while the ${type} stands where ${joined(
                  free.map((move) => `“${String(move.label)}”`),
                  'or',
                )} brought it`
              : ''
          }.`,
          ...(free.length
            ? [
                `One that ${joined(
                  free.map((move) => `“${String(move.label)}”`),
                  'or',
                )} brought there before this rule was made goes out without the question too, though nobody saw its figures.`,
              ]
            : []),
        ]
      : []),
    `The figures are shown only to a person who may read the bills and the money held; anybody else reads that it is not paid.`,
  ].join(' ');
}

/** What the assistant may choose, by listed IDs. */
export const DRAFTER_BILLS_PAID = {
  billsPaid: z
    .strictObject({
      share: z.string().min(1).max(8).optional(),
      ...DRAFTER_PAID_AMOUNT,
      held: z.array(id).min(1).max(64).optional(),
      atOut: z.literal(true).optional(),
      letThrough: z.strictObject({ action: id, reason: id }).optional(),
    })
    .optional(),
} as const;
export const BILLS_PAID_GUIDANCE =
  'billsPaid, only where the target lists it, stops the action until the bills of the record are paid ("nothing goes out before it is paid"): share, a percentage such as 50, only when the request names a part; atOut true, only where it is listed, asks again at the hand-over and when stock is taken, and is right whenever the request is about something that goes out. held: the listed kinds of held money that count as paid; leave it out and none does. Take those listed as part of the price unless the request says otherwise, and never a security that comes back, such as a damage deposit. letThrough only when the request says that somebody may let one go unpaid: action, ANOTHER listed action, with atOut one that leads to a stage nothing else leads to, and reason, a listed text; if there is no such action or text, say that it has to be added first. Never warn.' +
  PAID_AMOUNT_GUIDANCE;
export const offeredBillsPaid = (offer: BillsPaidOffer | undefined): string =>
  offer
    ? `. Its bills (billsPaid is possible${offer.goesOut ? ', atOut too' : ''}${offer.held.length ? `; held: ${offer.held.map((one) => `${one.entityId} (${one.label}${one.partOfPrice ? ', part of the price' : ''})`).join(', ')}` : ''}${offeredAmounts(offer)})`
    : '';
