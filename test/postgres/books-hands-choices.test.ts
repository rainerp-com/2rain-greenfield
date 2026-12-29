// postgres-suite: postgres-863 (estimate 60 s)
/**
 * BOOKS-HANDS-1: what decides where nobody said it. A company with a CAD and a
 * USD account: what a paper rests on says its currency, and only what says
 * nothing is asked, once. An account is what its number and name say, whole,
 * and stays the same one under a new name. Another company sees none of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { pinnedCatalog } from '../../packages/operations-agent/src/catalog.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  assistantOf,
  byHand,
  DOCKET,
  legs,
  offersNoCurrency,
  ORDER,
  orderChanges,
  PAID,
  PUT,
} from '../helpers/books-hands-world.js';
import {
  NS,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';

const op = (local: string) => `${NS}:operation.${local}`;
const DRAFT = 'bookkeeping_draft';
type Told = {
  default: string | null;
  offered: string[];
  accounts?: string[];
};

test('several currencies and accounts: what a paper rests on decides, else the person, once', async (t) => {
  await withMonthlyBooks(
    'books-hands-choices',
    orderChanges(),
    async (w) => {
      const hand = byHand(w);
      const supplier = await w.supplier('Slate Hollow');
      const usBank = randomUUID();
      const account = (label: string, active = true) =>
        w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
          [
            COMPANY,
            usBank,
            '1020',
            'northstar.ledger:role.cash',
            label,
            active,
          ],
        );
      await account('US bank');
      const told = async (of: ReturnType<typeof assistantOf>) =>
        (await of.call('erp_discover', { mode: 'context' })).currency as Told;

      // The first entry in each currency, on its bank account.
      const first = assistantOf(w);
      for (const [currency, code] of [
        ['CAD', '1010'],
        ['USD', '1020'],
      ] as const) {
        first.session.noteRequest(`Book the owner's money in ${currency}`);
        const [id] = await first.does(
          {
            operationId: op(`${DRAFT}_create`),
            values: { kind: 'manual', currency, date: today(), memo: 'Start' },
          },
          ...(
            [
              [code, 'debit'],
              ['3000', 'credit'],
            ] as const
          ).map(([account_code, side], at) => ({
            operationId: op(`${DRAFT}_line_create`),
            values: {
              number: String(at + 1),
              account_code,
              side,
              amount: '9000',
            },
            relations: { draft: { fromStep: 1 } },
          })),
        );
        await first.does({ operationId: op(`${DRAFT}_ready`), target: id });
        await first.does({ operationId: op(`${DRAFT}_post`), target: id });
      }

      const order = async (name: string, currency: string) => {
        const recordId = randomUUID();
        await hand.made(`${ORDER}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: hand.own(ORDER, { name, currency }),
          relations: {},
        });
        return recordId;
      };
      const cad = await order('Order in CAD', 'CAD');
      const docket = (currency: string, from?: string): Json => ({
        operationId: op(`${DOCKET}_create`),
        values: { name: 'Said', currency, document_date: today() },
        relations: { supplier, ...(from && { order: from }) },
      });
      const ready = async (options?: Parameters<typeof assistantOf>[1]) => {
        const a = assistantOf(w, options);
        await a.look('party', supplier);
        await a.look(ORDER, cad);
        return a;
      };

      await t.test('the order says it, and nobody is asked', async () => {
        const a = await ready();
        const said = await told(a);
        assert.equal(said.default, null);
        assert.deepEqual(said.offered, ['CAD', 'USD']);
        assert.deepEqual(said.accounts, [
          '1000 Till: nothing booked yet',
          '1010 Bank: CAD',
          '1020 US bank: USD',
        ]);
        await a.planned(docket('CAD', cad));
        assert.match(
          await a.refused(docket('USD', cad)),
          /rests on is in CAD, not in USD/u,
        );
      });

      await t.test('nothing says it: asked once for the chat', async () => {
        const a = await ready();
        assert.match(
          await a.refused(docket('CAD')),
          /uses CAD and USD.*Ask the person which currency/u,
        );
        a.session.noteRequest('CAD');
        await a.planned(docket('CAD'));
        a.session.noteRequest('Now the next one of them');
        await a.planned(docket('CAD'));
        assert.match(await a.refused(docket('USD')), /Ask the person/u);
      });

      await t.test('the bank account that was named says it', async () => {
        const a = await ready();
        const pays = (currency: string): Json => ({
          operationId: op(`${PAID}_create`),
          values: {
            name: 'Said',
            currency,
            document_date: today(),
            amount: '10',
          },
          relations: { supplier },
        });
        a.session.noteRequest('Pay Slate Hollow 10.00 from the US bank');
        await a.planned(pays('USD'));
        assert.match(await a.refused(pays('CAD')), /in USD, not in CAD/u);
        a.session.noteRequest('Pay Slate Hollow 1020');
        assert.match(await a.refused(pays('USD')), /Ask the person/u);
      });

      await t.test('two that disagree are asked about', async () => {
        const own = await w.supplier('Basalt Row');
        const a = await ready();
        await a.look('party', own);
        await hand.made('party_update', {
          recordId: own,
          expectedRevision: 1,
          patch: {
            [`${NS}:field.party_default_currency`]: `${NS}:option.party_default_currency_usd`,
          },
        });
        const both = docket('CAD', cad);
        assert.match(
          await a.refused({
            ...both,
            relations: { supplier: own, order: cad },
          }),
          /in CAD and in USD\. Ask the person/u,
        );
      });

      await t.test(
        'an account under a new name is the same one; a closed one is none',
        async () => {
          for (const kept of [false, true]) {
            const a = await ready({ kept });
            const paper = await hand.payment(supplier, '20', null, {
              currency: 'USD',
            });
            await a.look(PAID, paper);
            const issue = (named: string): Json => ({
              operationId: op(`${PAID}_action_issue`),
              target: paper,
              arguments: { account: named },
            });
            for (const part of ['US', '102', 'bank account', 'Bank US'])
              assert.match(
                await a.refused(issue(part)),
                /none of the choices/u,
                part,
              );
            const run = async (planned: Json, key: string) =>
              JSON.stringify(
                kept
                  ? await a.session.carryOut(String(planned.planId))
                  : await a.call('erp_execute', {
                      planId: planned.planId,
                      executionIdempotencyKey: key,
                    }),
              );
            const closed = await a.plan(issue('1020'));
            assert.equal(
              typeof closed.planId,
              'string',
              JSON.stringify(closed),
            );
            await account('US bank', false);
            const stopped = await run(closed, 'closed');
            assert.deepEqual(await legs(w, paper), [], stopped);
            assert.doesNotMatch(stopped, /"outcome":"succeeded"/u);
            await account('US bank');
            const planned = await a.plan(issue('  us   BANK '));
            assert.equal(
              typeof planned.planId,
              'string',
              JSON.stringify(planned),
            );
            await account('Dollar account');
            const done = await run(planned, 'renamed');
            assert.deepEqual(
              await legs(w, paper),
              ['1020 C 2000 USD', '2000 D 2000 USD'],
              done,
            );
            await account('US bank');
          }
        },
      );

      await t.test(
        'another company: its own books, and no paper or account of ours',
        async () => {
          const second = randomUUID();
          await hand.made('legal_entity_create', {
            recordId: second,
            relations: {},
            values: {
              [`${NS}:field.legal_entity_code`]: 'SECOND',
              [`${NS}:field.legal_entity_name`]: 'Second company',
              [`${NS}:field.legal_entity_is_default`]: false,
              [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
            },
          });
          await w.openBooks(second);
          const a = assistantOf(w, { company: second });
          const said = await told(a);
          assert.deepEqual([said.default, said.offered], [null, []]);
          const ours = await hand.docket(supplier, 'Ours', ['5']);
          const theirs = await hand.payment(supplier, '5', '1010', {
            company: second,
          });
          await a.look(PAID, theirs);
          await a.look(DOCKET, ours);
          assert.match(
            await a.refused({
              operationId: op(`${PUT}_create`),
              target: theirs,
              arguments: { lines: [{ target: ours, amount: '5' }] },
            }),
            /did not come from a lookup|cannot see/u,
          );
          const paper = await hand.payment(supplier, '6', null, {
            company: second,
          });
          await a.look(PAID, paper);
          const refused = await a.refused({
            operationId: op(`${PAID}_action_issue`),
            target: paper,
            arguments: { account: 'US bank' },
          });
          assert.match(refused, /none of the choices/u);
          assert.doesNotMatch(refused, /1020/u);
        },
      );

      await t.test('who may not book is told and offered nothing', async () => {
        const { permissionId } = await w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            Promise.resolve(
              pinnedCatalog(view).operation(op(`${PAID}_action_issue`))!,
            ),
        );
        await booksGaps(w).holds('buyer', COMPANY, [
          permissionId,
          'northstar.ledger:permission.journal_post',
          'northstar.ledger:permission.journal_read',
        ]);
        const a = assistantOf(w, { actor: 'buyer' });
        const said = await told(a);
        assert.deepEqual([said.offered, said.accounts], [[], undefined]);
        const paper = await hand.payment(supplier, '7', null);
        await a.look(PAID, paper);
        const refused = await a.refused({
          operationId: op(`${PAID}_action_issue`),
          target: paper,
          arguments: { account: 'US bank' },
        });
        assert.doesNotMatch(refused, /1010|1020 US/u);
        assert.deepEqual(await legs(w, paper), []);
      });
    },
    { design: offersNoCurrency },
  );
});
