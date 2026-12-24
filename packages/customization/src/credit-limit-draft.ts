/**
 * CREDIT-LIMIT-2: "stop when the customer's credit limit is reached", as
 * Customize, the assistant and the approver say it. The choice stands on every
 * action that brings a record from outside the agreed stages into them, so no
 * second action leads past it. The one action the company names to let a record
 * through shows the same figures as a warning, and asks for a reason; who may
 * press it is that action's own right, which the company gives to its roles.
 */
import { z } from 'zod';

import {
  creditLimitOffer,
  creditLimitProblem,
  creditLimitsIn,
  isBuiltInLimit,
  sameAmount,
  type CreditLimitDeclaration,
  type CreditLimitOffer,
} from '../../canonical-model/src/credit-limit.js';
import {
  MAX_MOVE_CONDITIONS,
  type MoveConditionDefinition,
} from '../../canonical-model/src/move-condition.js';
import {
  active,
  rows,
  target,
  type Json,
} from '../../canonical-model/src/record-fact.js';
import { recordFactCondition } from './record-fact-draft.js';

const id = z.string().min(1).max(180);
const label = z.string().trim().min(1).max(80);

export const CreditLimitRequirement = z.strictObject({
  kind: z.literal('creditLimit'),
  /** The type's link (relation ID) to its customer. */
  customer: id,
  /** The customer's limit (field ID). */
  limit: id,
  /** What a record is worth: its own money field, or one of its lines. */
  amount: z.strictObject({ field: id, lines: id.optional() }),
  /** The stages (labels) in which a record counts as agreed work. */
  agreed: z.array(label).min(1).max(12),
  /** Another action (label) into those stages lets one record through. */
  letThrough: z
    .strictObject({
      action: label,
      /** The text (field ID) of the record that holds the reason. */
      reason: id,
    })
    .optional(),
});
export type CreditLimitRequirement = z.infer<typeof CreditLimitRequirement>;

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
const permissionOf = (move: Json) => target(move.permission);

/** Puts the condition on the design, or says why it cannot be asked. */
export function applyCreditLimit(
  source: unknown,
  machine: Json,
  chosen: Json,
  requires: CreditLimitRequirement,
): string | null {
  const entityId = target(machine.entity);
  const type = labelOf(source, entityId);
  const action = String(chosen.label);
  const offer = creditLimitOffer(source, entityId);
  const customer = offer?.customers.find(
    (one) => one.relationId === requires.customer,
  );
  if (!offer || !customer)
    return `${type} has no link "${requires.customer}" to a customer with a credit limit and an amount of its own to compare with it.`;
  if (!customer.limits.some((one) => one.fieldId === requires.limit))
    return `${customer.label} has no money field "${requires.limit}" that could be its credit limit.`;
  const amount = {
    fieldId: requires.amount.field,
    ...(requires.amount.lines ? { relationId: requires.amount.lines } : {}),
  };
  if (!offer.amounts.some((one) => sameAmount(one, amount)))
    return `${type} has no such money amount. Choose one of: ${offer.amounts.map((one) => (one.linesLabel ? `${one.linesLabel}: ${one.label}` : one.label)).join(', ')}.`;
  const states = rows(machine, 'states');
  const wanted = new Set<string>();
  for (const one of requires.agreed) {
    const state = states.find((s) => same(String(s.label), one));
    if (!state)
      return `${type} has no stage "${one}". Its stages are: ${states.map((s) => String(s.label)).join(', ')}.`;
    wanted.add(String(state.stateId));
  }
  const agreedStateIds = states
    .map((s) => String(s.stateId))
    .filter((state) => wanted.has(state));
  if (wanted.has(target(machine.initialState)))
    return `A new ${type} begins in “${String(states.find((s) => s.stateId === target(machine.initialState))?.label)}”, so it cannot count as agreed there: nothing would ask for the limit.`;
  const enters = (move: Json) =>
    wanted.has(target(move.toState)) && !wanted.has(target(move.fromState));
  if (!enters(chosen))
    return `“${action}” does not bring a ${type} into an agreed stage from outside. Tick the stage it leads to, and not the one it leaves.`;
  const moves = rows(machine, 'transitions');
  const through = requires.letThrough
    ? moves.find((move) =>
        same(String(move.label), requires.letThrough!.action),
      )
    : undefined;
  if (requires.letThrough) {
    if (!through || through === chosen || !enters(through))
      return `“${requires.letThrough.action}” cannot let a ${type} through. Name another action than “${action}” that leads into an agreed stage from outside, and add it to the stages of ${type} first.`;
    if (permissionOf(through) === permissionOf(chosen))
      return `“${String(through.label)}” has the same right as “${action}”, so everybody who may do one could do the other. Name an action with a right of its own.`;
  }
  const condition = (
    otherwise: CreditLimitDeclaration['otherwise'],
  ): CreditLimitDeclaration => ({
    kind: 'creditLimit',
    relationId: customer.relationId,
    limitFieldId: requires.limit,
    amount,
    agreedStateIds,
    otherwise,
  });
  const wrong = creditLimitProblem(source, entityId, condition('refuse'));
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
              states.find((s) => s.stateId === target(through.fromState))
                ?.label,
            ),
          },
        )
      : null;
  if (typeof reason === 'string') return reason;
  // An action added to the stages later does not ask yet; the rest does.
  const open = moves.filter(
    (move) =>
      enters(move) &&
      !rows(move, 'conditions').some((one) => one.kind === 'creditLimit'),
  );
  if (!open.includes(chosen) || (through && !open.includes(through)))
    return `“${String((open.includes(chosen) ? through! : chosen).label)}” on ${type} already looks at the credit limit.`;
  const decided = new Set(
    rows(source, 'customerLinks').flatMap((link) => {
      const purpose = link.purpose as Json | undefined;
      return purpose?.kind === 'decide'
        ? [
            String(purpose.approveOperationId),
            String(purpose.declineOperationId),
          ]
        : [];
    }),
  );
  for (const move of open) {
    const operations = rows(source, 'operations').filter(
      (op) =>
        active(op) &&
        target((op.effect as Json | undefined)?.transition) ===
          move.transitionId,
    );
    if (operations.some((op) => decided.has(String(op.operationId))))
      return `“${String(move.label)}” on ${type} is decided by the customer, so it cannot look at the credit limit. Leave out the stage it leads to, or remove the customer decision first.`;
    const added: MoveConditionDefinition[] = [
      condition(move === through ? 'warn' : 'refuse') as never,
      ...(move === through &&
      reason &&
      !rows(move, 'conditions').some(
        (one) => JSON.stringify(one) === JSON.stringify(reason),
      )
        ? [reason]
        : []),
    ];
    const had = rows(move, 'conditions');
    if (had.length + added.length > MAX_MOVE_CONDITIONS)
      return `“${String(move.label)}” on ${type} already looks at too many things.`;
    move.conditions = [...had, ...added];
  }
  if (isBuiltInLimit(requires.limit)) sayZeroIsNothing(source);
  return null;
}

