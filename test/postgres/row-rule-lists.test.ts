// postgres-suite: postgres-874 (estimate 110 s)
/**
 * BANK-RULES-1: what the rules of a company say where bookings did not all go one way,
 * where one row stands in two lists, and where a list holds too much. Lines of a bank,
 * a harbour log which no code names, and things that three lists show. All invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { fitRowId } from '../../packages/canonical-model/src/row-make-ids.js';
import {
  ROW_FITS,
  ROW_MAKES,
} from '../../packages/canonical-model/src/row-make-source.js';
import { ROW_MAKES_SOURCE } from '../../packages/canonical-model/src/row-make-ids.js';
import { recordSourceId } from '../../packages/canonical-model/src/record-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { rowMakePages, second } from '../helpers/row-make-pages.js';
import {
  BY_HAND,
  CHECK,
  CHECK_BY_HAND,
  CHECKS,
  engineButton,
  FITS,
  fitsList,
  LINES,
  LOG,
  MADE,
  RENT,
  rowRuleChain,
  typeOf,
} from '../helpers/row-rule-designs.js';

const ITEM = `${NS}:entity.item`;
/** A rule for the records of one list of a type that has several. */
const winch = (label: string, list: string): Json => ({
  kind: 'declareRowRule',
  label,
  source: recordSourceId(`${NS}:surface.${list}`),
  make: typeOf(CHECK),
  when: {
    kind: 'hasWords',
    schemaVersion: 'v6',
    operand: {
      kind: 'engine',
      schemaVersion: 'v6',
      valueId: `${NS}:field.item_name`,
    },
    words: 'winch',
  },
  fields: 'Berth = northstar.app:field.item_name',
});
/** A person says the accounts; the entry as a whole is always worded so. */
const WORKSHOP: Json = {
  ...BY_HAND,
  label: 'Workshop costs',
  fields: 'Memo = "For the workshop"',
};

