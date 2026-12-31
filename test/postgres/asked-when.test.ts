// postgres-suite: postgres-1080 (estimate 60 s)
/**
 * OUTSIDE-1-A1 on PostgreSQL: a thing an action asks only of some records, by
 * an amount, a day, the lines, the record a line names and the record a link
 * names. Made-up types only; no code names them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  asks,
  compares,
  DEAR,
  field,
  money,
  NOTE,
  operation,
  option,
  NS,
  own,
  PLONK_IS_AGREED,
  PLONK_NAMED,
  QUILLON,
  relation,
  SET,
  text,
  through,
  today,
  TOTAL_ABOVE,
  ZIBBET,
  ZIBBET_DESIGN,
} from '../helpers/asked-when-design.js';
import { fieldsOf } from '../helpers/monthly-books-world.js';
import { tickedButton } from '../helpers/ticked-buttons.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const NAME = 'asked-when';
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** Asks for the day at the press, and writes it. */
const HAND_IN = {
  kind: 'extendLifecycle',
  entity: ZIBBET,
  states: [{ label: 'Handed in' }],
  transitions: [
    {
      label: 'Hand in',
      from: 'Draft',
      to: 'Handed in',
      asks: [field('custom_zibbet_fee')],
    },
  ],
};
const FEE = (value: string) =>
  compares(own('custom_zibbet_fee'), 'greaterThan', money(value));
const CHAIN = [
  ...ZIBBET_DESIGN,
  HAND_IN,
  // Send: a note above 1,000 altogether, the Plonk when a Gadget is dear, a
  // reason when it comes back within a week.
  asks(NOTE, TOTAL_ABOVE('1000')),
  asks(PLONK_NAMED, DEAR()),
  asks(
    { kind: 'textGiven', field: field('custom_zibbet_reason') },
    compares(own('custom_zibbet_back_on'), 'lessThan', today(7)),
  ),
  // Hand in writes the fee it goes by.
  asks(NOTE, FEE('100'), { action: 'Hand in' }),
  // Finish: its own step agrees the Plonk, and the note goes by that.
  {
    kind: 'addLinkedStep',
    entity: ZIBBET,
    action: 'Finish',
    link: relation('custom_zibbet_plonk'),
    operation: operation('custom_plonk_action_agree'),
  },
  asks(
    {
      kind: 'whenThen',
      then: { kind: 'field', field: field('custom_zibbet_note'), is: 'filled' },
    },
    PLONK_IS_AGREED,
    { action: 'Finish' },
  ),
  // A photo only above 1,000: a guard that reads evidence, as a signature does.
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: QUILLON,
        fieldId: field('custom_quillon_photo'),
        label: 'Photo',
        maxCount: 5,
        required: false,
        allowedCategoryIds: [`${NS}:category.custom_quillon_photo`],
      },
      {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: `${NS}:category.custom_quillon_photo`,
        entityId: QUILLON,
        fieldId: field('custom_quillon_photo'),
        label: 'Any',
        contentTypes: ['image/jpeg'],
        maxBytes: 5_000_000,
        maxCount: 5,
        required: false,
        retentionClass: `${NS}:retention.standard`,
        visibility: 'internal',
        documentExpiryDate: null,
      },
    ],
  },
  {
    kind: 'extendLifecycle',
    entity: QUILLON,
    states: [{ label: 'Filed' }],
    transitions: [{ label: 'File it', from: 'Draft', to: 'Filed' }],
  },
  {
    kind: 'guardMove',
    entity: QUILLON,
    action: 'File it',
    requires: { kind: 'filesGiven', field: field('custom_quillon_photo') },
    askedWhen: compares(
      own('custom_quillon_fee'),
      'greaterThan',
      money('1000'),
    ),
  },
  // Only a warning, and only above 100.
  {
    kind: 'guardMove',
    entity: QUILLON,
    action: 'Open it',
    requires: {
      kind: 'linkedIn',
      link: relation('custom_quillon_plonk'),
      states: ['Agreed'],
      whenEmpty: 'allow',
    },
    otherwise: 'warn',
    askedWhen: compares(own('custom_quillon_fee'), 'greaterThan', money('100')),
  },
  // On a type without lines, by what the linked record says.
  {
    kind: 'guardMove',
    entity: QUILLON,
    action: 'Open it',
    requires: { kind: 'textGiven', field: field('custom_quillon_note') },
    askedWhen: compares(
      through('custom_quillon_plonk', 'custom_plonk_kind'),
      'equal',
      text(option('custom_plonk_kind_new')),
    ),
  },
];

