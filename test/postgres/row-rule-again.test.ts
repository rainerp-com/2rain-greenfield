// postgres-suite: postgres-897 (estimate 110 s)
/**
 * BANK-RULES-1 on real pages: what a person booked by hand is there again at a row
 * with the same words, and after the second time the page asks "Make this a rule?";
 * all rows and their rules stand on one list, whatever list they are of. A line of a
 * bank, and a record of a harbour log which no code names. Everything is invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { fitRowId } from '../../packages/canonical-model/src/row-make-ids.js';
import {
  ROW_FITS,
  ROW_MAKES,
} from '../../packages/canonical-model/src/row-make-source.js';
import { BANK_LINE_THING } from '../../packages/canonical-model/src/standing-open-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  BY_HAND,
  CHECK_BY_HAND,
  CHECKS,
  engineButton,
  FITS,
  fitsList,
  FUEL,
  LINES,
  LOG,
  MADE,
  REMEMBERS,
  RENT,
  rowRuleChain,
  typeOf,
} from '../helpers/row-rule-designs.js';

const LOG_PAGE = `${NS}:surface.${LOG}_detail`;
const decoded = (text: string) =>
  text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
/** The change the page offers to draft, or null. */
const suggested = (html: string): Json | null => {
  const found =
    /data-step-suggests[\s\S]*?name="suggested" value="([^"]*)"/u.exec(html);
  return found ? (JSON.parse(decoded(found[1]!)) as Json) : null;
};

