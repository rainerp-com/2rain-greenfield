/** SEVERAL-UNITS-1: one order and its units, on a database, each step reviewed as its page does it. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { moveUnbilledWarning } from '../../apps/web/src/move-unbilled-warning.js';
import { COMPANY } from '../agent/agent-world.js';
import { openingStock } from '../agent/arrange.js';
import { put } from './hire-corrections.js';
import {
  N,
  field,
  relation,
  when,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';
import { INVOICE, ORDER, PUMP, RULE, UNIT } from './several-units-steps.js';

export * from './several-units-steps.js';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

export async function severalUnits(
  w: ProofWorld,
  stocked = '3',
  /** Since when they are in stock. */
  since?: string,
  /** Another set of pumps beside the first, in the same books. */
  code = '',
  /** Each piece has the number of its pump, P-1 and so on; or all are of one
   * lot, L-7, and every pump is called that. */
  numbered: boolean | 'lot' = false,
) {
  if (!code) await w.books();
  const item = await w.create('item', {
    sku: `PUMP${code}`,
    name: `Pump${code}`,
    base_unit: 'EA',
    ...(numbered && {
      tracking: `${N}option.item_tracking_${numbered === 'lot' ? 'batch' : 'unit'}`,
    }),
  });
  const place = (code: string, name: string) =>
    w.create('location', { code, name, type: `${N}option.warehouse` });
  const depot = await place(`DEPOT${code}`, `Depot${code}`);
  const out = await place(`OUT${code}`, `With customers${code}`);
  if (numbered === true)
    for (let k = 1; k <= Number(stocked); k += 1)
      await openingStock(w.world, item, depot, '1', since, `P-${String(k)}`);
  else
    await openingStock(
      w.world,
      item,
      depot,
      stocked,
      since,
      numbered ? 'L-7' : undefined,
    );
  const pump = (name: string) =>
    w.create(PUMP, { name }, { stock_item: item, kept_at: depot, out_at: out });
  const pumps = [];
  for (const name of ['P-1', 'P-2', 'P-3'])
    pumps.push(await pump(numbered === 'lot' ? 'L-7' : name));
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
  const amounts = (w.authored().fields as Json[]).some(
    (f) => f.fieldId === field(`${UNIT}_amount`),
  );
  const order = async (customer: string, name = 'Order', more: Json = {}) => {
    const id = await w.create(
      ORDER,
      { name, currency: 'CAD', ...more },
      { customer },
    );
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
          ...(amounts && { [field(`${UNIT}_amount`)]: '5' }),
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
        /** Its booking was written this many times by something else. */
        written: (times: number) => {
          booking = { ...booking!, revision: booking!.revision + times };
        },
        hold: (what: string) =>
          step('hold', {
            resourceId: what,
            quantity: '1',
            interval: { kind: 'time', start: starts, end: ends },
          }),
        confirm: () => step('confirm', now()),
        cancel: () => step('cancel', { ...now(), reason: null }),
        /** Now, or written down now for an earlier time. */
        out: (effectiveAt?: string) =>
          step('start', {
            ...now(),
            ...(effectiveAt
              ? { effectiveAt, reason: 'Written down later' }
              : { reason: null }),
          }),
        /** Now, or written down now for an earlier time. */
        back: (effectiveAt?: string) =>
          step('return', {
            ...now(),
            ...(effectiveAt
              ? { effectiveAt, reason: 'Written down later' }
              : { reason: null }),
          }),
        exchange: (other: string) =>
          step(
            'exchange',
            { ...now(), replacementResourceId: other, reason: null },
            other,
          ),
        page: () => w.page(UNIT, line),
        /** Taken off the order; the refusal in words when it may not. */
        remove: async () =>
          w.tried(`${UNIT}_archive`, await w.onRecord(UNIT, line)),
      };
    };
    return { id, unit, move: (a: string) => w.move(ORDER, id, a) };
  };
  /** Held, confirmed and handed over at the clock, one after the other. */
  const goesOut = async (
    unit: Awaited<ReturnType<Awaited<ReturnType<typeof order>>['unit']>>,
    name: string,
  ) => {
    const thing = await pump(name);
    await unit.hold(thing);
    await unit.confirm();
    return { out: unit.out, thing };
  };
  /** What Generate charges on the order says before the yes. */
  const preview = (id: string) =>
    w.world.runtime.entry.run(manager, async (view) => {
      const shown = await w.world.runtime.operationGateway.previewTaskStep(
        view,
        GENERATE,
        {
          recordId: id,
          expectedRevision: await w.revision(ORDER, id),
          company: COMPANY,
        },
      );
      return shown?.kind === 'preview'
        ? [shown.summary, ...shown.rows.map((row) => row.join(' | '))].join(
            '\n',
          )
        : JSON.stringify(shown);
    });
  /** The charge so far of a record, as its page and the lists read it. */
  const soFar = (type: string, id: string, due = false) =>
    w.world.runtime.entry.run(manager, async (view) => {
      const { chargesSoFar } = w.app.runtime;
      const read = await chargesSoFar.read(view, {
        quoteQueryId: chargesSoFar.quoteFor(view, `${N}entity.${type}`)!,
        records: [{ recordId: id, revision: await w.revision(type, id) }],
        company: COMPANY,
        due,
      });
      assert.equal(read.status, 'read');
      return (read as Extract<typeof read, { status: 'read' }>).cells[id]!;
    });
  /** What a person who closes the order is told before the yes. */
  const closing = (id: string) =>
    w.world.runtime.entry.run(manager, async (view) =>
      String(
        await moveUnbilledWarning(view, w.app.runtime.chargesSoFar, {
          entityId: `${N}entity.${ORDER}`,
          operationId: `${N}operation.${ORDER}_action_close`,
          recordId: id,
          revision: await w.revision(ORDER, id),
          company: COMPANY,
        }),
      ),
    );
  /** The same on the page itself, with all else that is said there. */
  const closingPage = async (id: string) => {
    const url = w.urlOf(ORDER, id);
    const answer = await fetch(url, {
      method: 'POST',
      redirect: 'manual',
      headers: { ...manager.headers, origin: url.origin },
      body: new URLSearchParams({
        operationId: `${N}operation.${ORDER}_action_close`,
        recordId: id,
        expectedRevision: String(await w.revision(ORDER, id)),
      }),
    });
    return (await answer.text()).replace(/<[^>]+>|\s+/gu, ' ');
  };
  /** What the lines of an invoice say, with their amounts. */
  const said = async (invoice: string) =>
    (await w.linesOf(INVOICE, invoice))
      .map(
        ({ values }) =>
          `${String(values[field(`${INVOICE}_lines_item`)])} = ${String(values[field(`${INVOICE}_lines_amount`)])}`,
      )
      .sort();
  return {
    item,
    depot,
    out,
    pump,
    pumps,
    pieces,
    order,
    goesOut,
    preview,
    closing,
    closingPage,
    soFar,
    said,
  };
}
/** Orders without stages (`OPEN_STEPS`), whose units are held and confirmed. */
export async function openOrders(w: ProofWorld) {
  const sixDaysAgo = new Date(Date.now() - 6 * 86_400_000).toISOString();
  const s = await severalUnits(w, '70', sixDaysAgo);
  const alder = await w.party('Alder');
  let made = 0;
  const ordered = async (...ends: readonly (readonly [string, string])[]) => {
    const one = await s.order(alder, `Order ${String((made += 1))}`);
    const units = [];
    for (const [k, [from, to]] of ends.entries()) {
      const unit = await one.unit(from, to);
      await s.goesOut(unit, `M-${String(made)}${String(k + 1)}`);
      units.push(unit);
    }
    return { ...one, units };
  };
  const cents = async (line: string) =>
    (await w.charges(line, INVOICE)).map((c) => c.cents);
  const invoicesOf = async (...lines: readonly string[]) => [
    ...new Set(
      (
        await Promise.all(lines.map((line) => w.charges(line, INVOICE)))
      ).flatMap((some) => some.map((c) => c.invoice)),
    ),
  ];
  const generate = (id: string) => w.generate(ORDER, id);
  /** 90.00 a day, on the unit whose page has the price form. */
  const prices = (line: string) =>
    w.publish(UNIT, line, RULE, { day: '90', week: '630', fourWeek: '2520' });
  /** Its return and then its hand-over put right as if neither had happened. */
  const neverOut = async (line: string) => {
    const url = w.urlOf(UNIT, line);
    for (const what of ['return', 'hand-over']) {
      const taken = await put(
        {
          post: async (values: Record<string, string>) => {
            const answer = await fetch(url, {
              method: 'POST',
              redirect: 'manual',
              headers: {
                cookie: 'northstar-demo-actor=manager',
                origin: url.origin,
              },
              body: new URLSearchParams(values),
            });
            return { status: answer.status, html: await answer.text() };
          },
        } as never,
        'never',
        undefined,
        `${UNIT}_pump`,
      );
      assert.match(await taken.press(), /data-task-result|: done/u, what);
      await w.clock(Date.now());
    }
  };
  return {
    ...s,
    alder,
    ordered,
    cents,
    invoicesOf,
    generate,
    prices,
    neverOut,
  };
}
export const GENERATE = `${N}operation.${ORDER}_billing_generate`;
