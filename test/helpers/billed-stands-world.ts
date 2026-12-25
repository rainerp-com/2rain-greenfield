/**
 * BILLED-STANDS-1: a day on the repairs and projects of
 * `billed-stands-fixture.ts`, by the operations their pages press.
 */
import { AGREED, COSTS, CREDIT, REPAIR } from './billed-stands-fixture.js';
import type { Json } from './proof-names.js';
import { BILL } from './proof2-make-contract.js';
import { day, office, refused } from './proof2-make-deal.js';
import type { MakeWorld } from './proof2-make-open.js';

export async function standsWorld(w: MakeWorld) {
  await w.books();
  const customer = await w.party('Customer A');
  const o = office(w, customer);
  await w.seat('manager', 'Ana');
  /** The time clock runs forward only. */
  let instant = Date.now() - 10 * 86_400_000;
  const at = (moment: number) =>
    w.pool.query(
      `CREATE OR REPLACE FUNCTION north_star_internal.time_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT '${new Date(moment).toISOString()}'::timestamptz $$`,
    );

  /** A repair with its costs, each "Sold at", and an agreed price if any. */
  const repair = async (
    name: string,
    costs: readonly string[],
    agreed?: string,
  ) => {
    const id = await w.create(
      REPAIR,
      { name, currency: 'CAD', hour_price: '64' },
      { customer },
    );
    for (const [k, sold_at] of costs.entries())
      await w.create(
        COSTS,
        { line_number: String(k + 1), work: `Cost ${String(k + 1)}`, sold_at },
        { parent: id },
      );
    const line =
      agreed === undefined
        ? undefined
        : await w.create(
            AGREED,
            { line_number: '1', work: 'Agreed price', agreed },
            { parent: id },
          );
    return { id, line };
  };
  const go = (id: string, action: string) =>
    refused(w.move(REPAIR, id, action));
  const press = async (id: string, button: string, more: Json = {}) =>
    (
      await w.press(`${REPAIR}_${button}_generate`, {
        ...(await w.onRecord(REPAIR, id)),
        ...more,
      })
    ).capabilityResult as {
      documentId: string;
      notes?: readonly string[];
    };
  const billCosts = (id: string) => press(id, 'bill');
  const billTime = (id: string) => press(id, 'bill_time');
  const billAgreed = (
    one: { id: string; line?: string | undefined },
    upTo: string,
  ) =>
    press(one.id, 'bill_from_repairs_agreed_price', {
      shares: [{ lineId: one.line!, upTo }],
    });
  const clocked = async (id: string, minutes: number) => {
    await at(instant);
    const { entryId, revision } = (
      await w.press(`${REPAIR}_clock_in`, { recordId: id })
    ).capabilityResult as { entryId: string; revision: number };
    await at((instant += minutes * 60_000));
    await w.press(`${REPAIR}_clock_out`, {
      recordId: id,
      arguments: { entryId, entryRevision: revision },
    });
    instant += 60_000;
  };
  const number = async (bill: string) =>
    String(await w.value(BILL, bill, 'number'));
  /** Void, and the sentence of its refusal, as the page shows it. */
  const voidSaid = async (bill: string) =>
    w.press(`${BILL}_action_void`, await w.onRecord(BILL, bill, {})).then(
      () => 'done',
      (error: Error & { sentence?: string }) => error.sentence ?? error.message,
    );
  /** A credit note for one line of a bill, issued. */
  const credit = async (bill: string, amount: string) => {
    const [line] = await w.linesOf(`${BILL}_lines`, bill);
    const id = await w.create(
      CREDIT,
      { name: 'Credit', currency: 'CAD', document_date: day() },
      { customer, invoice: bill },
    );
    await w.create(
      `${CREDIT}_lines`,
      { line_number: '1', item: 'Back', amount },
      { parent: id, invoice_line: line!.recordId },
    );
    await o.posted(`${CREDIT}_action_issue`, id);
    return id;
  };
  return {
    ...o,
    customer,
    repair,
    go,
    billCosts,
    billTime,
    billAgreed,
    clocked,
    number,
    credit,
    voidSaid,
  };
}
export type StandsWorld = Awaited<ReturnType<typeof standsWorld>>;
