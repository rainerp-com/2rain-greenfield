/**
 * STANDING-YES-1, slice 4: the company of made-cost-world.ts, whose jobs gather hours
 * and other costs, with a workflow that puts them aside and takes them back.
 */
import type { Pool, PoolConfig } from 'pg';

import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { rentalApplication } from './line-totals-fixture.js';
import { madeCostDesign } from './made-cost-designs.js';
import { companyDay, LINES, madeCostWorld } from './made-cost-world.js';
import { changed, entity, JOB, type Json } from './part-for-record-designs.js';
import { standingOver } from './standing-yes-world.js';
import { deskOver } from './workflow-flow-desk.js';
import { NUDGE, nudgesFor } from './workflow-prepared-world.js';

export const COSTS = {
  wait: 'northstar.steps:act.costs_wait',
  back: 'northstar.steps:act.costs_back',
};
export async function costedBooks(connection: PoolConfig, pool: Pool) {
  const slug = 'standing-costs';
  const design = changed(madeCostDesign(), NUDGE);
  const w = await madeCostWorld(slug, connection, pool, design);
  const { user, host, port, database } = connection;
  const desk = await deskOver(
    w.runtime,
    {
      compiledApplication: rentalApplication(
        design as never,
        customPermissionBindings(design),
      ),
      databaseUrl: `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`,
      tenantSlug: slug,
    },
    connection,
    pool,
    ['nudge'],
    (before) => ({ authored: before.reduce<Json>(changed, design) }),
  );
  const answers = { day: companyDay() };
  const made = nudgesFor({
    wait: { act: COSTS.wait, of: entity(JOB), answers },
    back: { act: COSTS.back, of: entity(JOB), answers },
  });
  await desk.automate(made);
  const y = await standingOver(desk, connection, pool, {
    asker: `workflow:${made.workflowId}`,
    rights: 'manager',
  });
  const part = await w.item('PART');
  await w.shelf([[part, '40', '100']]);
  const cart = await w.item('CART');
  /** An open job, on which somebody worked so many minutes at 38.00 an hour. */
  const job = async (name: string, minutes: number) => {
    const { recordId } = await w.making(name, cart, '2', [[part, '6']]);
    await w.clocked(recordId, minutes, { work: 'welding' });
    return recordId;
  };
  await w.rate('38', { work: 'welding' });
  await w.choose((await w.making('First', cart, '2', [[part, '6']])).recordId, [
    { line: 'parts' },
    { line: LINES.hours, account: '6100', waits: true },
  ]);
  return { job, w, y };
}
