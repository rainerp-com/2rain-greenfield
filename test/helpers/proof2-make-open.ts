/**
 * PROOF-2, SCENARIOS-MAKE.md: a company whose owner's changes are compiled as
 * the installed application (`proof2-repair-world.ts`), with its books, its
 * pages and the moves that also move another record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import {
  moveDeclaresLinkedStep,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { N, type Json } from './proof-names.js';
import { words } from './proof-world.js';
import { withRepairWorld, type RepairWorld } from './proof2-repair-world.js';
import type { Step } from './three-in-one-setup.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };

function pages(w: RepairWorld) {
  const { app } = w;
  const books = async () => {
    const company = async (args: Json) =>
      w.onRecord('legal_entity', COMPANY, args);
    await w.press(
      'bookkeeping_books_start_set',
      await company({ date: '2020-01-01', expectedPrior: '' }),
    );
    await w.press(
      'bookkeeping_chart_setup',
      await company({ starter: 'canada', version: '3', jurisdiction: 'CA' }),
    );
  };
  const urlOf = (type: string, recordId: string) => {
    const url = new URL('/', app.baseUrl);
    url.searchParams.set('surface', `${N}surface.${type}_detail`);
    url.searchParams.set('record', recordId);
    url.searchParams.set(
      `${N}parameter.${type}_get_legal_entity_scope`,
      COMPANY,
    );
    return url;
  };
  /** The record's own page, as words. */
  const page = async (type: string, recordId: string) =>
    words(await (await fetch(urlOf(type, recordId), MANAGER)).text());
  /** A move, reviewed first where it also moves another record. */
  const move = async (type: string, recordId: string, action: string) => {
    const operationId = `${N}operation.${type}_action_${action}`;
    const { runtime } = app;
    const both = await runtime.entry.run(MANAGER, (view) =>
      Promise.resolve(moveDeclaresLinkedStep(view, operationId)),
    );
    if (!both) return w.move(type, recordId, action);
    const reviewed = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.prepareMoveReview(
        view,
        runtime.operationMediation.issueInvocation(view, 'UI'),
        operationId,
        recordId,
        COMPANY,
      ),
    );
    if (!reviewed.grant)
      throw new Error(`refused at the review: ${JSON.stringify(reviewed)}`);
    const done = await runtime.entry.run(MANAGER, (view) =>
      runtime.operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input: reviewed.input ?? null,
          idempotencyKey: randomUUID(),
          confirmationGrant: reviewed.grant ?? null,
        },
        runtime.operationMediation.issueInvocation(view, 'UI'),
      ),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return done;
  };
  return { ...w, books, urlOf, page, move };
}
export type MakeWorld = ReturnType<typeof pages>;
export const withMakeWorld = (
  slug: string,
  steps: readonly Step[],
  run: (world: MakeWorld) => Promise<void>,
  place?: Parameters<typeof withRepairWorld>[3],
  papers?: boolean,
) => withRepairWorld(slug, steps, (w) => run(pages(w)), place, papers);