/** The words of the built-in form, once zero means nothing on credit. */
export const SET_LIMIT_WORDS = {
  label: 'Credit limit (0 for nothing on credit, empty for no limit)',
  description:
    'A record is not agreed when this customer’s open invoices, agreed work not yet invoiced and that record would exceed the limit. 0 is nothing on credit; leave it empty for no limit. The currency is also its new orders’ default.',
} as const;
function sayZeroIsNothing(source: unknown): void {
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (typeof node !== 'object' || node === null) return;
    const at = node as Json;
    if (String(at.actionId).endsWith(':action.party_set_credit_limit')) {
      at.description = SET_LIMIT_WORDS.description;
      for (const input of rows(at, 'inputs'))
        if (String(input.inputId).endsWith(':input.party_credit_limit')) {
          input.label = SET_LIMIT_WORDS.label;
          input.required = false;
        }
      return;
    }
    Object.values(at).forEach(visit);
  };
  visit(rows(source, 'surfaces'));
}

/** The staff roles that hold an action's right as the design stands. */
function rolesWith(source: unknown, move: Json): string[] {
  const operation = rows(source, 'operations').find(
    (op) =>
      active(op) &&
      target((op.effect as Json | undefined)?.transition) === move.transitionId,
  );
  const right = operation ? target(operation.permission) : permissionOf(move);
  return rows(source, 'staffRoles')
    .filter(
      (role) =>
        (role.applicationPermissions === 'all' ||
          (Array.isArray(role.applicationPermissions) &&
            role.applicationPermissions.includes(right))) &&
        !rows(source, 'operationRoleNarrowings').some(
          (one) =>
            one.operationId === operation?.operationId &&
            one.roleKey === role.roleKey,
        ),
    )
    .map((role) => `“${String(role.label)}”`);
}

