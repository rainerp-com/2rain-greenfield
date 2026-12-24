// postgres-suite: postgres-104 (estimate 360 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { renderRecordApprovals } from '../../apps/web/src/surface-runtime.js';
import { ReportChoicesSchema } from '../../packages/canonical-model/src/schemas.js';
import { draftReport } from '../../packages/customization/src/report-revision.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { escapeHtml } from '../../apps/web/src/html.js';
import {
  APPROVAL_READ_REQUIRED_SENTENCE,
  approvalReadSentence,
} from '../../packages/runtime/src/record-approvals.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  parsePinnedOperationCatalog,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

// LABOUR-COST-1 review fixes, one journey on PostgreSQL.
// Owner ruling 1 (review H1): a person who ALREADY holds the shipped Admin
// (a sealed staff role version, as an assignment stores it) reads Pay notes;
// the owner marks the record type given by name only, it is approved and goes
// live; in that transaction (0217) the Admin holder moves to a narrower
// version with an audit row, and is refused on the page, the API, search,
// export, the assistant and the approvals list. The owner seat keeps it.
// Owner ruling 4: a role that names a write permission but not the view is
// refused the write (the operation would return the record). Owner ruling 5
// (review H3): an approver who may not read the record sees no staged values.
// Owner ruling 3: a person who does not hold the permissions cannot author
// the unmark (refused, saying so); the owner authors it, another approves,
// and it goes live; the signed terms refuse it once the author no longer
// holds them.

const NS = 'northstar.app';
/** A short, tag-free excerpt of a page for a failure message. */
const plain = (html: string) =>
  (html.startsWith('Context') ? html.slice(-600) : html)
    .slice(Math.max(0, html.indexOf('<main')))
    .replace(/<(style|script)[^]*?<\/\1>/gu, ' ')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/\s+/gu, ' ')
    .slice(0, 600);
const payNote = `${NS}:entity.custom_pay_note`;
const READ = `${NS}:permission.custom_pay_note_read`;
const SECRET = 'Secret pay 4242';
const listSurface = `${NS}:surface.custom_pay_note_list`;
const detailSurface = `${NS}:surface.custom_pay_note_detail`;
const listScope = `${NS}:parameter.custom_pay_note_list_legal_entity_scope`;
const getScope = `${NS}:parameter.custom_pay_note_get_legal_entity_scope`;
const pay = `${NS}:operation.custom_pay_note_action_pay`;
const payDecider = `${NS}:permission.custom_pay_note_approve_pay`;
const update = `${NS}:operation.custom_pay_note_update`;

