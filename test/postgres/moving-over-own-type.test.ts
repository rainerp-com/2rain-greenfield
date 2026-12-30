// postgres-suite: postgres-902 (estimate 150 s)
/**
 * BOOKS-IN-1, part 2: balances and an old month on a journal type that this test
 * makes: the notes of a harbour, with words of its own for its two sides and its
 * two kinds. The program goes by what the type says of itself, so nothing of it
 * knows this one. Everything is invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { applyCustomizationPatches } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { moveInDesign } from '../helpers/move-in-design.js';
import { pageStep, withMovingOver } from '../helpers/moving-over-world.js';

const NOTE = 'custom_harbour_note';
const NOTE_TYPE = `northstar.app:entity.${NOTE}`;
type Json = Record<string, unknown>;

/** The type beside the shipped journal, and its two pages as Customize offers
 * them. */
function harbourNotes(authored: Json): void {
  const own = (value: unknown) =>
    JSON.parse(
      Object.entries({
        bookkeeping_draft: NOTE,
        '"Journal draft': '"Harbour note',
        '"label":"Debit"': '"label":"Ashore"',
        '"label":"Credit"': '"label":"Afloat"',
        '"label":"Opening"': '"label":"First tide"',
        '"label":"Manual"': '"label":"By the clerk"',
      }).reduce(
        (text, [was, is]) => text.replaceAll(was, is),
        JSON.stringify(value),
      ),
    ) as Json;
  for (const all of Object.values(authored))
    if (Array.isArray(all))
      all.push(
        ...all
          .filter((one) => JSON.stringify(one).includes('bookkeeping_draft'))
          .map((one) => {
            const made = own(one);
            // Some lists of a design name pages by their id alone.
            return typeof made === 'object' &&
              'entityId' in made &&
              'storage' in made
              ? {
                  ...made,
                  companyOwnership: 'entityOwned',
                  orderKey: Number(made.orderKey) + 5,
                }
              : made;
          }),
      );
  for (const step of ['openBooks', 'oldBooks']) {
    const applied = applyCustomizationPatches(authored, [
      pageStep(NOTE, step).draft(authored) as never,
    ]);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    Object.assign(authored, (applied as { authored: Json }).authored);
  }
}

test(
  'balances and an old month on a type of the test',
  { timeout: 900_000 },
  async (t) =>
    withMovingOver(
      'moving-over-own-type',
      async (w) => {
        await w.books(COMPANY, '2026-03-01');
        for (const [code, kind, label] of [
          ['1010', 'cash', 'Bank'],
          ['3000', 'owner_equity', 'Owner'],
        ] as const)
          await w.put(code, kind, label);
        const at = async (day: string) =>
          Object.fromEntries(
            (
              await w.asOwner<{ code: string; net: number }>(
                `SELECT a.account_code AS code,sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::float8 AS net
                   FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
                   JOIN platform.ledger_accounts a ON (a.tenant_id,a.environment_id,a.company_id,a.account_id)=(l.tenant_id,l.environment_id,l.company_id,l.account_id)
                  WHERE l.company_id=$1 AND x.accounting_date<=$2 GROUP BY 1 HAVING sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)<>0`,
                [COMPANY, day],
              )
            ).map(({ code, net }) => [code, net]),
          );
        const types = () =>
          w.asOwner<{ type: string }>(
            'SELECT DISTINCT source_type_id AS type FROM platform.ledger_entries WHERE company_id=$1',
            [COMPANY],
          );
        const february = { '1010': 90000, '3000': -70000, '4000': -20000 };
        let balances = '';
        await t.test('the balances', async () => {
          const page = await w.brought(NOTE, [
            ['Account', 'Ashore', 'Afloat'],
            ['1010', '900.00', ''],
            ['3000', '', '700.00'],
            ['4000', '', '200.00'],
          ]);
          assert.match(page.text, /New 1 record with 3 lines/u, page.text);
          assert.match((await w.begun(NOTE, page)).text, /Saved: 1\./u);
          balances = page.jobId;
          assert.deepEqual(await at('2026-02-28'), february);
          assert.deepEqual(await types(), [{ type: NOTE_TYPE }]);
        });
        await t.test('an old month, and both taken back', async () => {
          const list = `${NOTE}|Old books by month`;
          const page = await w.brought(
            list,
            [
              ['Month', 'Account', 'Ashore', 'Afloat'],
              ['2026-01', '1010', '750.00', ''],
              ['2026-01', '3000', '', '700.00'],
              ['2026-01', '4000', '', '50.00'],
              ['2026-02', '1010', '900.00', ''],
              ['2026-02', '3000', '', '700.00'],
              ['2026-02', '4000', '', '200.00'],
            ],
            { way: 'stood' },
          );
          assert.match(page.text, /New 1 record/u, page.text);
          assert.match((await w.begun(list, page)).text, /Saved: 1\./u);
          assert.deepEqual(await at('2026-01-31'), {
            '1010': 75000,
            '3000': -70000,
            '4000': -5000,
          });
          assert.deepEqual(await at('2026-02-28'), february);
          assert.deepEqual(await types(), [{ type: NOTE_TYPE }]);
          assert.match(
            (await w.back(list, page.jobId)).text,
            /Taken back: 1\. Stay: 0\./u,
          );
          assert.match(
            (await w.back(NOTE, balances)).text,
            /Taken back: 1\. Stay: 0\./u,
          );
          assert.deepEqual(await at('2999-12-31'), {});
        });
      },
      moveInDesign(),
      harbourNotes,
    ),
);
