/**
 * SAY-1: papers of a made-up trade (lantern oil), for the statements of the
 * engines of papers, and the books of the company they are pressed in. No code
 * names their types; every part is a change of Customize.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applicationDocument,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import {
  designOf,
  entity,
  field,
  id,
  lines,
  link,
  operation,
  relation,
  stages,
  type,
} from './config-made-up.js';
import type { ConfigDriver, ConfigWorld } from './config-world.js';

export const kindOfAccount = (name: string) => `northstar.ledger:role.${name}`;
/** Bills with lines, money with an amount, and the uses of it: what the office
 * buys (oil), and what it sells (wicks). `wick_bank` goes straight to the bank. */
export const oilPapers = (): readonly unknown[] => [
  type('Oil seller'),
  ...openDocument(
    entity('oil_bills'),
    'Oil bills',
    entity('oil_seller'),
    'OB',
    'debit',
    'payable',
  ),
  ...openDocument(
    entity('oil_paid'),
    'Oil paid',
    entity('oil_seller'),
    'OP',
    'credit',
    'payable',
  ),
  ...applicationDocument(
    entity('oil_uses'),
    'Oil uses',
    entity('oil_paid'),
    entity('oil_bills'),
    'Payment',
    'Bill',
  ),
];
export const wickPapers = (): readonly unknown[] => [
  type('Wick buyer'),
  ...openDocument(
    entity('wick_bills'),
    'Wick bills',
    entity('wick_buyer'),
    'WB',
  ),
  ...openDocument(
    entity('wick_money'),
    'Wick money',
    entity('wick_buyer'),
    'WM',
    'credit',
  ),
  ...openDocument(
    entity('wick_bank'),
    'Wick bank',
    entity('wick_buyer'),
    'WK',
    'credit',
    'receivable',
    undefined,
    true,
  ),
  ...applicationDocument(
    entity('wick_uses'),
    'Wick uses',
    entity('wick_money'),
    entity('wick_bills'),
    'Receipt',
    'Invoice',
  ),
];
/** Credits that take back lines of these papers, and their uses on them. */
const creditOf = (
  paper: string,
  local: string,
  party: string,
  prefix: string,
  direction: 'receivable' | 'payable',
) => {
  const label = (one: string) =>
    (one.charAt(0).toUpperCase() + one.slice(1)).replaceAll('_', ' ');
  const sells = direction === 'receivable';
  return [
    ...openDocument(
      entity(local),
      label(local),
      entity(party),
      prefix,
      'credit',
      direction,
      kindOfAccount(sells ? 'revenue' : 'expense'),
      false,
      {
        invoice: entity(paper),
        lines: entity(`${paper}_lines`),
        from: entity(`${local}_lines`),
        quantity: sells,
        eachAccount: !sells,
      },
    ),
    ...applicationDocument(
      entity(`${local}_uses`),
      label(`${local}_uses`),
      entity(local),
      entity(paper),
      'Credit',
      sells ? 'Invoice' : 'Bill',
    ),
  ];
};
export const oilCredits = () =>
  creditOf('oil_bills', 'oil_credits', 'oil_seller', 'OC', 'payable');
export const wickCredits = () =>
  creditOf('wick_bills', 'wick_credits', 'wick_buyer', 'WC', 'receivable');
export const jobCredits = () =>
  creditOf('job_bills', 'job_credits', 'wick_buyer', 'JC', 'receivable');
/** Each line says its kind, its account, or both. */
export const LINE_KINDS: Readonly<Record<string, readonly string[]>> = {
  oil_bills: ['expense', 'fixed_asset'],
  wick_bills: ['revenue', 'other_income'],
};
export const eachLineSays = (papers: readonly unknown[]): readonly unknown[] =>
  papers.map((one) => {
    const patch = one as Row;
    const [, kinds] =
      Object.entries(LINE_KINDS).find(
        ([type]) => patch.entity === entity(type),
      ) ?? [];
    return patch.kind === 'declareOpenItemPosting' && kinds
      ? {
          ...patch,
          allowedRoleIds: kinds.map(kindOfAccount),
          ...{ lineChoosesAccount: true, lineAccounts: true },
        }
      : patch;
  });
