/**
 * CASH-BASIS-1: papers, payments and settlements written in bulk, as the engines
 * leave them behind, so that hundreds of drawn cases and years of a busy company
 * fit in one test. The real presses are walked in `when-paid-real.test.ts`; here
 * only the reading is on trial. Names and amounts are invented.
 */
import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';

import { NS } from './monthly-books-designs.js';

export const INVOICE = `${NS}:entity.custom_mooring_invoice`;
export const RECEIPT = `${NS}:entity.custom_mooring_payment`;
/** Takes back income; the other one writes off what is never paid. */
export const CREDIT = `${NS}:entity.custom_berth_credit`;
export const WRITTEN_OFF = `${NS}:entity.custom_never_paid`;
export const SUPPLIED = `${NS}:entity.custom_office_bill`;
export const PAYOUT = `${NS}:entity.custom_office_payment`;
const local = (type: string) => type.split(':entity.')[1]!;
/** Which record settles what with what: its type and its two links. */
const USES: Readonly<Record<string, readonly [string, string, string]>> = {
  [RECEIPT]: ['custom_payment_use', 'receipt', 'invoice'],
  [CREDIT]: ['custom_berth_credit_use', 'credit', 'invoice'],
  [WRITTEN_OFF]: ['custom_never_paid_use', 'credit', 'invoice'],
  [PAYOUT]: ['custom_office_allocation', 'payment', 'bill'],
};

export interface Line {
  readonly account: string;
  /** Whole cents, credit less debit. */
  readonly amount: number;
}
export interface Entry {
  readonly entryId: string;
  readonly day: string;
  /** The moment it was posted. */
  readonly at: string;
  readonly kind: string;
  readonly reason: string | null;
  readonly type: string | null;
  readonly record: string | null;
  readonly lines: readonly Line[];
  readonly currency: string;
  /** The entry this one turns back. */
  readonly reverses?: string;
}
export interface Use {
  readonly id: string;
  readonly source: { readonly type: string; readonly record: string };
  readonly target: { readonly type: string; readonly record: string };
  readonly amount: number;
  readonly at: string;
  readonly undoneAt: string | null;
}
/** A line of a paper that is spread over months, and the months that ran. */
export interface Plan {
  readonly paper: { readonly type: string; readonly record: string };
  readonly entry: Entry;
  /** The account it waits on, and the one its months go to; null: none is said. */
  readonly waits: string;
  readonly role: string;
  readonly account: string | null;
  readonly lineId: string;
  readonly months: readonly {
    readonly amount: number;
    /** The entry that took it, once it ran. */
    readonly ran: Entry | null;
    readonly to: string;
  }[];
}
/** A part of a bill's cost that went into the cost of goods, and came back. */
export interface Added {
  readonly entry: Entry;
  readonly line: number;
  readonly amount: number;
  readonly took: Entry;
  readonly undone: Entry | null;
}
export interface Rows {
  readonly entries: Entry[];
  readonly uses: Use[];
  readonly plans: Plan[];
  readonly added: Added[];
}
export interface WhenPaidOn {
  readonly pool: Pool;
  readonly tenantId: string;
  readonly environmentId: string;
  readonly releaseId: string;
  readonly principalId: string;
  readonly company: string;
  /** Account IDs by number. */
  readonly accounts: ReadonlyMap<string, string>;
  table(entityId: string): { name: string; column: (id: string) => string };
}

