// postgres-suite: postgres-657 (estimate 220 s)
/**
 * PARTNER-CODES-1 in Chromium, on a made-up garden's types: a crate for grower
 * Bo finds what Bo calls "4711", a crate for Ada something else, and one for
 * nobody shows both with whose they are. A code nobody has is remembered with
 * one yes. The crate's paper says each grower's own code and words. Twenty
 * thousand codes are found as fast as a name.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { paperTargets } from '../helpers/paper-names-design.js';
import {
  entity,
  field,
  gardenTypes,
  link,
  TAGS_ARE_CODES,
} from '../helpers/partner-codes-types.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

const N = 'northstar.app:';
const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const TYPES = parsed({
  kind: 'changeSet',
  patches: [...gardenTypes(), TAGS_ARE_CODES],
});
const applied = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  [TYPES],
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const targets = paperTargets(applied.authored);
/** What a paper may show beside a line, by the words of the lists. */
const offered = targets
  .find(({ entityId }) => entityId === entity('crate'))!
  .tables.flatMap(({ names }) => names ?? []);
const place = (label: string) => {
  const one = offered.find((name) => name.label === label);
  assert.ok(one, offered.map((name) => name.label).join('\n'));
  return one.fieldId;
};
const PAPER = draftDocumentTemplate(targets, {
  kind: 'addDocumentTemplateRevision',
  entity: entity('crate'),
  templateEdit: {
    label: 'Crate slip',
    documentKind: 'workOrder',
    identityField: field('crate_name'),
    fields: [field('crate_name')],
    table: {
      relation: link('crate_lines_parent'),
      label: 'In the crate',
      columns: [
        field('crate_lines_how_many'),
        place('Bulb · Name'),
        place('Bulb · Mark of Grower'),
        place('Bulb · Their words of Grower'),
      ],
    },
    format: { currency: 'CAD' },
  },
});

