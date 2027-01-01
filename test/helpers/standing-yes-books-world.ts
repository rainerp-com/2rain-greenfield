/**
 * STANDING-YES-1, slice 4: a company that keeps its books and charges sales tax, on
 * types that no code names, whose own workflow prepares what a nudge says.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { Pool, PoolConfig } from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { prepareTaxCatalog } from './issue-draft-fixture.js';
import {
  applicationFromFixture,
  line,
  note,
  NOTE_ACCOUNT,
  NOTE_LINES_PARENT,
  openItemAuthored,
  type OpenItemOptions,
} from './open-item-fixture.js';
import { standingOver } from './standing-yes-world.js';
import { flowDesk } from './workflow-flow-desk.js';
import { field } from './workflow-flow-world.js';
import { NUDGE, nudgesFor, type Wish } from './workflow-prepared-world.js';

const role = (name: string) => `northstar.ledger:role.${name}`;
export const booksDesign = (
  more: readonly unknown[] = [],
  options: OpenItemOptions = {},
) => {
  const made = openItemAuthored({
    posting: true,
    tax: 'receivable',
    ...options,
    extraPatches: [NUDGE, ...more],
  });
  return { authored: made.authored, compiled: applicationFromFixture(made) };
};

export async function standingBooks(
  connection: PoolConfig,
  pool: Pool,
  /** What the program prepares; a day that it states is one of the company's. */
  wishes: (day: string) => Readonly<Record<string, Wish>>,
  {
    more = [],
    ...options
  }: OpenItemOptions & { more?: readonly unknown[] } = {},
) {
  const desk = await flowDesk(
    connection,
    pool,
    'books',
    ['nudge', 'fee_note'],
    more,
    ((changes: readonly unknown[]) => booksDesign(changes, options)) as never,
  );
  const scope = [desk.tenantId, desk.environmentId, COMPANY];
  /** The company's day, so many days back. */
  const day = async (back = 0) =>
    (
      await pool.query<{ day: string }>(
        'SELECT (north_star_internal.standing_yes_day($1,$2,$3)-$4::int)::text AS day',
        [...scope, back],
      )
    ).rows[0]!.day;
  const made = nudgesFor(wishes(await day()));
  await desk.automate(made);
  const y = await standingOver(desk, connection, pool, {
    asker: `workflow:${made.workflowId}`,
    rights: 'manager',
  });
  const { environmentId, tenantId, world } = desk;
  await pool.query(
    "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01') ON CONFLICT DO NOTHING",
    scope,
  );
  await pool.query(
    'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
    scope,
  );
  for (const [code, kind] of [
    ['1100', 'receivable'],
    ['2100', 'tax_payable'],
    ['4000', 'revenue'],
    ['6000', 'expense'],
  ] as const)
    await pool.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
       SELECT $1,$2,$3,gen_random_uuid(),$4,$5,true,$4
        WHERE NOT EXISTS (SELECT FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$5))`,
      [...scope, code, role(kind)],
    );
  await prepareTaxCatalog({
    pool,
    tenant: tenantId,
    environment: environmentId,
  } as never);
  await pool.query(
    'INSERT INTO platform.ledger_account_maps(tenant_id,environment_id,company_id,version) VALUES ($1,$2,$3,1) ON CONFLICT DO NOTHING',
    scope,
  );
  await pool.query(
    `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,qualifier,account_id)
     SELECT $1,$2,$3,kind_role_id,'ca.gst',account_id FROM platform.ledger_accounts WHERE (tenant_id,environment_id,company_id,kind_role_id)=($1,$2,$3,$4)`,
    [...scope, role('tax_payable')],
  );
  const account = randomUUID();
  await world.invoke('custom_account_create', {
    recordId: account,
    relations: {},
    values: { [field('account_name')]: 'Ona' },
  });
  /** A journal of two lines, typed, marked ready and posted by a person. */
  const journal = async (amount: string, { ready = false } = {}) => {
    const recordId = randomUUID();
    const typed = async (local: string, input: object) => {
      const { outcome } = await world.invoke(local, input as never);
      assert.equal(outcome, 'succeeded', local);
    };
    const draft = 'northstar.app:field.bookkeeping_draft_';
    const option = 'northstar.app:option.bookkeeping_draft_';
    await typed('bookkeeping_draft_create', {
      recordId,
      legalEntityId: COMPANY,
      relations: {},
      values: {
        [`${draft}kind`]: `${option}kind_manual`,
        [`${draft}currency`]: 'CAD',
        [`${draft}date`]: await day(),
        [`${draft}memo`]: 'Meter',
      },
    });
    for (const [at, [account, side]] of [
      ['6000', 'debit'],
      ['4000', 'credit'],
    ].entries())
      await typed('bookkeeping_draft_line_create', {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        relations: {
          'northstar.app:relation.bookkeeping_draft_line_draft': recordId,
        },
        values: {
          [`${draft}line_number`]: String(at + 1),
          [`${draft}line_account_code`]: account,
          [`${draft}line_side`]: `${option}line_side_${side!}`,
          [`${draft}line_amount`]: amount,
        },
      });
    await typed('bookkeeping_draft_ready', { recordId, expectedRevision: 1 });
    if (!ready)
      await typed('bookkeeping_draft_post', { recordId, expectedRevision: 2 });
    return recordId;
  };
  /** A draft with one line, with 5% tax, of today or so many days ago. */
  const draft = async (
    amount: string,
    { back = 0, currency = 'CAD' }: { back?: number; currency?: string } = {},
  ) => {
    const recordId = randomUUID();
    await world.invoke('custom_fee_note_create', {
      recordId,
      legalEntityId: COMPANY,
      values: {
        [note('name')]: 'Visit',
        [note('currency')]: currency,
        [note('document_date')]: await day(back),
      },
      relations: { [NOTE_ACCOUNT]: account },
    });
    await world.invoke('custom_fee_note_lines_create', {
      recordId: randomUUID(),
      legalEntityId: COMPANY,
      values: {
        [line('line_number')]: '1',
        [line('item')]: role('revenue'),
        [line('amount')]: amount,
        [line('tax_code')]: 'TEST-GST',
      },
      relations: { [NOTE_LINES_PARENT]: recordId },
    });
    return recordId;
  };
  /** What the books say of this record, and what turned that back: each account's
   * kind, side and amount. */
  const booked = async (record: string) =>
    (
      await pool.query<{ said: string }>(
        `SELECT split_part(a.kind_role_id,'role.',2)||' '||l.side||' '||l.amount::text AS said
           FROM platform.ledger_entries e JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
           JOIN platform.ledger_accounts a USING (tenant_id,environment_id,account_id)
          WHERE $1 IN (e.record_id::text,(SELECT o.record_id::text FROM platform.ledger_entries o WHERE o.entry_id=e.reverses_entry_id)) ORDER BY 1`,
        [record],
      )
    ).rows.map(({ said }) => said);
  /** Asked for by the program, and answered: what became of it. */
  const done = async (what: string, record: string, faults = 0) => {
    const at = await y.nudge(what, record);
    await y.pass();
    const told = y.faults.splice(0);
    assert.equal(told.length, faults, String((told[0] as Error)?.stack));
    return { at, seen: await y.ask(at) };
  };
  /** What the program's review of each act said, beside what the owner reads of it. */
  const reads = (act: string) => {
    const said: unknown[] = [];
    const { operationGateway: gateway } = y.host;
    Object.assign(y.host, {
      operationGateway: {
        invoke: gateway.invoke.bind(gateway),
        previewMoveWarnings: gateway.previewMoveWarnings.bind(gateway),
        prepareIssueConfirmation: async (
          ...of: Parameters<typeof gateway.prepareIssueConfirmation>
        ) => {
          const read = await gateway.prepareIssueConfirmation(...of);
          said.push(read.review);
          return read;
        },
      },
    });
    const owners = (record: string) =>
      desk.as('manager', async (_, view) =>
        gateway
          .prepareIssueConfirmation(view as never, act, record, COMPANY)
          .then(({ review }) => review),
      );
    return { owners, said };
  };
  return { booked, day, desk, done, draft, journal, reads, y };
}
