// postgres-suite: postgres-295 (estimate 62 s)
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
import { saidIn } from '../../packages/operations-agent/src/review-asks.js';
import type { AiLimit } from '../../packages/operations-agent/src/run-rights.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  sayAccountCurrency,
  useOtherCurrencies,
} from '../helpers/other-currency.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  assistantOf,
  byHand,
  DOCKET,
  entity,
  legs,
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

test('only what the money goes through is an account that the person named', () => {
  const account = (number: string, name: string) => ({
    id: number,
    label: `${number} ${name}`,
    names: [number, name],
    number,
  });
  const choices = [
    account('1000', 'Till'),
    account('1010', 'Bank'),
    account('1020', 'US bank'),
    account('1030', 'Bank savings'),
  ];
  for (const [words, ...named] of [
    ['Pay Slate Hollow 100.00 from the bank', '1010'],
    ['Pay it from the US bank, please', '1020'],
    ['Pay it out of Bank savings.', '1030'],
    ['Pay 1000 via account 1010', '1010'],
    ['Pay 5 from 1020 US bank today', '1020'],
    ['1020', '1020'],
    ['Bank.', '1010'],
    ['Pay Slate Hollow\n\n1010 Bank', '1010'],
    ["Don't wait: pay it from the till", '1000'],
    ['Pay it from the bank account on Friday', '1010'],
    ['Pay it from the bank for me and tell them', '1010'],
    ['Use the bank\n\nThe statement comes later', '1010'],
    // Something else of the bank.
    ['Book what is missing from the bank statement'],
    ['Pay it with the bank fee'],
    ['Use the bank line of Tuesday'],
    ['Take it from the bank account statement'],
    ["Pay it with the bank's fee"],
    ['Book it from the bank-statement'],
    ['Pay it via account 1010.50'],
    ['Pay it with the bank fee from the till', '1000', '1010'],
    // Two of them, an amount, somebody else, the other way round, nothing.
    ['Move it from the bank through the till', '1000', '1010'],
    ['Pay Slate Hollow 1010'],
    ['Change it from 1010 to 900'],
    ['Pay Bank Street Supplies 100'],
    ['Take what is due from Bank Street Supplies'],
    ['Pay 100 to their bank account'],
    ['Pay it, but not from the bank'],
    ["Don't take it from the bank"],
    ['Pay it from the savings'],
    [''],
  ] as const)
    assert.deepEqual([...saidIn(words, { choices })].sort(), named, words);
});

