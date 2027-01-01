// postgres-suite: postgres-413 (estimate 151 s)
/**
 * CARD-1 slice 3: the paper of a line is asked for. What is asked stands in one place, and
 * its undo there is the only one; the walls that keep one purchase from being a cost twice
 * see it like a paper that a person put on the line. It books nothing by itself.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  asking,
  askingParts,
  ASKED_OF,
  ASKING,
  RECEIPT,
} from '../helpers/card-asked-design.js';
import { HELD, KEPT_BY, SLIP, withCards } from '../helpers/card-lines-world.js';
import { bindAccounts, postingPapers } from '../helpers/card-posting-types.js';
import { firstOf, NS } from '../helpers/monthly-books-world.js';

const day = (of: number) =>
  `${firstOf(-1).slice(0, 8)}${String(of).padStart(2, '0')}`;
const CARD = '2310';
const MATCHED = /The line is matched/u;

test(
  'the paper of a line is asked for, stands in one place, and is a cost once',
  { timeout: 900_000 },
  async (t) => {
    const parts = askingParts();
    await withCards(
      'card-asked',
      async (w) => {
        const a = await asking(w, parts.buttons);
        const ben = await w.person('Ben Okafor', 'buyer');
        const on = await w.held('Card of Ben', ben);
        await w.lined(CARD, 'other_current_liability');
        await bindAccounts(w, [
          ['expense', '6000'],
          ['other_current_liability', CARD],
        ]);
        const { step, revisions, paper } = postingPapers(w, day(6));
        const line = async (amount: number, words: string, at = day(6)) =>
          (await w.lines(CARD, [[at, amount, words]]))[0]!;
        const cost = async (cents: number) => {
          await w.f.write(COMPANY, day(6), [
            ['6000', 'D', cents],
            [CARD, 'C', cents],
          ]);
          return w.entryOf();
        };
        /** Asks and says yes; the record that was made. */
        const asked = async (kind: 'slip' | 'receipt', at: string) => {
          const seen = await a[kind](at, { day: day(6) });
          assert.ok(seen.offered, seen.text.slice(-1200));
          assert.match(await seen.yes(), /It is made\. Nothing is booked/u);
          const record = (await a.makes(at)).at(-1)!;
          revisions.set(record.record, 1);
          return record;
        };
        const undone = async (make: string) => {
          const seen = await a.undo(make);
          assert.ok(seen.offered, seen.text.slice(-1200));
          assert.match(await seen.yes(), /The booking is undone/u);
        };
        const stands = async (words: string) =>
          (await w.said())
            .find((one) => one.startsWith(`${words} |`))!
            .split(' | ')
            .at(-1);

        await t.test(
          'it is asked of whoever holds the account, once, and one press takes it back',
          async () => {
            const at = await line(-4410, 'Rope and hooks');
            const nobody = await a.slip(at, { day: day(6) });
            assert.match(
              nobody.text,
              /“Asked of” stays empty: this row says nothing under “Who holds it”/u,
              nobody.text.slice(-1500),
            );
            await w.agreed(w.press(HELD, 'sayHolder', on), {
              account: w.accounts.get(`${COMPANY} ${CARD}`)!,
              link: KEPT_BY,
              from: day(1),
            });
            const seen = await a.slip(at, { day: day(6) });
            assert.match(seen.text, /Ben Okafor/u);
            assert.match(seen.text, /Records of this type book nothing/u);
            assert.match(
              seen.text,
              /While it stands, the statement of this line is not taken back/u,
            );
            assert.doesNotMatch(seen.text, /stays empty/u);
            // Two people press at once: one record.
            const other = await a.slip(at, { day: day(6) });
            const said = await Promise.all([seen.yes(), other.yes()]);
            assert.equal(
              said.filter((one) => /It is made/u.test(one)).length,
              1,
              said.join('\n').slice(-1500),
            );
            const [made, more] = await a.makes(at);
            assert.equal(more, undefined);
            assert.equal(
              await stands('Rope and hooks'),
              'Asked for, no file yet',
            );
            const { name, column } = w.table(`${NS}:entity.${SLIP}`);
            const [row] = await w.asOwner<Record<string, string>>(
              `SELECT ${column(ASKED_OF)}::text AS of, ${column(`${NS}:field.${SLIP}_total`)}::numeric::text AS total,
                 ${column(`${NS}:field.${SLIP}_bought_on`)}::text AS day FROM ${name} WHERE record_id=$1`,
              [made!.record],
            );
            assert.equal(row!.of, ben);
            assert.equal(Number(row!.total), 44.1);
            assert.equal(row!.day, day(6));
            assert.match(
              (await a.slip(at, { day: day(6) })).text,
              /asked for already: a record/u,
            );

            // Its undo is the one of what was made: the other button says so.
            const off = await w.press(SLIP, 'takeOffLine', made!.record).open();
            assert.match(off.text, /Undo that on the list of what was made/u);
            assert.equal(
              await w.put('manager', SLIP, made!.record, at, 'off'),
              'bank.paperAsked',
            );
            assert.equal(
              await w.put('manager', SLIP, made!.record, at),
              'bank.paperThere',
            );
            await undone(made!.make);
            assert.equal(await stands('Rope and hooks'), 'Missing');
            // A request that somebody removed is undone first, and says so.
            const next = await asked('slip', at);
            await w.g.done(`${SLIP}_archive`, {
              recordId: next.record,
              expectedRevision: 1,
            });
            assert.equal(await stands('Rope and hooks'), 'Missing');
            assert.match(
              (await a.slip(at, { day: day(6) })).text,
              /that record was removed since\. Undo it first/u,
            );
            await undone(next.make);
            await asked('slip', at);
            // The file of the holder makes it there.
            const last = (await a.makes(at))[0]!;
            await w.photo(SLIP, last.record, 'buyer');
            assert.equal(await stands('Rope and hooks'), 'There');
            assert.equal(await w.entries(), 0);
          },
        );

        await t.test(
          'nobody asks for a record to be put on a line as asked for, past the pages',
          async () => {
            const at = await line(-100, 'Past the pages');
            const slip = await w.slip('Past the pages', day(6), '1');
            const refused = await w
              .asked(
                'manager',
                'SELECT platform.bank_paper_apply($1,$2,$3,$4,$5,$6,$7)',
                [
                  COMPANY,
                  w.releaseId,
                  await w.fence(),
                  `${NS}:operation.${SLIP}_create`,
                  slip,
                  JSON.stringify({ act: 'asked', lineId: at }),
                  randomUUID(),
                ],
              )
              .then(
                () => 'done',
                (error: unknown) => (error as Error).message,
              );
            assert.equal(refused, 'ledger.invalidOperation');
          },
        );

        await t.test(
          'an asked receipt goes into the books beside no other booking of its line',
          async () => {
            // Asked first: the line is booked by nothing else.
            const at = await line(-9640, 'Asked first');
            const seen = await a.receipt(at, { day: day(6) });
            assert.match(
              seen.text,
              /Records of this type go into the books themselves/u,
            );
            assert.match(await seen.yes(), /It is made/u);
            const hand = await cost(9640);
            assert.match(
              await w.matchEntries(at, [hand]),
              /one purchase would be there twice/u,
              'a line whose paper was asked for was booked by something else',
            );
            // Booked first: a receipt that posts is not asked for.
            const other = await line(-9640, 'Booked first');
            assert.match(await w.matchEntries(other, [hand]), MATCHED);
            const late = await a.receipt(other, { day: day(6) });
            assert.equal(late.offered, false);
            assert.match(late.text, /booked already as entry \d+/u);
            // Its type began to post later: the receipt is not posted beside it.
            const receipt = await paper(RECEIPT, 'Booked first', '96.4', false);
            await w.asOwner(
              `INSERT INTO platform.row_makes (tenant_id,environment_id,company_id,make_id,thing,row_key,source_id,record_type_id,record_id,books,rule,proof,by_itself,release_id,principal_id,request_id)
                 SELECT m.tenant_id,m.environment_id,m.company_id,gen_random_uuid(),m.thing,$1,m.source_id,m.record_type_id,$2,false,m.rule,m.proof,false,m.release_id,m.principal_id,m.request_id
                   FROM platform.row_makes m WHERE m.row_key=$3 AND m.live`,
              [other, receipt, at],
            );
            const was = await w.entries();
            await assert.rejects(
              step(RECEIPT, receipt, 'book'),
              /on a line of the bank that something else booked already/u,
              'an asked receipt was posted beside a booked line',
            );
            assert.equal(await w.entries(), was, 'something was written');
          },
        );

        await t.test(
          'an asked receipt that is posted is the booking of its line, and is undone step by step',
          async () => {
            const at = await line(-3150, 'Is the booking');
            const twin = await cost(3150);
            const { make, record } = await asked('receipt', at);
            await step(RECEIPT, record, 'book');
            const own = await w.entryOf(record);
            // Two entries have this amount; the one of the paper is chosen beforehand.
            const open = await w.openMatch(at);
            assert.deepEqual(open.chosen, [own]);
            assert.match(
              open.text,
              new RegExp(`in the books as entry ${own}\\. That is what`, 'u'),
            );
            assert.match(await w.matchEntries(at, [twin]), /there twice/u);
            assert.match(await w.matchEntries(at, [own]), MATCHED);
            // It stands in the books: it is not taken back over that.
            const early = await a.undo(make);
            assert.equal(early.offered, false);
            assert.match(
              early.text,
              /What was made is in the books\. If its entry is matched, undo that match/u,
              early.text.slice(-900),
            );
            assert.equal((await a.makes(at)).length, 1);
            await w.unmatch(at);
            await step(RECEIPT, record, 'turn_back');
            // BATCH-296: the receipt goes too, so that it is no cost again.
            assert.match(
              (await a.undo(make)).text,
              /The record is removed; its history stays/u,
            );
            await undone(make);
            assert.equal(await stands('Is the booking'), 'Missing');
            assert.match(await w.matchEntries(at, [twin]), MATCHED);
          },
        );

        await t.test(
          'a rule does not book a line whose paper posts, and says why before the yes',
          async () => {
            const at = await line(-2200, 'By a rule');
            const { make } = await asked('receipt', at);
            const typed = {
              rule: `${NS}:rowrule.custom_something_else`,
              day: day(6),
              'parts.0.to': '6000',
              'parts.0.how': 'rest',
            };
            const was = await w.entries();
            const seen = await a.book(at, typed);
            assert.equal(seen.offered, false);
            assert.match(
              seen.text,
              /A paper is on this line, and records of its type go into the books themselves/u,
              seen.text.slice(-1500),
            );
            assert.equal(await w.entries(), was);
            await undone(make);
            const free = await a.book(at, typed);
            assert.ok(free.offered, free.text.slice(-1500));
            assert.match(await free.yes(), /It is made and booked/u);
            assert.equal(await w.entries(), was + 1);
          },
        );

        await t.test(
          'what was only asked for, twice with words alike, is no way of booking: no rule is offered',
          async () => {
            for (const words of ['Harbour cafe 11', 'Harbour cafe 12']) {
              const at = await line(-1850, words);
              const said = await (await a.slip(at, { day: day(6) })).yes();
              assert.match(said, /It is made\. Nothing is booked/u);
              assert.doesNotMatch(said, /Make this a rule/u, words);
            }
          },
        );

        await t.test(
          'an amount in another currency is not written into a field that is always in one',
          async () => {
            const [usd] = await w.asOwner<{ id: string }>(
              `WITH i AS (INSERT INTO platform.bank_imports (tenant_id,environment_id,company_id,import_id,account_id,currency_code,way,file_name,file_sha256,
                   first_day,last_day,whole,lines_came,lines_here,principal_id,invocation_id)
                 SELECT p.tenant_id,p.environment_id,$1,gen_random_uuid(),$2,'USD','file','usd.csv',repeat('b',64),$3::date,$3::date,false,1,0,gen_random_uuid(),gen_random_uuid()
                   FROM platform.active_release_pointers p WHERE p.release_id=$4 RETURNING *)
               INSERT INTO platform.bank_lines (tenant_id,environment_id,company_id,account_id,currency_code,import_id,place,day,amount,words)
                 SELECT i.tenant_id,i.environment_id,i.company_id,i.account_id,'USD',i.import_id,1,$3::date,-9640,'In dollars' FROM i RETURNING line_id AS id`,
              [
                COMPANY,
                w.accounts.get(`${COMPANY} ${CARD}`),
                day(6),
                w.releaseId,
              ],
            );
            const seen = await a.slip(usd!.id, { day: day(6) });
            assert.equal(seen.offered, false);
            assert.match(
              seen.text,
              /always in CAD, and this row is in USD/u,
              seen.text.slice(-1200),
            );
          },
        );

        await t.test(
          'a statement is taken back: a paper put on by hand goes along, one that was asked for holds it',
          async () => {
            await w.account('2320', 'other_current_liability', 'Second card');
            await w.takesLines(on, '2320');
            const file = (nuts: string, closing: string) =>
              w.bringIn(
                on,
                '2320',
                [`${day(3)},Bolts,12.40,`, `${day(4)},Nuts,${nuts},`],
                { opening: '0', closing },
              );
            await file('3.00', '15.40');
            const slip = await w.slip('Bolts', day(3), '12.4');
            const [bolts, nuts] = [
              await w.lineOf('Bolts'),
              await w.lineOf('Nuts'),
            ];
            await w.agreed(w.press(SLIP, 'tieToLine', slip), { line: bolts });
            const { make } = await asked('slip', nuts);
            const held = await w.takeBack('2320');
            assert.match(
              held.text,
              /1 lines of this statement hold it\. Something was made of 1 of them, such as a paper that was asked for/u,
              held.text.slice(-1200),
            );
            assert.match(
              held.text,
              /The 1 papers that were put on lines by hand hold nothing back/u,
            );
            assert.equal(await stands('Nuts'), 'Asked for, no file yet');
            await undone(make);
            const back = await w.takeBack('2320');
            assert.match(back.text, /1 papers are on these lines/u);
            assert.match(await back.yes(), /2 lines were taken back/u);
            await file('3.50', '15.90');
            assert.equal(await stands('Bolts'), 'Asked for, no file yet');
            assert.equal(await stands('Nuts'), 'Missing');
          },
        );

        await t.test(
          '500 lines with 500 posted papers are matched in one press',
          async (s) => {
            const many = 500;
            const rows = Array.from(
              { length: many },
              (_, n) => [day(8), -(10_000 + n), `Many ${String(n)}`] as const,
            );
            const ids = await w.lines(CARD, rows);
            const first = await paper(RECEIPT, 'Many', '1', false);
            const { name } = w.table(`${NS}:entity.${RECEIPT}`);
            const [{ columns }] = (await w.asOwner<{ columns: string }>(
              `SELECT string_agg(quote_ident(attname), ',') AS columns FROM pg_attribute
                WHERE attrelid=$1::regclass AND attnum > 0 AND NOT attisdropped AND attgenerated='' AND attname<>'record_id'`,
              [name],
            )) as [{ columns: string }];
            const records = (
              await w.asOwner<{ id: string }>(
                `INSERT INTO ${name} (record_id,${columns}) SELECT gen_random_uuid(),${columns}
                   FROM ${name} r, generate_series(1,$2::int) WHERE r.record_id=$1 RETURNING record_id AS id`,
                [first, many],
              )
            ).map(({ id }) => id);
            for (const [n, record] of records.entries())
              await w.f.write(
                COMPANY,
                day(8),
                [
                  ['6000', 'D', 10_000 + n],
                  [CARD, 'C', 10_000 + n],
                ],
                'CAD',
                { type: `${NS}:entity.${RECEIPT}`, record },
              );
            await w.asOwner(
              `INSERT INTO platform.bank_line_papers (tenant_id,environment_id,company_id,line_id,entity_id,record_id,added_by,added_key)
                 SELECT p.tenant_id,p.environment_id,$1,x.line,$2,x.record,gen_random_uuid(),gen_random_uuid()
                   FROM platform.active_release_pointers p, unnest($3::uuid[],$4::uuid[]) x(line,record) WHERE p.release_id=$5`,
              [COMPANY, `${NS}:entity.${RECEIPT}`, ids, records, w.releaseId],
            );
            for (const table of [
              'bank_lines',
              'bank_line_papers',
              'ledger_entries',
              'ledger_lines',
            ])
              await w.asOwner(`ANALYZE platform.${table}`);
            const press = (wall: boolean) =>
              w.timedMatch(CARD, ids, records, wall);
            const [without, whole] = [await press(false), await press(true)];
            s.diagnostic(
              `500 lines with 500 posted papers: ${String(Math.round(whole.took))} ms, without the wall ${String(Math.round(without.took))} ms`,
            );
            // A busy machine is slower at both, so the wall is held beside the rest.
            assert.ok(
              whole.took - without.took < Math.max(5000, without.took / 2),
              String(whole.took - without.took),
            );
            // BATCH-296: of each entry its own lines, never the books of the company.
            assert.ok(
              whole.looked < 20 * ids.length,
              `${String(whole.looked)} lines of the books were looked at`,
            );
          },
        );
      },
      {},
      ASKING,
      parts.last,
    );
  },
);
