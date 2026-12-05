// postgres-suite: postgres-56 (estimate 940 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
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

async function verify(behavior: string, run: () => Promise<void>) {
  process.stderr.write('# x14-s3 · ' + behavior + '\n');
  try {
    await run();
  } catch (error) {
    throw new Error(
      behavior +
        ' · ' +
        (error instanceof Error ? error.message : String(error)),
      { cause: error },
    );
  }
}

interface Decision {
  decision: string;
  outcome: string;
  version: string;
  digest: string;
  to_state: string;
}

test(
  'a named contact approves or declines one issued version',
  { timeout: 1700000 },
  async () => {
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
      await verify('only two different listed moves form a decision', () => {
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
        return Promise.resolve();
      });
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
      await verify(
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
      const decideOn = (
        client: pg.Pool | pg.PoolClient,
        i: Invite,
        choice: string,
        key: string = randomUUID(),
        reviewed: string = i.digest,
      ) =>
        client
          .query<Decision>(
            'SELECT * FROM platform.contact_decide($1,$2,$3,$4,$5,$6,$7,$8)',
            [
              tenantId,
              environmentId,
              digest(i.handle),
              f.realm.generation,
              i.grant,
              key,
              choice,
              reviewed,
            ],
          )
          .then((r) => r.rows);
      const decide = (
        i: Invite,
        choice: string,
        key?: string,
        reviewed?: string,
      ) => decideOn(f.reader, i, choice, key, reviewed);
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

      try {
        // 1. A decline proof moves only the declared decline edge.
        const first = await estimate('Lift pump repair', ['480']);
        const firstVersion = await publish(first.record);
        const firstInvite = await invite(first.record, firstVersion);
        const before = await counts();
        const declineKey = randomUUID();
        const declined = await decide(firstInvite, 'decline', declineKey);
        await verify(
          'A decline proof leaves Approved unreachable',
          async () => {
            assert.equal(declined.length, 1);
            assert.equal(declined[0]!.outcome, 'decline');
            assert.notEqual(
              stateName(await stateOf(first.record)),
              approved,
              'a decline proof moved the record to ' +
                stateName(await stateOf(first.record)),
            );
            assert.equal(stateName(await stateOf(first.record)), 'declined');
            assert.deepEqual(await decide(firstInvite, 'approve'), []);
            assert.equal(stateName(await stateOf(first.record)), 'declined');
          },
        );
        await verify(
          'one decision, one move and one receipt with no other effect',
          async () => {
            assert.deepEqual(changed(before, await counts()), {
              'platform.contact_access_events': 2,
              'platform.contact_decisions': 1,
            });
            const events = (
              await f.pool.query<{ event_type: string }>(
                'SELECT event_type FROM platform.contact_access_events WHERE grant_id=$1 AND event_type IN ($2,$3) ORDER BY occurred_at',
                [firstInvite.grant, 'decide', 'refuse'],
              )
            ).rows.map((r) => r.event_type);
            assert.deepEqual(events, ['decide', 'refuse']);
          },
        );
        // 2. Replay reads the committed receipt, after the move advanced the record.
        await verify('an exact retry reads the committed receipt', async () => {
          const again = await decide(firstInvite, 'decline', declineKey);
          assert.deepEqual(again, declined);
        });
        await verify(
          'a different answer on a used key returns no receipt',
          async () => {
            assert.deepEqual(
              await decide(firstInvite, 'approve', declineKey),
              [],
            );
          },
        );

        // 3. Stale price: CAD 480 issued, CAD 540 stored.
        const priced = await estimate('Mast hydraulics', ['480']);
        const v480 = await publish(priced.record);
        const i480 = await invite(priced.record, v480);
        assert.equal(
          (await lineUpdate(priced.lines[0]!, '540')).outcome,
          'succeeded',
        );
        await verify(
          'a CAD 540 revision leaves no CAD 480 move or receipt',
          async () => {
            assert.deepEqual(
              await decide(i480, 'approve'),
              [],
              'stale CAD 480 approval moved the record',
            );
            assert.equal(await decisions(priced.record), 0);
            assert.equal(
              stateName(await stateOf(priced.record)),
              'awaiting_customer',
            );
          },
        );
        const v540 = await publish(priced.record);
        const i540 = await invite(priced.record, v540);
        await verify(
          'the revised CAD 540 version takes a fresh decision',
          async () => {
            const fresh = await decide(i540, 'approve');
            assert.equal(fresh.length, 1);
            assert.equal(fresh[0]!.version, v540);
            assert.equal(stateName(await stateOf(priced.record)), 'approved');
            assert.deepEqual(await decide(i480, 'approve'), []);
            assert.equal(await decisions(priced.record), 1);
          },
        );

        // 4. The proof binds the PDF the contact reviewed.
        const other = await estimate('Forks and chains', ['120']);
        const otherInvite = await invite(
          other.record,
          await publish(other.record),
        );
        await verify('a proof over another PDF decides nothing', async () => {
          assert.deepEqual(
            await decide(
              otherInvite,
              'approve',
              randomUUID(),
              firstInvite.digest,
            ),
            [],
            'a decision bound to another PDF moved the record',
          );
          assert.equal(await decisions(other.record), 0);
        });

        // 5. Currency is part of the terms.
        const currency = await estimate('Battery swap', ['480']);
        const currencyInvite = await invite(
          currency.record,
          await publish(currency.record),
        );
        assert.equal(
          (
            await f.world.invoke(local + '_update', {
              recordId: currency.record,
              expectedRevision: Number(await revisionOf(currency.record)),
              patch: { [field('currency')]: 'USD' },
            })
          ).outcome,
          'succeeded',
        );
        await verify('a changed currency leaves no move', async () => {
          assert.deepEqual(await decide(currencyInvite, 'approve'), []);
          assert.equal(await decisions(currency.record), 0);
        });

        // 6. Revocation and replay after revocation.
        const revoked = await estimate('Mast chain', ['75']);
        const revokedVersion = await publish(revoked.record);
        const revokedInvite = await invite(revoked.record, revokedVersion);
        await staffChoice('revoke', revoked.record, null, revokedInvite.grant);
        await verify('a revoked invitation decides nothing', async () => {
          assert.deepEqual(
            await decide(revokedInvite, 'approve'),
            [],
            'a revoked invitation moved the record',
          );
          assert.equal(await decisions(revoked.record), 0);
        });
        const replayed = await estimate('Tilt cylinder', ['60']);
        const replayInvite = await invite(
          replayed.record,
          await publish(replayed.record),
        );
        const replayKey = randomUUID();
        assert.equal(
          (await decide(replayInvite, 'approve', replayKey)).length,
          1,
        );
        await staffChoice('revoke', replayed.record, null, replayInvite.grant);
        await verify(
          'a retry after revocation returns no receipt',
          async () => {
            assert.deepEqual(
              await decide(replayInvite, 'approve', replayKey),
              [],
              'a revoked session read its stored receipt',
            );
          },
        );

        // 7. Opposite answers on different keys: one winner.
        const contested = await estimate('Steer axle', ['300']);
        const contestedInvite = await invite(
          contested.record,
          await publish(contested.record),
        );
        await verify('opposite answers race to one decision', async () => {
          const [a, b] = await Promise.all([
            decide(contestedInvite, 'approve'),
            decide(contestedInvite, 'decline'),
          ]);
          assert.equal(a.length + b.length, 1);
          const winner = (a[0] ?? b[0])!;
          assert.equal(
            stateName(await stateOf(contested.record)),
            winner.outcome === 'approve' ? 'approved' : 'declined',
          );
          assert.equal(await decisions(contested.record), 1);
        });
        // Two invitations for one obligation also serialize on the obligation.
        const twice = await estimate('Overhead guard', ['90']);
        const twiceVersion = await publish(twice.record);
        const [one, two] = [
          await invite(twice.record, twiceVersion),
          await invite(twice.record, twiceVersion),
        ];
        await verify('two invitations decide one obligation once', async () => {
          const [a, b] = await Promise.all([
            decide(one, 'approve'),
            decide(two, 'decline'),
          ]);
          assert.equal(a.length + b.length, 1);
          assert.equal(await decisions(twice.record), 1);
        });

        // 8. Races with line writers, both orders.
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
          const writer = await pausedLineWriter(() => write(e));
          const decision = decide(i, 'approve');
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
        await verify(
          'a first line inserted before the decision refuses it',
          () =>
            raceLineFirst('Empty estimate', [], (e) => lineAdd(e.record, '15')),
        );
        await verify('an edited line before the decision refuses it', () =>
          raceLineFirst('Edited estimate', ['480'], (e) =>
            lineUpdate(e.lines[0]!, '540'),
          ),
        );
        await verify('a removed line before the decision refuses it', () =>
          raceLineFirst('Shortened estimate', ['480', '20'], (e) =>
            lineArchive(e.lines[1]!),
          ),
        );
        await verify(
          'a decision first holds against a first inserted line',
          async () => {
            const e = await estimate('Empty but approved', []);
            const i = await invite(e.record, await publish(e.record));
            const open = await openDecision(i, 'approve');
            assert.equal(open.rows.length, 1);
            const late = lineAdd(e.record, '15');
            await blocked(lines, 'north_star_runtime');
            await open.commit();
            // The approved header refuses the late line, or it lands after
            // the decision; the decision stays bound to the empty issue.
            await late.catch(() => undefined);
            assert.equal(stateName(await stateOf(e.record)), 'approved');
            assert.equal(await decisions(e.record), 1);
          },
        );
        await verify(
          'an approval first keeps CAD 480 verifiable and CAD 540 needs a fresh decision',
          async () => {
            const e = await estimate('Approved then repriced', ['480']);
            const version = await publish(e.record);
            const i = await invite(e.record, version);
            const open = await openDecision(i, 'approve');
            assert.equal(open.rows.length, 1);
            const late = lineUpdate(e.lines[0]!, '540');
            await blocked(lines, 'north_star_runtime');
            await open.commit();
            const repricedLate = await late.then(
              (r) => r.outcome,
              () => 'refused',
            );
            assert.equal(stateName(await stateOf(e.record)), 'approved');
            // The CAD 480 receipt still verifies against the retained bytes.
            const receipt = (
              await f.pool.query<{
                digest: string;
                bytes: Buffer;
                outcome: string;
              }>(
                `SELECT d.digest,d.outcome,b.bytes FROM platform.contact_decisions d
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
            // The contact reloads that receipt while the invitation is live.
            const reloaded = (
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
            assert.equal(reloaded[0]!.decision, open.rows[0]!.decision);
            // CAD 540 needs the office to reopen, publish and ask again.
            assert.deepEqual(await decide(i, 'approve'), []);
            assert.equal(
              (
                await f.world.invoke(local + '_action_reopen', {
                  recordId: e.record,
                  expectedRevision: Number(await revisionOf(e.record)),
                })
              ).outcome,
              'succeeded',
            );
            if (repricedLate !== 'succeeded')
              assert.equal(
                (await lineUpdate(e.lines[0]!, '540')).outcome,
                'succeeded',
              );
            assert.deepEqual(await decide(i, 'approve'), []);
            const repriced = await invite(e.record, await publish(e.record));
            assert.equal((await decide(repriced, 'approve')).length, 1);
            assert.equal(await decisions(e.record), 2);
          },
        );

        // 9. Withdrawn authority, reassigned recipient and guard refusals.
        await verify('withdrawn issue authority decides nothing', async () => {
          const e = await estimate('Withdrawn authority', ['10']);
          const i = await invite(e.record, await publish(e.record));
          const withdrawn = await f.pool.query(
            `DELETE FROM platform.current_policy_permission_grants WHERE (tenant_id,environment_id,permission_id)=($1,$2,'northstar.contacts:permission.issue') RETURNING *`,
            [tenantId, environmentId],
          );
          try {
            assert.deepEqual(await decide(i, 'approve'), []);
          } finally {
            for (const row of withdrawn.rows as Record<string, unknown>[])
              await f.pool.query(
                `INSERT INTO platform.current_policy_permission_grants SELECT * FROM jsonb_populate_record(NULL::platform.current_policy_permission_grants,$1)`,
                [JSON.stringify(row)],
              );
          }
          assert.equal(await decisions(e.record), 0);
          assert.equal((await decide(i, 'approve')).length, 1);
        });
        await verify('a reassigned recipient decides nothing', async () => {
          const e = await estimate('Reassigned', ['10']);
          const i = await invite(e.record, await publish(e.record));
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
          assert.deepEqual(await decide(i, 'approve'), []);
          assert.equal(await decisions(e.record), 0);
        });
        await verify(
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
        await verify(
          'a failed audit insert rolls the decision back',
          async () => {
            const e = await estimate('Audit failure', ['10']);
            const i = await invite(e.record, await publish(e.record));
            await f.pool
              .query(`CREATE FUNCTION public.x14_refuse_decide() RETURNS trigger LANGUAGE plpgsql AS $$
          BEGIN IF NEW.event_type='decide' THEN RAISE EXCEPTION 'audit store unavailable'; END IF; RETURN NEW; END $$`);
            await f.pool.query(
              'CREATE TRIGGER x14_refuse_decide BEFORE INSERT ON platform.contact_access_events FOR EACH ROW EXECUTE FUNCTION public.x14_refuse_decide()',
            );
            try {
              await assert.rejects(
                decide(i, 'approve'),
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
          },
        );

        // 10. Fabrication: the same blocks approve one issued drawing package.
        await verify(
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
      } finally {
        for (const release of held_) await release().catch(() => undefined);
      }
    });
  },
);
