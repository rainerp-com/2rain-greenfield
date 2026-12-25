import { createServer } from 'node:net';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stagedScannerClient } from '../../apps/api/src/staged-scanner-client.js';
import { startDocumentScanner } from '../../apps/api/src/staged-scanner-worker.js';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import {
  COMPOSED_APPLICATION_INVENTORY_SCOPE,
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import {
  ContactIdentity,
  ContactInvitations,
  type StaffContactChoice,
} from '../../apps/api/src/contact-identity.js';
import { scoped } from '../../apps/api/src/staff-identity.js';
import { digest, secret } from '../../apps/api/src/staff-protocol.js';
import { draftCustomerLink } from '../../packages/customization/src/customer-link.js';
import { worldOver, seededId } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
  type EphemeralPostgresOptions,
} from './postgres.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
export const company = COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId;
export async function withCustomerLink<T>(
  name: string,
  run: (fixture: Awaited<ReturnType<typeof prepare>>) => Promise<T>,
  origin = 'https://contact.customer.test',
  identityOrigin = 'https://login.staff.test',
  fiveBusinesses = false,
  /**
   * Room for the release lineage this run installs; a test that publishes
   * more releases than the preset holds asks for more (sqlstate 53100).
   */
  volume: Readonly<EphemeralPostgresOptions> = {
    ...LINEAGE_INSTALL_VOLUME,
    dataSizeMegabytes: 2048,
  },
) {
  return withEphemeralPostgres(
    name,
    async ({ connection, pool }) => {
      const db = (role: string) =>
        'postgresql://' +
        role +
        '@' +
        String(connection.host) +
        ':' +
        String(connection.port) +
        '/' +
        String(connection.database);
      const options = {
        databaseUrl: db(String(connection.user)),
        tenantSlug: name,
        port: 0,
      };
      const temp = await mkdtemp(join(tmpdir(), 'contact-scan-'));
      const clam = join(temp, 'inspect'),
        workerSocket = join(temp, 'worker');
      const scan: {
        reply: string;
        inspected: number;
        hold?: Promise<void> | undefined;
      } = { reply: 'stream: OK\0', inspected: 0 };
      const daemon = createServer((socket) => {
        let frame = Buffer.alloc(0);
        socket.on('error', () => socket.destroy());
        socket.on('data', (data: Buffer) => {
          frame = Buffer.concat([frame, data]);
          if (frame.length < 14) return;
          const length = frame.readUInt32BE(10);
          if (frame.length < 18 + length) return;
          if (
            frame.subarray(0, 10).toString() !== 'zINSTREAM\0' ||
            frame.readUInt32BE(14 + length) !== 0
          ) {
            socket.destroy();
            return;
          }
          scan.inspected++;
          // X14 slice 2: a test may hold the verdict to race a revocation.
          void Promise.resolve(scan.hold).then(() => socket.end(scan.reply));
        });
      });
      await new Promise<void>((resolve, reject) =>
        daemon.once('error', reject).listen(clam, resolve),
      );
      const stagedScanner = stagedScannerClient(workerSocket, 'ci-fixture');
      const app = await startComposedApplication({
        ...options,
        stagedScanner,
      });
      const worker = await startDocumentScanner(
        db('north_star_document_scanner'),
        workerSocket,
        clam,
        'ci-fixture',
      );
      const customize = await openCustomizeService(options);
      const identityPool = new pg.Pool({
        connectionString: db('north_star_identity'),
      });
      const reader = new pg.Pool({
        connectionString: db('north_star_contact'),
        statement_timeout: 10000,
      });
      try {
        return await run(
          await prepare(
            app,
            customize,
            pool,
            identityPool,
            reader,
            String(connection.database),
            options.databaseUrl,
            fiveBusinesses,
            origin,
            identityOrigin,
            scan,
            stagedScanner,
          ),
        );
      } finally {
        await Promise.all([
          worker.close(),
          new Promise<void>((resolve) => daemon.close(() => resolve())),
          reader.end(),
          identityPool.end(),
          customize.close(),
          app.close(),
        ]);
        await rm(temp, { recursive: true, force: true });
      }
    },
    volume,
  );
}

