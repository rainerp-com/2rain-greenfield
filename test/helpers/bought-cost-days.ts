/**
 * LAST-RULES-1: the days of the company of `bought-cost-steps.ts`, by the
 * operations its pages press. An action is reviewed first, and exactly what was
 * read is confirmed.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  BACK,
  BILL,
  CHARGE,
  ERRAND,
  GIVEN,
  NOTE,
  REQUEST,
  TRIP,
  WISH,
} from './bought-cost-steps.js';
import { field, N } from './proof-names.js';
import { day } from './proof2-repair-shop.js';
import { billing } from './stage-bills-shop.js';
import { said, type RepairWorld } from './proof2-repair-world.js';
import { withoutPermission } from './without-permission.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** One line of a supplier's paper: its amount, and how many of what. */
export interface Charged {
  readonly amount: string;
  readonly count?: string;
  /** The unit as the paper writes it; pcs, as on the request, if not said. */
  readonly measure?: string;
  readonly wish?: string;
  readonly noteLine?: string;
  /** Null: it is a cost of no trip. */
  readonly trip: string | null;
}

/** The books of a company are opened, so that a bill can be issued. */
export async function openBooks(w: RepairWorld) {
  const company = (args: object) =>
    w.onRecord('legal_entity', w.company, args as never);
  await w.press(
    'bookkeeping_books_start_set',
    await company({ date: '2020-01-01', expectedPrior: '' }),
  );
  await w.press(
    'bookkeeping_chart_setup',
    await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }),
  );
}

