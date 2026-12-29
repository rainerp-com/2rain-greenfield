/**
 * BOOKS-HANDS-1: a company that made its own papers this morning: a docket with
 * lines that it owes, and what it pays for it. No code knows these types; names
 * and amounts are invented, and no screen of it offers a currency.
 */
import assert from 'node:assert/strict';

import { draftSettlement } from '../../packages/customization/src/index.js';
import { openDocument } from '../../packages/customization/src/linked-document-draft.js';
import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import {
  OperationsAgentSession,
  type PlanForApproval,
} from '../../packages/operations-agent/src/session.js';
import { refusalWords } from '../../apps/web/src/refusal-words.js';
import { BUSINESS_CALENDAR, COMPANY } from '../agent/agent-world.js';
import { booksAuthored, NS, type Json } from './monthly-books-designs.js';
import type { MonthlyBooksWorld } from './monthly-books-world.js';

export const DOCKET = 'custom_quarry_docket';
export const PAID = 'custom_quarry_payment';
export const PUT = 'custom_quarry_payment_use';
export const entity = (local: string) => `${NS}:entity.${local}`;

export function handsChanges(): readonly Json[] {
  const paper = {
    kind: 'changeSet',
    patches: openDocument(
      entity(DOCKET),
      'Quarry docket',
      entity('party'),
      'QD',
      'debit',
      'payable',
    ),
  } as unknown as Json;
  const payment = draftSettlement(booksAuthored([paper]), 'Quarry payment', {
    target: entity(DOCKET),
    applicationLabel: 'Quarry payment use',
    prefix: 'QP',
  });
  assert.ok(payment);
  return [paper, payment as unknown as Json];
}

/** No screen of the company offers a currency to choose. */
export function offersNoCurrency(authored: Json): Json {
  const walk = (value: unknown): void => {
    if (typeof value !== 'object' || value === null) return;
    if (!Array.isArray(value)) {
      const row = value as { fieldId?: unknown; presentation?: unknown };
      const { kind } = (row.presentation ?? {}) as { kind?: string };
      if (
        typeof row.fieldId === 'string' &&
        row.fieldId.endsWith('_currency') &&
        kind === 'choice'
      )
        delete row.presentation;
    }
    Object.values(value).forEach(walk);
  };
  walk(authored);
  return authored;
}

/** The assistant's own session, as the panel opens it, and its three moves. */
export function assistantOf(
  w: Pick<MonthlyBooksWorld, 'app'>,
  {
    actor = 'manager',
    company = COMPANY,
    yes = () => true,
  }: {
    readonly actor?: string;
    readonly company?: string;
    readonly yes?: (card: PlanForApproval) => boolean | Promise<boolean>;
  } = {},
) {
  const cards: PlanForApproval[] = [];
  const session = new OperationsAgentSession({
    runtime: w.app.runtime,
    personHeaders: { cookie: `northstar-demo-actor=${actor}` },
    companyId: company,
    businessCalendar: BUSINESS_CALENDAR,
    immediateEdits: firstPartyImmediateEdits(),
    refusalWords,
    approve: async (card) => {
      cards.push(card);
      return yes(card);
    },
  });
  const call = async (tool: string, input: unknown): Promise<Json> => {
    const { content } = await session.call(tool, input);
    return content as Json;
  };
  const plan = (...intents: Json[]) => call('erp_plan', { intents });
  let at = 0;
  return {
    session,
    cards,
    call,
    plan,
    /** Why a plan was refused, in the words the assistant gets. */
    async refused(...intents: Json[]) {
      const said = await plan(...intents);
      assert.equal(said.planId, undefined, JSON.stringify(said));
      return String(said.error ?? said.reason);
    },
    /** Planned, agreed to, carried out and read back; the records by step. */
    async does(...intents: Json[]) {
      const planned = await plan(...intents);
      assert.equal(typeof planned.planId, 'string', JSON.stringify(planned));
      const done = await call('erp_execute', {
        planId: planned.planId,
        executionIdempotencyKey: `hands-${String((at += 1))}`,
      });
      const read = await call('erp_verify', {
        operationSessionId: planned.planId,
      });
      assert.equal(read.verified, true, JSON.stringify([done, read]));
      return (read.steps as { recordId: string }[]).map((s) => s.recordId);
    },
    /** A record is looked up before anything is planned on it. */
    look: (type: string, recordId: string) =>
      call('erp_query', {
        queryId: `${NS}:query.${type}_get`,
        arguments: { recordId },
      }),
  };
}
export type Assistant = ReturnType<typeof assistantOf>;
