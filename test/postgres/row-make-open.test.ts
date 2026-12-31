// postgres-suite: postgres-877 (estimate 100 s)
/**
 * BANK-RULES-1: "Book what the rules know" beside what is in the books already and
 * open: payments, whoever they went to, parts of bills, credits, differences the company
 * allows, money between own accounts and own companies. The button that matches one line
 * is asked about the same lines: what it knows a paper or an entry for is never booked by
 * a rule. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BANK_FITS,
  BANK_FITS_SOURCE,
} from '../../packages/canonical-model/src/standing-open-sources.js';
import { draftSettlement } from '../../packages/customization/src/linked-document-draft.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  NS,
  supplierTypes,
} from '../helpers/monthly-books-designs.js';
import { type Json, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  engineButton,
  LINES,
  MADE,
  RENT,
  rowRuleChain,
} from '../helpers/row-rule-designs.js';
import { readyList } from '../helpers/source-lists.js';

const LIST = `${NS}:surface.custom_lines_and_what_fits_list`;
/** It fits every line of the yard, so that only what is open makes it ask. */
const YARD: Json = {
  kind: 'declareRowRule',
  source: RENT.source,
  make: RENT.make,
  label: 'Yard',
  direction: 'out',
  words: 'YARD',
  most: '5000',
  currency: 'CAD',
  parts: '6000',
};

