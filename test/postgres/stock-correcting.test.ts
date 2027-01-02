// postgres-suite: postgres-772 (estimate 60 s)
/**
 * PICK-1: correcting stock by hand, as choices, where people press: every way of
 * it over HTTP with the boxes it shows and no other, then each of them left out.
 * Then the third answer of a company: for it alone, changed, taken off, given to
 * a company that is added, and shut again. Made-up companies and products.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  correctingBoxes,
  type StockReasonAnswer,
} from '../../packages/canonical-model/src/stock-correcting.js';
import {
  managerIsOwner,
  openDailyStock,
} from '../helpers/daily-stock-world.js';
import { governedStorageTarget } from '../helpers/governed-storage-target.js';
import { N } from '../helpers/engine-press.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import {
  correctedStock,
  correcting,
  correctingApplication,
  correctingPages,
  notSaidBefore,
  sentence,
  WALKS,
  whileItWaits,
  type Way,
} from '../helpers/stock-correct-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const ANSWERS = ['nothing', 'reason', 'told'] as const;
const FOLLOWED = ['none', 'batch', 'unit'] as const;
const WAYS = ['addStock', 'takeOffStock'] as const;
/** What is drawn: a box, or the letters that a choice is looked up by. */
const asked = (html: string) => [
  ...new Set(
    [...html.matchAll(/name="(?:ask|find):([a-z]+)"/gu)].map(([, id]) => id!),
  ),
];

