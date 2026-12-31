// postgres-suite: postgres-990 (estimate 240 s)
/**
 * PARTS-1, TRIAL: a box and an answer of ours, and a box and an answer of a
 * record type that no code names, are put away and come back, on PostgreSQL:
 * by the form, a file, a company's own button, a workflow and the assistant.
 * An outside program: `parts-away-app.test.ts`.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { clicksOn } from '../helpers/happened-world.js';
import { said, withShop } from '../helpers/file-import-world.js';
import { visibleText } from '../helpers/visible-text.js';
import {
  item,
  ITEM,
  kiteDesign,
  kiteRelease,
  maker,
  N,
  optionOf,
  STAND,
  stand,
  turnAll,
} from '../helpers/parts-away-world.js';
import { deskOver } from '../helpers/workflow-flow-desk.js';

const J = (value: unknown) => JSON.stringify(value).slice(0, 2500);
const UNITS = /“Base unit” belongs to “Units”, which this company does not have/u;
const GALES = /“Gale” belongs to “Gales”, which this company does not have/u;

test('boxes and answers of a part go and come back, on every way in', async (t) => {
  const design = kiteDesign();
  const release = kiteRelease(design);
  await withShop(async (w) => {
    const { app, pool } = w.f;
    const { host, port, user, database } = pool.options;
    const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
    const installed = {
      compiledApplication: release as never,
      databaseUrl,
      tenantSlug: 'order-entry',
    };
    const company = w.f.scope;
    const gale = optionOf(design, stand('wind'), 'Gale');
    const batch = optionOf(design, item('tracking'), 'By batch');
    const rows = (entity: string) => w.live(entity);
    const value = async (entity: string, id: string, field: string) =>
      (await rows(entity)).find((row) => row.record_id === id)?.[
        physicalNameFor('column', field)
      ];
    const count = async (entity: string) => (await rows(entity)).length;
    const last = async (entity: string, name: string, field: string) => {
      const column = physicalNameFor(
        'column',
        entity === ITEM ? item('name') : stand('name'),
      );
      const found = (await rows(entity)).filter((row) => row[column] === name);
      assert.equal(found.length, 1, `${name}: ${String(found.length)}`);
      return found[0]![physicalNameFor('column', field)];
    };
    const change = (
      local: string,
      input: unknown,
      channel: 'AGENT' | 'UI' = 'UI',
    ) =>
      app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) =>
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
    const newItem = (name: string, more: object = {}) => ({
      recordId: randomUUID(),
      relations: {},
      values: { [item('sku')]: name, [item('name')]: name, ...more },
    });
    const newStand = (name: string, more: object = {}) => ({
      recordId: randomUUID(),
      legalEntityId: company,
      relations: {},
      values: { [stand('name')]: name, ...more },
    });

    const desk = await deskOver(
      app.runtime,
      installed,
      { host, port, user, database } as never,
      pool,
      ['nudge', 'kite_stand', 'item'],
      () => ({ authored: design }),
    );
    try {
      const old = newItem('Old rope', {
        [item('base_unit')]: 'metre',
        [item('tracking')]: batch,
      });
      const older = newStand('Old stand', {
        [stand('care')]: 'Keep dry',
        [stand('wind')]: gale,
      });
      await t.test('whole: both boxes and both answers are there', async () => {
        await pool.query(
          "INSERT INTO platform.stock_tracking_switches(tenant_id,environment_id,company_id,principal_id,confirmation) VALUES($1,$2,$3,$4,'test')",
          [desk.tenantId, desk.environmentId, company, randomUUID()],
        );
        assert.equal(await change('item_create', old), 'succeeded');
        assert.equal(
          await change('custom_kite_stand_create', older),
          'succeeded',
        );
        assert.match(
          await change('item_create', newItem('No unit')),
          /required|missing/u,
        );
      });
      const nudged = async (what: string) => {
        const id = randomUUID();
        assert.equal(
          await change('custom_nudge_create', {
            recordId: id,
            legalEntityId: company,
            relations: {},
            values: { [`${N}field.custom_nudge_name`]: what },
          }),
          'succeeded',
        );
        await desk.work();
        // An item is of all companies, so a workflow asks a person for it.
        if (what.startsWith('item')) {
          const open = (
            await desk.as('manager', (answers, view) => answers.open(view))
          ).rows.at(-1);
          const told = (open as { proposalId: string }).proposalId;
          const review = await desk.as('manager', (answers, view) =>
            answers.read(view, told),
          );
          const { digest } = review as unknown as { digest?: string };
          t.diagnostic(`${what} is asked: ${JSON.stringify(review).slice(0, 900)}`);
          if (digest)
            t.diagnostic(
              `${what}, yes: ${JSON.stringify(
                await desk
                  .as('manager', (answers, view) => answers.yes(view, told, digest))
                  .catch((error: Error) => error.message),
              ).slice(0, 500)}`,
            );
        }
        const { rows: said } = await pool.query(
          `SELECT status, reason, (SELECT string_agg(convert_from(j.canonical_bytes,'UTF8'),' | ' ORDER BY j.recorded_at) FROM platform.workflow_journal j WHERE j.run_id=r.run_id) AS told
             FROM platform.workflow_runs r ORDER BY created_at DESC LIMIT 1`,
        );
        t.diagnostic(`${what}: ${JSON.stringify(said[0]).slice(-700)}`);
        return id;
      };
      await t.test('a workflow makes both while the parts are there', async () => {
        await desk.automate(maker(design, company));
        const id = await nudged('item kg');
        assert.equal(await value(ITEM, id, item('base_unit')), 'kg');
        const second = await nudged('stand Gale');
        assert.equal(await value(STAND, second, stand('wind')), gale);
      });

      await t.test('four parts go in one change', async () => {
        await desk.publish(turnAll(false));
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
      const WORDS = /Base unit|By batch/u;
      const THEIRS = /\bCare\b|\bGale\b/u;
      await t.test('no page has a word of them', async () => {
        for (const [surface, record, words] of [
          ['item_form', undefined, WORDS],
          ['item_list', undefined, WORDS],
          ['item_detail', old.recordId, WORDS],
          ['custom_kite_stand_form', undefined, THEIRS],
          ['custom_kite_stand_list', undefined, THEIRS],
          ['custom_kite_stand_detail', older.recordId, THEIRS],
        ] as const) {
          const text = visibleText(await page(surface, record));
          assert.ok(text.length > 100, surface);
          const found = words.exec(text);
          assert.equal(
            found && text.slice(Math.max(0, found.index - 80), found.index + 80),
            null,
            surface,
          );
        }
      });
      await t.test('nor does the assistant, nor any catalogue', async () => {
        await app.runtime.entry.run(
          { headers: { cookie: 'northstar-demo-actor=manager' } },
          (view) => {
            const { query, agent, surface } = view.projections as unknown as Record<
              string,
              { payload: unknown }
            >;
            for (const [name, one] of Object.entries({
              query,
              agent,
              surface,
            })) {
              const text = JSON.stringify(one!.payload);
              for (const id of [item('base_unit'), stand('care'), gale, batch])
                assert.ok(!text.includes(`"${id}"`), `${name}: ${id}`);
            }
            return Promise.resolve();
          },
        );
      });
      await t.test('what was typed is where it was', async () => {
        assert.equal(await value(ITEM, old.recordId, item('base_unit')), 'metre');
        assert.equal(await value(STAND, older.recordId, stand('care')), 'Keep dry');
        assert.equal(await value(STAND, older.recordId, stand('wind')), gale);
      });
      await t.test('the form', async () => {
        const { page: at, close } = await clicksOn(app.baseUrl);
        const send = async (code: string, more?: string) => {
          await at.goto(`${app.baseUrl}/?surface=${N}surface.item_form`);
          await at.locator(`[name="value:${item('sku')}"]`).fill(code);
          await at.locator(`[name="value:${item('name')}"]`).fill(code);
          // What an old page, or a hand, sends beside what is on it.
          if (more)
            await at.locator(`[name="value:${item('name')}"]`).evaluate(
              (box, [name, value]) => {
                const input = box.ownerDocument.createElement('input');
                input.type = 'hidden';
                input.name = name!;
                input.value = value!;
                (box as HTMLInputElement).form!.append(input);
              },
              [`value:${item('base_unit')}`, more],
            );
          await at.getByRole('button', { name: 'Save', exact: true }).click();
          await at.waitForLoadState('networkidle');
          return at.locator('main').innerText();
        };
        try {
          at.setDefaultTimeout(20_000);
          const done = await send('FORM');
          assert.equal(
            await last(ITEM, 'FORM', item('base_unit')),
            'piece',
            done,
          );
          const before = await count(ITEM);
          const said = await send('FORM-2', 'kg');
          t.diagnostic(`a form that sends kg: ${said.replace(/\s+/gu, ' ').slice(0, 500)}`);
          assert.equal(await count(ITEM), before, 'kg was sent, and it was saved');
        } finally {
          await close();
        }
      });
      await t.test('the assistant, and anybody at the gateway', async () => {
        for (const channel of ['AGENT', 'UI'] as const) {
          const quiet = newItem(`Quiet ${channel}`);
          assert.equal(await change('item_create', quiet, channel), 'succeeded');
          assert.equal(await value(ITEM, quiet.recordId, item('base_unit')), 'piece');
          assert.equal(
            await change(
              'item_create',
              newItem(`Same ${channel}`, { [item('base_unit')]: 'piece' }),
              channel,
            ),
            'succeeded',
          );
          const before = [await count(ITEM), await count(STAND)];
          assert.match(
            await change(
              'item_create',
              newItem(`Kilo ${channel}`, { [item('base_unit')]: 'kg' }),
              channel,
            ),
            UNITS,
          );
          assert.match(
            await change(
              'item_create',
              newItem(`Batch ${channel}`, { [item('tracking')]: batch }),
              channel,
            ),
            /“By batch” belongs to “Batches”/u,
          );
          assert.match(
            await change(
              'custom_kite_stand_create',
              newStand('Dry', { [stand('care')]: 'Dry' }),
              channel,
            ),
            /“Care” belongs to “Care”/u,
          );
          assert.match(
            await change(
              'custom_kite_stand_create',
              newStand('Wild', { [stand('wind')]: gale }),
              channel,
            ),
            GALES,
          );
          assert.deepEqual([await count(ITEM), await count(STAND)], before);
        }
      });
      await t.test('an edit never writes the filler over what was typed', async () => {
        const edit = (patch: object) =>
          change('item_update', {
            recordId: old.recordId,
            expectedRevision: 1,
            patch,
          });
        assert.match(await edit({ [item('base_unit')]: 'piece' }), UNITS);
        assert.equal(await edit({ [item('name')]: 'Older rope' }), 'succeeded');
        assert.equal(await value(ITEM, old.recordId, item('base_unit')), 'metre');
        assert.equal(await value(ITEM, old.recordId, item('tracking')), batch);
      });
      await t.test('a file', async () => {
        const done = await w.bring('item', 'SKU,Name\nF-1,By file\n', {}, {
          name: 'items.csv',
        });
        assert.equal(
          await last(ITEM, 'By file', item('base_unit')),
          'piece',
          said(done.html),
        );
        const check = await w.press(
          'item',
          'check',
          'SKU,Name,Base unit\nF-2,By file 2,kg\n',
        );
        t.diagnostic(`a file with the column: ${said(check.html).slice(0, 900)}`);
        const stands = await w.bring('custom_kite_stand', 'Name,Wind\nBy file,Calm\n');
        assert.match(said(stands.html), /Added 1 record/u);
        const wild = await w.press('custom_kite_stand', 'check', 'Name,Wind\nW,Gale\n');
        t.diagnostic(`a file with the answer: ${said(wild.html).slice(0, 700)}`);
      });
      const copy = async (record: string, type: string, answers: Record<string, string>) => {
        const surfaceId = `${N}surface.${type}_detail`;
        const as = <T,>(act: (view: never) => Promise<T>) =>
          app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => act(view as never),
          );
        const actionId = await as((view: never) =>
          Promise.resolve(
            (
              (view as { projections: { surface: { payload: { surfaces: never[] } } } })
                .projections.surface.payload.surfaces as unknown as {
                surfaceId: string;
                popupActions?: { revision: { actionId: string; target: { action?: string } } }[];
              }[]
            )
              .find((one) => one.surfaceId === surfaceId)!
              .popupActions!.find(({ revision }) => revision.target.action === 'copyRecord')!
              .revision.actionId,
          ),
        );
        const at = { surfaceId, actionId, company, recordId: record, rowId: null };
        const key = randomUUID();
        const seen = (await as((view) =>
          app.runtime.stepButtons.read(view, at, { answers, search: {} }, false, undefined, key),
        )) as unknown as { kind: string; digest: string; proof?: string | null };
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
      await t.test('a button of the company', async () => {
        const before = [await count(ITEM), await count(STAND)];
        t.diagnostic(`copy of an item kept in metres: ${await copy(old.recordId, 'item', { name: 'COPY' })}`);
        t.diagnostic(`copy of a stand with Gale: ${await copy(older.recordId, 'custom_kite_stand', {})}`);
        const kilo = (await rows(ITEM)).find(
          (row) => row[physicalNameFor('column', item('sku'))] === 'OFF-100',
        )!;
        t.diagnostic(`copy of an item in “EA”: ${await copy(String(kilo.record_id), 'item', { name: 'COPY-2' })}`);
        t.diagnostic(`its unit: ${J((await rows(ITEM)).filter((row) => row[physicalNameFor('column', item('sku'))] === 'COPY-2').map((row) => row[physicalNameFor('column', item('base_unit'))]))}`);
        t.diagnostic(`records before ${J(before)}, after ${J([await count(ITEM), await count(STAND)])}`);
      });
      await t.test('a workflow that was there before', async () => {
        const quiet = await nudged('item -');
        assert.equal(await value(ITEM, quiet, item('base_unit')), 'piece');
        const same = await nudged('item piece');
        assert.equal(await value(ITEM, same, item('base_unit')), 'piece');
        const calm = await nudged('stand Calm');
        assert.ok((await rows(STAND)).some(({ record_id }) => record_id === calm));
        const before = [await count(ITEM), await count(STAND)];
        await nudged('item kg');
        await nudged('stand Gale');
        assert.deepEqual([await count(ITEM), await count(STAND)], before);
        const { rows: runs } = await pool.query(
          "SELECT status, to_jsonb(r)::text AS all FROM platform.workflow_runs r WHERE status NOT IN ('SUCCEEDED','COMPLETED') ORDER BY 1",
        );
        t.diagnostic(`runs: ${J(runs)}`);
      });

      await t.test('they come back, with all that was typed', async () => {
        await desk.publish(turnAll(true));
        const text = visibleText(await page('item_detail', old.recordId));
        assert.match(text, /metre/u);
        assert.match(
          visibleText(await page('custom_kite_stand_detail', older.recordId)),
          /Keep dry[\s\S]*Gale|Gale[\s\S]*Keep dry/u,
        );
        assert.match(await change('item_create', newItem('No unit again')), /required|missing/u);
        assert.equal(
          await change('custom_kite_stand_create', newStand('Wild again', { [stand('wind')]: gale })),
          'succeeded',
        );
        const again = await nudged('item kg');
        assert.equal(await value(ITEM, again, item('base_unit')), 'kg');
      });
    } finally {
      await desk.close();
    }
  }, release as never);
});
