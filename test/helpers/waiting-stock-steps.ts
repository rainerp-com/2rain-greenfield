import { randomUUID } from 'node:crypto';

import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, JOB, ns } from './part-for-record-designs.js';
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
  /** A count that finds so many of each item, up to its Post. */
  const countedAll = async (
    ...found: readonly (readonly [item: string, physical: string])[]
  ) => {
    const id = randomUUID();
    const option = (name: string) => `${ns}option.stock_count_${name}`;
    await w.world.create(
      'stock_count',
      {
        kind: option('kind_initial'),
        state: option('state_draft'),
        location_id: w.main,
        counted_at: new Date().toISOString(),
        reason_code: 'PHYSICAL_COUNT',
        reason_narrative: 'Monthly count',
        count_type: option('count_type_opening'),
        counting_mode: option('counting_mode_open'),
      },
      {},
      id,
    );
    for (const [index, [item, physical]] of found.entries())
      await w.world.create(
        'stock_count_line',
        {
          line_number: String(index + 1),
          item_id: item,
          unit_id: 'EA',
          physical_quantity: physical,
          expected_quantity: '0',
          counted_quantity: '0',
          variance_quantity: '0',
        },
        { session: id },
      );
    const press = async (
      action: string,
      revision: number,
      /** In the books: what the page of the count showed and carries along. */
      read: Readonly<Record<string, ImmutableJsonValue>> = {},
    ) =>
      w.succeeded(
        await w.world.invoke(`stock_count_${action}`, {
          recordId: id,
          expectedRevision: revision,
          ...read,
        }),
      ).revision;
    const revision = await press('review', await press('start', 1));
    return {
      recordId: id,
      preview: () =>
        w.runtime.entry.run(w.manager, (view) =>
          w.runtime.operationGateway.previewTaskStep(
            view,
            `${ns}operation.stock_count_post`,
            {
              recordId: id,
              expectedRevision: revision,
              company: COMPANY,
            },
          ),
        ),
      post: (read?: Readonly<Record<string, ImmutableJsonValue>>) =>
        press('post', revision, read),
    };
  };
  return {
    truck,
    countedAll,
    /** The same of one item. */
    counted: (item: string, physical: string) => countedAll([item, physical]),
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
