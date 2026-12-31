// postgres-suite: postgres-963 (estimate 300 s)
/**
 * CHANGE-MUST: a box that older records may lack is asked of every new one,
 * whichever way it is made: a form, a file, a button, an app outside, a
 * workflow of the company's own that was written before, and an engine with an
 * insert of its own. Each is pressed, on record types that no code names.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import {
  applyCustomizationPatches,
  customPermissionBindings,
  CustomizationPatchSchema,
  deriveLineStockIds,
  draftLinkedDocument,
  preparePatchForRecording,
} from '../../packages/customization/src/index.js';
import { createComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { worldOver } from '../agent/agent-world.js';
import { receivePricedStock } from '../helpers/builder-priced-receipt.js';
import {
  authoredWith,
  baseAuthored,
  NS,
} from '../helpers/change-history-fixture.js';
import {
  firstPartyAuthored,
  migrationsDirectory,
} from '../helpers/customization-fixture.js';
import { said, takesFile, withShop } from '../helpers/file-import-world.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { formOf, sender } from '../helpers/posted-form.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { withSignedApp } from '../helpers/signed-app-world.js';
import { flowDesk } from '../helpers/workflow-flow-desk.js';
import { probeAfterYes } from '../helpers/workflow-flow-walls.js';

type Json = Record<string, unknown>;
const LONG = { timeout: 1_200_000 };
const entity = (type: string) => `${NS}:entity.custom_${type}`;
const field = (type: string, name: string) =>
  `${NS}:field.custom_${type}_${name}`;
const link = (type: string, name: string) =>
  `${NS}:relation.custom_${type}_${name}`;
const text = { type: 'text' } as const;
const marked = { ...text, required: true, olderRecords: 'newOnly' } as const;
const type = (label: string, fields: object[]) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', ...text, required: true }, ...fields],
});
/** Whatever the way: refused, and by the name or the ID of the box. */
const names = (box: string, id: string) => (error: unknown) => {
  const one = error as Error & {
    code?: string;
    subjectId?: string;
    cause?: Error & { subjectId?: string; code?: string };
  };
  const told = [
    one.code,
    one.message,
    one.subjectId,
    one.cause?.code,
    one.cause?.message,
    one.cause?.subjectId,
  ].join(' ');
  assert.match(told, /MODULE_REQUIRED_FIELD/u, told);
  assert.ok(told.includes(box) || told.includes(id), told);
  return true;
};

