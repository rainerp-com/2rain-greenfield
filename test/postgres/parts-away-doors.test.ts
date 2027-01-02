// postgres-suite: postgres-510 (estimate 201 s)
/**
 * PARTS-1, slice 2: each way in, pressed while the parts are there, while they are
 * away and when they are back: the form (also one that was open before), a file, a
 * company's own button, the assistant and anybody at the gateway; and goods that are
 * taken in and counted. On our item and on a record type that no code names, with a
 * box, a box with a filler, an answer and a link. A workflow:
 * `parts-away-flow.test.ts`; a program from outside: `parts-away-program.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { worldOver } from '../agent/agent-world.js';
import { ids, onHand } from '../agent/arrange.js';
import { said, takesFile, withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  answerOf,
  doorsDesign,
  goLiveOn,
  goLiveOverOlder,
  item,
  ITEM,
  threeReleases,
} from '../helpers/parts-away-doors-world.js';
import {
  answer,
  box,
  fixed,
  helpedDesign,
  HELPER,
  kiteDesign,
  kitePart,
  LINK,
  N,
  STAND,
  without as putAway,
} from '../helpers/parts-away-world.js';
import { visibleText } from '../helpers/visible-text.js';

const J = (value: unknown) => JSON.stringify(value).slice(0, 2500);
const without = (name: string, part: string) =>
  `“${name}” belongs to “${part}”, which this company does not have.`;
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
type Values = Record<string, unknown>;

test(
  'boxes, answers and a link of a part go and come back, on every way in',
  { timeout: 900_000 },
  async (t) => {
    const design = doorsDesign();
    const { whole, away, back } = threeReleases(design);
    const gale = answer('wind_gale');
    const batch = answerOf(design, item('tracking'), 'By batch');
    await withShop(async (w) => {
      const { app, pool, scope: company } = w.f;
      const goLive = goLiveOn(pool);
      const column = (field: string) => physicalNameFor('column', field);
      const maker = physicalNameFor('column', `${LINK}/target-record-id`);
      const rows = (entity: string) => w.live(entity);
      const row = async (entity: string, id: string) =>
        (await rows(entity)).find((one) => one.record_id === id);
      const many = async () => [
        (await rows(ITEM)).length,
        (await rows(STAND)).length,
      ];
      /** Nothing is saved, whatever was said. */
      const savesNothing = async (act: () => Promise<unknown>) => {
        const before = await many();
        await act();
        assert.deepEqual(await many(), before);
      };
      const named = async (entity: string, name: string, why = '') => {
        const title = column(entity === ITEM ? item('name') : box('name'));
        const found = (await rows(entity)).filter((one) => one[title] === name);
        assert.equal(
          found.length,
          1,
          `${name}: ${J((await rows(entity)).map((one) => one[title]))} ${why}`,
        );
        return found[0]!;
      };
      const change = (
        local: string,
        input: unknown,
        channel: 'AGENT' | 'UI' = 'UI',
      ) =>
        app.runtime.entry.run(manager, (view) =>
          app.runtime.operationGateway
            .invoke(
              view,
              {
                schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: `${N}operation.${local}`,
                input,
                idempotencyKey: randomUUID(),
                confirmationGrant: null,
              } as never,
              app.runtime.operationMediation.issueInvocation(view, channel),
            )
            .then(
              (done) => done.outcome,
              (error: Error) => error.message,
            ),
        );
      const newItem = (name: string, more: Values = {}) => ({
        recordId: randomUUID(),
        relations: {},
        values: { [item('sku')]: name, [item('name')]: name, ...more },
      });
      const newStand = (name: string, more: Values = {}, links = {}) => ({
        recordId: randomUUID(),
        legalEntityId: company,
        relations: links,
        values: {
          [box('name')]: name,
          [box('ground')]: answer('ground_sand'),
          ...more,
        },
      });
      const page = async (surface: string, record?: string) =>
        (
          await w.get(
            '/?' +
              new URLSearchParams({
                surface: `${N}surface.${surface}`,
                ...(record && { record }),
                [`${N}parameter.custom_kite_stand_get_legal_entity_scope`]:
                  company,
                [`${N}parameter.custom_kite_stand_list_legal_entity_scope`]:
                  company,
              }).toString(),
          )
        ).html;
      /** A form, filled in by a person; `sends` is what a page that was opened
       * before the change would post as well. */
      const byForm = async (
        surface: string,
        fills: Record<string, string>,
        sends: Record<string, string> = {},
      ) => {
        const { page: at, close } = await clicksOn(app.baseUrl);
        try {
          at.setDefaultTimeout(20_000);
          await at.goto(
            `${app.baseUrl}/?surface=${N}surface.${surface}&${N}parameter.custom_kite_stand_get_legal_entity_scope=${company}`,
          );
          for (const [name, value] of Object.entries(fills)) {
            const control = at.locator(`[name="${name}"]`).first();
            if ((await control.evaluate((one) => one.tagName)) === 'SELECT')
              await control.selectOption(value);
            else await control.fill(value);
          }
          const first = at
            .locator(`[name="${Object.keys(fills)[0]!}"]`)
            .first();
          for (const pair of Object.entries(sends))
            await first.evaluate((one, [name, value]) => {
              const input = one.ownerDocument.createElement('input');
              input.type = 'hidden';
              input.name = name!;
              input.value = value!;
              (one as HTMLInputElement).form!.append(input);
            }, pair);
          await at.getByRole('button', { name: 'Save', exact: true }).click();
          await at.waitForLoadState('networkidle');
          return (await at.locator('main').innerText()).replace(/\s+/gu, ' ');
        } finally {
          await close();
        }
      };
      /** The company's own button that makes another one of a record. */
      const copy = async (
        record: string,
        type: string,
        answers: Record<string, string> = {},
      ) => {
        const surfaceId = `${N}surface.${type}_detail`;
        const as = <T>(act: (view: never) => Promise<T>) =>
          app.runtime.entry.run(manager, (view) => act(view as never));
        const actionId = await as((view: never) => {
          const { surfaces } = (
            view as {
              projections: {
                surface: {
                  payload: {
                    surfaces: {
                      surfaceId: string;
                      popupActions?: {
                        revision: {
                          actionId: string;
                          target: { action?: string };
                        };
                      }[];
                    }[];
                  };
                };
              };
            }
          ).projections.surface.payload;
          return Promise.resolve(
            surfaces
              .find((one) => one.surfaceId === surfaceId)!
              .popupActions!.find(
                ({ revision }) => revision.target.action === 'copyRecord',
              )!.revision.actionId,
          );
        });
        const at = {
          surfaceId,
          actionId,
          company,
          recordId: record,
          rowId: null,
        };
        const key = randomUUID();
        const seen = (await as((view) =>
          app.runtime.stepButtons.read(
            view,
            at,
            { answers, search: {} },
            false,
            undefined,
            key,
          ),
        )) as unknown as {
          kind: string;
          digest: string;
          proof?: string | null;
        };
        if (seen.kind !== 'review') return J(seen);
        return J(
          await as((view) =>
            app.runtime.stepButtons.confirm(view, at, answers, {
              digest: seen.digest,
              proof: seen.proof ?? null,
              requestKey: key,
              carry: null,
            }),
          ).catch((error: Error) => error.message),
        );
      };
      const world = worldOver(app.runtime, '', '', '', company);
      const place = ids().calgary;
      const takeIn = async (itemId: string, more: Values = {}) => {
        const at = new Date().toISOString();
        const id = randomUUID();
        const paper = await world.create(
          'inventory_transaction',
          {
            actor_id: 'kites',
            recorded_at: at,
            source_id: id,
            source_type: 'inventoryTransaction',
            state: `${N}option.inventory_transaction_state_draft`,
            effective_at: at,
            reason_code: 'SETUP',
            reason_narrative: 'A box of kites',
            type: `${N}option.inventory_transaction_type_adjustment`,
          },
          {},
          id,
        );
        await world.create(
          'inventory_transaction_line',
          {
            from_location_id: null,
            to_location_id: place,
            item_id: itemId,
            line_number: '1',
            quantity: '10',
            ...more,
          } as never,
          { transaction: paper.recordId },
        );
        const posted = await world.invoke('inventory_transaction_post', {
          recordId: paper.recordId,
          expectedRevision: paper.revision,
        });
        assert.equal(posted.outcome, 'succeeded', J(posted));
        assert.equal(await onHand(world, itemId, place), 10);
      };

      await pool.query(
        `INSERT INTO platform.stock_tracking_switches(tenant_id,environment_id,company_id,principal_id,confirmation)
         SELECT tenant_id,environment_id,$1,$2,'test' FROM platform.active_release_pointers LIMIT 1`,
        [company, randomUUID()],
      );
      const osprey = (
        await w.add('custom_kite_maker', { name: 'Osprey' }, {}, 'manager')
      ).recordId;
      const old = newItem('Old rope', {
        [item('base_unit')]: 'metre',
        [item('tracking')]: batch,
      });
      const older = newStand(
        'Old stand',
        {
          [box('care')]: 'Keep dry',
          [box('dry')]: false,
          [box('wind')]: gale,
        },
        { [LINK]: osprey },
      );

      await t.test(
        'there: every way in asks for them and takes them',
        async () => {
          assert.equal(await change('item_create', old), 'succeeded');
          assert.equal(
            await change('custom_kite_stand_create', older),
            'succeeded',
          );
          assert.match(
            await change('item_create', newItem('No unit')),
            /required|missing/u,
          );
          for (const channel of ['AGENT', 'UI'] as const)
            assert.equal(
              await change(
                'custom_kite_stand_create',
                newStand(
                  `Whole ${channel}`,
                  { [box('dry')]: false, [box('wind')]: gale },
                  { [LINK]: osprey },
                ),
                channel,
              ),
              'succeeded',
            );
          await byForm('item_form', {
            [`value:${item('sku')}`]: 'WHOLE-FORM',
            [`value:${item('name')}`]: 'WHOLE-FORM',
            [`value:${item('base_unit')}`]: 'kg',
          });
          assert.equal(
            (await named(ITEM, 'WHOLE-FORM'))[column(item('base_unit'))],
            'kg',
          );
          await w.bring('item', 'SKU,Name,Base unit\nW-1,Whole file,kg\n');
          assert.equal(
            (await named(ITEM, 'Whole file'))[column(item('base_unit'))],
            'kg',
          );
          const copied = await copy(older.recordId, 'custom_kite_stand');
          const other = (await row(
            STAND,
            /"recordId":"([0-9a-f-]{36})"/u.exec(copied)![1]!,
          ))!;
          assert.equal(other[column(box('wind'))], gale, copied);
          assert.equal(other[column(box('care'))], 'Keep dry');
          assert.equal(other[maker], osprey);
        },
      );

      await goLiveOverOlder(pool)(away);

      await t.test(
        'away: no page, catalogue or word of the assistant has them',
        async () => {
          for (const [surface, record, words] of [
            ['item_form', undefined, /Base unit|By batch/u],
            ['item_list', undefined, /Base unit|By batch/u],
            ['item_detail', old.recordId, /Base unit|By batch/u],
            [
              'custom_kite_stand_form',
              undefined,
              /\bCare\b|\bGale\b|\bMaker\b/u,
            ],
            [
              'custom_kite_stand_list',
              undefined,
              /\bCare\b|\bGale\b|\bMaker\b/u,
            ],
            [
              'custom_kite_stand_detail',
              older.recordId,
              /\bCare\b|\bGale\b|\bMaker\b|Osprey/u,
            ],
          ] as const) {
            const text = visibleText(await page(surface, record));
            assert.ok(text.length > 100, surface);
            assert.equal(words.exec(text)?.[0], undefined, surface);
          }
          await app.runtime.entry.run(manager, (view) => {
            const { query, agent, surface } =
              view.projections as unknown as Record<
                string,
                { payload: unknown }
              >;
            for (const [name, one] of Object.entries({
              query,
              agent,
              surface,
            })) {
              const text = JSON.stringify(one!.payload);
              for (const id of [
                item('base_unit'),
                box('care'),
                gale,
                batch,
                LINK,
              ])
                assert.ok(!text.includes(`"${id}"`), `${name}: ${id}`);
            }
            return Promise.resolve();
          });
        },
      );

      await t.test('away: the form, and one that was open before', async () => {
        const done = await byForm('item_form', {
          [`value:${item('sku')}`]: 'FORM',
          [`value:${item('name')}`]: 'FORM',
        });
        assert.equal(
          (await named(ITEM, 'FORM'))[column(item('base_unit'))],
          'piece',
          done,
        );
        await savesNothing(async () => {
          const told = await byForm(
            'item_form',
            {
              [`value:${item('sku')}`]: 'FORM-2',
              [`value:${item('name')}`]: 'FORM-2',
            },
            { [`value:${item('base_unit')}`]: 'kg' },
          );
          assert.ok(told.includes(without('Base unit', 'Units')), told);
          const stand = {
            [`value:${box('name')}`]: 'Stand 2',
            [`value:${box('ground')}`]: answer('ground_sand'),
          };
          for (const [sent, name, part] of [
            [{ [`value:${box('care')}`]: 'Oil it' }, 'Care', 'Tips'],
            // A component on an old or malformed page is input too, even if
            // the box has no connector in the design that is live now.
            [
              {
                [`value:${box('care')}`]: '',
                [`value:${box('care')}.city`]: 'Bath',
              },
              'Care',
              'Tips',
            ],
            [{ [`value:${box('dry')}`]: 'false' }, 'Dry', 'Tips'],
            [{ [`relation:${LINK}`]: osprey }, 'Maker', 'Tips'],
          ] as const) {
            const words = await byForm('custom_kite_stand_form', stand, sent);
            assert.ok(words.includes(without(name, part)), words);
          }
        });
        // The filler itself, as the page of before had it ticked.
        await byForm(
          'custom_kite_stand_form',
          {
            [`value:${box('name')}`]: 'Ticked',
            [`value:${box('ground')}`]: answer('ground_sand'),
          },
          {
            [`value:${box('dry')}`]: 'true',
            [`value:${box('care')}`]: '',
            [`value:${box('care')}.city`]: '',
          },
        );
        assert.equal((await named(STAND, 'Ticked'))[column(box('dry'))], true);
      });

      await t.test(
        'away: the assistant, and anybody at the gateway',
        async () => {
          for (const channel of ['AGENT', 'UI'] as const) {
            const quiet = newItem(`Quiet ${channel}`);
            assert.equal(
              await change('item_create', quiet, channel),
              'succeeded',
            );
            assert.equal(
              (await row(ITEM, quiet.recordId))![column(item('base_unit'))],
              'piece',
            );
            const stand = newStand(`Calm ${channel}`);
            assert.equal(
              await change('custom_kite_stand_create', stand, channel),
              'succeeded',
            );
            const made = (await row(STAND, stand.recordId))!;
            assert.deepEqual(
              [
                made[column(box('care'))],
                made[column(box('dry'))],
                made[maker],
              ],
              [null, true, null],
            );
            await savesNothing(async () => {
              assert.equal(
                await change(
                  'item_create',
                  newItem(`Kilo ${channel}`, { [item('base_unit')]: 'kg' }),
                  channel,
                ),
                without('Base unit', 'Units'),
              );
              assert.equal(
                await change(
                  'item_create',
                  newItem(`Batch ${channel}`, { [item('tracking')]: batch }),
                  channel,
                ),
                without('By batch', 'Batches'),
              );
              for (const [more, links, name, part] of [
                [{ [box('care')]: 'Oil it' }, {}, 'Care', 'Tips'],
                [{ [box('dry')]: false }, {}, 'Dry', 'Tips'],
                [{ [box('wind')]: gale }, {}, 'Gale', 'Gales'],
                [{}, { [LINK]: osprey }, 'Maker', 'Tips'],
              ] as const)
                assert.equal(
                  await change(
                    'custom_kite_stand_create',
                    newStand('Wild', more, links),
                    channel,
                  ),
                  without(name, part),
                );
            });
          }
        },
      );

      await t.test(
        'away: an edit never writes over what was typed',
        async () => {
          const edit = (patch: Values, revision = 1) =>
            change('item_update', {
              recordId: old.recordId,
              expectedRevision: revision,
              patch,
            });
          for (const unit of ['piece', 'kg', null])
            assert.equal(
              await edit({ [item('base_unit')]: unit }),
              without('Base unit', 'Units'),
            );
          assert.equal(
            await edit({ [item('name')]: 'Older rope' }),
            'succeeded',
          );
          assert.equal(
            await change('custom_kite_stand_update', {
              recordId: older.recordId,
              expectedRevision: 1,
              patch: { [box('notes')]: 'By the sea' },
            }),
            'succeeded',
          );
          const kept = (await row(ITEM, old.recordId))!;
          assert.deepEqual(
            [
              kept[column(item('name'))],
              kept[column(item('base_unit'))],
              kept[column(item('tracking'))],
            ],
            ['Older rope', 'metre', batch],
          );
          const stand = (await row(STAND, older.recordId))!;
          assert.deepEqual(
            [
              stand[column(box('care'))],
              stand[column(box('dry'))],
              stand[column(box('wind'))],
              stand[maker],
            ],
            ['Keep dry', false, gale, osprey],
          );
        },
      );

      await t.test('away: a file', async () => {
        const brought = await w.bring('item', 'SKU,Name\nF-1,By file\n');
        assert.equal(
          (await named(ITEM, 'By file'))[column(item('base_unit'))],
          'piece',
          said(brought.html),
        );
        // A column of the filler alone says nothing new.
        await w.bring('item', 'SKU,Name,Base unit\nF-2,By file 2,piece\n');
        assert.equal(
          (await named(ITEM, 'By file 2'))[column(item('base_unit'))],
          'piece',
        );
        await savesNothing(async () => {
          for (const [list, text, name, part] of [
            [
              'item',
              'SKU,Name,Base unit\nF-3,By file 3,piece\nF-4,By file 4,kg\n',
              'Base unit',
              'Units',
            ],
            [
              'custom_kite_stand',
              'Name,Ground,Wind\nW,Sand,Gale\n',
              'Gale',
              'Gales',
            ],
            [
              'custom_kite_stand',
              'Name,Ground,Maker\nW,Sand,Osprey\n',
              'Maker',
              'Tips',
            ],
            [
              'custom_kite_stand',
              'Name,Ground,Dry\nW,Sand,No\n',
              'Dry',
              'Tips',
            ],
          ] as const) {
            const { html } = await w.press(list, 'check', text);
            assert.ok(said(html).includes(without(name, part)), said(html));
            assert.ok(!/name="confirmToken"/u.test(html), 'it could be saved');
          }
        });
        const calm = await w.bring(
          'custom_kite_stand',
          'Name,Ground,Wind\nBy file,Sand,Calm\n',
        );
        assert.match(said(calm.html), /Added 1 record/u);
        assert.equal((await named(STAND, 'By file'))[column(box('dry'))], true);
      });

      await t.test('away: a button of the company', async () => {
        // A stand that has nothing of what is away.
        const plain = newStand('Plain');
        assert.equal(
          await change('custom_kite_stand_create', plain),
          'succeeded',
        );
        const before = await many();
        const done = await copy(plain.recordId, 'custom_kite_stand');
        assert.deepEqual(await many(), [before[0], before[1]! + 1], done);
        // One that still holds an answer that went: told by name, and not by ID.
        await savesNothing(async () => {
          const told = await copy(older.recordId, 'custom_kite_stand');
          assert.ok(told.includes(without('Gale', 'Gales')), told);
          assert.ok(!told.includes(gale), told);
        });
      });

      await t.test(
        'away: goods are taken in, and nobody says a unit',
        async () => {
          const kite = newItem('Taken in');
          assert.equal(await change('item_create', kite), 'succeeded');
          await takeIn(kite.recordId);
        },
      );

      await goLive(back);

      await t.test(
        'back: with all that was typed, and asked for again',
        async () => {
          assert.match(
            visibleText(await page('item_detail', old.recordId)),
            /metre/u,
          );
          const text = visibleText(
            await page('custom_kite_stand_detail', older.recordId),
          );
          for (const there of ['Keep dry', 'Gale', 'Osprey'])
            assert.ok(text.includes(there), there);
          assert.match(
            await change('item_create', newItem('No unit again')),
            /required|missing/u,
          );
          assert.equal(
            await change(
              'custom_kite_stand_create',
              newStand(
                'Wild again',
                { [box('dry')]: false, [box('wind')]: gale },
                { [LINK]: osprey },
              ),
            ),
            'succeeded',
          );
          await w.bring('item', 'SKU,Name,Base unit\nB-1,File again,kg\n');
          assert.equal(
            (await named(ITEM, 'File again'))[column(item('base_unit'))],
            'kg',
          );
        },
      );
    }, whole as never);
  },
);