export const noon = (day: string) => `${day}T12:00:00Z`;
export function booksOf(): Rows & {
  entry(
    day: string,
    lines: readonly Line[],
    more?: Partial<Omit<Entry, 'lines' | 'day'>>,
  ): Entry;
  paper(
    type: string,
    day: string,
    lines: readonly Line[],
    more?: Partial<Omit<Entry, 'lines' | 'day'>>,
  ): { readonly type: string; readonly record: string; readonly entry: Entry };
  void(paper: { readonly entry: Entry }, day: string, at?: string): Entry;
  use(
    source: Use['source'],
    target: Use['target'],
    amount: number,
    at: string,
    undoneAt?: string | null,
  ): Use;
} {
  const entries: Entry[] = [];
  const uses: Use[] = [];
  const plans: Plan[] = [];
  const added: Added[] = [];
  const entry = (
    day: string,
    lines: readonly Line[],
    more: Partial<Omit<Entry, 'lines' | 'day'>> = {},
  ): Entry => {
    const one = {
      entryId: randomUUID(),
      day,
      at: noon(day),
      kind: 'manual',
      reason: null,
      // What an engine posts is always of some record.
      ...(['posting', 'recognition'].includes(more.kind ?? '')
        ? { type: 'invented.books:entity.slip', record: randomUUID() }
        : { type: null, record: null }),
      currency: 'CAD',
      ...more,
      lines,
    };
    entries.push(one);
    return one;
  };
  return {
    entries,
    uses,
    plans,
    added,
    entry,
    paper(type, day, lines, more = {}) {
      const record = more.record ?? randomUUID();
      return {
        type,
        record,
        entry: entry(day, lines, {
          kind: 'posting',
          reason: 'openItem.issue',
          ...more,
          type,
          record,
        }),
      };
    },
    void: ({ entry: of }, day, at = noon(day)) =>
      entry(
        day,
        of.lines.map(({ account, amount }) => ({ account, amount: -amount })),
        {
          kind: of.kind,
          at,
          reason: `${of.reason!.replace('.issue', '.void').replace('.carryIn', '.carryInVoid')}`,
          type: of.type,
          record: of.record,
          currency: of.currency,
        },
      ),
    use(source, target, amount, at, undoneAt = null) {
      const one = { id: randomUUID(), source, target, amount, at, undoneAt };
      uses.push(one);
      return one;
    },
  };
}