export const papersDesign = (
  papers: readonly unknown[],
  more: readonly unknown[] = [],
): Row => designOf([...papers, ...more]);

/** SAY-1: jobs and calls whose lines are billed, each on papers of its own: a
 * job by the day its line was done, a call by what the line says it was. */
const MONEY = {
  ...{ label: 'Amount', type: 'money' },
  currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const papersFor = (label: string, prefix: string) => {
  const local = label.toLowerCase().replace(' ', '_');
  return openDocument(entity(local), label, entity('wick_buyer'), prefix).map(
    (one) => {
      const patch = one as Row;
      return patch.kind === 'addLineTable'
        ? {
            ...patch,
            // What each line is has to be said there.
            fields: (patch.fields as Row[]).map((field) =>
              field.label === 'Item' ? { ...field, required: true } : field,
            ),
          }
        : patch;
    },
  );
};
/** `sure`: whom a job is for, and in which money, has to be said. */
export const wickJobs = (sure = false): readonly unknown[] => [
  type('Wick buyer'),
  ...papersFor('Job bills', 'JB'),
  ...papersFor('Call bills', 'CB'),
  type('Wick jobs', [
    { label: 'Currency', type: 'currency', required: sure },
    { label: 'Their number', type: 'text' },
  ]),
  link('wick_jobs', 'Customer', 'wick_buyer', sure),
  stages(
    'wick_jobs',
    ['Open', 'Done', 'Finish'],
    ['Done', 'Open', 'Take back'],
    ['Done', 'Closed', 'Close'],
  ),
  lines('wick_jobs', 'Lines', [
    { label: 'Part', type: 'text' },
    MONEY,
    { label: 'Done on', type: 'date' },
  ]),
  bills('wick_jobs', 'job_bills', {
    gate: { states: ['open', 'done'].map((one) => stage('wick_jobs', one)) },
    lines: {
      copy: [
        {
          from: field('wick_jobs_lines_part'),
          to: field('job_bills_lines_item'),
        },
      ],
      lock: 'notIssued',
    },
    earned: { kind: 'field', fieldId: field('wick_jobs_lines_done_on') },
    fence: [field('wick_jobs_their_number')],
    holdStates: ['open', 'done', 'closed'].map((one) =>
      stage('wick_jobs', one),
    ),
  }),
  type('Wick calls', [{ label: 'Currency', type: 'currency', required: sure }]),
  link('wick_calls', 'Customer', 'wick_buyer', sure),
  {
    ...stages('wick_calls', ['Open', 'Off', 'Call off']),
    transitions: [
      { from: 'Open', to: 'Off', label: 'Call off', cancels: true },
    ],
  },
  lines('wick_calls', 'Lines', [{ label: 'Part', type: 'text' }, MONEY]),
  bills('wick_calls', 'call_bills', {
    lines: {
      words: {
        into: field('call_bills_lines_item'),
        own: field('wick_calls_lines_part'),
      },
      lock: 'notOnInvoice',
    },
    earned: { kind: 'pressDay' },
  }),
];
const stage = (owner: string, one: string) =>
  id(`state.custom_${owner}_${one}`);
const bills = (
  source: string,
  paper: string,
  { gate, lines: more, ...rest }: Row,
): Row => ({
  ...{ kind: 'declareDocumentGeneration', schemaVersion: 'v6' },
  ...{ label: 'Bill it', source: entity(source), ...(gate ? { gate } : {}) },
  target: {
    kind: 'bill',
    document: entity(paper),
    counterparty: relation(`${source}_customer`),
    currency: { fieldId: field(`${source}_currency`) },
    lines: {
      kind: 'relation',
      relation: relation(`${source}_lines_parent`),
      amount: field(`${source}_lines_amount`),
      ...(more as Row),
    },
    ...rest,
  },
});

type Values = Record<string, ImmutableJsonValue>;
/** The books of the one company, at storage level: which of them are there. */
export function booksOf({ pool, world }: ConfigWorld) {
  const trusted = async (
    ...statements: readonly (readonly [string, readonly unknown[]])[]
  ) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows } = await client.query<{ t: string; e: string }>(
        `SELECT p.tenant_id::text AS t, p.environment_id::text AS e
           FROM platform.active_release_pointers p LIMIT 1`,
      );
      const { t, e } = rows[0]!;
      await client.query(
        "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
        [t, e],
      );
      let last: Row[] = [];
      for (const [sql, values] of statements)
        last = (
          await client.query<Row>(sql.replaceAll(':scope', `'${t}','${e}'`), [
            ...values,
          ])
        ).rows;
      await client.query('COMMIT');
      return last;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  };
  let codes = 6000;
  return {
    trusted,
    /** The first day of the books. */
    start: (day: string) =>
      trusted(
        ['SELECT north_star_internal.ledger_provision_company($1)', [COMPANY]],
        [
          'SELECT north_star_internal.ledger_set_books_start($1,$2)',
          [COMPANY, day],
        ],
      ),
    account: (kind: string, code = String((codes += 10))) =>
      trusted([
        `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         VALUES (:scope,$1,gen_random_uuid(),$2,$3,true,$4)`,
        [COMPANY, code, kindOfAccount(kind), `An account, ${kind}`],
      ]),
    /** One entry of a paper goes to the bank with a deposit, on its page. */
    async deposit(driver: ConfigDriver, paper: string, total: string) {
      const [entry] = await trusted([
        `SELECT x.entry_number || ':' || l.line_number AS n, x.accounting_date::text AS day,
                (SELECT account_code FROM platform.ledger_accounts a
                  WHERE a.company_id = x.company_id AND a.kind_role_id = $2 AND a.active LIMIT 1) AS bank
           FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
          WHERE x.record_id = $1 AND l.side = 'D'`,
        [paper, kindOfAccount('cash')],
      ]);
      const { revision } = await world.read('legal_entity', COMPANY);
      return driver.invoke(
        driver.owner(),
        'northstar.app:operation.bookkeeping_bank_deposit',
        {
          recordId: COMPANY,
          expectedRevision: revision,
          arguments: {
            date: String(entry!.day),
            bankAccountId: String(entry!.bank),
            receipts: String(entry!.n),
            expectedTotal: total,
          },
        },
        false,
      );
    },
    /** The account with this number is used no more. */
    retire: (code: string) =>
      trusted([
        `UPDATE platform.ledger_accounts SET active=false
          WHERE (tenant_id,environment_id)=(:scope) AND company_id=$1 AND account_code=$2`,
        [COMPANY, code],
      ]),
    /** The money the books are kept in. */
    home: (currency: string) =>
      trusted([
        `UPDATE platform.ledger_companies SET home_currency=$2
          WHERE (tenant_id,environment_id)=(:scope) AND company_id=$1`,
        [COMPANY, currency],
      ]),
    /** From now on wares can be followed by lot and serial number. */
    trackNumbers: () =>
      trusted([
        `INSERT INTO platform.stock_tracking_switches(tenant_id,environment_id,company_id,principal_id,confirmation)
         VALUES (:scope,$1,gen_random_uuid(),'yes')`,
        [COMPANY],
      ]),
    /** The stock of the company is closed through this moment. */
    closeStock: (moment: string) =>
      trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          `UPDATE north_star_module.${physicalNameFor('table', id('entity.inventory_period_lock'))}
              SET ${physicalNameFor('column', id('field.inventory_period_lock_closed_through'))} = $1`,
          [moment],
        ],
      ),
    /** The company loses its business calendar, as if it never had one. */
    noCalendar: () =>
      trusted(
        ['SET LOCAL session_replication_role = replica', []],
        ['DELETE FROM platform.business_calendars', []],
      ),
    close: (day: string) =>
      trusted(
        [
          `INSERT INTO platform.boundary_lock_events (tenant_id,environment_id,owner_engine,boundary,scope_id,
             event_number,action,span,prior_through,new_through,snapshot_counter,exception_count,principal_id,invocation_id)
           VALUES (:scope,'northstar.ledger','closedThrough',$1,1,'close','period',NULL,$2,0,0,gen_random_uuid(),gen_random_uuid())`,
          [COMPANY, day],
        ],
        [
          'SELECT north_star_internal.ledger_set_closed_through($1,$2)',
          [COMPANY, day],
        ],
      ),
  };
}

