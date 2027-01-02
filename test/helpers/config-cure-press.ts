/** CONFIG-2: what both PostgreSQL proofs of the cure press and compare. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { entity, field, operation, relation } from './config-made-up.js';
import type { ConfigDriver, ConfigWorld } from './config-world.js';

/** Presses as the owner, of made-up types by their local names. */
export const presses = (at: ConfigWorld, driver: ConfigDriver) => ({
  async make(
    local: string,
    values: Record<string, ImmutableJsonValue> = {},
    links: Record<string, string> = {},
    must = true,
  ) {
    const recordId = randomUUID();
    const named = (
      more: Record<string, ImmutableJsonValue>,
      id: typeof field,
    ) =>
      Object.fromEntries(
        Object.entries(more).map(([key, value]) => [
          id(`${local}_${key}`),
          value,
        ]),
      );
    const said = await driver.invoke(
      driver.owner(),
      operation(`${local}_create`),
      {
        recordId,
        legalEntityId: COMPANY,
        values: named({ name: 'A name', ...values }, field),
        relations: named(links, relation),
      },
      false,
    );
    if (must) assert.equal(said, 'succeeded', `${local} is not made`);
    return { recordId, said };
  },
  async press(
    local: string,
    does: string,
    recordId: string,
    {
      reviewed = false,
      says = {},
    }: {
      reviewed?: boolean;
      says?: Record<string, ImmutableJsonValue>;
    } = {},
  ) {
    const { revision } = await at.world.read(`custom_${local}`, recordId);
    return driver.invoke(
      driver.owner(),
      operation(does),
      {
        recordId,
        expectedRevision: revision,
        ...(Object.keys(says).length
          ? {
              arguments: Object.fromEntries(
                Object.entries(says).map(([key, value]) => [
                  field(`${local}_${key}`),
                  value,
                ]),
              ),
            }
          : {}),
      },
      reviewed,
    );
  },
  /** The owner asks, and gives the yes too. */
  async yesOfMyOwn(local: string, does: string, recordId: string) {
    const { recordApprovals } = at.runtime;
    const { revision } = await at.world.read(`custom_${local}`, recordId);
    const input = { recordId, expectedRevision: revision };
    const asked = await driver.owner()((view) =>
      recordApprovals.submit(view, operation(does), input, COMPANY),
    );
    return driver.owner()((view) =>
      recordApprovals.decide(view, asked, 'APPROVED', 'I looked at it'),
    );
  },
  setLink: (local: string, link: string, recordId: string, to: string) =>
    driver.setLink(
      driver.owner(),
      entity(local),
      relation(`${local}_${link}`),
      recordId,
      to,
    ),
});

/** Every row of every table, as it is written there. */
export type Stored = ReadonlyMap<string, readonly Record<string, unknown>[]>;
export async function stored(at: ConfigWorld): Promise<Stored> {
  const { rows } = await at.pool.query<{ name: string }>(
    `SELECT format('%I.%I', schemaname, tablename) AS name FROM pg_tables
      WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY 1`,
  );
  const found = new Map<string, readonly Record<string, unknown>[]>();
  for (const { name } of rows) {
    const { rows: said } = await at.pool.query<{
      row: Record<string, unknown>;
    }>(`SELECT to_jsonb(t) AS row FROM ${name} t ORDER BY t::text`);
    found.set(
      name,
      said.map(({ row }) => row),
    );
  }
  return found;
}
/** Of the rows that name one of these records: what differs, by its column;
 * a row that is new or gone is told whole. */
export function differs(
  before: Stored,
  after: Stored,
  recordIds: readonly string[],
): readonly string[] {
  const of = (all: Stored, name: string) =>
    (all.get(name) ?? []).filter((row) => {
      const text = JSON.stringify(row);
      return recordIds.some((id) => text.includes(id));
    });
  const said = new Set<string>();
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const [had, has] = [of(before, name), of(after, name)];
    const text = (rows: typeof had) =>
      new Set(rows.map((row) => JSON.stringify(row)));
    const [old, now] = [text(had), text(has)];
    const gone = had.filter((row) => !now.has(JSON.stringify(row)));
    const come = has.filter((row) => !old.has(JSON.stringify(row)));
    if (gone.length !== come.length)
      said.add(
        `${name}: ${String(had.length)} rows before, ${String(has.length)} after`,
      );
    else
      for (const [at, row] of gone.entries())
        for (const [key, value] of Object.entries(row))
          if (JSON.stringify(value) !== JSON.stringify(come[at]![key]))
            said.add(`${name}: ${key}`);
  }
  return [...said];
}
