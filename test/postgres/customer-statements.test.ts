// postgres-suite: postgres-238 (estimate 347 s)
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium } from '@playwright/test';
import { escapeIdentifier, type Pool, type PoolClient } from 'pg';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  statementIssuePermission,
  STATEMENT_ENTITY,
} from '../../packages/canonical-model/src/customer-statement.js';
import { reportColumnPermission } from '../../packages/canonical-model/src/declared-report.js';
import { openItemDetailQueryId } from '../../packages/canonical-model/src/open-item-detail.js';
import { openItemLineSetDigest } from '../../packages/canonical-model/src/open-item.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import {
  documentDeadline,
  type CustomerStatementGateway,
  type StatementSelection,
} from '../../packages/runtime/src/document-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { customerStatementTemplate } from '../helpers/customer-statement-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import {
  accountFixture,
  balanceSurface,
} from '../helpers/open-item-account-fixture.js';
import {
  ACCOUNT,
  APPLICATION,
  CREDIT_APPLICATION,
  NS,
  RECEIPT,
  installableOpenItems,
  type Authored,
} from '../helpers/open-item-fixture.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const actor = (name: 'manager' | 'buyer' = 'manager') => ({
  headers: { cookie: `northstar-demo-actor=${name}` },
});
const digest = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');
const table = (entity: string) =>
  'north_star_module.' + escapeIdentifier(physicalNameFor('table', entity));

