// postgres-suite: postgres-857 (estimate 330 s)
/**
 * PROVE-1, item 5: versions of a parts list, made by a company with Customize
 * changes alone, on record types no line of the program names.
 *
 * PROVED here: a job keeps the lines it was filled with and stays on version 1;
 * the plan for made parts gives a new job version 2 once version 2 is marked as
 * the usual one; two usual lists of one item are named in words; a second
 * company's lists and jobs neither see nor change any of it.
 *
 * COPY-RECORD-1: version 2 is made from version 1 by one button, with its
 * lines, its name and the link back; "usual one" starts anew, so the company
 * says itself when new jobs take it. "Fill lines from a linked record" still
 * refuses a link to the record's own type: it is not the way to do this.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY, worldOver } from '../agent/agent-world.js';
import { buyingPages, withBuyingList } from '../helpers/buying-orders-pages.js';
import { LIST, PLANNING_DAYS, withoutPlan } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import {
  changed,
  companyDay,
  entity,
  field,
  JOB,
  ns,
  relation,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const MADE_FROM = relation(`${LIST}_made_from`);

/** "Fill lines from a linked record": a job from its parts list. */
const jobFill = (sourceLink: string, recordType: string) => ({
  kind: 'declareLineFill',
  schemaVersion: 'v6',
  recordType: entity(recordType),
  lines: relation(`${recordType}_lines_parent`),
  sourceLink,
  sourceLines: relation(`${LIST}_lines_parent`),
  quantity:
    recordType === JOB ? field(`${JOB}_how_many`) : field(`${LIST}_makes`),
  batch: field(`${LIST}_makes`),
  map: [
    {
      from: field(`${LIST}_lines_line_number`),
      to: field(`${recordType}_lines_line_number`),
      scaled: false,
    },
    {
      from: field(`${LIST}_lines_description`),
      to: field(`${recordType}_lines_description`),
      scaled: false,
    },
    {
      from: relation(`${LIST}_lines_item`),
      to: relation(
        recordType === JOB ? `${JOB}_lines_product` : `${LIST}_lines_item`,
      ),
      scaled: false,
    },
    {
      from: field(`${LIST}_lines_qty`),
      to: field(
        recordType === JOB ? `${JOB}_lines_needed` : `${LIST}_lines_qty`,
      ),
      scaled: true,
    },
  ],
  states: [`${ns}state.${recordType}_draft`],
});