test(
  'what was booked by hand is there again, and all rows stand beside their rules',
  { timeout: 900_000 },
  async (t) => {
    const base = rowRuleChain([
      RENT,
      FUEL,
      BY_HAND,
      CHECKS,
      CHECK_BY_HAND,
      ...REMEMBERS,
    ]);
    const chain = [...base, fitsList(base)];
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const here = engineButton(chain, FITS, 'makeFromRow');
    const check = engineButton(chain, LOG_PAGE, 'makeFromRow');
    await withMonthlyBooks(
      'row-rule-again',
      [...chain, ...([book, undo, here, check] as unknown as Json[])],
      async (w) => {
        const f = await ledgerFileWorld(w);
        const other = await f.company('ROWS2', 'Second company');
        const p = await rowMakePages(w, { book, undo });
        const { line, lines, http, text, ruleId, yes, entries, read } = p;
        const [april, may] = [second(-2), second(-1)];
        const fits = await p.pathOf(FITS);
        /** Books by hand, and gives the page that answers. */
        const byHand = async (
          row: string,
          day: string,
          parts: Readonly<Record<string, string>>,
        ) => {
          const seen = await p.review(row, {
            rule: ruleId('something_else'),
            day,
            ...parts,
          });
          assert.match(seen.html, /data-step-review/u, seen.text.slice(-1500));
          const form = Object.fromEntries(
            [
              ...(
                /<form method="post" data-step-review[^>]*>.*?<\/form>/su.exec(
                  seen.html,
                )?.[0] ?? ''
              ).matchAll(/<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu),
            ].map(([, name, value]) => [name!, decoded(value!)]),
          );
          const { html } = await http().post(lines, form);
          assert.match(
            text(html),
            /It is made and booked/u,
            text(html).slice(-1500),
          );
          return html;
        };
        const split = {
          'parts.0.to': '6000',
          'parts.0.how': 'share',
          'parts.0.much': '75',
          'parts.1.to': '6100',
          'parts.1.how': 'rest',
        };
        const newLog = async (place: string) => {
          const recordId = randomUUID();
          const done = await w.world.invoke(`${LOG}_create`, {
            recordId,
            legalEntityId: COMPANY,
            relations: {},
            values: { [`${NS}:field.${LOG}_place`]: place },
          } as never);
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };

        await t.test(
          'the second time the form is filled in as before, and the page asks for a rule',
          async () => {
            const first = await line(april, -4_000, 'CLEANING CO 0402');
            const opened = await http().open(lines, book.actionId, first);
            assert.doesNotMatch(text(opened.html), /Filled in as/u);
            assert.equal(suggested(await byHand(first, april, split)), null);

            const next = await line(may, -4_000, 'CLEANING CO 0502');
            const again = await http().post(lines, {
              stepButton: book.actionId,
              stepRow: next,
              stepStage: 'edit',
              'ask:rule': ruleId('something_else'),
              'ask:day': may,
            });
            assert.match(
              text(again.html),
              new RegExp(
                `Filled in as a row with the same words was booked on ${april}`,
                'u',
              ),
              text(again.html).slice(-1500),
            );
            assert.match(
              again.html,
              /name="ask:parts\.0\.to"[^>]*value="6000"/u,
            );
            assert.match(
              again.html,
              /name="ask:parts\.0\.much"[^>]*value="75"/u,
            );
            assert.match(
              again.html,
              /name="ask:parts\.1\.to"[^>]*value="6100"/u,
            );
            await entries();
            const html = await byHand(next, may, split);
            assert.match(text(html), /You booked this the same way twice/u);
            const { label, words, exactly, once, fromDay, toDay, parts } =
              suggested(html)!;
            assert.deepEqual(
              { label, words, exactly, once, fromDay, toDay, parts },
              {
                label: 'Cleaning co',
                words: 'CLEANING CO',
                exactly: '40.00',
                once: 'month',
                fromDay: '1',
                toDay: '7',
                parts: '6000 75%\n6100',
              },
            );
            // It is only asked: no rule is there, and one entry was written.
            assert.equal((await entries()).length, 1);
            const listed = (await read(MADE)).rows.map(
              ({ text: one }) => one[ROW_MAKES.again],
            );
            assert.equal(listed.length, 2);
            for (const one of listed)
              assert.match(
                one ?? '',
                /Booked the same way 2 times: “CLEANING CO”, money out, exactly 40\.00 CAD/u,
              );
          },
        );

        await t.test(
          'another row would fit too, other parts, or a rule that is there: nothing is asked',
          async () => {
            const to = { 'parts.0.to': '6100', 'parts.0.how': 'rest' };
            // A third one of these words stands open in the last days.
            const lately = new Date(Date.now() - 2 * 86_400_000)
              .toISOString()
              .slice(0, 10);
            await line(lately, -700, 'HARBOUR CAFE');
            // In two weeks of their months, so no days are said.
            const late = may.replace(/02$/u, '20');
            await byHand(await line(april, -500, 'HARBOUR CAFE'), april, to);
            assert.equal(
              suggested(
                await byHand(await line(late, -600, 'HARBOUR CAFE'), late, to),
              ),
              null,
            );
            await byHand(await line(april, -500, 'ROPE SHOP'), april, to);
            assert.equal(
              suggested(
                await byHand(await line(may, -500, 'ROPE SHOP'), may, split),
              ),
              null,
            );
            await byHand(await line(april, -500, 'FUEL A'), april, to);
            assert.equal(
              suggested(await byHand(await line(may, -500, 'FUEL A'), may, to)),
              null,
            );
          },
        );

        await t.test(
          'rows of two lists stand beside their rules, and are booked from there',
          async () => {
            const rent = await line(may, -85_000, 'RENT UNIT 4');
            const odd = await line(may, -85_100, 'RENT UNIT 4');
            const log = await newLog('North pier 7');
            await newLog('Boat shed');
            const rows = async (company: string = COMPANY) =>
              (await read(FITS, company)).rows;
            const of = async (id: string) =>
              (await rows()).find(({ rowId }) => rowId === id)?.text;
            const rentRow = fitRowId(BANK_LINE_THING, rent);
            assert.equal(
              (await of(rentRow))![ROW_FITS.stands],
              'One rule fits',
            );
            assert.equal((await of(rentRow))![ROW_FITS.rule], 'Rent');
            const almost = (await of(fitRowId(BANK_LINE_THING, odd)))!;
            assert.equal(almost[ROW_FITS.stands], 'A rule almost fits');
            assert.match(
              almost[ROW_FITS.why]!,
              /the rule says 850\.00, this is 851\.00/u,
            );
            const ofLog = (await of(fitRowId(typeOf(LOG), log)))!;
            assert.equal(ofLog[ROW_FITS.rule], 'Loose moorings');
            assert.equal(ofLog[ROW_FITS.what], 'North pier 7');
            // What is booked is not there, nor anything of another company.
            assert.ok(
              (await rows()).every(
                ({ text: one }) => one[ROW_FITS.what] !== 'CLEANING CO 0502',
              ),
            );
            assert.deepEqual(await rows(other), []);

            await entries();
            for (const [rowId, typed, says] of [
              [rentRow, { rule: ruleId('rent'), day: may }, /made and booked/u],
              [
                fitRowId(typeOf(LOG), log),
                { rule: ruleId('loose_moorings') },
                /It is made\./u,
              ],
            ] as const) {
              const seen = await http().review(
                fits,
                here.actionId,
                typed,
                rowId,
              );
              assert.match(
                seen.html,
                /data-step-review/u,
                text(seen.html).slice(-1500),
              );
              assert.match(await yes(fits, seen.html), says);
              assert.equal(await of(rowId), undefined);
            }
            assert.equal((await entries()).length, 1);
            // A row of a sort no rule is for, and a line of another company.
            const strange = await http().review(
              fits,
              here.actionId,
              { rule: ruleId('rent'), day: may },
              `zz.${rent}`,
            );
            assert.doesNotMatch(strange.html, /data-step-review/u);
            const theirs = await line(may, -85_000, 'RENT', other);
            const crossed = await http().review(
              fits,
              here.actionId,
              { rule: ruleId('rent'), day: may },
              fitRowId(BANK_LINE_THING, theirs),
            );
            assert.doesNotMatch(crossed.html, /data-step-review/u);
          },
        );

        await t.test(
          'the same for a record that books nothing, with what was chosen before',
          async () => {
            const press = async (place: string) => {
              const page = await p.pathOf(LOG_PAGE, {
                record: await newLog(place),
              });
              const seen = await http().post(page, {
                stepButton: check.actionId,
                stepStage: 'review',
                'ask:rule': ruleId('have_it_looked_at'),
              });
              assert.match(
                seen.html,
                /data-step-review/u,
                text(seen.html).slice(-1500),
              );
              const form = Object.fromEntries(
                [
                  ...(
                    /<form method="post" data-step-review[^>]*>.*?<\/form>/su.exec(
                      seen.html,
                    )?.[0] ?? ''
                  ).matchAll(
                    /<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu,
                  ),
                ].map(([, name, value]) => [name!, decoded(value!)]),
              );
              return {
                review: text(seen.html),
                done: (await http().post(page, form)).html,
              };
            };
            // A person chose who looks once, for this berth.
            const chosen = await w.world.invoke('custom_berth_check_create', {
              recordId: randomUUID(),
              legalEntityId: COMPANY,
              relations: {},
              values: {
                [`${NS}:field.custom_berth_check_berth`]: 'Slip crane loose',
                [`${NS}:field.custom_berth_check_who_looks`]: 'Night watch',
              },
            } as never);
            assert.equal(chosen.outcome, 'succeeded', JSON.stringify(chosen));
            const one = await press('Slip crane loose');
            assert.match(
              one.review,
              /Who looks Night watch \(chosen once before/u,
              one.review.slice(-1500),
            );
            assert.equal(suggested(one.done), null);
            const [made] = await w.asOwner<{ who: string }>(
              `SELECT ${w.table(typeOf('custom_berth_check')).column(`${NS}:field.custom_berth_check_who_looks`)} AS who
                 FROM ${w.table(typeOf('custom_berth_check')).name} r JOIN platform.row_makes m ON m.record_id::text = r.record_id::text
                WHERE m.rule_id = $1`,
              [ruleId('have_it_looked_at')],
            );
            assert.equal(made!.who, 'Night watch');
            const two = await press('Crane loose at the slip');
            const change = suggested(two.done)!;
            assert.ok(change, text(two.done).slice(-1500));
            assert.equal(change.label, 'Crane loose');
            assert.match(JSON.stringify(change.when), /"words":"crane loose"/u);
            assert.equal(change.direction, undefined);
            assert.match(String(change.fields), /_berth = /u);
          },
        );

        await t.test(
          'what is booked to the same account in between hides nothing',
          async () => {
            const to = { 'parts.0.to': '6100', 'parts.0.how': 'rest' };
            await byHand(await line(april, -1_100, 'LAUNDRY 0402'), april, to);
            await byHand(await line(may, -800, 'WINDOW GLASS'), may, to);
            await byHand(await line(may, -300, 'POSTAGE'), may, to);
            const change = suggested(
              await byHand(await line(may, -1_100, 'LAUNDRY 0502'), may, to),
            );
            assert.equal(change?.words, 'LAUNDRY');
            assert.equal(change.exactly, '11.00');
          },
        );

        await t.test('an undone booking teaches nothing', async () => {
          const to = { 'parts.0.to': '6100', 'parts.0.how': 'rest' };
          const first = await line(april, -900, 'PAINT STORE');
          await byHand(first, april, to);
          const [make] = await w.asOwner<{ rowId: string }>(
            'SELECT make_id::text AS "rowId" FROM platform.row_makes WHERE row_key=$1',
            [first],
          );
          const gone = await yes(p.made, (await p.undoOf(make!)).html);
          assert.match(gone, /The booking is undone/u, gone.slice(-1500));
          assert.equal(
            suggested(
              await byHand(await line(may, -900, 'PAINT STORE'), may, to),
            ),
            null,
          );
        });
      },
    );
  },
);
