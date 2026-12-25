/**
 * PRICE-KIND-1 on PostgreSQL: what its test files share. Hires whose prices go
 * by the booked one and its kind, their prices typed on the record's own page.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { COMPANY } from '../agent/agent-world.js';
import { controls, words, type HireRule, type Hires } from './rate-hires.js';

const NS = 'northstar.app:';
const TIMES = ['day', 'week', 'fourWeek'] as const;
export const PUMPS = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Pumps',
  kinds: 'Kinds',
  schedule: 'end',
  rule: 'Pump rates',
  units: TIMES,
  prices: [],
  exchange: true,
} as const satisfies HireRule;
/** Billed every 7 days, so a price could move between two bills. */
export const MIXERS = {
  local: 'custom_long_hires',
  label: 'Long hires',
  tools: 'Mixers',
  kinds: 'Sizes',
  schedule: 'days7',
  rule: 'Mixer rates',
  units: TIMES,
  prices: [],
} as const satisfies HireRule;
export const SMALL = ['90.00', '330.00', '840.00'] as const;
export const LARGE = ['', '600.00', '1500.00'] as const;
export type Hire = Awaited<ReturnType<Hires['hire']>>;

/** One price form of the record's page, filled in and sent for review. */
export async function enter(
  on: Hire,
  kind: string | null,
  amounts: readonly string[],
  others: Readonly<Record<string, string>> = {},
) {
  const form = controls(
    await on.get(true),
    'name="priceAmount0"',
    ...(kind === null
      ? ['name="priceFrom"']
      : [`name="priceKind" value="${kind}"`]),
  );
  return on.post({
    ...form,
    ...Object.fromEntries(
      amounts.map((amount, k) => [`priceAmount${String(k)}`, amount]),
    ),
    ...('priceFrom' in form && { priceFrom: '2026-01-01' }),
    ...others,
  });
}
type Page = Awaited<ReturnType<Hire['post']>>;
/** A review confirmed; what it said. */
export async function confirm(on: Hire, shown: Page) {
  assert.equal(shown.status, 200, words(shown.html));
  const done = await on.post(controls(shown.html, 'confirmationGrant'));
  assert.equal(done.status, 303, words(done.html));
  return words(shown.html);
}
export const publish = async (...entered: Parameters<typeof enter>) =>
  confirm(entered[0], await enter(...entered));
/** A percentage off for this record, sent for review. */
export const percentOff = async (on: Hire, percent: string) =>
  on.post({
    ...controls(await on.get(true), 'name="pricePercent"'),
    pricePercent: percent,
  });
export const cents = async (on: Hire) =>
  (await on.lines()).map((line) => line.cents);

/** One record of a type that has only a name. */
export async function named({ world }: Hires, type: string, name: string) {
  const made = await world.invoke(`custom_${type}_create`, {
    recordId: randomUUID(),
    legalEntityId: COMPANY,
    relations: {},
    values: { [`${NS}field.custom_${type}_name`]: name },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return made.readBack!.recordId;
}

/**
 * The kind of a unit changed at a moment, as the writer of a changed link
 * records it. An owner's own link cannot be changed after the record is made
 * (LINK-SET-LATER), so no page can be asked: an ordinary edit is made and its
 * one change is then written as that of the link.
 */
export async function moveKind(
  { pool, world }: Hires,
  tools: string,
  unit: string,
  kinds: { readonly from: string; readonly to: string },
  at: number,
) {
  const type = `custom_${tools}`;
  const done = await world.invoke(`${type}_update`, {
    recordId: unit,
    expectedRevision: (await world.read(type, unit)).revision,
    patch: { [`${NS}field.${type}_name`]: 'Moved' },
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  const { rows: columns } = await pool.query<{ tab: string; col: string }>(
    `SELECT table_name AS tab, column_name AS col FROM information_schema.columns
      WHERE table_schema='north_star_module' AND data_type='uuid'
        AND column_name NOT IN ('tenant_id','environment_id','record_id','legal_entity_id')`,
  );
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role=replica');
    let moved = 0;
    for (const { tab, col } of columns)
      moved +=
        (
          await client.query(
            `UPDATE north_star_module.${client.escapeIdentifier(tab)} SET ${client.escapeIdentifier(col)}=$1
              WHERE record_id=$2 AND ${client.escapeIdentifier(col)}=$3`,
            [kinds.to, unit, kinds.from],
          )
        ).rowCount ?? 0;
    assert.equal(moved, 1, 'the link of the unit to its kind');
    const { rowCount } = await client.query(
      `UPDATE platform.trust_business_change_documents SET recorded_at=$1,
          changes=jsonb_build_array(jsonb_build_object('fieldId',$2::text,'classification','INTERNAL',
            'oldState',jsonb_build_object('state','VALUE','representation','VALUE','value',$3::text),
            'newState',jsonb_build_object('state','VALUE','representation','VALUE','value',$4::text)))
        WHERE record_id=$5 AND revision=$6`,
      [
        new Date(at),
        `northstar.app.relation.${type}_kind`,
        kinds.from,
        kinds.to,
        unit,
        done.readBack!.revision,
      ],
    );
    assert.equal(rowCount, 1);
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}
