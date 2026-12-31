/**
 * SAY-LEDGER: a company whose books are opened, filled and closed by hand, and
 * whoever presses there what the engines of the ledger state.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  checkConfig,
  together,
} from '../../packages/canonical-model/src/config-check.js';
import { namedAccount } from '../../packages/canonical-model/src/config-blocks-ledger.js';
import {
  BOOKS_BEGUN,
  BOOKS_SETTING,
} from '../../packages/canonical-model/src/config-blocks-papers.js';
import {
  CALENDAR,
  type Company,
} from '../../packages/canonical-model/src/config-contract.js';
import { RULE_WORTH_SEEN } from '../../packages/canonical-model/src/currency-words.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import { hireRelease, type Row } from './company-rule-fixture.js';
import { field, id, operation, relation } from './config-made-up.js';
import { booksOf, papersOf } from './config-papers-world.js';
import { kindOfAccount } from './config-papers.js';
import { pressWay, sayWay } from './config-ways.js';
import {
  ConfigDriver,
  withConfigWorld,
  type ConfigWorld,
} from './config-world.js';

type Values = Record<string, ImmutableJsonValue>;
/** A company whose books have begun, with an account named for these kinds. */
export const bookkeeping = (
  kinds: readonly string[],
  more: Company = { name: 'north' },
): Company => ({
  ...more,
  settings: { [BOOKS_SETTING]: BOOKS_BEGUN, ...more.settings },
  setUp: [
    CALENDAR.id,
    ...kinds.map((one) => namedAccount(kindOfAccount(one))),
    ...(more.setUp ?? []),
  ],
});

export interface LedgerDesk {
  readonly at: ConfigWorld;
  readonly driver: ConfigDriver;
  readonly books: ReturnType<typeof booksOf> & {
    /** An account of this kind, and the account map names it. */
    named: (kind: string, code?: string) => Promise<void>;
    /** Entries that a record has in the books. */
    entries: (recordId: string) => Promise<number>;
    /** And their numbers, the newest last. */
    numbersOf: (recordId: string) => Promise<readonly string[]>;
  };
  /** A new record; '' is left empty. */
  readonly make: (
    type: string,
    values: Values,
    links?: Values,
  ) => Promise<string>;
  /** The same, and what came of it. */
  readonly tried: (
    type: string,
    values: Values,
    links?: Values,
  ) => Promise<string>;
  readonly linesOf: ReturnType<typeof papersOf>['linesOf'];
  /** Pressed: it goes, or is refused by a code that the act is stated to give;
   * `|` and words stand where a person reads no code. */
  readonly met: (
    what: string,
    actId: string,
    said: string,
    code: string | null,
  ) => void;
  /** An act of a record: its action, `update` or `archive`. */
  readonly does: (
    what: string,
    type: string,
    does: string,
    recordId: string,
    code: string | null,
    values?: Values,
    /** Its review was read, as on its page. */
    read?: boolean,
  ) => Promise<void>;
  /** An act of the ledger on the company, by the end of its name. */
  readonly company: (act: string, says: Values) => Promise<string>;
  /** The same, pressed: it goes, or is refused by a code that is stated. */
  readonly act: (
    what: string,
    act: string,
    says: Values,
    code: string | null,
  ) => Promise<void>;
  /** Each box that has to be filled in left empty, one after another. */
  readonly emptied: (
    act: string,
    says: Values,
    codes?: Readonly<Record<string, string>>,
  ) => Promise<void>;
  readonly note: (what: string) => void;
  /** Every way that the check gives of a made-up type, in this company. */
  readonly ways: (company: Company, atLeast: number) => Promise<void>;
}

