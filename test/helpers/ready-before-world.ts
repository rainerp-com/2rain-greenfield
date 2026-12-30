/** CLOSE-LIST-1: the company of `ready-before-designs.ts`, running: its presses,
 * what they are refused with, and the reasons that were kept. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { GonePast } from '../../packages/canonical-model/src/ready-before.js';
import { duringPress } from '../../packages/runtime/src/ready-before-press.js';
import {
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_REQUEST_VERSION,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  NS,
  type Json,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';

export * from './ready-before-designs.js';

export function kilnWorld(w: MonthlyBooksWorld) {
  const as = <T>(actor: string, work: (view: never) => Promise<T>) =>
    w.app.runtime.entry.run(
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
      (view) => work(view as never),
    );
  /** One press of a page, going past these lists. */
  const press = (
    local: string,
    input: Json,
    {
      past = [] as readonly GonePast[],
      actor = 'manager',
      key = randomUUID() as string,
      channel = 'UI' as 'UI' | 'AGENT',
    } = {},
  ) =>
    as(actor, async (view) => {
      const { operationGateway, operationMediation } = w.app.runtime;
      const operationId = `${NS}:operation.${local}`;
      const operation = parsePinnedOperationCatalog(
        (view as { projections: { operation: { payload: unknown } } })
          .projections.operation.payload,
      ).find((one) => one.operationId === operationId);
      assert.ok(operation, operationId);
      const grant =
        operation.confirmation === 'humanRequired'
          ? await duringPress(
              {
                view,
                operationId,
                input: input as never,
                past,
                byPerson: true,
              },
              () =>
                Promise.resolve(
                  operationMediation.issueConfirmationGrant(
                    view,
                    operationId,
                    input as never,
                  ),
                ),
            )
          : null;
      const plain = operationMediation.issueInvocation(view, channel);
      return operationGateway.invoke(
        view,
        {
          schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
          operationId,
          input,
          idempotencyKey: key,
          confirmationGrant: grant,
        },
        past.length ? operationMediation.goingPast(view, plain, past) : plain,
      );
    });
  const refusal = async (work: Promise<unknown>): Promise<string> => {
    try {
      await work;
    } catch (error) {
      return String((error as Error).message);
    }
    return assert.fail('it was let through');
  };
  const standing = (
    local: string,
    recordId: string,
    { input = {} as Json, actor = 'manager', company = COMPANY as string } = {},
  ) =>
    as(actor, (view) =>
      w.app.runtime.readyBefore.standing(view, {
        operationId: `${NS}:operation.${local}`,
        recordId,
        company,
        input,
      }),
    );
  /** Every reason that was kept, and every answer. */
  const kept = async () =>
    (
      await w.pool.query<{ said: string }>(
        `SELECT concat_ws(' | ', check_label, open_rows, through_day, reason) AS said
           FROM platform.ready_before_answers WHERE company_id = $1 ORDER BY recorded_at, check_label`,
        [COMPANY],
      )
    ).rows.map(({ said }) => said);
  const made = async (
    type: string,
    values: Readonly<Record<string, string>>,
    relations: Readonly<Record<string, string>> = {},
    company: string = COMPANY,
  ) => {
    const recordId = randomUUID();
    const answer = await press(`${type}_create`, {
      recordId,
      legalEntityId: company,
      values: Object.fromEntries(
        Object.entries(values).map(([name, value]) => [
          `${NS}:field.${type}_${name}`,
          value,
        ]),
      ),
      relations: Object.fromEntries(
        Object.entries(relations).map(([name, value]) => [
          `${NS}:relation.${type}_${name}`,
          value,
        ]),
      ),
    });
    assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
    return recordId;
  };
  return { as, press, refusal, standing, kept, made };
}