test(
  'correcting stock by every choice, pressed',
  { timeout: 900_000 },
  async (t) =>
    withOrderEntryFixture(
      async (fixture) => {
        const { app, pool, scope: tidewater, location: room } = fixture;
        const { tenantId, environmentId } = app.runtime.identity;
        const at = { tenantId, environmentId };
        const target = await governedStorageTarget();
        const w = await correctedStock(fixture);
        const c = correcting(app.runtime, tidewater);
        const kim = await managerIsOwner(fixture as never, pool, at);
        await switchStockTracking(pool, at, kim, tidewater);
        const choose = (
          answer: StockReasonAnswer,
          company: string = tidewater,
          actor: 'buyer' | 'manager' = 'manager',
        ) =>
          app.runtime.entry.run(
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
            (view) =>
              app.runtime.stockTracking.reasons(view, { company, answer }),
          );
        const answers = async (company: string = tidewater) =>
          (
            await app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => app.runtime.stockTracking.reasons(view),
            )
          ).companies.get(company)!;
        const rows = async () =>
          (
            await pool.query<{ row: string }>(
              "SELECT concat_ws(' ',company_id,replace(part,'northstar.stock:part.',''),state,door,principal_id) AS row FROM platform.part_rows WHERE part LIKE 'northstar.stock:part.correction%' ORDER BY change_no",
            )
          ).rows.map(({ row }) => row);

        await t.test('shut: nobody can choose the third answer', async () => {
          const before = await rows();
          assert.match(
            (await choose('reason')).refusal ?? 'it was chosen',
            /not open here yet/u,
            'PICK-1 the third answer was there before anybody opened it',
          );
          assert.equal((await answers()).answer, 'nothing');
          assert.deepEqual(await rows(), before);
        });
        await openDailyStock(pool, at, ['reasonAlone']);

        const things = {
          none: await w.product('Sugar peas'),
          batch: await w.product('Marigold', 'batch'),
          unit: await w.product('Dibber', 'unit'),
        };
        const pages = correctingPages(app.baseUrl, tidewater);
        let piece = 0;
        let pressed = 0;
        /** One way, with exactly its boxes; then each must left out. */
        const press = async (
          way: Way,
          followed: (typeof FOLLOWED)[number],
          reason: StockReasonAnswer,
          more: {
            readonly place?: string;
            readonly company?: string;
            readonly walk?: string;
          } = {},
          before?: Readonly<Record<string, string>>,
        ) => {
          const item = things[followed];
          const { away, free } = correctingBoxes({
            way: way === 'addStock' ? 'add' : 'takeOff',
            opened: more.walk ? 'elsewhere' : 'product',
            companies: more.company ? 'several' : 'one',
            followed,
            places: more.place ? 'several' : 'one',
            reason,
            cost: 'known',
          });
          const said = `${way}, ${followed}, ${reason}, ${Object.keys(more).join()}`;
          const values: Readonly<Record<string, string>> = {
            ...(more.company && { company: more.company }),
            ...(more.walk && { item }),
            ...(more.place && { place: more.place }),
            quantity: '2',
            ...(followed === 'batch' && { number: 'L-1' }),
            ...(followed === 'unit' && {
              number: before?.number ?? `D-${String(++piece)}`,
            }),
            ...(reason !== 'nothing' && {
              reason: way === 'addStock' ? 'FOUND' : 'LOST',
              happened: 'Behind the shelf',
            }),
          };
          const on = more.walk ? { type: WALKS, recordId: more.walk } : item;
          const shown = (
            [
              'company',
              'item',
              'number',
              'quantity',
              'place',
              'reason',
              'happened',
            ] as const
          ).filter((id) => !away.includes(id));
          // What the company chose is known only once there is a company, and
          // how a product is followed only once there is one.
          const starting = {
            ...(more.company && { company: more.company }),
            ...(more.walk && { item }),
          };
          assert.deepEqual(
            asked(
              (
                await pages.look(
                  way,
                  on,
                  Object.keys(starting).length ? starting : null,
                )
              ).html,
            ).toSorted(),
            [...shown].toSorted(),
            `PICK-1 other boxes than it says: ${said}`,
          );
          const typed = Object.fromEntries(
            shown.map((id) => [id, values[id]!]),
          );
          for (const id of shown) {
            const seen = await pages.look(way, on, { ...typed, [id]: '' });
            // An open company takes the one the page is in.
            if (id === 'company') continue;
            assert.equal(
              seen.reviewed,
              free.includes(id),
              `PICK-1 ${id} left out: ${said}`,
            );
          }
          // The words are left out where they are free, every second time.
          const given =
            free.length && pressed % 2
              ? Object.fromEntries(
                  Object.entries(typed).filter(
                    ([id]) => !(free as readonly string[]).includes(id),
                  ),
                )
              : typed;
          const { facts, yes } = await pages.look(way, on, given);
          const done = await yes();
          assert.ok(done.done, `${said}: ${done.words}`);
          assert.deepEqual(
            await notSaidBefore(pool, target, item, way, facts),
            [],
            said,
          );
          pressed += 1;
          return values;
        };
        const everyWay = async (more: Parameters<typeof press>[3]) => {
          for (const reason of ANSWERS) {
            assert.equal((await choose(reason)).refusal, null);
            for (const followed of FOLLOWED) {
              const before = await w.onHand(things[followed]);
              const put = await press('addStock', followed, reason, more);
              await press('takeOffStock', followed, reason, more, put);
              assert.equal(await w.onHand(things[followed]), before);
            }
          }
        };

        await w.onlyPlace(room);
        await t.test('one place, every way', () => everyWay({}));
        await t.test('several places, every way', async () => {
          const shed = await w.place('Shed');
          await everyWay({ place: shed });
        });

        await t.test('a reason alone leaves the rows of the page', async () => {
          await choose('reason');
          const [button, page] = [
            await w.product('Cress'),
            await w.product('Cress'),
          ];
          await c.done('addStock', button, {
            quantity: '3',
            reason: 'FOUND',
            place: room,
          });
          await w.byThePage({
            item: page,
            quantity: '3',
            place: room,
            reason: 'FOUND',
            words: null,
          });
          assert.deepEqual(await w.written(button), await w.written(page));
        });

        const company = async (code: string, name: string) =>
          (
            await fixture.create(
              'legal_entity',
              {
                code,
                name,
                status: `${N}option.legal_entity_status_active`,
                is_default: false,
              },
              {},
              false,
            )
          ).recordId;
        let harbour = '';
        await t.test(
          'a company that is added begins as the first',
          async () => {
            const earlier = (await rows()).length;
            harbour = await company('HARBOUR', 'Harbour Kites');
            assert.equal((await answers(harbour)).answer, 'reason');
            assert.deepEqual((await rows()).slice(earlier), [
              `${harbour} correction_reason_alone begun carried ${kim}`,
            ]);
          },
        );
        await t.test('of two companies each asks its own', async () => {
          assert.equal((await choose('nothing', harbour)).refusal, null);
          assert.equal((await answers()).answer, 'reason');
          const walk = (await fixture.create(WALKS, { name: 'Morning' }))
            .recordId;
          const peas = things.none;
          const read = async (of: string) =>
            asked(
              (
                await pages.look(
                  'addStock',
                  { type: WALKS, recordId: walk },
                  { company: of, item: peas },
                )
              ).html,
            );
          assert.deepEqual(
            await read(harbour),
            ['company', 'item', 'quantity', 'place'],
            'PICK-1 the answer of one company was asked in the other',
          );
          assert.deepEqual(await read(tidewater), [
            'company',
            'item',
            'quantity',
            'place',
            'reason',
            'happened',
          ]);
          // From another page, with a company to say: every answer, both ways.
          for (const answer of ANSWERS) {
            await choose(answer);
            const more = { company: tidewater, walk, place: room };
            for (const way of WAYS) await press(way, 'none', answer, more);
            assert.equal((await answers(harbour)).answer, 'nothing');
          }
        });

        await t.test(
          'singular stock answer follows company scope at the runtime role',
          async () => {
            await choose('reason', tidewater);
            await choose('nothing', harbour);
            const person = await seatStaffAccount(
              pool,
              at,
              'stock-reason-scoped',
            );
            const robot = randomUUID();
            await pool.query(
              "INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by) VALUES ($1,$2,$3,'Stock assistant',$4)",
              [tenantId, environmentId, robot, kim],
            );
            await pool.query(
              'UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
              [tenantId, environmentId, person, tidewater],
            );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) SELECT tenant_id,environment_id,gen_random_uuid(),$4,role_id,legal_entity_id FROM platform.current_policy_memberships WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
              [tenantId, environmentId, person, robot],
            );
            const read = async (principal: string, company: string) => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                await client.query('SET LOCAL ROLE north_star_runtime');
                await client.query(
                  "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                  [tenantId, environmentId, principal],
                );
                return (
                  await client.query<{ answer: string | null }>(
                    'SELECT platform.stock_reason_answer($1) AS answer',
                    [company],
                  )
                ).rows[0]!.answer;
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            };
            for (const who of [person, robot]) {
              assert.equal(await read(who, tidewater), 'reason');
              assert.equal(
                await read(who, harbour),
                null,
                'PICK-1 singular answer disclosed another company',
              );
            }
            assert.equal(await read(randomUUID(), tidewater), null);
            assert.equal(await read(kim, tidewater), 'reason');
          },
        );

        await t.test(
          'changed, and taken off: what was written stays',
          async () => {
            await choose('told');
            const before = await w.written(things.none);
            const earlier = (await answers()).changes!.length;
            const row = (await rows()).length;
            for (const answer of [
              'reason',
              'reason',
              'nothing',
              'told',
            ] as const)
              assert.equal((await choose(answer)).refusal, null);
            const { changes } = await answers();
            assert.deepEqual(
              changes!
                .slice(0, Math.min(3, changes!.length))
                .map(({ answer, by }) => [answer, by]),
              [
                ['told', 'Kim Specimen'],
                ['nothing', 'Kim Specimen'],
                ['reason', 'Kim Specimen'],
              ],
              `PICK-1 the history of ${String(earlier)}`,
            );
            assert.equal((await rows()).length, row + 4);
            assert.deepEqual(await w.written(things.none), before);
          },
        );

        await t.test('asked for after the review was read', async () => {
          await choose('nothing');
          const peas = things.none;
          const { yes } = await c.look('addStock', peas, {
            company: tidewater,
            place: room,
            quantity: '1',
          });
          const before = await w.onHand(peas);
          const answer = await whileItWaits(
            pool,
            {
              ...at,
              legalEntityId: tidewater,
              itemId: peas,
              locationId: room,
            },
            yes,
            async () => {
              assert.equal((await choose('reason')).refusal, null);
            },
          );
          assert.match(
            sentence(answer),
            /wants to know now why stock is corrected/u,
          );
          assert.equal(await w.onHand(peas), before);
        });

        await t.test('asked for while the press waits for it', async () => {
          await choose('nothing');
          const peas = things.none;
          const before = await w.onHand(peas);
          const { yes } = await c.look('addStock', peas, {
            company: tidewater,
            place: room,
            quantity: '1',
          });
          // The press tries itself first. The owner's change is written between that
          // and the press itself, and is not there for anybody yet: one that is taken
          // back lets the owner stand in line behind the trial.
          const owner = async () => {
            const client = await pool.connect();
            let ended = false;
            const ends = async (how: 'COMMIT' | 'ROLLBACK') => {
              if (ended) return;
              ended = true;
              try {
                await client.query(how);
                client.release();
              } catch (error) {
                client.release(true);
                throw error;
              }
            };
            try {
              await client.query('BEGIN');
              await client.query('SET LOCAL ROLE north_star_runtime');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)",
                [tenantId, environmentId, kim],
              );
            } catch (error) {
              await ends('ROLLBACK').catch(() => undefined);
              throw error;
            }
            return {
              chooses: () =>
                client.query(
                  "SELECT platform.stock_reason_choose($1,'reason')",
                  [tidewater],
                ),
              ends,
            };
          };
          const inLine = async (many: number) => {
            for (let tried = 0; ; tried += 1) {
              const { rows: waiting } = await pool.query(
                "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'",
              );
              if (waiting.length === many) return;
              assert.ok(tried < 400, 'nobody came to the lock');
              await new Promise((again) => setTimeout(again, 25));
            }
          };
          type Owner = Awaited<ReturnType<typeof owner>>;
          let first: Owner | undefined;
          let second: Owner | undefined;
          let pressed: ReturnType<typeof yes> | undefined;
          let chosen: ReturnType<Owner['chooses']> | undefined;
          try {
            first = await owner();
            second = await owner();
            await first.chooses();
            pressed = yes();
            // Keep the original promises for the assertions; observe rejection
            // immediately while the test itself is polling the locks.
            void pressed.catch(() => undefined);
            await inLine(1);
            chosen = second.chooses();
            void chosen.catch(() => undefined);
            await inLine(2);
            await first.ends('ROLLBACK');
            await chosen;
            await inLine(1);
            await second.ends('COMMIT');
            assert.match(
              sentence(await pressed),
              /wants to know now why stock is corrected/u,
            );
            assert.equal(await w.onHand(peas), before);
          } finally {
            // If the wait check itself fails, release the first owner's lock
            // before the other owner's queued rollback, then settle both
            // operations before the fixture closes its pool.
            await first?.ends('ROLLBACK').catch(() => undefined);
            await second?.ends('ROLLBACK').catch(() => undefined);
            await Promise.allSettled([pressed, chosen]);
          }
        });

        await t.test('nobody but the owner, and shut again', async () => {
          const before = await rows();
          assert.match(
            (await choose('reason', harbour, 'buyer')).refusal ?? 'chosen',
            /Only the owner can change this/u,
          );
          assert.deepEqual(await rows(), before);
          // An older program knows two answers, and its word is the newest.
          assert.equal((await answers()).answer, 'reason');
          await openDailyStock(pool, at, ['reasonAlone'], false);
          assert.equal((await answers()).answer, 'nothing');
          await openDailyStock(pool, at, ['reasonAlone']);
          assert.equal((await answers()).answer, 'reason');
          assert.equal((await choose('nothing')).refusal, null);
          assert.equal((await answers()).answer, 'nothing');
        });
        t.diagnostic(`${String(pressed)} ways pressed`);
      },
      'demo',
      0,
      0,
      correctingApplication(),
    ),
);
