// postgres-suite: postgres-766 (estimate 90 s)
/**
 * EXCEL-OUT-1 on a record type no line of the program names. A kennel keeps its
 * dogs in two companies and, in Customize's own change, saves one view of the
 * list as a file. The manager downloads it as an Excel file by clicking. Read
 * back with our own reader: the code keeps its zeros, a name that begins like a
 * formula stays text, the fee is money in CAD, the weight and the day are a
 * number and a date, yes or no and the choice are words. The other company gets
 * none of it, and who may not read dogs gets no file.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  readFileTables,
  type FileTable,
} from '../../packages/runtime/src/file-table.mjs';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { readApp } from '../helpers/labour-cost-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const DOGS = 'custom_kennel_dogs';
const LIST = `${N}surface.${DOGS}_list`;
const f = (local: string) => `${N}field.${DOGS}_${local}`;
const column = (local: string) => `${N}list_column.${DOGS}_list_${local}`;

const kennel: CustomizationPatch[] = [
  {
    kind: 'addRecordType',
    label: 'Kennel dogs',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Tag', type: 'text', required: true },
      { label: 'Called', type: 'text' },
      {
        label: 'Fee',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
      { label: 'Weight', type: 'decimal', scale: 2 },
      { label: 'Born on', type: 'date' },
      { label: 'Vaccinated', type: 'yesNo' },
      { label: 'Coat', type: 'choice', options: ['Short', 'Long'] },
    ],
  },
  {
    kind: 'saveListView',
    surface: LIST,
    label: 'As a file',
    columns: [
      'tag',
      'called',
      'fee',
      'weight',
      'born_on',
      'vaccinated',
      'coat',
    ].map(column),
    sort: [{ column: column('tag'), direction: 'ascending' }],
    filters: [],
    fileDates: 'DD.MM.YYYY',
  },
] as unknown as CustomizationPatch[];

const sheet = (bytes: Buffer): FileTable => {
  const read = readFileTables(bytes, 'xlsx');
  return read.tables[0]!;
};
const cells = (table: FileTable) => table.rows.map((row) => row.cells);

test(
  'EXCEL-OUT-1: a list of a made-up type leaves as an Excel file with its own types, for its own company',
  { timeout: 900_000 },
  async () => {
    const applied = applyCustomizationPatches(readApp(), kennel);
    assert.equal(applied.status, 'applied', JSON.stringify(applied));
    const authored = (
      applied as unknown as { authored: Record<string, unknown> }
    ).authored as {
      surfaces: {
        surfaceId: string;
        list?: { views: { viewId: string; file?: unknown }[] };
      }[];
      fields?: unknown;
    };
    const view = authored.surfaces
      .find((one) => one.surfaceId === LIST)!
      .list!.views.find((one) => one.file)!.viewId;

    await withEphemeralPostgres(
      'excel-out',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(kennel),
          databaseUrl,
          port: 0,
          tenantSlug: 'excel-out',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : existsSync('/usr/bin/google-chrome')
              ? { channel: 'chrome' }
              : {}),
        });
        try {
          const companyB = randomUUID();
          const second = await world.invoke('legal_entity_create', {
            recordId: companyB,
            values: {
              [`${N}field.legal_entity_code`]: 'KN-B',
              [`${N}field.legal_entity_name`]: 'Second Kennel',
              [`${N}field.legal_entity_is_default`]: false,
              [`${N}field.legal_entity_status`]: `${N}option.legal_entity_status_active`,
            },
          });
          assert.equal(second.outcome, 'succeeded', JSON.stringify(second));
          const options = (
            authored as unknown as {
              fields: {
                fieldId: string;
                fieldType: { options?: { optionId: string; label: string }[] };
              }[];
            }
          ).fields.find((field) => field.fieldId === f('coat'))!.fieldType
            .options!;
          const coat = (label: string) =>
            options.find((one) => one.label === label)!.optionId;
          const dog = async (
            company: string,
            values: Record<string, unknown>,
          ) => {
            const done = await world.invoke(`${DOGS}_create`, {
              recordId: randomUUID(),
              legalEntityId: company,
              values: Object.fromEntries(
                Object.entries(values).map(([local, value]) => [
                  f(local),
                  value,
                ]),
              ),
              relations: {},
            } as never);
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          };
          await dog(COMPANY, {
            tag: '0007',
            called: '=1+1',
            fee: '1250.5',
            weight: '31.25',
            born_on: '2024-03-09',
            vaccinated: true,
            coat: coat('Long'),
          });
          await dog(COMPANY, {
            tag: '0012',
            called: '-Rex',
            vaccinated: false,
          });
          await dog(companyB, { tag: '0099', called: 'Elsewhere' });

          const url = (company: string, more = '') =>
            `${app.baseUrl}/?surface=${LIST}&view=${encodeURIComponent(view)}&${N}parameter.${DOGS}_list_legal_entity_scope=${company}${more}`;
          const open = async (actor: 'manager' | 'buyer') => {
            const context = await browser.newContext({ acceptDownloads: true });
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            return page;
          };
          const page = await open('manager');
          await page.goto(url(COMPANY));
          const [download] = await Promise.all([
            page.waitForEvent('download'),
            page.getByRole('link', { name: 'Excel', exact: true }).click(),
          ]);
          assert.match(download.suggestedFilename(), /^kennel-dogs-.*\.xlsx$/u);
          const bytes = await readFile((await download.path())!);
          const table = sheet(bytes);
          const [head, first, other] = cells(table);
          assert.deepEqual(
            head!.map((cell) => (cell.kind === 'text' ? cell.text : cell.kind)),
            ['Tag', 'Called', 'Fee', 'Weight', 'Born on', 'Vaccinated', 'Coat'],
          );
          assert.deepEqual(first![0], { kind: 'text', text: '0007' });
          assert.deepEqual(first![1], { kind: 'text', text: '=1+1' });
          assert.equal(first![2]!.kind, 'number');
          assert.equal((first![2] as { text: string }).text, '1250.5');
          assert.match((first![2] as { format?: string }).format ?? '', /CAD/u);
          assert.equal(first![3]!.kind, 'number');
          assert.equal((first![3] as { text: string }).text, '31.25');
          assert.deepEqual(first![4], { kind: 'date', iso: '2024-03-09' });
          assert.deepEqual(first![5], { kind: 'text', text: 'Yes' });
          assert.deepEqual(first![6], { kind: 'text', text: 'Long' });
          assert.deepEqual(other![0], { kind: 'text', text: '0012' });
          assert.deepEqual(other![5], { kind: 'text', text: 'No' });
          assert.equal(other![2]?.kind ?? 'empty', 'empty');
          assert.ok(
            !JSON.stringify(cells(table)).includes('Elsewhere'),
            'the other company’s dog is in the file',
          );

          const fetched = async (actor: string, at: string) =>
            fetch(at, { headers: { cookie: `northstar-demo-actor=${actor}` } });
          // The other company has its own one dog, and none of these.
          const theirs = await fetched(
            'manager',
            url(companyB, '&export=xlsx'),
          );
          const theirText = JSON.stringify(
            cells(sheet(Buffer.from(await theirs.arrayBuffer()))),
          );
          assert.match(theirText, /Elsewhere/u);
          assert.doesNotMatch(theirText, /0007|0012/u);
          // A company that is none: no file, and no error page.
          for (const none of ['no-company', randomUUID()]) {
            const nowhere = await fetched('manager', url(none, '&export=xlsx'));
            assert.ok(nowhere.status < 500, String(nowhere.status));
            assert.doesNotMatch(
              await nowhere.text(),
              /0007|0012|Elsewhere/u,
              'a company that is none shows dogs',
            );
          }
          // Who may not read dogs gets a refusal and no file.
          const who = await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=buyer' } } as never,
            async (request) => ({
              tenant: request.tenantId,
              environment: request.environmentId,
              principal: request.principalId,
            }),
          );
          const { rowCount } = await pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at=statement_timestamp()
               FROM platform.current_policy_memberships m
              WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                AND g.resource_id=$4 AND g.revoked_at IS NULL`,
            [who.tenant, who.environment, who.principal, `${N}entity.${DOGS}`],
          );
          assert.ok(rowCount, 'the buyer held no right to dogs before');
          const refused = await fetched('buyer', url(COMPANY, '&export=xlsx'));
          assert.doesNotMatch(
            refused.headers.get('content-type') ?? '',
            /spreadsheetml/u,
          );
          assert.notEqual(refused.status, 200);
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