const fromOf = (use: string) =>
  use.endsWith('credits_uses')
    ? 'credit'
    : use.startsWith('oil')
      ? 'payment'
      : 'receipt';
const named = (type: string, values: Values): Values =>
  Object.fromEntries(
    Object.entries(values)
      .filter(([, one]) => one !== '')
      .map(([key, one]) => [field(`${type}_${key}`), one]),
  );
/** Makes papers and presses acts on them, by the local names of made-up types. */
export function papersOf(at: ConfigWorld, driver: ConfigDriver) {
  const create = async (id: string, values: Values, relations: Values = {}) => {
    const recordId = randomUUID();
    const said = await driver.invoke(
      driver.owner(),
      id,
      { recordId, legalEntityId: COMPANY, values, relations },
      false,
    );
    return { recordId, said };
  };
  const sides = new Map<string, Promise<string>>();
  /** From now on papers are of somebody else. */
  const another = () => sides.clear();
  /** Whoever the papers of this kind are from, or for. */
  const party = (side: string) => {
    const known =
      sides.get(side) ??
      create(operation(`${side}_create`), {
        [field(`${side}_name`)]: 'Oil & Co',
      }).then(({ recordId, said }) => {
        assert.equal(said, 'succeeded');
        return recordId;
      });
    sides.set(side, known);
    return known;
  };
  return {
    ...{ create, another },
    /** A paper with these values, and a line for each amount: '' for none. */
    async paper(
      type: string,
      {
        values = {},
        amounts = [],
        line: says = {},
      }: {
        values?: Values;
        amounts?: readonly string[];
        /** What each of its lines says besides. */
        line?: Values;
      } = {},
    ): Promise<string> {
      const { recordId, said } = await create(
        operation(`${type}_create`),
        Object.fromEntries(
          Object.entries({ name: 'A paper', currency: 'CAD', ...values })
            .filter(([, one]) => one !== '')
            .map(([key, one]) => [field(`${type}_${key}`), one]),
        ),
        type.startsWith('oil')
          ? { [relation(`${type}_supplier`)]: await party('oil_seller') }
          : { [relation(`${type}_customer`)]: await party('wick_buyer') },
      );
      assert.equal(said, 'succeeded', JSON.stringify(values));
      for (const [n, amount] of amounts.entries()) {
        const line = await create(
          operation(`${type}_lines_create`),
          {
            [field(`${type}_lines_line_number`)]: String(n + 1),
            ...(amount ? { [field(`${type}_lines_amount`)]: amount } : {}),
            ...Object.fromEntries(
              Object.entries(says).map(([key, one]) => [
                field(`${type}_lines_${key}`),
                one,
              ]),
            ),
          },
          { [relation(`${type}_lines_parent`)]: recordId },
        );
        assert.equal(line.said, 'succeeded');
      }
      return recordId;
    },
    linesOf: async (type: string, paper: string): Promise<readonly string[]> =>
      (
        await at.pool.query<{ id: string }>(
          `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', entity(`${type}_lines`))}
            WHERE ${physicalNameFor('column', `${relation(`${type}_lines_parent`)}/target-record-id`)} = $1 ORDER BY 1`,
          [paper],
        )
      ).rows.map(({ id }) => id),
    /** A credit that takes back these lines of a paper, each for an amount. */
    async credit(
      type: string,
      paper: string,
      rows: readonly (readonly [line: string, amount: string])[],
      values: Values = {},
    ): Promise<string> {
      const oil = type.startsWith('oil');
      const { recordId, said } = await create(
        operation(`${type}_create`),
        named(type, { name: 'A credit', currency: 'CAD', ...values }),
        {
          [relation(`${type}_${oil ? 'supplier' : 'customer'}`)]: await party(
            oil ? 'oil_seller' : 'wick_buyer',
          ),
          [relation(`${type}_${oil ? 'bill' : 'invoice'}`)]: paper,
        },
      );
      assert.equal(said, 'succeeded');
      for (const [n, [line, amount]] of rows.entries()) {
        const made = await create(
          operation(`${type}_lines_create`),
          named(`${type}_lines`, { line_number: String(n + 1), amount }),
          {
            [relation(`${type}_lines_parent`)]: recordId,
            [relation(`${type}_lines_${oil ? 'bill' : 'invoice'}_line`)]: line,
          },
        );
        assert.equal(made.said, 'succeeded');
      }
      return recordId;
    },
    /** Money used on a paper, by the type of the use; and taken off again. */
    async use(type: string, money: string, paper: string, amount: string) {
      const [from, to] = [
        fromOf(type),
        type.startsWith('oil') ? 'bill' : 'invoice',
      ];
      return create(
        operation(`${type}_create`),
        { [field(`${type}_amount`)]: amount },
        {
          [relation(`${type}_${from}`)]: money,
          [relation(`${type}_${to}`)]: paper,
        },
      );
    },
    takeOff: (type: string, money: string, use: string) =>
      driver.invoke(
        driver.owner(),
        operation(`${type}_archive`),
        {
          recordId: use,
          relations: {
            [relation(`${type}_${fromOf(type)}`)]: money,
          },
        },
        false,
      ),
    async press(
      type: string,
      does: string,
      recordId: string,
      says: Values = {},
    ): Promise<string> {
      const { revision } = await at.world.read(`custom_${type}`, recordId);
      return driver.invoke(
        driver.owner(),
        operation(`${type}_action_${does}`),
        { recordId, expectedRevision: revision, arguments: says },
        false,
      );
    },
    /** A record whose lines are billed, with its lines, each value as given. */
    async job(
      type: string,
      {
        values = {},
        nobody = false,
        rows: all = [],
      }: {
        values?: Values;
        nobody?: boolean;
        rows?: readonly Values[];
      },
    ) {
      const made = await create(
        operation(`${type}_create`),
        named(type, { name: 'A job', currency: 'CAD', ...values }),
        nobody
          ? {}
          : { [relation(`${type}_customer`)]: await party('wick_buyer') },
      );
      assert.equal(made.said, 'succeeded');
      const lineIds: string[] = [];
      for (const [n, row] of all.entries()) {
        const { recordId, said } = await create(
          operation(`${type}_lines_create`),
          named(`${type}_lines`, { line_number: String(n + 1), ...row }),
          { [relation(`${type}_lines_parent`)]: made.recordId },
        );
        assert.equal(said, 'succeeded');
        lineIds.push(recordId);
      }
      return { id: made.recordId, lineIds };
    },
    /** The one of this type that a press made. */
    async madeBy(type: string, press: () => Promise<void>): Promise<string> {
      const before = await this.all(type);
      await press();
      const made = (await this.all(type)).filter(
        (one) => !before.includes(one),
      );
      assert.equal(made.length, 1);
      return made[0]!;
    },
    async all(type: string): Promise<readonly string[]> {
      const { rows } = await at.pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM north_star_module.${physicalNameFor('table', entity(type))}`,
      );
      return rows.map(({ id }) => id);
    },
    /** A ware or a place of those that every design has. */
    async common(type: 'item' | 'location', values: Values): Promise<string> {
      const recordId = randomUUID();
      const said = await driver.invoke(
        driver.owner(),
        id(`operation.${type}_create`),
        {
          ...{ recordId, relations: {} },
          values: Object.fromEntries(
            Object.entries(values).map(([key, one]) => [
              id(`field.${type}_${key}`),
              one,
            ]),
          ),
        },
        false,
      );
      assert.equal(said, 'succeeded');
      return recordId;
    },
    /** Goods that came in on this day, ready to be received. */
    async arrival(
      order: string,
      place: string,
      day: string,
      rows: readonly (readonly [ware: string, values?: Values])[],
      values: Values = {},
    ): Promise<string> {
      const { recordId, said } = await create(
        operation('wick_arrivals_create'),
        named('wick_arrivals', {
          name: 'An arrival',
          received_at: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${day}T09:00`,
          },
          ...values,
        }),
        { [relation('wick_arrivals_order')]: order },
      );
      assert.equal(said, 'succeeded');
      for (const [n, [ware, says]] of rows.entries()) {
        const line = await create(
          operation('wick_arrivals_lines_create'),
          named('wick_arrivals_lines', {
            ...{ line_number: String(n + 1), arrived: '2', unit: 'ea' },
            ...says,
          }),
          {
            [relation('wick_arrivals_lines_parent')]: recordId,
            [relation('wick_arrivals_lines_ware')]: ware,
            [relation('wick_arrivals_lines_shelf')]: place,
          },
        );
        assert.equal(line.said, 'succeeded');
      }
      return recordId;
    },
    /** Any act on a record as it stands, with values where it takes them. */
    async act(type: string, does: string, recordId: string, values?: Values) {
      const { revision } = await at.world.read(`custom_${type}`, recordId);
      return driver.invoke(
        driver.owner(),
        operation(`${type}_${does}`),
        {
          ...{ recordId, expectedRevision: revision },
          ...(values ? { patch: named(type, values) } : {}),
        },
        false,
      );
    },
    stage: (type: string, recordId: string) =>
      driver.stage(entity(type), recordId),
  };
}