test('several currencies and accounts: what a paper rests on decides, else the person, once', async (t) => {
  await withMonthlyBooks('books-hands-choices', orderChanges(), async (w) => {
    const hand = byHand(w);
    const supplier = await w.supplier('Slate Hollow');
    const usBank = randomUUID();
    const account = (label: string, active = true) =>
      w.asOwner(
        'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,$6)',
        [COMPANY, usBank, '1020', 'northstar.ledger:role.cash', label, active],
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
      // Dollars are set up once the books have the money they are kept in.
      if (currency === 'USD') {
        await useOtherCurrencies(
          w.pool,
          COMPANY,
          { USD: [[today(), '1.35']] },
          { accounts: { '1020': [usBank, 'USD'] } },
        );
        await account('US bank');
        w.accounts.set(`${COMPANY} 1020`, usBank);
      }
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
      const post = { operationId: op(`${DRAFT}_post`), target: id! };
      if (currency === 'CAD') {
        await first.does(post);
        continue;
      }
      // What it is worth in CAD is read on its page, so a person posts it there.
      const { planId } = await first.plan(post);
      const ran = await first.call('erp_execute', {
        planId,
        executionIdempotencyKey: 'dollars',
      });
      assert.match(JSON.stringify(ran), /"stopped".*press Post there/u);
      await hand.payment(supplier, '90', '1020', { currency });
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
        // A second account in dollars, so that there is something to choose.
        const spare = randomUUID();
        const other = (active: boolean) =>
          w.asOwner(
            "SELECT north_star_internal.ledger_put_account($1,$2,'1030','northstar.ledger:role.cash','Spare dollars',$3)",
            [COMPANY, spare, active],
          );
        await other(true);
        await sayAccountCurrency({ query: w.asOwner }, spare, 'USD');
        for (const kept of [false, true]) {
          const a = await ready({ kept });
          a.session.noteRequest('Pay it from the US bank');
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
          // One in the money of the books: the bank's own figure is typed on the
          // page of the payment, never guessed here.
          assert.match(
            await a.refused(issue('1010')),
            /1010 Bank is in CAD, and this is in USD/u,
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
          assert.equal(typeof closed.planId, 'string', JSON.stringify(closed));
          if (kept) assert.equal(closed.waits, false);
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
        await other(false);
      },
    );

    await t.test(
      'an account that nobody named waits for a yes in every chat',
      async () => {
        const paper = await hand.payment(supplier, '20', null);
        const issue = (account: string, target: string = paper): Json => ({
          operationId: op(`${PAID}_action_issue`),
          target,
          arguments: { account },
        });
        const a = await ready({ kept: true });
        await a.look(PAID, paper);
        const waits = async (words: string, step: Json) => {
          a.session.noteRequest(words);
          const said = await a.plan(step);
          assert.equal(typeof said.planId, 'string', JSON.stringify(said));
          const { reasons = [] } = a.session.keptPlan(
            String(said.planId),
          )!.shown;
          assert.equal(reasons.length, said.waits ? 1 : 0, words);
          return { planId: String(said.planId), reasons, waits: said.waits };
        };
        const pays = 'Pay Slate Hollow 20.00';
        const open = await waits(pays, issue('1010'));
        assert.equal(open.waits, true);
        assert.match(open.reasons[0]!, /Nobody said.*proposes 1010 Bank/u);
        const early = await a.session.carryOut(open.planId);
        assert.match(JSON.stringify(early), /did not approve/u);
        assert.deepEqual(await legs(w, paper), []);
        // Another one than the person said is no less a proposal.
        for (const [words, waiting] of [
          [`${pays} from the US bank`, true],
          [`${pays} from the bank`, false],
          // Said for that payment, not for the next one.
          [pays, true],
        ] as const)
          assert.equal((await waits(words, issue('1010'))).waits, waiting);

        // An AI employee that may do everything asks for this as well.
        for (const [words, cards] of [
          [pays, 1],
          [`${pays} from the bank`, 0],
        ] as const) {
          const e = await ready({ employee: true, yes: () => false });
          await e.look(PAID, paper);
          e.session.noteRequest(words);
          await e.planned(issue('1010'));
          assert.equal(e.cards.length, cards, words);
        }

        // What a record says that it rests on is said, by who wrote it.
        const made = async (values: Json, relations: Json = {}) => {
          const recordId = randomUUID();
          await hand.made(`${PAID}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: hand.own(PAID, {
              name: 'By hand',
              currency: 'CAD',
              document_date: today(),
              amount: '20',
              ...values,
            }),
            relations: {
              [hand.link(PAID, 'supplier')]: supplier,
              ...relations,
            },
          });
          await a.look(PAID, recordId);
          return recordId;
        };
        const from = randomUUID();
        await hand.made(`${ORDER}_create`, {
          recordId: from,
          legalEntityId: COMPANY,
          values: hand.own(ORDER, {
            name: 'Says it',
            currency: 'CAD',
            account: 'Bank',
          }),
          relations: {},
        });
        const linked = { [hand.link(PAID, 'order')]: from };
        const number = randomUUID();
        await hand.made(`${ORDER}_create`, {
          recordId: number,
          legalEntityId: COMPANY,
          values: hand.own(ORDER, {
            name: 'Has a number',
            currency: 'CAD',
            account: '1010',
          }),
          relations: {},
        });
        for (const [target, waiting] of [
          [await made({ account: '1010' }), false],
          [await made({}, linked), false],
          [await made({ account: '1000 Till' }), true],
          [await made({ account: '1000 Till' }, linked), true],
          [await made({ account: 'The usual one' }), true],
          // There a bare number may be our number with somebody else.
          [await made({}, { [hand.link(PAID, 'order')]: number }), true],
        ] as const)
          assert.equal(
            (await waits(pays, issue('1010', target))).waits,
            waiting,
          );
        const [own] = await (async () => {
          a.session.noteRequest('Write a payment of 20 in CAD');
          const { planId } = await a.plan({
            operationId: op(`${PAID}_create`),
            values: {
              name: 'By the assistant',
              currency: 'CAD',
              document_date: today(),
              amount: '20',
              account: '1010',
            },
            relations: { supplier },
          });
          await a.session.carryOut(String(planId));
          return a.session
            .executedPlans()
            .find((one) => one.planId === planId)!
            .results.map(({ recordId }) => recordId!);
        })();
        assert.equal((await waits(pays, issue('1010', own))).waits, true);

        // A job over many records writes the assistant's word as well.
        const many = [await made({}), await made({})];
        const spared = await made({ account: '1010' });
        a.session.noteRequest('Fill in the account of these payments');
        const job = await a.plan({
          operationId: op(`${PAID}_update`),
          selection: { queryId: `${NS}:query.${PAID}_list`, recordIds: many },
          change: { account: { set: '1010' } },
        });
        assert.equal(typeof job.planId, 'string', JSON.stringify(job));
        const filled = await a.session.carryOut(String(job.planId));
        assert.match(JSON.stringify(filled), /"done":2/u);

        // Nor is its own word forgotten after 50 other records, or when the
        // run goes on in another process.
        for (let at = 0; at < 50; at += 1)
          await a.look(ORDER, await order(`Other ${String(at)}`, 'CAD'));
        assert.ok(
          !a.session.touchedRecords().some((one) => one.recordId === own),
        );
        const next = await ready({ kept: true });
        next.session.learnNews(a.session.takeNews()!);
        for (const one of [a, next])
          for (const [target, waiting] of [
            [own!, true],
            [many[1]!, true],
            [spared, false],
          ] as const) {
            await one.look(PAID, target);
            one.session.noteRequest(pays);
            const said = await one.plan(issue('1010', target));
            assert.equal(said.waits, waiting, JSON.stringify(said));
          }

        // And the yes books it there.
        a.session.decide(open.planId, true);
        const done = JSON.stringify(await a.session.carryOut(open.planId));
        assert.deepEqual(
          await legs(w, paper),
          ['1010 C 2000 CAD', '2000 D 2000 CAD'],
          done,
        );
      },
    );

    await t.test(
      'a limit on the lines of money holds for putting it on and taking it off',
      async () => {
        const bill = await hand.docket(supplier, 'Limited', ['30']);
        const money = await hand.payment(supplier, '30', '1010');
        await hand.use(money, [[bill, '10']]);
        const { records } = (await (
          await ready()
        ).call('erp_query', {
          queryId: `${NS}:query.${PUT}_list`,
        })) as unknown as { records: { recordId: string }[] };
        const [line] = records;
        assert.equal(records.length, 1);
        const put = op(`${PUT}_create`);
        const off = op(`${PUT}_archive`);
        const steps: readonly Json[] = [
          {
            operationId: put,
            target: money,
            arguments: { lines: [{ target: bill, amount: '5' }] },
          },
          {
            operationId: off,
            target: money,
            arguments: { applicationIds: [line!.recordId] },
          },
        ];
        const limit = (more: Partial<AiLimit>): AiLimit => ({
          limitId: 'lines',
          kinds: 'all',
          recordTypeIds: [entity(PUT)],
          how: 'never',
          when: 'always',
          above: null,
          ...more,
        });
        for (const kept of [false, true])
          for (const step of steps) {
            const named = {
              steps: [String(step.operationId)],
              stepsThen: [put, off],
            };
            const other = {
              steps: [step === steps[0] ? off : put],
              stepsThen: [put, off],
            };
            for (const [more, answer] of [
              [{}, 'never'],
              [named, 'never'],
              [{ how: 'ask' }, 'ask'],
              [{ ...named, how: 'ask' }, 'ask'],
              [other, 'do'],
              [{ recordTypeIds: [entity(ORDER)] }, 'do'],
            ] as const) {
              const why = JSON.stringify([kept, step.operationId, more]);
              const a = await ready({
                kept,
                limits: [limit(more)],
                yes: () => false,
              });
              await a.look(PAID, money);
              await a.look(DOCKET, bill);
              await a.call('erp_query', {
                queryId: `${NS}:query.${PUT}_list`,
              });
              if (answer === 'never') {
                assert.match(
                  await a.refused(step),
                  /does not let the AI/u,
                  why,
                );
                continue;
              }
              const said = await a.plan(step);
              assert.equal(typeof said.planId, 'string', JSON.stringify(said));
              if (kept) assert.equal(said.waits, answer === 'ask', why);
              const reasons = kept
                ? a.session.keptPlan(String(said.planId))!.shown.reasons
                : a.cards.at(-1)!.reasons;
              assert.equal(
                /wants a person to say yes/u.test((reasons ?? []).join(' ')),
                answer === 'ask',
                why,
              );
            }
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
        // Its books know one currency by now. An order in another goes first.
        const abroad = randomUUID();
        await hand.made(`${ORDER}_create`, {
          recordId: abroad,
          legalEntityId: second,
          values: hand.own(ORDER, { name: 'Abroad', currency: 'USD' }),
          relations: {},
        });
        const one = assistantOf(w, { company: second });
        await one.look('party', supplier);
        await one.look(ORDER, abroad);
        assert.equal((await told(one)).default, 'CAD');
        await one.planned(docket('CAD'));
        assert.match(
          await one.refused(docket('CAD', abroad)),
          /rests on is in USD, not in CAD/u,
        );
        await one.planned(docket('USD', abroad));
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
  });
});
