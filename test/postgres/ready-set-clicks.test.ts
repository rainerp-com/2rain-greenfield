// postgres-suite: postgres-875 (estimate 60 s)
/**
 * BOOKS-START-1 on PostgreSQL: "Open the berth yard", a ready-made set a company
 * made itself over a record type no line of the program knows. It is offered,
 * filled in on one day and gone on with later, read whole, agreed to once, done
 * step by step, cut off, gone on with, and taken back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import {
  berthType,
  MORE,
  MORE_ID,
  YARD,
  YARD_ID,
} from '../helpers/ready-set-design.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

const saved = (set: unknown) => ({ kind: 'declareReadySet', show: true, set });
const DAY = '2026-01-01';

test(
  'a made-up set asks, is kept, acts once and is taken back',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks(
      'ready-set',
      [berthType, saved(YARD), saved(MORE)],
      async (w) => {
        const s = await readySetWorld(w);
        const yard = s.at(YARD_ID);

        await t.test('it is offered in the words of the set', async () => {
          const today = await s.today();
          assert.match(today.text, /This yard has no berths yet\. Open it\?/u);
          assert.match(today.text, /Ready-made sets \(2\)/u);
        });

        await t.test(
          'half filled in, it is kept for the next day',
          async () => {
            const first = await yard.open();
            assert.equal(first.status, 200, first.text.slice(0, 600));
            const half = await yard.save(first, { name: 'Quiet water' });
            assert.match(half.text, /began this on/u);
            const later = await s.at(YARD_ID, NEW_YARD, 'buyer').open();
            assert.match(later.html, /value="Quiet water"/u);
            // An old page saves over nothing.
            const stale = await yard.save(first, { name: 'Loud water' });
            assert.equal(stale.status, 409);
            assert.match(stale.text, /Somebody went on with this/u);
            assert.match((await yard.open()).html, /value="Quiet water"/u);
            assert.match((await s.today()).text, /begun and is not done yet/u);
          },
        );

        await t.test('all it does is read before the one yes', async () => {
          const now = await yard.open();
          const missing = await yard.save(
            now,
            { 'accounts.0.code': '1010', 'accounts.0.name': 'Bank' },
            'review',
          );
          assert.equal(missing.status, 422);
          assert.match(missing.text, /Fill in “First day”/u);
          assert.doesNotMatch(missing.html, /Yes, do all of this/u);
          const review = await yard.save(
            await yard.open(),
            {
              day: DAY,
              'accounts.1.code': '1020',
              'accounts.1.name': 'Savings',
              'accounts.2.code': '1030',
              'accounts.2.name': 'Till',
            },
            'review',
          );
          assert.equal(review.status, 200, review.text.slice(0, 900));
          assert.match(review.text, /Bank.*Savings.*Till/su);
          assert.match(
            review.text,
            /Taken back by “Set the first day of the books \(books start\)”, until something is booked/u,
          );
          assert.match(review.text, /and only when “First day” goes/u);
          // The rehearsal left nothing.
          assert.deepEqual(await s.accounts(), []);
          assert.equal(await s.firstDay(), null);
          // Unticked, it is not done.
          const { 'do:accounts:putAccount.2': _till, ...without } =
            review.form('yes');
          void _till;
          const again = await yard.press({ ...without, setThen: 'review' });
          assert.match(again.text, /Account \(Left out\)/u);
          // A yes to something else than was read does nothing.
          const other = await yard.press({ ...without, setThen: 'yes' });
          assert.equal(other.status, 409, other.text.slice(0, 500));
          assert.deepEqual(await s.accounts(), []);

          const back = await s.cutAt('1020');
          const cut = await yard.yes(again);
          assert.match(cut.text, /not known yet/u, cut.text.slice(0, 600));
          assert.deepEqual(await s.accounts(), ['1010 Bank']);
          assert.equal(await s.firstDay(), DAY);
          await back();
        });

        await t.test('it goes on where it was cut off, once', async () => {
          const now = await yard.open();
          assert.match(now.text, /Step 3 of 3: Account/u);
          // Whoever only looks presses first; it goes on by itself after a yes.
          assert.doesNotMatch(now.html, /data-step-go-on/u);
          const [one, two] = await Promise.all([
            yard.press(now.form('goOn')),
            yard.press(now.form('goOn')),
          ]);
          for (const each of [one, two])
            assert.match(
              each.text,
              /All of it is done/u,
              each.text.slice(0, 700),
            );
          assert.deepEqual(await s.accounts(), ['1010 Bank', '1020 Savings']);
          const entries = await w.asOwner<{ n: number }>(
            "SELECT count(*)::int AS n FROM platform.semantic_operation_receipts WHERE action_id LIKE '%bookkeeping_account_put'",
          );
          assert.equal(entries[0]!.n, 2);
          assert.doesNotMatch((await s.today()).text, /Open the berth yard/u);
        });

        await t.test('what has to stay is said, and stays', async () => {
          const now = await yard.open();
          const goes = await yard.press(now.form('reviewBack'));
          assert.equal(goes.status, 200, goes.text.slice(0, 700));
          assert.doesNotMatch(goes.text, /Stays/u);
          // The first entry of the company itself: from now on it all stays.
          await s.entry('1010', '1020');
          const back = await yard.press(now.form('reviewBack'));
          assert.equal(back.status, 422);
          assert.match(back.text, /already hold an entry/u);
          assert.match(back.text, /“First day” stays and needs it/u);
          assert.match(back.text, /Nothing of this can be taken back/u);
          assert.deepEqual(await s.accounts(), ['1010 Bank', '1020 Savings']);
        });

        await t.test('a refusal is known before the yes', async () => {
          const more = s.at(MORE_ID);
          const review = await more.save(
            await more.open(),
            {
              'accounts.0.code': '1040',
              'accounts.0.name': 'Card',
              'accounts.1.code': '1010',
              'accounts.1.name': 'Bank again',
            },
            'review',
          );
          assert.equal(review.status, 422, review.text.slice(0, 700));
          assert.match(review.text, /There is no yes to this yet/u);
          assert.doesNotMatch(review.text, /ledger\.[a-zA-Z]/u);
          assert.deepEqual(await s.accounts(), ['1010 Bank', '1020 Savings']);
          const { 'do:accounts:putAccount.1': _again, ...without } =
            review.form('yes');
          void _again;
          const read = await more.press({ ...without, setThen: 'review' });
          assert.equal(read.status, 200, read.text.slice(0, 700));
          assert.match(
            read.text,
            /Taken back by “Add or change an account \(put account\)”, unless it is in use by then/u,
          );
          const changed = await more.press({
            ...read.form('edit'),
          });
          const both = await more.save(
            await more.open(),
            { 'accounts.1.code': '1050', 'accounts.1.name': 'Box' },
            'review',
          );
          assert.match(changed.html, /value="1040"/u);
          const done = await more.yes(both);
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 700),
          );
          assert.deepEqual(await s.accounts(), [
            '1010 Bank',
            '1020 Savings',
            '1040 Card',
            '1050 Box',
          ]);
          // Once: the same yes again finds that it was given.
          assert.match(
            (await more.yes(both)).text,
            /Somebody went on with this/u,
          );
        });

        await t.test(
          'taken back, but not what somebody changed since',
          async () => {
            const more = s.at(MORE_ID);
            await w.asOwner(
              "UPDATE platform.ledger_accounts SET label='Strongbox' WHERE company_id=$1 AND account_code='1050'",
              [NEW_YARD],
            );
            const review = await more.press(
              (await more.open()).form('reviewBack'),
            );
            assert.equal(review.status, 200, review.text.slice(0, 900));
            assert.match(review.text, /Account \(Stays\)/u);
            const done = await more.yesBack(review);
            assert.match(
              done.text,
              /It was taken back/u,
              done.text.slice(0, 700),
            );
            assert.deepEqual(await s.accounts(), [
              '1010 Bank',
              '1020 Savings',
              '1040 Card off',
              '1050 Strongbox',
            ]);
            // It may begin again, from nothing.
            const fresh = await more.open();
            assert.doesNotMatch(fresh.text, /began this/u);
            assert.doesNotMatch(fresh.html, /value="1040"/u);
          },
        );

        await t.test(
          'begun again, what was switched off is switched on',
          async () => {
            const more = s.at(MORE_ID);
            const review = await more.save(
              await more.open(),
              {
                'accounts.0.code': '1040',
                'accounts.0.name': 'Card',
                'accounts.1.code': '1060',
                'accounts.1.name': 'Chest',
                'accounts.2.code': '1070',
                'accounts.2.name': 'Jar',
              },
              'review',
            );
            assert.equal(review.status, 200, review.text.slice(0, 900));
            const heal = await s.cutAt('1070');
            assert.match((await more.yes(review)).text, /not known yet/u);
            await heal();
            // Somebody makes that very account while it waits.
            await w.asOwner(
              "SELECT north_star_internal.ledger_put_account($1,gen_random_uuid(),'1070','northstar.ledger:role.cash','By hand',true)",
              [NEW_YARD],
            );
            const stopped = await more.press((await more.open()).form('goOn'));
            assert.match(stopped.text, /It stopped here/u);
            assert.match(stopped.text, /Step 3 of 3/u);
            assert.doesNotMatch(stopped.text, /ledger\.[a-zA-Z]/u);
            // What is left is changed, and agreed to by itself.
            const edit = await more.press(stopped.form('edit'));
            const read = await more.press({
              ...edit.form('review'),
              'ask:accounts.2.code': '1080',
            });
            assert.equal(read.status, 200, read.text.slice(0, 900));
            const done = await more.yes(read);
            assert.match(
              done.text,
              /All of it is done/u,
              done.text.slice(0, 700),
            );
            assert.deepEqual((await s.accounts()).slice(2), [
              '1040 Card',
              '1050 Strongbox',
              '1060 Chest',
              '1070 By hand',
              '1080 Jar',
            ]);
          },
        );

        await t.test('a taking back that is cut off is put back', async () => {
          const more = s.at(MORE_ID);
          const review = await more.press(
            (await more.open()).form('reviewBack'),
          );
          const heal = await s.cutAt('1060', 'back');
          assert.match((await more.yesBack(review)).text, /not known yet/u);
          await heal();
          assert.match(
            (await s.accounts()).join(),
            /1060 Chest,.*1080 Jar off/u,
          );
          // What an act says is not what was agreed to: it stops and shows both.
          const company = w.table('northstar.app:entity.legal_entity');
          await w.pool.query(
            `UPDATE ${company.name} SET ${company.column('northstar.app:field.legal_entity_code')}='STILL' WHERE record_id=$1`,
            [NEW_YARD],
          );
          const other = await more.press((await more.open()).form('goOn'));
          assert.match(
            other.text,
            /not what was agreed to any more\. Agreed: Company: QUIET;.*Now: Company: STILL;/su,
          );
          assert.match((await s.accounts()).join(), /1060 Chest,/u);
          const half = await more.open();
          assert.match(half.text, /Being taken back\. Step 2 of 3/u);
          const again = await more.press(half.form('review'));
          assert.equal(again.status, 200, again.text.slice(0, 900));
          const done = await more.yes(again);
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 700),
          );
          assert.doesNotMatch((await s.accounts()).join(), / off/u);
        });

        await t.test(
          'a row that is done and then changed says that this does nothing',
          async () => {
            const more = s.at(MORE_ID);
            const edit = await more.press(
              (await more.open()).form('reviewBack'),
            );
            assert.equal(edit.status, 200);
            const read = await more.press({
              setStage: 'review',
              setRevision: edit.form('yesBack').setRevision!,
              'ask:accounts.0.code': '1040',
              'ask:accounts.0.name': 'Another card',
              'ask:accounts.1.code': '1060',
              'ask:accounts.1.name': 'Chest',
              'ask:accounts.3.code': '1090',
              'ask:accounts.3.name': 'Purse',
            });
            assert.equal(read.status, 200, read.text.slice(0, 900));
            assert.equal(
              read.text.match(/changed in its answers since does nothing/gu)
                ?.length,
              1,
            );
            assert.match(
              read.text,
              /Account \(Done\) This is done, as it stands here/u,
            );
          },
        );

        await t.test(
          'once all is done it can be done once more, unless an act is done once',
          async () => {
            const more = s.at(MORE_ID);
            const done = await more.open();
            assert.match(done.text, /All of it is done/u);
            const [first, second] = [
              await more.press(done.form('again')),
              await more.press(done.form('again')),
            ];
            assert.match(first.text, /began this/u);
            assert.doesNotMatch(first.html, /value="1040"/u);
            assert.match(second.text, /Somebody went on with this/u);
            const review = await more.save(
              await more.open(),
              { 'accounts.0.code': '1095', 'accounts.0.name': 'Purse' },
              'review',
            );
            assert.equal(review.status, 200, review.text.slice(0, 900));
            const over = await more.yes(review);
            assert.match(over.text, /All of it is done/u);
            // What was done the first time stays, and goes no more with this one.
            const back = await more.press(over.form('reviewBack'));
            assert.doesNotMatch(back.text, /1040|1060/u);
            assert.match(
              (await s.accounts()).join(),
              /1040 Card,.*1060 Chest,.*1095 Purse/u,
            );
            const start = await yard.open();
            assert.match(
              start.text,
              /done once for a company, because of “Set the first day of the books \(books start\)”/u,
            );
            assert.throws(() => start.form('again'), /no form for again/u);
            const forced = await yard.press({
              setStage: 'again',
              setRevision: start.form('reviewBack').setRevision!,
            });
            assert.match(forced.text, /done once for a company/u);
            assert.match((await yard.open()).text, /All of it is done/u);
          },
        );

        await t.test(
          'an old page changes nothing of a newer run, and that one can be put away',
          async () => {
            const more = s.at(MORE_ID);
            const done = await more.open();
            const old = done.form('again');
            let page = await more.press(old);
            // As often as the run before it was kept.
            for (let at = 1; at < Number(old.setRevision); at += 1)
              page = await more.save(page, {
                'accounts.0.code': '1097',
                'accounts.0.name': `Hook ${String(at)}`,
              });
            assert.match(page.html, /value="1097"/u);
            assert.match(
              (await more.press(old)).text,
              /Somebody went on with this/u,
            );
            const now = await more.open();
            assert.match(now.html, /value="1097"/u);
            // Nothing of it was done: it goes, and the one before is there.
            const accounts = await s.accounts();
            assert.match((await s.today()).text, /begun and is not done yet/u);
            const before = await more.press(now.form('putAway'));
            assert.match(before.text, /All of it is done/u);
            assert.doesNotMatch(
              (await s.today()).text,
              /begun and is not done yet/u,
            );
            assert.deepEqual(await s.accounts(), accounts);
            assert.match(
              (await more.press(before.form('reviewBack'))).text,
              /1095/u,
            );
            // What is done is not put away, also not by a form nobody was shown.
            assert.throws(() => before.form('putAway'), /no form for putAway/u);
            const forced = await more.press({ ...old, setStage: 'putAway' });
            assert.match(forced.text, /Somebody went on with this/u);
            assert.match((await more.open()).text, /All of it is done/u);
          },
        );

        await t.test(
          'an answer that never came is said, and the page knows',
          async () => {
            const more = s.at(MORE_ID, COMPANY);
            const typed = {
              'accounts.0.code': '1710',
              'accounts.0.name': 'Jar',
            };
            const first = await more.open();
            const kept = await s.lostAfter({ kept: 'open' }, () =>
              more.save(first, typed),
            );
            assert.equal(kept.status, 409);
            assert.match(kept.text, /not known yet whether this was kept/u);
            const now = await more.open();
            assert.match(now.html, /value="1710"/u);
            const review = await more.save(now, typed, 'review');
            const yes = await s.lostAfter({ kept: 'agreed' }, () =>
              more.yes(review),
            );
            assert.match(yes.text, /not known yet whether your yes was kept/u);
            const over = await more.press((await more.open()).form('goOn'));
            assert.match(over.text, /All of it is done/u);
          },
        );

        await t.test(
          'another company sees and gets nothing of it',
          async () => {
            const there = await s.at(YARD_ID, COMPANY).open();
            assert.equal(there.status, 200);
            assert.doesNotMatch(there.text, /began this/u);
            assert.doesNotMatch(there.html, /Quiet water/u);
            assert.equal(
              (await s.accounts(COMPANY)).some((one) =>
                /Savings|Card/u.test(one),
              ),
              false,
            );
          },
        );
      },
    );
  },
);
