/**
 * SAY-ENTRY-1: the assistant's session under the limits of a company, as the
 * panel opens it and as a chat that goes on by itself; and accounts to say.
 */
import { randomUUID } from 'node:crypto';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/session.js';
import {
  deedMay,
  planMay,
  whyNot,
  type AiLimit,
} from '../../packages/operations-agent/src/run-rights.js';
import { refusalWords } from '../../apps/web/src/refusal-words.js';
import { BUSINESS_CALENDAR, COMPANY } from '../agent/agent-world.js';
import {
  NS,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';

export const DRAFT = 'bookkeeping_draft';
export const op = (local: string) => `${NS}:operation.${local}`;

const MORE = [
  ['1400', 'prepaid_expense', 'Paid ahead'],
  ['6010', 'expense', 'Shop'],
  ['6020', 'expense', 'Office'],
  ['6500', 'expense', 'Cover'],
] as const;
export async function moreAccounts(w: MonthlyBooksWorld) {
  for (const [code, kind, label] of MORE)
    await w.asOwner(
      'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
      [COMPANY, randomUUID(), code, `northstar.ledger:role.${kind}`, label],
    );
}

export const head = (values: Json): Json => ({
  operationId: op(`${DRAFT}_create`),
  values: { kind: 'manual', currency: 'CAD', ...values },
});
export const line = (values: Json, draft: Json = { fromStep: 1 }): Json => ({
  operationId: op(`${DRAFT}_line_create`),
  values,
  relations: { draft },
});
export const act = (name: string, target: string, answers?: Json): Json => ({
  act: name,
  target,
  ...(answers && { answers }),
});

export function limitedAssistant(
  w: Pick<MonthlyBooksWorld, 'app'>,
  limits: () => readonly AiLimit[],
  {
    kept,
    most = Infinity,
  }: {
    readonly kept: boolean;
    /** So many deeds are begun; then it is stopped. */
    readonly most?: number;
  },
) {
  const cards: PlanForApproval[] = [];
  let size = 1;
  let begun = 0;
  const session = new OperationsAgentSession({
    runtime: w.app.runtime,
    personHeaders: { cookie: 'northstar-demo-actor=manager' },
    companyId: COMPANY,
    businessCalendar: BUSINESS_CALENDAR,
    immediateEdits: firstPartyImmediateEdits(),
    refusalWords,
    approve: (card) => {
      cards.push(card);
      return Promise.resolve(true);
    },
    ...(kept
      ? {
          keeper: {
            chat: 'none',
            hears: () => Promise.resolve(null),
            limits: () => Promise.resolve(limits()),
            may: (steps) => {
              size = steps.length;
              return Promise.resolve(planMay(limits(), true, steps, []));
            },
            begin: (deed) => {
              begun += 1;
              const refused =
                begun > most
                  ? 'stopped by the person before this step; it did not run'
                  : whyNot(
                      deedMay(
                        limits(),
                        true,
                        deed,
                        size,
                        [],
                        deed.byPerson
                          ? { showed: () => true, ...deed.shown }
                          : null,
                      ),
                    );
              return Promise.resolve(
                refused === null
                  ? { key: randomUUID(), input: deed.input, showed: [] }
                  : { refused },
              );
            },
            ended: (_plan, result) => Promise.resolve(result),
          },
        }
      : {
          limits: {
            read: () => Promise.resolve(limits()),
            somebodyThere: () => true,
          },
        }),
  });
  const call = async (tool: string, input: unknown): Promise<Json> =>
    (await session.call(tool, input)).content as Json;
  return {
    session,
    cards,
    call,
    plan: (...intents: Json[]) => call('erp_plan', { intents }),
    look: (recordId: string) =>
      call('erp_query', {
        queryId: `${NS}:query.${DRAFT}_get`,
        arguments: { recordId },
      }),
    /** The yes of a person, where the plan waits for one, and the deed. */
    async carriedOut(planId: string): Promise<Json> {
      if (!kept)
        return call('erp_execute', { planId, executionIdempotencyKey: planId });
      if (session.keptPlan(planId)?.status === 'waiting')
        session.decide(planId, true);
      return (await session.carryOut(planId)).execution as Json;
    },
  };
}