test(
  'a hidden column gives no hint of its filler in a file or a proposed document',
  { timeout: 600_000 },
  async () => {
    const design = helpedDesign(kiteDesign([takesFile(STAND)]));
    const care = kitePart('Tips', {
      boxes: () => [{ fieldId: box('care'), fill: fixed('Keep dry') }],
    });
    const release = rentalApplication(
      putAway(design, care) as never,
      customPermissionBindings(design),
    );
    await withShop(async (w) => {
      const { app, pool, scope: company } = w.f;
      const { tenantId, environmentId } = app.runtime.identity;
      const { rowCount } = await pool.query(
        `UPDATE platform.current_policy_roles r
          SET role_key = 'staff-business:' || $4 || ':' || r.role_id::text
         FROM platform.current_policy_memberships m
         WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
           AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
        [tenantId, environmentId, w.principals.buyer, HELPER],
      );
      assert.equal(rowCount, 1);
      const before = (await w.live(STAND)).length;
      const check = async (
        actor: 'manager' | 'buyer',
        heading: string,
        value: string,
      ) =>
        (
          await w.press(
            'custom_kite_stand',
            'check',
            `Name,Ground,Dry,${heading}\nOak,Sand,Yes,${value}\n`,
            {},
            { actor },
          )
        ).html;
      const ready = (html: string) => /name="confirmToken"/u.test(html);
      const offered = await check('manager', 'Care', 'Keep dry');
      assert.ok(ready(offered), said(offered));
      const denied = await check('manager', 'Care', 'Other');
      assert.ok(said(denied).includes(without('Care', 'Tips')), said(denied));
      assert.ok(!ready(denied));
      const unknown = await check('buyer', 'Unlisted', 'Other');
      assert.ok(ready(unknown), said(unknown));
      const look = (actor: 'manager' | 'buyer', value: string) =>
        app.runtime.entry.run(
          { headers: { cookie: `northstar-demo-actor=${actor}` } },
          (view) =>
            app.runtime.recordWithLines.look(view, {
              key: randomUUID(),
              company,
              entityId: STAND,
              channel: 'UI',
              values: {
                [box('name')]: 'Elm',
                [box('ground')]: answer('ground_sand'),
                [box('dry')]: true,
                [box('care')]: value,
              },
              lines: [],
            }),
        );
      const wrong = await look('manager', 'Other');
      assert.ok(J(wrong).includes(without('Care', 'Tips')), J(wrong));
      for (const guess of ['Keep dry', 'Other']) {
        const checked = await check('buyer', 'Care', guess);
        assert.equal(
          ready(checked),
          ready(unknown),
          'the file revealed the filler',
        );
        assert.doesNotMatch(said(checked), /“Tips”/u);
        const over = await look('buyer', guess);
        assert.match(
          J(over),
          /There is no such column that you may fill in here/u,
          'the document revealed the filler',
        );
        assert.doesNotMatch(J(over), /“Tips”|Keep dry/u);
      }
      assert.equal((await w.live(STAND)).length, before);
    }, release);
  },
);
