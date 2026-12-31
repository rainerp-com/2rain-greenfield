/**
 * SAY-1: papers of a made-up trade (lantern oil), for the statements of the
 * engines of papers, and the books of the company they are pressed in. No code
 * names their types; every part is a change of Customize.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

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
  operation,
  relation,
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
export const papersDesign = (
  papers: readonly unknown[],
  more: readonly unknown[] = [],
): Row => designOf([...papers, ...more]);

type Values = Record<string, ImmutableJsonValue>;
/** The books of the one company, at storage level: which of them are there. */
export function booksOf({ pool }: ConfigWorld) {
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
    account: (kind: string) =>
      trusted([
        `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
         VALUES (:scope,$1,gen_random_uuid(),$2,$3,true,$4)`,
        [
          COMPANY,
          String((codes += 10)),
          kindOfAccount(kind),
          `An account, ${kind}`,
        ],
      ]),
    /** All accounts of a kind, in use or not. */
    use: (kind: string, active: boolean) =>
      trusted([
        `UPDATE platform.ledger_accounts SET active=$3
          WHERE (tenant_id,environment_id)=(:scope) AND company_id=$1 AND kind_role_id=$2`,
        [COMPANY, kindOfAccount(kind), active],
      ]),
    /** The money the books are kept in. */
    home: (currency: string) =>
      trusted([
        `UPDATE platform.ledger_companies SET home_currency=$2
          WHERE (tenant_id,environment_id)=(:scope) AND company_id=$1`,
        [COMPANY, currency],
      ]),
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
    create,
    /** A paper with these values, and a line for each amount: '' for none. */
    async paper(
      type: string,
      {
        values = {},
        amounts = [],
      }: { values?: Values; amounts?: readonly string[] } = {},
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
          },
          { [relation(`${type}_lines_parent`)]: recordId },
        );
        assert.equal(line.said, 'succeeded');
      }
      return recordId;
    },
    async press(type: string, does: string, recordId: string): Promise<string> {
      const { revision } = await at.world.read(`custom_${type}`, recordId);
      return driver.invoke(
        driver.owner(),
        operation(`${type}_action_${does}`),
        { recordId, expectedRevision: revision, arguments: {} },
        false,
      );
    },
    stage: (type: string, recordId: string) =>
      driver.stage(entity(type), recordId),
  };
}