test('a form, a file and a button', LONG, async (t) => {
  const paint = link('swatch', 'paint');
  const authored = authoredWith([
    type('Paint', [{ label: 'Shade', ...text }]),
    type('Swatch', [{ label: 'Colour', ...marked }]),
    {
      kind: 'addLink',
      entity: entity('swatch'),
      label: 'Paint',
      target: entity('paint'),
      required: true,
      olderRecords: 'newOnly',
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Make a swatch',
      source: entity('paint'),
      target: {
        kind: 'create',
        entity: entity('swatch'),
        backLink: paint,
        header: [
          { from: field('paint', 'name'), to: field('swatch', 'name') },
          { from: field('paint', 'shade'), to: field('swatch', 'colour') },
        ],
        repeat: 'eachPress',
      },
    },
    takesFile(entity('swatch')),
  ]);
  authored.package = baseAuthored().package;
  const release = rentalApplication(
    authored as never,
    customPermissionBindings(authored),
  );
  await withShop(async (w) => {
    const { app, invoke, scope } = w.f;
    const count = async () => (await w.live(entity('swatch'))).length;
    const make = async (name: string, shade: string) =>
      (await w.add('custom_paint', { name, shade }, {}, 'manager')).recordId;
    const red = await make('Rust', 'red');
    const bare = await make('Bare', '');
    const add = (values: object, links: object) =>
      w.add('custom_swatch', values, links, 'manager');

    await t.test('sent past the form', async () => {
      await assert.rejects(
        add({ name: 'one' }, { paint: red }),
        names('Colour', field('swatch', 'colour')),
      );
      await assert.rejects(
        add({ name: 'one', colour: 'red' }, {}),
        (error: unknown) => {
          const { code, subjectId } = error as {
            code: string;
            subjectId: string;
          };
          assert.equal(code, 'MODULE_REQUIRED_RELATION_MISSING');
          assert.equal(subjectId, paint);
          return true;
        },
      );
      await add({ name: 'one', colour: 'red' }, { paint: red });
      assert.equal(await count(), 1);
    });
    await t.test('the form a person fills in', async () => {
      const { open, send } = sender(app.baseUrl, {
        cookie: 'northstar-demo-actor=manager',
      });
      const page = `/?surface=${NS}:surface.custom_swatch_form&${['get', 'list']
        .map(
          (how) =>
            `${encodeURIComponent(`${NS}:parameter.custom_swatch_${how}_legal_entity_scope`)}=${scope}`,
        )
        .join('&')}`;
      const shown = await open(page);
      const box = new RegExp(
        `<input[^>]*name="value:${field('swatch', 'colour').replaceAll('.', '\\.')}"[^>]*>`,
        'u',
      ).exec(shown)?.[0];
      assert.match(box ?? 'no box', / required/u, box);
      const answer = await send(formOf(shown, 'surface-record-form'), {
        [`value:${field('swatch', 'name')}`]: 'two',
        [`value:${field('swatch', 'colour')}`]: '',
        [`relation:${paint}`]: red,
      });
      assert.equal(answer.status, 422, said(answer.html));
      assert.match(said(answer.html), /Colour/u);
      assert.equal(await count(), 1);
    });
    await t.test('a file', async () => {
      // One that has no column for it is told so before a row is read.
      const without = await w.press(
        'custom_swatch',
        'check',
        'Name,Paint\r\nthree,Rust\r\n',
      );
      assert.match(said(without.html), /Colour/u);
      assert.doesNotMatch(said(without.html), /1 of 1 rows? (is|are) good/u);
      const { html } = await w.press(
        'custom_swatch',
        'check',
        'Name,Colour,Paint\r\nthree,,Rust\r\nfour,red,Rust\r\n',
      );
      assert.match(said(html), /1 of 2 rows are good/u, said(html));
      assert.equal(await count(), 1);
    });
    await t.test('a button', async () => {
      const press = (from: string) =>
        invoke(
          'custom_paint_swatch_generate',
          { recordId: from, expectedRevision: 1 },
          randomUUID(),
          'manager',
        );
      await assert.rejects(
        press(bare),
        names('Colour', field('swatch', 'colour')),
      );
      assert.equal(await count(), 1);
      await press(red);
      assert.equal(await count(), 2);
    });
  }, release);
});

test('an app outside', LONG, () =>
  withSignedApp(
    [
      {
        kind: 'saveStaffRole',
        role: {
          roleKey: 'yard-app',
          label: 'Yard app',
          applicationPermissions: ['create', 'read', 'update'].map(
            (name) => `${NS}:permission.custom_zibbet_${name}`,
          ),
          choices: ['app', 'appAlone'],
        },
      },
    ],
    async (app) => {
      await app.goLive({
        kind: 'addField',
        entity: entity('zibbet'),
        field: { label: 'Colour', ...marked },
      });
      assert.equal(await app.choose(), 'needsPasskey');
      await app.sign();
      const make = async (key: string, values: Json) => {
        await app.forgetCalls();
        const { status, body } = await app.call(
          app.connection,
          app.key,
          { act: `${NS}:operation.custom_zibbet_create`, key, values },
          { path: 'do' },
        );
        return { status, body: JSON.stringify(body) };
      };
      const name = { [field('zibbet', 'name')]: 'Alder' };
      const without = await make('make-without-colour', name);
      console.log('# an app without', without.status, without.body);
      assert.ok(without.status >= 400 && without.status < 500, without.body);
      assert.match(without.body, /colour/iu);
      const all = await make('make-with-colour', {
        ...name,
        [field('zibbet', 'colour')]: 'green',
      });
      assert.equal(all.status, 200, all.body);
    },
  ),
);

