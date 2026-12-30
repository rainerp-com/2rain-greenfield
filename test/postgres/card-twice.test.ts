// postgres-suite: postgres-867 (estimate 60 s)
/**
 * CARD-1: one purchase is a cost once, and what is right is not refused. A paper that is
 * turned back to be put right still counts; two papers, a tip, a payment and a cost that
 * was owed do not count twice. The types are the test's own, and so is every amount.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { BILL, SLIP, withCards } from '../helpers/card-lines-world.js';
import { firstOf, NS, type Json } from '../helpers/monthly-books-world.js';

const day = (of: number) =>
  `${firstOf(-1).slice(0, 8)}${String(of).padStart(2, '0')}`;
const RECEIPT = 'custom_shop_receipts';
const COVER = 'custom_cover_notes';
const OLD = 'custom_old_stubs';
const role = (name: string) => `northstar.ledger:role.${name}`;

/** A type whose records post their amount when they are booked, and turn it back. */
const posting = (label: string, type: string, owed: string): Json[] => [
  {
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Bought on', type: 'date', required: true },
      {
        label: 'Amount',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
        required: true,
      },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity: `${NS}:entity.${type}`,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Booked' }],
    transitions: [
      { label: 'Book', from: 'Open', to: 'Booked' },
      { label: 'Turn back', from: 'Booked', to: 'Open' },
    ],
  },
  {
    kind: 'addPostingRule',
    schemaVersion: 'v6',
    entity: `${NS}:entity.${type}`,
    postStep: `${NS}:transition.${type}_book`,
    reverseStep: `${NS}:transition.${type}_turn_back`,
    dateField: `${NS}:field.${type}_bought_on`,
    currencyField: `${NS}:field.${type}_currency`,
    legs: (
      [
        ['cost', 'debit', 'expense'],
        ['owed', 'credit', owed],
      ] as const
    ).map(([legId, side, kind]) => ({
      legId,
      side,
      roleId: role(kind),
      scope: 'header',
      amount: { kind: 'field', fieldId: `${NS}:field.${type}_amount` },
    })),
  },
];
const TYPES = [
  ...posting('Shop receipts', RECEIPT, 'other_current_liability'),
  ...posting('Cover notes', COVER, 'accrued_liability'),
  ...posting('Old stubs', OLD, 'other_current_liability'),
  {
    kind: 'endPostingRule',
    schemaVersion: 'v6',
    entity: `${NS}:entity.${OLD}`,
  },
];

