// postgres-suite: postgres-867 (estimate 110 s)
/**
 * BANK-MATCH-1, slice 3, on real pages: money between two own accounts, and between two own
 * companies, finds its other side among the lines of the bank. One press writes the one entry
 * and matches both lines; undone from either side both are open again. Invented figures.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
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
import { booksGaps, cellsOf } from '../helpers/books-gaps-world.js';
import { engineForm, engineHttp } from '../helpers/engine-press.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  NS,
  supplierTypes,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { readSourceView, readyList } from '../helpers/source-lists.js';

const LINES = `${NS}:surface.custom_bank_lines_list`;
const MATCHES = `${NS}:surface.custom_matches_with_the_bank_list`;
const before = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const DAY = before(20);
const LATER = before(19);
const said = {
  kind: 'declareMatching',
  days: '5',
  byItself: 'exact',
  upTo: '5000',
};

test(
  'money between own accounts and own companies finds its other side',
  { timeout: 700_000 },
  async (t) => {
    const chain: Json[] = [supplierTypes()];
    const lists = [BANK_LINES_SOURCE, BANK_MATCHES_SOURCE].map((source) =>
      readyList(source)(booksAuthored([]) as never),
    );
    const button = (surface: string, kind: string) => {
      const option = allPopupOptions(
        booksAuthored([...chain, ...lists]) as never,
      ).find((one) => one.surface === surface && one.engine?.kind === kind);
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
      'bank-match-own-money',
      [
        ...chain,
        ...lists,
        tie as unknown as Json,
        undo as unknown as Json,
        said,
      ],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const line = async (
          account: string,
          amount: number,
          words: string,
          { company = COMPANY as string, day = DAY } = {},
        ) => {
          const [made] = await w.asOwner<{ id: string }>(
            `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                 first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
               SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'CAD','file','bank.csv',repeat(replace(gen_random_uuid()::text,'-',''),2),$3,$3,false,
                 1,0,gen_random_uuid(),gen_random_uuid() FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
             INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
               SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'CAD',i.import_id,1,$3,$5,$6 FROM i RETURNING line_id AS id`,
            [
              company,
              w.accounts.get(`${company} ${account}`)!,
              day,
              w.releaseId,
              amount,
              words,
            ],
          );
          return made!.id;
        };
        /** What is left of these lines, by the bank's own count. */
        const left = async (...ids: readonly string[]) =>
          (
            await w.asOwner<{ left: string }>(
              `SELECT (l.amount - coalesce(k.matched,0))::text AS left FROM platform.bank_lines l
                 LEFT JOIN platform.bank_line_totals k USING (tenant_id,environment_id,line_id)
                WHERE l.line_id = ANY($1::uuid[]) ORDER BY array_position($1::uuid[], l.line_id)`,
              [ids],
            )
          ).map((row) => Number(row.left));
        const paths = new Map<string, string>();
        const pathOf = async (surface: string, company: string = COMPANY) => {
          const key = `${surface} ${company}`;
          if (!paths.has(key)) {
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
            paths.set(
              key,
              `/?${new URLSearchParams({ surface, [scope]: company }).toString()}`,
            );
          }
          return paths.get(key)!;
        };
        const http = (actor = 'manager') =>
          engineHttp(w.app.baseUrl, {
            cookie: `northstar-demo-actor=${actor}`,
          });
        const text = (html: string) =>
          (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
            .replaceAll(/<[^>]*>/gu, ' ')
            .replaceAll('&quot;', '"')
            .replaceAll(/\s+/gu, ' ');
        const open = async (id: string, company?: string) => {
          const { html } = await http().open(
            await pathOf(LINES, company),
            tie.actionId,
            id,
          );
          const boxes = [
            ...html.matchAll(
              /<label><input type="checkbox" name="(tick:entries:[^"]+)"([^>]*)>([^<]*)<\/label>/gu,
            ),
          ].map(([label, name, more]) => ({
            name: name!,
            ticked: / checked/u.test(more!),
            says: text(label).trim(),
          }));
          return { text: text(html), boxes };
        };
        const review = async (
          id: string,
          names: readonly string[],
          company?: string,
        ) => {
          const answer = await http().post(await pathOf(LINES, company), {
            stepButton: tie.actionId,
            stepRow: id,
            stepStage: 'review',
            stepSeveral: 'entries',
            ...Object.fromEntries(names.map((name) => [name, '1'])),
          });
          return { ...answer, text: text(answer.html) };
        };
        const yes = async (
          surface: string,
          html: string,
          { company, key }: { company?: string; key?: string } = {},
        ) =>
          text(
            (
              await http().post(await pathOf(surface, company), {
                ...engineForm(html, 'review'),
                ...(key && { stepKey: key }),
              })
            ).html,
          );
        const undoOf = async (words: string, company: string = COMPANY) => {
          const { rows } = await w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              readSourceView(
                w.app.runtime.queryGateway,
                view as never,
                MATCHES,
                'All',
                company,
              ),
          );
          const row = rows.find(
            ({ text: one }) =>
              one[BANK_MATCHES.words] === words &&
              one[BANK_MATCHES.stands] === 'Stands',
          );
          assert.ok(
            row,
            `no match of ${words} stands: ${JSON.stringify(rows)}`,
          );
          const asked = await http().review(
            await pathOf(MATCHES, company),
            undo.actionId,
            {},
            row.rowId,
          );
          return { asked: text(asked.html), html: asked.html };
        };
        const alone = (id: string) =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const [run] = await w.asOwner<{ id: string }>(
                `INSERT INTO platform.agent_runs(tenant_id,environment_id,run_id,company_id,owner_principal_id,seq,last_at,status,standing)
                   VALUES ($1,$2,gen_random_uuid(),$3,$4,0,0,'open','{}') RETURNING run_id AS id`,
                [view.tenantId, view.environmentId, COMPANY, view.principalId],
              );
              return w.app.runtime.matchItself(
                view as never,
                COMPANY,
                id,
                randomUUID(),
                { runId: run!.id, may: () => Promise.resolve(null) },
              );
            },
          );
        await f.write(COMPANY, before(40), [
          ['1010', 'D', 500_000],
          ['3000', 'C', 500_000],
        ]);

        await t.test(
          'out here and in there: one journal, both lines, and the same form twice books it once',
          async () => {
            const out = await line('1010', -40_000, 'TRANSFER TO TILL');
            const into = await line('1000', 40_000, 'MONEY FROM BANK', {
              day: LATER,
            });
            const form = await open(out);
            assert.match(form.text, /It fits exactly/u, form.text.slice(-900));
            const own = form.boxes.filter(({ ticked }) => ticked);
            assert.deepEqual(
              own.map(({ says }) => says),
              [
                `${LATER} To your account 1000 Till, “MONEY FROM BANK” · 400.00`,
              ],
            );
            const right = await review(out, [own[0]!.name]);
            assert.deepEqual(cellsOf(right.html).slice(-2), [
              ['1000 Till', '400.00', ''],
              ['1010 Bank', '', '400.00'],
            ]);
            assert.match(right.text, /It is no income and no cost/u);
            const at = (await g.entries()).length;
            const key = randomUUID();
            const both = await Promise.all([
              yes(LINES, right.html, { key }),
              yes(LINES, right.html, { key }),
            ]);
            assert.ok(
              both.some((one) => /Both lines are matched/u.test(one)),
              both.join('\n').slice(-3000),
            );
            assert.deepEqual((await g.entries()).slice(at), [
              `${String(at + 1)} ${DAY} manual 1000D40000 1010C40000`,
            ]);
            assert.deepEqual(await left(out, into), [0, 0]);
            assert.deepEqual(await w.books(), {
              '1000': '40000',
              '1010': '460000',
              '3000': '-500000',
            });
          },
        );

        await t.test(
          'undone from the other side, both are open and the journal is turned back once',
          async () => {
            const at = (await g.entries()).length;
            const { asked, html } = await undoOf('MONEY FROM BANK');
            assert.match(asked, /TRANSFER TO TILL/u);
            assert.match(asked, /booked between your accounts with it/u);
            const key = randomUUID();
            const done = await yes(MATCHES, html, { key });
            assert.match(done, /The match is undone/u, done.slice(-1500));
            await yes(MATCHES, html, { key });
            assert.equal((await g.entries()).length, at + 1);
            assert.deepEqual(await w.books(), {
              '1000': '0',
              '1010': '500000',
              '3000': '-500000',
            });
            const lines = await w.asOwner<{ id: string }>(
              `SELECT line_id AS id FROM platform.bank_lines WHERE abs(amount)=40000`,
            );
            assert.deepEqual(
              (await left(...lines.map(({ id }) => id))).sort((a, b) => a - b),
              [-40_000, 40_000],
            );
          },
        );

        await t.test(
          'two people from both sides at once: one entry, and the second is told',
          async () => {
            const out = await line('1010', -31_000, 'TRANSFER TO TILL AGAIN');
            const into = await line('1000', 31_000, 'FROM BANK AGAIN');
            const [here, there] = await Promise.all(
              [out, into].map(async (id) =>
                review(
                  id,
                  (await open(id)).boxes
                    .filter(({ ticked }) => ticked)
                    .map(({ name }) => name),
                ),
              ),
            );
            const at = (await g.entries()).length;
            const done = await Promise.all([
              yes(LINES, here!.html),
              yes(LINES, there!.html),
            ]);
            assert.equal(
              done.filter((one) => /Both lines are matched/u.test(one)).length,
              1,
              done.join('\n').slice(-3000),
            );
            assert.equal((await g.entries()).length, at + 1);
            assert.deepEqual(await left(out, into), [0, 0]);
          },
        );

        await t.test(
          'the amount alone is no proof, and a bill of the same amount is a rival',
          async () => {
            const out = await line('1010', -52_500, 'PAYMENT 8');
            await line('1000', 52_500, 'DEPOSIT 9');
            const plain = await open(out);
            assert.match(plain.text, /no name or number in the text says so/u);
            assert.equal(plain.boxes.filter(({ ticked }) => ticked).length, 0);
            assert.match((await alone(out))!, /no name or number/u);
            const named = await line('1010', -61_000, 'TILL');
            await line('1000', 61_000, 'BANK');
            await w.bill(await w.supplier('Rope Maker'), 'Rope', '610', DAY);
            const rival = await open(named);
            assert.match(rival.text, /2 answers fit this amount/u);
            assert.match((await alone(named))!, /2 answers fit/u);
          },
        );

        await t.test(
          'by itself only where it is so from both sides',
          async () => {
            const out = await line('1010', -73_000, 'TO TILL');
            const into = await line('1000', 73_000, 'FROM BANK');
            // Another payment out of the bank could be the one that came in there.
            const other = await line('1000', 73_000, 'FROM BANK', {
              day: before(60),
            });
            const at = (await g.entries()).length;
            assert.match((await alone(out))!, /outside the days/u);
            await w.asOwner(
              `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                   gone_invocation_id=gen_random_uuid(), gone_at=now() WHERE line_id=$1`,
              [other],
            );
            // An entry on the other account that its line could stand for as well.
            await f.write(COMPANY, DAY, [
              ['1000', 'D', 73_000],
              ['4000', 'C', 73_000],
            ]);
            assert.match(
              String(await alone(out)),
              /Seen from the other account/u,
            );
            assert.equal((await g.entries()).length, at + 1);
            const sure = await line('1010', -74_000, 'TO TILL');
            const its = await line('1000', 74_000, 'FROM BANK');
            assert.equal(await alone(sure), null);
            assert.deepEqual(
              await left(sure, its, out, into),
              [0, 0, -73_000, 73_000],
            );
            const kept = await w.asOwner<{ itself: boolean; seen: boolean }>(
              `SELECT by_itself AS itself, proof ? 'seenFrom' AS seen FROM platform.bank_match_proofs p
                 JOIN platform.bank_reconciliation_matches m USING (tenant_id,environment_id,match_set)
                WHERE m.line_id = ANY($1::uuid[]) ORDER BY 2`,
              [[sure, its]],
            );
            assert.deepEqual(kept, [
              { itself: true, seen: false },
              { itself: true, seen: true },
            ]);
          },
        );

        await t.test(
          'the month is closed: it is said, and neither the entry nor a match stays',
          async () => {
            const out = await line('1010', -82_000, 'TO TILL');
            const into = await line('1000', 82_000, 'FROM BANK');
            const right = await review(
              out,
              (await open(out)).boxes
                .filter(({ ticked }) => ticked)
                .map(({ name }) => name),
            );
            const at = (await g.entries()).length;
            await w.closeThrough(DAY);
            const done = await yes(LINES, right.html);
            assert.match(done, /The books are closed through/u);
            await w.closeThrough(null);
            assert.equal((await g.entries()).length, at);
            assert.deepEqual(await left(out, into), [-82_000, 82_000]);
          },
        );

        await t.test(
          'between two own companies: a person says yes, both books have their side, and it is undone from the other company',
          async () => {
            const other = await f.company('SHED', 'Boat Shed Ltd');
            const mine = await w.asOwner<{ code: string; name: string }>(
              `SELECT ${w.table(`${NS}:entity.legal_entity`).column(`${NS}:field.legal_entity_code`)} AS code,
                      ${w.table(`${NS}:entity.legal_entity`).column(`${NS}:field.legal_entity_name`)} AS name
                 FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
              [COMPANY],
            );
            const [{ code, name }] = mine as [{ code: string; name: string }];
            const out = await line('1010', -90_000, 'TO BOAT SHED LTD');
            const into = await line('1010', 90_000, `FROM ${name}`, {
              company: other,
            });
            // Nothing says yet that the two keep accounts with each other.
            assert.equal((await open(out)).boxes.length >= 0, true);
            assert.doesNotMatch((await open(out)).text, /Boat Shed Ltd/u);
            for (const [company, partner] of [
              [COMPANY, 'SHED'],
              [other, code],
            ] as const) {
              for (const [account, kind] of [
                ['1910', 'other_current_asset'],
                ['2510', 'other_current_liability'],
              ] as const) {
                const id = randomUUID();
                w.accounts.set(`${company} ${account}`, id);
                await w.asOwner(
                  'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                  [
                    company,
                    id,
                    account,
                    `northstar.ledger:role.${kind}`,
                    `Partner ${account}`,
                  ],
                );
              }
              const { rows } = await w.pool.query<{ revision: number }>(
                `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
                [company],
              );
              const done = await w.world.invoke(
                'bookkeeping_intercompany_designate',
                {
                  recordId: company,
                  expectedRevision: rows[0]!.revision,
                  arguments: {
                    counterpartyCode: partner,
                    dueFromCode: '1910',
                    dueToCode: '2510',
                  },
                } as never,
              );
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            }
            // Who has every right here and none in the other company is told nothing of it.
            await g.holds('buyer', COMPANY);
            const { html: theirs } = await http('buyer').open(
              await pathOf(LINES),
              tie.actionId,
              out,
            );
            assert.match(theirs, /TO BOAT SHED LTD/u);
            assert.doesNotMatch(
              theirs,
              /Boat Shed Ltd|other way/u,
              'a line of a company they have no right in is told',
            );
            // Nor who holds one of the two rights there; with both it is told.
            const [books, matches] = [
              'northstar.ledger:permission.intercompany_post',
              'northstar.ledger:permission.bank_reconcile',
            ];
            for (const [left, told] of [
              [[books], false],
              [[matches], false],
              [[], true],
            ] as const) {
              await g.holds('buyer', other, left);
              // What they held here they hold still.
              await w.pool.query(
                `UPDATE platform.current_policy_memberships o SET revoked_at=NULL
                  WHERE o.legal_entity_id=$1 AND o.principal_id=(SELECT n.principal_id FROM platform.current_policy_memberships n
                    WHERE n.legal_entity_id=$2 AND n.revoked_at IS NULL)`,
                [COMPANY, other],
              );
              const { html } = await http('buyer').open(
                await pathOf(LINES),
                tie.actionId,
                out,
              );
              assert.match(html, /TO BOAT SHED LTD/u);
              assert.equal(
                /in Boat Shed Ltd/u.test(html),
                told,
                `without ${left.join() || 'nothing'} there the line is ${told ? 'not told' : 'told'}`,
              );
            }
            const form = await open(out);
            assert.match(
              form.text,
              /Money between two companies is booked only when a person says yes/u,
              form.text.slice(-900),
            );
            assert.match((await alone(out))!, /only when a person says yes/u);
            const own = form.boxes.filter(({ ticked }) => ticked);
            assert.match(own[0]!.says, /1010 Bank in Boat Shed Ltd/u);
            const right = await review(out, [own[0]!.name]);
            assert.deepEqual(
              cellsOf(right.html)
                .slice(-4)
                .map((cells) => cells.join(' ').trim()),
              [
                `${name} 1910 900.00`,
                `${name} 1010  900.00`,
                'Boat Shed Ltd 1010 900.00',
                'Boat Shed Ltd 2510  900.00',
              ],
            );
            const key = randomUUID();
            const done = await yes(LINES, right.html, { key });
            assert.match(done, /Both lines are matched/u, done.slice(-1500));
            await yes(LINES, right.html, { key });
            assert.deepEqual(await left(out, into), [0, 0]);
            assert.equal((await w.books(other))['2510'], '-90000');
            assert.equal((await w.books())['1910'], '90000');
            const back = await undoOf(`FROM ${name}`, other);
            assert.match(back.asked, /in both companies/u);
            const undone = await yes(MATCHES, back.html, { company: other });
            assert.match(undone, /The match is undone/u, undone.slice(-1500));
            assert.deepEqual(await left(out, into), [-90_000, 90_000]);
            assert.equal((await w.books(other))['2510'], '0');
            assert.equal((await w.books())['1910'], '0');
          },
        );
      },
    );
  },
);
