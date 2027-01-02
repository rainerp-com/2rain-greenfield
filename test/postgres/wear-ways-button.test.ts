// postgres-suite: postgres-699 (estimate 110 s)
/**
 * WEAR-1 as a person meets it: a button on "Harbour logs", a record type no line
 * of the program knows, chooses how equipment wears: for one asset, and for
 * what is new on an account. The months are read before the yes. Taken off in a
 * later release the button is gone and what was chosen stays.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { openCustomizeService } from '../../apps/api/src/composition-root.js';
import type { LayoutDefinition } from '../../packages/canonical-model/src/layout.js';
import { allPopupOptions } from '../../packages/canonical-model/src/popup-actions.js';
import {
  popupCommand,
  popupOptionId,
} from '../../packages/customization/src/popup-revision.js';
import { holdsClosedPart } from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  cellsOf,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  booksAuthored,
  firstOf,
  NS,
  type Json,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';

const ASSETS = `${NS}:permission.bookkeeping_fixed_asset_`;
const LEDGER = 'northstar.ledger:permission.assets_';

test(
  'how equipment wears is chosen by a button of the company',
  { timeout: 600_000 },
  async (t) => {
    const wear = bookButton(
      [logType],
      LOG,
      'chooseWear',
      'How our machines wear',
      'Yes, so it wears',
    );
    await t.test(
      'in the real sign-in the button waits, whatever kinds are opened',
      () => {
        assert.ok(
          holdsClosedPart(
            wear.button as unknown as Parameters<typeof holdsClosedPart>[0],
          ),
          'a signed-in person may put it on a page',
        );
      },
    );
    await withMonthlyBooks(
      'wear-ways-button',
      [logType, wear.button],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const other = await f.company('SHED', 'Tool Shed');
        for (const company of [COMPANY as string, other])
          for (const [code, kind, label] of [
            ['1500', 'fixed_asset', 'Machines'],
            ['1510', 'fixed_asset', 'Vans'],
            ['1590', 'accumulated_depreciation', 'Worn'],
            ['6300', 'expense', 'Wear'],
            ['7900', 'other_expense', 'Sold machines'],
          ] as const) {
            const id = randomUUID();
            w.accounts.set(`${company} ${code}`, id);
            await w.asOwner(
              'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
              [company, id, code, `northstar.ledger:role.${kind}`, label],
            );
          }
        const record = await g.log('Low tide');
        const at = (more = {}) => g.at(LOG, record, wear.actionId, more);
        const page = async (base = w.app.baseUrl) =>
          (
            await fetch(w.recordUrl(LOG, record).replace(w.app.baseUrl, base), {
              headers: { cookie: 'northstar-demo-actor=manager' },
            })
          ).text();

        await t.test('without the right there is no button', async () => {
          assert.doesNotMatch(
            await page(),
            /How our machines wear/u,
            'who may not set up assets is offered it',
          );
        });

        // The owner names the rights on a role, in the first company alone.
        const manager = await w.app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) =>
            Promise.resolve(
              trustedContextForRequestRuntimeView(view).principalId,
            ),
        );
        const role = randomUUID();
        const scope = [w.tenantId, w.environmentId];
        await w.pool.query(
          "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'keeps-assets')",
          [...scope, role],
        );
        for (const name of ['configure', 'depreciate', 'dispose'])
          for (const grant of [
            [ASSETS + name, `${NS}:entity.legal_entity`],
            [LEDGER + name, 'northstar.ledger:capability.fixed_assets'],
          ])
            await w.pool.query(
              'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,$5)',
              [...scope, role, ...grant],
            );
        await w.pool.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
          [...scope, manager, role, COMPANY],
        );
        const task = async (local: string, args: Record<string, string>) => {
          const answer = await w.world.invoke(
            `bookkeeping_fixed_asset_${local}`,
            {
              recordId: COMPANY,
              expectedRevision: 1,
              arguments: args,
            } as never,
          );
          assert.equal(answer.outcome, 'succeeded', JSON.stringify(answer));
        };
        await task('accounts', {
          accumulatedAccountCode: '1590',
          expenseAccountCode: '6300',
          disposalAccountCode: '7900',
        });
        const inService = firstOf(-3);
        let entry = 0;
        const machine = async (name: string, code = '1500') => {
          await f.write(COMPANY, inService, [
            [code, 'D', 240_000],
            ['1010', 'C', 240_000],
          ]);
          entry += 1;
          await task('register', {
            description: name,
            entryNumber: String(entry),
            lineNumber: '1',
            inService,
            lifeMonths: '24',
            residual: '',
          });
          return entry;
        };
        const months = async (number: number) =>
          (
            await w.asOwner<{ all: string[] }>(
              `SELECT north_star_internal.fixed_asset_months(a,1,north_star_internal.fixed_asset_last_month(a))::text[] AS all
                 FROM platform.fixed_assets a JOIN platform.fixed_asset_numbers n USING (tenant_id,environment_id,company_id,asset_id)
                WHERE n.company_id=$1 AND n.asset_number=$2`,
              [COMPANY, number],
            )
          )[0]!.all;
        const PLAIN = Array<string>(24).fill('10000');
        await machine('Lathe');
        const asked = {
          company: COMPANY as string,
          account: '',
          asset: '1',
          way: 'fallingBalance',
          rate: '90',
          half: '',
        };

        await t.test(
          'the form offers the ways and the equipment accounts of the company',
          async () => {
            assert.match(await page(), /How our machines wear/u);
            const form = await at().open();
            assert.equal(form.status, 200, form.text.slice(0, 500));
            for (const words of [
              /1500 Machines/u,
              /1510 Vans/u,
              /The same amount each month/u,
              /Falling: each year a share of what is left/u,
              /As before the last change/u,
              /half a year’s wear falls on three months/u,
            ])
              assert.match(form.html, words);
            assert.doesNotMatch(form.html, /1590 Worn|6300 Wear/u);
          },
        );

        await t.test(
          'one asset: every month now and then, and one form counts once',
          async () => {
            const review = await at().review(asked);
            assert.equal(review.status, 200, review.text.slice(0, 700));
            const rows = cellsOf(review.html).filter(([month]) =>
              /^\d{4}-\d{2}$/u.test(month ?? ''),
            );
            assert.equal(rows.length, 24);
            // 2,400.00 at 90 %: 180.00 a month.
            assert.deepEqual(rows[0], [
              inService.slice(0, 7),
              '100.00',
              '180.00',
              '2220.00',
            ]);
            assert.equal(rows.at(-1)!.at(-1), '0.00');
            assert.match(review.text, /Nothing is booked now/u);
            assert.deepEqual(await months(1), PLAIN, 'the review changed it');
            const key = randomUUID();
            const both = await Promise.all([
              at().yes(review, key),
              at().yes(review, key),
            ]);
            assert.ok(
              both.some(({ text }) => /Asset 1 Lathe wears from/u.test(text)),
              both.map(({ text }) => text.slice(0, 500)).join('\n'),
            );
            await at().yes(review, key);
            const { rows: kept } = await w.pool.query<{ n: number }>(
              'SELECT count(*)::int AS n FROM platform.fixed_asset_wear_changes',
            );
            assert.equal(kept[0]!.n, 1, 'one form counted more than once');
            assert.equal((await months(1))[0], '18000');
          },
        );

        await t.test('taken back, it wears as before', async () => {
          const back = { ...asked, way: '-', rate: '' };
          const review = await at().review(back);
          assert.match(review.text, /The last change is taken back/u);
          const done = await at().yes(review);
          assert.match(done.text, /The same amount each month/u);
          assert.deepEqual(await months(1), PLAIN);
          const again = await at().review(back);
          assert.equal(again.status, 422);
          assert.match(again.text, /nothing can be taken back/u);
        });

        await t.test(
          'what is new on an account: an example, and the next one put in service tells its months',
          async () => {
            const choice = {
              ...asked,
              account: '1500',
              asset: '',
              rate: '30.5',
              half: 'yes',
            };
            const review = await at().review(choice);
            assert.equal(review.status, 200, review.text.slice(0, 700));
            assert.match(review.text, /An example, no asset of yours/u);
            assert.match(
              review.text,
              /The one asset in use on it keeps its way/u,
            );
            assert.match(
              (await at().yes(review)).text,
              /New equipment on 1500 Machines wears: Falling: each year a share of what is left, 30\.5 % a year, half in the first financial year/u,
            );
            assert.match(
              (await at().open()).text,
              /New equipment on 1500 Machines[\s\S]*30\.5 % a year/u,
            );
            await machine('Drill');
            await machine('Van', '1510');
            assert.deepEqual(await months(1), PLAIN);
            assert.deepEqual(await months(3), PLAIN);
            const drill = await months(2);
            assert.notDeepEqual(drill, PLAIN);
            const left = 12 - ((Number(inService.slice(5, 7)) - 1) % 12);
            assert.equal(drill.length, left + 18);
            assert.equal(
              drill
                .slice(0, left)
                .reduce((sum, amount) => sum + Number(amount), 0),
              // A year at 30.5 % would be 732.00; equal months are more: 1,200.00.
              60_000,
            );
          },
        );

        await t.test('refused in words, and nothing is changed', async () => {
          for (const [more, words] of [
            [{ account: '1500' }, /one of the two, not both/u],
            [{ asset: '' }, /one of the two, not both/u],
            [{ asset: '77' }, /There is no asset number 77/u],
            [{ rate: '' }, /needs a rate/u],
            [{ rate: '101' }, /up to 100/u],
            [{ way: 'straightLine', rate: '' }, /wears that way already/u],
            [{ way: 'straightLine', rate: '5' }, /has no rate/u],
          ] as const) {
            const no = await at().review({ ...asked, ...more });
            assert.equal(no.status, 422, no.text.slice(0, 400));
            assert.match(no.text, words);
          }
        });

        await t.test(
          'an asset with half and a booked month: the question left empty asks for yes, not for the month back',
          async () => {
            const was = await months(2);
            await w.asOwner(
              `SELECT platform.fixed_asset_depreciate($1,asset_id,$2,$3) FROM platform.fixed_asset_numbers,
                  (SELECT set_config('north_star.principal_id',$4,true)) s WHERE company_id=$1 AND asset_number=2`,
              [COMPANY, inService.slice(0, 7), was[0], manager],
            );
            const drill = { ...asked, asset: '2', rate: '50' };
            const empty = await at().review(drill);
            assert.equal(empty.status, 422, empty.text.slice(0, 400));
            assert.match(
              empty.text,
              /Answer Yes at “Half in the first financial year of the company”/u,
              'who left the question empty is sent to take booked months back',
            );
            assert.doesNotMatch(empty.text, /Take the booked months back/u);
            // Who says no means it: that needs the months back.
            const no = await at().review({ ...drill, half: 'no' });
            assert.equal(no.status, 422);
            assert.match(no.text, /Take the booked months back first/u);
            // And yes is not refused for the half any more, only while that
            // year is not over in the books.
            const yes = await at().review({ ...drill, half: 'yes' });
            assert.match(
              yes.text,
              /that year is not over in the books|It counts from/u,
            );
            assert.deepEqual(await months(2), was);
          },
        );

        await t.test(
          'the other company: not one of its accounts, and no word of it',
          async () => {
            const theirs = await at().review({ ...asked, company: other });
            const nobody = await at().review({
              ...asked,
              company: randomUUID(),
            });
            assert.equal(theirs.status, 404);
            assert.equal(
              theirs.text,
              nobody.text,
              'a company without the right is told apart from none',
            );
            // Who may only book wear there is told no plan by the register either.
            const books = randomUUID();
            await w.pool.query(
              "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'books-wear')",
              [...scope, books],
            );
            await w.pool.query(
              "INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES ($1,$2,$3,$4,'northstar.ledger:capability.fixed_assets')",
              [...scope, books, `${LEDGER}depreciate`],
            );
            await w.pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)',
              [...scope, manager, books, other],
            );
            const told = (company: string, kind: string) =>
              w.asOwner(
                `SELECT platform.fixed_asset_review($1,p.release_id,p.fence,$2,$3) FROM platform.active_release_pointers p,
                    (SELECT set_config('north_star.principal_id',$4,true)) s WHERE (p.tenant_id,p.environment_id)=($5,$6)`,
                [
                  company,
                  kind,
                  JSON.stringify({
                    wearAccountCode: '1500',
                    wearWay: 'fallingBalance',
                    wearRate: '30',
                  }),
                  manager,
                  ...scope,
                ],
              );
            await told(other, 'register');
            for (const kind of ['wear', 'wearAsked'])
              await assert.rejects(
                told(other, kind),
                /fixedAsset\.permissionDenied/u,
                'who may only book wear was told how to change it',
              );
          },
        );

        await t.test(
          'a month booked between the reading and the yes: nothing is changed',
          async () => {
            const review = await at().review(asked);
            const [{ id }] = (await w.asOwner<{ id: string }>(
              'SELECT asset_id AS id FROM platform.fixed_asset_numbers WHERE company_id=$1 AND asset_number=1',
              [COMPANY],
            )) as [{ id: string }];
            await w.asOwner(
              `SELECT platform.fixed_asset_depreciate($1,$2,$3,10000) FROM (SELECT set_config('north_star.principal_id',$4,true)) s`,
              [COMPANY, id, inService.slice(0, 7), manager],
            );
            const late = await at().yes(review);
            assert.notEqual(late.status, 200);
            assert.match(late.text, /Something changed/u);
            assert.deepEqual(await months(1), PLAIN);
          },
        );

        await t.test(
          'taken off in a later release: the button is gone, the choice stays; put back, it knows it',
          async () => {
            const customize = await openCustomizeService({
              ...w.connection,
              compiledApplication: w.compiledApplication,
            });
            const publish = async (change: Json) => {
              const { service } = customize;
              const drafted = await service.draft(
                change as Parameters<typeof service.draft>[0],
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              await service.approve(drafted.patchId);
              const live = await service.activate(drafted.patchId);
              assert.equal(live.status, 'activated', JSON.stringify(live));
            };
            const optionIn = (chain: readonly Json[]) =>
              allPopupOptions(
                booksAuthored(chain) as unknown as LayoutDefinition,
              ).find(
                ({ surface, engine }) =>
                  surface === `${NS}:surface.${LOG}_detail` &&
                  engine?.kind === 'chooseWear',
              )!;
            try {
              const was = await months(2);
              const there = optionIn([logType, wear.button]);
              const off = popupCommand([there], {
                option: popupOptionId(there),
                label: '',
                inputs: [],
                actionId: wear.actionId,
                predecessor: there.existing[0]!.revisionId,
                retire: true,
              }) as unknown as Json;
              await publish(off);
              const gone = await page();
              assert.match(gone, /Low tide/u);
              assert.doesNotMatch(gone, /How our machines wear/u);
              assert.notEqual((await at().review(asked)).status, 200);
              assert.deepEqual(
                await months(2),
                was,
                'its way went with the button',
              );
              const again = optionIn([logType, wear.button, off]);
              const back = popupCommand([again], {
                option: popupOptionId(again),
                label: 'Wear of machines',
                inputs: again.fields.map(({ id }) => ({
                  binding: id,
                  source: 'entry',
                })),
              });
              await publish(back as unknown as Json);
              assert.match(await page(), /Wear of machines/u);
              assert.match(
                (await g.at(LOG, record, back.actionId).open()).text,
                /New equipment on 1500 Machines[\s\S]*30\.5 % a year/u,
              );
            } finally {
              await customize.close();
            }
          },
        );
      },
    );
  },
);