test(
  'marking a record type given by name only takes it from people who already hold Admin, at go-live, on every way in',
  { timeout: 1_800_000 },
  async () => {
    await withEphemeralPostgres(
      'by-name-narrows-holders',
      async ({ connection, pool }) => {
        const options = {
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'by-name-narrows-holders',
        };
        const app = await startComposedApplication({ ...options, port: 0 });
        const opened = await openCustomizeService(options);
        try {
          const { service } = opened;
          const world = worldOver(app.runtime, String(connection.database));
          const cookie = (actor: 'buyer' | 'manager') => ({
            cookie: `northstar-demo-actor=${actor}`,
          });
          const as = <T>(
            actor: 'buyer' | 'manager',
            run: (view: RequestRuntimeView) => Promise<T>,
          ) => app.runtime.entry.run({ headers: cookie(actor) }, run);
          const [tenantId, environmentId, managerId] = await as(
            'manager',
            async (view) => [
              view.tenantId,
              view.environmentId,
              view.principalId,
            ],
          );
          // The office manager: the buyer's principal, given Admin below.
          const officeId = await as('buyer', async (view) => view.principalId);
          const contextFor = (principalId: string) =>
            new AuthenticatedRequestEntryAdapter(async () => ({
              tenantId,
              environmentId,
              principalId,
            })).enter({});
          const draftAndApprove = async (
            change: unknown,
            actor?: Awaited<ReturnType<typeof contextFor>>,
          ) => {
            const drafted = await service.draft(
              change as Parameters<typeof service.draft>[0],
              'declarativeEditor',
              undefined,
              actor,
            );
            if (drafted.status !== 'drafted') return drafted;
            assert.equal(
              (await service.approve(drafted.patchId)).status,
              'approved',
            );
            return drafted;
          };
          const activate = async (change: unknown) => {
            const drafted = await draftAndApprove(change);
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            assert.equal(
              (await service.activate(drafted.patchId)).status,
              'activated',
            );
          };

          await activate({
            kind: 'changeSet',
            patches: [
              {
                kind: 'addRecordType',
                label: 'Pay note',
                companyOwnership: 'entityOwned',
                fields: [
                  { label: 'Name', type: 'text', required: true },
                  { label: 'Amount', type: 'number' },
                  { label: 'Reference', type: 'text' },
                ],
              },
              {
                kind: 'declareLifecycle',
                entity: payNote,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Paid' }],
                transitions: [{ label: 'Pay', from: 'Open', to: 'Paid' }],
              },
              {
                kind: 'requireApproval',
                entity: payNote,
                action: 'Pay',
                argumentFields: [`${NS}:field.custom_pay_note_reference`],
              },
            ],
          });

          // Export: an owner-built record type is exported through a report's
          // audited CSV.
          const target = (await service.targets()).reports!.find(
            (candidate) => candidate.source.entityId === payNote,
          )!;
          const fieldOf = (suffix: string) =>
            target.fields.find((f) => f.operand.fieldId.endsWith('_' + suffix))!
              .operand.fieldId;
          const report = draftReport(
            target,
            'Pay by name',
            ReportChoicesSchema.parse({
              dimensions: [{ kind: 'direct', fieldId: fieldOf('name') }],
              filters: [],
              measures: [
                {
                  kind: 'inline',
                  operator: { kind: 'count' },
                  measureId: `${NS}:measure.custom_pay_count`,
                  label: 'Notes',
                },
              ],
              outputs: [{ kind: 'table' }, { kind: 'csv' }],
            }),
          );
          await activate(report);
          const reportSurface = report.reportId.replace(
            ':report.custom_',
            ':surface.custom_report_',
          );

          // Demo roles stand in for people in this server; the journey reads
          // only through the staff role versions and the owner seat, so the
          // demo memberships are withdrawn for every read (activation puts
          // them back, which is why `isolate` runs again after it).
          const isolate = () =>
            pool.query(
              `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
                WHERE (m.tenant_id,m.environment_id)=($1,$2) AND m.principal_id = ANY($3::uuid[])
                  AND NOT m.staff_company_assignment AND m.revoked_at IS NULL
                  AND NOT EXISTS (SELECT FROM platform.current_policy_roles r
                    WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
                      AND (r.role_key='staff-owner' OR r.role_key LIKE 'lc-named-%'))`,
              [tenantId, environmentId, [officeId, managerId]],
            );
          // The office manager already holds the shipped Admin in the company:
          // the sealed version an assignment stores (0118 staff_consume_membership).
          const admin = (
            await pool.query<{ version: string; grants: [string, string][] }>(
              `SELECT version::text, grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key='admin'`,
              [tenantId, environmentId],
            )
          ).rows[0]!;
          assert.ok(
            admin.grants.some(([p]) => p === READ),
            'Admin lacks the read',
          );
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
               VALUES ($1,$2,$3::uuid,'staff-business:admin:'||$4,true)`,
            [tenantId, environmentId, admin.version, admin.version],
          );
          for (const [permission, resource] of admin.grants)
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 VALUES ($1,$2,$3,$4,$5)`,
              [tenantId, environmentId, admin.version, permission, resource],
            );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships
               (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment,staff_assignment_revision,granted_at)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,true,1,clock_timestamp())`,
            [tenantId, environmentId, officeId, admin.version, COMPANY],
          );
          // A report's CSV also needs the export grant, which no published
          // role carries; the office manager is given it by name, so export
          // is reachable before the mark and only the Admin narrowing closes it.
          const exportRole = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`,
            [
              tenantId,
              environmentId,
              exportRole,
              `lc-named-${exportRole.slice(0, 8)}`,
            ],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               VALUES ($1,$2,$3,'northstar.runtime:permission.report_export','northstar.runtime:resource.report_export')`,
            [tenantId, environmentId, exportRole],
          );
          // The report's own grants (its query and field permissions) are
          // bindings no published role names either; copy them by name.
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
               FROM platform.current_policy_permission_grants g
               JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
              WHERE (g.tenant_id,g.environment_id)=($1,$2) AND r.role_key='local-demo-full-release'
                AND g.revoked_at IS NULL AND g.permission_id LIKE '%report%'
                AND g.permission_id <> 'northstar.runtime:permission.report_export'`,
            [tenantId, environmentId, exportRole],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
            [tenantId, environmentId, officeId, exportRole, COMPANY],
          );
          // The owner seat (0192), held by the manager.
          const seat = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'staff-owner')`,
            [tenantId, environmentId, seat],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
            [tenantId, environmentId, managerId, seat],
          );
          await pool.query(
            'SELECT north_star_internal.staff_owner_seat_sync($1,$2)',
            [tenantId, environmentId],
          );

          const note = await world.invoke('custom_pay_note_create', {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [`${NS}:field.custom_pay_note_name`]: SECRET,
              [`${NS}:field.custom_pay_note_amount`]: '4242',
            },
          });
          assert.ok(note.readBack, JSON.stringify(note));
          const noteId = note.readBack.recordId;
          // A Pay waiting for approval, with a staged value.
          const approvalId = await as('manager', (view) =>
            app.runtime.recordApprovals!.submit(
              view,
              pay,
              {
                recordId: noteId,
                expectedRevision: note.readBack!.revision,
                arguments: {
                  [`${NS}:field.custom_pay_note_reference`]: 'Staged 777',
                },
              },
              COMPANY,
            ),
          );
          assert.ok(approvalId);

          const get = (actor: 'buyer' | 'manager') =>
            as(actor, async (view) => {
              try {
                const result = await app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.custom_pay_note_get`,
                  arguments: { recordId: noteId, [getScope]: COMPANY },
                });
                return String(
                  result.records[0]?.values[`${NS}:field.custom_pay_note_name`],
                );
              } catch (error) {
                return String((error as { code?: unknown }).code ?? error);
              }
            });
          const search = (actor: 'buyer' | 'manager') =>
            as(actor, async (view) => {
              try {
                const result = await app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: `${NS}:query.custom_pay_note_search`,
                  arguments: {
                    text: 'Secret',
                    [`${NS}:parameter.custom_pay_note_search_legal_entity_scope`]:
                      COMPANY,
                  },
                });
                return JSON.stringify(result.records);
              } catch (error) {
                return String((error as { code?: unknown }).code ?? error);
              }
            });
          const page = async (actor: 'buyer' | 'manager', extra = '') => {
            const url = new URL(app.baseUrl);
            url.search = `surface=${encodeURIComponent(listSurface)}&${encodeURIComponent(listScope)}=${COMPANY}${extra}`;
            const response = await fetch(url, {
              headers: cookie(actor),
              redirect: 'manual',
            });
            return `${response.status} ${await response.text()}`;
          };
          const exported = async (actor: 'buyer' | 'manager') => {
            const url = new URL(app.baseUrl);
            url.searchParams.set('surface', reportSurface);
            url.searchParams.set(listScope, COMPANY);
            const response = await fetch(url, {
              headers: cookie(actor),
              redirect: 'manual',
            });
            const html = await response.text();
            const link = html.match(/href="([^"]+)">Export CSV<\/a>/u)?.[1];
            if (!link) return `${response.status} ${html}`;
            const file = await fetch(
              new URL(link.replaceAll('&amp;', '&'), url),
              {
                headers: cookie(actor),
                redirect: 'manual',
              },
            );
            return `${file.status} ${await file.text()}`;
          };
          const assistant = (actor: 'buyer' | 'manager') =>
            new OperationsAgentSession({
              runtime: app.runtime,
              immediateEdits: [],
              companyId: COMPANY,
              personHeaders: cookie(actor),
              approve: () => Promise.resolve(false),
            })
              // The person's screen is the Pay note itself: the assistant reads
              // it fresh, as the person, through the record's get query.
              .turnContext({
                surfaceId: detailSurface,
                recordId: noteId,
                search: `?surface=${encodeURIComponent(detailSurface)}&record=${noteId}&${encodeURIComponent(getScope)}=${COMPANY}`,
              })
              .catch((error: unknown) => String(error));
          const approvals = (actor: 'buyer' | 'manager') =>
            as(actor, (view) => app.runtime.recordApprovals!.worklist(view));
          const approvalsPage = (actor: 'buyer' | 'manager') =>
            as(
              actor,
              async (view) =>
                renderRecordApprovals(
                  view,
                  await app.runtime.recordApprovals!.worklist(view),
                  null,
                ).html,
            );
          const ways = async (actor: 'buyer' | 'manager') => ({
            api: await get(actor),
            search: await search(actor),
            page: await page(actor),
            pageSearch: await page(actor, '&q=Secret'),
            export: await exported(actor),
            assistant: await assistant(actor),
            approvals: JSON.stringify(await approvals(actor)),
          });

          // Before: Admin reads the Pay note on every way in.
          await isolate();
          const before = await ways('buyer');
          assert.equal(before.api, SECRET, 'Admin could not read before');
          for (const [way, seen] of Object.entries(before))
            assert.ok(
              seen
                .toLowerCase()
                .includes(
                  way === 'approvals' ? 'staged 777' : SECRET.toLowerCase(),
                ),
              `before the mark, Admin did not see it on ${way}: ${plain(seen)}`,
            );

          // The owner marks the record type; it is approved and goes live.
          await pool.query(
            `UPDATE platform.current_policy_memberships SET revoked_at=NULL
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND NOT staff_company_assignment`,
            [tenantId, environmentId, officeId],
          );
          await activate({
            kind: 'declarePermissionByName',
            permission: READ,
            mark: 'byName',
          });
          // BATCH-250A (review M3): the local demo's full role, its stand-in
          // for a role with all permissions, loses the marked read at
          // go-live too; the demo manager (the owner's stand-in) keeps it.
          const demoHolds = async (roleKey: string) =>
            (
              await pool.query<{ held: boolean }>(
                `SELECT EXISTS (SELECT FROM platform.current_policy_permission_grants g
                   JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
                  WHERE (g.tenant_id,g.environment_id,g.permission_id,r.role_key)=($1,$2,$3,$4)
                    AND g.revoked_at IS NULL) AS held`,
                [tenantId, environmentId, READ, roleKey],
              )
            ).rows[0]!.held;
          assert.equal(
            await demoHolds('local-demo-full-release'),
            false,
            'the local demo full role still holds a permission given by name only',
          );
          assert.equal(await demoHolds('local-demo-manager'), true);
          await isolate();

          // In the activation's own transaction: a narrower version, one
          // audit row, nothing else held from the record type.
          const narrowed = await pool.query<{
            removed: [string, string][];
            to_role_version: string | null;
          }>(
            `SELECT removed, to_role_version::text FROM north_star_internal.staff_role_narrowings
              WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND from_role_version=$4`,
            [tenantId, environmentId, officeId, admin.version],
          );
          assert.equal(
            narrowed.rowCount,
            1,
            'no audit row for the Admin holder',
          );
          const removed = narrowed.rows[0]!.removed.map(([p]) => p);
          for (const action of ['read', 'create', 'update', 'archive'])
            assert.ok(
              removed.includes(`${NS}:permission.custom_pay_note_${action}`),
              `the narrowing kept Pay note ${action}: ${removed.join(', ')}`,
            );
          assert.ok(removed.includes(payDecider), 'the approver kept deciding');
          const held = await pool.query<{ permission_id: string }>(
            `SELECT g.permission_id FROM platform.current_policy_memberships m
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                AND m.revoked_at IS NULL AND g.revoked_at IS NULL AND g.permission_id=$4`,
            [tenantId, environmentId, officeId, READ],
          );
          assert.equal(
            held.rowCount,
            0,
            'the Admin holder still holds the read after go-live',
          );

          // After: refused or absent on every way in.
          const after = await ways('buyer');
          assert.equal(
            after.api,
            'SEMANTIC_QUERY_POLICY_DENIED',
            `the Admin holder still reads the Pay note after go-live: ${after.api}`,
          );
          for (const [way, seen] of Object.entries(after))
            assert.ok(
              !seen.toLowerCase().includes(SECRET.toLowerCase()) &&
                !seen.includes('Staged 777'),
              `after go-live, the Admin holder still sees it on ${way}: ${plain(seen)}`,
            );
          assert.equal(
            after.approvals,
            '[]',
            'the approval still waits on them',
          );
          // The owner seat keeps it.
          assert.equal(await get('manager'), SECRET, 'the owner lost it');
          assert.ok((await approvals('manager')).length === 1);

          // Owner ruling 5 (review H3): an approver who may decide but not
          // read sees the request, never its staged values. Ruling 4: a role
          // that names the update but not the view is refused the update.
          const named = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`,
            [tenantId, environmentId, named, `lc-named-${named.slice(0, 8)}`],
          );
          for (const [permission, resource] of [
            [payDecider, payNote],
            [`${NS}:permission.custom_pay_note_update`, payNote],
          ])
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
                 VALUES ($1,$2,$3,$4,$5)`,
              [tenantId, environmentId, named, permission, resource],
            );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,$5)`,
            [tenantId, environmentId, officeId, named, COMPANY],
          );
          const deciding = await approvals('buyer');
          assert.equal(
            deciding.length,
            1,
            'the named approver sees no request',
          );
          assert.equal(
            deciding[0]!.input,
            null,
            'an approver who may not read the record received its staged values',
          );
          const decidingPage = await approvalsPage('buyer');
          assert.match(
            decidingPage,
            /Not shown: you may not read this record\./u,
          );
          assert.doesNotMatch(decidingPage, /Staged 777/u);
          assert.match(await approvalsPage('manager'), /Staged 777/u);
          // BATCH-250A (review M2, ruling): whoever may not read the record
          // cannot approve it. The page offers Decline only and says who
          // approves; the server refuses Approve with a closed code, never a
          // policy error, and the request still waits for someone who may
          // read it (the owner).
          // Review fix M2-a: the owner asked for this Pay and its approval
          // does not let the requester decide, so the owner cannot approve
          // it; the page names what is missing, never the owner.
          assert.ok(
            decidingPage.includes(
              escapeHtml(
                approvalReadSentence(
                  { readRefused: 'policy', status: 'PENDING' },
                  false,
                ),
              ),
            ),
            'the page does not say who may approve',
          );
          assert.ok(
            !decidingPage.includes(APPROVAL_READ_REQUIRED_SENTENCE) &&
              !/the owner always can/u.test(decidingPage),
            'the page says the owner can approve a request the owner made and may not decide',
          );
          assert.equal(deciding[0]!.readRefused, 'policy');
          assert.doesNotMatch(decidingPage, /value="APPROVED"/u);
          assert.match(decidingPage, /value="DECLINED"/u);
          assert.equal(
            await as('buyer', (view) =>
              app.runtime.recordApprovals!.decide(
                view,
                deciding[0]!.approvalId,
                'APPROVED',
                'Looks fine',
              ),
            ),
            'readRequired',
            'an approver who may not read the record approved it',
          );
          assert.equal(
            (await approvals('manager')).find(
              (request) => request.approvalId === deciding[0]!.approvalId,
            )?.status,
            'PENDING',
            'the refused approval changed the request',
          );
          assert.match(
            await approvalsPage('manager'),
            /value="APPROVED"/u,
            'the owner may no longer approve',
          );
          const revision = (await world.read('custom_pay_note', noteId))
            .revision;
          const write = await as('buyer', async (view) => {
            const operation = parsePinnedOperationCatalog(
              view.projections.operation.payload,
            ).find((candidate) => candidate.operationId === update)!;
            const input = {
              recordId: noteId,
              expectedRevision: revision,
              patch: { [`${NS}:field.custom_pay_note_amount`]: '1' },
            };
            try {
              const result = await app.runtime.operationGateway.invoke(
                view,
                {
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                  operationId: update,
                  input,
                  idempotencyKey: randomUUID(),
                  confirmationGrant:
                    operation.confirmation === 'humanRequired'
                      ? app.runtime.operationMediation.issueConfirmationGrant(
                          view,
                          update,
                          input,
                        )
                      : null,
                },
                app.runtime.operationMediation.issueInvocation(view, 'UI'),
              );
              return JSON.stringify(result);
            } catch (error) {
              return String((error as { code?: unknown }).code ?? error);
            }
          });
          assert.ok(
            !write.includes(SECRET),
            `an update without the view returned the record: ${write.slice(0, 300)}`,
          );
          assert.equal(write, 'SEMANTIC_OPERATION_POLICY_DENIED');

          // Owner ruling 3: a person who does not hold the permissions may
          // not author the unmark; the refusal says so.
          const unmark = {
            kind: 'declarePermissionByName',
            permission: READ,
            mark: 'all',
          };
          const author = randomUUID();
          const authorRole = randomUUID();
          await pool.query(
            `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,$4)`,
            [
              tenantId,
              environmentId,
              authorRole,
              `lc-author-${authorRole.slice(0, 8)}`,
            ],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
               VALUES ($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`,
            [tenantId, environmentId, authorRole],
          );
          await pool.query(
            `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,NULL)`,
            [tenantId, environmentId, author, authorRole],
          );
          const refused = await service.draft(
            unmark as Parameters<typeof service.draft>[0],
            'declarativeEditor',
            undefined,
            await contextFor(author),
          );
          assert.equal(
            (refused as { code?: string }).code,
            'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
            `a person without the permission authored the unmark: ${JSON.stringify(refused)}`,
          );
          assert.match(
            (refused as { message: string }).message,
            /Only a person who holds a permission may let every full role have it again\. You do not hold “[^”]+” \(northstar\.app:permission\.custom_pay_note_[a-z_]+\)/u,
          );
          // Only the owner holds it: the owner authors, another approves.
          const owners = await draftAndApprove(
            unmark,
            await contextFor(managerId),
          );
          assert.ok(owners.status === 'drafted', JSON.stringify(owners));
          // The signed terms carry the same rule: once the author no longer
          // holds the read, the review is not offered; holding it again, it is.
          const terms = async () =>
            (
              await pool.query<{ terms: unknown }>(
                `SELECT north_star_internal.staff_release_terms(p.tenant_id,p.environment_id,p.preparation_id,'customize') AS terms
                   FROM platform.release_activation_preparations p
                  WHERE (p.tenant_id,p.environment_id,p.target_release_id)=($1,$2,$3)
                  ORDER BY p.created_at DESC LIMIT 1`,
                [tenantId, environmentId, owners.releaseId],
              )
            ).rows[0]?.terms ?? null;
          assert.notEqual(
            await terms(),
            null,
            'the owner’s unmark has no terms',
          );
          await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
              WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4)`,
            [tenantId, environmentId, seat, READ],
          );
          assert.equal(
            await terms(),
            null,
            'the signed terms offered an unmark whose author does not hold the permission',
          );
          await pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=NULL
              WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4)`,
            [tenantId, environmentId, seat, READ],
          );
          assert.notEqual(await terms(), null);
          assert.equal(
            (await service.activate(owners.patchId)).status,
            'activated',
          );
          // Owner ruling 2: nobody gains anything at go-live.
          await isolate();
          assert.equal(
            await get('buyer'),
            'SEMANTIC_QUERY_POLICY_DENIED',
            'the unmark gave an existing Admin holder the read at go-live',
          );

          // BATCH-250A (review M1): rolling back a mark is an unmark. A person
          // who does not hold the permissions may not roll it back; the owner
          // may, and an existing Admin holder still gains nothing.
          await activate({
            kind: 'declarePermissionByName',
            permission: READ,
            mark: 'byName',
          });
          await assert.rejects(
            service.rollback(undefined, undefined, await contextFor(author)),
            (error: { code?: string; message?: string }) =>
              error.code === 'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD' &&
              /^Rolling back this change lets every full role have “[^”]+” \(northstar\.app:permission\.custom_pay_note_[a-z_]+\) again\./u.test(
                String(error.message),
              ),
            'a person without the permission rolled back the mark',
          );
          assert.equal(
            (
              await service.rollback(
                undefined,
                undefined,
                await contextFor(managerId),
              )
            ).status,
            'rolledBack',
          );
          await isolate();
          assert.equal(
            await get('buyer'),
            'SEMANTIC_QUERY_POLICY_DENIED',
            'the rollback gave an existing Admin holder the read',
          );

          // BATCH-250A fix (review F1, ruling): the draft step asks a role
          // written by the change being drafted for the view of what it may
          // change; a role with the view goes live, and a later unrelated
          // change drafts and goes live on top of it (the recorded chain is
          // replayed on every draft and at go-live).
          const clerk = (applicationPermissions: string[]) => ({
            kind: 'saveStaffRole',
            role: {
              roleKey: 'pay-note-clerk',
              label: 'Pay note clerk',
              applicationPermissions,
            },
          });
          const UPDATE = `${NS}:permission.custom_pay_note_update`;
          const asked = await service.draft(
            clerk([UPDATE]) as Parameters<typeof service.draft>[0],
            'declarativeEditor',
            undefined,
            await contextFor(managerId),
          );
          assert.equal(
            (asked as { status?: string }).status,
            'refused',
            `a role drafted now that may change a pay note but not view it was made: ${JSON.stringify(asked).slice(0, 300)}`,
          );
          assert.match(
            (asked as { message: string }).message,
            /A role that may “[^”]+” must also view the record it changes: add “[^”]+” \(northstar\.app:permission\.custom_pay_note_read\)\./u,
          );
          for (const change of [
            clerk([UPDATE, READ]),
            {
              kind: 'addField',
              entity: payNote,
              field: { label: 'Clerk note', type: 'text' },
            },
          ]) {
            const drafted = await draftAndApprove(
              change,
              await contextFor(managerId),
            );
            assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
            assert.equal(
              (await service.activate(drafted.patchId)).status,
              'activated',
            );
          }
        } finally {
          await opened.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
