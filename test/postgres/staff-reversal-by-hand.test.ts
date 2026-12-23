// postgres-suite: postgres-173 (estimate 50 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { staffBooksForm } from '../helpers/staff-books-form.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  ownerHolds,
  planningSession,
} from '../helpers/staff-planning-session.js';
import {
  CLOSE_BOOKS,
  JOURNAL_POST,
  reversingJournalInitial,
  reversingJournals,
} from '../helpers/staff-reversing-journal.js';

const JOURNAL_RIGHT = {
  permissionId: 'northstar.ledger:permission.journal_post',
  resourceId: 'northstar.ledger:capability.journal',
};

// SIGNIN-CARE-1: in the deployed sign-in no worker reverses a journal, so its
// month could never be closed. The refusal names the journal; a person who may
// post it opens it there, reads the exact mirror and confirms it, once. Every
// step below is a page of the signed-in ERP or a press of one.
test('a journal that was to be reversed is reversed by hand, once, and the month closes', async (t) => {
  // A review is held by the server that drew it: one server per session, as a
  // deployment's load balancer keeps it. The books Task helper checks both.
  let sticky = false;
  await withStaffBrowser(
    async (f) => {
      const { handle, actor, visit } = await planningSession(f);
      const books = await reversingJournals(f, handle, actor.principalId);
      await books.books('2026-01-01');
      const unit = await books.unit('Unit 17');
      const draft = await books.post('2026-01-10', '2026-01-31', unit);
      const later = await books.post('2026-01-12', '2099-01-31', unit, '80');
      const [original] = await books.stored(draft);
      assert.ok(original);
      const close = async () => {
        sticky = false;
        const { confirmed } = await staffBooksForm(f, handle).run(
          f.company,
          CLOSE_BOOKS,
          { date: '2026-01-31', prior: '', acknowledged: '' },
        );
        sticky = true;
        return confirmed.html;
      };
      let journal = '';

      await t.test(
        'the refused close names the journal and links to it',
        async () => {
          const refused = await close();
          const said =
            /<div role="alert" data-close-stopped="reversals">([\s\S]*?)<\/div>/u.exec(
              refused,
            )?.[1];
          assert.ok(said, 'the refused close does not say why');
          assert.equal(await books.closedThrough(), null);
          assert.match(said, /The books were not closed\./u);
          const links = [
            ...said.matchAll(
              /<a href="([^"]+)">([^<]+)<\/a>, to be reversed on ([\d-]+)/gu,
            ),
          ].map((link) => link.slice(1));
          assert.deepEqual(
            links.map(([, name, day]) => [name, day]),
            [['Journal entry 1', '2026-01-31']],
            'it does not name exactly the one journal that is due',
          );
          journal = links[0]![0]!.replaceAll('&amp;', '&');
          assert.ok(journal.includes(draft));
          assert.doesNotMatch(refused, /Retry same request/u);
        },
      );

      const press = (html: string, fields: Record<string, string>) =>
        new URLSearchParams({
          _csrf: /name="_csrf" value="([^"]+)"/u.exec(html)![1]!,
          idempotencyKey: randomUUID(),
          ...fields,
        });

      await t.test(
        'without the right to post journals there is nothing to press',
        async () => {
          const taken = await books.review(draft);
          await unseatOwner(f.pool, f.realm, JOURNAL_RIGHT.permissionId);
          const page = await visit(journal);
          const pressed = await visit(
            journal,
            press(page.html, { operationId: JOURNAL_POST, recordId: draft }),
          );
          const confirmed = await books.press(taken);
          await ownerHolds(f.pool, f.realm, JOURNAL_RIGHT);
          assert.notEqual(
            confirmed,
            'succeeded',
            'a review taken before the right was lost still posted',
          );
          assert.equal((await books.stored(draft)).length, 1);
          assert.equal(page.status, 200);
          assert.doesNotMatch(
            page.html,
            /data-journal-reversal/u,
            'the reversal is offered to a person who may not post journals',
          );
          assert.doesNotMatch(
            pressed.html,
            /confirmationGrant/u,
            'a person who may not post journals got a reversal to confirm',
          );
        },
      );

      await t.test(
        'the journal shows the exact mirror, and the press posts it',
        async () => {
          const page = await visit(journal);
          assert.match(page.html, /data-journal-reversal="due"/u);
          const shown = await visit(
            journal,
            press(page.html, { operationId: JOURNAL_POST, recordId: draft }),
          );
          assert.equal(shown.status, 200);
          assert.match(
            shown.html,
            /Post the reversal of journal entry 1, dated 2026-01-31\./u,
          );
          const rows = [
            ...shown.html.matchAll(
              /<tr role="row">((?:<td[\s\S]*?<\/td>)+)<\/tr>/gu,
            ),
          ].map((row) =>
            [...row[1]!.matchAll(/<td[^>]*>([^<]*)<\/td>/gu)].map(
              ([, cell]) => cell,
            ),
          );
          assert.equal(
            (await books.stored(draft)).length,
            1,
            'the review alone posted something',
          );
          const confirm = new URLSearchParams(
            [
              ...shown.html.matchAll(
                /<input type="hidden" name="([^"]+)" value="([^"]*)">/gu,
              ),
            ].map((input) => [input[1]!, input[2]!]),
          );
          assert.equal((await visit(journal, confirm)).status, 200);
          const mirror = {
            kind: 'reversal',
            day: '2026-01-31',
            lines: original.lines.map((line) =>
              line.replace(/ ([DC]) /u, (_, side) =>
                side === 'D' ? ' C ' : ' D ',
              ),
            ),
          };
          assert.deepEqual(await books.stored(draft), [original, mirror]);
          assert.deepEqual(
            rows,
            [
              ['6000', '', '350.00', 'Unit 17'],
              ['1000', '350.00', '', ''],
            ],
            'the review does not show the exact opposite of the entry',
          );
          // The same press again, and a new look: nothing more to post.
          await visit(journal, confirm);
          assert.deepEqual(await books.stored(draft), [original, mirror]);
          assert.doesNotMatch(
            (await visit(journal)).html,
            /data-journal-reversal/u,
          );
        },
      );

      await t.test('the month then closes', async () => {
        assert.match(
          await close(),
          /<section\b[^>]*\sdata-task-result\srole="status"/u,
        );
        assert.equal(await books.closedThrough(), '2026-01-31');
      });

      await t.test(
        'never before its day, and by two people at once only once',
        async () => {
          assert.match(
            (await visit(journal.replace(draft, later))).html,
            /data-journal-reversal="later"/u,
          );
          await assert.rejects(books.review(later), /ledger\.reversalNotDue/u);
          // Only the database owner can move the reversal clock (0154).
          const clock = (instant: string) =>
            f.pool.query(
              `CREATE OR REPLACE FUNCTION north_star_internal.ledger_reversal_clock() RETURNS timestamptz
             LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT '${instant}'::timestamptz $$`,
            );
          await clock('2099-02-02T12:00:00Z');
          const [first, second, early] = [
            await books.review(later),
            await books.review(later),
            await books.review(later),
          ];
          await clock('2099-01-30T12:00:00Z');
          assert.equal(
            await books.press(early),
            'ledger.reversalNotDue',
            'a reversal was posted before its day',
          );
          assert.equal((await books.stored(later)).length, 1);
          await clock('2099-02-02T12:00:00Z');
          assert.deepEqual(
            (
              await Promise.all([books.press(first), books.press(second)])
            ).sort(),
            ['ledger.reversalPosted', 'succeeded'],
            'the second of two presses was not told that the reversal is posted',
          );
          assert.equal(
            (await books.stored(later)).length,
            2,
            'two presses did not leave exactly one reversal',
          );
        },
      );
    },
    {
      drafts: true,
      initial: reversingJournalInitial(),
      sticky: () => sticky,
    },
  );
});
