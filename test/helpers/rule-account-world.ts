/**
 * RULE-ACCOUNT-1: companies that open their books by what people press: the first day, the
 * accounts, a rule on a type of their own and a supplier's bill. No row of the books is put
 * in by hand here. The type, the names and the amounts are invented, and the program knows none.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { RULE_WORTH_SEEN } from '../../packages/canonical-model/src/currency-words.js';
import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { posting } from './card-posting-types.js';
import {
  BILL_TYPE,
  NS,
  type MonthlyBooksWorld,
} from './monthly-books-world.js';

type Values = Record<string, ImmutableJsonValue>;
export const TOLL = 'custom_canal_toll';
/** What a canal toll costs is owed until somebody pays it. */
export const TOLLS = posting('Canal toll', TOLL, 'other_current_liability');
export const FEE = 'custom_bridge_fee';
/** And one that is paid at once. */
export const FEES = posting('Bridge fee', FEE, 'cash');
const BILL = BILL_TYPE.split('.').at(-1)!;
export const BOOKS_START = '2026-01-01';
export const DAY = '2026-06-10';

export function ruleAccountWorld(w: MonthlyBooksWorld) {
  const { world, asOwner } = w;
  /** What came of a press: 'succeeded', or what a person reads. */
  const press = async (
    operation: string,
    input: Values,
    actor: 'manager' | 'buyer' = 'manager',
  ): Promise<string> => {
    try {
      const done = await world.invoke(operation, input, { actor });
      return done.outcome === 'succeeded' ? 'succeeded' : JSON.stringify(done);
    } catch (error) {
      const { code, message } = error as { code?: string; message?: string };
      return `${String(code ?? '')} ${String(message ?? error)}`;
    }
  };
  const done = async (operation: string, input: Values) =>
    assert.equal(await press(operation, input), 'succeeded', operation);
  /** A company nobody touched: it has no books. */
  const company = async (code: string) => {
    const recordId = randomUUID();
    const own = (local: string) => `${NS}:field.legal_entity_${local}`;
    await done('legal_entity_create', {
      recordId,
      relations: {},
      values: {
        [own('name')]: `Lock ${code}`,
        [own('code')]: code,
        [own('is_default')]: false,
        [own('status')]: `${NS}:option.legal_entity_status_active`,
      },
    });
    return booksOf(recordId);
  };
  const revisionOf = async (type: string, id: string) => {
    const t = w.table(`${NS}:entity.${type}`);
    return Number(
      (
        await asOwner<{ n: string }>(
          `SELECT revision::text AS n FROM ${t.name} WHERE record_id=$1`,
          [id],
        )
      )[0]!.n,
    );
  };
  /** The stage a record stands in, by the last word of its ID. */
  const stageOf = async (type: string, id: string) => {
    const t = w.table(`${NS}:entity.${type}`);
    const [row] = await asOwner<{ state: string }>(
      `SELECT ${t.column(`${NS}:derived_state_field.machine.${type}`)} AS state FROM ${t.name} WHERE record_id=$1`,
      [id],
    );
    return row!.state.split(`${type}_`).at(-1)!;
  };
  const booksOf = (companyId: string) => {
    /** An act of the books on this company, as its form sends it. */
    const act = async (
      operation: string,
      says: Values,
      actor?: 'manager' | 'buyer',
    ) =>
      press(
        `bookkeeping_${operation}`,
        {
          recordId: companyId,
          expectedRevision: await revisionOf('legal_entity', companyId),
          arguments: says,
        },
        actor,
      );
    const acted = async (operation: string, says: Values) =>
      assert.equal(await act(operation, says), 'succeeded', operation);
    const account = (code: string, kind: string, label = `No ${code}`) =>
      acted('account_put', {
        ...{ code, kind, label, active: 'yes' },
        ...{ expectedLabel: '', expectedActive: '' },
      });
    return {
      companyId,
      act,
      acted,
      begins: () =>
        acted('books_start_set', { date: BOOKS_START, expectedPrior: '' }),
      account,
      switched: (
        code: string,
        kind: string,
        to: 'yes' | 'no',
        label = `No ${code}`,
      ) =>
        acted('account_put', {
          ...{ code, kind, label, active: to },
          ...{
            expectedLabel: label,
            expectedActive: to === 'no' ? 'yes' : 'no',
          },
        }),
      /** A record that nobody booked yet. */
      async toll(
        amount: string,
        currency = 'CAD',
        type = TOLL,
        day = DAY,
        recordId: string = randomUUID(),
      ) {
        const own = (local: string) => `${NS}:field.${type}_${local}`;
        await done(`${type}_create`, {
          recordId,
          legalEntityId: companyId,
          relations: {},
          values: {
            [own('name')]: 'Lock seven',
            [own('currency')]: currency,
            [own('bought_on')]: day,
            [own('amount')]: amount,
          },
        });
        return recordId;
      },
      /** What the page of a step reads out before its yes. */
      reads: (id: string, does: 'book' | 'turn_back' = 'book', type = TOLL) =>
        w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            w.app.runtime.operationGateway.previewRuleWorth(
              view,
              `${NS}:operation.${type}_action_${does}`,
              id,
              companyId,
            ),
        ),
      /** The step that its rule books on, or the one that takes it back. */
      async step(
        id: string,
        does: 'book' | 'turn_back' = 'book',
        type = TOLL,
        /** What was read a while ago; left out, it is read now. */
        read?: string | null,
      ) {
        const worth =
          read === undefined ? await this.reads(id, does, type) : read;
        return press(`${type}_action_${does}`, {
          recordId: id,
          expectedRevision: await revisionOf(type, id),
          ...(worth !== null && { [RULE_WORTH_SEEN]: worth }),
        });
      },
      /** Its name is corrected, which no rule reads. */
      async renamed(id: string, name: string) {
        return press(`${TOLL}_update`, {
          recordId: id,
          expectedRevision: await revisionOf(TOLL, id),
          patch: { [`${NS}:field.${TOLL}_name`]: name },
        });
      },
      stage: (id: string, type = TOLL) => stageOf(type, id),
      /** A supplier's bill of one line, issued; what came of it. */
      async bill(supplier: string, amount: string, currency = 'CAD') {
        try {
          return {
            id: await w.bill(
              supplier,
              'Rope',
              amount,
              DAY,
              companyId,
              undefined,
              BILL,
              currency,
            ),
          };
        } catch (error) {
          const { code, message } = error as {
            code?: string;
            message?: string;
          };
          return { refused: `${String(code ?? '')} ${String(message)}` };
        }
      },
      /** Every line that a record has in the books, the first entry first. */
      async lines(recordId: string) {
        return (
          await asOwner<{ one: string }>(
            `SELECT a.account_code||' '||l.side||' '||l.amount||' '||l.currency_code AS one
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)
                 =(l.tenant_id,l.environment_id,l.company_id,l.account_id)
              WHERE x.company_id=$1 AND x.record_id=$2 ORDER BY x.entry_number,l.line_number`,
            [companyId, recordId],
          )
        ).map(({ one }) => one);
      },
      entries: async () =>
        Number(
          (
            await asOwner<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
              [companyId],
            )
          )[0]!.n,
        ),
      /** The ID of an account, as a list of accounts offers it. */
      accountId: async (code: string) =>
        (
          await asOwner<{ id: string }>(
            'SELECT account_id::text AS id FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2',
            [companyId, code],
          )
        )[0]!.id,
    };
  };
  return { company, press, done };
}