test(
  'a partner’s codes in boxes, on papers and learned, by clicking',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'partner-codes-clicks',
      async ({ connection: c, pool }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease([TYPES, parsed(PAPER)]),
          databaseUrl,
          port: 0,
          tenantSlug: 'partner-codes-clicks',
          documentDemoScanner: true,
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const add = async (
            of: string,
            values: Record<string, string>,
            links: Record<string, string> = {},
          ) => (await world.create(`custom_${of}`, values, links)).recordId;
          const ada = await add('grower', { name: 'Ada' });
          const bo = await add('grower', { name: 'Bo' });
          const hinge = await add('bulb', { name: 'Hinge' });
          const bolt = await add('bulb', { name: 'Bolt' });
          const tag = (
            grower: string,
            bulb: string,
            mark: string,
            words?: string,
          ) =>
            add(
              'tag',
              { mark, ...(words && { their_words: words }) },
              { grower, bulb },
            );
          await tag(ada, hinge, '4710', 'Old door bulb');
          await tag(ada, hinge, '4711', 'Door bulb');
          await tag(bo, hinge, 'HX-9');
          await tag(bo, bolt, '4711');
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const form = (of: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.custom_${of}_form&${N}parameter.custom_${of}_get_legal_entity_scope=${COMPANY}`,
            );
          const box = (name: string | RegExp) =>
            page.getByRole('combobox', { name });
          const options = page.locator('[data-reference-popup] [role=option]');
          /** Types it, and reads what the box offers once its search answered. */
          const look = async (name: string | RegExp, text: string) => {
            const field = page
              .locator('[data-reference-field]')
              .filter({ has: box(name) });
            // The answer to exactly these words, and not to an empty box.
            const answered = page.waitForResponse((response) => {
              const sent = new URLSearchParams(
                response.request().postData() ?? '',
              );
              return [...sent].some(
                ([key, value]) =>
                  key.startsWith('draftSearch:') && value === text,
              );
            });
            await box(name).fill(text);
            await answered;
            await field.and(page.locator(':not([aria-busy])')).waitFor();
            return (await field.locator('[role=option]').allInnerTexts()).map(
              (one) => one.replace(/\s+/gu, ' ').trim(),
            );
          };
          const crateFor = async (grower: string | null) => {
            await form('crate');
            await page.getByLabel(/^Name/u).fill('Crate');
            if (grower) {
              await look('Grower', grower);
              await options.filter({ hasText: grower }).first().click();
              await page
                .locator('[data-reference-value]:not([value=""])')
                .first()
                .waitFor({ state: 'attached' });
            }
            await page
              .getByRole('button', { name: 'Add line', exact: true })
              .click();
            await box('Line 1 bulb').waitFor();
          };

          await t.test('each partner finds its own thing, marked', async () => {
            await crateFor('Bo');
            assert.deepEqual(await look('Line 1 bulb', '4711'), [
              'Bolt 4711 at Bo',
            ]);
            await crateFor('Ada');
            assert.deepEqual(await look('Line 1 bulb', '4711'), [
              'Hinge 4711 at Ada',
            ]);
            // What begins with it, after what is exactly it.
            assert.deepEqual(await look('Line 1 bulb', '471'), [
              'Hinge 4710 at Ada, 4711 at Ada',
            ]);
            await crateFor(null);
            assert.deepEqual((await look('Line 1 bulb', '4711')).sort(), [
              'Bolt 4711 at Bo',
              'Hinge 4711 at Ada',
            ]);
          });

          await t.test('a new code is remembered with one yes', async () => {
            await crateFor('Bo');
            assert.deepEqual(await look('Line 1 bulb', 'B-77'), []);
            await look('Line 1 bulb', 'Hinge');
            await options.filter({ hasText: 'Hinge' }).first().click();
            const offer = page.locator('[data-learn-code]');
            await offer.waitFor();
            assert.match(
              await offer.innerText(),
              /“B-77” is not known at Bo\. Is it what they call Hinge\?/u,
            );
            await offer
              .getByRole('button', { name: 'Remember B-77 as Hinge' })
              .click();
            await page.locator('[data-learned-code]').waitFor();
            await crateFor('Bo');
            assert.deepEqual(await look('Line 1 bulb', 'b-77'), [
              'Hinge B-77 at Bo',
            ]);
          });

          await t.test(
            'a scan and a list to choose from know it too',
            async () => {
              await crateFor('Bo');
              await page.locator('h1').first().click();
              await scannerTypes(page, '4711', 'Enter');
              await page
                .locator('[data-scan-did]', { hasText: 'Bolt' })
                .waitFor();
              await form('bed');
              await page
                .locator('select[name$="custom_bed_grower"]')
                .selectOption({ label: 'Ada' });
              const code = page.getByLabel('Find bulb by a code');
              await code.fill('4711');
              await code.press('Enter');
              const chosen = page.locator('select[name$="custom_bed_bulb"]');
              await page.waitForFunction(
                (id) =>
                  document.querySelector<HTMLSelectElement>(
                    'select[name$="custom_bed_bulb"]',
                  )?.value === id,
                hinge,
              );
              assert.equal(await chosen.inputValue(), hinge);
            },
          );

          await t.test(
            'the paper says the partner’s code and words',
            async () => {
              const slip = async (grower: string | null) => {
                const crate = await add(
                  'crate',
                  { name: 'Crate' },
                  grower ? { grower } : {},
                );
                for (const [number, bulb] of [hinge, bolt].entries())
                  await add(
                    'crate_lines',
                    { line_number: String(number + 1), how_many: '3' },
                    { parent: crate, bulb },
                  );
                const ask = async (more: Record<string, string>) => {
                  const url = new URL('/documents', app.baseUrl);
                  url.search = new URLSearchParams({
                    surface: `${N}surface.custom_crate_detail`,
                    record: crate,
                    company: COMPANY,
                    template: PAPER.templateId,
                    ...more,
                  }).toString();
                  const answer = await fetch(url, {
                    method: more.mode === 'generate' ? 'POST' : 'GET',
                    headers: {
                      origin: app.baseUrl,
                      cookie: 'northstar-demo-actor=manager',
                    },
                  });
                  assert.ok(answer.ok, await answer.clone().text());
                  return answer;
                };
                const kept = (await (
                  await ask({ mode: 'generate', retryKey: randomUUID() })
                ).json()) as { versionId: string; linkId: string };
                const file = await ask({
                  mode: 'download',
                  version: kept.versionId,
                  link: kept.linkId,
                });
                return documentPdfText(Buffer.from(await file.arrayBuffer()));
              };
              const forAda = await slip(ada);
              // Of two codes for one bulb the last one.
              assert.match(forAda, /Hinge\s+4711\s+Door bulb/u, forAda);
              assert.doesNotMatch(forAda, /4710|Old door|HX-9/u);
              const forBo = await slip(bo);
              assert.match(forBo, /Hinge\s+B-77/u, forBo);
              assert.match(forBo, /Bolt\s+4711/u, forBo);
              const forNobody = await slip(null);
              assert.match(forNobody, /Hinge/u);
              assert.doesNotMatch(forNobody, /4711|B-77|Door/u, forNobody);
            },
          );

          await t.test('twenty thousand codes, as fast as a name', async () => {
            const table = physicalNameFor('table', entity('tag'));
            const { rows: columns } = await pool.query<{ column_name: string }>(
              `SELECT column_name FROM information_schema.columns
                WHERE table_schema='north_star_module' AND table_name=$1
                  AND is_generated='NEVER'`,
              [table],
            );
            const names = columns.map(({ column_name: name }) => name);
            const { rows: one } = await pool.query<Record<string, unknown>>(
              `SELECT * FROM north_star_module.${table} WHERE archived_at IS NULL LIMIT 1`,
            );
            const mark = names.find((name) =>
              ['4710', '4711', 'HX-9', 'B-77'].includes(String(one[0]![name])),
            )!;
            const id = names.find((name) => /record_id/u.test(name))!;
            await pool.query(
              `INSERT INTO north_star_module.${table} (${names.join(',')})
               SELECT ${names
                 .map((name) =>
                   name === id
                     ? 'gen_random_uuid()'
                     : name === mark
                       ? "'Z-' || n"
                       : `t.${name}`,
                 )
                 .join(',')}
                 FROM (SELECT * FROM north_star_module.${table} WHERE archived_at IS NULL LIMIT 1) t,
                      generate_series(1, 20000) n`,
            );
            await pool.query(`ANALYZE north_star_module.${table}`);
            await crateFor(null);
            const time = async (text: string) => {
              const all: number[] = [];
              for (let at = 0; at < 5; at += 1) {
                await look('Line 1 bulb', 'nothing');
                const from = performance.now();
                const [first] = await look('Line 1 bulb', text);
                all.push(performance.now() - from);
                assert.ok(first, text);
              }
              return all.sort((a, b) => a - b)[2]!;
            };
            const byName = await time('Hinge');
            const byCode = await time('Z-19999');
            t.diagnostic(
              `by name ${byName.toFixed(0)} ms, by code ${byCode.toFixed(0)} ms`,
            );
            assert.ok(
              byCode < byName + 500,
              `${String(byCode)} against ${String(byName)}`,
            );
          });
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