/** A button that files every ticked Quillon, each by itself. */
const FILE_THEM = () => {
  const made = applyCustomizationPatches(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Record<string, unknown>,
    CHAIN.map(parsed),
  );
  assert.ok(made.status === 'applied', JSON.stringify(made));
  return tickedButton(made.authored as Record<string, unknown>, {
    list: `${NS}:surface.custom_quillon_list`,
    label: 'File them',
    action: operation('custom_quillon_action_file_it'),
    together: 'each',
  });
};
const parsed = (patch: unknown) => {
  const read = parseCustomizationPatch(patch);
  assert.ok(read.status === 'parsed', JSON.stringify([patch, read]));
  return read.patch;
};

test('asked only when', { timeout: 900_000 }, async (t) => {
  await withEphemeralPostgres(
    NAME,
    async ({ connection: c, pool }) => {
      const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: NAME,
        compiledApplication: installableRelease(
          [...CHAIN, FILE_THEM()].map(parsed),
        ),
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const world = worldOver(app.runtime, String(c.database));
      const made = async (
        local: string,
        values: Readonly<Record<string, string | null>>,
        links: Readonly<Record<string, string>> = {},
      ) => {
        const recordId = randomUUID();
        const result = await world.invoke(`custom_${local}_create`, {
          recordId,
          legalEntityId: COMPANY,
          values: Object.fromEntries(
            Object.entries(values).map(([name, value]) => [
              field(`custom_${local}_${name}`),
              value,
            ]),
          ),
          relations: Object.fromEntries(
            Object.entries(links).map(([name, to]) => [
              relation(`custom_${local}_${name}`),
              to,
            ]),
          ),
        });
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
        return recordId;
      };
      let at = 0;
      const line = (zibbet: string, amount: string | null, gadget?: string) =>
        made(
          'zibbet_lines',
          { line_number: String((at += 1)), amount },
          { parent: zibbet, ...(gadget && { gadget }) },
        );
      const write = async (
        local: string,
        recordId: string,
        patch: Readonly<Record<string, string | null>>,
      ) => {
        const { revision } = await world.read(`custom_${local}`, recordId);
        const result = await world.invoke(`custom_${local}_update`, {
          recordId,
          expectedRevision: revision,
          patch: Object.fromEntries(
            Object.entries(patch).map(([name, value]) => [
              field(`custom_${local}_${name}`),
              value,
            ]),
          ),
        });
        assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
      };
      /** What the press says: done, or why not. */
      const press = async (
        local: string,
        recordId: string,
        action: string,
        patch?: Readonly<Record<string, string>>,
      ) => {
        const { revision } = await world.read(`custom_${local}`, recordId);
        return world
          .invoke(`custom_${local}_action_${action}`, {
            recordId,
            expectedRevision: revision,
            ...(patch && { arguments: patch }),
          })
          .then(
            (result) => String(result.outcome),
            (error: unknown) => (error as Error).message,
          );
      };
      let zibbets = 0;
      const zibbet = (values = {}, links = {}) => {
        zibbets += 1;
        return made(
          'zibbet',
          { name: 'Z', back_on: '2099-01-01', ...values },
          links,
        );
      };
      const NO_NOTE = /“Note” on Z is empty/u;
      const NO_PLONK = /“Plonk” must be filled in/u;
      const NO_REASON = /“Reason” on Z is empty/u;
      const cheap = await made('gadget', { name: 'G', worth: '50000' });
      const dear = await made('gadget', { name: 'D', worth: '50000.01' });
      const plonk = (kind: 'known' | 'new' = 'known', name = 'P') =>
        made('plonk', { name, kind: option(`custom_plonk_kind_${kind}`) });
      try {
        await t.test('by a total of its lines', async () => {
          const small = await zibbet();
          await line(small, '400', cheap);
          await line(small, '600', cheap);
          assert.equal(await press('zibbet', small, 'send'), 'succeeded');
          const large = await zibbet();
          await line(large, '400', cheap);
          await line(large, '600.01', cheap);
          assert.match(await press('zibbet', large, 'send'), NO_NOTE);
          await write('zibbet', large, { note: 'Agreed by phone' });
          assert.equal(await press('zibbet', large, 'send'), 'succeeded');
        });

        await t.test('by the record any of its lines names', async () => {
          const one = await zibbet();
          await line(one, '1', cheap);
          const last = await line(one, '1', dear);
          assert.match(
            await press('zibbet', one, 'send'),
            NO_PLONK,
            'OUTSIDE-1-A1 guard',
          );
          // A line that was taken off is no line any more.
          const { revision } = await world.read('custom_zibbet_lines', last);
          await world.invoke('custom_zibbet_lines_archive', {
            recordId: last,
            expectedRevision: revision,
          });
          assert.equal(
            await press('zibbet', one, 'send'),
            'succeeded',
            'OUTSIDE-1-A1 taken off',
          );
          const two = await zibbet({}, { plonk: await plonk() });
          await line(two, '1', dear);
          assert.equal(await press('zibbet', two, 'send'), 'succeeded');
        });

        await t.test('by a day, the company’s own', async () => {
          const near = await zibbet({
            back_on: new Date(Date.now() + 2 * 86_400_000)
              .toISOString()
              .slice(0, 10),
          });
          await line(near, '1', cheap);
          assert.match(await press('zibbet', near, 'send'), NO_REASON);
        });

        await t.test('what cannot be told is asked', async () => {
          const empty = await zibbet({ back_on: null });
          await line(empty, '1', cheap);
          assert.match(await press('zibbet', empty, 'send'), NO_REASON);
          const bare = await zibbet();
          await line(bare, '1');
          assert.match(
            await press('zibbet', bare, 'send'),
            NO_PLONK,
            'OUTSIDE-1-A1 guard unknown',
          );
        });

        await t.test('by what the action itself writes', async () => {
          const up = await zibbet({ fee: '5' });
          assert.match(
            await press('zibbet', up, 'hand_in', {
              [field('custom_zibbet_fee')]: '100.01',
            }),
            NO_NOTE,
          );
          assert.equal(
            (await world.read('custom_zibbet', up)).values[
              field('custom_zibbet_fee')
            ],
            '5.00',
            'nothing was written',
          );
          const down = await zibbet({ fee: '500' });
          assert.equal(
            await press('zibbet', down, 'hand_in', {
              [field('custom_zibbet_fee')]: '100',
            }),
            'succeeded',
          );
        });

        await t.test('a file only of some', async () => {
          const filed = async (fee: string) =>
            press(
              'quillon',
              await made('quillon', { name: 'Q', fee }),
              'file_it',
            );
          assert.equal(await filed('1000'), 'succeeded');
          assert.match(await filed('1000.01'), /“Photo”/u, 'OUTSIDE-1-A1 file');
        });

        await t.test('of many records at once, each by itself', async () => {
          const at: string[] = [];
          for (const [name, fee] of [
            ['QA', '1000'],
            ['QB', '1000.01'],
            ['QC', '5'],
          ] as const)
            at.push(await made('quillon', { name, fee }));
          const url = new URL('/', app.baseUrl);
          url.searchParams.set('surface', `${NS}:surface.custom_quillon_list`);
          url.searchParams.set(
            `${NS}:parameter.custom_quillon_list_legal_entity_scope`,
            COMPANY,
          );
          const page = async (body?: Readonly<Record<string, string>>) => {
            const answer = await fetch(url, {
              headers: {
                ...manager.headers,
                ...(body && { origin: url.origin }),
              },
              ...(body && { method: 'POST', body: new URLSearchParams(body) }),
            });
            const html = await answer.text();
            return /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
          };
          const list = await page();
          const ticks = Object.fromEntries(
            at.map((one) => [
              `tick_${one}`,
              new RegExp(
                `name="tick_${one}" type="checkbox" value="([^"]+)"`,
                'u',
              ).exec(list)![1]!,
            ]),
          );
          const read = await page({ tickButton: 'File them', ...ticks });
          // Before the yes: who is left out, and why.
          assert.match(
            read,
            /Left out[\s\S]*QB[\s\S]*“Photo” is empty/u,
            'OUTSIDE-1-A1 many',
          );
          await page({ ...fieldsOf(read), tickStep: 'press' });
          const stages = await Promise.all(
            at.map(async (one) =>
              Object.values(
                (await world.read('custom_quillon', one)).values,
              ).find((value) => String(value).startsWith(`${NS}:state.`)),
            ),
          );
          assert.deepEqual(
            stages.map((one) => String(one).split('quillon_')[1]),
            ['filed', 'draft', 'filed'],
            'OUTSIDE-1-A1 many',
          );
        });

        await t.test('closed in the database, alone and in a set', async () => {
          const ask = async (sql: string, values: readonly unknown[]) =>
            (await pool.query<{ said: boolean }>(sql, [...values])).rows[0]!
              .said;
          const row = (change: unknown) =>
            ask(
              'SELECT north_star_internal.staff_member_closed_part($1::jsonb) AS said',
              [JSON.stringify(change)],
            );
          const waits = (...patches: readonly unknown[]) =>
            ask(
              'SELECT north_star_internal.staff_part_waits($1,$2,$3::jsonb) AS said',
              [
                randomUUID(),
                randomUUID(),
                JSON.stringify({ kind: 'changeSet', patches }),
              ],
            );
          const link = {
            kind: 'linkedIn',
            link: relation('custom_zibbet_plonk'),
            states: ['Agreed'],
          };
          assert.equal(await row(asks(link)), false);
          for (const when of [TOTAL_ABOVE('1000'), null])
            assert.equal(await row(asks(link, when)), true, 'OUTSIDE-1-A1 row');
          const { signed, beside } = SET;
          assert.equal(await waits(signed, beside), false);
          for (const when of [TOTAL_ABOVE('1000'), null])
            assert.equal(
              await waits({ ...signed, askedWhen: when }, beside),
              true,
              'OUTSIDE-1-A1 set',
            );
        });

        await t.test('a warning too', async () => {
          const warned = async (fee: string) => {
            const recordId = await made(
              'quillon',
              { name: 'Q', fee },
              { plonk: await plonk() },
            );
            return app.runtime.entry.run(manager, (view) =>
              app.runtime.operationGateway.previewMoveWarnings(
                view,
                operation('custom_quillon_action_open_it'),
                recordId,
                COMPANY,
              ),
            );
          };
          assert.deepEqual(await warned('100'), []);
          const [told, ...more] = await warned('101');
          assert.match(told!, /Plonk P is Asked, not Agreed/u);
          assert.equal(more.length, 0);
        });

        await t.test('by what its own steps bring about', async () => {
          const agreed = await plonk();
          const one = await zibbet({}, { plonk: agreed });
          await line(one, '1', cheap);
          assert.equal(await press('zibbet', one, 'send'), 'succeeded');
          // The Plonk is not agreed yet: the step of this very action does it.
          const operationId = operation('custom_zibbet_action_finish');
          const { entry, operationGateway, operationMediation } = app.runtime;
          const said = await entry
            .run(manager, async (view) => {
              const by = operationMediation.issueInvocation(view, 'UI');
              const reviewed = await operationGateway.prepareMoveReview(
                view,
                by,
                operationId,
                one,
                COMPANY,
              );
              assert.ok(reviewed.input, JSON.stringify(reviewed));
              return operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId,
                  input: reviewed.input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant: reviewed.grant ?? null,
                },
                operationMediation.issueInvocation(view, 'UI'),
              );
            })
            .then(
              (result) => String(result.outcome),
              (error: unknown) => (error as Error).message,
            );
          assert.match(
            said,
            /“Note” must be filled in/u,
            'OUTSIDE-1-A1 own steps',
          );
          const { values } = await world.read('custom_plonk', agreed);
          assert.ok(
            Object.values(values).includes(`${NS}:state.custom_plonk_asked`),
            'the step was undone too',
          );
        });

        await t.test(
          'on a type without lines, by the linked record',
          async () => {
            const opens = async (kind: 'known' | 'new') =>
              press(
                'quillon',
                await made(
                  'quillon',
                  { name: 'Q' },
                  { plonk: await plonk(kind) },
                ),
                'open_it',
              );
            assert.equal(await opens('known'), 'succeeded');
            assert.match(await opens('new'), /“Note” on Q is empty/u);
            // No link: nobody can tell, so it is asked.
            assert.match(
              await press(
                'quillon',
                await made('quillon', { name: 'Q' }),
                'open_it',
              ),
              /“Note” on Q is empty/u,
            );
          },
        );

        await t.test(
          'whoever writes it reads of how many it is asked',
          async () => {
            const { service, close } = await openCustomizeService(options);
            try {
              const drafted = await service.draft(
                asks(PLONK_NAMED, TOTAL_ABOVE('1000')) as never,
                'visualBuilder',
              );
              assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
              assert.match(
                drafted.renderedDiff,
                /It is asked only when Total is more than CAD 1000\./u,
              );
              assert.equal(
                (drafted as { issuedBefore?: string }).issuedBefore,
                `Of the last ${String(zibbets)} Zibbet that changed last, it would be asked of 1 as they are now.`,
              );
              const never = await service.draft(
                asks(PLONK_NAMED, TOTAL_ABOVE('999999')) as never,
                'visualBuilder',
              );
              assert.match(
                String((never as { issuedBefore?: string }).issuedBefore),
                /asked of 0 as they are now\. As it is written, it would have stopped nobody/u,
              );
            } finally {
              await close();
            }
          },
        );
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