export const atTheLedger = (
  name: string,
  design: () => Row,
  work: (desk: LedgerDesk) => Promise<void>,
) =>
  test(name, { timeout: 500_000 }, async (t) => {
    const made = design();
    const { acts } = together(made);
    const no: string[] = [];
    let [went, refused] = [0, 0];
    const met: LedgerDesk['met'] = (what, actId, said, code) => {
      t.diagnostic(
        `${actId.split(/operation\.(?:custom_)?/u)[1]!}, ${what}: ${said.slice(0, 420)}`,
      );
      const [stated, words] = (code ?? '').split('|') as [string, string?];
      const told =
        code === null
          ? said === 'succeeded'
          : words === undefined
            ? said.includes(stated)
            : said.includes(words) && said !== 'succeeded';
      if (!told) no.push(`${actId}, ${what}: ${said}`);
      else if (code === null) went += 1;
      else {
        refused += 1;
        // By a need of the act, or inside it, where a box is left empty.
        const act = acts.get(actId);
        if (
          !act?.needs.some(({ refusal }) => refusal === stated) &&
          !JSON.stringify(act?.inside?.contract)?.includes(
            `"refusal":"${stated}"`,
          )
        )
          no.push(`${actId}, ${what}: ${stated} is stated by nobody`);
      }
    };
    await withConfigWorld(
      `ledger-${name.replaceAll(/\W+/gu, '-').toLowerCase()}`,
      made,
      hireRelease(made),
      async (at) => {
        const driver = new ConfigDriver(at, made, checkConfig(made), true);
        const books = booksOf(at);
        const { trusted } = books;
        const create = async (
          type: string,
          values: Values,
          links: Values = {},
        ) => {
          const recordId = randomUUID();
          const said = await driver.invoke(
            driver.owner(),
            operation(`${type}_create`),
            {
              ...{ recordId, legalEntityId: COMPANY },
              values: Object.fromEntries(
                Object.entries(values)
                  .filter(([, one]) => one !== '')
                  .map(([key, one]) => [field(`${type}_${key}`), one]),
              ),
              relations: Object.fromEntries(
                Object.entries(links).map(([key, one]) => [
                  relation(`${type}_${key}`),
                  one,
                ]),
              ),
            },
            false,
          );
          return { recordId, said };
        };
        const make: LedgerDesk['make'] = async (type, values, links) => {
          const { recordId, said } = await create(type, values, links);
          assert.equal(said, 'succeeded', `${type} ${JSON.stringify(values)}`);
          return recordId;
        };
        const pressed: LedgerDesk['company'] = async (act, says) => {
          const { revision } = await at.world.read('legal_entity', COMPANY);
          return driver.invoke(
            driver.owner(),
            id(`operation.bookkeeping_${act}`),
            {
              ...{ recordId: COMPANY, expectedRevision: revision },
              arguments: says,
            },
            false,
          );
        };
        await work({
          ...{ at, driver, make, met },
          tried: async (type, values, links) =>
            (await create(type, values, links)).said,
          linesOf: papersOf(at, driver).linesOf,
          note: (what) => t.diagnostic(what),
          books: {
            ...books,
            async named(kind, code) {
              await books.account(kind, code);
              await trusted([
                `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
                 SELECT tenant_id,environment_id,company_id,kind_role_id,account_id FROM platform.ledger_accounts
                  WHERE (tenant_id,environment_id)=(:scope) AND company_id=$1 AND kind_role_id=$2 AND active
                  ORDER BY account_code DESC LIMIT 1`,
                [COMPANY, kindOfAccount(kind)],
              ]);
            },
            numbersOf: async (recordId) =>
              (
                await trusted([
                  `SELECT entry_number::text AS n FROM platform.ledger_entries WHERE record_id=$1 ORDER BY entry_number`,
                  [recordId],
                ])
              ).map(({ n }) => String(n)),
            entries: async (recordId) =>
              Number(
                (
                  await trusted([
                    `SELECT count(*) AS n FROM platform.ledger_entries WHERE record_id=$1`,
                    [recordId],
                  ])
                )[0]!.n,
              ),
          },
          async does(what, type, does, recordId, code, values, read = false) {
            const actId = operation(
              ['update', 'archive'].includes(does)
                ? `${type}_${does}`
                : `${type}_action_${does}`,
            );
            const { revision } = await at.world.read(
              `custom_${type}`,
              recordId,
            );
            // CURRENCY-1: the page reads out what it is worth, and sends it back.
            const worth = read
              ? await driver.owner()((view) =>
                  at.runtime.operationGateway.previewRuleWorth(
                    view,
                    actId,
                    recordId,
                    COMPANY,
                  ),
                )
              : null;
            met(
              what,
              actId,
              await driver.invoke(
                driver.owner(),
                actId,
                {
                  ...{ recordId, expectedRevision: revision },
                  ...(worth === null ? {} : { [RULE_WORTH_SEEN]: worth }),
                  ...(values
                    ? {
                        patch: Object.fromEntries(
                          Object.entries(values).map(([key, one]) => [
                            field(`${type}_${key}`),
                            one,
                          ]),
                        ),
                      }
                    : {}),
                },
                false,
              ),
              code,
            );
          },
          company: pressed,
          act: async (what, act, says, code) =>
            met(
              what,
              id(`operation.bookkeeping_${act}`),
              await pressed(act, says),
              code,
            ),
          async emptied(act, says, codes = {}) {
            for (const key of Object.keys(says))
              met(
                `no ${key}`,
                id(`operation.bookkeeping_${act}`),
                await pressed(act, { ...says, [key]: '' }),
                codes[key] ?? 'ledger.invalidOperation',
              );
          },
          async ways(company, atLeast) {
            const own = [
              ...checkConfig(made, { companies: [company] }).ways,
            ].flatMap(([one, all]) => (one.includes('custom_') ? all : []));
            assert.ok(own.length >= atLeast, String(own.length));
            for (const way of own) {
              const said = await pressWay(at, driver, way);
              if (said) no.push(`${sayWay(way)}: ${said}`);
            }
            t.diagnostic(`${String(own.length)} ways`);
          },
        });
      },
    );
    t.diagnostic(`${String(went)} went, ${String(refused)} refused`);
    assert.deepEqual(no, []);
  });