async function prepare(
  app: Awaited<ReturnType<typeof startComposedApplication>>,
  customize: Awaited<ReturnType<typeof openCustomizeService>>,
  pool: pg.Pool,
  identityPool: pg.Pool,
  reader: pg.Pool,
  db: string,
  databaseUrl: string,
  fiveBusinesses: boolean,
  origin: string,
  identityOrigin: string,
  scan: { reply: string; inspected: number; hold?: Promise<void> | undefined },
  stagedScanner: ReturnType<typeof stagedScannerClient>,
) {
  const { tenantId, environmentId, principalId } = app.runtime.identity;
  const staff = {
    tenantId,
    environmentId,
    rpId:
      new URL(identityOrigin).hostname === 'localhost'
        ? 'localhost'
        : 'staff.test',
    identityOrigin,
    erpOrigin: 'https://erp.business.test',
  };
  const realm = {
    tenantId,
    environmentId,
    origin,
    rpId: 'customer.test',
    generation: randomUUID(),
  };
  const identity = new ContactIdentity(
    identityPool,
    staff,
    realm,
    new ContactInvitations(generateKeyPairSync('ed25519').privateKey),
  );
  const world = worldOver(app.runtime, db, databaseUrl);
  const local = 'custom_bench_card',
    entity = id('entity.' + local);
  const live = async (change: unknown) => {
    const draft = await customize.service.draft(change, 'visualBuilder');
    assert.equal(draft.status, 'drafted', JSON.stringify(draft));
    await customize.service.approve(draft.patchId);
    await customize.service.activate(draft.patchId);
    return draft.patchId;
  };
  const statusField = id('field.' + local + '_name');
  const template = {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: id('template.custom_bench_sheet'),
    revisionId: id('revision.custom_bench_sheet_1'),
    previousRevisionId: null,
    entityId: entity,
    label: 'Dated bench sheet',
    documentKind: 'workOrder',
    headerQueryId: id('query.' + local + '_get'),
    identityFieldId: statusField,
    currencyFieldId: null,
    format: {
      locale: 'en-CA',
      timeZone: 'America/Edmonton',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: 'Workshop update' },
      { kind: 'field', label: 'Progress', fieldId: statusField },
    ],
    pageNumbers: true,
  };
  const cases = (
    fiveBusinesses
      ? [
          {
            type: 'shipment',
            label: 'Shipment',
            relation: 'consignee',
            recipient: 'Consignee',
            heading: 'Packing bulletin',
          },
          {
            type: 'custom_plate_register',
            label: 'Plate register',
            relation: 'checker',
            recipient: 'Checker',
            heading: 'Cut sheet issued',
          },
          {
            type: 'custom_drop_point',
            label: 'Drop point',
            relation: 'delegate',
            recipient: 'Delegate',
            heading: 'Stop notice',
          },
          {
            type: 'custom_call_sheet',
            label: 'Call sheet',
            relation: 'representative',
            recipient: 'Representative',
            heading: 'Visit bulletin',
          },
        ]
      : []
  ).map((c) => {
    const field = id(
      'field.' + c.type + (c.type === 'shipment' ? '_number' : '_name'),
    );
    return {
      ...c,
      publication: {
        ...template,
        entityId: id('entity.' + c.type),
        label: c.heading,
        templateId: id('template.custom_' + c.type + '_sheet'),
        revisionId: id('revision.custom_' + c.type + '_1'),
        headerQueryId: id('query.' + c.type + '_get'),
        identityFieldId: field,
        layout: [
          { kind: 'heading', text: c.heading },
          { kind: 'field', fieldId: field, label: 'Reference' },
        ],
      },
    };
  });
  await live({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Bench Card',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity,
        target: id('entity.party'),
        label: 'Recipient',
        recipientScope: 'tenantShared',
        required: false,
      },
      template,
      ...cases.flatMap((c) => [
        ...(c.type === 'shipment'
          ? []
          : [
              {
                kind: 'addRecordType',
                label: c.label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
              },
              {
                kind: 'addLink',
                entity: c.publication.entityId,
                target: id('entity.party'),
                label: c.recipient,
                recipientScope: 'tenantShared',
                required: false,
              },
            ]),
        c.publication,
      ]),
    ],
  });
  const targets = (await customize.service.targets()).customerLinkTargets ?? [];
  const link = draftCustomerLink(targets, {
    kind: 'declareCustomerLink',
    revisionId: template.revisionId,
    label: 'Workshop dispatch',
    contactRelationId: id('relation.' + local + '_recipient'),
    maximumLifetimeHours: 2,
  });
  const otherLinks = cases.map((c) =>
    draftCustomerLink(targets, {
      kind: 'declareCustomerLink',
      revisionId: c.publication.revisionId,
      label: c.heading,
      contactRelationId: id('relation.' + c.type + '_' + c.relation),
      maximumLifetimeHours: 2,
    }),
  );
  await live(
    otherLinks.length
      ? { kind: 'changeSet', patches: [link, ...otherLinks] }
      : link,
  );
  const person = async (name: string) => {
    const recordId = randomUUID();
    const result = await world.invoke('party_create', {
      recordId,
      values: {
        [id('field.party_name')]: name,
        [id('field.party_number')]: 'CONTACT-' + name.split(' ')[0],
        [id('field.party_contact_summary')]: 'Verified in person',
      },
    });
    assert.equal(result.outcome, 'succeeded', JSON.stringify(result));
    return recordId;
  };
  const morgan = await person('Morgan Ellison'),
    taylor = await person('Taylor Brooks');
  const marker = 'Seal kit due Thursday';
  const job = await world.create(
      local,
      { name: marker },
      { recipient: morgan },
    ),
    other = await world.create(
      local,
      { name: 'Unrelated second repair' },
      { recipient: taylor },
    );
  const publish = (
    recordId: string,
    recordType = local,
    templateId = template.templateId,
  ) =>
    app.runtime.entry.run({}, (v) =>
      app.runtime.documents!.generate!(
        v,
        {
          surfaceId: id('surface.' + recordType + '_detail'),
          recordId,
          companyId: company,
        },
        templateId,
        randomUUID(),
        new AbortController().signal,
      ),
    );
  const publications = [];
  for (const [index, c] of cases.entries()) {
    let record;
    if (c.type === 'shipment') {
      const shipTo = {
        ship_to_name: 'Receiving dock',
        ship_to_street: '100 Industrial Way',
        ship_to_city: 'Calgary',
        ship_to_region: 'AB',
        ship_to_postal_code: 'T2P 0A1',
        ship_to_country: 'Canada',
      };
      const date = '2026-11-30T12:00:00.000Z';
      const order = await world.create('sales_order', {
        currency: 'CAD',
        customer_party_id: seededId('Okanagan Welding Supply'),
        notes: 'Named drop',
        order_date: date,
        requested_date: date,
        ...shipTo,
      });
      record = await world.create(
        'shipment',
        {
          effective_at: date,
          external_reference: 'Bench shipment',
          kind: id('option.shipment_kind_initial'),
          state: id('option.shipment_state_draft'),
          location_id: seededId('Calgary warehouse'),
          reason_code: 'SHIP',
          reason_narrative: 'Warehouse handoff',
          ...shipTo,
        },
        { order: order.recordId, consignee: morgan },
      );
    } else
      record = await world.create(
        c.type,
        { name: c.heading },
        { [c.relation]: morgan },
      );
    const published = await publish(
      record.recordId,
      c.type,
      c.publication.templateId,
    );
    publications.push({
      record: record.recordId,
      definition: otherLinks[index]!.definitionId,
      heading: c.heading,
      version: published.versionId,
    });
  }
  const publication = await publish(job.recordId);
  const otherPublication = await publish(other.recordId);
  await pool.query(
    'INSERT INTO platform.contact_realms VALUES($1,$2,$3,$4,$5)',
    [tenantId, environmentId, realm.origin, realm.rpId, realm.generation],
  );
  const staffSession = secret();
  await pool.query(
    "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Attending staff','Attended','active')",
    [tenantId, environmentId, principalId, randomBytes(32)],
  );
  await pool.query(
    `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,handoff_deadline,browser_binding)
    VALUES($1,$2,$3,$4,'passkey','verified',now(),now(),now()+interval '1 hour',$5,now()+interval '5 minutes',$6)`,
    [
      tenantId,
      environmentId,
      principalId,
      randomUUID(),
      digest(staffSession),
      randomBytes(32),
    ],
  );
  // The installer grants the test issuer precisely the additional sharing permissions for this publication.
  const permissions = [
    [
      'northstar.contacts:permission.issue',
      'northstar.contacts:resource.links',
    ],
    [
      'northstar.contacts:permission.enroll',
      'northstar.contacts:resource.links',
    ],
    ...[
      statusField,
      id('field.legal_entity_name'),
      ...cases.map((c) => c.publication.identityFieldId),
    ].map((f) => [f.replace(':field.', ':permission.customer_disclose_'), f]),
  ];
  for (const [permission, resource] of permissions)
    await pool.query(
      `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
    SELECT DISTINCT tenant_id,environment_id,role_id,$4,$5 FROM platform.current_policy_memberships WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL
    ON CONFLICT DO NOTHING`,
      [tenantId, environmentId, principalId, permission, resource],
    );
  const staffAction = (
    action: StaffContactChoice['action'],
    record = job.recordId,
    version: string | null = null,
    predecessor: string | null = null,
    co: string = company,
    definition: string = link.definitionId,
  ) =>
    scoped(identityPool, staff, async (c) => {
      const choice = {
        action,
        record,
        version,
        predecessor,
        company: co,
        definition,
      };
      const review = await identity.review(c, staffSession, choice);
      return identity.confirm(
        c,
        staffSession,
        choice,
        review.deadline,
        review.reviewed,
        review.requestId,
      );
    });
  const enroll = async (
    record = job.recordId,
    action: 'enroll-start' | 'recover' = 'enroll-start',
    co: string = company,
    definition: string = link.definitionId,
  ) => {
    const result = await staffAction(
      action,
      record,
      null,
      null,
      co,
      definition,
    );
    assert.ok(result.contactEnrollment);
    const token = new URLSearchParams(
      new URL(result.contactEnrollment).hash.slice(1),
    ).get('enroll')!;
    // The database suite supplies a simulated verifier result. The browser suite uses a real ceremony on a virtual authenticator.
    const ok = await scoped(identityPool, staff, (c) =>
      c.query(
        'SELECT platform.contact_complete_enrollment($1,$2,$3,$4,$5,$6,0,false) AS ok',
        [
          tenantId,
          environmentId,
          digest(token),
          realm.generation,
          randomUUID(),
          randomBytes(32),
        ],
      ),
    );
    assert.equal(ok.rows[0]?.ok, true);
  };
  const issue = async (
    record = job.recordId,
    version = publication.versionId,
    prior: string | null = null,
  ) => {
    const result = await staffAction(
      prior ? 'reissue' : 'issue',
      record,
      version,
      prior,
    );
    assert.ok(result.contactInvitation);
    const token = new URLSearchParams(
      new URL(result.contactInvitation).hash.slice(1),
    ).get('invite')!;
    return {
      url: result.contactInvitation,
      claims: identity.invitations.read(token, realm.origin),
    };
  };
  const account = async (contactId: string, co: string = company) =>
    (
      await pool.query<{ account_id: string }>(
        'SELECT account_id FROM platform.contact_accounts WHERE company_id=$1 AND contact_id=$2',
        [co, contactId],
      )
    ).rows[0]!.account_id;
  const sessionGrants = new Map<string, string>();
  const redeem = async (
    invite: Awaited<ReturnType<typeof issue>>,
    subject: string,
    co: string = company,
  ) => {
    const h = secret(),
      g = invite.claims;
    const result = await scoped(identityPool, staff, async (c) => {
      const challenge = await c.query<{ authentication_id: string }>(
        `INSERT INTO platform.contact_ceremonies(tenant_id,environment_id,browser_digest,challenge,grant_id,restore_generation,issued_at,expires_at,consumed_at)
        SELECT $1,$2,$3,$4,$5,$6,n,n+interval '5 minutes',n FROM platform.staff_observed_time() n RETURNING authentication_id`,
        [
          tenantId,
          environmentId,
          digest(secret()),
          secret(),
          g.grant,
          realm.generation,
        ],
      );
      return c.query(
        `SELECT platform.contact_redeem($1,$2,$3,$4,$5,$6,$7,$8,$9,to_timestamp($10),$11,$12) AS ok`,
        [
          tenantId,
          environmentId,
          co,
          subject,
          g.grant,
          realm.generation,
          g.issuer,
          g.aud,
          g.kid,
          g.exp,
          digest(h),
          challenge.rows[0]!.authentication_id,
        ],
      );
    });
    if (!result.rows[0]?.ok) return null;
    sessionGrants.set(h, g.grant);
    return h;
  };
  const read = (handle: string, epoch: string = realm.generation) =>
    reader.query<{ bytes: Buffer; receipt: string; version: string }>(
      'SELECT * FROM platform.contact_read($1,$2,$3,$4,$5)',
      [
        tenantId,
        environmentId,
        digest(handle),
        epoch,
        sessionGrants.get(handle),
      ],
    );
  const events = (grant: string, event: string) =>
    pool
      .query<{ count: number }>(
        'SELECT count(*)::int AS count FROM platform.contact_access_events WHERE grant_id=$1 AND event_type=$2',
        [grant, event],
      )
      .then((r) => r.rows[0]!.count);
  return {
    databaseUrl,
    publications,
    pool,
    scan,
    stagedScanner,
    sessionGrants,
    publish,
    app,
    reader,
    identityPool,
    realm,
    staff,
    identity,
    job,
    other,
    morgan,
    taylor,
    publication,
    otherPublication,
    link,
    local,
    statusField,
    marker,
    staffSession,
    enroll,
    staffAction,
    issue,
    account,
    redeem,
    read,
    events,
    world,
    principalId,
    live,
    customize,
  };
}