test(
  'where bookings went two ways, a row stands in two lists, or a list holds too much',
  { timeout: 900_000 },
  async (t) => {
    const base = rowRuleChain([
      RENT,
      BY_HAND,
      WORKSHOP,
      CHECKS,
      CHECK_BY_HAND,
      winch('Winch, of the items', 'item_list'),
      winch('Winch, of the stock', 'item_stock_list'),
    ]);
    const chain = [...base, fitsList(base)];
    const book = engineButton(chain, LINES, 'makeFromRow');
    const undo = engineButton(chain, MADE, 'undoMake');
    const here = engineButton(chain, FITS, 'makeFromRow');
    await withMonthlyBooks(
      'row-rule-lists',
      [...chain, ...([book, undo, here] as unknown as Json[])],
      async (w) => {
        const p = await rowMakePages(w, { book, undo });
        const { line, lines, http, text, ruleId, read } = p;
        const [march, april, may] = [second(-3), second(-2), second(-1)];
        const fits = await p.pathOf(FITS);
        /** Books by hand, and gives the change the page offers to draft, or null. */
        const byHand = async (
          row: string,
          day: string,
          to: string,
          rule = 'something_else',
        ) => {
          const seen = await p.review(row, {
            rule: ruleId(rule),
            day,
            'parts.0.to': to,
            'parts.0.how': 'rest',
          });
          assert.match(seen.html, /data-step-review/u, seen.text.slice(-1500));
          const { html } = await http().post(
            lines,
            Object.fromEntries(
              [
                ...(
                  /<form method="post" data-step-review[^>]*>.*?<\/form>/su.exec(
                    seen.html,
                  )?.[0] ?? ''
                ).matchAll(
                  /<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu,
                ),
              ].map(([, name, value]) => [name!, decoded(value!)]),
            ),
          );
          assert.match(text(html), /made and booked/u, text(html).slice(-1500));
          const found =
            /data-step-suggests[\s\S]*?name="suggested" value="([^"]*)"/u.exec(
              html,
            );
          return found ? (JSON.parse(decoded(found[1]!)) as Json) : null;
        };

        await t.test(
          'three cheques, the first elsewhere and long ago: no rule, and the form says so',
          async () => {
            await byHand(
              await line(march, -1_000, 'CHEQUE 101'),
              march,
              '6000',
            );
            assert.equal(
              await byHand(
                await line(april, -1_000, 'CHEQUE 102'),
                april,
                '6100',
              ),
              null,
            );
            const third = await line(may, -1_000, 'CHEQUE 103');
            const { html } = await http().post(lines, {
              stepButton: book.actionId,
              stepRow: third,
              stepStage: 'edit',
              'ask:rule': ruleId('something_else'),
              'ask:day': may,
            });
            assert.match(
              text(html),
              /did not all go the same way: 1 of 2 went as this one/u,
              text(html).slice(-1500),
            );
            assert.equal(await byHand(third, may, '6100'), null);
            assert.ok(
              (await read(MADE)).rows.every(
                ({ text: one }) => !one[ROW_MAKES.again],
              ),
            );
          },
        );

        await t.test(
          'what a rule by hand says of the whole entry goes along into the rule it becomes',
          async () => {
            const rule = 'workshop_costs';
            await byHand(
              await line(april, -2_000, 'BENCH TOOLS 0402'),
              april,
              '6100',
              rule,
            );
            const change = await byHand(
              await line(may, -2_000, 'BENCH TOOLS 0502'),
              may,
              '6100',
              rule,
            );
            assert.match(
              String(change?.fields),
              /bookkeeping_draft_memo = "For the workshop"/u,
              JSON.stringify(change),
            );
          },
        );

        await t.test(
          'a record in two lists, each with a rule, is told both, wherever it is looked at',
          async () => {
            const id = randomUUID();
            const made = await w.world.invoke('item_create', {
              recordId: id,
              relations: {},
              values: {
                [`${NS}:field.item_sku`]: 'W-1',
                [`${NS}:field.item_name`]: 'Winch, small',
                [`${NS}:field.item_base_unit`]: 'EA',
              },
            } as never);
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            const rows = (await read(FITS)).rows.filter(
              ({ rowId }) => rowId === fitRowId(ITEM, id),
            );
            assert.deepEqual(
              rows.map(({ text: one }) => one[ROW_FITS.rule]),
              ['Winch, of the items, Winch, of the stock'],
            );
            const open = text(
              (await http().open(fits, here.actionId, fitRowId(ITEM, id))).html,
            );
            assert.match(open, /2 of your rules fit/u, open.slice(-1500));
            const { html } = await http().post('/?customize', {
              action: 'draft',
              suggested: JSON.stringify({
                ...winch('Winch, once more', 'item_buying_list'),
              }),
            });
            assert.match(
              text(html),
              /Another rule fits it too, so a person is asked: “Winch, of the items”, “Winch, of the stock”/u,
              text(html).slice(-2000),
            );
          },
        );

        await t.test(
          'without any one list, each in turn: the rows and their rules tell less, and never another value',
          async () => {
            const { asked } = await oneListAway({
              admin: w.pool,
              gateway: w.app.runtime.queryGateway,
              run: (work) =>
                w.app.runtime.entry.run(
                  { headers: { cookie: 'northstar-demo-actor=manager' } },
                  (view) => work(view as never),
                ),
              company: COMPANY,
              sources: ['northstar.rows:source.fits', ROW_MAKES_SOURCE],
            });
            assert.deepEqual(
              [...asked].sort(),
              ['northstar.rows:source.fits', ROW_MAKES_SOURCE].sort(),
            );
          },
        );

        await t.test(
          'a list that holds too much is named, and the others are told; the undo still stands',
          async () => {
            const rent = await line(may, -85_000, 'RENT UNIT 4');
            const first = randomUUID();
            const done = await w.world.invoke(`${LOG}_create`, {
              recordId: first,
              legalEntityId: COMPANY,
              relations: {},
              values: { [`${NS}:field.${LOG}_place`]: 'North pier 7' },
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const table = w.table(typeOf(LOG)).name;
            const [{ columns }] = (await w.asOwner<{ columns: string }>(
              `SELECT string_agg(quote_ident(column_name), ',') AS columns FROM information_schema.columns
                WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER' AND column_name<>'record_id'`,
              [table.split('.')[1]!.replaceAll('"', '')],
            )) as [{ columns: string }];
            await w.asOwner(
              `INSERT INTO ${table} (record_id, ${columns}) SELECT gen_random_uuid(), ${columns}
                 FROM ${table}, generate_series(1, 20001) WHERE record_id=$1`,
              [first],
            );
            await w.asOwner(`ANALYZE ${table}`);
            const seen = await fetch(new URL(fits, w.app.baseUrl), {
              headers: { cookie: 'northstar-demo-actor=manager' },
            });
            const page = text(await seen.text());
            assert.match(page, /RENT UNIT 4/u, page.slice(-3000));
            assert.match(page, /Harbour log/u);
            assert.ok(rent);
            assert.ok((await read(MADE)).rows.length > 3);
          },
        );
      },
    );
  },
);
function decoded(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&');
}
