/**
 * OUTSIDE-1-B2: record types billed by time in ways that differ, a page of the
 * company's own that asks what their time comes to, and the bills of the same
 * thing once it is saved. Types, prices and names are a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import type { TryPart } from '../../packages/canonical-model/src/page-parts.js';
import type { QuestionShown } from '../../packages/postgres-provider/src/engine-questions.js';
import { COMPANY } from '../agent/agent-world.js';
import { questionOf, SAYS } from './try-price-design.js';
import { publishedEarlier } from './hire-invoices.js';
import type { HireType } from './hire-design.js';
import {
  after,
  controls,
  DAY,
  words,
  type HireRule,
  type Hires,
} from './rate-hires.js';

export * from './try-price-design.js';
const N = 'northstar.app:';
export const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };

/** A line as it is typed: from, until, how many. */
export type AskedLine = readonly [
  from: string,
  until: string,
  many?: string,
  /** What its rules price by, one for each box. */
  ...things: string[],
];
export const askerOf =
  ({ app }: Pick<Hires, 'app'>, who = manager) =>
  async (
    type: { readonly local: string },
    lines: readonly AskedLine[],
    {
      customer = '',
      company = COMPANY,
      most = 9,
    }: { customer?: string; company?: string; most?: number } = {},
  ): Promise<QuestionShown | null> => {
    const part: TryPart = {
      kind: 'try',
      question: questionOf(type),
      says: SAYS,
      most,
    };
    return app.runtime.entry.run(who, (view) =>
      app.runtime.engineQuestions(view, part, company, {
        answers: {
          customer,
          ...Object.fromEntries(
            lines.flatMap(([from, until, many, ...things], at) => [
              [`lines.${String(at)}.from`, from],
              [`lines.${String(at)}.until`, until],
              ...(many ? [[`lines.${String(at)}.howMany`, many]] : []),
              ...things.map((thing, k) => [
                `lines.${String(at)}.thing${k ? String(k + 1) : ''}`,
                thing,
              ]),
            ]),
          ),
        },
        find: '',
        asks: true,
      }),
    );
  };
export const saidOf = (shown: QuestionShown | null) => {
  assert.ok(shown?.said, JSON.stringify(shown));
  return shown.said;
};
/** Each line as it is read, with what stands beside it. */
export const linesOf = (shown: QuestionShown | null) =>
  saidOf(shown).lines.map(({ words, beside }) =>
    beside ? `${words} | ${beside}` : words,
  );
export const amountText = (cents: number) =>
  `CAD ${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2 })} before tax`;

/** The prices of each rule published by its own page's form, before every date
 * the test asks about. */
export async function publishAll(
  w: Hires,
  prices: readonly (readonly [
    Parameters<Hires['hire']>[0],
    plan: string,
    readonly string[],
  ])[],
) {
  for (const [type, plan, amounts] of prices) {
    const on = await w.hire(type, '2026-05-04T10:00', 2);
    const shown = await on.post({
      ...controls(
        await on.get(true),
        'name="priceAmount0"',
        `name="pricePlan" value="${plan}"`,
      ),
      ...Object.fromEntries(
        amounts.map((amount, k) => [`priceAmount${String(k)}`, amount]),
      ),
      priceFrom: '2024-01-01',
    });
    const done = await on.post(controls(shown.html, 'confirmationGrant'));
    assert.equal(done.status, 303, `${plan}: ${words(done.html).slice(-900)}`);
  }
  await publishedEarlier(w, '2024-01-01');
}

type Hire = Awaited<ReturnType<Hires['hire']>>;
/** What stands on the bills of a record, pressed until nothing more is due and
 * issued each time. */
export async function billedCents({ pool }: Pick<Hires, 'pool'>, on: Hire) {
  for (let press = 0; ; press += 1) {
    assert.ok(press < 14, 'a press that never ends');
    if (/Nothing new to charge\./u.test(await on.generate())) break;
    await on.issue();
  }
  const { rows } = await pool.query<{ cents: string }>(
    `SELECT coalesce(sum(l.cents),0)::text AS cents FROM platform.billing_charge_lines l
       JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
       JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
      WHERE s.service_record=$1 AND i.released_at IS NULL`,
    [on.recordId],
  );
  return Number(rows[0]!.cents);
}

/** The same thing saved, used and billed the ordinary way. */
export async function billOf(
  w: Hires,
  type: HireType,
  {
    starts,
    length,
    party,
    units,
    stopped,
    unit,
    links,
  }: {
    readonly starts: string;
    readonly length: number;
    readonly party?: string | undefined;
    readonly units?: string | undefined;
    /** The one that is booked and goes out; else a new one. */
    readonly unit?: string | undefined;
    /** What it is linked to besides its customer, by relation. */
    readonly links?: Record<string, string> | undefined;
    /** Its charge stopped then, and it came back at the end of `length`. */
    readonly stopped?: ((on: Hire) => Promise<void>) | undefined;
  },
): Promise<number> {
  const on = await w.hire(type, starts, length / DAY, party, links);
  if (unit !== undefined) on.next.unit = unit;
  if (units !== undefined) {
    const { revision } = await w.world.read(type.local, on.recordId);
    const done = await w.world.invoke(`${type.local}_update`, {
      recordId: on.recordId,
      expectedRevision: revision,
      patch: { [`${N}field.${type.local}_units`]: units },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  }
  if (type.tools && !(type as HireRule).agreed) {
    if (stopped) {
      await on.out(null);
      await on.elapsed(length);
      await stopped(on);
      await on.move('return');
    } else await on.out(length);
  }
  await on.elapsed(length + 60 * DAY);
  return billedCents(w, on);
}
export const lineFor = (
  starts: string,
  length: number,
  many?: string,
): AskedLine =>
  [starts, after(starts, length), ...(many ? [many] : [])] as never;