/** SAY-1: goods of a made-up trade that come in, on a record of their own with
 * its lines; `priced`: each line has its cost, and its lot or serial number. */
export const wickGoods = (priced: boolean): readonly unknown[] => [
  type('Wick orders'),
  type(
    'Wick arrivals',
    priced ? [{ label: 'Currency', type: 'currency', required: true }] : [],
  ),
  link('wick_arrivals', 'Order', 'wick_orders', true),
  {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity('wick_arrivals') },
    fieldId: field('wick_arrivals_received_at'),
    label: 'Received at',
    required: true,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
  },
  lines('wick_arrivals', 'Lines', [
    {
      ...{ label: 'Arrived', type: 'exactDecimal', required: true },
      ...{ precision: 29, scale: 9 },
    },
    { label: 'Unit', type: 'text', required: true },
    ...(priced
      ? [
          { label: 'Lot', type: 'text' },
          {
            ...{ label: 'Unit cost', type: 'exactDecimal', required: true },
            ...{ precision: 24, scale: 4 },
          },
        ]
      : []),
  ]),
  ...['item', 'location'].map((one) => ({
    kind: 'addLink',
    entity: entity('wick_arrivals_lines'),
    label: one === 'item' ? 'Ware' : 'Shelf',
    target: id(`entity.${one}`),
    required: true,
  })),
  {
    kind: 'declareLifecycle',
    entity: entity('wick_arrivals'),
    initial: 'Draft',
    states: ['Draft', 'Ready', 'Received'].map((label) => ({ label })),
    transitions: [{ label: 'Mark ready', from: 'Draft', to: 'Ready' }],
    receiveStock: {
      lines: relation('wick_arrivals_lines_parent'),
      effectiveAt: field('wick_arrivals_received_at'),
      quantity: field('wick_arrivals_lines_arrived'),
      unit: field('wick_arrivals_lines_unit'),
      item: relation('wick_arrivals_lines_ware'),
      location: relation('wick_arrivals_lines_shelf'),
      costObject: relation('wick_arrivals_order'),
      ...(priced
        ? {
            trackingNumber: field('wick_arrivals_lines_lot'),
            unitCost: field('wick_arrivals_lines_unit_cost'),
            currency: field('wick_arrivals_currency'),
          }
        : {}),
    },
  },
];
