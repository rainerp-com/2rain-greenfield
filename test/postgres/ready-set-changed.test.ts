// postgres-suite: postgres-817 (estimate 60 s)
/**
 * BOOKS-START-1 on PostgreSQL: a ready-made set that is changed in Customize
 * after somebody's yes. What was done by it is still only for who holds every
 * right of what was done, it still goes back, and another act in the same place
 * never counts as done.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import { setOfActs } from '../../packages/canonical-model/src/ready-set.js';
import type { ReadySet } from '../../packages/canonical-model/src/ready-set.js';
import { COMPANY } from '../agent/agent-world.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import {
  berthType,
  MORE,
  MORE_ID,
  YARD_ID,
} from '../helpers/ready-set-design.js';
import { NEW_YARD, readySetWorld } from '../helpers/ready-set-world.js';

const PUT = 'northstar.app:permission.bookkeeping_account_put';
const START = 'northstar.app:permission.bookkeeping_books_start_set';
const saved = (set: ReadySet) => ({ kind: 'declareReadySet', show: true, set });
/** As the form makes it: its steps are named by their place alone. */
const byPlace = (setId: string, label: string, ...acts: string[]) =>
  setOfActs({ setId, label, about: 'A made-up set of a yard.', acts });

test(
  'a set that is changed after the yes keeps what it did, and who may know it',
  { timeout: 300_000 },
  async (t) => {
    await withMonthlyBooks(
      'ready-set-changed',
      [
        berthType,
        saved(byPlace(YARD_ID, 'Open the yard', 'setBooksStart', 'putAccount')),
        saved(MORE),
      ] as never,
      async (w) => {
        const s = await readySetWorld(w);
        const yard = s.at(YARD_ID);
        const theirs = s.at(YARD_ID, NEW_YARD, 'buyer');
        const customize = await openCustomizeService({
          compiledApplication: w.compiledApplication,
          databaseUrl: w.databaseUrl,
          tenantSlug: 'ready-set-changed',
        });
        try {
          const changeTo = async (set: ReadySet) => {
            const drafted = await customize.service.draft(
              saved(set) as never,
              'visualBuilder',
            );
            assert.ok(
              drafted.status === 'drafted',
              JSON.stringify(drafted).slice(0, 900),
            );
            await customize.service.approve(drafted.patchId);
            await customize.service.activate(drafted.patchId);
          };
          // Both sets are at work before either is changed.
          const review = await yard.save(
            await yard.open(),
            {
              step1Date: '2026-01-01',
              step2Code: '1010',
              step2Kind: 'cash',
              step2Label: 'Bank',
            },
            'review',
          );
          assert.equal(review.status, 200, review.text.slice(0, 900));
          const heal = await s.cutAt('1010');
          assert.match((await yard.yes(review)).text, /not known yet/u);
          await heal();
          const more = s.at(MORE_ID, COMPANY);
          const both = await more.save(
            await more.open(),
            { 'accounts.0.code': '1710', 'accounts.0.name': 'Mooring' },
            'review',
          );
          const done = await more.yes(both);
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 700),
          );
          await changeTo(byPlace(YARD_ID, 'Open the yard', 'putAccount'));
          await changeTo(byPlace(MORE_ID, 'More moorings', 'setBooksStart'));

          await t.test(
            'who lacks the right to what was done reads none of it',
            async () => {
              // They hold every right the set asks today, and not the other.
              await s.holds('buyer', null, [START]);
              for (const page of [
                await theirs.open(),
                await theirs.press({ setStage: 'edit', setRevision: '2' }),
                await theirs.press({
                  setStage: 'reviewBack',
                  setRevision: '2',
                }),
              ]) {
                assert.equal(page.status, 403, page.text.slice(0, 400));
                assert.match(
                  page.text,
                  /also need the right to “Set the first day of the books \(books start\)”/u,
                );
                assert.doesNotMatch(page.html, /1010|2026-01-01|Bank/u);
              }
              await s.holds('buyer', null, [PUT]);
              const other = await s.at(MORE_ID, COMPANY, 'buyer').open();
              assert.equal(other.status, 403, other.text.slice(0, 400));
              assert.match(
                other.text,
                /the right to “Add or change an account \(put account\)”/u,
              );
              assert.doesNotMatch(other.html, /1710|Mooring\b/u);
              // The database says so too, whatever its caller leaves out.
              const { rows } = await w.pool.query<{ r: string }>(
                'SELECT DISTINCT resource_id AS r FROM platform.current_policy_permission_grants WHERE permission_id=$1',
                [START],
              );
              assert.deepEqual(
                await s.asPerson(
                  'buyer',
                  'SELECT platform.ready_set_read($1,$2,$3::jsonb) AS out',
                  [
                    COMPANY,
                    MORE_ID,
                    JSON.stringify([{ p: START, r: rows[0]!.r }]),
                  ],
                ),
                { missing: [PUT], begun: true, passed: false },
              );
              // And to whoever would write: none of its verbs is open to them.
              for (const verb of ['yes', 'step', 'stop', 'back'])
                await assert.rejects(
                  s.asPerson(
                    'buyer',
                    'SELECT platform.ready_set_go($1,$2,$3::jsonb,2,$4,$5::jsonb) AS out',
                    [
                      COMPANY,
                      MORE_ID,
                      JSON.stringify([{ p: START, r: rows[0]!.r }]),
                      verb,
                      JSON.stringify({ key: 'nobody', said: 'x', plan: [] }),
                    ],
                  ),
                  /readySet\.notAllowed/u,
                  `fewer rights than before: ${verb}`,
                );
            },
          );

          await t.test(
            'another act in the same place is not done yet',
            async () => {
              const edit = await yard.press((await yard.open()).form('edit'));
              const read = await yard.press({
                ...edit.form('review'),
                'ask:step1Code': '1020',
                'ask:step1Kind': 'cash',
                'ask:step1Label': 'Till',
              });
              assert.equal(read.status, 200, read.text.slice(0, 900));
              assert.match(
                read.text,
                /Set the first day of the books \(books start\) \(Done\).*Add or change an account \(put account\) \(To do\).*1020/su,
              );
              const over = await yard.yes(read);
              assert.match(
                over.text,
                /All of it is done/u,
                over.text.slice(0, 700),
              );
              assert.deepEqual(await s.accounts(), ['1020 Till']);
              assert.equal(await s.firstDay(), '2026-01-01');
              // The first day goes first, and then what cannot go before it.
              const back = await yard.press(over.form('reviewBack'));
              assert.match(
                back.text,
                /Set the first day of the books \(books start\) \(To do\).*Add or change an account \(put account\) \(To do\)/su,
              );
            },
          );

          await t.test(
            'what an act did that is no longer in the set goes back',
            async () => {
              const back = await more.press(
                (await more.open()).form('reviewBack'),
              );
              assert.equal(back.status, 200, back.text.slice(0, 900));
              const over = await more.yesBack(back);
              assert.match(
                over.text,
                /It was taken back/u,
                over.text.slice(0, 700),
              );
              assert.ok(
                (await s.accounts(COMPANY)).includes('1710 Mooring off'),
              );
            },
          );
        } finally {
          await customize.close();
        }
      },
    );
  },
);
