// postgres-suite: postgres-826 (estimate 150 s)
/**
 * PARTNER-CODES-1 in Chromium, on a made-up garden's types: a crate for grower
 * Bo finds what Bo calls "4711", a crate for Ada something else, and one for
 * nobody shows both with whose they are. A code nobody has is remembered with
 * one yes. The crate's paper says each grower's own code and words. A hundred
 * thousand codes are found as fast as a name.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { firstPartyImmediateEdits } from '../../packages/domain/src/app/immediate-edits.js';
import { FIND_SOURCE } from '../../packages/canonical-model/src/find-source.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { BUSINESS_CALENDAR, COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { rolesOf } from '../helpers/item-cost-people.js';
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
import { readyList } from '../helpers/source-lists.js';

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
const FIND = parsed(readyList(FIND_SOURCE)(applied.authored as never));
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
          compiledApplication: installableRelease([TYPES, FIND, parsed(PAPER)]),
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
            'a scan on a saved record goes by the partner it names',
            async () => {
              // Only Ada calls a bulb so: Bolt.
              await tag(ada, bolt, '4712');
              const saved = await add(
                'crate',
                { name: 'Saved' },
                { grower: bo },
              );
              await add(
                'crate_lines',
                { line_number: '1', how_many: '1' },
                { parent: saved, bulb: hinge },
              );
              const edit = async (recordId: string) => {
                await page.goto(
                  `${app.baseUrl}/?surface=${N}surface.custom_crate_detail&record=${recordId}&${N}parameter.custom_crate_get_legal_entity_scope=${COMPANY}`,
                );
                await page
                  .getByRole('link', { name: 'Edit', exact: true })
                  .click();
                await page.locator('tr[data-draft-line]').first().waitFor();
              };
              const lines = page.locator('tr[data-draft-line]');
              const told = page.locator('[data-scan-said]');
              const did = page.locator('[data-scan-did]');
              const scan = async (code: string) => {
                await page.locator('h1').first().click();
                await scannerTypes(page, code, 'Enter');
              };
              await edit(saved);
              await scan('4712');
              const answer = page.locator('[data-scan-said], [data-scan-did]');
              await answer.waitFor();
              assert.match(
                await answer.innerText(),
                /“4712” is only a part of a name or number\. Nothing was changed/u,
              );
              assert.equal(await lines.count(), 1);
              // Both have it: it is Bo's, without a question.
              await scan('4711');
              await did.filter({ hasText: 'Bolt' }).waitFor();
              assert.match(
                await did.innerText(),
                /Bolt: line 2, How many 1, added\. Found as 4711 at Bo\./u,
              );
              assert.equal(await lines.count(), 2);
              // On its own page, which has no form, and in a pop-up over it:
              // the box of one, as every pop-up shows a link to choose.
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.custom_crate_detail&record=${saved}&${N}parameter.custom_crate_get_legal_entity_scope=${COMPANY}`,
              );
              await scan('4712');
              await told.filter({ hasText: '4712' }).waitFor();
              assert.match(await told.innerText(), /Nothing was changed/u);
              await page.evaluate(
                ([takes, ...bulbs]) => {
                  const popup = document.createElement('dialog');
                  const select = document.createElement('select');
                  select.id = 'over-it';
                  select.dataset.takes = takes!;
                  select.dataset.takesLabel = 'Bulb';
                  select.append(new Option('None', ''));
                  for (const one of bulbs) {
                    const [id, name] = one.split(' ');
                    select.append(new Option(name, id));
                  }
                  popup.append(select);
                  document.body.append(popup);
                  popup.showModal();
                },
                [entity('bulb'), `${hinge} Hinge`, `${bolt} Bolt`],
              );
              const over = page.locator('#over-it');
              await over.focus();
              await scannerTypes(page, '4711', 'Enter');
              await told
                .filter({ hasText: 'Bulb: Bolt. Found as 4711 at Bo.' })
                .waitFor();
              assert.equal(await over.inputValue(), bolt);
              await over.selectOption('');
              await scannerTypes(page, '4712', 'Enter');
              await told.filter({ hasText: '4712' }).waitFor();
              assert.equal(await over.inputValue(), '');
              // Where nobody is named, the note says whose code it was.
              const free = await add('crate', { name: 'Free' });
              await add(
                'crate_lines',
                { line_number: '1', how_many: '1' },
                { parent: free, bulb: hinge },
              );
              await edit(free);
              await scan('4712');
              await did.filter({ hasText: 'Bolt' }).waitFor();
              assert.match(
                await did.innerText(),
                /added\. Found as 4712 at Ada\./u,
              );
              // And in a box, and in a list to choose from.
              await box('Line 2 bulb').click();
              await scannerTypes(page, 'HX-9', 'Enter');
              await did.filter({ hasText: 'HX-9' }).waitFor();
              assert.match(
                await did.innerText(),
                /Hinge, by a scan\..*Found as HX-9 at Bo\./u,
              );
              await form('bed');
              await page.locator('select[name$="custom_bed_bulb"]').focus();
              await scannerTypes(page, 'HX-9', 'Enter');
              await told.filter({ hasText: 'Found as HX-9 at Bo.' }).waitFor();
            },
          );

          await t.test(
            'the paper says the partner’s code and words',
            async () => {
              let last = '';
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
                last = crate;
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
              // Who may not see codes is told what stays empty, before it is made.
              const buyer = await app.runtime.entry.run(
                { headers: { cookie: 'northstar-demo-actor=buyer' } },
                (view) => Promise.resolve(view.principalId),
              );
              const people = await rolesOf(pool, app.runtime.identity, buyer);
              await people({ company: null, without: ['custom_tag_read'] });
              const url = new URL('/documents', app.baseUrl);
              url.search = new URLSearchParams({
                surface: `${N}surface.custom_crate_detail`,
                record: last,
                company: COMPANY,
                template: PAPER.templateId,
                mode: 'generate',
                retryKey: randomUUID(),
              }).toString();
              const asked = await fetch(url, {
                method: 'POST',
                headers: {
                  origin: app.baseUrl,
                  cookie: 'northstar-demo-actor=buyer',
                },
              });
              const words = await asked.text();
              assert.ok(!asked.ok, words);
              assert.match(words, /Bulb · Mark of Grower/u);
            },
          );

          await t.test(
            'the search and the assistant say whose code it is',
            async () => {
              const found = await fetch(
                `${app.baseUrl}/?${new URLSearchParams({
                  surface: `${N}surface.custom_find_anything_list`,
                  [`${N}parameter.custom_find_anything_list_legal_entity_scope`]:
                    COMPANY,
                  q: '4711',
                }).toString()}`,
                { headers: { cookie: 'northstar-demo-actor=manager' } },
              );
              const page = (await found.text()).replace(/<[^>]+>/gu, ' ');
              assert.match(page, /Code: 4711 at Ada/u);
              assert.match(page, /Code: 4711 at Bo/u);
              const assistant = new OperationsAgentSession({
                immediateEdits: firstPartyImmediateEdits(),
                runtime: app.runtime,
                personHeaders: { cookie: 'northstar-demo-actor=manager' },
                companyId: COMPANY,
                businessCalendar: BUSINESS_CALENDAR,
                approve: () => Promise.resolve(true),
              });
              const ask = async (search: string) =>
                JSON.stringify(
                  (
                    await assistant.call('erp_discover', {
                      mode: 'resolve',
                      canonicalIds: [entity('bulb')],
                      search,
                    })
                  ).content,
                ).replaceAll('\\', '');
              const one = await ask('HX-9');
              assert.match(one, /"outcome":"exact"/u, one);
              assert.match(one, /HX-9 at Bo/u, one);
              assert.ok(one.includes(hinge), one);
              const both = await ask('4711');
              assert.match(both, /"outcome":"ambiguous"/u, both);
              assert.match(both, /4711 at Ada/u, both);
              assert.match(both, /4711 at Bo/u, both);
            },
          );

          await t.test(
            'a hundred thousand codes, as fast as a name',
            async () => {
              // Ada has a code for each of fifty things, two thousand times over:
              // what begins with two letters is all of them.
              const things: string[] = [];
              for (let at = 0; at < 50; at += 1)
                things.push(await add('bulb', { name: `Kind ${String(at)}` }));
              const table = physicalNameFor('table', entity('tag'));
              const at = (relation: string) =>
                physicalNameFor('column', `${relation}/target-record-id`);
              const { rows: columns } = await pool.query<{ name: string }>(
                `SELECT column_name AS name FROM information_schema.columns
                WHERE table_schema='north_star_module' AND table_name=$1
                  AND is_generated='NEVER'`,
                [table],
              );
              const names = columns.map(({ name }) => name);
              const own: Record<string, string> = {
                record_id: 'gen_random_uuid()',
                [physicalNameFor('column', field('tag_mark'))]:
                  "'ZQ-' || lpad(n::text, 6, '0')",
                [at(link('tag_grower'))]: `'${ada}'::uuid`,
                [at(link('tag_bulb'))]: '($1::uuid[])[1 + n % 50]',
              };
              assert.ok(Object.keys(own).every((one) => names.includes(one)));
              await pool.query(
                `INSERT INTO north_star_module.${table} (${names.join(',')})
               SELECT ${names.map((name) => own[name] ?? `t.${name}`).join(',')}
                 FROM (SELECT * FROM north_star_module.${table} WHERE archived_at IS NULL LIMIT 1) t,
                      generate_series(1, 100000) n`,
                [things],
              );
              await pool.query(`ANALYZE north_star_module.${table}`);
              const time = async (text: string, most = 1) => {
                const all: number[] = [];
                for (let at = 0; at < 5; at += 1) {
                  await look('Line 1 bulb', 'nothing');
                  const from = performance.now();
                  const found = await look('Line 1 bulb', text);
                  all.push(performance.now() - from);
                  assert.ok(found.length >= most, `${text}: ${found.join()}`);
                }
                return all.sort((a, b) => a - b)[2]!;
              };
              await crateFor(null);
              const byName = await time('Hinge');
              const byCode = await time('ZQ-099999');
              await crateFor('Ada');
              const theirs = await time('ZQ-099999');
              const heaviest = await time('ZQ', 50);
              let from = performance.now();
              await tag(ada, hinge, 'LAST-1');
              const adding = performance.now() - from;
              from = performance.now();
              await add('bulb', { name: 'Plain' });
              const plain = performance.now() - from;
              t.diagnostic(
                `by name ${byName.toFixed(0)} ms, by code ${byCode.toFixed(0)} ms, with a partner ${theirs.toFixed(0)} ms, two letters and fifty things ${heaviest.toFixed(0)} ms, adding one ${adding.toFixed(0)} ms, a plain record ${plain.toFixed(0)} ms`,
              );
              assert.ok(
                byCode < byName + 500 && heaviest < byName + 700,
                `${String(byCode)} and ${String(heaviest)} against ${String(byName)}`,
              );
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