/** Writes them all in one go, past the guards that a real press goes through. */
export async function writeBooks(
  on: WhenPaidOn,
  { entries, uses, plans, added }: Rows,
) {
  const client = await on.pool.connect();
  const scope = [on.tenantId, on.environmentId, on.company];
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica');
    const { rows } = await client.query<{ n: string }>(
      'SELECT coalesce(max(entry_number),0)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
      [on.company],
    );
    const first = Number(rows[0]!.n);
    await client.query(
      `INSERT INTO platform.ledger_entries(tenant_id,environment_id,company_id,entry_id,currency_code,accounting_date,recorded_at,entry_kind,
          source_type_id,record_id,source_header_revision,source_line_set_version,rule_id,rule_version,operation_receipt_id,entry_ordinal,reason_code,entry_number,inputs_digest,recognized_through,reverses_entry_id)
        SELECT $1,$2,$3,x."entryId",x.currency,x.day,x.at,x.kind,x.type,x.record,x.revision,x.version,x.rule,x.ruled,x.receipt,x.ordinal,x.reason,x.number,repeat('0',64),x.through,x.reverses
          FROM jsonb_to_recordset($4::jsonb) AS x("entryId" uuid,currency text,day date,at timestamptz,kind text,type text,record uuid,revision bigint,version bigint,rule text,ruled int,
            receipt uuid,ordinal int,reason text,number bigint,through date,reverses uuid)`,
      [
        ...scope,
        JSON.stringify(
          entries.map((one, i) => ({
            ...one,
            lines: undefined,
            number: first + i + 1,
            ...(['posting', 'recognition'].includes(one.kind)
              ? {
                  revision: first + i + 1,
                  version: 0,
                  rule: 'invented.books:rule.any',
                  ruled: 1,
                  ...(one.kind === 'recognition' && { through: one.day }),
                }
              : one.kind === 'reversal'
                ? { reverses: one.reverses ?? entries[0]!.entryId }
                : { receipt: randomUUID(), ordinal: 1 }),
          })),
        ),
      ],
    );
    await client.query(
      `INSERT INTO platform.ledger_lines(tenant_id,environment_id,company_id,entry_id,line_number,account_id,role_id,side,currency_code,amount)
        SELECT $1,$2,$3,x.entry,x.n,x.account,a.kind_role_id,CASE WHEN x.amount<0 THEN 'D' ELSE 'C' END,x.currency,abs(x.amount)
          FROM jsonb_to_recordset($4::jsonb) AS x(entry uuid,n int,account uuid,amount bigint,currency text)
          JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=($1,$2,$3,x.account)`,
      [
        ...scope,
        JSON.stringify(
          entries.flatMap(({ entryId, lines, currency }) =>
            lines.map(({ account, amount }, i) => ({
              entry: entryId,
              n: i + 1,
              account: on.accounts.get(account),
              amount,
              currency,
            })),
          ),
        ),
      ],
    );
    const applied = new Map<string, number>();
    for (const { source, target, amount, undoneAt } of uses)
      if (undoneAt === null)
        for (const { record } of [source, target])
          applied.set(record, (applied.get(record) ?? 0) + amount);
    const papers = entries.filter(({ reason }) =>
      ['openItem.issue', 'openItem.carryIn'].includes(String(reason)),
    );
    for (const type of new Set(papers.map((one) => one.type!))) {
      const t = on.table(type);
      const f = (name: string) =>
        t.column(`${NS}:field.${local(type)}_${name}`);
      const party = t.column(
        `${NS}:relation.${local(type)}_${[SUPPLIED, PAYOUT].includes(type) ? 'supplier' : 'customer'}`,
      );
      await client.query(
        `INSERT INTO ${t.name}(tenant_id,environment_id,legal_entity_id,record_id,${f('name')},${f('currency')},${f('number')},${f('applied')},${party})
          SELECT $1,$2,$3,x.record,x.name,x.currency,x.name,x.applied,x.party
            FROM jsonb_to_recordset($4::jsonb) AS x(record uuid,name text,currency text,applied numeric,party uuid)`,
        [
          ...scope,
          JSON.stringify(
            papers
              .filter((one) => one.type === type)
              .map(({ record, currency }, i) => ({
                record,
                currency,
                name: `N-${String(i + 1)}`,
                applied: (applied.get(record!) ?? 0) / 100,
                party: randomUUID(),
              })),
          ),
        ],
      );
    }
    for (const type of new Set(uses.map(({ source }) => source.type))) {
      const [entity, from, to] = USES[type]!;
      const t = on.table(`${NS}:entity.${entity}`);
      const mine = uses.filter(({ source }) => source.type === type);
      await client.query(
        `INSERT INTO ${t.name}(tenant_id,environment_id,legal_entity_id,record_id,archived_at,${t.column(`${NS}:field.${entity}_amount`)},
            ${t.column(`${NS}:relation.${entity}_${from}`)},${t.column(`${NS}:relation.${entity}_${to}`)})
          SELECT $1,$2,$3,x.id,x.undone,x.amount::numeric/100,x.source,x.target
            FROM jsonb_to_recordset($4::jsonb) AS x(id uuid,undone timestamptz,amount bigint,source uuid,target uuid)`,
        [
          ...scope,
          JSON.stringify(
            mine.map((one) => ({
              id: one.id,
              undone: one.undoneAt,
              amount: one.amount,
              source: one.source.record,
              target: one.target.record,
            })),
          ),
        ],
      );
      // The change document and the event that name it, as the act leaves them.
      await client.query(
        `WITH x AS MATERIALIZED (SELECT y.*,gen_random_uuid() AS event,gen_random_uuid() AS document,gen_random_uuid() AS invocation
            FROM jsonb_to_recordset($4::jsonb) AS y(id uuid,at timestamptz,source uuid)),
          e AS (INSERT INTO platform.trust_domain_events(tenant_id,environment_id,domain_event_id,domain_event_version,invocation_id,change_document_id,request_id,action_id,
              correlation_id,release_id,release_content_hash,event_type,event_schema_version,payload,outbox_id,occurred_at)
            SELECT $1,$2,x.event,'northstar.trust-domain-event/v1',x.invocation,x.document,gen_random_uuid(),'invented.books:operation.use',gen_random_uuid(),$5,repeat('0',64),
              'invented','v1',jsonb_build_object('legalEntityId',jsonb_build_object('classification','INTERNAL','value',$3::text),
                'applications',jsonb_build_object('classification','INTERNAL','value',jsonb_build_array(x.id))),gen_random_uuid(),x.at FROM x)
          INSERT INTO platform.trust_business_change_documents(tenant_id,environment_id,change_document_id,document_version,invocation_id,request_id,action_id,correlation_id,release_id,
              release_content_hash,record_type,record_id,revision,changes,execution_principal_kind,execution_principal_id,domain_event_id,outbox_id,recorded_at)
            SELECT $1,$2,x.document,'northstar.business-change-document/v1',x.invocation,gen_random_uuid(),'invented.books:operation.use',gen_random_uuid(),$5,repeat('0',64),$6,x.source::text,2,
              '[{"fieldId":"applied"}]','HUMAN',gen_random_uuid(),x.event,gen_random_uuid(),x.at FROM x`,
        [
          ...scope,
          JSON.stringify(
            mine.map((one) => ({
              id: one.id,
              at: one.at,
              source: one.source.record,
            })),
          ),
          on.releaseId,
          type,
        ],
      );
    }
    if (plans.length) await writePlans(client, on, plans);
    if (added.length) await writeAdded(client, on, added);
    await client.query('COMMIT');
    await client.query(
      'ANALYZE platform.ledger_entries, platform.ledger_lines, platform.trust_domain_events, platform.trust_business_change_documents',
    );
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function writePlans(
  client: PoolClient,
  on: WhenPaidOn,
  plans: readonly Plan[],
) {
  const values = [on.tenantId, on.environmentId, on.company];
  const months = plans.flatMap((plan) =>
    plan.months.map((month, i) => ({
      schedule: randomUUID(),
      entity: plan.paper.type,
      record: plan.paper.record,
      line: plan.lineId,
      role: `northstar.ledger:role.${plan.role}`,
      currency: plan.entry.currency,
      issue: plan.entry.entryId,
      waits: on.accounts.get(plan.waits),
      account: plan.account === null ? null : on.accounts.get(plan.account),
      index: i + 1,
      count: plan.months.length,
      amount: month.amount,
      total: plan.months.reduce((sum, one) => sum + one.amount, 0),
      ran: month.ran?.entryId ?? null,
      to: on.accounts.get(month.to),
    })),
  );
  const rows = JSON.stringify(months);
  const shape =
    'schedule uuid,entity text,record uuid,line uuid,role text,currency text,issue uuid,waits uuid,account uuid,index int,count int,amount bigint,total bigint,ran uuid,"to" uuid';
  await client.query(
    `INSERT INTO platform.ledger_recognition_schedule(tenant_id,environment_id,company_id,schedule_id,entity_id,record_id,line_id,role_id,currency_code,issue_entry_id,
        deferred_account_id,period_index,period_count,period_month,accounting_date,amount_minor,line_total_minor,invoice_net_minor,counterparty_id,account_id)
      SELECT $1,$2,$3,x.schedule,x.entity,x.record,x.line,x.role,x.currency,x.issue,x.waits,x.index,x.count,'2026-01-01','2026-01-31',x.amount,x.total,x.total,gen_random_uuid(),x.account
        FROM jsonb_to_recordset($4::jsonb) AS x(${shape})`,
    [...values, rows],
  );
  await client.query(
    `WITH runs AS (INSERT INTO platform.ledger_recognition_runs(tenant_id,environment_id,company_id,run_id,currency_code,action,run_date,entry_id,confirmed_digest,invocation_id)
        SELECT DISTINCT ON (x.ran) $1::uuid,$2::uuid,$3::uuid,x.ran,x.currency,'run','2026-01-31'::date,x.ran,repeat('0',64),gen_random_uuid()
          FROM jsonb_to_recordset($4::jsonb) AS x(${shape}) WHERE x.ran IS NOT NULL)
      INSERT INTO platform.ledger_recognition_postings(tenant_id,environment_id,company_id,schedule_id,sequence,run_id,effect,revenue_account_id,amount_minor)
        SELECT $1,$2,$3,x.schedule,1,x.ran,1,x."to",x.amount FROM jsonb_to_recordset($4::jsonb) AS x(${shape}) WHERE x.ran IS NOT NULL`,
    [...values, rows],
  );
}

async function writeAdded(
  client: PoolClient,
  on: WhenPaidOn,
  added: readonly Added[],
) {
  const rows = added.flatMap((one) => {
    const id = randomUUID();
    const of = {
      type: one.entry.type,
      record: one.entry.record,
      entry: one.entry.entryId,
      line: one.line,
      currency: one.entry.currency,
    };
    return [
      {
        ...of,
        id,
        amount: one.amount,
        took: one.took.entryId,
        day: one.took.day,
      },
      ...(one.undone
        ? [
            {
              ...of,
              id: randomUUID(),
              undoes: id,
              amount: -one.amount,
              took: one.undone.entryId,
              day: one.undone.day,
            },
          ]
        : []),
    ];
  });
  await client.query(
    `INSERT INTO platform.stock_cost_additions(tenant_id,environment_id,company_id,addition_id,undoes,release_id,operation_id,source_entity_id,source_record_id,source_entry_id,
        source_line_number,currency_code,minor_scale,amount_minor,split,entry_id,accounting_date,principal_id,invocation_id,recorded_at)
      SELECT $1,$2,$3,x.id,x.undoes,$5,'invented.books:operation.add',x.type,x.record,x.entry,x.line,x.currency,2,x.amount,'value',x.took,x.day,gen_random_uuid(),gen_random_uuid(),now()
        FROM jsonb_to_recordset($4::jsonb) AS x(id uuid,undoes uuid,type text,record uuid,entry uuid,line int,currency text,amount bigint,took uuid,day date)`,
    [
      on.tenantId,
      on.environmentId,
      on.company,
      JSON.stringify(rows),
      on.releaseId,
    ],
  );
}

/** What a person with the right to the statements is answered. */
export async function asked<T extends object>(
  on: WhenPaidOn,
  text: string,
  values: readonly unknown[] = [],
): Promise<T[]> {
  const client = await on.pool.connect();
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(
      `SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)`,
      [on.tenantId, on.environmentId, on.principalId],
    );
    const { rows: gate } = await client.query<{ fence: string; epoch: string }>(
      `SELECT p.fence::text AS fence,'northstar.current-policy/'||coalesce((SELECT policy_version::text FROM platform.current_policy_epochs
          WHERE (tenant_id,environment_id)=($1,$2)),'0') AS epoch
        FROM platform.active_release_pointers p WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
      [on.tenantId, on.environmentId],
    );
    const { rows } = await client.query<T>(text, [
      on.company,
      on.releaseId,
      gate[0]!.fence,
      gate[0]!.epoch,
      ...values,
    ]);
    return rows;
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
}
export type Goods = 'paid' | 'sold';
export interface PaidRow {
  readonly day: string;
  readonly what: string;
  readonly account: string | null;
  readonly currency: string;
  readonly counts: 'yes' | 'no';
  /** Whole cents. */
  readonly amount: number;
  readonly from: string | null;
  readonly by: string | null;
}
export const whenPaid = (
  on: WhenPaidOn,
  goods: Goods,
  since: string,
  through: string,
) =>
  asked<PaidRow>(
    on,
    `SELECT day::text,what,code AS account,currency,counts,(amount*100)::float8 AS amount,from_record AS from,by_record AS by
       FROM north_star_internal.ledger_cash_lines($1,$2,$3,$4,$5,$6::date,$7::date) ORDER BY day,what,code,amount`,
    [goods, since, through],
  );
export interface Step {
  readonly reason: string;
  readonly currency: string;
  readonly amount: number;
  readonly from: string | null;
}
export const steps = (
  on: WhenPaidOn,
  goods: Goods,
  since: string,
  through: string,
) =>
  asked<Step>(
    on,
    `SELECT reason,currency,(amount*100)::float8 AS amount,from_record AS from
       FROM north_star_internal.ledger_cash_steps($1,$2,$3,$4,$5,$6::date,$7::date) ORDER BY 1,2,3`,
    [goods, since, through],
  );
/** Sums by the answer of a column, empty ones left out. */
export function sums<T extends { readonly amount: number }>(
  rows: readonly T[],
  by: (row: T) => string,
): Record<string, number> {
  const all = new Map<string, number>();
  for (const row of rows)
    all.set(by(row), (all.get(by(row)) ?? 0) + row.amount);
  return Object.fromEntries(
    [...all]
      .filter(([, sum]) => sum !== 0)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
}

/** The accounts of a made-up company, by number. */
const CHART = [
  ['1010', 'cash'],
  ['1020', 'cash'],
  ['1050', 'undeposited_funds'],
  ['1100', 'receivable'],
  ['1200', 'inventory_asset'],
  ['1300', 'tax_recoverable'],
  ['1410', 'other_current_asset'],
  ['1400', 'prepaid_expense'],
  ['1500', 'fixed_asset'],
  ['1550', 'accumulated_depreciation'],
  ['2000', 'payable'],
  ['2100', 'tax_payable'],
  ['2200', 'accrued_liability'],
  ['2250', 'accrued_liability'],
  ['2300', 'deferred_revenue'],
  ['2400', 'other_current_liability'],
  ['2500', 'loan'],
  ['3000', 'owner_equity'],
  ['3900', 'opening_balance'],
  ['4000', 'revenue'],
  ['4100', 'revenue'],
  ['5000', 'cost_of_sales'],
  ['6000', 'expense'],
  ['6010', 'expense'],
  ['6050', 'expense'],
  ['6100', 'bank_fees'],
  ['6900', 'other_expense'],
] as const;
/** The account goods wait on between their arrival and their bill. */
export const CLEARING = '2250';
/** Hours and the like wait here before they go into goods (MADE-COST-1). */
export const BEING_BUILT = '1410';

/** Another company beside `on`, with books and a chart of its own, that keeps
 * its stock in the books. */
export async function anotherCompany(on: WhenPaidOn): Promise<WhenPaidOn> {
  const company = randomUUID();
  const accounts = new Map(CHART.map(([code]) => [code, randomUUID()]));
  const { name } = on.table(`${NS}:entity.legal_entity`);
  const client = await on.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL session_replication_role = replica');
    // The company of `on` once more: with a code of its own, and not the first one.
    const own = on.table(`${NS}:entity.legal_entity`);
    const code = own.column(`${NS}:field.legal_entity_code`);
    const isFirst = own.column(`${NS}:field.legal_entity_is_default`);
    const { rows } = await client.query<{ columns: string }>(
      `SELECT string_agg('"'||attname||'"',',' ORDER BY attnum) AS columns FROM pg_attribute
        WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' AND '"'||attname||'"'<>ALL($2)`,
      [name, ['"record_id"', code, isFirst]],
    );
    const { columns } = rows[0]!;
    await client.query(
      `INSERT INTO ${name}(record_id,${code},${isFirst},${columns}) SELECT $1,$3,false,${columns} FROM ${name} WHERE record_id=$2`,
      [company, on.company, `C${company.slice(0, 8)}`],
    );
    const values = [on.tenantId, on.environmentId, company];
    await client.query(
      `INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2020-01-01')`,
      values,
    );
    await client.query(
      `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
        SELECT $1,$2,$3,x.id,x.code,'northstar.ledger:role.'||x.kind,'Account '||x.code FROM jsonb_to_recordset($4::jsonb) AS x(id uuid,code text,kind text)`,
      [
        ...values,
        JSON.stringify(
          CHART.map(([code, kind]) => ({ id: accounts.get(code), code, kind })),
        ),
      ],
    );
    await client.query(
      `INSERT INTO platform.stock_accounting_companies(tenant_id,environment_id,company_id,asset_account,clearing_account,release_id) VALUES ($1,$2,$3,$4,$5,$6)`,
      [...values, accounts.get('1200'), accounts.get(CLEARING), on.releaseId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return { ...on, company, accounts };
}
