/** ADOPT-3. The starter renamed at a yard in a local demo. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { START_WITH_OLDER_PAPERS } from '../../packages/domain/src/starters/start-the-books.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withOlderPapersAct } from '../helpers/older-papers-act.js';
import {
  BILL,
  INVOICE,
  NS,
  PAYMENT,
  START,
} from '../helpers/older-papers-world.js';
import {
  readySetPages,
  readySetWorld,
  type SetPage,
} from '../helpers/ready-set-world.js';

const own = {
  ...START_WITH_OLDER_PAPERS,
  label: 'Open the quay',
  setId: 'northstar.app:ready_set.custom_open_the_quay',
};
const answers = {
  day: START,
  place: 'other',
  olderTax: 'no',
  sameDebt: 'no',
  'accounts.0.code': '1100',
  'accounts.0.kind': 'receivable',
  'accounts.0.name': 'Customers',
  'accounts.1.code': '3900',
  'accounts.1.kind': 'opening_balance',
  'accounts.1.name': 'Opening balances',
};

test(
  'a company reads its older papers in the set that begins its books',
  { timeout: 600_000 },
  async (t) => {
    await withOlderPapersAct(
      'adopt-set',
      async (w) => {
        const party = await w.supplier('Barge yard');
        const pages = readySetPages(w.app.baseUrl);
        const setFor = (at: string) => pages.at(own.setId, at);
        const yeses = async (at: string) =>
          (
            await w.one<{ n: number }>(
              'SELECT count(*)::int AS n FROM platform.open_item_adopt_yeses WHERE company_id=$1',
              [at],
            )
          ).n;
        const review = async (
          at: string,
          more: Readonly<Record<string, string>> = {},
        ) => {
          const set = setFor(at);
          const page = await set.open();
          assert.equal(page.status, 200, page.text.slice(0, 1000));
          return set.save(page, { ...answers, ...more }, 'review');
        };
        const finish = async (at: string, seen: SetPage) => {
          const set = setFor(at);
          let page = await set.yes(seen);
          for (let i = 0; i < 8 && /data-step-go-on/u.test(page.html); i++)
            page = await set.press(page.form('goOn'));
          if (page.text.includes('REQUEST_RUNTIME_VIEW_UNAVAILABLE')) {
            // Keep the cause of a failed press in the proof. The ordinary
            // page hides database errors, and a repeated press is idempotent.
            const report = await w.as('manager', async (view) => {
              try {
                const gateway = w.app.runtime.readySets;
                const shown = await gateway.open(view, at, own.setId);
                if (!shown || !('revision' in shown)) return 'Set unavailable';
                const here = {
                  setId: own.setId,
                  company: at,
                  revision: shown.revision,
                };
                const did =
                  shown.state === 'asking'
                    ? await gateway.yes(
                        view,
                        here,
                        'do',
                        seen.form('yes').setDigest!,
                      )
                    : await gateway.goOn(view, here);
                return JSON.stringify({
                  was: shown.state,
                  now: did && ('state' in did ? did.state : did.kind),
                });
              } catch (error) {
                const causes: string[] = [];
                for (let e = error; e instanceof Error; e = e.cause)
                  causes.push(
                    (e.stack ?? e.message).split('\n').slice(0, 7).join('\n'),
                  );
                return causes.join('\n');
              }
            });
            assert.fail(report);
          }
          assert.match(
            page.text,
            /All of it is done/u,
            page.text.slice(0, 2000),
          );
        };
        await t.test(
          'a day and accounts rehearsed with an older paper leave no consent or entry until the yes',
          async () => {
            const at = await w.company('QUAY');
            await w.paper(at, INVOICE, party, '123.45');
            const seen = await review(at);
            assert.equal(seen.status, 200, seen.text.slice(0, 1800));
            assert.match(
              seen.text,
              /123\.45/u,
              'the paper was missing from the review',
            );
            assert.equal(
              await yeses(at),
              0,
              'the adoption was agreed before the person said yes',
            );
            assert.equal(await w.entriesOf(at), 0);
            await finish(at, seen);
            assert.equal(await yeses(at), 1);
            await w.stands(at, 12345, 'the opening owes what the paper says');
            await setFor(at).yes(seen);
            assert.equal(await yeses(at), 1);
            await w.stands(at, 12345, 'a repeated yes added a second opening');
          },
        );
        await t.test(
          'a changed list needs another review before the first day is put there',
          async () => {
            const at = await w.company('PIER');
            await w.paper(at, INVOICE, party, '70');
            const seen = await review(at);
            assert.equal(seen.status, 200, seen.text.slice(0, 1500));
            await w.paper(at, INVOICE, party, '8');
            const refused = await setFor(at).yes(seen);
            assert.doesNotMatch(refused.text, /All of it is done/u);
            assert.equal(
              await yeses(at),
              0,
              'a different paper received the old yes',
            );
            assert.equal(await w.entriesOf(at), 0);
            await finish(at, await review(at));
            await w.stands(at, 7800, 'the new yes is held to both papers');
          },
        );
        await t.test(
          'a later paper cannot use a yes held up before the first day',
          async () => {
            const yard = await readySetWorld(w);
            for (const some of [true, false]) {
              const at = await w.company(some ? 'MOOR' : 'COVE');
              const set = setFor(at);
              if (some) await w.paper(at, INVOICE, party, '16');
              const seen = await review(at);
              assert.equal(seen.status, 200, seen.text.slice(0, 1400));
              const restore = await yard.cutAt('first day');
              try {
                assert.match((await set.yes(seen)).text, /not known yet/u);
              } finally {
                await restore();
              }
              await w.paper(at, INVOICE, party, '7');
              const again = await set.press((await set.open()).form('goOn'));
              assert.equal(
                await yeses(at),
                0,
                'another paper was agreed under a sleeping set yes',
              );
              assert.equal(await w.entriesOf(at), 0);
              if (!some)
                assert.equal(
                  await yard.firstDay(at),
                  null,
                  'an empty review started books over a new paper',
                );
              assert.match(
                again.text,
                some
                  ? /The list of older papers changed\. Review the set again/u
                  : /Review the set again/u,
                again.text.slice(0, 1500),
              );
            }
          },
        );
        await t.test(
          'the agreed paper requires the same committed attempt on every press',
          async () => {
            const at = await w.company('TIDE');
            await w.paper(at, INVOICE, party, '48');
            const seen = await review(at);
            assert.equal(seen.status, 200, seen.text.slice(0, 1400));
            const set = setFor(at);
            // Stop the first group just before the grant is inserted.
            // The committed consent survives, ready to be resumed.
            await w.pool
              .query(`CREATE FUNCTION public.quay_pause() RETURNS trigger LANGUAGE plpgsql AS $$
              BEGIN RAISE EXCEPTION 'gone' USING ERRCODE='57P01'; END $$;
              CREATE TRIGGER quay_pause BEFORE INSERT ON platform.open_item_approval_grants
              FOR EACH ROW WHEN (NEW.capability_id='northstar.openitem:capability.open_item_adopt')
              EXECUTE FUNCTION public.quay_pause()`);
            try {
              let held = await set.yes(seen);
              for (let i = 0; i < 8 && /data-step-go-on/u.test(held.html); i++)
                held = await set.press(held.form('goOn'));
              assert.match(
                held.text,
                /not known yet/u,
                held.text.slice(0, 1800),
              );
            } finally {
              await w.pool.query('DROP FUNCTION public.quay_pause() CASCADE');
            }
            const consent = await w.one<{
              yes: string;
              act: string;
              attempt: string;
              bound: boolean;
              mode: string;
            }>(
              `SELECT y.yes_id AS yes, y.operation_id AS act, g.attempt_id AS attempt,
                      g.attempt_bound AS bound, g.grant_mode AS mode
                 FROM platform.open_item_adopt_yeses y JOIN platform.ledger_approval_grants g
                   USING (tenant_id,environment_id,grant_id) WHERE y.company_id=$1`,
              [at],
            );
            assert.equal(consent.bound, true);
            assert.equal(consent.mode, 'commit');
            for (const attempt of [
              [randomUUID(), 'commit'],
              [consent.attempt, 'rehearsal'],
              null,
            ]) {
              const result = await w.as('manager', async (view) => {
                try {
                  await withTrustedRequestTransaction(
                    w.runtimePool,
                    trustedContextForRequestRuntimeView(view),
                    async (client) => {
                      if (attempt)
                        await client.query(
                          'SELECT platform.begin_record_writer_attempt($1,$2)',
                          attempt,
                        );
                      await client.query(
                        `SELECT platform.open_item_adopt_groups($1,ARRAY[1],$2,$3,$4,$5,'UI',$6)`,
                        [
                          consent.yes,
                          view.release.releaseId,
                          view.pointer.fence,
                          consent.act,
                          randomUUID(),
                          view.entryPolicyVersion,
                        ],
                      );
                      throw new Error('another attempt consumed the paper');
                    },
                  );
                  return 'accepted';
                } catch (error) {
                  return error instanceof Error ? error.message : String(error);
                }
              });
              assert.equal(
                result,
                'import.grantAttemptMismatch',
                'another attempt consumed the paper',
              );
              assert.equal(await w.entriesOf(at), 0);
            }
            const page = await set.press((await set.open()).form('goOn'));
            assert.match(
              page.text,
              /All of it is done/u,
              page.text.slice(0, 1600),
            );
            await w.stands(at, 4800, 'the right attempt could not resume');
            assert.equal(await yeses(at), 1);
          },
        );
        await t.test(
          'the saved set never tells a bill to someone who lost that right',
          async () => {
            const at = await w.company('YARD');
            const id = await w.paper(at, BILL, party, '654.78');
            const seen = await review(at, {
              'accounts.0.code': '2000',
              'accounts.0.kind': 'payable',
              'accounts.0.name': 'Suppliers',
            });
            assert.equal(seen.status, 200, seen.text.slice(0, 1400));
            await finish(at, seen);
            await w.warden('buyer', at);
            await w.as('manager', async (view) => {
              const review = w.engineFor(w.everything).reviewedList!;
              const bill = `${NS}:entity.${BILL}`;
              assert.ok(await review.may(view, at, [bill]));
              assert.equal(
                await review.may(view, at, [
                  bill,
                  `${NS}:entity.custom_removed_paper`,
                ]),
                false,
                'a vanished type was ignored in an old review',
              );
            });
            const other = await pages.at(own.setId, at, 'buyer').open();
            assert.equal(
              other.status,
              403,
              'a reader missing a kind opened the stored review',
            );
            assert.doesNotMatch(other.html, /654\.78/u);
            assert.ok(!other.html.includes(id));
            const opener = await setFor(at).open();
            assert.match(opener.text, /654\.78/u);
          },
        );
        await t.test(
          'only the final batch completes the set step',
          async () => {
            const at = await w.company('FLEET');
            const id = await w.paper(at, INVOICE, party, '2');
            await w.copies([[INVOICE, id]], 50);
            const seen = await review(at);
            assert.equal(seen.status, 200, seen.text.slice(0, 1500));
            await finish(at, seen);
            assert.equal(await yeses(at), 1);
            await w.stands(at, 10200, 'the set finished before the last batch');
          },
        );
        await t.test(
          'a paid invoice leaves the set free to begin the books without an adoption',
          async () => {
            const at = await w.company('LEDGE');
            const bill = await w.paper(at, INVOICE, party, '45');
            const paid = await w.paper(at, PAYMENT, party, '45');
            await w.use([PAYMENT, paid], [bill, '45']);
            const seen = await review(at);
            assert.equal(seen.status, 200, seen.text.slice(0, 1500));
            await finish(at, seen);
            assert.equal(await yeses(at), 0);
            assert.equal(await w.entriesOf(at), 0);
          },
        );
        await t.test(
          'tax in a line and an amount entered twice both stop the set',
          async () => {
            const at = await w.company('BOAT');
            await w.paper(at, INVOICE, party, '92');
            for (const key of ['olderTax', 'sameDebt']) {
              const seen = await review(at, { [key]: 'yes' });
              assert.equal(
                seen.status,
                422,
                'the set accepted a tax line or repeated debt',
              );
              assert.match(
                seen.text,
                key === 'sameDebt'
                  ? /debt would stand in the books twice/u
                  : /Ask your accountant first/u,
              );
              assert.doesNotMatch(seen.html, /Yes, do all of this/u);
            }
            assert.equal(await yeses(at), 0);
            assert.equal(await w.entriesOf(at), 0);
          },
        );
      },
      [{ kind: 'declareReadySet', show: true, set: own }],
    );
  },
);
