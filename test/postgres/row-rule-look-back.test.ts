// postgres-suite: postgres-897 (estimate 120 s)
/**
 * BANK-RULES-1: before anybody agrees to a rule for rows, the review shows what it
 * would have done with the rows of the last 31 days, with the rights of who looks;
 * looking makes and books nothing. A rule on a harbour log, which no code names and
 * no list of the live design reads yet, is tried as well. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages } from '../helpers/row-make-pages.js';
import {
  BY_HAND,
  CHECKS,
  engineButton,
  FUEL,
  LINES,
  LOAN,
  LOG,
  MADE,
  RENT,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';

const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

test(
  'a rule says what it would have done before anybody agrees to it',
  { timeout: 900_000 },
  async (t) => {
    // Only a rule at a row is live: nothing of the log is read by the design.
    const chain = rowRuleChain([BY_HAND, LOAN]);
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    await withMonthlyBooks(
      'row-rule-look-back',
      [...chain, ...([book, undo] as unknown as Json[])],
      async (w) => {
        const f = await ledgerFileWorld(w);
        const other = await f.company('ROWS2', 'Second company');
        const p = await rowMakePages(w, { book, undo });
        const { line, http, text } = p;
        const draft = async (change: Json, actor = 'manager') => {
          const { html, status } = await http(actor).post('/?customize', {
            action: 'draft',
            suggested: JSON.stringify(change),
          });
          return { html, status, text: text(html) };
        };
        const trial = (html: string) =>
          text(
            /<section class="panel" aria-label="What it would have done"[\s\S]*?<\/section>(?=<form|<p>|<a|$)/u.exec(
              html,
            )?.[0] ?? '',
          );
        const counts = async () =>
          (
            await w.asOwner<{ entries: string; makes: string }>(
              'SELECT (SELECT count(*) FROM platform.ledger_entries)::text AS entries, (SELECT count(*) FROM platform.row_makes)::text AS makes',
            )
          )[0]!;
        await line(ago(3), -10_001, 'FUEL DOCK 9');
        await line(ago(5), -12_000, 'FUEL DOCK 9');
        await line(ago(6), -90_000, 'FUEL DOCK 9');
        await line(ago(7), 4_000, 'FUEL REFUND');
        await line(ago(40), -1_500, 'FUEL DOCK 1');
        await line(ago(4), -7_700, 'FUEL DOCK 9', other);

        let patch = '';
        await t.test(
          'the split, the row that almost fits and the largest amount are shown, and nothing is made',
          async () => {
            const before = await counts();
            const seen = await draft(FUEL);
            assert.equal(seen.status, 200, seen.text.slice(-2000));
            const said = trial(seen.html);
            assert.match(said, /it fits 2 and almost fits 2/u, said);
            assert.match(
              said,
              /100\.01 CAD It would book 80\.01 to 6000 [A-Z][^,]*, 20\.00 to 6100 [A-Z][^.,]*\./u,
            );
            assert.match(
              said,
              /900\.00 CAD Almost fits: the rule says at most 200\.00, this is 900\.00/u,
            );
            assert.match(
              said,
              /Almost fits: the rule is for money out, and this came in/u,
            );
            assert.match(
              said,
              /largest amount it would have booked is 120\.00 CAD/u,
            );
            // Older than the days; and each company stands by itself.
            const ofCompany = (name: string) =>
              text(
                new RegExp(
                  `<section data-rule-tried="Fuel" data-rule-company="${name}">[\\s\\S]*?</section>`,
                  'u',
                ).exec(seen.html)?.[0] ?? '',
              );
            assert.doesNotMatch(said, /15\.00/u);
            assert.match(ofCompany('Second company'), /it fits 1\b.*77\.00/u);
            assert.doesNotMatch(ofCompany('Second company'), /100\.01/u);
            const main = said.slice(0, said.indexOf('Fuel, Second company'));
            assert.match(main, /100\.01/u, said);
            assert.doesNotMatch(main, /77\.00/u);
            assert.deepEqual(await counts(), before);
            patch = /data-patch-id="([^"]+)"/u.exec(seen.html)![1]!;
          },
        );

        await t.test(
          'whoever is asked to agree sees it again, on their own rows',
          async () => {
            const page = await fetch(
              new URL(`/?customize&ruleRows=${patch}`, w.app.baseUrl),
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            assert.match(trial(await page.text()), /it fits 2/u);
            // The list of changes leads there, before anybody agrees.
            const all = await fetch(new URL('/?customize', w.app.baseUrl), {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            assert.match(
              await all.text(),
              new RegExp(`ruleRows=${patch}">What it would have done`, 'u'),
            );
            const theirs = await fetch(
              new URL(`/?customize&ruleRows=${patch}`, w.app.baseUrl),
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
            );
            const said = text(await theirs.text());
            assert.ok(
              !/100\.01/u.test(said),
              'The rows are shown to somebody who may not read them.',
            );
            assert.match(said, /are not shown to you/u, said);
            const none = await fetch(
              new URL(`/?customize&ruleRows=${randomUUID()}`, w.app.baseUrl),
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            assert.match(text(await none.text()), /makes no rule/u);
          },
        );

        await t.test(
          'two that fit one row in a month are told, and what another rule says too',
          async () => {
            await line(ago(2), -85_000, 'RENT UNIT 4');
            await line(ago(2), -85_000, 'RENT UNIT 5');
            const seen = await draft({
              kind: 'changeSet',
              patches: [
                { ...RENT, fromDay: '1', toDay: '31' },
                { ...RENT, label: 'Office', fromDay: '1', toDay: '31' },
              ],
            });
            const said = trial(seen.html);
            assert.match(
              said,
              /Another rule fits it too, so a person is asked: “Office”/u,
              said || seen.text.slice(-2000),
            );
            assert.match(said, /fits another one in the same month too/u);
          },
        );

        await t.test(
          'a rule of a list of records that no rule read before',
          async () => {
            const done = await w.world.invoke(`${LOG}_create`, {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: {},
              values: { [`${NS}:field.${LOG}_place`]: 'North pier 7' },
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const seen = await draft(CHECKS);
            const said = trial(seen.html);
            assert.match(
              said,
              /they have no day, so all were looked at, it fits 1/u,
              said || seen.text.slice(-2000),
            );
            assert.match(
              said,
              /North pier 7 It would make one: Berth “North pier 7”, Reason “The log says so”/u,
              said,
            );
          },
        );

        await t.test(
          'an account that is not there, not in use or kept by its own papers is said beforehand',
          async () => {
            const put = (code: string, active: boolean) =>
              w.asOwner(
                'UPDATE platform.ledger_accounts SET active=$3 WHERE company_id=$1 AND account_code=$2',
                [COMPANY, code, active],
              );
            await put('6100', false);
            const [kept] = await w.asOwner<{ code: string }>(
              `SELECT a.account_code AS code FROM platform.ledger_accounts a JOIN platform.ledger_core_roles r ON r.role_id=a.kind_role_id
                WHERE a.company_id=$1 AND r.control_subledger_id IS NOT NULL AND a.active ORDER BY 1 LIMIT 1`,
              [COMPANY],
            );
            const said = trial(
              (
                await draft({
                  ...FUEL,
                  label: 'Fuel split three ways',
                  parts: `6500 10%\n6100 20%\n${kept!.code} 30%\n6000`,
                })
              ).html,
            );
            await put('6100', true);
            assert.match(
              said,
              new RegExp(
                `This company has no account 6500\\. Account 6100 is not in use in this company\\. Account ${kept!.code} is kept by papers of its own`,
                'u',
              ),
              said,
            );
            assert.match(said, /The books would refuse it/u);
          },
        );

        await t.test(
          'agreed to, it is live, and the first row it fits is told so',
          async () => {
            for (const action of ['approve', 'activate']) {
              const { html } = await http().post('/?customize', {
                action,
                patchId: patch,
              });
              assert.doesNotMatch(
                html,
                /data-customize-result="refused"/u,
                text(html).slice(-1500),
              );
            }
            const row = await line(ago(1), -5_000, 'FUEL DOCK 9');
            assert.match(
              text((await http().open(p.lines, book.actionId, row)).html),
              /Your rule “Fuel” fits/u,
            );
          },
        );
      },
    );
  },
);