test('a workflow that was written before the must', LONG, () =>
  withEphemeralPostgres(
    'older-workflow',
    async ({ connection, pool }) => {
      const desk = await flowDesk(connection, pool, 'older-workflow', [
        'quillon',
        'probe',
      ]);
      try {
        await desk.automate(probeAfterYes());
        const asked = async (name: string) => {
          const { recordId } = await desk.world.create('custom_quillon', {
            name,
          });
          await desk.work();
          const { rows } = await desk.approver((answers, view) =>
            answers.open(view, { record: recordId }),
          );
          return { rows, runs: await desk.runs(recordId) };
        };
        const before = await asked('Before');
        assert.equal(before.rows.length, 1, 'the workflow does not run at all');
        const drafted = await desk.service.draft(
          {
            kind: 'addField',
            entity: entity('probe'),
            field: { label: 'Colour', ...marked },
          },
          'visualBuilder',
        );
        assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
        // Whoever approves it reads that the workflow rests, and why.
        const words = JSON.stringify(drafted);
        console.log('# read before the yes', words.slice(0, 2500));
        await desk.service.approve(
          drafted.patchId,
          drafted.workflowReviewDigest,
        );
        const live = await desk.service.activate(drafted.patchId);
        assert.equal(live.status, 'activated', JSON.stringify(live));
        const after = await asked('After');
        console.log('# after', JSON.stringify(after).slice(0, 600));
        assert.equal(after.rows.length, 0);
        const { workflows } = (await desk.service.status()) as unknown as {
          workflows?: unknown;
        };
        console.log('# what Customize says', JSON.stringify(workflows));
        const { rows } = await pool.query(
          `SELECT 1 FROM platform.trust_business_change_documents
            WHERE tenant_id=$1 AND record_type=$2 AND revision=1
              AND changes::text LIKE '%First probe%'`,
          [desk.tenantId, entity('probe')],
        );
        assert.equal(rows.length, 0, 'a probe was made without its colour');
      } finally {
        await desk.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);

test('an engine that writes its records itself', LONG, async () => {
  const source = 'custom_outgoing_requests';
  const ns = `${NS}:`;
  const ids = deriveLineStockIds(`${ns}entity.${source}_lines`);
  const drafted = CustomizationPatchSchema.parse(
    draftLinkedDocument(
      firstPartyAuthored,
      `${ns}entity.location`,
      'Outgoing requests',
      'number',
      {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        headerReference: { label: 'Customer', target: `${ns}entity.party` },
        reference: { label: 'Product', target: `${ns}entity.item` },
        stock: 'demandAndTakeWithCost',
      },
    ),
  );
  const applied = applyCustomizationPatches(
    firstPartyAuthored,
    [
      preparePatchForRecording(drafted),
      preparePatchForRecording(
        CustomizationPatchSchema.parse({
          kind: 'addField',
          entity: ids.slipEntityId,
          field: { label: 'Colour', ...marked },
        }),
      ),
    ],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  await withEphemeralPostgres(
    'older-engine',
    async ({ connection }) => {
      const runtime = await createComposedApplicationRuntime({
        compiledApplication: rentalApplication(
          applied.authored as never,
          customPermissionBindings(applied.authored),
        ),
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'older-engine',
        migrationsDirectory,
        inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        localDemoIdentity: true,
        queryPolicyNarrowing: 'none',
        capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
        writeInvariants: INVENTORY_WRITE_INVARIANTS,
      });
      try {
        const world = worldOver(runtime, String(connection.database));
        const made = async (local: string, values: Json, links: Json = {}) =>
          (await world.create(local, values as never, links as never)).recordId;
        /** One that all companies share. */
        const shared = async (local: string, values: Json) => {
          const recordId = randomUUID();
          await world.invoke(`${local}_create`, {
            recordId,
            relations: {},
            values: Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                `${ns}field.${local}_${key}`,
                value,
              ]),
            ) as never,
          });
          return recordId;
        };
        const location = await shared('location', {
          code: 'MAIN',
          name: 'Main',
          type: `${ns}option.warehouse`,
        });
        const customer = await shared('party', {
          number: 'C-01',
          name: 'Account A',
          contact_summary: 'Agreed terms',
        });
        const product = await shared('item', {
          sku: 'UNIT-1',
          name: 'Sample',
          base_unit: 'EA',
        });
        await receivePricedStock(world, product, location);
        const recordId = await made(
          source,
          { name: 'Job 1' },
          { customer, location },
        );
        await made(
          `${source}_lines`,
          { line_number: '1', description: 'Part', requested: '6' },
          { parent: recordId, product },
        );
        await world.invoke(`${source}_action_open`, {
          recordId,
          expectedRevision: 1,
        });
        const told = await world
          .invoke(ids.takeOperationId.slice(`${ns}operation.`.length), {
            recordId,
          })
          .then(
            (done) => JSON.stringify(done),
            (error: Error & { cause?: Error }) =>
              `${error.message} ${error.cause?.message ?? ''}`,
          );
        console.log('# the engine', told.slice(0, 600));
        assert.match(told, /Colour/u);
        assert.doesNotMatch(told, /"outcome":"succeeded"/u);
      } finally {
        await runtime.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