test(
  'customer statement publication is retained and authorized',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'customer-statements',
      async ({ pool, connection }) => {
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const fixture = accountFixture();
        const options = {
          databaseUrl: `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`,
          port: 0,
          compiledApplication: installableOpenItems(
            fixture.authored,
            fixture.bindings,
          ),
          tenantSlug: 'customer-statements',
          documentDemoScanner: true as const,
        };
        const template = customerStatementTemplate(COMPANY);
        const alternate = customerStatementTemplate(
          COMPANY,
          'counter_statement',
        );
        let app = await startComposedApplication(options);
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const draft = await service.draft(
            {
              kind: 'changeSet',
              patches: [template, alternate].map((revision) => ({
                ...revision,
                kind: 'addDocumentTemplateRevision',
                schemaVersion: 'northstar.document-template-revision/v1',
                previousRevisionId: null,
              })),
            },
            'visualBuilder',
          );
          assert.equal(draft.status, 'drafted', JSON.stringify(draft));
          if (draft.status !== 'drafted')
            throw new Error('Expected a statement release');
          await service.approve(draft.patchId);
          await service.activate(draft.patchId);
          const { tenantId, environmentId } = app.runtime.identity;
          const run = <T>(
            work: (
              gateway: CustomerStatementGateway,
              view: Parameters<CustomerStatementGateway['review']>[0],
            ) => Promise<T>,
            who: 'manager' | 'buyer' = 'manager',
          ) =>
            app.runtime.entry.run(actor(who), (view) => {
              assert.ok(app.runtime.documents?.statements);
              return work(app.runtime.documents.statements, view);
            });
          const grant = statementIssuePermission(balanceSurface);
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants
           (tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
         WHERE (tenant_id,environment_id)=($1,$2) AND role_key IN ('local-demo-manager','local-demo-full-release')
         ON CONFLICT (tenant_id,environment_id,role_id,permission_id) DO UPDATE SET revoked_at=NULL`,
            [tenantId, environmentId, grant, balanceSurface],
          );
          const world = () =>
            worldOver(app.runtime, String(connection.database));
          const account = async (title: string) => {
            const result = await world().invoke('custom_account_create', {
              recordId: randomUUID(),
              relations: {},
              values: { [NS + ':field.custom_account_name']: title },
            });
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            assert.ok(result.readBack);
            return result.readBack;
          };
          // The calendar day is read through the customer's own (empty) account,
          // so the other company's rows are never counted before a subtest
          // builds them.
          const aspen = (await account('Aspen')).recordId;
          const current = await app.runtime.entry.run(actor(), (view) =>
            app.runtime.queryGateway.invokeOpenItemDetail(
              view,
              openItemDetailQueryId(balanceSurface),
              COMPANY,
              aspen,
            ),
          );
          assert.equal(current.kind, 'accounts');
          if (current.kind !== 'accounts')
            throw new Error('Expected the company calendar');
          const day = current.horizon.businessDate;
          const due = new Date(Date.parse(day) - 31 * 86400000)
            .toISOString()
            .slice(0, 10);
          const issue = async (
            party: string,
            local: string,
            amount: string,
            when?: string,
            issueNow = true,
          ) => {
            const entity = NS + ':entity.custom_' + local;
            const declaration = fixture.authored.openItems.find(
              (item: Authored) => item.entityId === entity,
            );
            const recordId = randomUUID();
            const enteredAmount = amount.replace(/\.00$/u, '');
            const made = await world().invoke('custom_' + local + '_create', {
              recordId,
              legalEntityId: COMPANY,
              values: {
                [NS + ':field.custom_' + local + '_name']: local,
                [declaration.currencyFieldId]: 'CAD',
                ...(declaration.amountFieldId && {
                  [declaration.amountFieldId]: enteredAmount,
                }),
                ...(when && { [declaration.dueDateFieldId]: when }),
              },
              relations: { [declaration.counterpartyRelationId]: party },
            });
            assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
            if (issueNow) {
              const lines = declaration.lines
                ? [
                    await world().create(
                      'custom_' + local + '_lines',
                      { line_number: '1', item: 'Work', amount: enteredAmount },
                      { parent: recordId },
                    ),
                  ]
                : [];
              const head = await world().read('custom_' + local, recordId);
              const result = await world().invoke(
                'custom_' + local + '_action_issue',
                {
                  recordId,
                  expectedRevision: head.revision,
                  arguments: {
                    total: amount,
                    ...(declaration.lines && {
                      lineSetDigest: openItemLineSetDigest(lines),
                    }),
                  },
                },
              );
              assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
            }
            return recordId;
          };
          const apply = async (
            kind: 'receipt' | 'credit_note',
            source: string,
            target: string,
            amount: string,
          ) => {
            const { revision } = await world().read('custom_' + kind, source);
            const result = await world().invoke(
              kind === 'receipt'
                ? 'custom_receipt_application_create'
                : 'custom_credit_application_create',
              {
                recordId: source,
                expectedRevision: revision,
                arguments: {
                  lines: [{ applicationId: randomUUID(), target, amount }],
                },
              },
            );
            assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
          };
          const selection = (
            partyId: string,
            templateId = template.templateId,
          ): StatementSelection => ({
            surfaceId: balanceSurface,
            companyId: COMPANY,
            partyId,
            currency: 'CAD',
            templateId,
          });
          const review = (target: StatementSelection) =>
            run((gateway, view) => gateway.review(view, target));
          const capture = (
            target: StatementSelection,
            digestValue: string,
            occurrence = randomUUID(),
            predecessor: string | null = null,
          ) =>
            run((gateway, view) =>
              gateway.capture(
                view,
                target,
                digestValue,
                occurrence,
                predecessor,
                documentDeadline(),
              ),
            );
          const publish = (id: string, who: 'manager' | 'buyer' = 'manager') =>
            run(
              (gateway, view) =>
                gateway.publish(view, COMPANY, id, documentDeadline()),
              who,
            );
          const download = (id: string) =>
            fetch(
              new URL(
                '/documents?' +
                  new URLSearchParams({
                    mode: 'statement-download',
                    company: COMPANY,
                    record: id,
                  }),
                app.baseUrl,
              ),
              actor(),
            );
          const copies = (id: string) =>
            pool.query(
              'SELECT version_id,digest FROM platform.document_versions WHERE (tenant_id,environment_id,owner_scope,entity_id,record_id)=($1,$2,$3,$4,$5)',
              [tenantId, environmentId, COMPANY, STATEMENT_ENTITY, id],
            );
          const clerkId = await app.runtime.entry.run(
            actor(),
            async (view) => view.principalId,
          );
          const direct = async <T>(
            work: (client: PoolClient) => Promise<T>,
          ) => {
            const client = await pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                `SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
              set_config('north_star.principal_id',$3,true)`,
                [tenantId, environmentId, clerkId],
              );
              await client.query('SET LOCAL ROLE north_star_runtime');
              return await work(client);
            } finally {
              await client.query('ROLLBACK');
              client.release();
            }
          };
          const counts = async () =>
            (
              await pool.query(
                `SELECT (SELECT count(*) FROM ${table(APPLICATION)}) AS applications,
           (SELECT count(*) FROM ${table(CREDIT_APPLICATION)}) AS credits,
           (SELECT count(*) FROM platform.ledger_entries) AS journal,
           (SELECT count(*) FROM ${table(NS + ':entity.inventory_movement')}) AS movements`,
              )
            ).rows[0];
          const lift = await issue(aspen, 'fee_note', '1200.00', due);
          await issue(aspen, 'fee_note', '240.00', day);
          const cash = await issue(aspen, 'receipt', '700.00');
          const credit = await issue(aspen, 'credit_note', '150.00');
          await apply('receipt', cash, lift, '600.00');
          await apply('credit_note', credit, lift, '150.00');
          const aspenSelection = selection(aspen);
          const reviewed = await review(aspenSelection);
          assert.deepEqual(
            [reviewed.net, reviewed.charges, reviewed.credit, reviewed.overdue],
            ['590.00', '690.00', '100.00', '450.00'],
          );
          let original = '';
          let publishedBytes: Buffer = Buffer.alloc(0);
          await t.test(
            'identical captures and two recovering clerks share the published version',
            async () => {
              const before = await counts();
              const occurrence = randomUUID();
              const ids = await Promise.all([
                capture(aspenSelection, reviewed.digest, occurrence),
                capture(aspenSelection, reviewed.digest, occurrence),
              ]);
              assert.equal(
                ids[0],
                ids[1],
                'an identical occurrence produced two captures',
              );
              original = ids[0];
              assert.equal(
                (await download(original)).status,
                404,
                'an unscanned capture appeared issued',
              );
              assert.equal((await copies(original)).rowCount, 0);
              const replacement = {
                ...template,
                revisionId: template.revisionId.replace(/_1$/u, '_2'),
                layout: template.layout.map((block) =>
                  block.kind === 'heading'
                    ? { ...block, text: 'Updated customer layout' }
                    : block,
                ),
              };
              const edited = await service.draft(
                {
                  ...replacement,
                  kind: 'addDocumentTemplateRevision',
                  schemaVersion: 'northstar.document-template-revision/v1',
                  previousRevisionId: template.revisionId,
                },
                'visualBuilder',
              );
              assert.equal(edited.status, 'drafted', JSON.stringify(edited));
              await service.approve(edited.patchId);
              await service.activate(edited.patchId);
              const companies = table(NS + ':entity.legal_entity');
              const companyName = escapeIdentifier(
                physicalNameFor('column', NS + ':field.legal_entity_name'),
              );
              await pool.query(
                `UPDATE ${companies} SET ${companyName}=$4,revision=revision+1
                  WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
                [tenantId, environmentId, COMPANY, 'North Updated'],
              );
              // Restart after capture and before publication, with a revised
              // template and printed company identity active.

              await app.close();
              app = await startComposedApplication(options);
              const raced = await Promise.allSettled([
                publish(original),
                publish(original, 'buyer'),
              ]);
              // Both original responses are lost. Both original principals recover by capture ID.
              const receipts = await Promise.all([
                publish(original),
                publish(original, 'buyer'),
              ]);
              const reply = await download(original);
              assert.equal(reply.status, 200);
              publishedBytes = Buffer.from(await reply.arrayBuffer());
              const versions = await copies(original);
              assert.ok(
                raced.every(({ status }) => status === 'fulfilled'),
                'a concurrent second publisher did not get the winner receipt',
              );
              assert.deepEqual(
                receipts[0],
                receipts[1],
                'recovering clerks got different versions',
              );
              assert.equal(
                versions.rowCount,
                1,
                'one capture published multiple versions',
              );
              assert.equal(digest(publishedBytes), versions.rows[0].digest);
              assert.deepEqual(
                await counts(),
                before,
                'statement issuance wrote settlement, ledger or stock',
              );
              const text = documentPdfText(publishedBytes);
              assert.match(text, /Aspen/u);
              assert.ok(
                text.includes(reviewed.company),
                'recovery replaced the reviewed company identity',
              );
              assert.doesNotMatch(
                text,
                /North Updated|Updated customer layout/u,
                'recovery used the active template or brand',
              );

              assert.match(text, /590\.00/u);
              assert.match(text, /690\.00/u);
              assert.match(text, /100\.00 credit/u);
              assert.match(text, /450\.00 debit/u);
              assert.match(text, /RC-000001\nNo document\s+date\nNo due date/u);
              assert.match(
                text,
                /FN-000001[\s\S]+FN-000002[\s\S]+RC-000001/u,
                'PDF rows did not follow their retained ordinal',
              );
            },
          );
          await t.test(
            'reprint preserves the 450 line and the browser issues a linked correction',
            async () => {
              assert.ok(original);
              await apply('receipt', cash, lift, '100.00');
              const currentReview = await review(aspenSelection);
              assert.equal(currentReview.overdue, '350.00');
              const downloaded = await download(original);
              assert.equal(downloaded.status, 200);
              const bytes = Buffer.from(await downloaded.arrayBuffer());
              assert.match(
                documentPdfText(bytes),
                /450\.00 debit/u,
                'the original 450 line changed on reprint',
              );
              assert.equal(
                digest(bytes),
                digest(publishedBytes),
                'reprint changed the published SHA-256',
              );
              const browser = await chromium.launch(
                existsSync('/usr/bin/google-chrome')
                  ? { channel: 'chrome' }
                  : {},
              );
              try {
                const context = await browser.newContext({
                  javaScriptEnabled: false,
                  viewport: { width: 390, height: 844 },
                });
                await context.addCookies([
                  {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                  },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(30_000);
                const accountUrl = new URL(
                  '/?' +
                    new URLSearchParams({
                      surface: balanceSurface,
                      collectionCompany: COMPANY,
                      account: aspen,
                      currency: 'CAD',
                    }),
                  app.baseUrl,
                );
                await page.goto(accountUrl.href);
                const reviewLink = page
                  .getByRole('link', {
                    name: 'Review corrected edition · Customer Statement',
                    exact: true,
                  })
                  .first();
                await reviewLink
                  .waitFor({ timeout: 30_000 })
                  .catch(async () => {
                    const html = await page.content();
                    const at = html.indexOf('customer-statement-actions');
                    throw new Error(
                      'DIAG ' +
                        html.slice(Math.max(0, at - 1500), at + 1500) +
                        ' BOX ' +
                        JSON.stringify(await reviewLink.boundingBox()),
                    );
                  });
                await reviewLink.click();
                const preview = page.getByRole('link', {
                  name: 'Open preview PDF',
                });
                const url = await preview.getAttribute('href');
                assert.ok(url);
                const response = await context.request.get(
                  new URL(url, app.baseUrl).href,
                );
                assert.equal(response.status(), 200, await response.text());
                assert.match(
                  documentPdfText(await response.body()),
                  /350\.00 debit/u,
                );
                await page
                  .getByRole('button', {
                    name: 'Issue corrected edition',
                    exact: true,
                  })
                  .click();
                const correctedEntry = page.getByRole('listitem').filter({
                  hasText: /Edition 2 · Corrected edition · Issued/u,
                });
                await correctedEntry
                  .getByRole('link', { name: 'Download original PDF' })
                  .waitFor();
                const history = await run((gateway, view) =>
                  gateway.history(view, COMPANY, ACCOUNT, aspen, 'CAD'),
                );
                assert.deepEqual(
                  history.map(({ edition, predecessor, issued }) => [
                    edition,
                    predecessor,
                    issued,
                  ]),
                  [
                    [2, original, true],
                    [1, null, true],
                  ],
                );
                const correction = await download(history[0]!.id);
                assert.equal(correction.status, 200);
                const corrected = Buffer.from(await correction.arrayBuffer());
                assert.match(documentPdfText(corrected), /350\.00 debit/u);
                assert.match(documentPdfText(corrected), /Edition 2/u);
                assert.notEqual(digest(corrected), digest(publishedBytes));
                await assert.rejects(
                  capture(
                    aspenSelection,
                    currentReview.digest,
                    randomUUID(),
                    original,
                  ),
                  /edition already exists/u,
                );
              } finally {
                await browser.close();
              }
            },
          );
          await t.test(
            'two issued definitions compete for one business edition',
            async () => {
              const { recordId: customer } = await account(
                'Competing definitions',
              );
              await issue(customer, 'receipt', '75.00');
              const first = selection(customer);
              const other = selection(customer, alternate.templateId);
              const [firstReview, otherReview] = await Promise.all([
                review(first),
                review(other),
              ]);
              const attempts = await Promise.allSettled([
                capture(first, firstReview.digest),
                capture(other, otherReview.digest),
              ]);
              assert.equal(
                attempts.filter(({ status }) => status === 'fulfilled').length,
                1,
                'two definitions both claimed edition one',
              );
              const denied = attempts.find(
                (attempt) => attempt.status === 'rejected',
              );
              assert.match(String(denied?.reason), /edition already exists/u);
            },
          );
          await t.test(
            'issue and void commits respect the capture snapshot',
            async () => {
              for (const action of ['issue', 'void'] as const) {
                const { recordId: customer } = await account('Race ' + action);
                await issue(customer, 'fee_note', '140.00', due);
                const receipt = await issue(
                  customer,
                  'receipt',
                  '15.00',
                  undefined,
                  action === 'void',
                );
                const head = await world().read('custom_receipt', receipt);
                const target = selection(customer);
                const before = await review(target);
                const lock = await pool.connect();
                let raced: PromiseSettledResult<string>[];
                try {
                  await lock.query('BEGIN');
                  const charge = table(NS + ':entity.custom_fee_note');
                  await lock.query(
                    `LOCK TABLE ${charge} IN ACCESS EXCLUSIVE MODE`,
                  );
                  const capturing = Promise.allSettled([
                    capture(target, before.digest),
                  ]);
                  const deadline = performance.now() + 30_000;
                  for (;;) {
                    const pending = await pool.query(
                      "SELECT 1 FROM pg_locks WHERE relation=$1::regclass AND mode='AccessShareLock' AND NOT granted",
                      [charge],
                    );
                    if (pending.rowCount) break;
                    assert.ok(
                      performance.now() < deadline,
                      'capture did not reach the locked source',
                    );
                    await new Promise((resolve) => setTimeout(resolve, 5));
                  }
                  const moved = await world().invoke(
                    'custom_receipt_action_' + action,
                    {
                      recordId: receipt,
                      expectedRevision: head.revision,
                      arguments: action === 'issue' ? { total: '15.00' } : {},
                    },
                  );
                  assert.equal(
                    moved.outcome,
                    'succeeded',
                    JSON.stringify(moved),
                  );
                  await lock.query('COMMIT');
                  raced = await capturing;
                } finally {
                  await lock.query('ROLLBACK');
                  lock.release();
                }
                const winner = raced[0]!;
                if (winner.status === 'rejected') throw winner.reason;
                const stored = await pool.query(
                  'SELECT header FROM platform.customer_statement_captures WHERE capture_id=$1',
                  [winner.value],
                );
                assert.equal(
                  stored.rows[0].header.net,
                  before.net,
                  'capture mixed rows from both sides of the commit',
                );
                assert.notEqual((await review(target)).net, before.net);
                await publish(winner.value);
                await assert.rejects(
                  capture(target, before.digest, randomUUID(), winner.value),
                  /changed\. Review the statement again/u,
                  'stale review committed changed customer figures',
                );
              }
            },
          );
          await t.test(
            'company scope and hidden credit refuse an incomplete customer copy',
            async () => {
              const south = randomUUID();
              const other = await world().invoke('legal_entity_create', {
                recordId: south,
                relations: {},
                values: {
                  [NS + ':field.legal_entity_code']: 'SOUTH',
                  [NS + ':field.legal_entity_name']: 'South',
                  [NS + ':field.legal_entity_is_default']: false,
                  [NS + ':field.legal_entity_status']:
                    NS + ':option.legal_entity_status_active',
                },
              });
              assert.equal(other.outcome, 'succeeded', JSON.stringify(other));
              const customer = (await account('Shared company customer'))
                .recordId;
              const target = selection(customer);
              const credit = await issue(customer, 'receipt', '77.00');
              const relation = table(RECEIPT);
              const names = await pool.query<{ attname: string }>(
                "SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum",
                [relation],
              );
              const columns = names.rows.map(({ attname }) => attname);
              await pool.query(
                `INSERT INTO ${relation} (${columns.map(escapeIdentifier)})
                SELECT ${columns.map((column) => (column === 'legal_entity_id' ? '$1::uuid' : escapeIdentifier(column)))}
                FROM ${relation} WHERE (legal_entity_id,record_id)=($2,$3)`,
                [south, COMPANY, credit],
              );
              assert.equal(
                (await review(target)).credit,
                '77.00',
                'South credit leaked into the North statement',
              );
              await assert.rejects(
                review({ ...target, companyId: south }),
                /statement is unavailable/u,
              );
              // North's frozen statement is invisible when asked for under South.
              const northCapture = await capture(
                target,
                (await review(target)).digest,
              );
              await publish(northCapture);
              const readHeader = (company: string) =>
                direct((client) =>
                  client.query(
                    "SELECT platform.read_statement_header($1,$2,'view') AS capture",
                    [company, northCapture],
                  ),
                );
              const readBytes = (company: string) =>
                direct((client) =>
                  client.query(
                    'SELECT * FROM platform.download_customer_statement($1,$2)',
                    [company, northCapture],
                  ),
                );
              assert.ok(
                (await readHeader(COMPANY)).rows[0].capture,
                'North could not read its own statement header',
              );
              assert.equal(
                (await readBytes(COMPANY)).rowCount,
                1,
                'North could not read its own statement bytes',
              );
              assert.equal(
                (await readHeader(south)).rows[0].capture,
                null,
                'North capture was readable under South',
              );
              assert.equal(
                (await readBytes(south)).rowCount,
                0,
                'North capture bytes were readable under South',
              );
              const permission = reportColumnPermission(
                NS + ':field.custom_receipt_balance',
              );
              const revoke = await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
               WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND revoked_at IS NULL RETURNING role_id`,
                [tenantId, environmentId, permission],
              );
              assert.ok(revoke.rowCount);
              await assert.rejects(
                review(target),
                /statement is unavailable/u,
                'hidden credit was omitted from a customer copy',
              );
              await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
               WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3) AND role_id=ANY($4::uuid[])`,
                [
                  tenantId,
                  environmentId,
                  permission,
                  revoke.rows.map((r) => r.role_id),
                ],
              );
            },
          );
          await t.test(
            'PDF contains 100 rows and refuses 101 by name',
            async () => {
              const { recordId: customer } = await account('Large account');
              const first = await issue(customer, 'receipt', '1.00');
              await cloneReceipts(pool, fixture.authored, first, 2, 100);
              const target = selection(customer);
              const exact = await review(target);
              assert.equal(exact.lineCount, 100);
              const id = await capture(target, exact.digest);
              await publish(id);
              const reply = await download(id);
              assert.equal(reply.status, 200);
              const text = documentPdfText(
                Buffer.from(await reply.arrayBuffer()),
              );
              assert.match(text, /credit on account/u);
              for (let row = 2; row <= 100; row++)
                assert.ok(
                  text.includes('CAP-' + String(row).padStart(3, '0')),
                  'PDF omitted receipt ' + row,
                );
              await cloneReceipts(pool, fixture.authored, first, 101, 101);
              await assert.rejects(review(target), /at most 100 lines\.$/u);
            },
          );
          await t.test(
            'a company name with a slash issues and publishes',
            async () => {
              const companies = table(NS + ':entity.legal_entity');
              const companyName = escapeIdentifier(
                physicalNameFor('column', NS + ':field.legal_entity_name'),
              );
              const rename = (name: string) =>
                pool.query(
                  `UPDATE ${companies} SET ${companyName}=$4,revision=revision+1
                    WHERE (tenant_id,environment_id,record_id)=($1,$2,$3)`,
                  [tenantId, environmentId, COMPANY, name],
                );
              await rename('North O/A');
              try {
                const { recordId: customer } = await account('Slash customer');
                await issue(customer, 'fee_note', '65.00', due);
                const target = selection(customer);
                const id = await capture(target, (await review(target)).digest);
                await publish(id);
                const reply = await download(id);
                assert.equal(reply.status, 200, 'a slash in the company name');
                assert.match(
                  documentPdfText(Buffer.from(await reply.arrayBuffer())),
                  /North O\/A/u,
                );
              } finally {
                await rename('North Updated');
              }
            },
          );
          await t.test(
            'a statement the PDF cannot print is refused before its edition is claimed',
            async () => {
              const { recordId: customer } = await account('Łódź Rentals');
              await issue(customer, 'fee_note', '90.00', due);
              const target = selection(customer);
              const reviewedName = await review(target);
              await assert.rejects(
                capture(target, reviewedName.digest),
                /cannot render/u,
                'an unprintable statement claimed an edition',
              );
              const claimed = await pool.query(
                'SELECT 1 FROM platform.customer_statement_captures WHERE party_id=$1',
                [customer],
              );
              assert.equal(claimed.rowCount, 0, 'an edition was left pending');
            },
          );
          await t.test(
            'one occurrence replays its capture and refuses different input',
            async () => {
              const { recordId: customer } = await account('Replay customer');
              await issue(customer, 'fee_note', '55.00', due);
              const target = selection(customer);
              const reviewedReplay = await review(target);
              const occurrence = randomUUID();
              const first = await capture(
                target,
                reviewedReplay.digest,
                occurrence,
              );
              assert.equal(
                await capture(target, reviewedReplay.digest, occurrence),
                first,
                'a replayed occurrence made a second capture',
              );
              await assert.rejects(
                capture(target, '0'.repeat(64), occurrence),
                /different input/u,
                'one occurrence accepted different input',
              );
            },
          );
          await t.test(
            'rollback retains original PDF and a revoked originating amount blocks every reader',
            async () => {
              const retired = await service.draft(
                {
                  kind: 'retireDocumentTemplate',
                  schemaVersion: 'northstar.document-template-retire/v1',
                  templateId: template.templateId,
                  previousRevisionId: template.revisionId.replace(/_1$/u, '_2'),
                },
                'visualBuilder',
              );
              assert.equal(retired.status, 'drafted', JSON.stringify(retired));
              await service.approve(retired.patchId);
              await service.activate(retired.patchId);
              const afterRetire = await download(original);
              assert.equal(afterRetire.status, 200);
              assert.equal(
                digest(Buffer.from(await afterRetire.arrayBuffer())),
                digest(publishedBytes),
                'the issued PDF changed after its template was retired',
              );
              const previous = (await service.status()).activeReleaseRoot;
              await service.rollback();
              assert.notEqual(
                (await service.status()).activeReleaseRoot,
                previous,
              );
              const restored = await download(original);
              assert.equal(restored.status, 200);
              assert.equal(
                digest(Buffer.from(await restored.arrayBuffer())),
                digest(publishedBytes),
                'the issued PDF changed after rollback',
              );
              const getHeader = () =>
                direct((client) =>
                  client.query(
                    "SELECT platform.read_statement_header($1,$2,'view') AS capture",
                    [COMPANY, original],
                  ),
                );
              const getChildren = () =>
                direct((client) =>
                  client.query(
                    "SELECT ordinal,line FROM platform.read_statement_children($1,$2,'view')",
                    [COMPANY, original],
                  ),
                );
              const getPdf = () =>
                direct((client) =>
                  client.query(
                    'SELECT * FROM platform.download_customer_statement($1,$2)',
                    [COMPANY, original],
                  ),
                );
              assert.ok((await getHeader()).rows[0].capture);
              assert.equal((await getChildren()).rowCount, 3);
              assert.equal((await getPdf()).rowCount, 1);
              const permission = reportColumnPermission(
                NS + ':field.custom_fee_note_balance',
              );
              const revoked = await pool.query(
                `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
           WHERE (tenant_id,environment_id,permission_id)=($1,$2,$3)`,
                [tenantId, environmentId, permission],
              );
              assert.ok(revoked.rowCount);
              assert.equal(
                (await getHeader()).rows[0].capture,
                null,
                'frozen header exposed the revoked amount',
              );
              assert.equal(
                (await getChildren()).rowCount,
                0,
                'frozen children exposed the revoked amount',
              );
              assert.equal(
                (await getPdf()).rowCount,
                0,
                'revoked reader obtained the published PDF bytes',
              );
              assert.equal((await download(original)).status, 404);
            },
          );
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

async function cloneReceipts(
  pool: Pool,
  authored: Authored,
  original: string,
  start: number,
  end: number,
) {
  const relation = table(RECEIPT);
  const names = await pool.query<{ attname: string }>(
    "SELECT attname FROM pg_attribute WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated='' ORDER BY attnum",
    [relation],
  );
  const item = authored.openItems.find(
    (entry: Authored) => entry.entityId === RECEIPT,
  );
  const number = physicalNameFor('column', item.numberFieldId);
  const columns = names.rows.map(({ attname }) => attname);
  const values = columns.map((column) =>
    column === 'record_id'
      ? 'gen_random_uuid()'
      : column === number
        ? "'CAP-' || lpad(series::text,3,'0')"
        : escapeIdentifier(column),
  );
  await pool.query(
    `INSERT INTO ${relation} (${columns.map(escapeIdentifier)})
     SELECT ${values} FROM ${relation} CROSS JOIN generate_series($2::int,$3::int) series
     WHERE record_id=$1`,
    [original, start, end],
  );
}
