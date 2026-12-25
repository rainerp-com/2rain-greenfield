/**
 * RETURN-PART-2, review round 1: the steps the rollback tests share, over a
 * record type an owner builds in Customize whose slips come back whole until
 * `partReturns` ships the change. (A repair order is a test case only.)
 */
import assert from 'node:assert/strict';

import {
  lineStockPositionRead,
  slipStockPositionRead,
} from '../../packages/postgres-provider/src/line-stock-position-read.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { ent, lineStockMember, op } from './line-stock-fixture.js';
import {
  MANAGER,
  NS,
  SLIP,
  type prepareLineStockWorld,
} from './line-stock-world.js';

export const HOST = ent('repair_order');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = `${NS}operation.custom_repair_order_lines_stock_return_put_back`;

export const HOLDING = {
  on: [op('repair_order_action_parts_used')],
  releaseOn: [
    op('repair_order_action_cancel'),
    op('repair_order_action_invoice'),
    op('repair_order_action_reopen'),
  ],
};

export async function putBackSteps(
  w: Awaited<ReturnType<typeof prepareLineStockWorld>>,
) {
  const kit = await w.stockItem('KIT-1', '60');
  const gateway = () => w.app.runtime.queryGateway;
  const order = async (recordId: string, lineId: string) => {
    const [table] = await w.app.runtime.entry.run(MANAGER, (view) =>
      lineStockPositionRead(gateway())(view, COMPANY, {
        entityId: HOST,
        recordId,
      }),
    );
    assert.ok(table?.status === 'ready', JSON.stringify(table));
    const l = table.lines.find((line) => line.lineId === lineId)!;
    return [l.ordered, l.taken, l.putBack, l.notAgain ?? '0', l.owed];
  };
  const slipLines = async (slipId: string) => {
    const slip = await w.app.runtime.entry.run(MANAGER, (view) =>
      slipStockPositionRead(gateway())(view, COMPANY, {
        entityId: SLIP,
        recordId: slipId,
      }),
    );
    assert.ok(slip?.status === 'ready', JSON.stringify(slip));
    return slip.lines;
  };
  const takeAll = async (recordId: string) => {
    w.succeeded(await w.take(recordId));
    const slip = (await w.slips(recordId)).find((s) =>
      s.state.endsWith('_ready'),
    )!;
    w.succeeded(await w.post(await w.review(slip.id)));
    return slip.id;
  };
  const draftBack = async (
    slipId: string,
    input: Record<string, unknown> = {},
  ) =>
    w.succeeded(
      await w.world.invoke(PUT_BACK, {
        recordId: slipId,
        ...input,
      } as Record<string, ImmutableJsonValue>),
    ).recordId;
  const confirmBack = async (returnId: string) => {
    const reviewed = await w.review(returnId, RETURN);
    w.succeeded(await w.post(reviewed, RETURN));
    return reviewed.review.summary;
  };
  const part = async (slipId: string, quantity: string, sendAgain: boolean) =>
    draftBack(slipId, {
      quantities: [{ lineId: (await slipLines(slipId))[0]!.lineId, quantity }],
      sendAgain,
    });
  const rollback = async (service = w.opened.service) => {
    try {
      return (await service.rollback()).status;
    } catch (error) {
      const e = error as { code?: string; message?: string };
      return `${String(e.code)}: ${String(e.message)}`;
    }
  };
  const partReturns = () =>
    w.ship(lineStockMember({ noun: 'parts' }, { partReturns: true }));
  /** The same lines take stock again, whole slips only: a draft, not shipped. */
  const wholeAgain = () =>
    w.opened.service.draft(lineStockMember({ noun: 'parts' }), 'visualBuilder');
  const remark = (label: string) =>
    w.ship({
      kind: 'addField',
      entity: HOST,
      field: { label, type: 'text' },
    });
  const newOrder = async (name: string, qty: string) => {
    const o = await w.order(name, [{ description: 'Kits', qty, item: kit }]);
    return { id: o.recordId, line: o.lineIds[0]! };
  };

  return {
    order,
    takeAll,
    confirmBack,
    draftBack,
    part,
    rollback,
    partReturns,
    wholeAgain,
    remark,
    newOrder,
  };
}
