// postgres-suite: postgres-881 (estimate 90 s)
/**
 * BANK-MATCH-1 on real pages: a company adds two lists and two buttons and says what a match
 * may miss. A person ties a line to several entries, to a part of one, and to one that is
 * 2.50 more; what is ticked wrongly is said in words; a match is undone whole.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  BANK_LINES,
  BANK_LINES_SOURCE,
  BANK_MATCHES,
  BANK_MATCHES_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const LINES = 'northstar.app:surface.custom_bank_lines_list';
const MATCHES = 'northstar.app:surface.custom_matches_with_the_bank_list';
/** The books of this world begin eight months before today. */
const DAY = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
const said = {
  kind: 'declareMatching',
  days: '5',
  most: '2.50',
  differenceAccount: '6000',
};

test(
  'lines are matched by the buttons of a company',
  { timeout: 600_000 },
  async (t) => {
    const lists = [BANK_LINES_SOURCE, BANK_MATCHES_SOURCE].map((source) =>
      readyList(source)(booksAuthored([]) as never),
    );
    const button = (surface: string, kind: string) => {
      const option = allPopupOptions(booksAuthored(lists) as never).find(
        (one) => one.surface === surface && one.engine?.kind === kind,
      );
      assert.ok(option, `${kind} is not offered on ${surface}`);
      return popupCommand([option], {
        option: popupOptionId(option),
        inputs: option.fields.map(({ id }) => ({
          binding: id,
          source: 'entry',
        })),
        label: 'Press',
        yes: 'Yes',
      });
    };
    const tie = button(LINES, 'matchLine');
    const undo = button(MATCHES, 'undoMatch');
    await withMonthlyBooks(
      'bank-match-pages',
      [...lists, tie as unknown as Json, undo as unknown as Json, said],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const lines = async (amounts: readonly number[], words: string) => {
          const [coming] = await w.asOwner<{ id: string }>(
            `INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
               first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
             SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file',$3,repeat(replace(gen_random_uuid()::text,'-',''),2),$4,$4,false,
                 $5,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$6 RETURNING import_id AS id`,
            [COMPANY, bank, `${words}.csv`, DAY, amounts.length, w.releaseId],
          );
          const made: string[] = [];
          for (const [at, amount] of amounts.entries()) {
            const [line] = await w.asOwner<{ id: string }>(
              `INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
               SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,$2,$3,$4,$5
                 FROM platform.bank_imports i WHERE i.import_id=$1 RETURNING line_id AS id`,
              [coming!.id, at + 1, DAY, amount, words],
            );
            made.push(line!.id);
          }
          return made;
        };
        const receive = (amount: number) =>
          f.write(COMPANY, DAY, [
            ['1010', 'D', amount],
            ['4000', 'C', amount],
          ]);
        const read = (surface: string, actor = 'manager') =>
          w.app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                surface,
                'All',
                COMPANY,
              ),
          );
        const pathOf = async (surface: string) => {
          const scope = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              Promise.resolve(
                readCompiledSurfaceDataBinding(
                  view as never,
                  readCompiledSurfaceManifest(view as never).surfaces.find(
                    ({ surfaceId }) => surfaceId === surface,
                  )!,
                ).query.legalEntityScope!.operand.parameterId,
              ),
          );
          return `/?${new URLSearchParams({ surface, [scope]: COMPANY }).toString()}`;
        };
        const at: Readonly<Record<string, string>> = {
          [LINES]: await pathOf(LINES),
          [MATCHES]: await pathOf(MATCHES),
        };
        const http = (actor = 'manager') =>
          engineHttp(w.app.baseUrl, {
            cookie: `northstar-demo-actor=${actor}`,
          });
        const text = (html: string) =>
          (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
            .replaceAll(/<[^>]*>/gu, ' ')
            .replaceAll(/\s+/gu, ' ');
        /** The form of a line, with the entries of these amounts ticked. */
        const review = async (
          line: string,
          amounts: readonly string[],
          more: Readonly<Record<string, string>> = {},
          actor = 'manager',
        ) => {
          const open = await http(actor).open(at[LINES]!, tie.actionId, line);
          const boxes = [
            ...open.html.matchAll(
              /<label><input type="checkbox" name="(tick:entries:[^"]+)"[^>]*>[^<]*<\/label>/gu,
            ),
          ];
          const ticks = amounts.map((amount) => {
            const box = boxes.find(([label]) =>
              text(label).trim().endsWith(` ${amount}`),
            );
            assert.ok(
              box,
              `${amount} is not offered: ${text(open.html).slice(-1500)}`,
            );
            return box[1]!;
          });
          const answer = await http(actor).post(at[LINES]!, {
            stepButton: tie.actionId,
            stepRow: line,
            stepStage: 'review',
            stepSeveral: 'entries',
            ...Object.fromEntries(ticks.map((name) => [name, '1'])),
            ...more,
          });
          return { ...answer, text: text(answer.html) };
        };
        const yes = async (surface: string, html: string, stepKey?: string) =>
          text(
            (
              await http().post(at[surface]!, {
                ...engineForm(html, 'review'),
                ...(stepKey && { stepKey }),
              })
            ).html,
          );
        const booked = async () =>
          (
            await w.asOwner<{ said: string }>(
              `SELECT x.reason_code || ' ' || string_agg(a.account_code || l.side || l.amount, ' ' ORDER BY l.line_number) AS said
               FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, entry_id)
               JOIN platform.ledger_accounts a USING (tenant_id, environment_id, account_id)
              WHERE x.reason_code LIKE 'bank.difference%' GROUP BY x.entry_id, x.reason_code, x.entry_number ORDER BY x.entry_number`,
            )
          ).map(({ said: one }) => one);

        await t.test(
          '1,043.00 is three entries, and two yeses are one match',
          async () => {
            for (const amount of [50000, 30000, 24300]) await receive(amount);
            const [line] = await lines([104300], 'Three');
            const two = await review(line!, ['500.00', '300.00']);
            assert.match(
              two.text,
              /comes to 800\.00, the line is 1,043\.00\. 243\.00 is more than the 2\.50 your company allows/u,
            );
            const right = await review(line!, ['500.00', '300.00', '243.00']);
            assert.equal(right.status, 200, right.text.slice(-1200));
            assert.match(right.text, /Nothing is written into the books/u);
            const key = randomUUID();
            const both = await Promise.all([
              yes(LINES, right.html, key),
              yes(LINES, right.html, key),
            ]);
            assert.ok(
              both.some((one) => /The line is matched/u.test(one)),
              both.join('\n').slice(-1500),
            );
            const rows = (await read(MATCHES)).rows;
            assert.equal(rows.length, 1);
            assert.equal(rows[0]!.text[BANK_MATCHES.amount], '1,043.00 CAD');
            assert.deepEqual(
              (await read(LINES)).rows.map(
                ({ text: one }) => one[BANK_LINES.matched],
              ),
              ['Yes'],
            );
            assert.deepEqual(await booked(), []);
          },
        );

        await t.test(
          '497.50 is an entry of 500.00, and 2.50 is booked with it',
          async () => {
            await receive(50000);
            const [line] = await lines([49750], 'Less a fee');
            const right = await review(line!, ['500.00']);
            assert.match(
              right.text,
              /The difference of 2\.50 is booked on 6000/u,
              right.text.slice(-1200),
            );
            assert.match(await yes(LINES, right.html), /The line is matched/u);
            assert.deepEqual(await booked(), [
              'bank.difference 1010C250 6000D250',
            ]);
          },
        );

        await t.test(
          'an entry comes in two lines: the first is a part of it',
          async () => {
            await receive(70000);
            const [first, second] = await lines([69900, 100], 'In two');
            const part = await review(first!, ['700.00'], {
              'ask:part': 'yes',
            });
            assert.match(part.text, /699\.00 1\.00/u, part.text.slice(-1200));
            assert.match(await yes(LINES, part.html), /The line is matched/u);
            const rest = await review(second!, ['1.00']);
            assert.match(await yes(LINES, rest.html), /The line is matched/u);
            assert.equal((await booked()).length, 1);
          },
        );

        await t.test(
          'two people at one entry: the second is told, and nothing of theirs is written',
          async () => {
            await receive(1234);
            const [one, two] = await lines([1234, 1234], 'Twice');
            const [mine, theirs] = [
              await review(one!, ['12.34']),
              await review(two!, ['12.34']),
            ];
            const answers = await Promise.all([
              yes(LINES, mine.html),
              yes(LINES, theirs.html),
            ]);
            assert.equal(
              answers.filter((said) => /The line is matched/u.test(said))
                .length,
              1,
              answers.join('\n').slice(-2500),
            );
            assert.equal(
              answers.filter((said) =>
                /Something changed since you looked/u.test(said),
              ).length,
              1,
            );
          },
        );

        await t.test(
          'a match is undone whole, and what was booked with it is turned back',
          async () => {
            const row = (await read(MATCHES)).rows.find(
              ({ text: one }) => one[BANK_MATCHES.words] === 'Less a fee',
            )!;
            const asked = await http().review(
              at[MATCHES]!,
              undo.actionId,
              {},
              row.rowId,
            );
            assert.match(
              text(asked.html),
              /What was booked with it is turned back/u,
              text(asked.html).slice(-1200),
            );
            assert.match(
              await yes(MATCHES, asked.html),
              /The match is undone/u,
            );
            assert.deepEqual(await booked(), [
              'bank.difference 1010C250 6000D250',
              'bank.differenceUndo 1010D250 6000C250',
            ]);
            assert.equal(
              (await read(MATCHES)).rows.find(
                ({ rowId }) => rowId === row.rowId,
              )!.text[BANK_MATCHES.stands],
              'Undone',
            );
            const again = await http().review(
              at[MATCHES]!,
              undo.actionId,
              {},
              row.rowId,
            );
            assert.match(text(again.html), /undone already/u);
          },
        );

        await t.test(
          'who has no right to it sees no match and matches nothing',
          async () => {
            // Everything but the right to match.
            await g.holds('buyer', COMPANY, [
              'northstar.ledger:permission.bank_reconcile',
            ]);
            await assert.rejects(read(MATCHES, 'buyer'));
            const [line] = await lines([500], 'Not theirs');
            const open = await http('buyer').open(
              at[LINES]!,
              tie.actionId,
              line,
            );
            assert.doesNotMatch(open.html, /tick:entries/u);
          },
        );

        await t.test(
          'who only prepares the month is told before the yes that their role books no difference',
          async () => {
            await g.holds(
              'buyer',
              COMPANY,
              ['northstar.ledger:permission.bank_reconcile'],
              ['prepares_month'],
            );
            await receive(88800);
            const [line] = await lines([88650, 88800], 'Prepared');
            const short = await review(line!, ['888.00'], {}, 'buyer');
            assert.match(
              short.text,
              /misses 1\.50\. That difference would be written into the books, and your role does not do that/u,
              short.text.slice(-1200),
            );
            assert.doesNotMatch(short.text, /is booked on 6000/u);
          },
        );
      },
    );
  },
);

test('a company that adds none of it sees nothing of it', () => {
  assert.doesNotMatch(
    JSON.stringify(booksAuthored([])),
    /matchLine|undoMatch|amountMatching|northstar\.bank:source\.matches/u,
  );
});
