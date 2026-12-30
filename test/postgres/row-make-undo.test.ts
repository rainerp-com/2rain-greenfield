// postgres-suite: postgres-869 (estimate 110 s)
/**
 * BANK-RULES-1: the undo of what was made of a row goes by what became of it since, and
 * not by the rule. An entry that was turned back, and a bill that was issued and voided by
 * a person, are taken back already: the line is let go, and nothing is posted again. A
 * bill that stands holds its line. It all goes on when every rule is taken off.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { ROW_MAKES } from '../../packages/canonical-model/src/row-make-source.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps } from '../helpers/books-gaps-world.js';
import {
  BILL_TYPE,
  firstOf,
  freightTypes,
  NS,
  supplierTypes,
  today,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  billOf,
  BY_HAND,
  engineButton,
  LINES,
  MADE,
  RENT,
  rowRuleChain,
  SUPPLIER,
} from '../helpers/row-rule-designs.js';

const FREIGHT = `${NS}:entity.custom_freight_bill`;
const NAMES = ['rent', 'something_else', 'bill_is_missing', 'freight_missing'];
/** Bills that write no entry: their type says no posting. */
const quiet = (): Json => {
  const types = freightTypes();
  return {
    ...types,
    patches: (types.patches as Json[]).filter(
      ({ kind }) => kind !== 'declareOpenItemPosting',
    ),
  };
};
const lastOf = (first: string) =>
  new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);

