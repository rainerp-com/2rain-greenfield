// postgres-suite: postgres-876 (estimate 45 s)
/**
 * BOOKS-START-1 on PostgreSQL: the page whose act would take back what a set did
 * is taken off meanwhile. What was made stays, and it is said why; once the page
 * is there again it goes back.
 */
import '../helpers/use-shipped-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { LOG, logType } from '../helpers/books-gaps-world.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { addTo, partOn, withoutBooks } from '../helpers/no-books-design.js';
import { berthType, MORE, MORE_ID } from '../helpers/ready-set-design.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

test(
  'what no page can take back any more stays, and says so',
  { timeout: 300_000 },
  async () => {
    await withMonthlyBooks(
      'ready-set-page-gone',
      [],
      async (w) => {
        const s = await readySetWorld(w);
        await w.openBooks(NEW_YARD, '2026-01-01');
        const more = s.at(MORE_ID);
        const review = await more.save(
          await more.open(),
          { 'accounts.0.code': '1210', 'accounts.0.name': 'Mooring' },
          'review',
        );
        assert.equal(review.status, 200, review.text.slice(0, 900));
        const done = await more.yes(review);
        assert.match(done.text, /All of it is done/u, done.text.slice(0, 700));
        const customize = await openCustomizeService({
          compiledApplication: w.compiledApplication,
          databaseUrl: w.databaseUrl,
          tenantSlug: 'ready-set-page-gone',
        });
        try {
          const change = async (one: unknown) => {
            const drafted = await customize.service.draft(
              one as never,
              'visualBuilder',
            );
            assert.ok(
              drafted.status === 'drafted',
              JSON.stringify(drafted).slice(0, 900),
            );
            await customize.service.approve(drafted.patchId);
            await customize.service.activate(drafted.patchId);
          };
          const books = (show: boolean) => change(partOn('books', LOG, show));
          await books(false);
          const gone = await more.press((await more.open()).form('reviewBack'));
          assert.match(
            gone.text,
            /No page of this app has “Add or change an account \(put account\)” any more, which would take it back/u,
            gone.text.slice(0, 900),
          );
          assert.match(gone.text, /Nothing of this can be taken back/u);
          assert.doesNotMatch(gone.html, /value="yes"/u);
          await books(true);
          const back = await more.press((await more.open()).form('reviewBack'));
          // The answer to its last step is lost, and the set is taken off before
          // anybody looks: "Go on" still finds out that it is over.
          const lost = await s.lostAfter('1210', () => more.yesBack(back));
          assert.match(lost.text, /not known yet/u);
          await change({
            kind: 'declareReadySet',
            show: false,
            setId: MORE_ID,
          });
          assert.equal((await more.open()).status, 404);
          const over = await more.press(lost.form('goOn'));
          assert.match(
            over.text,
            /It was taken back/u,
            over.text.slice(0, 700),
          );
          assert.ok((await s.accounts()).includes('1210 Mooring off'));
        } finally {
          await customize.close();
        }
      },
      {
        authored: addTo(
          withoutBooks(),
          logType,
          berthType,
          partOn('books', LOG),
          {
            kind: 'declareReadySet',
            show: true,
            set: MORE,
          },
        ) as never,
      },
    );
  },
);
