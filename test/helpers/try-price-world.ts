/**
 * OUTSIDE-1-B2: record types billed by time in ways that differ, a page of the
 * company's own that asks what their time comes to, and the bills of the same
 * thing once it is saved. Types, prices and names are a test case only (rule 17).
 */
import assert from 'node:assert/strict';

import type { EngineSourceProvider } from '../../packages/canonical-model/src/engine-sources.js';
import type { TryPart } from '../../packages/canonical-model/src/page-parts.js';
import { timeQuestionId } from '../../packages/canonical-model/src/time-price-question.js';
import type { QuestionShown } from '../../packages/postgres-provider/src/engine-questions.js';
import type { EngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { COMPANY } from '../agent/agent-world.js';
import type { DesignChange } from './hire-design.js';
import { publishedEarlier } from './hire-invoices.js';
import type {
  UNITS} from './rate-hires.js';
import {
  after,
  controls,
  DAY,
  words,
  type HireRule,
  type Hires,
} from './rate-hires.js';

const N = 'northstar.app:';
export const questionOf = (type: { readonly local: string }) =>
  type.local === 'babbler'
    ? BABBLER
    : timeQuestionId(`${N}entity.${type.local}`);

/** A question of amounts that no engine of ours has, and what it says for each
 * line, by its number where it is a function: also what it must not. */
export const BABBLER = 'example.babbler:question.amount';
export const BABBLES = '4711 of Secret Customer Ltd';
export const babblerSays: { line: unknown } = { line: null };
export const babbler: EngineSourceProvider & EngineSourceReader = {
  provider: 'example.babbler',
  questions: (revision) => {
    const minute = { type: 'minute', required: true, starts: 'empty' } as const;
    const [query] = (revision as { queries: { queryId: string }[] }).queries;
    return [
      {
        questionId: BABBLER,
        label: 'What it is worth',
        about: 'It is made up.',
        given: {
          once: [],
          each: {
            id: 'lines',
            label: 'Lines',
            type: 'lines',
            most: 3,
            asks: [
              { id: 'from', label: 'From', ...minute },
              { id: 'until', label: 'Until', ...minute },
            ],
          },
        },
        amount: {
          beside: 'made up',
          whys: { not: 'It is not.' },
          also: { so: 'It is so.' },
        },
        rests: { queryIds: [], readQueryIds: [query!.queryId], fieldIds: [] },
      },
    ];
  },
  answer: (_at, _question, { lines }) =>
    Promise.resolve({
      lines: lines.map(
        (_, at) =>
          (typeof babblerSays.line === 'function'
            ? (babblerSays.line as (at: number) => unknown)(at)
            : babblerSays.line) as never,
      ),
    }),
};
export const SAYS = { yes: 'Yes', no: 'No', unsure: 'Ring the yard' };
export const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const buyer = { headers: { cookie: 'northstar-demo-actor=buyer' } };

/** Pages of four questions each, for every role there is. */
export const pagesThatAsk = (
  types: readonly { readonly local: string }[],
  most = 9,
): DesignChange[] =>
  Array.from({ length: Math.ceil(types.length / 4) }, (_, at) => {
    const some = types.slice(at * 4, at * 4 + 4);
    return (authored: Record<string, unknown>) =>
      ({
        kind: 'declareFirstPage',
        title: `Counter ${String(at + 1)}`,
        roles: (authored.staffRoles as { roleKey: string }[]).map(
          ({ roleKey }) => roleKey,
        ),
        menu: 'top',
        asks: some.map((type) => ({
          question: questionOf(type),
          ...SAYS,
          most,
        })),
        parts: some.map((_, k) => `question ${String(k + 1)}`),
      }) as never;
  });

/** A line as it is typed: from, until, how many. */
export type AskedLine = readonly [from: string, until: string, many?: string];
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
            lines.flatMap(([from, until, many], at) => [
              [`lines.${String(at)}.from`, from],
              [`lines.${String(at)}.until`, until],
              ...(many ? [[`lines.${String(at)}.howMany`, many]] : []),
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
  type: HireRule | typeof UNITS,
  {
    starts,
    length,
    party,
    units,
    stopped,
  }: {
    readonly starts: string;
    readonly length: number;
    readonly party?: string | undefined;
    readonly units?: string | undefined;
    /** Its charge stopped then, and it came back at the end of `length`. */
    readonly stopped?: ((on: Hire) => Promise<void>) | undefined;
  },
): Promise<number> {
  const on = await w.hire(type, starts, length / DAY, party);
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