test(
  'the undo goes by what became of what was made',
  { timeout: 900_000 },
  async (t) => {
    const chain = [
      ...rowRuleChain(
        [
          RENT,
          BY_HAND,
          billOf(BILL_TYPE, 'Bill is missing'),
          billOf(FREIGHT, 'Freight missing'),
        ],
        [supplierTypes(), quiet()],
      ),
    ];
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const back = bookButton([], 'bookkeeping_draft', 'turnBack', 'Take back');
    await withMonthlyBooks(
      'row-make-undo',
      [...chain, back.button, ...([book, undo] as unknown as Json[])],
      async (w) => {
        const g = booksGaps(w);
        const p = await rowMakePages(w, { book, undo });
        const { line, lines, made, review, yes, bookAs, entries, ruleId } = p;
        const step = async (
          local: string,
          args: Readonly<Record<string, unknown>>,
          account = '1010',
        ) => {
          const done = await w.world.invoke(local, {
            recordId: COMPANY,
            expectedRevision: 1,
            arguments: { bankAccountId: account, currency: 'CAD', ...args },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        /** The statement of a month, with the lines that stand there, finished. */
        const finished = async (
          first: string,
          closing: string,
          account?: string,
        ) => {
          await step(
            'bookkeeping_bank_statement',
            {
              periodStart: first,
              periodEnd: lastOf(first),
              openingBalance: '0',
              closingBalance: closing,
            },
            account,
          );
          const [seen] = await w.asOwner<{
            items: { amount: number }[];
            token: string;
          }>(
            `SELECT i.items, north_star_internal.bank_review_token(r, i.items) AS token FROM platform.bank_reconciliations r
               CROSS JOIN LATERAL (SELECT north_star_internal.bank_outstanding(r, '[]') AS items) i WHERE r.state='open' AND r.bank_account_id=$1`,
            [w.accounts.get(`${COMPANY} ${account ?? '1010'}`)],
          );
          await step(
            'bookkeeping_bank_complete',
            {
              expectedOutstandingCount: seen!.items.length,
              expectedOutstandingTotal: seen!.items.reduce(
                (all, { amount }) => all + amount,
                0,
              ),
              expectedReview: seen!.token,
            },
            account,
          );
        };
        const makeOf = async (row: string) => {
          const [one] = await w.asOwner<{ rowId: string; record: string }>(
            'SELECT make_id AS "rowId", record_id AS record FROM platform.row_makes WHERE row_key=$1 AND live',
            [row],
          );
          assert.ok(one, 'nothing was made of the line');
          return one;
        };

        await t.test(
          'an entry that was turned back since is not turned back twice: the line is let go',
          async () => {
            const [day, first] = [second(-3), firstOf(-3)];
            const rent = await line(day, -85_000, 'RENT UNIT 4');
            await bookAs(rent, 'rent', day);
            await finished(first, '-850.00');
            const make = await makeOf(rent);
            const held = await p.undoOf(make);
            assert.match(
              held.text,
              /statement (?:is|that is) finished|statement is finished/u,
              held.text.slice(-1500),
            );
            // Found wrong next month: the journal is turned back by its own button.
            const its = g.at('bookkeeping_draft', make.record, back.actionId);
            const turned = await its.yes(await its.review({ day: today() }));
            assert.match(turned.text, /was turned back on/u, turned.text);
            assert.equal((await entries()).length, 2);
            await step('bookkeeping_bank_reopen', { reason: 'Not the rent' });
            // Its month is closed meanwhile; nothing is posted into it.
            await w.closeThrough(lastOf(first));
            const asked = await p.undoOf(make);
            assert.match(
              asked.text,
              /was turned back before\. Nothing more is posted\. Only the row is let go/u,
              asked.text.slice(-1500),
            );
            const key = randomUUID();
            const said = await yes(made, asked.html, key);
            assert.match(said, /The booking is undone/u, said.slice(-1500));
            assert.match(
              await yes(made, asked.html, key),
              /done already by this very form/u,
            );
            await w.closeThrough(null);
            assert.deepEqual(await entries(), []);
            assert.equal(await p.matched(rent), 'No');
            const again = await review(rent, { rule: ruleId('rent'), day });
            assert.match(again.html, /data-step-review/u);
          },
        );

        await t.test(
          'a booking of a closed month is undone on the day of the press; on a finished statement it is not',
          async () => {
            const day = second(-2);
            const row = await line(day, -4_100, 'SHOP 31', COMPANY, '1000');
            await bookAs(row, 'something_else', day, {
              'parts.0.to': '6100',
              'parts.0.how': 'rest',
            });
            await entries();
            await finished(firstOf(-2), '-41.00', '1000');
            const make = await makeOf(row);
            const held = await p.undoOf(make);
            assert.doesNotMatch(held.html, /data-step-review/u);
            assert.match(held.text, /finished\. Reopen it first/u);
            await step(
              'bookkeeping_bank_reopen',
              { reason: 'Wrong shop' },
              '1000',
            );
            await w.closeThrough(lastOf(firstOf(-2)));
            const asked = await p.undoOf(make);
            assert.match(await yes(made, asked.html), /The booking is undone/u);
            await w.closeThrough(null);
            assert.deepEqual(await entries(), [
              `${today()} reversal 1000D4100 6100C4100`,
            ]);
            assert.equal(await p.matched(row), 'No');
          },
        );

        const party = await w.world.invoke('party_create', {
          recordId: SUPPLIER,
          relations: {},
          values: {
            [`${NS}:field.party_number`]: 'ROPE',
            [`${NS}:field.party_name`]: 'Rope maker',
          },
        } as never);
        assert.equal(party.outcome, 'succeeded', JSON.stringify(party));
        const voided = (type: string, recordId: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const operationId = `${NS}:operation.${type}_action_void`;
              const { review: seen, grant } =
                await w.app.runtime.operationGateway.prepareIssueConfirmation(
                  view,
                  operationId,
                  recordId,
                  COMPANY,
                );
              const done = await w.app.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: seen.input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: grant,
                },
                w.app.runtime.operationMediation.issueInvocation(view, 'UI'),
              );
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            },
          );
        for (const [type, rule, posts] of [
          ['custom_office_bill', 'bill_is_missing', 2],
          ['custom_freight_bill', 'freight_missing', 0],
        ] as const)
          await t.test(
            `a draft bill that a person issued holds its line until it is voided, ${posts ? 'with its entries' : 'also where it writes none'}`,
            async () => {
              const day = second(-1);
              const row = await line(day, -9_900, `ROPES ${rule}`);
              const ask = async () => {
                const seen = await review(row, { rule: ruleId(rule), day });
                assert.match(
                  seen.html,
                  /data-step-review/u,
                  seen.text.slice(-1500),
                );
                return yes(lines, seen.html);
              };
              await entries();
              assert.match(await ask(), /It is made\./u);
              // A draft goes with the undo, and the line can be asked for again.
              const draft = await p.undoOf(await makeOf(row));
              assert.match(draft.text, /The record is removed/u);
              assert.match(
                await yes(made, draft.html),
                /The booking is undone/u,
              );
              assert.match(await ask(), /It is made\./u);
              const make = await makeOf(row);
              const line1 = await w.world.invoke(`${type}_lines_create`, {
                recordId: randomUUID(),
                legalEntityId: COMPANY,
                values: {
                  [`${NS}:field.${type}_lines_line_number`]: '1',
                  [`${NS}:field.${type}_lines_item`]: 'Ropes',
                  [`${NS}:field.${type}_lines_amount`]: '99.00',
                },
                relations: {
                  [`${NS}:relation.${type}_lines_parent`]: make.record,
                },
              } as never);
              assert.equal(line1.outcome, 'succeeded', JSON.stringify(line1));
              const early = await p.undoOf(make);
              await w.issue(type, make.record);
              const stands = await p.undoOf(make);
              assert.doesNotMatch(stands.html, /data-step-review/u);
              assert.match(
                stands.text,
                /is issued already\. Void it first/u,
                stands.text.slice(-1500),
              );
              // Read before it was issued: not so any more.
              assert.doesNotMatch(
                await yes(made, early.html),
                /The booking is undone/u,
              );
              // And the database itself lets nobody say that it is gone.
              await assert.rejects(
                w.asOwner(
                  `UPDATE platform.row_makes SET live=false, undone_principal_id=principal_id, undone_request_id=request_id,
                     undone_at=clock_timestamp() WHERE make_id=$1`,
                  [make.rowId],
                ),
                /rowMake\.notTakenBack/u,
              );
              await voided(type, make.record);
              assert.equal((await entries()).length, posts);
              const asked = await p.undoOf(make);
              assert.match(
                asked.text,
                /It was voided before\. Nothing more is posted/u,
                asked.text.slice(-1500),
              );
              const said = await yes(made, asked.html);
              assert.match(said, /The booking is undone/u, said.slice(-1500));
              assert.deepEqual(await entries(), []);
              assert.match(await ask(), /It is made\./u);
            },
          );

        await t.test(
          'what a rule made is undone when every rule is taken off',
          async () => {
            const day = second(-1);
            const row = await line(day, -85_000, 'RENT UNIT 4');
            await bookAs(row, 'rent', day);
            await entries();
            const customize = await openCustomizeService({
              databaseUrl: w.databaseUrl,
              tenantSlug: 'row-make-undo',
              compiledApplication: w.compiledApplication,
            });
            try {
              const drafted = await customize.service.draft(
                {
                  kind: 'changeSet',
                  patches: NAMES.map((name) => ({
                    kind: 'declareRowRule',
                    rule: ruleId(name),
                  })),
                } as never,
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await customize.service.approve(drafted.patchId);
              const live = await customize.service.activate(drafted.patchId);
              assert.equal(live.status, 'activated', JSON.stringify(live));
            } finally {
              await customize.close();
            }
            const open = await p.http().open(lines, book.actionId, row);
            assert.match(p.text(open.html), /You need the right to make/u);
            const [make] = (await p.newest()).filter(
              ({ text: one }) => one[ROW_MAKES.rule] === 'Rent',
            );
            const page = await w.visit(`${w.app.baseUrl}${made}`);
            assert.match(page.html, new RegExp(undo.actionId, 'u'));
            const asked = await p.undoOf(make!);
            assert.match(
              asked.html,
              /data-step-review/u,
              asked.text.slice(-1500),
            );
            const said = await yes(made, asked.html);
            assert.match(said, /The booking is undone/u, said.slice(-1500));
            assert.deepEqual(await entries(), [
              `${today()} reversal 1010D85000 6000C85000`,
            ]);
            assert.equal(await p.matched(row), 'No');
          },
        );
      },
    );
  },
);
