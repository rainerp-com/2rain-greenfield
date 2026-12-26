// postgres-suite: postgres-219 (estimate 120 s)
/**
 * ROLE-PDF-1: "May make and open papers of records it reads whole" on a role
 * held in one company. A clerk makes the quote of a hire, a technician the
 * sheet of an own job. What they may not read makes no paper and opens none,
 * whoever made it, and nothing else comes with the tick.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import {
  applyCustomizationPatches,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { documentOffers } from '../../packages/customization/src/targets.js';
import {
  PAPER_NOT_EMAILED,
  PAPER_NOT_PREVIEWED,
  PAPER_NOT_WHOLE,
} from '../../packages/postgres-provider/src/document-attachments.js';
import { DocumentRequestError } from '../../packages/runtime/src/document-gateway.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import {
  entity,
  GONE,
  HIRE,
  JOB,
  NOT_SEEN,
  NS,
  PAPER_TYPES,
  paperOf,
  QUOTE,
  rolePapers,
  SHEET,
  TECHNICIAN,
  type PaperFile,
} from '../helpers/role-papers.js';

const parsed = (patch: unknown): CustomizationPatch => {
  const result = parseCustomizationPatch(patch);
  assert.equal(result.status, 'parsed', JSON.stringify(result));
  return (result as { patch: CustomizationPatch }).patch;
};
const TYPES = parsed({ kind: 'changeSet', patches: PAPER_TYPES });
const applied = applyCustomizationPatches(
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  [TYPES],
  undefined,
  true,
);
assert.ok(applied.status === 'applied', JSON.stringify(applied));
const targets =
  documentOffers(catalogDefinition(applied.authored as never) as never)
    .documentTemplateTargets ?? [];
const quote = paperOf(targets, 'hire', QUOTE);
const sheet = paperOf(targets, 'job', SHEET);

test(
  'a role makes and opens papers of records it reads whole, and nothing else',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres('role-papers', async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const app = await startComposedApplication({
        compiledApplication: installableRelease([
          TYPES,
          ...[quote, sheet, ...TECHNICIAN].map(parsed),
        ]),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'role-papers',
        documentDemoScanner: true,
      });
      try {
        const { runtime } = app;
        const world = worldOver(runtime, String(c.database));
        const company: string = COMPANY;
        const {
          add,
          as,
          at,
          documents,
          environmentId,
          farm,
          files,
          hold,
          inOrder,
          make,
          open,
          papers,
          party,
          person,
          refused,
          tenantId,
          whole,
        } = await rolePapers({ pool, runtime, world });
        const target = await farm();
        let clerks: PaperFile;
        let managers: PaperFile;

        await t.test('the clerk makes the quote and opens it', async () => {
          await hold(HIRE, ['makePapers']);
          clerks = await make(target, quote);
          whole(await open(target, clerks));
          managers = await make(target, quote, 'manager');
          // One that somebody else made is asked the same, and opens.
          const theirs = await open(target, managers);
          whole(theirs);
          assert.equal(await open(target, clerks), theirs);
          assert.deepEqual(
            (await files(target)).sort(),
            [clerks.versionId, managers.versionId].sort(),
          );
        });
        await t.test('and nothing else comes with the tick', async () => {
          const photo = await add(target, 'manager');
          assert.ok((await files(target, 'manager')).includes(photo.versionId));
          assert.ok(!(await files(target)).includes(photo.versionId));
          await refused(open(target, photo), 404, GONE);
          await refused(add(target), 404, GONE);
          // Of the company nothing but its name on the paper.
          await assert.rejects(
            as((view) =>
              runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: `${NS}query.legal_entity_get`,
                arguments: { recordId: company },
              }),
            ),
            SemanticQueryPolicyDeniedError,
          );
          await refused(
            as((view) =>
              documents.previewTemplate!(
                view,
                target,
                quote.templateId,
                new AbortController().signal,
              ),
            ),
            403,
            PAPER_NOT_PREVIEWED,
          );
          // The email of a paper is the one caller that nobody can answer.
          await refused(
            as((view) =>
              documents.generate!(
                view,
                target,
                quote.templateId,
                randomUUID(),
                new AbortController().signal,
              ),
            ),
            403,
            PAPER_NOT_EMAILED,
          );
          // The other ticks do not bring it.
          await hold(HIRE, ['addFiles', 'openFiles']);
          assert.deepEqual(await files(target), [photo.versionId]);
          await refused(open(target, clerks), 404, GONE);
        });
        await t.test(
          'a line, a linked name or a type that is not read makes no paper and opens none',
          async () => {
            const before = await papers();
            for (const [missing, choices, said] of [
              ['custom_hire_lines', ['makePapers'], GONE],
              ['custom_client', ['makePapers'], GONE],
              // With files too, it is told as it was before this tick.
              ['custom_client', ['makePapers', 'openFiles'], NOT_SEEN],
            ] as const) {
              await hold(
                HIRE.filter((one) => one !== missing),
                choices,
              );
              await assert.rejects(make(target, quote), (error: unknown) => {
                assert.ok(error instanceof DocumentRequestError, String(error));
                assert.deepEqual(
                  [error.status, error.message],
                  [403, PAPER_NOT_WHOLE],
                );
                assert.equal(
                  error.ask,
                  undefined,
                  'a paper in part is offered',
                );
                return true;
              });
              assert.ok(!(await files(target)).includes(managers.versionId));
              await refused(open(target, managers), 404, said);
            }
            assert.equal(await papers(), before, 'a paper was kept');
            // The tick in one role, the type in another.
            await hold(HIRE, []);
            await hold(JOB, ['makePapers'], { alone: false });
            await refused(make(target, quote), 404, GONE);
            await refused(open(target, managers), 404, GONE);
            // Who holds everything is asked as before: what is left out is
            // named, and a second press makes it.
            assert.equal(
              (await files(target, 'manager')).includes(clerks.versionId),
              true,
            );
          },
        );
        await t.test('by clicking, on the page of the hire', async () => {
          // A role names the read of its own company to work in it at all.
          const own = [...HIRE, 'legal_entity'];
          await hold(own, ['makePapers']);
          const installed = [
            chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
          ].find((path) => existsSync(path));
          const browser = await chromium.launch(
            installed ? { executablePath: installed } : {},
          );
          try {
            const context = await browser.newContext();
            await context.addCookies([
              {
                name: 'northstar-demo-actor',
                value: 'buyer',
                url: app.baseUrl,
              },
            ]);
            const page = await context.newPage();
            const faults: string[] = [];
            page.on('pageerror', (error) => faults.push(error.message));
            const panel = page.locator('details[data-documents]');
            const visit = async () => {
              await page.goto(
                `${app.baseUrl}/?${new URLSearchParams({
                  surface: target.surfaceId,
                  record: target.recordId,
                  [`${NS}parameter.custom_hire_get_legal_entity_scope`]:
                    company,
                }).toString()}`,
              );
              await panel.locator('summary').click();
            };
            await visit();
            const rows = panel.locator('[data-document-rows] li');
            await rows.first().waitFor();
            const before = await rows.count();
            await panel.getByRole('button', { name: 'Generate PDF' }).click();
            await page.getByText('PDF attached.').waitFor();
            await visit();
            await rows.nth(before).waitFor();
            assert.match(await rows.first().innerText(), /Quote Hire 7\.pdf/u);
            // The client taken away while the page is open: said in words.
            await hold(
              own.filter((one) => one !== 'custom_client'),
              ['makePapers'],
            );
            await panel.getByRole('button', { name: 'Generate PDF' }).click();
            await page.getByText(PAPER_NOT_WHOLE).waitFor();
            assert.deepEqual(faults, []);
          } finally {
            await browser.close();
          }
        });
        await t.test('the technician: own jobs only', async () => {
          const me = await party('Sam Own', true);
          const colleague = await party('Robin Other');
          const job = async (name: string, technician: string) => {
            const { recordId } = await world.create(
              'custom_job',
              { name, finding: 'Worn belt' },
              { technician },
            );
            await world.create(
              'custom_job_lines',
              { line_number: '1', done: 'Belt changed' },
              { parent: recordId },
            );
            return at('job', recordId);
          };
          const [mine, theirs] = [
            await job('Job 1', me),
            await job('Job 2', colleague),
          ];
          const kept = await make(theirs, sheet, 'manager');
          await hold(JOB, ['makePapers'], { key: 'technician' });
          const own = await make(mine, sheet);
          inOrder(await open(mine, own), [
            'Job 1',
            'Worn belt',
            'Belt changed',
          ]);
          assert.deepEqual(await files(mine), [own.versionId]);
          // Another's job, and one that does not exist, are refused alike.
          for (const other of [theirs, at('job', randomUUID())]) {
            await refused(make(other, sheet), 404, GONE);
            await refused(files(other), 404, GONE);
            await refused(open(other, kept), 404, GONE);
          }
          await refused(open(mine, kept), 404, GONE);
        });
        await t.test(
          'two companies: a role of one makes none of the other',
          async () => {
            const otherId: string = randomUUID();
            const done = await world.invoke('legal_entity_create', {
              recordId: otherId,
              values: {
                [`${NS}field.legal_entity_code`]: 'EAST',
                [`${NS}field.legal_entity_name`]: 'East company',
                [`${NS}field.legal_entity_status`]: `${NS}option.legal_entity_status_active`,
                [`${NS}field.legal_entity_is_default`]: false,
              },
              relations: {},
            });
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const east = worldOver(
              runtime,
              String(c.database),
              '',
              'role-papers',
              otherId,
            );
            const theirs = at(
              'hire',
              (
                await east.create('custom_hire', {
                  name: 'Hire E',
                  price: '80.75',
                })
              ).recordId,
              otherId,
            );
            const kept = await make(theirs, quote, 'manager');
            await hold(HIRE, ['makePapers'], { at: otherId });
            const made = await open(theirs, await make(theirs, quote));
            inOrder(made, ['East company', 'Hire E', '80.75']);
            await refused(make(target, quote), 404, GONE);
            await refused(open(target, managers), 404, GONE);
            await hold(HIRE, ['makePapers']);
            assert.ok(!(await open(target, managers)).includes('East company'));
            await refused(make(theirs, quote), 404, GONE);
            await refused(open(theirs, kept), 404, GONE);
            await refused(files(theirs), 404, GONE);
            // The read here, the tick there.
            await hold(HIRE, []);
            await hold(HIRE, ['makePapers'], { at: otherId, alone: false });
            await refused(make(target, quote), 404, GONE);
          },
        );
        await t.test(
          'the tick taken off counts at the next press',
          async () => {
            const role = await hold(HIRE, ['makePapers']);
            assert.ok((await files(target)).includes(managers.versionId));
            const off = () =>
              pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at = now()
                WHERE role_id = $1 AND permission_id LIKE '%:permission.document_paper_%'`,
                [role],
              );
            const before = await papers();
            // Taken off while the page is open and the press is on its way.
            await assert.rejects(
              as(async (view) => {
                await off();
                return documents.generate!(
                  view,
                  target,
                  quote.templateId,
                  randomUUID(),
                  new AbortController().signal,
                  undefined,
                  null,
                );
              }),
            );
            await refused(make(target, quote), 404, GONE);
            await refused(open(target, managers), 404, GONE);
            await refused(files(target), 404, GONE);
            assert.equal(await papers(), before);
          },
        );
        await t.test(
          'the database itself keeps to whole papers of this company',
          async () => {
            await hold(HIRE, ['makePapers'], { key: 'desk' });
            // Jobs are read through another role, which has no tick.
            await hold(JOB, [], { alone: false, key: 'desk' });
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                "SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true), set_config('north_star.principal_id',$3,true)",
                [tenantId, environmentId, person],
              );
              const opens = async (change = 'v.generated_source') =>
                (
                  await client.query<{ opens: boolean }>(
                    `SELECT platform.document_paper_by_tick(${change},v.release_id,v.owner_scope,v.entity_id,v.record_id,false) AS opens
                       FROM platform.document_versions v WHERE v.version_id=$1`,
                    [managers.versionId],
                  )
                ).rows[0]!.opens;
              assert.equal(await opens(), true);
              assert.equal(
                await opens(`v.generated_source||'{"leftOut":["0"]}'`),
                false,
                'a paper with parts left out opens',
              );
              assert.equal(
                await opens(
                  `jsonb_set(v.generated_source,'{companyBrandSource,rows,0,recordId}',to_jsonb(gen_random_uuid()))`,
                ),
                false,
                'a paper with another company’s name opens',
              );
              assert.equal(
                await opens(
                  `jsonb_set(v.generated_source,'{companyBrandSource,fields}',(v.generated_source#>'{companyBrandSource,fields}')||'[{"fieldId":"${NS}field.legal_entity_code"}]')`,
                ),
                false,
                'more of the company than its name opens',
              );
              const held = async (scope: string, of: string) =>
                (
                  await client.query<{ held: boolean }>(
                    "SELECT platform.document_fields($1,$2,'paper') IS NOT NULL AS held",
                    [scope, of],
                  )
                ).rows[0]!.held;
              assert.equal(await held(company, entity('hire')), true);
              assert.equal(await held('shared', entity('hire')), false);
              assert.equal(await held(company, entity('job')), false);
              const names = async (of: string) =>
                (
                  await client.query<{ name: string }>(
                    'SELECT name FROM platform.document_paper_company($1,$2)',
                    [company, of],
                  )
                ).rows.length;
              assert.equal(await names(entity('hire')), 1);
              assert.equal(
                await names(entity('job')),
                0,
                'the name of the company is given without the tick',
              );
              assert.equal(
                await held(
                  company,
                  'northstar.documents:entity.customer_statement',
                ),
                false,
              );
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          },
        );
      } finally {
        await app.close();
      }
    }),
);
