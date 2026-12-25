/** SEVERAL-UNITS-1: one order and its units, on a database, each step reviewed as its page does it. */
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import {
  N,
  field,
  relation,
  when,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { ORDER, PUMP, UNIT } from './several-units-steps.js';

export * from './several-units-steps.js';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

export async function severalUnits(w: ProofWorld) {
  await w.books();
  const item = await w.create('item', {
    sku: 'PUMP',
    name: 'Pump',
    base_unit: 'EA',
  });
  const place = (code: string, name: string) =>
    w.create('location', { code, name, type: `${N}option.warehouse` });
  const depot = await place('DEPOT', 'Depot');
  const out = await place('OUT', 'With customers');
  await openingStock(w.world, item, depot, '3');
  const pump = (name: string) =>
    w.create(PUMP, { name }, { stock_item: item, kept_at: depot, out_at: out });
  const pumps = [await pump('P-1'), await pump('P-2'), await pump('P-3')];
  /** Pieces at the depot / with customers, by the stock's own list. */
  const pieces = async () => {
    const rows = await w.world.list(`${N}query.posted_stock_balance_list`);
    const at = (where: string) =>
      rows
        .filter((r) =>
          [item, where].every((id) => Object.values(r.values).includes(id)),
        )
        .reduce(
          (sum, r) =>
            sum +
            Number(
              Object.entries(r.values).find(([k]) => /quantity/u.test(k))?.[1],
            ),
          0,
        );
    return `${String(at(depot))}/${String(at(out))}`;
  };
  const order = async (customer: string, name = 'Order') => {
    const id = await w.create(ORDER, { name, currency: 'CAD' }, { customer });
    let lines = 0;
    /** One line of the order: a unit with dates of its own. */
    const unit = async (starts: string, ends: string) => {
      const line = randomUUID();
      await w.press(`${UNIT}_create`, {
        recordId: line,
        legalEntityId: COMPANY,
        values: {
          [field(`${UNIT}_line_number`)]: String((lines += 1)),
          [field(`${UNIT}_what`)]: `Unit ${String(lines)}`,
          [field(`${UNIT}_starts_at`)]: when(starts),
          [field(`${UNIT}_ends_at`)]: when(ends),
        },
        relations: { [relation(`${UNIT}_parent`)]: id },
      });
      let booking: Booked | undefined;
      const step = async (verb: string, args: Json, other?: string) => {
        const moves = ['start', 'return', 'exchange'].includes(verb)
          ? await w.world.runtime.entry.run(manager, (view) =>
              w.world.runtime.operationGateway.previewUnitStock(
                view,
                `${N}operation.${UNIT}_pump_${verb}`,
                line,
                booking!.bookingId,
                COMPANY,
                ...(other ? ([other] as const) : []),
              ),
            )
          : null;
        const done = await w.press(
          `${UNIT}_pump_${verb}`,
          await w.onRecord(UNIT, line, { ...args, ...moves?.arguments }),
        );
        if (verb !== 'cancel')
          booking = done.capabilityResult as unknown as Booked;
        return done;
      };
      const now = () => ({
        bookingId: booking!.bookingId,
        bookingRevision: booking!.revision,
      });
      return {
        line,
        move: (action: string) => w.move(UNIT, line, action),
        hold: (what: string) =>
          step('hold', {
            resourceId: what,
            quantity: '1',
            interval: { kind: 'time', start: starts, end: ends },
          }),
        confirm: () => step('confirm', now()),
        cancel: () => step('cancel', { ...now(), reason: null }),
        out: () => step('start', { ...now(), reason: null }),
        back: () => step('return', { ...now(), reason: null }),
        exchange: (other: string) =>
          step(
            'exchange',
            { ...now(), replacementResourceId: other, reason: null },
            other,
          ),
        page: () => w.page(UNIT, line),
      };
    };
    return { id, unit, move: (a: string) => w.move(ORDER, id, a) };
  };
  return { item, depot, out, pumps, pieces, order };
}
