/**
 * SAY-1: the books and the stock of the company that the made-up papers of
 * `config-papers.ts` are pressed in, and whoever makes and presses them there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import type { Row } from './company-rule-fixture.js';
import { entity, field, id, operation, relation } from './config-made-up.js';
import { kindOfAccount } from './config-papers.js';
import type { ConfigDriver, ConfigWorld } from './config-world.js';
import { setUpOtherCurrencies } from './other-currency.js';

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
    /** And no longer, as in another company that never turned it on. */
    noNumbers: () =>
      trusted(
        ['SET LOCAL session_replication_role = replica', []],
        ['DELETE FROM platform.stock_tracking_switches', []],
      ),
    /** The company uses dollars beside its own money, at these rates. */
    async dollars(...rates: readonly (readonly [day: string, rate: string])[]) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(
          `SELECT set_config('north_star.tenant_id',tenant_id::text,true),set_config('north_star.environment_id',environment_id::text,true)
             FROM platform.ledger_companies WHERE company_id=$1`,
          [COMPANY],
        );
        await setUpOtherCurrencies(client, COMPANY, { USD: rates });
        await client.query('COMMIT');
      } finally {
        client.release();
      }
    },
    /** The books are closed through this day, whatever is open in dollars. */
    closeAnyhow: (day: string) =>
      trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          'UPDATE platform.ledger_companies SET closed_through=$2 WHERE company_id=$1',
          [COMPANY, day],
        ],
      ),
    /** What a paper booked stands on a bank statement, finished or not. */
    onStatement: (paper: string, finished: boolean) =>
      trusted(
        ['SET LOCAL session_replication_role = replica', []],
        ['DELETE FROM platform.bank_reconciliation_matches', []],
        [
          `WITH entry AS (SELECT x.*, l.line_number, l.amount, l.account_id, gen_random_uuid() AS one
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
              WHERE x.record_id=$1 AND l.role_id='northstar.ledger:role.cash'),
            matched AS (INSERT INTO platform.bank_reconciliation_matches (tenant_id,environment_id,company_id,match_set,line_id,entry_id,entry_line,amount,invocation_id)
              SELECT tenant_id,environment_id,company_id,one,one,entry_id,line_number,amount,one FROM entry),
            sets AS (INSERT INTO platform.bank_match_sets (tenant_id,environment_id,company_id,match_set,account_id,currency_code,principal_id,invocation_id)
              SELECT tenant_id,environment_id,company_id,one,account_id,currency_code,one,one FROM entry WHERE $2),
            lines AS (INSERT INTO platform.bank_statement_lines (tenant_id,environment_id,company_id,reconciliation_id,line_id,line_number,statement_date,amount,description,held)
              SELECT tenant_id,environment_id,company_id,one,one,1,accounting_date,amount,'A line',true FROM entry WHERE $2)
           INSERT INTO platform.bank_reconciliations (tenant_id,environment_id,company_id,reconciliation_id,bank_account_id,currency_code,period_start,period_end,opening_balance,closing_balance,statement_digest,state,completed_at)
             SELECT tenant_id,environment_id,company_id,one,account_id,currency_code,'2026-01-01','2031-01-01',0,0,repeat('0',64),'completed',now() FROM entry WHERE $2`,
          [paper, finished],
        ],
      ),
    /** This account is kept for what another company of the owner owes. */
    keepForOther: (from: string, to: string) =>
      trusted(
        ['SET LOCAL session_replication_role = replica', []],
        [
          `INSERT INTO platform.ledger_intercompany_accounts (tenant_id,environment_id,company_id,counterparty_company_id,due_from_account_id,due_to_account_id,designated_by,invocation_id)
           SELECT :scope,$1,gen_random_uuid(),min(account_id::text) FILTER (WHERE account_code=$2)::uuid,min(account_id::text) FILTER (WHERE account_code=$3)::uuid,gen_random_uuid(),gen_random_uuid()
             FROM platform.ledger_accounts WHERE company_id=$1`,
          [COMPANY, from, to],
        ],
      ),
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
      me,
      id,
      { recordId, legalEntityId: COMPANY, values, relations },
      false,
    );
    return { recordId, said };
  };
  /** Who makes and presses from now on: somebody with this role, or the owner. */
  let me = driver.owner();
  const be = (role?: string) => {
    me = role === undefined ? driver.owner() : at.people.get(role)!;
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
    ...{ create, another, be },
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
        me,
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
        me,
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
        links = {},
      }: {
        values?: Values;
        nobody?: boolean;
        rows?: readonly Values[];
        /** What each of its lines chooses. */
        links?: Values;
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
          { ...links, [relation(`${type}_lines_parent`)]: made.recordId },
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
    /** What is said to whoever puts away a ware or a place. */
    async putAway(type: 'item' | 'location', recordId: string) {
      const { revision } = await at.world.read(type, recordId);
      return driver.invoke(
        driver.owner(),
        id(`operation.${type}_archive`),
        { recordId, expectedRevision: revision },
        false,
      );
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
        me,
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

/** Makes what a bill of goods names, and the bill itself. */
export function goodsOf(papers: ReturnType<typeof papersOf>, place: string) {
  const make = async (local: string, values: Values, links: Values) => {
    const { recordId, said } = await papers.create(
      operation(`${local}_create`),
      Object.fromEntries(
        Object.entries(values).map(([key, one]) => [
          field(`${local}_${key}`),
          one,
        ]),
      ),
      Object.fromEntries(
        Object.entries(links).map(([key, one]) => [
          relation(`${local}_${key}`),
          one,
        ]),
      ),
    );
    assert.equal(said, 'succeeded', local);
    return recordId;
  };
  const line = { line_number: '1', description: 'Oil', unit: 'ea' };
  const head = { name: 'Oil', currency: 'CAD' };
  return {
    seller: () => make('oil_seller', { name: 'Oil & Co' }, {}),
    /** Ten asked for at 3.00, two of them came in, received or not yet. */
    async came(
      seller: string,
      ware: string,
      day: string,
      receive = true,
      /** An order that something came in for already. */
      known?: { readonly order: string; readonly asked: string },
    ) {
      const order =
        known?.order ??
        (await make('oil_orders', head, { seller, location: place }));
      const asked =
        known?.asked ??
        (await make(
          'oil_orders_lines',
          { ...line, asked: '10', unit_price: '3' },
          { parent: order, ware },
        ));
      if (!known)
        assert.equal(
          await papers.act('oil_orders', 'action_open', order),
          'succeeded',
        );
      const arrival = await make(
        'oil_arrivals',
        {
          ...head,
          received_at: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: `${day}T09:00`,
          },
        },
        { order, location: place },
      );
      const came = await make(
        'oil_arrivals_lines',
        { ...line, arrived: '2', unit_cost: '3' },
        { parent: arrival, ware, stock_location: place, origin: asked },
      );
      for (const does of ['mark_ready', ...(receive ? ['receive_stock'] : [])])
        assert.equal(
          await papers.act('oil_arrivals', `action_${does}`, arrival),
          'succeeded',
          does,
        );
      return { ware, order, asked, came, arrival };
    },
    /** Goods sent back out of an arrival, or taken in again out of a return:
     * a line for each of these, or none. */
    async back(
      type: 'oil_returned' | 'oil_again',
      from: string,
      moment: string,
      rows: readonly (readonly [
        line: string,
        asked: string,
        quantity: string,
      ])[],
    ) {
      const again = type === 'oil_again';
      const id = await make(
        type,
        {
          name: 'Oil',
          [again ? 'taken_in_at' : 'sent_back_at']: {
            schemaVersion: 'northstar.date-time-value/v1',
            civil: moment,
          },
        },
        { [again ? 'return' : 'arrival']: from },
      );
      const lines: string[] = [];
      for (const [of, asked, quantity] of rows)
        lines.push(
          await make(
            `${type}_lines`,
            { ...line, quantity },
            {
              ...{ parent: id, order_line: asked },
              [again ? 'return_line' : 'arrival_line']: of,
            },
          ),
        );
      return { id, lines };
    },
    /** A bill of a delivery: its line says these values, or those of all there. */
    async bill(
      supplier: string,
      day: string,
      { ware, asked, came }: Record<'ware' | 'asked' | 'came', string>,
      more: Values = {},
    ) {
      const bill = await make(
        'oil_bills',
        { ...head, document_date: day },
        { supplier },
      );
      await make(
        'oil_bills_lines',
        {
          ...{ line_number: '1', unit: 'ea', billed: '2', price: '3' },
          ...{ amount: '6', ...more },
        },
        { parent: bill, request: asked, delivery: came, product: ware },
      );
      return bill;
    },
  };
}