test(
  'one purchase is a cost once, and right bookings go through',
  { timeout: 600_000 },
  async (t) => {
    await withCards(
      'card-twice',
      async (w) => {
        const CARD = '2310';
        const MATCHED = /The line is matched/u;
        const TWICE = /one purchase would be there twice/u;
        await w.lined(CARD, 'other_current_liability');
        await w.account('2170', 'accrued_liability', 'Costs still owed');
        await w.account('1020', 'cash', 'Paid by card, passing through');
        for (const [kind, code] of [
          ['expense', '6000'],
          ['other_current_liability', CARD],
          ['accrued_liability', '2170'],
        ] as const)
          await w.asOwner(
            `INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
               SELECT p.tenant_id,p.environment_id,$1,$2,$3 FROM platform.active_release_pointers p WHERE p.release_id=$4`,
            [
              COMPANY,
              role(kind),
              w.accounts.get(`${COMPANY} ${code}`),
              w.releaseId,
            ],
          );
        const revisions = new Map<string, number>();
        const step = async (type: string, id: string, does: string) => {
          await w.g.done(`${type}_action_${does}`, {
            recordId: id,
            expectedRevision: revisions.get(id)!,
          });
          revisions.set(id, revisions.get(id)! + 1);
        };
        /** A record that posts, booked; its entry has the number that is told. */
        const paper = async (
          type: string,
          name: string,
          amount: string,
          book = true,
        ) => {
          const recordId = randomUUID();
          await w.g.done(`${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            relations: {},
            values: {
              [`${NS}:field.${type}_name`]: name,
              [`${NS}:field.${type}_currency`]: 'CAD',
              [`${NS}:field.${type}_bought_on`]: day(6),
              [`${NS}:field.${type}_amount`]: amount,
            },
          });
          revisions.set(recordId, 1);
          if (book) await step(type, recordId, 'book');
          return recordId;
        };
        const line = async (amount: number, words: string, on = CARD) =>
          (await w.lines(on, [[day(6), amount, words]]))[0]!;
        /** A cost booked by hand. */
        const cost = async (cents: number, on = CARD) => {
          await w.f.write(COMPANY, day(6), [
            ['6000', 'D', cents],
            [on, 'C', cents],
          ]);
          return w.entryOf();
        };
        const tie = (type: string, record: string, at: string) =>
          w.put('manager', type, record, at);

        await t.test(
          'the plain double stays refused, from both sides',
          async () => {
            const [first, second] = [
              await line(-9640, 'Plain 1'),
              await line(-9640, 'Plain 2'),
            ];
            const one = await paper(RECEIPT, 'Plain 1', '96.4');
            const by = await cost(9640);
            // The two entries are alike: one of them is the receipt's.
            const own = await w.entryOf(one);
            assert.notEqual(own, by);
            assert.equal(await tie(RECEIPT, one, first), 'done');
            assert.match(await w.matchEntries(first, [by]), TWICE);
            assert.match(await w.matchEntries(second, [by]), MATCHED);
            const two = await paper(RECEIPT, 'Plain 2', '96.4');
            assert.equal(
              await tie(RECEIPT, two, second),
              `bank.countsTwice: ${by} ${await w.entryOf(two)}`,
            );
            // With its own entry the line is right.
            assert.match(await w.matchEntries(first, [own]), MATCHED);
          },
        );

        await t.test(
          'a receipt that is turned back to be put right still counts, a bill that was made void does not',
          async () => {
            const at = await line(-9640, 'Wrong at first');
            const receipt = await paper(RECEIPT, 'Wrong at first', '69.4');
            const by = await cost(9640);
            assert.equal(await tie(RECEIPT, receipt, at), 'done');
            assert.match(await w.matchEntries(at, [by]), TWICE);
            await step(RECEIPT, receipt, 'turn_back');
            assert.match(
              await w.matchEntries(at, [by]),
              TWICE,
              'a receipt that will be posted again was forgotten',
            );
            assert.equal(
              await w.put('manager', RECEIPT, receipt, at, 'off'),
              'done',
            );
            assert.match(await w.matchEntries(at, [by]), MATCHED);
            assert.equal(
              await tie(RECEIPT, receipt, at),
              `bank.countsTwice: ${by} will`,
            );

            const other = await line(-5500, 'Made void');
            const bill = await w.bill(
              await w.supplier('Void and Sons'),
              'Made void',
              '55',
              day(6),
            );
            const hand = await cost(5500);
            assert.equal(await tie(BILL, bill, other), 'done');
            assert.match(await w.matchEntries(other, [hand]), TWICE);
            await w.voided(BILL, bill);
            assert.match(await w.matchEntries(other, [hand]), MATCHED);
          },
        );

        await t.test(
          'two receipts on one line are matched with both, in either order',
          async () => {
            const both = async (words: string) =>
              [
                await line(-9640, words),
                await paper(RECEIPT, `${words} a`, '60'),
                await paper(RECEIPT, `${words} b`, '36.4'),
              ] as const;
            const [at, a, b] = await both('Papers first');
            assert.equal(await tie(RECEIPT, a, at), 'done');
            assert.equal(await tie(RECEIPT, b, at), 'done');
            const entries = [await w.entryOf(a), await w.entryOf(b)];
            assert.match(await w.matchEntries(at, entries), MATCHED);

            const [later, c, d] = await both('Match first');
            assert.match(
              await w.matchEntries(later, [
                await w.entryOf(c),
                await w.entryOf(d),
              ]),
              MATCHED,
            );
            assert.equal(await tie(RECEIPT, c, later), 'done');
            assert.equal(await tie(RECEIPT, d, later), 'done');

            // One of the two booked by hand as well is a cost twice.
            const [third, e, f] = await both('One by hand');
            assert.equal(await tie(RECEIPT, e, third), 'done');
            assert.equal(await tie(RECEIPT, f, third), 'done');
            const hand = await cost(3640);
            assert.match(
              await w.matchEntries(third, [await w.entryOf(e), hand]),
              TWICE,
            );
          },
        );

        await t.test(
          'a receipt and a tip, a paid bill and a small cost beside its payment',
          async () => {
            const at = await line(-9640, 'With a tip');
            const receipt = await paper(RECEIPT, 'With a tip', '90');
            assert.equal(await tie(RECEIPT, receipt, at), 'done');
            const tip = await cost(640);
            assert.match(
              await w.matchEntries(at, [await w.entryOf(receipt), tip]),
              MATCHED,
            );

            const shop = await w.supplier('Chandler');
            const bank = await line(-9640, 'Paid with a fee', '1010');
            const bill = await w.bill(shop, 'Anchor', '90', day(6));
            const paid = await w.paid(shop, bill, '90', day(6), '1010');
            const fee = await cost(640, '1010');
            assert.equal(await tie(BILL, bill, bank), 'done');
            assert.match(
              await w.matchEntries(bank, [await w.entryOf(paid), fee]),
              MATCHED,
            );
            // By card, through the cash account that is at nothing after it.
            const card = await line(-9640, 'By card with a fee');
            const second = await w.bill(shop, 'Chain', '90', day(6));
            await w.paid(shop, second, '90', day(6), '1020');
            await w.f.write(COMPANY, day(6), [
              ['1020', 'D', 9000],
              [CARD, 'C', 9000],
            ]);
            const move = await w.entryOf();
            const small = await cost(640);
            assert.match(await w.matchEntries(card, [move, small]), MATCHED);
            assert.equal(await tie(BILL, second, card), 'done');
            // A bill that nobody paid here, beside the whole amount by hand.
            const open = await w.bill(shop, 'Rope', '96.4', day(6));
            assert.match(await tie(BILL, open, card), /^bank\.countsTwice: /u);
          },
        );

        await t.test(
          'a cost that was owed and is paid now is settled, not counted again',
          async () => {
            const cover = await paper(COVER, 'Insurance', '300');
            await w.f.write(COMPANY, day(6), [
              ['2170', 'D', 30000],
              ['1010', 'C', 30000],
            ]);
            const pays = await w.entryOf();
            const at = await line(-30000, 'Insurer', '1010');
            assert.equal(await tie(COVER, cover, at), 'done');
            assert.match(await w.matchEntries(at, [pays]), MATCHED);
            const again = await paper(COVER, 'Insurance again', '300');
            assert.equal(await tie(COVER, again, at), 'done');
            // The same cost by hand is one twice.
            const hand = await cost(30000, '1010');
            const other = await line(-30000, 'Insurer twice', '1010');
            assert.equal(await tie(COVER, cover, other), 'done');
            assert.match(await w.matchEntries(other, [hand]), TWICE);
          },
        );

        await t.test(
          'a type whose rule was ended posts no more, and stands on any line',
          async () => {
            const stub = await paper(OLD, 'Stub', '12');
            const at = await line(-1200, 'Stub');
            assert.equal(await tie(OLD, stub, at), 'done');
            const by = await cost(1200);
            assert.match(await w.matchEntries(at, [by]), MATCHED);
            assert.equal(
              await tie(OLD, await paper(OLD, 'Stub 2', '12', false), at),
              'done',
            );
          },
        );

        await t.test(
          'a paper on a line that is booked already is not posted beside it, and no number is told',
          async () => {
            const at = await line(-2500, 'Began to post');
            const by = await cost(2500);
            assert.match(await w.matchEntries(at, [by]), MATCHED);
            const receipt = await paper(RECEIPT, 'Began to post', '25', false);
            // As it was put there while its type did not post.
            await w.asOwner(
              `INSERT INTO platform.bank_line_papers (tenant_id,environment_id,company_id,line_id,entity_id,record_id,way,added_by,added_key)
                 SELECT l.tenant_id,l.environment_id,l.company_id,l.line_id,$2,$3,'tied',gen_random_uuid(),gen_random_uuid()
                   FROM platform.bank_lines l WHERE l.line_id=$1`,
              [at, `${NS}:entity.${RECEIPT}`, receipt],
            );
            const was = await w.entries();
            await assert.rejects(
              step(RECEIPT, receipt, 'book'),
              (error: Error) => {
                assert.match(
                  error.message,
                  /on a line of the bank that something else booked already/u,
                );
                assert.doesNotMatch(error.message, /entry \d/u);
                return true;
              },
            );
            assert.equal(await w.entries(), was);
            assert.equal(
              await w.put('manager', RECEIPT, receipt, at, 'off'),
              'done',
            );
            await step(RECEIPT, receipt, 'book');
            assert.equal(await w.entries(), was + 1);
          },
        );

        await t.test(
          'a paper that posts nothing goes on a booked line, and says so on the page',
          async () => {
            const at = await line(-700, 'Only a slip');
            assert.match(await w.matchEntries(at, [await cost(700)]), MATCHED);
            const slip = await w.slip('Only a slip', day(6), '7');
            const { done } = await w.agreed(w.press(SLIP, 'tieToLine', slip), {
              line: at,
            });
            assert.match(done.text, /is on its line/u);
          },
        );
      },
      {},
      TYPES,
    );
  },
);
