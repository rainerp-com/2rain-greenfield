import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import {
  entity,
  JOB,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';
import type { PartForRecordWorld } from './part-for-record-world.js';

const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));

/** WAITING-STOCK-1: what a person does with goods that name no record. */
export function waitingSteps(w: PartForRecordWorld) {
  let trucks = 0;
  /** An order and its arrival made ready: `quantity` for nobody. */
  const truck = async (item: string, quantity: string) => {
    trucks += 1;
    const order = await w.order(`Shelf order ${String(trucks)}`, [
      { item, quantity },
    ]);
    return w.arrival(`Shelf truck ${String(trucks)}`, order.recordId, [
      { item, quantity, origin: order.lines[0]!, cost: '3' },
    ]);
  };
  const line = async (id: string) =>
    (await w.world.read(`${JOB}_lines`, id)).revision;
  return {
    truck,
    bring: async (item: string, quantity: string) => {
      const arrived = await truck(item, quantity);
      await w.receive(arrived);
      return arrived;
    },
    /** What is held for the first line of each job. */
    held: async (...jobs: readonly { readonly lines: readonly string[] }[]) => {
      const holds = await w.holds();
      return jobs.map(({ lines }) =>
        holds
          .filter((h) => h.line === lines[0])
          .reduce((sum, h) => sum + Number(h.quantity), 0),
      );
    },
    take: async (recordId: string) => {
      const slip = await w.takeSlip(recordId);
      await w.confirmTake(slip);
      return slip;
    },
    /** All a slip took, put back; its return. */
    putBack: async (slip: string) => {
      const { recordId } = w.succeeded(
        await w.press(STOCK.putBackOperationId, { recordId: slip }),
      );
      await w.posted(STOCK.returnOperationId, recordId);
      return recordId;
    },
    remove: async (id: string) =>
      w.succeeded(
        await w.world.invoke(`${JOB}_lines_archive`, {
          recordId: id,
          expectedRevision: await line(id),
        }),
      ),
  };
}
