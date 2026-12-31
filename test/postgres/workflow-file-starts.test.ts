// postgres-suite: postgres-868 (estimate 364 s)
/**
 * BILL-IN-1, slice D, on PostgreSQL: a photo that somebody hands in starts a
 * workflow, as an email does, for a company that cuts reeds. It is put on a type
 * of its own, a tray, which no code names. The reader is the test's own: no
 * model, no key, no network.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  documentAttachPermission,
  DOCUMENT_PERMISSIONS,
} from '../../packages/canonical-model/src/documents.js';
import { PAPER } from '../../packages/canonical-model/src/mail-source.js';
import {
  provisionLocalDemoAuthorization,
  rolePool,
  trustedContext,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  DEMO_DOCUMENT_SCANNER,
  documentDigest,
} from '../../packages/postgres-provider/src/document-content.js';
import { scanStage } from '../../packages/postgres-provider/src/document-scan-stage.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { withWorkflowTransaction } from '../../packages/postgres-provider/src/workflow-consumer.js';
import {
  startByFile,
  startByMail,
} from '../../packages/postgres-provider/src/workflow-mail.js';
import { documentDeadline } from '../../packages/runtime/src/document-gateway.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import {
  paperReply,
  type AskedPaper,
  type PaperScript,
} from '../helpers/paper-script.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  PAPERS_LIST,
  papersList,
  REED_TYPES,
  reedDesign,
  reedFill,
  SLIP,
} from '../helpers/reed-design.js';
import { readSourceView } from '../helpers/source-lists.js';
import { textPdf } from '../helpers/text-pdf.js';
import { inSignedStore, openPrograms } from '../helpers/programs-word.js';
import { clockDesk, COMPANY, J } from '../helpers/workflow-clock-desk.js';
import {
  entity,
  field,
  type FlowMade,
} from '../helpers/workflow-flow-world.js';

const TRAY = 'reed_tray';
const PUT_ON = field(`${TRAY}_put_on`);
const OTHER = field(`${TRAY}_other`);
const filesField = (fieldId: string, label: string) => ({
  kind: 'addDocumentField',
  schemaVersion: 'northstar.document-field/v1',
  type: 'files',
  entityId: entity(TRAY),
  fieldId,
  label,
  maxCount: 20,
  required: false,
  allowedCategoryIds: [],
});
const trayDesign = [
  ...reedDesign,
  {
    kind: 'addRecordType',
    label: 'Reed tray',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  filesField(PUT_ON, 'Put on'),
  filesField(OTHER, 'Other'),
];
const { sender: _nobody, ...FILL } = reedFill();
void _nobody;
const FIXED = '00000000-0000-4000-8000-000000000081';
const reads = (
  workflowId: string,
  type: string,
  fieldId: string,
): FlowMade => ({
  workflowId,
  trigger: {
    kind: 'file',
    triggerVersion: 'v1',
    recordTypeId: entity(type),
    fieldId,
  },
  // Nobody sent it, so there is no sender to compare.
  grants: {
    operations: [],
    queries: [],
    papers: [FILL],
  },
  body: `sdk.readPaper({ file: 1, as: ${J(entity(SLIP))} });`,
  fixtures: [
    {
      event: {
        type: 'file',
        eventId: FIXED,
        recordTypeId: entity(type),
        recordId: FIXED,
        fieldId,
        handedInAt: '2027-01-04T12:00:00.000Z',
        legalEntityId: COMPANY,
      },
      effects: [
        {
          call: { kind: 'readPaper', file: 1, as: entity(SLIP) },
          result: { outcome: 'made', recordId: FIXED, reason: '', doubts: 0 },
        },
      ],
    },
  ],
});
/** A slip of one bundle whose sums are right. */
const slip = (
  number: string,
  over: Record<string, string> = {},
): PaperScript => ({
  fields: {
    Number: number,
    Grower: 'FEN',
    Total: '10.00',
    'Addressed to': 'Default legal entity, Mill Lane',
    ...over,
  },
  lines: {
    Bundles: [
      { Note: 'B', Count: '1', Price: '10.00', Amount: '10.00', Sort: 'R1' },
    ],
  },
});

