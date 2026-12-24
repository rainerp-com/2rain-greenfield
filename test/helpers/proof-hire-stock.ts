/** PROOF-1: the pumps of `proof-hire-stock-steps.ts` in stock, on a database. */
import { COMPANY } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { HIRE, PUMP } from './proof-hire-stock-steps.js';
import {
  N,
  when,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';

export * from './proof-hire-stock-steps.js';

const op = (local: string) => `${N}operation.${local}`;

/** The depot, the place "With customers" and three pumps in stock. */
export async function stocked(
  w: ProofWorld,
  /** Another set of three beside the first, and since when it is in stock. */
  {
    code = '',
    since,
    arrive = (item, depot) => openingStock(w.world, item, depot, '3', since),
    outAt = true,
    tracking,
  }: {
    /** How the item is followed in stock, where the company follows items. */
    readonly tracking?: 'unit' | 'batch';
    /** Whether a pump names the place it stands at while it is out. */
    readonly outAt?: boolean;
    readonly code?: string;
    readonly since?: string;
    /** How the three came into stock, where it is not an opening count. */
    readonly arrive?: (item: string, depot: string) => Promise<void>;
  } = {},
) {
  const item = await w.create('item', {
    sku: `PUMP${code}`,
    name: `Pump${code}`,
    base_unit: 'EA',
    ...(tracking && { tracking: `${N}option.item_tracking_${tracking}` }),
  });
  const place = (code: string, name: string) =>
    w.create('location', { code, name, type: `${N}option.warehouse` });
  const depot = await place(`DEPOT${code}`, `Depot${code}`);
  const out = await place(`OUT${code}`, `With customers${code}`);
  await arrive(item, depot);
  const pump = (name: string) =>
    w.create(
      PUMP,
      { name: name + code },
      { stock_item: item, kept_at: depot, ...(outAt && { out_at: out }) },
    );
  const [p1, p2, p3] = [
    await pump('P-1'),
    await pump('P-2'),
    await pump('P-3'),
  ];
  /** Pieces at the Depot / pieces with customers, by the stock's own page. */
  const pieces = async () => {
    const rows = await w.world.list(`${N}query.posted_stock_balance_list`);
    const at = (place: string) =>
      rows
        .filter((r) =>
          [item, place].every((id) => Object.values(r.values).includes(id)),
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

  const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
  const hire = async (
    customer: string,
    starts: string,
    ends: string,
    name = `Hire from ${starts}`,
  ) => {
    const id = await w.create(
      HIRE,
      {
        name,
        currency: 'CAD',
        starts_at: when(starts),
        ends_at: when(ends),
      },
      { customer },
    );
    let booking: Booked | undefined;
    const step = async (verb: string, args: Json, other?: string) => {
      // What moves in stock is reviewed first, as the page does it.
      const moves = ['start', 'return', 'exchange'].includes(verb)
        ? await w.world.runtime.entry.run(manager, (view) =>
            w.world.runtime.operationGateway.previewUnitStock(
              view,
              op(`${HIRE}_pump_${verb}`),
              id,
              booking!.bookingId,
              COMPANY,
              ...(other ? ([other] as const) : []),
            ),
          )
        : null;
      const done = await w.press(
        `${HIRE}_pump_${verb}`,
        await w.onRecord(HIRE, id, { ...args, ...moves?.arguments }),
      );
      if (verb !== 'changeInterval' && verb !== 'cancel')
        booking = done.capabilityResult as unknown as Booked;
      return done;
    };
    const now = () => ({
      bookingId: booking!.bookingId,
      bookingRevision: booking!.revision,
    });
    /** When it happened, where the person types an earlier time. */
    const happened = (at?: string) =>
      at ? { effectiveAt: at, reason: 'Written down later' } : { reason: null };
    return {
      id,
      booking: () => booking,
      move: (action: string) => w.move(HIRE, id, action),
      hold: (unit: string, from = starts, to = ends) =>
        step('hold', {
          resourceId: unit,
          quantity: '1',
          interval: { kind: 'time', start: from, end: to },
        }),
      confirm: () => step('confirm', now()),
      cancel: () => step('cancel', { ...now(), reason: null }),
      out: (at?: string) => step('start', { ...now(), ...happened(at) }),
      back: (at?: string) => step('return', { ...now(), ...happened(at) }),
      exchange: (other: string, at?: string) =>
        step(
          'exchange',
          { ...now(), replacementResourceId: other, ...happened(at) },
          other,
        ),
      /** Reads the booking again, where another press moved it. */
      refresh: async () => {
        const { rows } = await w.pool.query<{ revision: number }>(
          'SELECT revision FROM platform.booking_commitments WHERE booking_id=$1',
          [booking!.bookingId],
        );
        booking = { ...booking!, revision: rows[0]!.revision };
      },
      step,
      now,
      amounts: () => w.amounts(id),
      generate: () => w.generate(HIRE, id),
      page: () => w.page(HIRE, id),
    };
  };
  /** Agreed and booked. */
  const booked = async (
    customer: string,
    unit: string,
    starts: string,
    ends: string,
  ) => {
    const one = await hire(customer, starts, ends);
    await one.move('agree');
    await one.hold(unit);
    await one.confirm();
    return one;
  };
  return { item, depot, out, pump, p1, p2, p3, pieces, hire, booked };
}
/** The code and sentence a press is refused with, or 'done'. */
export const refusal = (run: Promise<unknown>) =>
  run.then(
    () => 'done',
    (error: Error & { code?: string }) =>
      `${String(error.code)} ${error.message}`,
  );
