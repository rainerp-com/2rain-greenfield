// postgres-suite: postgres-282 (estimate 150 s)
/**
 * TAKE-OFFER-1: Take and Put back are offered only at the record steps the
 * owner declared, read on the real record and slip pages, and a direct
 * request at any other step is still refused by the server, naming the step.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { prepareLineStockWorld, TAKE } from '../helpers/line-stock-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NS = 'northstar.app';
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const DETAIL = `${NS}:surface.custom_repair_order_detail`;
const SLIP_DETAIL = `${NS}:surface.custom_repair_order_lines_stock_slip_detail`;
/** A pressable control with exactly these words. */
const control = (label: string) =>
  new RegExp(`<(button|a)\\b[^>]*>\\s*${label}\\s*</\\1>`, 'u');
const TAKE_CONTROL = control('Take parts from stock');
const PUT_BACK_CONTROL = control('Prepare return');

const refusal = async (run: () => Promise<unknown>) => {
  try {
    const r = (await run()) as {
      outcome?: string;
      error?: { message?: string };
    };
    return r.outcome === 'succeeded'
      ? 'succeeded'
      : String(r.error?.message ?? r.outcome);
  } catch (error) {
    return String((error as Error).message);
  }
};

test(
  'TAKE-OFFER-1: Take and Put back are offered only at the declared record steps',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'line-stock-offer',
      async ({ connection, pool }) => {
        const w = await prepareLineStockWorld(
          connection,
          pool,
          'line-stock-offer',
          {
            member: {
              returnPanel: true,
              take: {
                when: 'button',
                inStates: [`${NS}:state.custom_repair_order_parts_used`],
              },
            },
          },
        );
        try {
          const page = async (surface: string, record: string) => {
            const scope = surface
              .replace(':surface.', ':parameter.')
              .replace(/_detail$/u, '_get_legal_entity_scope');
            const response = await fetch(
              `${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}&${encodeURIComponent(scope)}=${COMPANY}`,
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            const html = await response.text();
            assert.equal(response.status, 200, html);
            return html;
          };
          /** A press from a page opened earlier, as plain words. */
          const press = async (
            surface: string,
            record: string,
            action: string,
          ) => {
            const scope = surface
              .replace(':surface.', ':parameter.')
              .replace(/_detail$/u, '_get_legal_entity_scope');
            const response = await fetch(
              `${w.app.baseUrl}/?surface=${encodeURIComponent(surface)}&record=${record}&${encodeURIComponent(scope)}=${COMPANY}`,
              {
                method: 'POST',
                headers: {
                  cookie: 'northstar-demo-actor=manager',
                  origin: w.app.baseUrl,
                  'content-type': 'application/x-www-form-urlencoded',
                },
                body: new URLSearchParams({
                  compositionAction: `${NS}:action.${action}`,
                }),
              },
            );
            return (await response.text())
              .replace(/<[^>]+>/gu, ' ')
              .replace(/\s+/gu, ' ');
          };
          const move = async (
            recordId: string,
            local: string,
            revision: number,
          ) =>
            w.succeeded(
              await w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: revision,
              }),
            );
          const job = await w.order('JOB-1', [
            { description: 'Hose', qty: '2', item: w.item },
          ]);
          // Its own record, so a slip wrongly prepared here reaches no later case.
          const draft = await w.order('JOB-0', [
            { description: 'Valve', qty: '1', item: w.item },
          ]);
          let slipId = '';

          await t.test(
            'a record at an earlier step shows no Take, and a direct Take is refused naming the step',
            async () => {
              const html = await page(DETAIL, draft.recordId);
              assert.match(html, /JOB-0/u);
              assert.doesNotMatch(
                html,
                TAKE_CONTROL,
                'Take is offered at a step that refuses it',
              );
              assert.equal(
                await refusal(() => w.take(draft.recordId)),
                'Parts can be taken only while the Repair order is Parts used.',
                'a direct Take at another step was not refused',
              );
              assert.match(
                await press(DETAIL, draft.recordId, TAKE),
                /Parts can be taken only while the Repair order is Parts used\. Nothing was changed\./u,
                'an old page’s Take does not say which step it needs',
              );
              assert.deepEqual(await w.slips(draft.recordId), []);
            },
          );

          await t.test('at the declared step both are offered', async () => {
            await move(job.recordId, 'parts_used', 1);
            assert.match(
              await page(DETAIL, job.recordId),
              TAKE_CONTROL,
              'Take is not offered at its declared step',
            );
            w.succeeded(await w.take(job.recordId));
            const [slip] = await w.slips(job.recordId);
            slipId = slip!.id;
            w.succeeded(await w.post(await w.review(slipId)));
            const slipPage = await page(SLIP_DETAIL, slipId);
            assert.match(
              slipPage,
              PUT_BACK_CONTROL,
              'Put back is not offered at a take step',
            );
            // REPAIR-EDGES-1: Take acts on the order, not on its own slip.
            assert.doesNotMatch(
              slipPage,
              new RegExp(`data-operation-id="${NS}:operation.${TAKE}"`, 'u'),
              'the slip’s own page offers a Take that can only be refused',
            );
          });

          await t.test(
            'after the step neither is offered, and a direct Put back is refused naming the step',
            async () => {
              await move(job.recordId, 'done', 2);
              assert.doesNotMatch(
                await page(DETAIL, job.recordId),
                TAKE_CONTROL,
                'Take is offered after the take step',
              );
              assert.doesNotMatch(
                await page(SLIP_DETAIL, slipId),
                PUT_BACK_CONTROL,
                'Put back is offered after the take step',
              );
              assert.equal(
                await refusal(() =>
                  w.world.invoke(PUT_BACK, { recordId: slipId }),
                ),
                'Parts can be put back only while the Repair order is Parts used.',
                'a direct Put back at another step was not refused',
              );
              assert.match(
                await press(SLIP_DETAIL, slipId, PUT_BACK),
                /Parts can be put back only while the Repair order is Parts used\. Nothing was changed\./u,
                'an old page’s Put back does not say which step it needs',
              );
              assert.equal(await w.onHand(), 8);
            },
          );
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