test(
  'a file that is handed in becomes a draft',
  { timeout: 900_000 },
  async (t) => {
    const asked: AskedPaper[] = [];
    const papers = new Map<string, PaperScript>();
    /** The paper that the service answers with an error, every time. */
    let failsOn = '';
    await withEphemeralPostgres(
      'workflow-file-starts',
      async ({ connection, pool }) => {
        const desk = await clockDesk(
          connection,
          pool,
          'handed',
          [...trayDesign, papersList(trayDesign)],
          [...REED_TYPES, TRAY],
          undefined,
          {
            scanner: { scan: async ({ digest }) => ({ clean: true, digest }) },
            model: {
              modelId: 'scripted',
              mostMicros: 100_000,
              read: async (request) => {
                asked.push(request);
                const printed = request.parts
                  .map((part) =>
                    part.kind === 'text'
                      ? ''
                      : Buffer.from(part.data, 'base64').toString('latin1'),
                  )
                  .join('');
                if (failsOn && printed.includes(`PAPER ${failsOn}`))
                  throw new Error('the service failed on this file');
                return {
                  text: paperReply(
                    request,
                    papers.get(/PAPER ([\w-]+)/u.exec(printed)?.[1] ?? '') ??
                      {},
                  ),
                  stop: 'end',
                  costMicros: 20_000,
                };
              },
            },
          },
        );
        const scans = rolePool(
          `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          'north_star_document_scanner',
          1,
        );
        const ada = await desk.approver();
        const make = (type: string, values: object) =>
          desk.world
            .create(`custom_${type}`, values as never, {})
            .then(({ recordId }) => recordId);
        /** Somebody who may add files to trays, and nothing else of all this. */
        const somebody = async (name: string, more: string[] = []) => {
          const who = await trustedContext({
            tenantId: desk.tenantId,
            environmentId: desk.environmentId,
            principalId: randomUUID(),
          });
          await provisionLocalDemoAuthorization(
            pool,
            who,
            [
              ...['read', ...more].map((action) => ({
                action,
                permissionId: `northstar.app:permission.custom_${TRAY}_${action}`,
                resourceId: entity(TRAY),
              })),
              {
                action: 'attach',
                permissionId: documentAttachPermission(entity(TRAY)),
                resourceId: entity(TRAY),
              },
              ...(['view', 'upload', 'download'] as const).map((action) => ({
                action,
                permissionId: DOCUMENT_PERMISSIONS[action],
                resourceId: 'northstar.documents:resource.attachments',
              })),
              {
                action: 'read',
                permissionId:
                  'northstar.runtime:permission.legal-entity-read-scope',
                resourceId: 'northstar.runtime:scope.legal-entity',
              },
            ] as never,
            `hands-in-${name}`,
          );
          await pool.query(
            `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
             VALUES($1,$2,$3,$4,$5,'attended','active')`,
            [
              desk.tenantId,
              desk.environmentId,
              who.principalId,
              randomBytes(32),
              name,
            ],
          );
          return who;
        };
        /** As the page of a record keeps a file: put there, checked, and on it. */
        const hand = async (
          who: TrustedRequestContext,
          mark: string,
          on: string,
          {
            type = TRAY,
            to = PUT_ON,
            category = null as string | null,
            company = COMPANY as string,
          } = {},
        ) => {
          const view = await desk.gateway.loadView(who);
          const bytes = textPdf([`PAPER ${mark}`]);
          const upload = randomUUID();
          const as = <T>(sql: string, values: unknown[]) =>
            withTrustedRequestTransaction(
              desk.runtimePool,
              who,
              async (client) =>
                (await client.query<{ got: T }>(sql, values)).rows[0]!.got,
              'read committed',
            );
          await as(
            'SELECT platform.stage_document_upload($1,$2,$3,$4,$5,$6,$7,$8,$9) AS got',
            [
              company,
              entity(type),
              on,
              upload,
              to,
              category,
              `${mark}.pdf`,
              'application/pdf',
              bytes,
            ],
          );
          await scanStage(
            scans,
            DEMO_DOCUMENT_SCANNER,
            view,
            upload,
            documentDigest(bytes),
            bytes,
            'application/pdf',
            documentDeadline(AbortSignal.timeout(20_000)),
          );
          const { rows } = await pool.query<{ at: string }>(
            'SELECT platform.document_record_revision($1,$2,platform.document_storage($1,$2),$3,$4,$5) AS at',
            [desk.tenantId, desk.environmentId, entity(type), company, on],
          );
          return (
            await as<{ linkId: string }>(
              'SELECT platform.publish_document_upload($1,$2,$3,$4,$5,NULL,NULL) AS got',
              [
                upload,
                documentDigest(bytes),
                DEMO_DOCUMENT_SCANNER.policyVersion,
                view.release.releaseId,
                rows[0]!.at,
              ],
            )
          ).linkId;
        };
        const go = async () => {
          await startByFile(desk.worker, desk.scope);
          await desk.work();
        };
        const became = async (file: string) =>
          (
            await pool.query<{ said: string }>(
              `SELECT workflow_id || ': ' || became AS said FROM platform.file_starts WHERE file_id = $1 ORDER BY 1`,
              [file],
            )
          ).rows.map(({ said }) => said);
        const reading = async (file: string) =>
          (
            await pool.query<{
              outcome: string | null;
              reason: string | null;
              record_id: string | null;
              marks: { reason: string }[] | null;
              file_name: string;
            }>('SELECT * FROM platform.file_readings WHERE file_id = $1', [
              file,
            ])
          ).rows[0];
        const drafts = async () =>
          Number(
            (
              await pool.query(
                `SELECT count(*) AS n FROM platform.trust_business_change_documents WHERE record_type = $1 AND revision = 1 AND execution_principal_kind = 'AUTOMATION'`,
                [entity(SLIP)],
              )
            ).rows[0].n,
          );
        /** Somebody may open files, or may not any more. */
        const opens = (who: TrustedRequestContext, may: boolean) =>
          pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at = CASE WHEN $3 THEN NULL ELSE clock_timestamp() END
               FROM platform.current_policy_memberships m WHERE (m.tenant_id, m.environment_id, m.role_id) = (g.tenant_id, g.environment_id, g.role_id)
                AND (m.principal_id, g.permission_id) = ($1, $2)`,
            [who.principalId, DOCUMENT_PERMISSIONS.download, may],
          );
        const begin = (workflow: string, company: string = COMPANY) =>
          desk.press(ada, 'startAtMailbox', workflow, {}, undefined, company);
        /** Many more files with the bytes of one, put there by the same person. */
        const copies = (file: string, many: number) =>
          pool.query(
            `INSERT INTO platform.document_versions SELECT (jsonb_populate_record(v, jsonb_build_object('link_id', gen_random_uuid(),
                 'version_id', gen_random_uuid(), 'upload_id', gen_random_uuid()))).* FROM platform.document_versions v, generate_series(1, $2::int) WHERE v.link_id = $1`,
            [file, many],
          );
        const when = async (workflow: string) =>
          (await desk.list(ada)).get(workflow)!.when;
        try {
          await pool.query(
            "INSERT INTO platform.assistant_spending_limits (tenant_id, environment_id, revision, monthly_limit_micros, ruling) VALUES ($1, $2, 1, 20000000, 'a test')",
            [desk.tenantId, desk.environmentId],
          );
          await make('reed_grower', {
            name: 'Fen Reeds',
            code: 'FEN',
            writes_from: 'fen@marsh.example',
            where_it_goes: 'CA11 2222 3333',
          });
          await make('reed_sort', { name: 'Reed R1', code: 'R1' });
          const tray = await make(TRAY, { name: 'Monday' });
          const second = await make(TRAY, { name: 'Tuesday' });
          const dot = await somebody('dot');
          const early = await hand(dot, 'early', tray);
          await desk.automate({
            workflowId: 'growers',
            trigger: {
              kind: 'recordCreated',
              triggerVersion: 'v1',
              recordTypeId: entity('reed_grower'),
            },
            grants: { operations: [], queries: [] },
            body: 'sdk.now();',
            fixtures: [
              {
                event: {
                  type: 'recordCreated',
                  eventId: FIXED,
                  recordTypeId: entity('reed_grower'),
                  recordId: FIXED,
                  legalEntityId: COMPANY,
                },
                effects: [
                  { call: { kind: 'now' }, result: '2027-01-04T12:00:00.000Z' },
                ],
              },
            ],
          });
          const draft = await desk.automate(reads('trays', TRAY, PUT_ON));

          await t.test(
            'whoever approves it reads what starts it, with whose rights, and what leaves the company',
            () => {
              const said = J(draft);
              assert.match(
                said,
                /file or a photo that somebody puts in “Put on” of a “Reed tray” record starts it/u,
              );
              assert.match(said, /with the rights of whose start it is/u);
              assert.match(
                said,
                /Files that are handed in are sent to the AI service without anybody pressing a button/u,
              );
              assert.doesNotMatch(said, /come by email|of the email/u);
            },
          );

          await t.test(
            'nothing starts until somebody lets it begin, and nothing that was there before',
            async () => {
              const before = await hand(dot, 'before', tray);
              assert.match((await when('trays'))!, /Nobody has let it begin/u);
              const pressed = await begin('trays');
              assert.match(pressed.said, /the start is yours/u);
              assert.match(pressed.parts, /They get no right by it/u);
              assert.equal(await when('trays'), 'When a file is handed in.');
              await go();
              for (const file of [early, before])
                assert.deepEqual(await became(file), []);
              assert.equal(asked.length, 0);
            },
          );

          let first = '';
          await t.test(
            'a photo handed in becomes a draft with its lines, by the rights of whose start it is',
            async () => {
              papers.set('one', slip('S-1'));
              first = await hand(dot, 'one', tray);
              assert.deepEqual(await became(first), ['trays: waits']);
              await go();
              assert.deepEqual(await became(first), ['trays: started']);
              const one = (await reading(first))!;
              assert.equal(one.outcome, 'made', J(one));
              // Nobody sent it, so no mark speaks of a sender.
              assert.deepEqual(one.marks, []);
              const { rows } = await pool.query(
                `SELECT i.trigger_principal_id AS whose, i.trigger_record_id AS on_record, r.status,
                    (SELECT c.initiating_human_id FROM platform.trust_business_change_documents c WHERE c.record_id = $2::text AND c.revision = 1) AS made_for,
                    (SELECT count(*)::int FROM platform.document_versions v WHERE v.record_id = $2::uuid AND v.entity_id = $3) AS files
                   FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id) WHERE i.file_id = $1`,
                [first, one.record_id, entity(SLIP)],
              );
              assert.deepEqual(rows, [
                {
                  whose: ada.principalId,
                  on_record: tray,
                  status: 'COMPLETED',
                  made_for: ada.principalId,
                  files: 1,
                },
              ]);
            },
          );

          await t.test(
            'BATCH-303: a file that a button takes along was not handed in, and starts nothing',
            async () => {
              const client = await pool.connect();
              try {
                await client.query('BEGIN');
                const starts = async (from: string | null) => {
                  const { rows } = await client.query<{ id: string }>(
                    `INSERT INTO platform.document_versions SELECT (jsonb_populate_record(v, jsonb_build_object('link_id', gen_random_uuid(),
                         'version_id', gen_random_uuid(), 'upload_id', gen_random_uuid(), 'carried_from', $2::uuid))).* FROM platform.document_versions v WHERE v.link_id = $1
                       RETURNING link_id AS id`,
                    [first, from],
                  );
                  return (
                    await client.query(
                      'SELECT FROM platform.file_starts WHERE file_id = $1',
                      [rows[0]!.id],
                    )
                  ).rowCount;
                };
                assert.equal(await starts(null), 1);
                assert.equal(
                  await starts(first),
                  0,
                  'BATCH-303 a file taken along began a workflow',
                );
              } finally {
                await client.query('ROLLBACK');
                client.release();
              }
            },
          );

          await t.test(
            'the same photo twice makes one draft, also on another tray',
            async () => {
              const [many, calls] = [await drafts(), asked.length];
              const again = await hand(dot, 'one', tray);
              const elsewhere = await hand(dot, 'one', second);
              await go();
              for (const file of [again, elsewhere]) {
                const one = (await reading(file))!;
                assert.equal(one.outcome, 'there', J(one));
                assert.equal(one.record_id, (await reading(first))!.record_id);
              }
              assert.equal(await drafts(), many);
              assert.equal(asked.length, calls);
            },
          );

          await t.test(
            'two workers at once and one that dies: one file, one run',
            async () => {
              papers.set('race', slip('S-2'));
              const file = await hand(dot, 'race', tray);
              // One dies after the start was handed to it.
              await assert.rejects(
                withWorkflowTransaction(
                  desk.worker,
                  desk.scope,
                  async (client) => {
                    const { rows } = await client.query(
                      'SELECT * FROM platform.file_start_next()',
                    );
                    assert.equal(rows[0].file_id, file);
                    throw new Error('dies');
                  },
                ),
                /dies/u,
              );
              assert.deepEqual(await became(file), ['trays: waits']);
              const started = await Promise.all([
                startByFile(desk.worker, desk.scope),
                startByFile(desk.worker, desk.scope),
              ]);
              assert.equal(started[0]! + started[1]!, 1);
              // And the key behind it: a second run of this file is refused.
              await assert.rejects(
                withWorkflowTransaction(desk.worker, desk.scope, (client) =>
                  client.query(
                    `INSERT INTO platform.workflow_instances (tenant_id, environment_id, instance_id, workflow_id, legal_entity_id, schedule_id, file_id, trigger_principal_id)
                     SELECT tenant_id, environment_id, gen_random_uuid(), workflow_id, legal_entity_id, schedule_id, file_id, trigger_principal_id
                       FROM platform.workflow_instances WHERE file_id = $1`,
                    [file],
                  ),
                ),
                /workflow_instances_file_once/u,
              );
              await desk.work();
              assert.equal((await reading(file))!.outcome, 'made');
            },
          );

          await t.test(
            'only a person’s file on that field counts: no other field, no customer’s page',
            async () => {
              const other = await hand(dot, 'other', tray, { to: OTHER });
              assert.deepEqual(await became(other), []);
              // As a customer's page keeps one: under an account without a role.
              const copy = async (actor: string) =>
                (
                  await pool.query<{ link_id: string }>(
                    `INSERT INTO platform.document_versions SELECT (jsonb_populate_record(v, jsonb_build_object('link_id', gen_random_uuid(),
                         'version_id', gen_random_uuid(), 'upload_id', gen_random_uuid(), 'actor_id', $2::text))).*
                       FROM platform.document_versions v WHERE v.link_id = $1 RETURNING link_id`,
                    [first, actor],
                  )
                ).rows[0]!.link_id;
              assert.deepEqual(await became(await copy(randomUUID())), []);
              const person = await copy(dot.principalId);
              assert.deepEqual(await became(person), ['trays: waits']);
              await go();
              // Under no company, as the files of a type that all of them share.
              const { rows } = await pool.query<{ link_id: string }>(
                `WITH blob AS (INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
                    SELECT b.tenant_id, b.environment_id, 'shared', b.digest, b.content_type, b.bytes FROM platform.document_blobs b JOIN platform.document_versions v USING (tenant_id, environment_id, owner_scope, digest) WHERE v.link_id = $1)
                 INSERT INTO platform.document_versions SELECT (jsonb_populate_record(v, jsonb_build_object('link_id', gen_random_uuid(),
                     'version_id', gen_random_uuid(), 'upload_id', gen_random_uuid(), 'owner_scope', 'shared'))).*
                   FROM platform.document_versions v WHERE v.link_id = $1 RETURNING link_id`,
                [first],
              );
              assert.deepEqual(await became(rows[0]!.link_id), []);
            },
          );

          await t.test(
            'who loses a right that it needs starts no draft: it stands still, says so, and goes on when it is back',
            async () => {
              papers.set('kept', slip('S-3'));
              const file = await hand(dot, 'kept', tray);
              const calls = asked.length;
              await startByFile(desk.worker, desk.scope);
              const run = async () =>
                (
                  await pool.query(
                    'SELECT r.run_id AS id, r.status, r.reason FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id) WHERE i.file_id = $1',
                    [file],
                  )
                ).rows[0];
              await opens(ada, false);
              let stands: Awaited<ReturnType<typeof run>>;
              try {
                await desk.work();
                stands = await run();
                assert.deepEqual(
                  [stands.status, stands.reason],
                  ['SUSPENDED', 'clock-person-no-right'],
                );
                assert.equal(await reading(file), undefined);
                assert.equal(asked.length, calls);
                // Its turn comes while they may not: no run, and the start stays.
                const meanwhile = await hand(dot, 'meanwhile', tray);
                await go();
                assert.deepEqual(await became(meanwhile), ['trays: noRight']);
                assert.equal(await when('trays'), 'When a file is handed in.');
                // Nor could they begin one now.
                assert.doesNotMatch((await begin('trays')).said, /yours/u);
              } finally {
                await opens(ada, true);
              }
              await desk.goOn(ada, stands.id);
              await desk.work();
              assert.equal((await reading(file))?.outcome, 'made');
            },
          );

          await t.test(
            'a file that is taken off before its turn starts nothing; one that is taken off while it waits is not read',
            async () => {
              const calls = asked.length;
              const off = (file: string) =>
                pool.query(
                  `INSERT INTO platform.document_link_events (tenant_id, environment_id, link_id, event_no, taken_off, reason, actor_id, record_revision, release_id)
                   SELECT tenant_id, environment_id, link_id, 1, true, 'wrong one', actor_id, record_revision, release_id FROM platform.document_versions WHERE link_id = $1`,
                  [file],
                );
              const gone = await hand(dot, 'gone', tray);
              await off(gone);
              await go();
              assert.deepEqual(await became(gone), ['trays: gone']);
              const late = await hand(dot, 'late', tray);
              await startByFile(desk.worker, desk.scope);
              await off(late);
              await desk.work();
              assert.equal(await reading(late), undefined);
              assert.equal(asked.length, calls);
              // Between the answer and the draft.
              const many = await drafts();
              papers.set('answered', slip('S-31'));
              const answered = await hand(dot, 'answered', tray);
              await startByFile(desk.worker, desk.scope);
              for (
                let pass = 0;
                pass < 5 && asked.length === calls;
                pass += 1
              ) {
                await desk.execution.tick(desk.scope);
                await desk.papers!.settled();
              }
              assert.equal(asked.length, calls + 1);
              await off(answered);
              await desk.work();
              assert.equal((await reading(answered))!.outcome, null);
              assert.equal(await drafts(), many);
              const { rows } = await pool.query(
                `SELECT DISTINCT r.status, r.reason FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id) WHERE i.file_id = ANY($1)`,
                [[late, answered]],
              );
              assert.deepEqual(rows, [
                { status: 'SUSPENDED', reason: 'file-gone' },
              ]);
            },
          );

          await t.test(
            'the list shows a whole row only to who may open the file and see what is made of it',
            async () => {
              papers.set('sum', slip('S-4', { Total: '99.00' }));
              const file = await hand(dot, 'sum', tray);
              papers.set('advert', { fields: {}, lines: {} });
              const advert = await hand(dot, 'advert', tray);
              await go();
              assert.equal((await reading(file))!.outcome, 'made');
              assert.equal((await reading(advert))!.outcome, 'refused');
              const listed = async (who: TrustedRequestContext) =>
                (
                  await readSourceView(
                    desk.queryGateway,
                    await desk.gateway.loadView(who),
                    PAPERS_LIST,
                    'All',
                    COMPANY,
                  )
                ).rows;
              const mine = await listed(ada);
              assert.match(J(mine), /given 99\.00/u);
              assert.match(J(mine), /not a Reed slip/u);
              assert.equal(
                mine.find(({ text }) => text[PAPER.file] === 'sum.pdf')?.text[
                  PAPER.stands
                ],
                'A draft was made',
              );
              // Who handed them in may see no slip: no row, no count, no reason.
              assert.deepEqual(await listed(dot), []);
              // Nor that anything ran for it, though they read that tray.
              const ran = async (who: TrustedRequestContext) =>
                (
                  await desk.answers.runs(await desk.gateway.loadView(who), {
                    record: tray,
                  })
                ).runs;
              assert.ok((await ran(ada)).length > 0);
              assert.deepEqual(await ran(dot), []);
              await desk
                .person('Bo', [
                  [SLIP, 'read'],
                  [SLIP, 'list'],
                ])
                .then((bo) =>
                  bo(async (_, view) => {
                    const { rows } = await readSourceView(
                      desk.queryGateway,
                      view,
                      PAPERS_LIST,
                      'All',
                      COMPANY,
                    );
                    assert.ok(rows.length > 0);
                    assert.doesNotMatch(J(rows), /99\.00|not a Reed slip/u);
                  }),
                );
            },
          );

          await t.test(
            'files and mail share one part of the starts, files the smaller one, and a record still starts its workflow',
            async () => {
              await desk.stopAll();
              const full = await make(TRAY, { name: 'Full' });
              const waiting = await hand(dot, 'many', full);
              await copies(waiting, 70);
              // Runs that emails or files began in some other company, as many as
              // asked for; none came here.
              const others = (by: 'mail_id' | 'file_id', many: number) =>
                pool.query(
                  `SET session_replication_role = replica;
                   WITH one AS (SELECT i.*, r.run_id FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id, environment_id, instance_id) WHERE i.file_id = '${first}'),
                   made AS (INSERT INTO platform.workflow_instances (tenant_id, environment_id, instance_id, workflow_id, legal_entity_id, schedule_id, ${by}, planned_at, trigger_principal_id${by === 'file_id' ? ', record_type, trigger_record_id' : ''})
                     SELECT tenant_id, environment_id, gen_random_uuid(), workflow_id, gen_random_uuid(), schedule_id, gen_random_uuid(), planned_at, trigger_principal_id${by === 'file_id' ? ', record_type, trigger_record_id' : ''}
                       FROM one, generate_series(1, ${String(many)}) RETURNING *)
                   INSERT INTO platform.workflow_runs SELECT (jsonb_populate_record(r, jsonb_build_object('run_id', gen_random_uuid(), 'instance_id', m.instance_id,
                       'status', 'RUNNABLE', 'created_at', clock_timestamp() - interval '2 hours'))).* FROM made m, one JOIN platform.workflow_runs r ON r.run_id = one.run_id;
                   SET session_replication_role = origin;`,
                );
              const running = async () =>
                Number(
                  (
                    await pool.query(
                      "SELECT count(*) AS n FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id) WHERE i.file_id IS NOT NULL AND r.status = 'RUNNABLE'",
                    )
                  ).rows[0].n,
                );
              try {
                await others('mail_id', 95);
                for (let pass = 0; pass < 2; pass += 1)
                  await startByFile(desk.worker, desk.scope);
                assert.equal(await running(), 5);
                // Mail asks for the same: with 100 of both it is given nothing.
                await pool.query(
                  `SET session_replication_role = replica;
                 INSERT INTO platform.mail_starts (tenant_id, environment_id, company_id, connection_id, message_id, workflow_id, schedule_id, became, came_at)
                   SELECT tenant_id, environment_id, company_id, gen_random_uuid(), gen_random_uuid(), workflow_id, schedule_id, 'waits', came_at FROM platform.file_starts WHERE file_id = '${first}';
                 SET session_replication_role = origin;`,
                );
                const looked = async () => {
                  await startByMail(desk.worker, desk.scope);
                  return (
                    await pool.query('SELECT became FROM platform.mail_starts')
                  ).rows[0].became as string;
                };
                assert.equal(await looked(), 'waits');
                // A record is no part of it.
                await desk.world.create('custom_reed_grower', { name: 'Late' });
                await desk.claim();
                assert.equal(
                  Number(
                    (
                      await pool.query(
                        "SELECT count(*) AS n FROM platform.workflow_runs WHERE workflow_id = 'growers'",
                      )
                    ).rows[0].n,
                  ),
                  1,
                );
                await desk.stopAll();
                assert.notEqual(await looked(), 'waits');
                await others('file_id', 45);
                for (let pass = 0; pass < 2; pass += 1)
                  await startByFile(desk.worker, desk.scope);
                assert.equal(await running(), 50);
              } finally {
                await desk.stopAll();
                await pool.query(
                  "UPDATE platform.file_starts SET became = 'ended', decided_at = clock_timestamp() - interval '8 days' WHERE became = 'waits'",
                );
              }
            },
          );

          await t.test(
            'another field is another start, which nobody said yes to yet',
            async () => {
              const { rows } = await pool.query<{
                same: boolean;
                bound: string;
              }>(
                `SELECT platform.workflow_definition_digest(d) = platform.workflow_definition_digest(jsonb_populate_record(d, jsonb_build_object('field_id', $1::text))) AS same,
                    w.definition_bindings -> 'trays' ->> 'fieldId' AS bound
                   FROM platform.active_release_pointers p JOIN platform.workflow_definitions d USING (tenant_id, environment_id, release_id)
                   JOIN platform.workflow_activation_watermarks w ON (w.tenant_id, w.environment_id, w.pointer_id, w.fence) = (p.tenant_id, p.environment_id, p.pointer_id, p.fence)
                  WHERE d.workflow_id = 'trays'`,
                [OTHER],
              );
              assert.deepEqual(rows, [{ same: false, bound: PUT_ON }]);
            },
          );

          await t.test(
            'a draft that is given its own file starts nothing; a person’s file on it does',
            async () => {
              await desk.automate(reads('slips', SLIP, field(`${SLIP}_paper`)));
              assert.match((await begin('slips')).said, /yours/u);
              // The start that was there goes on under the new version.
              papers.set('loop', slip('S-5'));
              const file = await hand(dot, 'loop', tray);
              await go();
              const { record_id: made } = (await reading(file))!;
              const own = (
                await pool.query<{ link_id: string }>(
                  'SELECT link_id FROM platform.document_versions WHERE record_id = $1',
                  [made],
                )
              ).rows;
              assert.equal(own.length, 1);
              assert.deepEqual(await became(own[0]!.link_id), []);
              papers.set('by-hand', slip('S-6'));
              const theirs = await hand(ada, 'by-hand', made!, {
                type: SLIP,
                to: field(`${SLIP}_paper`),
                category: 'northstar.app:category.custom_reed_slip_paper',
              });
              assert.deepEqual(await became(theirs), ['slips: waits']);
              await go();
              assert.equal((await reading(theirs))!.outcome, 'made');
            },
          );

          await t.test(
            'another company starts nothing here, and no login touches the starts',
            async () => {
              const other = await desk.secondCompany();
              await assert.rejects(
                withTrustedRequestTransaction(
                  desk.runtimePool,
                  dot,
                  (client) =>
                    client.query(
                      'SELECT platform.file_start_put($1,$2,$3,NULL,false)',
                      [COMPANY, 'trays', randomUUID()],
                    ),
                  'read committed',
                ),
                /schedule\.unavailable/u,
              );
              // The same type, a file of the other company.
              const { rows } = await pool.query<{ link_id: string }>(
                `WITH blob AS (INSERT INTO platform.document_blobs (tenant_id, environment_id, owner_scope, digest, content_type, bytes)
                    SELECT b.tenant_id, b.environment_id, $2, b.digest, b.content_type, b.bytes FROM platform.document_blobs b JOIN platform.document_versions v USING (tenant_id, environment_id, owner_scope, digest) WHERE v.link_id = $1)
                 INSERT INTO platform.document_versions SELECT (jsonb_populate_record(v, jsonb_build_object('link_id', gen_random_uuid(),
                     'version_id', gen_random_uuid(), 'upload_id', gen_random_uuid(), 'owner_scope', $2::text))).*
                   FROM platform.document_versions v WHERE v.link_id = $1 RETURNING link_id`,
                [first, other],
              );
              assert.deepEqual(await became(rows[0]!.link_id), []);
              await assert.rejects(
                desk.runtimePool.query('SELECT 1 FROM platform.file_starts'),
                /permission denied/u,
              );
              await assert.rejects(
                desk.runtimePool.query(
                  'SELECT * FROM platform.file_start_next()',
                ),
                /permission denied/u,
              );
            },
          );

          await t.test(
            'a workflow whose papers wait keeps no other waiting, nor itself in another company',
            async () => {
              await pool.query(
                "UPDATE platform.workflow_runs SET created_at = created_at - interval '2 hours'",
              );
              await pool.query(
                "UPDATE platform.file_starts SET decided_at = decided_at - interval '2 hours'",
              );
              const yard = await desk.secondCompany('Third yard');
              const theirTray = randomUUID();
              const stands = await desk.world.invoke(`custom_${TRAY}_create`, {
                recordId: theirTray,
                legalEntityId: yard,
                values: { [field(`${TRAY}_name`)]: 'Theirs' },
                relations: {},
              });
              assert.equal(stands.outcome, 'succeeded', J(stands));
              assert.match((await begin('trays', yard)).said, /yours/u);
              // The papers of the day are used up, in this company.
              const day = (when: string) =>
                pool.query(
                  `SET session_replication_role = replica;
                   UPDATE platform.file_readings SET asked_at = ${when} WHERE file_name = 'used.pdf';
                   SET session_replication_role = origin;`,
                );
              await pool.query(
                `SET session_replication_role = replica;
                 INSERT INTO platform.file_readings SELECT (jsonb_populate_record(f, jsonb_build_object('reading_id', gen_random_uuid(),
                     'effect_id', gen_random_uuid(), 'asked_at', clock_timestamp(), 'file_name', 'used.pdf'))).*
                   FROM platform.file_readings f, generate_series(1, 200) WHERE f.file_id = '${first}';
                 SET session_replication_role = origin;`,
              );
              const running = async (workflow: string, company: string) =>
                (
                  await pool.query<{ run_id: string; waits: string | null }>(
                    `SELECT r.run_id, f.waits FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
                       LEFT JOIN platform.file_readings f ON f.run_id = r.run_id
                      WHERE i.file_id IS NOT NULL AND r.status = 'RUNNABLE' AND (i.workflow_id, i.legal_entity_id) = ($1, $2)`,
                    [workflow, company],
                  )
                ).rows;
              try {
                papers.set('flood', slip('S-8'));
                const flooded = await make(TRAY, { name: 'Flooded' });
                await copies(await hand(dot, 'flood', flooded), 70);
                await startByFile(desk.worker, desk.scope);
                const waits = async () =>
                  (await running('trays', COMPANY)).filter(
                    (one) => one.waits === 'dayFull',
                  );
                for (let pass = 0; pass < 5; pass += 1) {
                  if ((await waits()).length) break;
                  await desk.execution.tick(desk.scope);
                  await desk.papers!.settled();
                }
                assert.ok((await waits()).length > 0);
                const theirs = await hand(dot, 'theirs', theirTray, {
                  company: yard,
                });
                const made = (await reading(first))!.record_id!;
                const beside = await hand(ada, 'beside', made, {
                  type: SLIP,
                  to: field(`${SLIP}_paper`),
                  category: 'northstar.app:category.custom_reed_slip_paper',
                });
                // In the same pass, though seventy older ones wait.
                await startByFile(desk.worker, desk.scope);
                assert.deepEqual(
                  [await became(theirs), await became(beside)],
                  [['trays: started'], ['slips: started']],
                );
                assert.equal((await running('trays', COMPANY)).length, 10);

                // One that waits is enough to pass it over.
                const [one] = await waits();
                await pool.query(
                  `UPDATE platform.workflow_runs SET status = 'CANCELLED', reason = 'stopped-by-person' WHERE status = 'RUNNABLE' AND run_id <> $1`,
                  [one!.run_id],
                );
                await startByFile(desk.worker, desk.scope);
                assert.equal((await running('trays', COMPANY)).length, 1);

                // What a person reads of such a run, and how it is stopped.
                const stopped = await desk.press(
                  ada,
                  'stopRun',
                  `${one!.run_id}.1`,
                );
                assert.match(J(stopped.picture), /A file that is handed in/u);
                assert.doesNotMatch(J(stopped), /email|looked at the time/u);
                assert.match(stopped.parts, /It began to read a file/u);

                // Nothing in the way: they take turns, the oldest is not always first.
                await day("clock_timestamp() - interval '2 days'");
                await desk.stopAll();
                const next = await hand(dot, 'next', theirTray, {
                  company: yard,
                });
                await assert.rejects(
                  withWorkflowTransaction(
                    desk.worker,
                    desk.scope,
                    async (client) => {
                      const { rows } = await client.query<{ file_id: string }>(
                        'SELECT * FROM platform.file_start_next()',
                      );
                      assert.equal(rows[0]?.file_id, next);
                      throw new Error('only looked');
                    },
                  ),
                  /only looked/u,
                );
              } finally {
                await day("clock_timestamp() - interval '2 days'");
                await desk.stopAll();
                await pool.query(
                  "UPDATE platform.file_starts SET became = 'ended', decided_at = clock_timestamp() - interval '8 days' WHERE became = 'waits'",
                );
              }
            },
          );

          await t.test(
            'a paper that the reader fails on keeps the next one of its workflow from nothing',
            async () => {
              const running = async () =>
                (
                  await pool.query<{ waits: string | null }>(
                    `SELECT f.waits FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id)
                       LEFT JOIN platform.file_readings f ON f.run_id = r.run_id
                      WHERE i.file_id IS NOT NULL AND r.status = 'RUNNABLE' AND (i.workflow_id, i.legal_entity_id) = ('trays', $1)`,
                    [COMPANY],
                  )
                ).rows.map(({ waits }) => waits);
              // A run that waits never comes to rest: so many passes, and no more.
              const passes = async (done: () => Promise<boolean>) => {
                await startByFile(desk.worker, desk.scope);
                for (let pass = 0; pass < 12 && !(await done()); pass += 1) {
                  await desk.execution.tick(desk.scope);
                  await desk.papers!.settled();
                }
              };
              try {
                failsOn = 'unreadable';
                const own = await make(TRAY, { name: 'Smudged' });
                const failing = await hand(dot, 'unreadable', own);
                await passes(async () => (await running())[0] === 'readerAway');
                assert.deepEqual(await running(), ['readerAway']);
                // Tried many times already: again in six hours.
                await pool.query(
                  `SET session_replication_role = replica;
                   UPDATE platform.file_readings SET again_at = clock_timestamp() + interval '6 hours' WHERE file_id = '${failing}';
                   SET session_replication_role = origin;`,
                );
                papers.set('readable', slip('S-9'));
                const next = await hand(dot, 'readable', own);
                await passes(async () => (await running()).length === 1);
                assert.deepEqual(await became(next), ['trays: started']);
                assert.equal((await reading(next))!.outcome, 'made');
                assert.deepEqual(await running(), ['readerAway']);
                // It is one of the ten all the same.
                await copies(next, 12);
                await startByFile(desk.worker, desk.scope);
                assert.equal((await running()).length, 10);
              } finally {
                failsOn = '';
                await desk.stopAll();
                await pool.query(
                  "UPDATE platform.file_starts SET became = 'ended', decided_at = clock_timestamp() - interval '8 days' WHERE became = 'waits'",
                );
              }
            },
          );

          await t.test(
            'whose start it is may not open that very record: it stands still, and is not refused unheard',
            async () => {
              const file = await hand(dot, 'unseen', tray);
              const asks = desk.papers!;
              const step = asks.step.bind(asks);
              const calls = asked.length;
              // As a read answers of a record that is not theirs to see.
              asks.step = (call) =>
                step({
                  ...call,
                  queries: {
                    invoke: async () => ({ outcome: 'complete', records: [] }),
                  } as never,
                });
              try {
                await go();
              } finally {
                asks.step = step;
              }
              const { rows } = await pool.query(
                'SELECT r.status, r.reason FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id) WHERE i.file_id = $1',
                [file],
              );
              assert.deepEqual(rows, [
                { status: 'SUSPENDED', reason: 'clock-person-no-right' },
              ]);
              assert.equal(asked.length, calls);
            },
          );

          await t.test(
            'PROGRAMS-SIGNED-1: with the real sign-in a file starts nothing until the word is on',
            async () => {
              papers.set('signed', slip('S-70'));
              const file = await hand(dot, 'signed', tray);
              await inSignedStore(pool, async () => {
                assert.match(
                  (
                    await begin('trays').catch((error: Error) => ({
                      said: error.message,
                    }))
                  ).said,
                  /not open here yet|unavailable/u,
                );
                await go();
                assert.deepEqual(await became(file), ['trays: waits']);
                await openPrograms(pool);
                await go();
                assert.deepEqual(await became(file), ['trays: started']);
                assert.equal((await reading(file))!.outcome, 'made');
              });
            },
          );

          await t.test(
            'paused, going on and ended by hand; what was made and read stays',
            async () => {
              const hold = (what: string) =>
                desk.press(ada, 'holdClock', 'trays', { what });
              await hold('pause');
              const paused = await hand(dot, 'paused', tray);
              assert.deepEqual(await became(paused), ['trays: paused']);
              assert.equal(
                await when('trays'),
                'When a file is handed in (paused).',
              );
              assert.match(
                (await desk.list(ada)).get('trays')!.last!,
                /nothing was made of \d+, handed in while it was paused/u,
              );
              await hold('goOn');
              papers.set('goes-on', slip('S-7'));
              const goesOn = await hand(dot, 'goes-on', tray);
              await go();
              assert.equal((await reading(goesOn))!.outcome, 'made');
              const waiting = await hand(dot, 'ends', tray);
              await hold('end');
              await go();
              assert.deepEqual(await became(waiting), ['trays: ended']);
              // No start is left, and it still says what became of them, and why.
              await pool.query(
                "UPDATE platform.file_starts SET became = 'otherVersion' WHERE file_id = $1",
                [paused],
              );
              const last = (await desk.list(ada)).get('trays')!.last!;
              assert.match(
                last,
                /of 1, because the start they waited for ended/u,
              );
              assert.match(
                last,
                /of 1, because the workflow now asks for another/u,
              );
              assert.deepEqual(
                await became(await hand(dot, 'after', tray)),
                [],
              );
              assert.equal((await reading(first))!.outcome, 'made');
              await desk.publish({
                kind: 'saveWorkflow',
                workflow: { workflowId: 'trays', takenOff: true },
              });
              assert.equal((await desk.list(ada)).get('trays'), undefined);
              assert.equal((await reading(first))!.outcome, 'made');
            },
          );
        } finally {
          await scans.end();
          await desk.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
