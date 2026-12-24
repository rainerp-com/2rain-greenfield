/** PROOF-1: one hire of `proof-hire-price-plans.ts` as its page presses it. */
import assert from 'node:assert/strict';

import { INVOICE, PUMP, type HireType } from './proof-hire-price-plans.js';
import {
  DAY,
  at,
  when,
  type Booked,
  type Json,
  type ProofWorld,
} from './proof-world.js';

export * from './proof-hire-price-plans.js';

/** What a price scenario does with one hire. */
export function hires(w: ProofWorld) {
  const pump = (name = 'P-1') => w.create(PUMP, { name });
  const hire = async (
    type: HireType,
    customer: string,
    starts: string,
    ends: string,
    unit?: string,
  ) => {
    const id = await w.create(
      type.local,
      {
        name: `Hire from ${starts}`,
        currency: 'CAD',
        starts_at: when(starts),
        ends_at: when(ends),
      },
      { customer },
    );
    await w.move(type.local, id, 'agree');
    let booking: Booked | undefined;
    const step = async (verb: string, args: Json) => {
      const done = await w.press(
        `${type.local}_pumps_${verb}`,
        await w.onRecord(type.local, id, args),
      );
      booking = done.capabilityResult as unknown as Booked;
    };
    const now = () => ({
      bookingId: booking!.bookingId,
      bookingRevision: booking!.revision,
    });
    return {
      id,
      type,
      book: async () => {
        const resourceId = unit ?? (await pump());
        await w.clock(at(starts) - DAY);
        await step('hold', {
          resourceId,
          quantity: '1',
          interval: { kind: 'time', start: starts, end: ends },
        });
        await step('confirm', now());
      },
      out: async (civil = starts) => {
        await w.clock(civil);
        await step('start', { ...now(), reason: null });
      },
      back: async (civil: string) => {
        await w.clock(civil);
        await step('return', { ...now(), reason: null });
      },
      exchange: async (civil: string, other: string) => {
        await w.clock(civil);
        await step('exchange', {
          ...now(),
          replacementResourceId: other,
          reason: 'It broke',
        });
      },
      generate: () => w.generate(type.local, id),
      amounts: () => w.amounts(id),
      /** The one invoice the last charge stands on. */
      invoice: async () => (await w.charges(id)).at(-1)!.invoice,
      /** Dates and issues that invoice; which one it was. */
      issue: async (day: string) => {
        const invoice = (await w.charges(id)).at(-1)!.invoice;
        assert.equal(await w.issue(INVOICE, invoice, day), 'succeeded');
        return invoice;
      },
      page: () => w.page(type.local, id),
    };
  };
  /** Agreed, booked, out and back, in one go. */
  const whole = async (
    type: HireType,
    customer: string,
    from: string,
    to: string,
    agreed = to,
  ) => {
    const one = await hire(type, customer, from, agreed);
    await one.book();
    await one.out();
    await one.back(to);
    return one;
  };
  /** Prices published from a hire of their own, kept to publish more. */
  const priced = async (
    type: HireType,
    customer: string,
    values: Record<string, string>,
  ) => {
    const holder = await hire(
      type,
      customer,
      '2026-05-01T09:00',
      '2026-05-02T09:00',
    );
    const publish = (
      more: Record<string, string>,
      options?: Parameters<ProofWorld['publish']>[4],
    ) =>
      w.publish(
        type.local,
        holder.id,
        type.rule,
        { ...values, ...more },
        options,
      );
    await publish({});
    return publish;
  };
  const billed = async (
    one: Awaited<ReturnType<typeof hire>>,
    expected: readonly string[],
    message?: string,
  ) => {
    assert.equal(await one.generate(), 'succeeded');
    assert.deepEqual(await one.amounts(), expected, message);
  };
  return { pump, hire, whole, priced, billed };
}
