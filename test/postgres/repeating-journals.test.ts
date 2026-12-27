// postgres-suite: postgres-289 (estimate 110 s)
/**
 * BOOKS-MONTH-1, part 1 on PostgreSQL: rent of 2,000.00 on the first of each
 * month. A draft for each month whose day has come, once; a change and a stop
 * from a month on; a closed month named and not made; and nobody else's books.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { monthWords } from '../../apps/web/src/monthly-books.js';
import {
  DRAFT,
  firstOf,
  NS,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { repeatMonthsOf, repeatsWithList } from '../helpers/repeat-months.js';

const month = (n: number) => firstOf(n).slice(0, 7);
const RENT = [
  ['6000', 'D', '2000'],
  ['1010', 'C', '2000'],
] as const;

test(
  'BOOKS-MONTH-1: a journal that repeats is made once for each month, and only when its day has come',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'repeating-journals',
      repeatsWithList(),
      async (w) => {
        const months = repeatMonthsOf(w);
        const page = w.listUrl('bookkeeping_draft', { books: 'repeat' });
        const rent = await w.journal(firstOf(-4), 'Rent', RENT);
        const setUp = w.listUrl('bookkeeping_draft', {
          books: 'repeat',
          journal: rent,
        });
        const days = async (memo = 'Rent') =>
          (await w.drafts(memo)).map((d) => [d.day, d.state, ...d.lines]);
        const typedRent = [firstOf(-4), 'draft', '6000 D 2000', '1010 C 2000'];
        const draft = (n: number, amount = '2000') => [
          firstOf(n),
          'draft',
          `6000 D ${amount}`,
          `1010 C ${amount}`,
        ];
        let repeatId = '';

        await t.test('it is set up from a journal, in words', async () => {
          const list = await w.visit(w.listUrl('bookkeeping_draft'));
          assert.match(list.text, /Journals that repeat/u);
          const record = await w.visit(w.recordUrl('bookkeeping_draft', rent));
          assert.match(record.text, /Repeat this journal/u);
          const form = await w.visit(setUp);
          assert.equal(form.status, 200, form.text.slice(0, 400));
          assert.equal(form.fields.repeatFrom, month(-3));
          assert.equal(form.fields.repeatDay, '1');
          // Debit and credit must stay the same.
          const uneven = await w.visit(setUp, {
            ...form.fields,
            repeatUntil: month(6),
            repeatAmount_0: '2000.01',
            booksStep: 'setUp',
          });
          assert.equal(uneven.status, 422);
          assert.match(uneven.text, /CAD 2,000\.01 against CAD 2,000\.00/u);
          const done = await w.visit(setUp, {
            ...form.fields,
            repeatUntil: month(6),
            booksStep: 'setUp',
          });
          assert.equal(done.status, 200, done.text.slice(0, 600));
          assert.match(done.text, /on day 1 of each month: CAD 2,000\.00\./u);
          assert.match(done.text, new RegExp(`Next on ${firstOf(1)}`, 'u'));
          repeatId = form.fields.repeatKey!;
          // The same form sent twice is one set-up.
          await w.visit(setUp, {
            ...form.fields,
            repeatUntil: month(6),
            booksStep: 'setUp',
          });
          const { rows } = await w.pool.query(
            'SELECT version FROM platform.ledger_journal_repeats',
          );
          assert.equal(rows.length, 1);
          // Looking makes nothing.
          assert.deepEqual(await days(), [typedRent]);
        });

        await t.test(
          'a closed month is named and not made; the others are, once, by two people at one moment',
          async () => {
            await w.closeThrough(
              new Date(Date.parse(firstOf(-2)) - 86_400_000)
                .toISOString()
                .slice(0, 10),
            );
            const before = await w.visit(page);
            const [closed, ...others] = await months('Not possible now');
            assert.deepEqual(
              [closed?.name, closed?.amount, closed?.state, others.length],
              ['Rent', '2,000.00 CAD', 'Its month is closed', 0],
            );
            assert.match(closed!.note!, /^The books are closed through/u);
            assert.equal((await months('Ready now')).length, 3);
            const due = Object.keys(before.fields)
              .filter((name) => name.startsWith('month_'))
              .sort();
            assert.deepEqual(
              due,
              [-2, -1, 0].map((n) => `month_${repeatId}_${firstOf(n)}`),
            );
            const press = { ...before.fields, booksStep: 'make' };
            const both = await Promise.all([
              w.visit(page, press),
              w.visit(page, press),
            ]);
            const said = both.map((p) => p.text).join(' ');
            assert.equal(
              [...said.matchAll(/: the draft is made\./gu)].length,
              3,
            );
            assert.equal(
              [...said.matchAll(/this month was made before\./gu)].length,
              3,
              'the second person was not told of the first one’s drafts',
            );
            assert.deepEqual(await days(), [
              typedRent,
              draft(-2),
              draft(-1),
              draft(0),
            ]);
            // Pressed again by hand with a month that is closed or still to come.
            for (const [n, why] of [
              [-3, /is closed: the books are closed through/u],
              [1, /Its day has not come yet/u],
            ] as const) {
              const refused = await w.visit(page, {
                [`month_${repeatId}_${firstOf(n)}`]: '1',
                booksStep: 'make',
              });
              assert.equal(
                refused.status,
                422,
                n < 0
                  ? 'a closed month was made'
                  : 'a month still to come was made',
              );
              assert.match(refused.text, why);
            }
            assert.equal(
              (await days()).length,
              4,
              'a refused month left a draft',
            );
          },
        );

        await t.test(
          'without one list, each in turn, no other month',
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
            });
            assert.deepEqual(asked, ['northstar.repeats:source.months']);
          },
        );

        await t.test('a reopened month stands ready again', async () => {
          await w.closeThrough(null);
          const again = await w.visit(page);
          assert.ok(
            `month_${repeatId}_${firstOf(-3)}` in again.fields,
            'a reopened month does not stand ready',
          );
          await w.visit(page, { ...again.fields, booksStep: 'make' });
          assert.deepEqual((await days()).slice(0, 2), [typedRent, draft(-3)]);
          assert.match((await w.visit(page)).text, /No month is due/u);
        });

        await t.test(
          'a draft of it is posted by a person like any other',
          async () => {
            const [made] = (await w.drafts('Rent')).filter(
              (d) => d.day === firstOf(0),
            );
            const ready = await w.world.invoke('bookkeeping_draft_ready', {
              recordId: made!.id,
              expectedRevision: 1,
            });
            assert.equal(ready.outcome, 'succeeded', JSON.stringify(ready));
            assert.equal(
              (await w.drafts('Rent')).find((d) => d.id === made!.id)!.state,
              'ready',
            );
            const { rows } = await w.pool.query(
              'SELECT 1 FROM platform.ledger_entries',
            );
            assert.equal(rows.length, 0, 'something was posted without a yes');
          },
        );

        const phone = await w.journal(firstOf(-3), 'Phone', [
          ['6000', 'D', '80'],
          ['1010', 'C', '80'],
        ]);
        await t.test('change and stop count from a month on', async () => {
          const at = w.listUrl('bookkeeping_draft', {
            books: 'repeat',
            journal: phone,
          });
          const form = await w.visit(at);
          const id = form.fields.repeatKey!;
          await w.visit(at, {
            ...form.fields,
            repeatFrom: month(-3),
            repeatUntil: month(9),
            booksStep: 'setUp',
          });
          const change = w.listUrl('bookkeeping_draft', {
            books: 'repeat',
            change: id,
          });
          // The first month is made; a change may not speak for it any more.
          await w.visit(page, {
            [`month_${id}_${firstOf(-3)}`]: '1',
            booksStep: 'make',
          });
          const opened = await w.visit(change);
          assert.equal(opened.fields.repeatFrom, month(-2));
          const dearer = {
            ...opened.fields,
            repeatAmount_0: '95.50',
            repeatAmount_1: '95.50',
            booksStep: 'change',
          };
          const late = await w.visit(change, {
            ...dearer,
            repeatFrom: month(-3),
          });
          assert.equal(late.status, 422, 'a month that is made was changed');
          assert.match(late.text, /is made already, and what was made stays/u);
          const changed = await w.visit(change, {
            ...dearer,
            repeatFrom: month(-1),
          });
          assert.match(changed.text, /Changed from .*: CAD 95\.50\./u);
          // Somebody who still has the old page is told, and changes nothing.
          const old = await w.visit(change, {
            ...dearer,
            repeatFrom: month(0),
          });
          assert.equal(old.status, 422);
          assert.match(old.text, /Somebody changed it since you looked/u);
          // A press from before the change makes nothing with the old figures.
          const stale = await w.visit(page, {
            [`month_${id}_${firstOf(-1)}`]: '1',
            booksStep: 'make',
          });
          assert.match(
            stale.text,
            /Somebody changed it since you looked/u,
            'a press made a month with figures nobody read',
          );
          const stop = await w.visit(change, {
            repeatVersion: '2',
            stopFrom: month(0),
            booksStep: 'stop',
          });
          assert.match(stop.text, /Stopped from/u);
          const now = await w.visit(page);
          await w.visit(page, { ...now.fields, booksStep: 'make' });
          const lines = (amount: string) => [
            `6000 D ${amount}`,
            `1010 C ${amount}`,
          ];
          assert.deepEqual(await days('Phone'), [
            [firstOf(-3), 'draft', ...lines('80')],
            [firstOf(-3), 'draft', ...lines('80')],
            [firstOf(-2), 'draft', ...lines('80')],
            [firstOf(-1), 'draft', ...lines('95.5')],
          ]);
          assert.match(
            (await w.visit(page)).text,
            /No month comes after these/u,
          );
        });

        const lease = await w.journal(firstOf(-1), 'Lease', RENT);
        const leaseAt = w.listUrl('bookkeeping_draft', {
          books: 'repeat',
          journal: lease,
        });
        let leaseId = '';
        await t.test(
          'a change before a stop says month by month what it undoes, and waits for a second yes',
          async () => {
            const form = await w.visit(leaseAt);
            leaseId = form.fields.repeatKey!;
            await w.visit(leaseAt, {
              ...form.fields,
              repeatFrom: month(1),
              repeatUntil: month(12),
              booksStep: 'setUp',
            });
            const change = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              change: leaseId,
            });
            const stopped = await w.visit(change, {
              repeatVersion: '1',
              stopFrom: month(6),
              booksStep: 'stop',
            });
            assert.match(
              stopped.text,
              new RegExp(`Stopped from ${monthWords(firstOf(6))} on`, 'u'),
            );
            const opened = await w.visit(change);
            assert.equal(opened.fields.repeatUntil, month(5));
            const dearer = {
              ...opened.fields,
              repeatFrom: month(4),
              repeatAmount_0: '2100',
              repeatAmount_1: '2100',
              booksStep: 'change',
            };
            const versions = async () =>
              Number(
                (
                  await w.pool.query<{ n: string }>(
                    'SELECT count(*) AS n FROM platform.ledger_journal_repeats WHERE repeat_id = $1',
                    [leaseId],
                  )
                ).rows[0]!.n,
              );
            const asked = await w.visit(change, {
              ...dearer,
              repeatUntil: month(12),
            });
            assert.equal(asked.status, 422, 'a stop was undone without a word');
            assert.match(asked.text, /This change starts it again/u);
            assert.equal(
              [
                ...asked.text.matchAll(
                  /stopped as it is set up, CAD 2,100\.00/gu,
                ),
              ].length,
              7,
            );
            assert.equal(await versions(), 2, 'it was changed before the yes');
            // The last month the form opened with leaves the stop alone.
            const kept = await w.visit(change, dearer);
            assert.equal(kept.status, 200, kept.text.slice(0, 400));
            assert.match(
              kept.text,
              new RegExp(
                `Changed from ${monthWords(firstOf(4))} to ${monthWords(firstOf(5))}, on day 1 of each month: CAD 2,100\\.00\\. Stopped from ${monthWords(firstOf(6))} on`,
                'u',
              ),
              'the page does not say what stands',
            );
            // And the yes, given: it repeats again, and no stop is claimed.
            const again = await w.visit(change, {
              ...(await w.visit(change)).fields,
              repeatFrom: month(6),
              repeatUntil: month(12),
              booksStep: 'change',
            });
            assert.equal(again.status, 422);
            const yes = await w.visit(change, {
              ...again.fields,
              booksStep: 'change',
            });
            assert.equal(yes.status, 200, yes.text.slice(0, 400));
            const now = /<section aria-label="Lease">[\s\S]*?<\/section>/u.exec(
              yes.html,
            )![0];
            assert.doesNotMatch(now, /Stopped/u);
            assert.match(
              now,
              new RegExp(`Changed from ${monthWords(firstOf(6))}`, 'u'),
            );
          },
        );

        await t.test(
          'a change that starts in the month of an agreed increase asks too',
          async () => {
            const shop = await w.journal(firstOf(-1), 'Shop', RENT);
            const at = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              journal: shop,
            });
            const form = await w.visit(at);
            await w.visit(at, {
              ...form.fields,
              repeatFrom: month(1),
              repeatUntil: month(12),
              booksStep: 'setUp',
            });
            const change = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              change: form.fields.repeatKey!,
            });
            const agreed = await w.visit(change, {
              ...(await w.visit(change)).fields,
              repeatFrom: month(9),
              repeatAmount_0: '2200',
              repeatAmount_1: '2200',
              booksStep: 'change',
            });
            assert.equal(agreed.status, 200, agreed.text.slice(0, 400));
            const opened = await w.visit(change);
            assert.equal(opened.fields.repeatAmount_0, '2000');
            const asked = await w.visit(change, {
              ...opened.fields,
              repeatFrom: month(9),
              repeatDay: '5',
              booksStep: 'change',
            });
            assert.equal(asked.status, 422, 'an increase was lost in silence');
            assert.equal(
              [
                ...asked.text.matchAll(
                  /CAD 2,200\.00 on 1 \w+ \d{4} as it is set up, CAD 2,000\.00 on 5 /gu,
                ),
              ].length,
              4,
            );
            assert.match((await w.visit(change)).text, /CAD 2,200\.00/u);
            // Somebody else agrees on 2,300.00 from April, before this one's yes.
            const theirs = await w.visit(change, {
              ...opened.fields,
              repeatFrom: month(4),
              repeatAmount_0: '2300',
              repeatAmount_1: '2300',
              booksStep: 'change',
            });
            await w.visit(change, { ...theirs.fields, booksStep: 'change' });
            const late = await w.visit(change, {
              ...asked.fields,
              booksStep: 'change',
            });
            assert.equal(late.status, 422);
            assert.match(late.text, /Somebody changed it since you looked/u);
            // The form that comes back still holds 2,000.00: it asks again.
            const next = await w.visit(change, {
              ...late.fields,
              booksStep: 'change',
            });
            assert.equal(
              next.status,
              422,
              'what somebody else agreed was lost in silence',
            );
            assert.equal(
              [
                ...next.text.matchAll(
                  /CAD 2,300\.00 on 1 [^,]* as it is set up/gu,
                ),
              ].length,
              4,
            );
          },
        );

        await t.test(
          'two people set the same journal up at one moment: the second is told',
          async () => {
            // Two calls of the database itself, with no page before them.
            const bare = await w.journal(firstOf(-1), 'Bare', RENT);
            const put = () =>
              w.app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=manager' } },
                (view) =>
                  w.app.runtime.repeatingJournals.put(view, COMPANY, {
                    repeatId: randomUUID(),
                    expected: 0,
                    source: bare,
                    from: firstOf(1),
                    until: firstOf(2),
                    day: 1,
                    journal: {
                      currency: 'CAD',
                      memo: 'Bare',
                      lines: [
                        { account: '6000', side: 'D', amount: '1' },
                        { account: '1010', side: 'C', amount: '1' },
                      ],
                    },
                  }),
              );
            const calls = await Promise.allSettled([put(), put()]);
            const refused = calls.filter((c) => c.status === 'rejected');
            assert.equal(
              refused.length,
              1,
              'one journal was set up twice at one moment',
            );
            assert.match(String(refused[0]!.reason), /ledger\.repeatTwice/u);
            const both = await w.journal(firstOf(-1), 'Both', RENT);
            const at = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              journal: both,
            });
            const forms = [await w.visit(at), await w.visit(at)];
            const pages = await Promise.all(
              forms.map((form) =>
                w.visit(at, {
                  ...form.fields,
                  repeatFrom: month(1),
                  repeatUntil: month(2),
                  booksStep: 'setUp',
                }),
              ),
            );
            assert.deepEqual(
              pages.map((p) => p.status).sort(),
              [200, 422],
              'one journal was set up twice at one moment',
            );
            const told = pages.find((p) => p.status === 422)!;
            assert.match(
              told.text,
              /This journal is set up to repeat already/u,
            );
            assert.match(told.text, /Yes, set up another one/u);
            assert.match(told.text, /Change or stop/u);
          },
        );

        await t.test(
          'one journal set up twice is named, and asks for its own yes',
          async () => {
            const form = await w.visit(leaseAt);
            assert.match(
              form.text,
              /This journal is set up to repeat already/u,
            );
            const second = {
              ...form.fields,
              repeatFrom: month(1),
              repeatUntil: month(2),
              booksStep: 'setUp',
            };
            const asked = await w.visit(leaseAt, second);
            assert.equal(asked.status, 422, 'one journal repeats twice');
            assert.match(asked.text, /a second draft for each month/u);
            const count = async () =>
              Number(
                (
                  await w.pool.query<{ n: string }>(
                    'SELECT count(*) AS n FROM platform.ledger_journal_repeats WHERE source_record_id = $1 AND version = 1',
                    [lease],
                  )
                ).rows[0]!.n,
              );
            assert.equal(await count(), 1);
            await w.visit(leaseAt, { ...second, repeatTwice: 'yes' });
            assert.equal(await count(), 2);
            // A draft that a repeat made is the same journal.
            const [made] = (await w.drafts('Rent')).filter(
              (d) => d.day === firstOf(-2),
            );
            const from = await w.visit(
              w.listUrl('bookkeeping_draft', {
                books: 'repeat',
                journal: made!.id,
              }),
            );
            assert.match(
              from.text,
              /This journal is set up to repeat already/u,
            );
          },
        );

        await t.test(
          'months before the books start are named and do not stand ready',
          async () => {
            const old = await w.journal(firstOf(-1), 'Old rent', RENT);
            const at = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              journal: old,
            });
            const form = await w.visit(at);
            await w.visit(at, {
              ...form.fields,
              repeatFrom: month(-40),
              repeatUntil: month(0),
              booksStep: 'setUp',
            });
            const shown = await w.visit(page);
            const early = (await months('Not possible now')).filter(
              ({ name, state }) =>
                name === 'Old rent' && state === 'Before the books start',
            );
            assert.equal(early.length, 32);
            for (const { note } of early)
              assert.match(
                note!,
                /^The books start on .*, so no journal is made/u,
              );
            const ready = Object.keys(shown.fields).filter((name) =>
              name.startsWith(`month_${form.fields.repeatKey!}`),
            );
            assert.equal(ready.length, 9);
          },
        );

        await t.test(
          'an archived draft is not made again, and the 31st is the last day of a shorter month',
          async () => {
            const [first] = (await w.drafts('Rent')).filter(
              (d) => d.day === firstOf(-1),
            );
            const lines = w.table(`${DRAFT}_line`);
            const { rows: held } = await w.pool.query<{ id: string }>(
              `SELECT record_id AS id FROM ${lines.name} WHERE ${lines.column(`${NS}:relation.bookkeeping_draft_line_draft`)} = $1`,
              [first!.id],
            );
            for (const { id } of held)
              assert.equal(
                (
                  await w.world.invoke('bookkeeping_draft_line_archive', {
                    recordId: id,
                    expectedRevision: 1,
                  })
                ).outcome,
                'succeeded',
              );
            const gone = await w.world.invoke('bookkeeping_draft_archive', {
              recordId: first!.id,
              expectedRevision: 1,
            });
            assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            assert.ok(
              !(
                `month_${repeatId}_${firstOf(-1)}` in
                (await w.visit(page)).fields
              ),
              'an archived draft stands ready again',
            );
            const said = (await w.visit(page)).text;
            assert.match(
              said.slice(said.indexOf(' Rent From')),
              new RegExp(
                `Made: ${[-3, -2, 0].map((n) => monthWords(firstOf(n))).join(' , ')} \\. Removed: ${monthWords(firstOf(-1))} \\. The draft was archived`,
                'u',
              ),
              'a month whose draft was archived reads as made',
            );
            const { rows } = await w
              .asOwner<{ day: string }>(
                `SELECT north_star_internal.ledger_repeat_day(m::date, 31)::text AS day
               FROM unnest(ARRAY['2027-02-01','2028-02-01','2027-04-01','2027-01-01']) m`,
              )
              .then((found) => ({ rows: found }));
            assert.deepEqual(
              rows.map((r) => r.day),
              ['2027-02-28', '2028-02-29', '2027-04-30', '2027-01-31'],
            );
          },
        );

        await t.test(
          'another company’s journals are neither shown nor made here',
          async () => {
            const other = randomUUID();
            const made = await w.world.invoke('legal_entity_create', {
              recordId: other,
              relations: {},
              values: {
                'northstar.app:field.legal_entity_code': 'SECOND',
                'northstar.app:field.legal_entity_name': 'Second company',
                'northstar.app:field.legal_entity_is_default': false,
                'northstar.app:field.legal_entity_status':
                  'northstar.app:option.legal_entity_status_active',
              },
            });
            assert.equal(made.outcome, 'succeeded');
            await w.openBooks(other);
            const there = w.listUrl(
              'bookkeeping_draft',
              { books: 'repeat' },
              other,
            );
            const shown = await w.visit(there);
            assert.match(shown.text, /Nothing repeats yet/u);
            // One that is ready here, and never made: only the company stops it.
            const water = await w.journal(firstOf(-1), 'Water', RENT);
            const at = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              journal: water,
            });
            const form = await w.visit(at);
            await w.visit(at, {
              ...form.fields,
              repeatUntil: month(3),
              booksStep: 'setUp',
            });
            const ready = `month_${form.fields.repeatKey!}_${firstOf(0)}`;
            assert.ok(ready in (await w.visit(page)).fields);
            const crossed = await w.visit(there, {
              [ready]: '1',
              booksStep: 'make',
            });
            assert.equal(
              crossed.status,
              422,
              'a journal of one company was made in another',
            );
            assert.equal((await w.drafts('Water', other)).length, 0);
          },
        );

        await t.test('without the right to make a draft', async () => {
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
            WHERE tenant_id = $1 AND permission_id = 'northstar.app:permission.bookkeeping_draft_create' AND revoked_at IS NULL`,
            [w.tenantId],
          );
          await w.pool.query(
            'UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1',
            [w.tenantId],
          );
          // The database asks too, whatever a page let through.
          await assert.rejects(
            w.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                w.app.runtime.repeatingJournals.put(view, COMPANY, {
                  repeatId: randomUUID(),
                  expected: 0,
                  source: rent,
                  from: firstOf(1),
                  until: firstOf(2),
                  day: 1,
                  journal: {
                    currency: 'CAD',
                    memo: 'Rent',
                    lines: [
                      { account: '6000', side: 'D', amount: '1' },
                      { account: '1010', side: 'C', amount: '1' },
                    ],
                  },
                }),
            ),
            /ledger\.unavailable/u,
            'a journal was set to repeat without the right to make one',
          );
          const shown = await w.visit(page);
          assert.equal(shown.status, 200, shown.text.slice(0, 300));
          assert.match(shown.text, /You may read this page but not make/u);
          assert.equal(
            (
              await w.visit(page, {
                [`month_${repeatId}_${firstOf(0)}`]: '1',
                booksStep: 'make',
              })
            ).status,
            403,
          );
        });
      },
    );
  },
);
