// postgres-suite: postgres-139 (estimate 412 s)
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';
import { company, withCustomerLink } from '../helpers/customer-link-fixture.js';
import { documentPdfText } from '../helpers/document-pdf-text.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';

// X14 slice 3. Every record type, move and template below is a declared
// definition built through Customize; no code names a quote.
const id = (suffix: string) => 'northstar.app:' + suffix;

interface Decision {
  decision: string;
  outcome: string;
  version: string;
  digest: string;
  to_state: string;
}

// Each claim is its own subtest over one shared fixture, so an expected-red
// control kills exactly the claims its clause protects.
test(
  'a named contact approves or declines one issued version',
  { timeout: 1700000 },
  async (t) => {
    await withCustomerLink('contact-decide', async (f) => {
      await f.enroll();
      const { tenantId, environmentId } = f.staff;
      // Rental and repair: an estimate with priced lines in its own currency.
      const local = 'custom_service_estimate',
        entity = id('entity.' + local),
        lines = local + '_lines';
      // Fabrication: a drawing package reviewed without lines.
      const drawingLocal = 'custom_drawing_package',
        drawing = id('entity.' + drawingLocal);
      await f.live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'addRecordType',
            label: 'Service Estimate',
            companyOwnership: 'entityOwned',
            fields: [
              { label: 'Name', type: 'text', required: true },
              { label: 'Currency', type: 'currency', required: true },
            ],
          },
          {
            kind: 'addLineTable',
            entity,
            label: 'Lines',
            fields: [
              { label: 'Description', type: 'text', required: true },
              {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
                required: true,
              },
            ],
          },
          {
            kind: 'addLink',
            entity,
            target: id('entity.party'),
            label: 'Approver',
            recipientScope: 'tenantShared',
            required: false,
          },
          {
            kind: 'addRecordType',
            label: 'Drawing Package',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
          },
          {
            kind: 'addLink',
            entity: drawing,
            target: id('entity.party'),
            label: 'Reviewer',
            recipientScope: 'tenantShared',
            required: false,
          },
          // A decided package cannot change: its header and sheets are
          // editable only In review (the decision admission requires it).
          {
            kind: 'addLineTable',
            entity: drawing,
            label: 'Sheets',
            fields: [{ label: 'Title', type: 'text', required: true }],
          },
        ],
      });
      await f.live({
        kind: 'changeSet',
        patches: [
          {
            kind: 'declareLifecycle',
            entity,
            initial: 'Awaiting customer',
            states: [
              { label: 'Awaiting customer' },
              { label: 'Approved', role: 'success' },
              { label: 'Declined', role: 'blocked' },
            ],
            transitions: [
              { label: 'Approve', from: 'Awaiting customer', to: 'Approved' },
              { label: 'Decline', from: 'Awaiting customer', to: 'Declined' },
              { label: 'Reopen', from: 'Approved', to: 'Awaiting customer' },
            ],
          },
          {
            kind: 'declareLifecycle',
            entity: drawing,
            initial: 'In review',
            states: [
              { label: 'In review' },
              { label: 'Released', role: 'success' },
              { label: 'Returned', role: 'attention' },
            ],
            transitions: [
              { label: 'Release', from: 'In review', to: 'Released' },
              { label: 'Return', from: 'In review', to: 'Returned' },
            ],
          },
        ],
      });
      const format = {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
      };
      const field = (name: string) => id('field.' + local + '_' + name);
      const lineField = (name: string) => id('field.' + lines + '_' + name);
      const estimateSheet = {
        kind: 'addDocumentTemplateRevision',
        schemaVersion: 'northstar.document-template-revision/v1',
        templateId: id('template.custom_estimate_sheet'),
        revisionId: id('revision.custom_estimate_sheet_1'),
        previousRevisionId: null,
        entityId: entity,
        label: 'Estimate for approval',
        documentKind: 'quote',
        headerQueryId: id('query.' + local + '_get'),
        identityFieldId: field('name'),
        currencyFieldId: field('currency'),
        format,
        layout: [
          { kind: 'heading', text: 'Estimate' },
          { kind: 'field', label: 'Estimate', fieldId: field('name') },
          {
            kind: 'table',
            label: 'Work',
            queryId: id('query.' + lines + '_list'),
            parentRelationId: id('relation.' + lines + '_parent'),
            currencyFieldId: null,
            columns: [
              { fieldId: lineField('description'), label: 'Description' },
              { fieldId: lineField('amount'), label: 'Amount' },
            ],
          },
        ],
        pageNumbers: true,
      };
      const drawingSheet = {
        ...estimateSheet,
        templateId: id('template.custom_drawing_sheet'),
        revisionId: id('revision.custom_drawing_sheet_1'),
        entityId: drawing,
        label: 'Drawing for review',
        documentKind: 'workOrder',
        headerQueryId: id('query.' + drawingLocal + '_get'),
        identityFieldId: id('field.' + drawingLocal + '_name'),
        currencyFieldId: null,
        layout: [
          { kind: 'heading', text: 'Drawing package' },
          {
            kind: 'field',
            label: 'Package',
            fieldId: id('field.' + drawingLocal + '_name'),
          },
        ],
      };
      await f.live({
        kind: 'changeSet',
        patches: [estimateSheet, drawingSheet],
      });
      const targets =
        (await f.customize.service.targets()).customerLinkTargets ?? [];
      const move = (revisionId: string, label: string) =>
        targets
          .find((t) => t.revisionId === revisionId)!
          .moves!.find((m) => m.label === label)!.operationId;
      const approveOperation = move(estimateSheet.revisionId, 'Approve');
      const declineOperation = move(estimateSheet.revisionId, 'Decline');
      {
        assert.throws(() =>
          draftCustomerLink(targets, {
            kind: 'declareCustomerLink',
            revisionId: estimateSheet.revisionId,
            label: 'Approve estimate',
            contactRelationId: id('relation.' + local + '_approver'),
            maximumLifetimeHours: 2,
            approveOperationId: approveOperation,
            declineOperationId: approveOperation,
          }),
        );
      }
      const decideLink = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: estimateSheet.revisionId,
        label: 'Approve estimate',
        contactRelationId: id('relation.' + local + '_approver'),
        maximumLifetimeHours: 2,
        approveOperationId: approveOperation,
        declineOperationId: declineOperation,
      });
      const drawingLink = draftCustomerLink(targets, {
        kind: 'declareCustomerLink',
        revisionId: drawingSheet.revisionId,
        label: 'Review drawing',
        contactRelationId: id('relation.' + drawingLocal + '_reviewer'),
        maximumLifetimeHours: 2,
        approveOperationId: move(drawingSheet.revisionId, 'Release'),
        declineOperationId: move(drawingSheet.revisionId, 'Return'),
      });
      assert.equal(decideLink.purpose.kind, 'decide');
      await f.live({ kind: 'changeSet', patches: [decideLink, drawingLink] });
      await t.test(
        'an internal approval block cannot sit on a customer move',
        async () => {
          const refused = await f.customize.service.draft(
            { kind: 'requireApproval', entity, action: 'Approve' },
            'visualBuilder',
          );
          assert.notEqual(refused.status, 'drafted');
          assert.match(JSON.stringify(refused), /customer decision/u);
        },
      );
      // The issuer may disclose every field the issued PDFs render.
      for (const disclosed of [
        field('name'),
        field('currency'),
        lineField('description'),
        lineField('amount'),
        id('field.' + drawingLocal + '_name'),
      ])
        await f.pool.query(
          `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL ON CONFLICT DO NOTHING`,
          [
            tenantId,
            environmentId,
            f.principalId,
            disclosed.replace(':field.', ':permission.customer_disclose_'),
            disclosed,
          ],
        );

      // Physical names come only from the released storage plan.
      const physical = async (entityId: string) =>
        (
          await f.pool.query<{
            tab: string;
            state: string | null;
            rev: string;
          }>(
            `SELECT ent->>'physicalTableName' AS tab, ent #>> '{optimisticRevision,column}' AS rev,
              (SELECT c->>'physicalName' FROM jsonb_array_elements(ent->'columns') c
                WHERE c->>'canonicalFieldId' LIKE '%:derived_state_field.%') AS state
            FROM platform.document_storage($1,$2) storage, jsonb_array_elements(storage->'entities') ent
            WHERE ent->>'entityId'=$3`,
            [tenantId, environmentId, entityId],
          )
        ).rows[0]!;
      const header = await physical(entity);
      const drawingTable = await physical(drawing);
      const lineTable = await physical(id('entity.' + lines));
      for (const name of [
        ...Object.values(header),
        ...Object.values(lineTable),
      ])
        assert.match(String(name), /^[a-z][a-z0-9_]+$/u);
      const stateOf = async (record: string, table = header) =>
        (
          await f.pool.query<{ state: string }>(
            `SELECT "${table.state}" AS state FROM north_star_module."${table.tab}" WHERE record_id=$1`,
            [record],
          )
        ).rows[0]!.state;
      const revisionOf = async (record: string, table = header) =>
        (
          await f.pool.query<{ rev: string }>(
            `SELECT "${table.rev}"::text AS rev FROM north_star_module."${table.tab}" WHERE record_id=$1`,
            [record],
          )
        ).rows[0]!.rev;
      // A state ID ends in its record type's local name and the state slug.
      const stateName = (state: string) =>
        state
          .slice(state.lastIndexOf('.') + 1)
          .replace(/^custom_(?:service_estimate|drawing_package)_/u, '');
      const approved = 'approved';

      const estimate = async (
        name: string,
        amounts: string[],
        currency = 'CAD',
      ) => {
        const record = await f.world.create(
          local,
          { name, currency },
          { approver: f.morgan },
        );
        const lineIds = [];
        for (const [index, amount] of amounts.entries())
          lineIds.push(
            (
              await f.world.create(
                lines,
                {
                  line_number: String(index + 1),
                  description: 'Seal kit ' + String(index + 1),
                  amount,
                },
                { parent: record.recordId },
              )
            ).recordId,
          );
        return { record: record.recordId, lines: lineIds };
      };
      const publish = async (
        record: string,
        type = local,
        templateId = estimateSheet.templateId,
      ) => (await f.publish(record, type, templateId)).versionId;
      const staffChoice = (
        action: 'issue' | 'revoke',
        record: string,
        version: string | null,
        predecessor: string | null = null,
        definition = decideLink.definitionId,
      ) =>
        scoped(f.identityPool, f.staff, async (c) => {
          const choice = {
            action,
            record,
            version,
            predecessor,
            company,
            definition,
          };
          const review = await f.identity.review(c, f.staffSession, choice);
          return f.identity.confirm(
            c,
            f.staffSession,
            choice,
            review.deadline,
            review.reviewed,
            review.requestId,
          );
        });
      const invite = async (
        record: string,
        version: string,
        definition = decideLink.definitionId,
      ) => {
        const result = await staffChoice(
          'issue',
          record,
          version,
          null,
          definition,
        );
        assert.ok(result.contactInvitation);
        const token = new URLSearchParams(
          new URL(result.contactInvitation).hash.slice(1),
        ).get('invite')!;
        const claims = f.identity.invitations.read(token, f.realm.origin);
        const handle = await f.redeem(
          { url: result.contactInvitation, claims },
          await f.account(f.morgan),
        );
        assert.ok(handle, 'the named contact redeems a decision invitation');
        const digestOf = (
          await f.pool.query<{ digest: string }>(
            'SELECT digest FROM platform.contact_grants WHERE grant_id=$1',
            [claims.grant],
          )
        ).rows[0]!.digest;
        return { handle, grant: claims.grant, digest: digestOf, version };
      };
      type Invite = Awaited<ReturnType<typeof invite>>;
      // Opening the decision issues one challenge per outcome (the HTTP
      // route hands the browser the secrets; PostgreSQL keeps digests).
      const open = async (i: Invite) => {
        const approve = digest(randomBytes(32).toString('base64url')),
          decline = digest(randomBytes(32).toString('base64url'));
        const opened = (
          await f.reader.query<{ opened: boolean }>(
            'SELECT platform.contact_decision_open($1,$2,$3,$4,$5,$6,$7) AS opened',
            [
              tenantId,
              environmentId,
              digest(i.handle),
              f.realm.generation,
              i.grant,
              approve,
              decline,
            ],
          )
        ).rows[0]!.opened;
        return { opened, approve, decline };
      };
      const decideOn = async (
        client: pg.Pool | pg.PoolClient,
        i: Invite,
        choice: string,
        options: { key?: string; reviewed?: string; proof?: Buffer } = {},
      ) => {
        const proof =
          options.proof ??
          (await open(i))[choice === 'decline' ? 'decline' : 'approve'];
        return client
          .query<Decision>(
            'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8,$9)',
            [
              tenantId,
              environmentId,
              digest(i.handle),
              f.realm.generation,
              i.grant,
              options.key ?? randomUUID(),
              choice,
              options.reviewed ?? i.digest,
              proof,
            ],
          )
          .then((r) => r.rows);
      };
      const decide = (
        i: Invite,
        choice: string,
        options: { key?: string; reviewed?: string; proof?: Buffer } = {},
      ) => decideOn(f.reader, i, choice, options);
      const receiptOf = async (i: Invite) =>
        (
          await f.reader.query<Decision>(
            'SELECT * FROM platform.contact_decision_receipt($1,$2,$3,$4,$5)',
            [
              tenantId,
              environmentId,
              digest(i.handle),
              f.realm.generation,
              i.grant,
            ],
          )
        ).rows;
      // The trust receipts and occurrences written for one record.
      const evidence = async (record: string) =>
        (
          await f.pool.query<{
            changes: number;
            invocations: number;
            occurrences: number;
          }>(
            `SELECT (SELECT count(*)::int FROM platform.trust_business_change_documents WHERE record_id::text=$1 AND action_id = ANY($2::text[])) AS changes,
              (SELECT count(*)::int FROM platform.trust_action_invocations i JOIN platform.trust_business_change_documents c
                USING(tenant_id,environment_id,invocation_id) WHERE c.record_id::text=$1 AND i.channel='UI'
                AND i.policy_evaluator_version='northstar.contact-decision/v1') AS invocations,
              (SELECT count(*)::int FROM platform.record_creation_occurrences WHERE record_id::text=$1 AND kind='transitioned') AS occurrences`,
            [record, [approveOperation, declineOperation]],
          )
        ).rows[0]!;
      const decisions = async (record: string) =>
        (
          await f.pool.query<{ count: number }>(
            'SELECT count(*)::int AS count FROM platform.contact_decisions WHERE record_id=$1',
            [record],
          )
        ).rows[0]!.count;
      // Every table in every business schema: a decision may add one decision
      // and its events, and nothing else (no stock, ledger, payment or workflow).
      const counts = async () => {
        const tables = (
          await f.pool.query<{ name: string }>(
            `SELECT format('%I.%I',schemaname,relname) AS name FROM pg_stat_user_tables
            WHERE schemaname IN ('platform','north_star_module','north_star_internal') ORDER BY 1`,
          )
        ).rows.map((r) => r.name);
        const result = new Map<string, number>();
        for (const name of tables)
          result.set(
            name,
            (
              await f.pool.query<{ n: number }>(
                `SELECT count(*)::int AS n FROM ${name}`,
              )
            ).rows[0]!.n,
          );
        return result;
      };
      const changed = (
        before: Map<string, number>,
        after: Map<string, number>,
      ) =>
        Object.fromEntries(
          [...after].flatMap(([name, n]) =>
            n === (before.get(name) ?? 0)
              ? []
              : [[name, n - (before.get(name) ?? 0)]],
          ),
        );
      const lineUpdate = async (line: string, amount: string) =>
        f.world.invoke(lines + '_update', {
          recordId: line,
          expectedRevision: Number(await revisionOf(line, lineTable)),
          patch: { [lineField('amount')]: amount },
        });
      const lineArchive = async (line: string) =>
        f.world.invoke(lines + '_archive', {
          recordId: line,
          expectedRevision: Number(await revisionOf(line, lineTable)),
        });
      const lineAdd = (record: string, amount: string) =>
        f.world.invoke(lines + '_create', {
          recordId: randomUUID(),
          legalEntityId: company,
          values: {
            [lineField('line_number')]: '9',
            [lineField('description')]: 'Added labour',
            [lineField('amount')]: amount,
          },
          relations: { [id('relation.' + lines + '_parent')]: record },
        });
      // Wait until a session is blocked on a lock.
      const blocked = async (pattern: string, role = '') => {
        for (let attempt = 0; attempt < 400; attempt++) {
          const { rows } = await f.pool.query<{ n: number }>(
            `SELECT count(*)::int AS n FROM pg_stat_activity WHERE wait_event_type='Lock' AND (query LIKE $1 OR usename=$2)`,
            ['%' + pattern + '%', role],
          );
          if (rows[0]!.n > 0) return;
          await new Promise((resolve) => setTimeout(resolve, 25));
        }
        throw new Error('no session waited on ' + pattern);
      };
      // Every connection a race holds open is closed even when a step fails.
      const held_: (() => Promise<void>)[] = [];
      // A line writer that has written and holds its locks, paused before its
      // evidence insert until released.
      const pausedLineWriter = async (
        write: () => Promise<{ outcome: string }>,
      ) => {
        const gate = await f.pool.connect();
        let held = true;
        const release = async () => {
          if (!held) return;
          held = false;
          await gate.query('COMMIT');
          gate.release();
        };
        held_.push(release);
        await gate.query('BEGIN');
        await gate.query(
          'LOCK TABLE platform.trust_action_invocations IN SHARE MODE',
        );
        const result = write();
        result.catch(() => undefined);
        await blocked('trust_action_invocations');
        return { result, release };
      };
      // A contact decision that has committed nothing yet and holds its locks.
      const openDecision = async (i: Invite, choice: string) => {
        const client = await f.reader.connect();
        let held = true;
        const commit = async () => {
          if (!held) return;
          held = false;
          await client.query('COMMIT');
          client.release();
        };
        held_.push(commit);
        await client.query('BEGIN');
        const rows = await decideOn(client, i, choice);
        return { rows, commit };
      };

      // Store a changed copy of the active release's package (bypassing
      // Customize and the compiler), run one check, then restore the bytes.
      const tampered = async (
        change: (app: Record<string, unknown>) => void,
        run: () => Promise<void>,
      ) => {
        const revision = (
          await f.pool.query<{ revision: string; bytes: Buffer }>(
            `SELECT r.app_package_revision_id::text AS revision, a.desired_state AS bytes
            FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING(tenant_id,environment_id,release_id)
            JOIN platform.app_package_revisions a ON (a.tenant_id,a.revision_id)=(r.tenant_id,r.app_package_revision_id)
            WHERE (p.tenant_id,p.environment_id)=($1,$2)`,
            [tenantId, environmentId],
          )
        ).rows[0]!;
        const replace = async (bytes: Buffer) => {
          const c = await f.pool.connect();
          try {
            await c.query('BEGIN');
            await c.query(
              'ALTER TABLE platform.app_package_revisions DISABLE RULE app_package_revisions_reject_update',
            );
            const updated = await c.query(
              'UPDATE platform.app_package_revisions SET desired_state=$2 WHERE revision_id::text=$1',
              [revision.revision, bytes],
            );
            assert.equal(updated.rowCount, 1);
            await c.query(
              'ALTER TABLE platform.app_package_revisions ENABLE RULE app_package_revisions_reject_update',
            );
            await c.query('COMMIT');
          } catch (error) {
            await c.query('ROLLBACK');
            throw error;
          } finally {
            c.release();
          }
        };
        const app = JSON.parse(revision.bytes.toString('utf8')) as Record<
          string,
          unknown
        >;
        change(app);
        await replace(Buffer.from(JSON.stringify(app), 'utf8'));
        try {
          await run();
        } finally {
          await replace(revision.bytes);
        }
      };
      const approveMove = (app: Record<string, unknown>) => {
        const op = (app.operations as Record<string, unknown>[]).find(
          (o) => o.operationId === approveOperation,
        )!;
        const machine = (app.stateMachines as Record<string, unknown>[]).find(
          (m) => (m.entity as { targetId: string }).targetId === entity,
        )!;
        const transition = (
          machine.transitions as Record<string, unknown>[]
        ).find(
          (x) =>
            x.transitionId ===
            (op.effect as { transition: { targetId: string } }).transition
              .targetId,
        )!;
        return { op, transition };
      };
      // A stored release the compiler would refuse: no decision, no move,
      // no receipt; the same proof decides once the release is restored.
      const refusedAtWriter = async (
        label: string,
        change: (app: Record<string, unknown>) => void,
      ) => {
        const e = await estimate(label, ['10']);
        const i = await invite(e.record, await publish(e.record));
        const proofs = await open(i);
        assert.ok(proofs.opened);
        await tampered(change, async () => {
          assert.deepEqual(
            await decide(i, 'approve', { proof: proofs.approve }),
            [],
            label + ': the writer moved a refused edge',
          );
        });
        assert.equal(await decisions(e.record), 0);
        assert.equal(stateName(await stateOf(e.record)), 'awaiting_customer');
        assert.deepEqual(await evidence(e.record), {
          changes: 0,
          invocations: 0,
          occurrences: 0,
        });
        assert.equal(
          (await decide(i, 'approve', { proof: proofs.approve })).length,
          1,
          label + ': the restored release refused the decision',
        );
      };

      try {
        await t.test(
          'A decline proof leaves Approved unreachable',
          async () => {
            const e = await estimate('Lift pump repair', ['480']);
            const i = await invite(e.record, await publish(e.record));
            const proofs = await open(i);
            assert.ok(proofs.opened);
            // The decline challenge cannot approve.
            assert.deepEqual(
              await decide(i, 'approve', { proof: proofs.decline }),
              [],
              'a decline proof approved the record',
            );
            assert.notEqual(stateName(await stateOf(e.record)), approved);
            const declined = await decide(i, 'decline', {
              proof: proofs.decline,
            });
            assert.equal(declined.length, 1);
            assert.equal(declined[0]!.outcome, 'decline');
            assert.equal(stateName(await stateOf(e.record)), 'declined');
            assert.deepEqual(
              await decide(i, 'approve', { proof: proofs.approve }),
              [],
            );
            assert.equal(stateName(await stateOf(e.record)), 'declined');
          },
        );

        await t.test(
          'one decision, one move and one trust receipt with no other effect',
          async () => {
            const e = await estimate('Pallet jack repair', ['480']);
            const i = await invite(e.record, await publish(e.record));
            const revision = await revisionOf(e.record);
            const before = await counts();
            const proofs = await open(i);
            const declined = await decide(i, 'decline', {
              proof: proofs.decline,
            });
            assert.equal(declined.length, 1);
            assert.deepEqual(
              await decide(i, 'approve', { proof: proofs.approve }),
              [],
            );
            const delta = changed(before, await counts());
            assert.equal(
              delta['platform.record_creation_occurrences'],
              1,
              'the move left no transition occurrence',
            );
            // The shared move writer's facts, once each, and nothing else:
            // no stock movement, ledger line, payment or workflow start.
            assert.deepEqual(delta, {
              'platform.contact_access_events': 2,
              'platform.contact_decision_challenges': 2,
              'platform.contact_decisions': 1,
              // The occurrence's batch, sealed by the receipt's outbox row,
              // and the event source the workflow consumer resolves: both
              // written for every generic move; no run starts from them.
              'platform.record_creation_batches': 1,
              'platform.record_creation_occurrences': 1,
              'platform.trust_action_invocations': 1,
              'platform.trust_business_change_documents': 1,
              'platform.trust_domain_events': 1,
              'platform.trust_outbox': 1,
              'platform.workflow_event_sources': 1,
            });
            assert.deepEqual(
              Object.keys(delta).filter((name) =>
                /stock|ledger|payment|journal|card|workflow_(?!event_sources)/u.test(
                  name,
                ),
              ),
              [],
            );
            const change = (
              await f.pool.query<{
                record_type: string;
                revision: string;
                changes: {
                  oldState: { value: string };
                  newState: { value: string };
                }[];
                action_id: string;
                execution_principal_kind: string;
                execution_principal_id: string;
              }>(
                `SELECT c.record_type,c.revision::text,c.changes,c.action_id,c.execution_principal_kind,c.execution_principal_id::text
                FROM platform.trust_business_change_documents c WHERE c.record_id::text=$1 AND c.action_id=$2`,
                [e.record, declineOperation],
              )
            ).rows;
            assert.equal(change.length, 1);
            assert.equal(change[0]!.record_type, entity);
            assert.equal(change[0]!.action_id, declineOperation);
            assert.equal(Number(change[0]!.revision), Number(revision) + 1);
            assert.equal(
              Number(await revisionOf(e.record)),
              Number(revision) + 1,
            );
            assert.equal(
              stateName(change[0]!.changes[0]!.oldState.value),
              'awaiting_customer',
            );
            assert.equal(
              stateName(change[0]!.changes[0]!.newState.value),
              'declined',
            );
            assert.equal(change[0]!.execution_principal_kind, 'HUMAN');
            const occurrence = (
              await f.pool.query<{ company_id: string; to_state: string }>(
                `SELECT company_id::text,to_state FROM platform.record_creation_occurrences WHERE record_id=$1 AND kind='transitioned'`,
                [e.record],
              )
            ).rows;
            assert.deepEqual(
              occurrence.map((o) => [o.company_id, stateName(o.to_state)]),
              [[company, 'declined']],
            );
            const events = (
              await f.pool.query<{ event_type: string }>(
                'SELECT event_type FROM platform.contact_access_events WHERE grant_id=$1 AND event_type IN ($2,$3) ORDER BY occurred_at',
                [i.grant, 'decide', 'refuse'],
              )
            ).rows.map((r) => r.event_type);
            assert.deepEqual(events, ['decide', 'refuse']);
          },
        );

        await t.test(
          'an exact retry reads the committed receipt after its move',
          async () => {
            const e = await estimate('Fork positioner', ['480']);
            const i = await invite(e.record, await publish(e.record));
            const key = randomUUID();
            const proof = (await open(i)).decline;
            const first = await decide(i, 'decline', { key, proof });
            assert.equal(first.length, 1);
            assert.equal(stateName(await stateOf(e.record)), 'declined');
            assert.deepEqual(await decide(i, 'decline', { key, proof }), first);
            // A reload reads the stored decision without any retry key.
            assert.equal((await receiptOf(i))[0]?.decision, first[0]!.decision);
            assert.equal((await evidence(e.record)).invocations, 1);
          },
        );

        await t.test(
          'a different answer on a used key returns no receipt',
          async () => {
            const e = await estimate('Side shift', ['480']);
            const i = await invite(e.record, await publish(e.record));
            const key = randomUUID();
            const proofs = await open(i);
            assert.equal(
              (await decide(i, 'decline', { key, proof: proofs.decline }))
                .length,
              1,
            );
            assert.deepEqual(
              await decide(i, 'approve', { key, proof: proofs.approve }),
              [],
              'a different answer on a used key returns no receipt',
            );
          },
        );

        await t.test(
          'a CAD 540 revision leaves no CAD 480 move or receipt',
          async () => {
            const e = await estimate('Mast hydraulics', ['480']);
            const i480 = await invite(e.record, await publish(e.record));
            assert.equal(
              (await lineUpdate(e.lines[0]!, '540')).outcome,
              'succeeded',
            );
            assert.deepEqual(
              await decide(i480, 'approve'),
              [],
              'stale CAD 480 approval moved the record',
            );
            assert.equal(await decisions(e.record), 0);
            assert.equal(
              stateName(await stateOf(e.record)),
              'awaiting_customer',
            );
            const v540 = await publish(e.record);
            const i540 = await invite(e.record, v540);
            const fresh = await decide(i540, 'approve');
            assert.equal(fresh.length, 1);
            assert.equal(fresh[0]!.version, v540);
            assert.equal(stateName(await stateOf(e.record)), 'approved');
            assert.deepEqual(await decide(i480, 'approve'), []);
            assert.equal(await decisions(e.record), 1);
          },
        );

        await t.test('a proof over another PDF decides nothing', async () => {
          const first = await estimate('Forks and chains', ['120']);
          const firstInvite = await invite(
            first.record,
            await publish(first.record),
          );
          const other = await estimate('Forks and chains B', ['130']);
          const otherInvite = await invite(
            other.record,
            await publish(other.record),
          );
          assert.deepEqual(
            await decide(otherInvite, 'approve', {
              reviewed: firstInvite.digest,
            }),
            [],
            'a decision bound to another PDF moved the record',
          );
          assert.equal(await decisions(other.record), 0);
        });

        await t.test('a changed currency leaves no move', async () => {
          const e = await estimate('Battery swap', ['480']);
          const i = await invite(e.record, await publish(e.record));
          assert.equal(
            (
              await f.world.invoke(local + '_update', {
                recordId: e.record,
                expectedRevision: Number(await revisionOf(e.record)),
                patch: { [field('currency')]: 'USD' },
              })
            ).outcome,
            'succeeded',
          );
          assert.deepEqual(
            await decide(i, 'approve'),
            [],
            'a changed currency moved the record',
          );
          assert.equal(await decisions(e.record), 0);
        });

        await t.test('a revoked invitation decides nothing', async () => {
          const e = await estimate('Mast chain', ['75']);
          const i = await invite(e.record, await publish(e.record));
          const proofs = await open(i);
          await staffChoice('revoke', e.record, null, i.grant);
          assert.deepEqual(
            await decide(i, 'approve', { proof: proofs.approve }),
            [],
            'a revoked invitation moved the record',
          );
          assert.equal(await decisions(e.record), 0);
        });

        await t.test(
          'a retry after revocation returns no receipt',
          async () => {
            const e = await estimate('Tilt cylinder', ['60']);
            const i = await invite(e.record, await publish(e.record));
            const key = randomUUID();
            const proof = (await open(i)).approve;
            assert.equal(
              (await decide(i, 'approve', { key, proof })).length,
              1,
            );
            await staffChoice('revoke', e.record, null, i.grant);
            assert.deepEqual(
              await decide(i, 'approve', { key, proof }),
              [],
              'a revoked session read its stored receipt',
            );
            assert.deepEqual(await receiptOf(i), []);
          },
        );

        await t.test(
          'a challenge is single-use, unexpired and bound to its session and grant',
          async () => {
            const e = await estimate('Overhead guard', ['90']);
            const version = await publish(e.record);
            const [one, two] = [
              await invite(e.record, version),
              await invite(e.record, version),
            ];
            const mine = await open(one),
              theirs = await open(two);
            // Another session's (and grant's) challenge for the same answer.
            assert.deepEqual(
              await decide(one, 'approve', { proof: theirs.approve }),
              [],
              "another session's challenge decided",
            );
            // An expired challenge.
            await f.pool.query(
              `UPDATE platform.contact_decision_challenges SET issued_at=issued_at-interval '1 hour',
              expires_at=issued_at-interval '50 minutes' WHERE proof_digest=$1`,
              [mine.approve],
            );
            assert.deepEqual(
              await decide(one, 'approve', { proof: mine.approve }),
              [],
              'an expired challenge decided',
            );
            // A random proof nobody issued.
            assert.deepEqual(
              await decide(one, 'approve', { proof: randomBytes(32) }),
              [],
            );
            assert.equal(await decisions(e.record), 0);
            // A used challenge: the second use of the same proof is refused.
            const fresh = await open(one);
            assert.equal(
              (await decide(one, 'decline', { proof: fresh.decline })).length,
              1,
            );
            assert.deepEqual(
              await decide(one, 'decline', { proof: fresh.decline }),
              [],
            );
            assert.equal(await decisions(e.record), 1);
            // The spent probe (the page's "review again" hint) answers only for
            // this session's own proof: used -> true, unused -> false, and
            // another session's used proof -> false.
            const spent = async (i: Invite, proof: Buffer) =>
              (
                await f.reader.query<{ spent: boolean }>(
                  'SELECT platform.contact_decision_challenge_spent($1,$2,$3,$4,$5,$6) AS spent',
                  [
                    tenantId,
                    environmentId,
                    digest(i.handle),
                    f.realm.generation,
                    i.grant,
                    proof,
                  ],
                )
              ).rows[0]!.spent;
            assert.equal(
              await spent(one, fresh.decline),
              true,
              'own used proof reads as spent',
            );
            assert.equal(
              await spent(one, fresh.approve),
              false,
              'own unexpired unused proof reads as not spent',
            );
            assert.equal(
              await spent(two, fresh.decline),
              false,
              "another session's used proof reads as not spent",
            );
            assert.equal(
              (await open(two)).opened,
              false,
              'a decided obligation issued new challenges',
            );
          },
        );

        await t.test('opposite answers race to one decision', async () => {
          const e = await estimate('Steer axle', ['300']);
          const i = await invite(e.record, await publish(e.record));
          const proofs = await open(i);
          const [a, b] = await Promise.all([
            decide(i, 'approve', { proof: proofs.approve }),
            decide(i, 'decline', { proof: proofs.decline }),
          ]);
          assert.equal(a.length + b.length, 1);
          const winner = (a[0] ?? b[0])!;
          assert.equal(
            stateName(await stateOf(e.record)),
            winner.outcome === 'approve' ? 'approved' : 'declined',
          );
          assert.equal(await decisions(e.record), 1);
          // Two invitations for one obligation also serialize on it.
          const twice = await estimate('Load backrest', ['90']);
          const version = await publish(twice.record);
          const [one, two] = [
            await invite(twice.record, version),
            await invite(twice.record, version),
          ];
          const [p1, p2] = [await open(one), await open(two)];
          const [x, y] = await Promise.all([
            decide(one, 'approve', { proof: p1.approve }),
            decide(two, 'decline', { proof: p2.decline }),
          ]);
          assert.equal(x.length + y.length, 1);
          assert.equal(await decisions(twice.record), 1);
          assert.equal((await evidence(twice.record)).invocations, 1);
        });

        // Races with line writers. The writer commits first: the decision
        // sees the changed terms under its locks and refuses.
        const raceLineFirst = async (
          label: string,
          amounts: string[],
          write: (e: {
            record: string;
            lines: string[];
          }) => Promise<{ outcome: string }>,
        ) => {
          const e = await estimate(label, amounts);
          const i = await invite(e.record, await publish(e.record));
          const proofs = await open(i);
          const writer = await pausedLineWriter(() => write(e));
          const decision = decide(i, 'approve', { proof: proofs.approve });
          await blocked('contact_decide');
          await writer.release();
          assert.equal((await writer.result).outcome, 'succeeded');
          assert.deepEqual(
            await decision,
            [],
            label + ': the decision crossed a line change',
          );
          assert.equal(await decisions(e.record), 0);
          assert.equal(stateName(await stateOf(e.record)), 'awaiting_customer');
        };
        await t.test(
          'a line change that commits first refuses the decision',
          async () => {
            await raceLineFirst('Empty estimate', [], (e) =>
              lineAdd(e.record, '15'),
            );
            await raceLineFirst('Edited estimate', ['480'], (e) =>
              lineUpdate(e.lines[0]!, '540'),
            );
            await raceLineFirst('Shortened estimate', ['480', '20'], (e) =>
              lineArchive(e.lines[1]!),
            );
          },
        );

        // The decision commits first: the approved header refuses every late
        // line write, so the CAD 480 decision stays the record's terms.
        const raceDecisionFirst = async (
          label: string,
          amounts: string[],
          write: (e: {
            record: string;
            lines: string[];
          }) => Promise<{ outcome: string }>,
        ) => {
          const e = await estimate(label, amounts);
          const i = await invite(e.record, await publish(e.record));
          const decision = await openDecision(i, 'approve');
          assert.equal(decision.rows.length, 1);
          const late = write(e);
          late.catch(() => undefined);
          await blocked(lines, 'north_star_runtime');
          await decision.commit();
          const outcome = await late.then(
            (r) => r.outcome,
            () => 'refused',
          );
          assert.notEqual(
            outcome,
            'succeeded',
            label + ': a late line write changed an approved version',
          );
          assert.equal(stateName(await stateOf(e.record)), approved);
          assert.equal(await decisions(e.record), 1);
          return { ...e, invite: i, decision: decision.rows[0]! };
        };
        await t.test(
          'an approval that commits first refuses a late line insert, edit or removal',
          async () => {
            await raceDecisionFirst('Empty but approved', [], (e) =>
              lineAdd(e.record, '15'),
            );
            await raceDecisionFirst(
              'Approved then removed',
              ['480', '20'],
              (e) => lineArchive(e.lines[1]!),
            );
            const e = await raceDecisionFirst(
              'Approved then repriced',
              ['480'],
              (r) => lineUpdate(r.lines[0]!, '540'),
            );
            // The CAD 480 receipt still verifies against the retained bytes.
            const receipt = (
              await f.pool.query<{ digest: string; bytes: Buffer }>(
                `SELECT d.digest,b.bytes FROM platform.contact_decisions d
              JOIN platform.document_versions v USING(tenant_id,environment_id,version_id)
              JOIN platform.document_blobs b ON (b.tenant_id,b.environment_id,b.owner_scope,b.digest)=(v.tenant_id,v.environment_id,v.owner_scope,v.digest)
              WHERE d.record_id=$1`,
                [e.record],
              )
            ).rows;
            assert.equal(receipt.length, 1);
            assert.equal(
              createHash('sha256').update(receipt[0]!.bytes).digest('hex'),
              receipt[0]!.digest,
            );
            const text = documentPdfText(receipt[0]!.bytes);
            assert.match(text, /480/u);
            assert.doesNotMatch(text, /540/u);
            assert.equal(
              (await receiptOf(e.invite))[0]?.decision,
              e.decision.decision,
            );
            // CAD 540 needs the office to reopen, publish and ask again.
            assert.deepEqual(await decide(e.invite, 'approve'), []);
            assert.equal(
              (
                await f.world.invoke(local + '_action_reopen', {
                  recordId: e.record,
                  expectedRevision: Number(await revisionOf(e.record)),
                })
              ).outcome,
              'succeeded',
            );
            assert.equal(
              (await lineUpdate(e.lines[0]!, '540')).outcome,
              'succeeded',
            );
            assert.deepEqual(await decide(e.invite, 'approve'), []);
            const repriced = await invite(e.record, await publish(e.record));
            assert.equal((await decide(repriced, 'approve')).length, 1);
            assert.equal(await decisions(e.record), 2);
          },
        );

        await t.test('withdrawn issue authority decides nothing', async () => {
          const e = await estimate('Withdrawn authority', ['10']);
          const i = await invite(e.record, await publish(e.record));
          const proofs = await open(i);
          const withdrawn = await f.pool.query(
            `DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`,
            [tenantId, environmentId],
          );
          try {
            assert.deepEqual(
              await decide(i, 'approve', { proof: proofs.approve }),
              [],
              'withdrawn issue authority moved the record',
            );
          } finally {
            for (const row of withdrawn.rows as Record<string, unknown>[])
              await f.pool.query(
                `INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants,$1)`,
                [JSON.stringify(row)],
              );
          }
          assert.equal(await decisions(e.record), 0);
          assert.equal(
            (await decide(i, 'approve', { proof: proofs.approve })).length,
            1,
          );
        });

        await t.test('a reassigned recipient decides nothing', async () => {
          const e = await estimate('Reassigned', ['10']);
          const i = await invite(e.record, await publish(e.record));
          const proofs = await open(i);
          const approver = (
            await f.pool.query<{ col: string }>(
              `SELECT rel #>> '{relationColumn,physicalName}' AS col FROM platform.document_storage($1,$2) storage,
            jsonb_array_elements(storage->'relations') rel WHERE rel->>'relationId'=$3`,
              [tenantId, environmentId, id('relation.' + local + '_approver')],
            )
          ).rows[0]!.col;
          assert.match(approver, /^[a-z][a-z0-9_]+$/u);
          await f.pool.query(
            `UPDATE north_star_module."${header.tab}" SET "${approver}"=$1 WHERE record_id=$2`,
            [f.taylor, e.record],
          );
          assert.deepEqual(
            await decide(i, 'approve', { proof: proofs.approve }),
            [],
            'a reassigned recipient moved the record',
          );
          assert.equal(await decisions(e.record), 0);
        });

        await t.test(
          'a deactivated issuer account decides nothing',
          async () => {
            const e = await estimate('Issuer left', ['10']);
            const i = await invite(e.record, await publish(e.record));
            const proofs = await open(i);
            await f.pool.query(
              `UPDATE platform.staff_accounts SET status='inactive' WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
              [tenantId, environmentId, f.principalId],
            );
            try {
              assert.deepEqual(
                await decide(i, 'approve', { proof: proofs.approve }),
                [],
                'a deactivated issuer let the record move',
              );
            } finally {
              await f.pool.query(
                `UPDATE platform.staff_accounts SET status='active' WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)`,
                [tenantId, environmentId, f.principalId],
              );
            }
            assert.equal(await decisions(e.record), 0);
            assert.equal(
              stateName(await stateOf(e.record)),
              'awaiting_customer',
            );
          },
        );

        await t.test(
          'an expired session neither decides nor replays',
          async () => {
            const e = await estimate('Session ended', ['10']);
            const i = await invite(e.record, await publish(e.record));
            const key = randomUUID();
            const proofs = await open(i);
            const late = await estimate('Session ended late', ['10']);
            const lateInvite = await invite(
              late.record,
              await publish(late.record),
            );
            const lateProofs = await open(lateInvite);
            assert.equal(
              (await decide(i, 'approve', { key, proof: proofs.approve }))
                .length,
              1,
            );
            await f.pool.query(
              `UPDATE platform.contact_sessions SET authenticated_at=authenticated_at-interval '2 days',
              expires_at=authenticated_at-interval '1 day' WHERE grant_id = ANY($1::uuid[])`,
              [[i.grant, lateInvite.grant]],
            );
            assert.deepEqual(
              await decide(i, 'approve', { key, proof: proofs.approve }),
              [],
              'an expired session replayed its receipt',
            );
            assert.deepEqual(await receiptOf(i), []);
            assert.deepEqual(
              await decide(lateInvite, 'approve', {
                proof: lateProofs.approve,
              }),
              [],
              'an expired session decided',
            );
            assert.equal(await decisions(late.record), 0);
          },
        );

        await t.test(
          'a record already moved by the office decides nothing',
          async () => {
            const e = await estimate('Moved by staff', ['10']);
            const i = await invite(e.record, await publish(e.record));
            assert.equal(
              (
                await f.world.invoke(local + '_action_approve', {
                  recordId: e.record,
                  expectedRevision: Number(await revisionOf(e.record)),
                })
              ).outcome,
              'succeeded',
            );
            assert.deepEqual(await decide(i, 'decline'), []);
            assert.equal(stateName(await stateOf(e.record)), 'approved');
            assert.equal(await decisions(e.record), 0);
          },
        );

        await t.test(
          'a failed audit insert rolls the decision back',
          async () => {
            const e = await estimate('Audit failure', ['10']);
            const i = await invite(e.record, await publish(e.record));
            const proofs = await open(i);
            await f.pool
              .query(`CREATE FUNCTION public.x14_refuse_decide() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN IF NEW.event_type='decide' THEN RAISE EXCEPTION 'audit store unavailable'; END IF; RETURN NEW; END $$`);
            await f.pool.query(
              'CREATE TRIGGER x14_refuse_decide BEFORE INSERT ON platform.contact_access_events FOR EACH ROW EXECUTE FUNCTION public.x14_refuse_decide()',
            );
            try {
              await assert.rejects(
                decide(i, 'approve', { proof: proofs.approve }),
                /audit store unavailable/u,
              );
            } finally {
              await f.pool.query(
                'DROP TRIGGER x14_refuse_decide ON platform.contact_access_events',
              );
              await f.pool.query('DROP FUNCTION public.x14_refuse_decide()');
            }
            assert.equal(await decisions(e.record), 0);
            assert.equal(
              stateName(await stateOf(e.record)),
              'awaiting_customer',
            );
            assert.deepEqual(await evidence(e.record), {
              changes: 0,
              invocations: 0,
              occurrences: 0,
            });
            // The unconsumed challenge still decides once the store is back.
            assert.equal(
              (await decide(i, 'approve', { proof: proofs.approve })).length,
              1,
            );
          },
        );

        await t.test(
          "a second company's record with the same identity is not moved",
          async () => {
            const co = randomUUID();
            const created = await f.world.invoke('legal_entity_create', {
              recordId: co,
              values: {
                'northstar.app:field.legal_entity_code': 'X14-S3-B',
                'northstar.app:field.legal_entity_name': 'Second office',
                'northstar.app:field.legal_entity_is_default': false,
                'northstar.app:field.legal_entity_status':
                  'northstar.app:option.legal_entity_status_active',
              },
            });
            assert.equal(created.outcome, 'succeeded');
            const e = await estimate('Shared identity', ['10']);
            const twin = await f.world.invoke(local + '_create', {
              recordId: e.record,
              legalEntityId: co,
              values: {
                [field('name')]: 'Shared identity B',
                [field('currency')]: 'CAD',
              },
              relations: {
                [id('relation.' + local + '_approver')]: f.morgan,
              },
            });
            assert.equal(twin.outcome, 'succeeded', JSON.stringify(twin));
            const i = await invite(e.record, await publish(e.record));
            assert.equal((await decide(i, 'approve')).length, 1);
            const states = (
              await f.pool.query<{ company: string; state: string }>(
                `SELECT legal_entity_id::text AS company,"${header.state}" AS state FROM north_star_module."${header.tab}" WHERE record_id=$1`,
                [e.record],
              )
            ).rows;
            assert.deepEqual(
              Object.fromEntries(
                states.map((r) => [r.company, stateName(r.state)]),
              ),
              { [company]: approved, [co]: 'awaiting_customer' },
              "company A's decision moved company B's record",
            );
            const occurrence = (
              await f.pool.query<{ company_id: string }>(
                `SELECT company_id::text FROM platform.record_creation_occurrences WHERE record_id=$1 AND kind='transitioned'`,
                [e.record],
              )
            ).rows.map((r) => r.company_id);
            assert.deepEqual(
              occurrence,
              [company],
              'the move left no occurrence in its company',
            );
          },
        );

        await t.test(
          'a stored approval block on the designated move decides nothing',
          () =>
            refusedAtWriter('Approval block', (app) => {
              approveMove(app).transition.approval = {
                decider: {
                  kind: 'permissionReference',
                  schemaVersion: 'v6',
                  targetId: id('permission.approver'),
                },
                kind: 'moveApproval',
                schemaVersion: 'v6',
              };
            }),
        );
        await t.test('a stored engine-owned move decides nothing', () =>
          refusedAtWriter('Engine owned', (app) => {
            (app.operations as Record<string, unknown>[]).push({
              operationId: id('operation.x14_engine_move'),
              lifecycle: 'active',
              effect: {
                kind: 'registeredCapabilityEffect',
                transitions: [
                  { targetId: approveMove(app).transition.transitionId },
                ],
              },
            });
          }),
        );
        await t.test('a stored posting-bound move decides nothing', () =>
          refusedAtWriter('Posting bound', (app) => {
            approveMove(app).op.stockBinding = {};
          }),
        );
        await t.test(
          'a stored change approval on a line edit in the landing state decides nothing',
          () =>
            refusedAtWriter('Line change approval', (app) => {
              const line = (app.operations as Record<string, unknown>[]).find(
                (o) =>
                  o.lifecycle === 'active' &&
                  (o.effect as { kind: string; entity?: { targetId: string } })
                    .kind === 'updateRecordEffect' &&
                  (o.effect as { entity: { targetId: string } }).entity
                    .targetId === id('entity.' + lines),
              )!;
              line.changeApproval = {
                kind: 'changeApproval',
                whileIn: [approveMove(app).transition.toState],
              };
            }),
        );
        await t.test(
          'a stored transition trigger with no source state decides nothing',
          () =>
            refusedAtWriter('Transition trigger', (app) => {
              app.workflows ??= [];
              (app.workflows as Record<string, unknown>[]).push({
                workflowId: 'x14-on-approved',
                trigger: {
                  kind: 'recordTransitioned',
                  triggerVersion: 'v1',
                  recordTypeId: entity,
                  toStateId: (
                    approveMove(app).transition.toState as { targetId: string }
                  ).targetId,
                },
              });
            }),
        );
        await t.test(
          'a stored conditionOnRecord workflow decides nothing',
          () =>
            refusedAtWriter('Condition trigger', (app) => {
              app.workflows ??= [];
              (app.workflows as Record<string, unknown>[]).push({
                workflowId: 'x14-condition',
                trigger: {
                  kind: 'conditionOnRecord',
                  triggerVersion: 'v1',
                  recordTypeId: entity,
                  rearm: 'once',
                },
              });
            }),
        );

        await t.test(
          'the same writer releases a reviewed drawing package',
          async () => {
            const record = await f.world.create(
              drawingLocal,
              { name: 'Bracket weldment rev C' },
              { reviewer: f.morgan },
            );
            const version = await publish(
              record.recordId,
              drawingLocal,
              drawingSheet.templateId,
            );
            const i = await invite(
              record.recordId,
              version,
              drawingLink.definitionId,
            );
            const result = await decide(i, 'approve');
            assert.equal(result.length, 1);
            assert.equal(
              stateName(await stateOf(record.recordId, drawingTable)),
              'released',
            );
          },
        );

        // Last: this advances the release fence for every later invitation.
        await t.test(
          'a retry after a release fence advance returns no receipt',
          async () => {
            const e = await estimate('Fence advance', ['10']);
            const i = await invite(e.record, await publish(e.record));
            const key = randomUUID();
            const proof = (await open(i)).approve;
            assert.equal(
              (await decide(i, 'approve', { key, proof })).length,
              1,
            );
            const pending = await estimate('Fence pending', ['10']);
            const pendingInvite = await invite(
              pending.record,
              await publish(pending.record),
            );
            const pendingProofs = await open(pendingInvite);
            await f.live({
              kind: 'addRecordType',
              label: 'Fence Marker',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            });
            assert.deepEqual(
              await decide(i, 'approve', { key, proof }),
              [],
              'a retry read its receipt across a fence advance',
            );
            assert.deepEqual(
              await decide(pendingInvite, 'approve', {
                proof: pendingProofs.approve,
              }),
              [],
              'an invitation decided across a fence advance',
            );
            assert.equal(await decisions(pending.record), 0);
          },
        );
      } finally {
        for (const release of held_) await release().catch(() => undefined);
      }
    });
  },
);