test(
  'what is in the books already, or could be paid by a row, is never booked a second time',
  { timeout: 900_000 },
  async (t) => {
    const papers = [supplierTypes()];
    papers.push(
      draftSettlement(booksAuthored(papers), 'Agreed credit', {
        target: BILL_TYPE,
        applicationLabel: 'Use agreed credit',
        prefix: 'AC',
        creditRole: 'northstar.ledger:role.expense',
      }) as unknown as Json,
    );
    const chain = [
      ...rowRuleChain([RENT, YARD], papers),
      readyList(BANK_FITS_SOURCE)(booksAuthored([]) as never),
      {
        kind: 'declareMatching',
        days: '5',
        most: '2.50',
        differenceAccount: '6100',
      },
    ];
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const all = engineButton(chain, LINES, 'bookByRules');
    await withMonthlyBooks(
      'row-make-open',
      [...chain, ...([book, undo, all] as unknown as Json[])],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const p = await rowMakePages(w, { book, undo });
        const { line, http, text, entries } = p;
        const day = second(-1);
        const look = async (actor = 'manager') => {
          const { html } = await http(actor).post(p.lines, {
            stepButton: all.actionId,
            stepStage: 'review',
          });
          const table = (title: string) =>
            text(
              new RegExp(`<[^>]*>${title}[\\s\\S]*?</table>`, 'u').exec(
                html,
              )?.[0] ?? '',
            );
          return {
            text: text(html),
            books: table('It books '),
            leaves: table('It leaves '),
          };
        };
        /** What the button that matches a line says it could be, by its words. */
        const known = async () =>
          new Map(
            (await p.read(LIST)).rows.map(({ text: one }) => [
              one[BANK_FITS.words]!,
              one[BANK_FITS.guess] ?? null,
            ]),
          );
        /** An issued payment out of the bank. */
        const paid = async (supplier: string, amount: string) => {
          const type = 'custom_office_payment';
          const recordId = randomUUID();
          const own = (local: string) => `${NS}:field.${type}_${local}`;
          await g.done(`${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Paper',
              [own('currency')]: 'CAD',
              [own('document_date')]: day,
              [own('amount')]: amount,
            },
            relations: { [`${NS}:relation.${type}_supplier`]: supplier },
          });
          await w.issue(type, recordId, w.accounts.get(`${COMPANY} 1010`));
          return recordId;
        };
        const takeOff = () =>
          w.asOwner(
            `UPDATE platform.bank_lines SET live=false, gone_reason='takenBack', gone_principal_id=gen_random_uuid(),
                 gone_invocation_id=gen_random_uuid(), gone_at=now() WHERE live`,
          );
        const landlord = await w.supplier('Quay Lettings');
        const rooms = await w.supplier('Harbour Rooms');

        await t.test(
          'two payments to one party that the bank took in one sum are not booked as rent once more',
          async () => {
            await paid(landlord, '500');
            await paid(landlord, '350');
            await entries();
            await line(day, -85_000, 'RENT UNIT 4');
            const seen = await look();
            assert.equal(seen.books, '', seen.text.slice(0, 1500));
            assert.match(
              seen.leaves,
              /RENT UNIT 4 -850\.00 CAD Entry \d+ of Quay Lettings, 350\.00 from [\d-]+, and 1 more of the same are open and come to this amount together/u,
            );
            assert.deepEqual(await entries(), []);
          },
        );

        await t.test(
          'a payment of another amount to whom the text names, or whose number it says, makes it ask',
          async () => {
            await takeOff();
            const payment = await paid(rooms, '1200');
            const t_ = w.table(`${NS}:entity.custom_office_payment`);
            const [{ number }] = (await w.asOwner<{ number: string }>(
              `SELECT ${t_.column(`${NS}:field.custom_office_payment_number`)}::text AS number FROM ${t_.name} WHERE record_id=$1`,
              [payment],
            )) as [{ number: string }];
            await line(day, -85_000, 'RENT HARBOUR ROOMS');
            const named = await look();
            assert.equal(named.books, '', named.text.slice(0, 1500));
            assert.match(
              named.leaves,
              /Its text names Harbour Rooms\. Entry \d+ of Harbour Rooms, 1,200\.00 from [\d-]+, is open/u,
            );
            await takeOff();
            await line(day, -60_000, `YARD ${number}`);
            assert.match(
              (await look()).leaves,
              new RegExp(`Its text names ${number}\\.`, 'u'),
            );
          },
        );

        await t.test(
          'whoever may not read payments is told so, on the account they stand on alone',
          async () => {
            await takeOff();
            await line(day, -11_111, 'YARD NOTHING OPEN');
            await line(day, -2_222, 'YARD TILL', COMPANY, '1000');
            // Who reads them is not asked.
            assert.match((await look()).books, /these 2 rows/u);
            await g.holds('buyer', null, [
              `${NS}:permission.custom_office_payment_read`,
            ]);
            const theirs = await look('buyer');
            assert.match(
              theirs.leaves,
              /YARD NOTHING OPEN -111\.11 CAD You may not see whose every open entry of this account is/u,
              theirs.text.slice(0, 1500),
            );
            assert.match(theirs.books, /this row[\s\S]*YARD TILL/u);
            assert.doesNotMatch(theirs.books, /NOTHING OPEN/u);
          },
        );

        await t.test(
          'the button that matches a line and the rules are asked about the same lines',
          async () => {
            await takeOff();
            const crane = await w.supplier('Crane Works');
            await w.bill(crane, 'Crane', '2000', day);
            const rope = await w.supplier('Rope Maker');
            await w.bill(rope, 'Rope', '431.5', day);
            await line(day, -85_000, 'YARD TWO IN ONE');
            await line(day, -70_000, 'YARD HARBOUR ROOMS');
            await line(day, -90_000, 'YARD CRANE WORKS');
            await line(day, -64_000, 'YARD TO TILL');
            await line(day, 64_000, 'IN', COMPANY, '1000');
            // The bill is 431.50, and the company lets 2.50 pass.
            await line(day, -43_000, 'YARD LINES');
            await line(day, -11_111, 'YARD NOTHING OPEN');
            const [seen, matches] = [await look(), await known()];
            const knows = [...matches].filter(([, guess]) => guess !== null);
            assert.deepEqual(
              knows.map(([words]) => words).sort(),
              [
                'IN',
                'YARD CRANE WORKS',
                'YARD HARBOUR ROOMS',
                'YARD LINES',
                'YARD TO TILL',
                'YARD TWO IN ONE',
              ],
              JSON.stringify([...matches]),
            );
            for (const [words, guess] of knows)
              assert.ok(
                !seen.books.includes(`${words} `),
                `${words} is booked by a rule, and the match knows ${guess!}`,
              );
            assert.match(seen.books, /this row[\s\S]*YARD NOTHING OPEN/u);
            assert.match(
              seen.leaves,
              /YARD LINES -430\.00 CAD Office bill OB-\S+ of Rope Maker, 431\.50 from/u,
              seen.leaves,
            );
          },
        );

        await t.test(
          'a bill less a credit of the same supplier makes it ask',
          async () => {
            await takeOff();
            const tar = await w.supplier('Tar House');
            await w.bill(tar, 'Tar', '300', day);
            await line(day, -26_300, 'YARD BARRELS');
            assert.match((await look()).books, /YARD BARRELS/u);
            await w.bill(
              tar,
              'Came back',
              '37',
              day,
              COMPANY,
              undefined,
              'custom_agreed_credit',
            );
            const seen = await look();
            assert.equal(seen.books, '', seen.text.slice(0, 1500));
            assert.match(
              seen.leaves,
              /Office bill OB-\S+ of Tar House, 300\.00 from [\d-]+, and 1 more of the same are open and come to this amount/u,
            );
          },
        );

        await t.test(
          'a line that is matched in part, or stands on a finished statement, is said before the yes',
          async () => {
            await takeOff();
            const part = await line(day, -12_000, 'YARD IN PART');
            // 50.00 of it, as a statement of before could have it.
            const guard = (how: 'DISABLE' | 'ENABLE') =>
              w.asOwner(
                `ALTER TABLE platform.bank_line_totals ${how} TRIGGER USER`,
              );
            await guard('DISABLE');
            await w.asOwner(
              `INSERT INTO platform.bank_line_totals (tenant_id,environment_id,company_id,line_id,amount,matched)
                 SELECT tenant_id,environment_id,company_id,line_id,amount,-5000 FROM platform.bank_lines WHERE line_id=$1`,
              [part],
            );
            await guard('ENABLE');
            const { rows } = await w.pool.query<{ revision: number }>(
              `SELECT revision::int AS revision FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
              [COMPANY],
            );
            await g.done('bookkeeping_bank_statement', {
              recordId: COMPANY,
              expectedRevision: rows[0]!.revision,
              arguments: {
                bankAccountId: w.accounts.get(`${COMPANY} 1000`)!,
                currency: 'CAD',
                periodStart: day,
                periodEnd: day,
                openingBalance: 0,
                closingBalance: -3_300,
                lines: [
                  { date: day, amount: -3_300, description: 'YARD FINISHED' },
                ],
              },
            });
            await w.asOwner(
              "UPDATE platform.bank_reconciliations SET state='completed', completed_at=clock_timestamp(), revision=revision+1 WHERE company_id=$1",
              [COMPANY],
            );
            const seen = await look();
            assert.equal(seen.books, '', seen.text.slice(0, 1500));
            assert.match(
              seen.leaves,
              /YARD IN PART -120\.00 CAD A part of it is matched already/u,
            );
            assert.match(
              seen.leaves,
              /YARD FINISHED -33\.00 CAD It is on a bank statement that is finished/u,
            );
          },
        );

        await t.test(
          'money of another own company: looked at by who may in both, and said where it was not',
          async () => {
            const other = await f.company('SHED', 'Boat Shed Ltd');
            const [{ code }] = (await w.asOwner<{ code: string }>(
              `SELECT ${w.table(`${NS}:entity.legal_entity`).column(`${NS}:field.legal_entity_code`)} AS code
                 FROM ${w.table(`${NS}:entity.legal_entity`).name} WHERE record_id=$1`,
              [COMPANY],
            )) as [{ code: string }];
            await line(day, -77_700, 'YARD SHED');
            const NOT = /Not every other company of yours was looked at/u;
            // It has no line of a bank yet, and the manager may match there.
            assert.doesNotMatch((await look()).text, NOT);
            await line(day, 77_700, 'CAME', other);
            const before = await look();
            assert.match(before.books, /YARD SHED/u);
            assert.match(before.text, NOT);
            for (const [company, partner] of [
              [COMPANY, 'SHED'],
              [other, code],
            ] as const) {
              for (const [account, kind] of [
                ['1910', 'other_current_asset'],
                ['2510', 'other_current_liability'],
              ] as const) {
                const id = randomUUID();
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
              await g.done('bookkeeping_intercompany_designate', {
                recordId: company,
                expectedRevision: rows[0]!.revision,
                arguments: {
                  counterpartyCode: partner,
                  dueFromCode: '1910',
                  dueToCode: '2510',
                },
              });
            }
            const now = await look();
            assert.equal(now.books, '', now.text.slice(0, 1500));
            assert.match(
              now.leaves,
              /YARD SHED -777\.00 CAD The same amount goes the other way on an account of another company of yours/u,
            );
            assert.doesNotMatch(now.text, NOT);
            // Who has no right there learns no amount, only that it was not looked at.
            await g.holds('buyer', COMPANY);
            const theirs = await look('buyer');
            assert.match(theirs.text, NOT, theirs.text.slice(0, 1500));
            assert.doesNotMatch(theirs.leaves, /another company of yours on/u);
          },
        );
      },
    );
  },
);