test(
  'PROVE-1: versions of a parts list, from Customize changes alone',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'prove-1-parts-versions',
      async ({ connection, pool }) => {
        // Version 2 says which list it was made from.
        const design = changed(withoutPlan(), {
          kind: 'addLink',
          entity: entity(LIST),
          label: 'Made from',
          target: entity(LIST),
        }) as Json;
        const w = await partForRecordService(
          ...withBuyingList(design, PLANNING_DAYS, 'plan'),
          'prove-1-parts-versions',
          connection,
          pool,
        );
        const browser = await chromium.launch(
          existsSync('/opt/pw-browsers/chromium')
            ? { executablePath: '/opt/pw-browsers/chromium' }
            : { channel: 'chrome' },
        );
        try {
          // COPY-RECORD-1: a line of a job needs its description; a fill that
          // leaves it out is refused by its name.
          const whole = jobFill(relation(`${JOB}_list`), JOB);
          const without = await w.service.draft(
            {
              ...whole,
              map: whole.map.filter(({ to }) => !to.endsWith('_description')),
            } as never,
            'visualBuilder',
          );
          assert.equal(without.status, 'refused', JSON.stringify(without));
          assert.match(
            JSON.stringify(without),
            /cannot be saved without “Description”, and this leaves it out/u,
          );
          await w.publish(whole);
          const p = buyingPages(w, pool, 'plan');
          const m = madeSteps(w);

          await t.test(
            'the company sets up what goes along into a new version',
            async () => {
              const drafted = await w.service.draft(
                jobFill(MADE_FROM, LIST),
                'visualBuilder',
              );
              assert.notEqual(drafted.status, 'drafted');
              assert.match(
                JSON.stringify(drafted),
                /Choose a link on this record type to another record type you built/u,
              );
              await w.publish({
                kind: 'declareRecordCopy',
                entity: entity(LIST),
                name: 'New version',
                along: [
                  field(`${LIST}_name`),
                  field(`${LIST}_makes`),
                  relation(`${LIST}_makes_item`),
                  field(`${LIST}_lines_description`),
                  field(`${LIST}_lines_qty`),
                  relation(`${LIST}_lines_item`),
                ],
                starts: 'asTheyWere',
                backLink: MADE_FROM,
                asksField: field(`${LIST}_name`),
              });
            },
          );

          const stool = await w.item('STOOL');
          const leg = await w.item('LEG', {
            preferred_supplier_id: w.supplier,
          });
          const brace = await w.item('BRACE', {
            preferred_supplier_id: w.supplier,
          });
          /** A version: its parts, each with the words the job's line needs. */
          const version = async (
            name: string,
            parts: readonly (readonly [string, string, string])[],
            more: Json = {},
            links: Record<string, string> = {},
          ) => {
            const { recordId } = await w.world.create(
              LIST,
              { name, ...more, makes: '1' },
              { makes_item: stool, ...links },
            );
            for (const [at, [item, qty, description]] of parts.entries())
              await w.world.create(
                `${LIST}_lines`,
                { line_number: String(at + 1), qty, description },
                { parent: recordId, item },
              );
            return recordId;
          };
          const one = await version('Stool v1', [[leg, '3', 'Leg']], {
            usual_one: true,
          });

          const usual = async (list: string, on: boolean) =>
            w.succeeded(
              await w.world.invoke(`${LIST}_update`, {
                recordId: list,
                expectedRevision: (await w.world.read(LIST, list)).revision,
                patch: { [field(`${LIST}_usual_one`)]: on },
              }),
            );
          const jobOf = async (id: string) =>
            (await m.jobs(pool)).find((job) => job.id === id)!;

          const began = (
            await w.world.create(
              JOB,
              { name: 'Began on v1', how_many: '2' },
              { list: one, makes: stool, location: w.main },
            )
          ).recordId;

          await t.test(
            'by clicks: the job fills its parts from v1',
            async () => {
              const context = await browser.newContext();
              await context.addCookies([
                {
                  name: 'northstar-demo-actor',
                  value: 'manager',
                  url: w.origin,
                },
              ]);
              const page = await context.newPage();
              page.setDefaultTimeout(30_000);
              const url = new URL('/', w.origin);
              url.searchParams.set('surface', `${ns}surface.${JOB}_detail`);
              url.searchParams.set('record', began);
              url.searchParams.set(
                `${ns}parameter.${JOB}_get_legal_entity_scope`,
                COMPANY,
              );
              await page.goto(url.href);
              for (const fold of [
                page.locator('summary[aria-label="More record actions"]'),
                page.locator('summary', { hasText: 'Custom actions' }),
              ])
                if ((await fold.count()) && (await fold.first().isVisible()))
                  await fold.first().click();
              const press = async (name: RegExp) => {
                await page
                  .getByRole('button', { name })
                  .click({ timeout: 30_000 })
                  .catch(async (error: unknown) => {
                    assert.fail(
                      `${String(error)} ${(await page.locator('main').innerHTML()).replace(/<svg.*?<\/svg>/gsu, '').slice(0, 6000)}`,
                    );
                  });
                await page.waitForLoadState('load');
              };
              await press(/^Fill lines$/u);
              await press(/^Review$/u);
              await press(/^Fill lines$/u);
              await page.waitForLoadState('networkidle');
              assert.deepEqual(
                (await jobOf(began)).parts,
                [[leg, '6']],
                (await page.locator('main').innerText()).slice(0, 1500),
              );
              await context.close();
            },
          );
          await w.move(JOB, began, 'open');

          // Version 2, from one press on version 1; then its own changes: four
          // legs and a brace.
          let two = '';
          await t.test('by clicks: version 2 is made from v1', async () => {
            const context = await browser.newContext();
            await context.addCookies([
              { name: 'northstar-demo-actor', value: 'manager', url: w.origin },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            const url = new URL('/', w.origin);
            url.searchParams.set('surface', `${ns}surface.${LIST}_detail`);
            url.searchParams.set('record', one);
            url.searchParams.set(
              `${ns}parameter.${LIST}_get_legal_entity_scope`,
              COMPANY,
            );
            await page.goto(url.href);
            for (const fold of [
              page.locator('summary[aria-label="More record actions"]'),
              page.locator('summary', { hasText: 'Custom actions' }),
            ])
              if ((await fold.count()) && (await fold.first().isVisible()))
                await fold.first().click();
            await page.getByRole('button', { name: /^Make a copy$/u }).click();
            await page.getByLabel('What it is called').fill('Stool v2');
            await page.getByRole('button', { name: /^Review$/u }).click();
            await page.getByRole('button', { name: /^Make a copy$/u }).click();
            await page.waitForLoadState('networkidle');
            const said = await page.locator('main').innerText();
            assert.match(said, /Stool v2 was made/u, said.slice(0, 1500));
            await context.close();
            const lists = await w.world.list(`${ns}query.${LIST}_list`);
            assert.equal(lists.length, 2);
            two = lists.find(({ recordId }) => recordId !== one)!.recordId;
            const made = await w.world.read(LIST, two);
            assert.equal(made.values[field(`${LIST}_name`)], 'Stool v2');
            assert.notEqual(made.values[field(`${LIST}_usual_one`)], true);
            const lines = await w.world.list(`${ns}query.${LIST}_lines_list`, {
              parentScope: {
                recordId: two,
                relationId: relation(`${LIST}_lines_parent`),
              },
            });
            assert.deepEqual(
              lines.map((line) => [
                line.values[field(`${LIST}_lines_description`)],
                Number(line.values[field(`${LIST}_lines_qty`)]),
              ]),
              [['Leg', 3]],
            );
            w.succeeded(
              await w.world.invoke(`${LIST}_lines_update`, {
                recordId: lines[0]!.recordId,
                expectedRevision: lines[0]!.revision,
                patch: { [field(`${LIST}_lines_qty`)]: '4' },
              }),
            );
            await w.world.create(
              `${LIST}_lines`,
              { line_number: '2', qty: '1', description: 'Brace' },
              { parent: two, item: brace },
            );
          });

          await t.test('two usual lists of one item are said', async () => {
            await usual(two, true);
            await m.sale('Sale of stools', [[stool, '7']], companyDay(30));
            const page = await p.open();
            assert.match(
              page.text,
              /Sample STOOL has more than one parts list: “Stool v1”, “Stool v2”\. Mark one as the default, or archive the others\./u,
            );
            assert.equal(p.box(page, stool), false);
          });

          await t.test(
            'new jobs take 2, the job that began stays',
            async () => {
              await usual(one, false);
              const page = await p.open();
              const asked = await p.ask(page, [stool]);
              const review = await p.read(asked, { madeAt: w.main });
              assert.equal(review.status, 200, review.text.slice(-900));
              const made = await p.confirm(review);
              assert.equal(made.status, 200, made.text.slice(-900));
              const drafted = (await m.jobs(pool)).find(
                (job) => job.id !== began,
              )!;
              assert.equal(drafted.list, two);
              // 7 sold, 2 being made by the job that began: 5 more.
              assert.equal(drafted.many, '5');
              assert.deepEqual(
                Object.fromEntries(drafted.parts as [string, string][]),
                { [leg]: '20', [brace]: '5' },
              );
              const stayed = await jobOf(began);
              assert.equal(stayed.list, one);
              assert.deepEqual(stayed.parts, [[leg, '6']]);
            },
          );

          await t.test('a second company sees and gets nothing', async () => {
            const elsewhere = randomUUID();
            w.succeeded(
              await w.world.invoke('legal_entity_create', {
                recordId: elsewhere,
                relations: {},
                values: {
                  [`${ns}field.legal_entity_name`]: 'Second company',
                  [`${ns}field.legal_entity_code`]: 'SECOND',
                  [`${ns}field.legal_entity_is_default`]: false,
                  [`${ns}field.legal_entity_status`]: `${ns}option.legal_entity_status_active`,
                },
              }),
            );
            const other = worldOver(
              w.world.runtime,
              w.world.databaseName,
              '',
              w.world.tenantSlug,
              elsewhere,
            );
            assert.deepEqual(await other.list(`${ns}query.${LIST}_list`), []);
            await assert.rejects(other.read(LIST, one));
            const theirs = await w.world
              .invoke(`${JOB}_create`, {
                recordId: randomUUID(),
                legalEntityId: elsewhere,
                values: { [field(`${JOB}_name`)]: 'Theirs' },
                relations: { [relation(`${JOB}_list`)]: two },
              })
              .then(
                (result) => result.outcome,
                () => 'refused',
              );
            assert.notEqual(theirs, 'succeeded');
            // A usual list of theirs for the same item leaves ours alone.
            await other.create(
              LIST,
              { name: 'Their stool', usual_one: true as never },
              { makes_item: stool },
            );
            await m.sale('One more sale', [[stool, '1']], companyDay(30));
            const page = await p.open();
            assert.doesNotMatch(
              page.text,
              /more than one parts list|Their stool/u,
            );
            assert.equal(p.box(page, stool), true);
          });
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