export async function expeditions(w: RepairWorld) {
  const { runtime } = w.app;
  await openBooks(w);
  const client = await w.party('Fern Society');
  const outfitter = await w.party('Outfitter');
  const today = day();
  let made = 0;
  const trip = async (name: string) =>
    w.create(TRIP, { name, currency: 'CAD' }, { client });
  const errand = async (
    on: string,
    name: string,
    more: Record<string, string> = {},
    links: Record<string, string> = {},
  ) =>
    w.create(
      ERRAND,
      {
        line_number: String((made += 1)),
        errand: name,
        guessed: '120',
        charged: '144',
        ...more,
      },
      { parent: on, ...links },
    );
  /** A request with one wish for the trip: 10 for 120.00, as a rule. */
  const wish = async (
    on: string,
    links: Record<string, string> = {},
    more: Record<string, string> = {},
  ) => {
    const request = await w.create(REQUEST, {
      name: 'Request',
      currency: 'CAD',
    });
    const line = await w.create(
      WISH,
      {
        line_number: '1',
        wish: 'Ropes',
        count: '10',
        measure: 'pcs',
        worth: '120',
        ...more,
      },
      { parent: request, for_the_trip: on, ...links },
    );
    return { request, line };
  };
  const paper = async (
    type: string,
    lines: readonly Charged[],
    currency = 'CAD',
  ) => {
    const id = await w.create(
      type,
      { name: 'Paper', currency, document_date: today },
      { supplier: outfitter },
    );
    const of: string[] = [];
    for (const [at, one] of lines.entries())
      of.push(
        await w.create(
          `${type}_lines`,
          {
            line_number: String(at + 1),
            item: 'Ropes',
            amount: one.amount,
            ...(one.count && {
              count: one.count,
              measure: one.measure ?? 'pcs',
            }),
          },
          {
            parent: id,
            ...(one.trip && { expedition: one.trip }),
            ...(one.wish && { wish: one.wish }),
            ...(one.noteLine && { note_line: one.noteLine }),
          },
        ),
      );
    await w.post(`${type}_action_issue`, id);
    return { id, lines: of };
  };
  /** The action that comes home and prepares the bill; what its review said. */
  const { press } = billing(w as never);
  const home = (id: string) => press(TRIP, id, 'come_home');
  const buttonId = (
    w.authored.documentGenerations as { label: string; operationId: string }[]
  )
    .find(({ label }) => label === CHARGE)!
    .operationId.split(':operation.')[1]!;
  /** The same by its button, on a trip that is home; what it answered. */
  const charge = (id: string) =>
    said(
      (async () => w.press(buttonId, await w.onRecord(TRIP, id)))().then(
        (done) => {
          const notes = (done.capabilityResult as { notes?: readonly string[] })
            .notes;
          throw new Error((notes ?? []).join('\n'));
        },
      ),
    );
  /** The client's bills of a trip: stage and amounts, in the order made. */
  const known = new Set<string>();
  const bills = async () => {
    const found = [];
    for (const { recordId } of await w.all(BILL)) {
      if (known.has(recordId)) continue;
      const lines = await w.linesOf(`${BILL}_lines`, recordId);
      found.push({
        id: recordId,
        state: (await w.state(BILL, recordId))!,
        amounts: lines
          .map(({ values }) =>
            Number(values[field(`${BILL}_lines_amount`)]).toFixed(2),
          )
          .sort((a, b) => Number(b) - Number(a)),
        text: lines.map(({ values }) => JSON.stringify(values)).join(' '),
      });
    }
    return found;
  };
  const drafts = async () =>
    (await bills())
      .filter(({ state }) => state === 'draft')
      .map(({ amounts }) => amounts);
  const issue = async () => {
    const [draft] = (await bills()).filter(({ state }) => state === 'draft');
    assert.ok(draft, 'there is no draft to issue');
    await w.edit(BILL, draft.id, { document_date: today });
    await w.post(`${BILL}_action_issue`, draft.id);
    return draft.amounts;
  };
  /** The draft reviewed for Issue; the yes to it is the caller's to send. */
  const toIssue = async () => {
    const [draft] = (await bills()).filter(({ state }) => state === 'draft');
    assert.ok(draft, 'there is no draft to issue');
    await w.edit(BILL, draft.id, { document_date: today });
    const operationId = `${N}operation.${BILL}_action_issue`;
    const reviewed = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareIssueConfirmation(
        view,
        operationId,
        draft.id,
        w.company,
      ),
    );
    return () =>
      runtime.entry.run(MANAGER, (view) =>
        runtime.operationGateway.invoke(
          view,
          {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input: reviewed.review.input,
            confirmationGrant: reviewed.grant,
            idempotencyKey: randomUUID(),
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        ),
      );
  };
  /** So much of the client's billed difference is credited, and issued. */
  const give = async (amount: string) => {
    for (const { recordId } of await w.all(BILL)) {
      if (known.has(recordId)) continue;
      for (const line of await w.linesOf(`${BILL}_lines`, recordId)) {
        if (!/difference/u.test(JSON.stringify(line.values))) continue;
        const id = await w.create(
          GIVEN,
          { name: 'Credit', currency: 'CAD', document_date: today },
          { customer: client, invoice: recordId },
        );
        await w.create(
          `${GIVEN}_lines`,
          { line_number: '1', item: 'Ropes', amount },
          { parent: id, invoice_line: line.recordId },
        );
        await w.post(`${GIVEN}_action_issue`, id);
        return;
      }
    }
    throw new Error('no difference was billed');
  };
  const fresh = async () => {
    for (const { recordId } of await w.all(BILL)) known.add(recordId);
  };
  /** What "Ready to bill" tells of a trip that is home. */
  const readyRow = async (id: string) => {
    const button = (w.authored.documentGenerations as { label: string }[]).find(
      ({ label }) => label === CHARGE,
    )!;
    const all = await runtime.entry.run(MANAGER, (view) =>
      runtime.unbilledLines.ready(view, w.company, button as never),
    );
    assert.ok(all.status === 'read', all.status);
    return all.rows.find(({ recordId }) => recordId === id) ?? null;
  };
  const ready = async (id: string) => (await readyRow(id))?.amount ?? null;
  /** Runs it while the person may not do this, and gives the right back. */
  const without = async (permission: string, run: () => Promise<void>) => {
    const at = await runtime.entry.run(
      MANAGER,
      ({ tenantId, environmentId, principalId }) =>
        Promise.resolve({ tenantId, environmentId, principalId }),
    );
    const restore = await withoutPermission(
      {
        admin: w.pool,
        tenant: at.tenantId,
        environment: at.environmentId,
      } as never,
      { principal: at.principalId } as never,
      `${N}permission.${permission}`,
    );
    try {
      await run();
    } finally {
      await restore();
    }
  };
  const voided = async (type: string, id: string) =>
    said(
      (async () =>
        w.press(`${type}_action_void`, await w.onRecord(type, id, {})))(),
    );
  return {
    trip,
    errand,
    wish,
    note: (lines: readonly Charged[], currency?: string) =>
      paper(NOTE, lines, currency),
    credit: (lines: readonly Charged[], currency?: string) =>
      paper(BACK, lines, currency),
    home,
    charge,
    bills,
    drafts,
    issue,
    toIssue,
    give,
    fresh,
    ready,
    readyRow,
    without,
    voided,
  };
}