/** The sentence the approver, the form and the assistant read. */
export function creditLimitSentence(
  source: unknown,
  entityId: string,
  actions: readonly string[],
  condition: CreditLimitDeclaration,
): string {
  const type = labelOf(source, entityId);
  const moves = joined(actions, 'and');
  const offer = creditLimitOffer(source, entityId);
  const customer = offer?.customers.find(
    (one) => one.relationId === condition.relationId,
  );
  const limit =
    customer?.limits.find((one) => one.fieldId === condition.limitFieldId)
      ?.label ?? 'credit limit';
  const machine = rows(source, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  if (condition.otherwise === 'warn') {
    const roles = [
      ...new Set(
        rows(machine, 'transitions')
          .filter((move) => actions.includes(String(move.label)))
          .flatMap((move) => rolesWith(source, move)),
      ),
    ];
    return `${moves} on ${type} lets one ${type} record through although the “${limit}” of its customer is reached. The person reads the figures first and gives a reason; the action, the person and the reason stay in the record's history. The next ${type} record is stopped again. Who may do it is a right of its own: ${roles.length ? `the ${roles.length > 1 ? 'roles' : 'role'} ${joined(roles, 'and')} ${roles.length > 1 ? 'have' : 'has'} it now` : 'no role has it now'}, and you give it to a role or take it away under staff roles.`;
  }
  const amount = offer?.amounts.find((one) =>
    sameAmount(one, condition.amount),
  );
  const worth = amount?.linesLabel
    ? `“${amount.label}” added up over its ${amount.linesLabel}`
    : `its “${amount?.label ?? 'amount'}”`;
  const stages = joined(
    condition.agreedStateIds.map((state) =>
      String(
        rows(machine, 'states').find((one) => one.stateId === state)?.label ??
          state,
      ),
    ),
    'or',
  );
  const others = [
    ...new Set(
      creditLimitsIn(source)
        .filter(
          (one) =>
            one.entityId !== entityId &&
            one.condition.limitFieldId === condition.limitFieldId,
        )
        .map((one) => labelOf(source, one.entityId)),
    ),
  ];
  return [
    `${moves} on ${type} is refused when it would take the customer over the “${limit}” of the customer.`,
    `Three figures count together: what is open on invoices less payments and credits; what is agreed and not billed; and this ${type} record (${worth}).`,
    `A ${type} record counts as agreed while it is ${stages}, less what issued invoices took from it, before tax.${others.length ? ` ${joined(others, 'and')} records count in the same way, and ${type} records count for them.` : ''} The records of all your legal companies count.`,
    `Without a limit filled in there is no limit; 0.00 is nothing on credit.`,
    `Nothing is converted: a ${type} record in another currency than the limit is refused, and invoices in another currency are named beside the figures.`,
    `The figures are shown only to a person who may read everything that counts; anybody else reads that the limit is reached.`,
    `It is asked at this action: a later change of the amount, the lines or the customer is not asked again.`,
    ...(isBuiltInLimit(condition.limitFieldId)
      ? [
          `The built-in sales orders keep to the same rule: they count here, ${type} records count for them, and 0 on a customer is then nothing on credit for them too. Until now 0 was no limit there, so look at the customers with 0 before this goes live.`,
        ]
      : []),
  ].join(' ');
}

/** Actions into an agreed stage that do not look: they were added later. */
export function creditLimitRoundabout(
  source: unknown,
  entityId: string,
  condition: CreditLimitDeclaration,
): string {
  const machine = rows(source, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  const others = rows(machine, 'transitions').filter(
    (move) =>
      condition.agreedStateIds.includes(target(move.toState)) &&
      !condition.agreedStateIds.includes(target(move.fromState)) &&
      !rows(move, 'conditions').some((one) => one.kind === 'creditLimit'),
  );
  return others.length
    ? ` ${others.map((move) => `“${String(move.label)}”`).join(' and ')} on ${labelOf(source, entityId)} also leads to an agreed stage and does not look at the credit limit. Add this rule to it too.`
    : '';
}

/** What the assistant may choose, by listed IDs and stage labels. */
export const DRAFTER_CREDIT_LIMIT = {
  creditLimit: z
    .strictObject({
      customer: id,
      limit: id,
      amount: id,
      /** The line link of a listed amount of the lines. */
      lines: id.optional(),
      agreed: z.array(z.string().min(1).max(80)).min(1).max(12),
      letThrough: z.strictObject({ action: id, reason: id }).optional(),
    })
    .optional(),
} as const;
export const CREDIT_LIMIT_GUIDANCE =
  'creditLimit, only where the target lists it, stops the action when the customer would go over the credit limit ("Confirm only while the customer is within the credit limit"): customer (a listed link), limit (a listed limit of that customer), amount (a listed amount; with lines, its listed link, when it is an amount of the lines), agreed (the labels of the stages in which a record counts as agreed work: the stage the action leads to and those after it until it is finished or billed; never the first stage and never a cancelled one). letThrough only when the request says that somebody may let a record through: action, ANOTHER listed action into an agreed stage, and reason, a listed text; if there is no such action or text, say that it has to be added first. Never warn.';

export const offeredCreditLimit = (
  offer: CreditLimitOffer | undefined,
): string =>
  offer
    ? `. Credit limit (creditLimit is possible): customer ${offer.customers.map((one) => `${one.relationId} "${one.label}" (limit ${one.limits.map((limit) => `${limit.fieldId} "${limit.label}"`).join(', ')})`).join('; ')}; amounts ${offer.amounts.map((one) => `${one.fieldId} "${one.label}"${one.relationId ? ` of its ${one.linesLabel!} (lines ${one.relationId})` : ''}`).join(', ')}`
    : '';
