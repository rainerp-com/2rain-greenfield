import type { PartForRecordWorld } from './part-for-record-world.js';

/** WAITING-STOCK-1: what a person does with goods that name no record. */
export function waitingSteps(w: PartForRecordWorld) {
  let trucks = 0;
  /** An order and its arrival made ready: `quantity` for nobody. */
  const truck = async (item: string, quantity: string, at?: string) => {
    trucks += 1;
    const order = await w.order(`Shelf order ${String(trucks)}`, [
      { item, quantity },
    ]);
    return w.arrival(`Shelf truck ${String(trucks)}`, order.recordId, [
      { item, quantity, origin: order.lines[0]!, cost: '3', ...(at && { at }) },
    ]);
  };
  return {
    truck,
    bring: async (item: string, quantity: string, at?: string) => {
      const arrived = await truck(item, quantity, at);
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
  };
}
