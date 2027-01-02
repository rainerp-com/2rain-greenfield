import { PostgresReleaseActivationService } from '../../packages/postgres-provider/src/release-activation-service.js';
import type { SetUpStop } from '../../packages/postgres-provider/src/setup-stop.js';
import { withActivationVerifierTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { approveSubmittedField } from './staff-decision-checks.js';
import { closeInOrder, type CloseStep } from './close-in-order.js';
import {
  type DebtLedger,
  fixtureFabricatesReviewer,
  fixtureHostsStaffDraftWriter,
  fixtureSeedsFirstLocation,
  operatorInstallsTenantWithCompany,
  operatorInvitesFirstOwner,
  serviceActivatesApprovedRelease,
  serviceAppliesReviewerDecision,
  serviceMaterializesApprovedStorage,
} from './from-blank-debts.js';
import {
  CustomizationServiceRefusal,
  openCustomizationService,
  type DraftOutcome,
  type PostgresCustomizationService,
  type StaffReviewRequestOutcome,
} from '../../packages/postgres-provider/src/customization-service.js';
import {
  openStaffDraftingService,
  type StaffDrafting,
} from '../../apps/api/src/staff-drafting.js';
import type { StaffCustomizeSource } from '../../apps/api/src/staff-customize.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { execFile } from 'node:child_process';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, request, type Server } from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from '../../apps/api/src/erp-capabilities.js';
import { createPilotApplication } from '../../apps/api/src/pilot-composition-root.js';
import {
  runApprovedActivations,
  runStaffWorkerPass,
  type ActivationWorker,
} from '../../apps/api/src/staff-decisions.js';
import { openStaffPublisher } from '../../apps/api/src/staff-publisher.js';
import {
  bootstrapStaff,
  StaffIdentity,
} from '../../apps/api/src/staff-identity.js';
import { identityHandler } from '../../apps/api/src/staff-identity-http.js';
import {
  PostgresModuleStorageMaterializer,
  type ModuleStorageAttemptResult,
} from '../../packages/postgres-provider/src/module-storage-materializer.js';
import { SYSTEM_EXECUTION_PRINCIPAL } from '../../packages/platform-runtime/src/index.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  assertPilotDatabase,
  csrf,
  secret,
  type StaffRealm,
} from '../../apps/api/src/staff-protocol.js';
import {
  createComposedApplicationRuntime,
  type ComposedApplicationRuntime,
  parseCompiledApplication,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  currentPolicyBindingsFromPermissions,
  CURRENT_POLICY_RUNTIME_BINDINGS,
} from '../../packages/postgres-provider/src/current-policy.js';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '../../packages/postgres-provider/src/inventory-provider-error-mappings.js';
import { INVENTORY_WRITE_INVARIANTS } from '../../packages/postgres-provider/src/inventory-write-invariants.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { storageTarget } from './composed-application-suite.js';
import { withEphemeralPostgres, LINEAGE_INSTALL_VOLUME } from './postgres.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  startStaffErpProcess,
  type StaffErpProcess,
} from './staff-erp-process.js';
import {
  startDeployedStaffProcess,
  type DeployedStaffProcess,
} from './staff-deployed-processes.js';
import { writeFile } from 'node:fs/promises';
import {
  prepareCustomerSigning,
  type CustomerSigning,
} from './customer-signing-services.js';

async function listen(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string')
    throw new Error('Expected loopback listener');
  return addr.port;
}
/** Start an ordinary ERP login without navigating the authenticator's page. */
export function startBrowserLogin(
  realm: StaffRealm,
  ca: Buffer,
  prior?: string,
) {
  const erp = new URL(realm.erpOrigin);
  const flow = secret();
  return new Promise<string>((resolve, reject) => {
    const req = request(
      {
        hostname: '127.0.0.1',
        port: erp.port,
        servername: erp.hostname,
        ca,
        path: '/auth/signin',
        method: 'POST',
        headers: {
          host: erp.host,
          origin: realm.erpOrigin,
          'content-type': 'application/x-www-form-urlencoded',
          cookie:
            '__Host-erp-flow=' +
            flow +
            (prior ? '; __Host-erp-session=' + prior : ''),
        },
      },
      (res) => {
        res.resume();
        const cookie = res.headers['set-cookie']?.find((header) =>
          header.startsWith('__Host-erp-login='),
        );
        const verifier = cookie?.match(/^__Host-erp-login=([\w-]{43});/u)?.[1];
        if (res.statusCode === 303 && verifier) resolve(verifier);
        else reject(new Error('ERP login transaction did not start'));
      },
    );
    req.on('error', reject);
    req.end(new URLSearchParams({ _csrf: csrf(flow) }).toString());
  });
}

export interface BrowserStaffFixture {
  realm: StaffRealm;
  /**
   * TASKS-SURVIVE-3: with `erpProcesses`, the staff ERP runs in processes of
   * its own; the HTTPS front sends every request to the one `use` chose.
   */
  erp?: {
    use(index: number): void;
    process(index: number): StaffErpProcess;
    /** SIGKILL the process; `restart` starts a fresh one in its place. */
    kill(index: number): Promise<void>;
    restart(index: number): Promise<void>;
  };
  pool: pg.Pool;
  identity: StaffIdentity;
  invitation: string;
  spki: string;
  ca: Buffer;
  company: string;
  /** SIGNIN-KEY-1: with `deployed`, what its ERP process was given. */
  erpEnvironment?: Readonly<Record<string, string>>;
  locationId: string;
  locationTable: string;
  /** FROM-BLANK-JOURNEYS-1: records each operator or service step used. */
  debts?: DebtLedger;
  /** SIGN-HOSTED-PROOF-1: the running customer origin, with `signing`. */
  signing?: CustomerSigning;
  review?: {
    beforeWriter?: (action: 'save' | 'submit') => Promise<void>;
    /**
     * Review r2 R4: true makes the screens offer "Send for review" as a page
     * rendered before storage reviews were turned off did (an old press).
     */
    offerWithheldReviews?: boolean;
    onClose: (close: () => Promise<void>, closing?: string) => void;
    verifier: pg.Pool;
    runtime: pg.Pool;
    approvals: pg.Pool;
    saved: () => Extract<DraftOutcome, { status: 'drafted' }> | undefined;
    draft: PostgresCustomizationService['draftStaffPreview'];
    /** ROLE-PUBLISH-SIGNED-1: the AI drafter's own channel, for a staff actor. */
    draftByAi: (
      input: unknown,
      actor: Parameters<PostgresCustomizationService['draft']>[3],
    ) => ReturnType<PostgresCustomizationService['draft']>;
    /**
     * STAFF-DRAFTS-1: the author's request for a review through the ERP's
     * drafting service, then the staff worker's request step (the pass a
     * NOTIFY wakes in production). Resolves with the preparation the worker
     * made, or rejects with the worker's refusal.
     */
    prepare: (
      ...args: Parameters<StaffDrafting['requestStaffReview']>
    ) => Promise<{
      readonly status: 'prepared';
      readonly preparationId: string;
    }>;
    /** STAFF-DRAFTS-1: the ERP's own drafting service, on its runtime login. */
    drafting: StaffDrafting;
    /** STAFF-DRAFTS-1: one run of the worker's request step alone. */
    prepareRequested: () => Promise<StaffReviewRequestOutcome[]>;
    approve: (
      target: Parameters<typeof approveSubmittedField>[3],
      author: string,
      options?: Parameters<typeof approveSubmittedField>[5],
    ) => Promise<
      Awaited<ReturnType<typeof approveSubmittedField>> & {
        /** OWNER-JOURNEYS-2: the staff worker process already made it live. */
        live?: true;
      }
    >;
    activate: PostgresCustomizationService['activate'];
    /**
     * One pass of the deployed staff worker (`staff worker`): pending
     * decisions, then activations through the publishing service opened as
     * production opens it. It takes no attempt, patch or preparation from the
     * test. `realm` runs the activation tick alone for another realm;
     * `failures` and `retryLimit` stand for a separate worker's lifetime.
     */
    activations: (options?: {
      realm?: Pick<StaffRealm, 'tenantId' | 'environmentId'>;
      failures?: ActivationWorker['failures'];
      retryLimit?: number;
      /** A worker whose publishing service is cut at a test seam. */
      seams?: Parameters<typeof openStaffPublisher>[4] extends infer O
        ? O extends { seams?: infer S }
          ? S
          : never
        : never;
      /** OWNER-ACTIVATION-3: a worker opened with these derived logins. */
      logins?: { materializer?: string };
      /** ROAD-SIGNED-2: one worker with this release for all passes of this name,
       * as one that goes on running. */
      keep?: string;
      /** OWNER-ACTIVATION-3: waiting passes and the notice threshold. */
      waits?: ActivationWorker['waits'];
      noticeAfter?: number;
      /** `false` is the deployment's STAFF_WORKER_UPGRADES=hold. */
      upgrades?: boolean;
      /**
       * OWNER-SEAT-3: a worker deployed with these release files (a new
       * platform release); its pass also stages drafted upgrades onto it.
       */
      release?: Parameters<typeof openStaffPublisher>[3];
      /** OWNER-SEAT-3: the worker's staging memory (default: the fixture's). */
      staging?: ActivationWorker['staging'];
      /** OWNER-SEAT-3: receives the pass's staging outcomes. */
      staged?: unknown[];
      /** STAFF-APPROVAL-MERGE-1: the staging back-off's clock. */
      stagingClock?: () => number;
    }) => ReturnType<typeof runApprovedActivations>;
    /** ROAD-SIGNED-2: from now on the pages run this later version of ours. */
    serves: (
      release: Parameters<typeof openStaffDraftingService>[2],
    ) => Promise<void>;
    /** A connection string for one login of the fixture database. */
    databaseUrl: (user: string) => string;
    /** Test the existing storage worker on a separate materializer login. */
    materializeAttempt: (
      attempt: string,
      preparation: string,
    ) => Promise<{
      generation: { generation_id: string; state: string };
      result: ModuleStorageAttemptResult;
    }>;
  };
}
export async function withStaffBrowser<T>(
  run: (fixture: BrowserStaffFixture) => Promise<T>,
  options: {
    drafts?: boolean;
    /** OWNER-SEAT-1: no seeded location and no location-create role. */
    blank?: boolean;
    debts?: DebtLedger;
    /**
     * OWNER-JOURNEYS-5: the staff ERP and the identity service run as a
     * deployment runs them, each its own `staff-main.ts` process with its own
     * database login and the documented settings (the ERP with
     * STAFF_ERP_DRAFTING unset, so changes that add storage can be sent for
     * review). The test's listeners only forward requests, unchanged; no
     * in-process instance, service or draft writer serves a request.
     */
    deployed?: true;
    /**
     * OWNER-REPAIR-1: with `deployed`, the listeners pass each browser's own
     * address on, so people at different addresses are counted apart.
     */
    clientAddresses?: true;
    filteredListener?: {
      active: () => boolean;
      policy: Exclude<
        Parameters<typeof createPilotApplication>[0]['queryPolicyNarrowing'],
        'none' | undefined
      >;
    };
    beforeSwap?: () => void;
    /** AI-NEW-RECORD-1: a scripted model for the Builder's assistant. */
    assistantModel?: Parameters<
      typeof createPilotApplication
    >[0]['assistantModel'];
    /** SIGNIN-KEY-1: the chat's counted model for the in-process listeners. */
    chat?: Parameters<typeof createPilotApplication>[0]['chat'];
    /** SIGNIN-KEY-1: more settings of the deployed ERP process. */
    erpSettings?: Readonly<Record<string, string>>;
    /**
     * SIGNIN-PAGE-1: serve the signed-in Customize page, as `staff erp` does
     * with STAFF_ERP_CUSTOMIZE=on (`describe`: and STAFF_ERP_ASSISTANT set
     * to changes). A deployed fixture sets the first.
     */
    customize?: Pick<
      NonNullable<Parameters<typeof createPilotApplication>[0]['customize']>,
      'describe' | 'openKinds'
    >;
    /**
     * STORAGE-ON-1: runs once the first company is installed and before the
     * staff realm is bootstrapped, the only moment the installer can add
     * another company to the database (`staff-second-company.ts`).
     */
    afterInstall?: (installed: {
      compiled: unknown;
      databaseUrl: (user: string) => string;
    }) => Promise<void>;
    /**
     * SIGN-HOSTED-PROOF-1: with `deployed`, also run the customer origin, the
     * document scanner and the receipt sealer as a deployment does, and give
     * the owner's seat the permissions listed (a named debt).
     */
    signing?: Parameters<typeof prepareCustomerSigning>[0]['permissions'];
    /**
     * STAFF-APPROVAL-MERGE-1 (review r2 R4): false opens the ERP drafting
     * service as `staff erp` does with STAFF_ERP_DRAFTING=no-storage.
     */
    storageReviews?: false;
    /** GATE-1: as the switch of the real sign-in says, or as said here. */
    setupCheck?: boolean;
    /** STOP-1: a test's own, where the switch is off. */
    setUpStop?: SetUpStop;
    /** STOP-FIXES-1: the same of its own switch. */
    smallFixes?: true;
    /**
     * OWNER-JOURNEYS-4: route each signed-in session to one ERP instance, as
     * a deployment's load balancer must (a Task or a confirmation is held by
     * the instance that issued it; docs/operations/staff-signin.md). Without
     * it, the listener alternates instances on each `/` request. A function,
     * so a test can switch it on after steps that rely on the alternation.
     */
    sticky?: () => boolean;
    /** OWNER-JOURNEYS-4: sees every request the ERP listener receives. */
    onErpRequest?: (request: {
      method: string;
      path: string;
      userAgent: string;
      instance: string;
    }) => void;
    initial?: {
      authored: Record<string, unknown>;
      compiled: unknown;
      excludePermissions?: readonly string[];
    };
    /** FILL-FROM-FILE-2: a scripted reader and scanner for every listener. */
    formFill?: Parameters<typeof createPilotApplication>[0]['formFill'];
    /** TASKS-SURVIVE-3: this many staff ERP processes instead of listeners. */
    erpProcesses?: number;
    /** TASKS-SURVIVE-2: the processes' confirmation grant setting. */
    confirmationGrantRows?: 'accept' | 'issue';
  } = {},
) {
  return withEphemeralPostgres(
    'staff-browser',
    async ({ pool, connection }) => {
      const db = (user: string) =>
        'postgresql://' +
        user +
        '@127.0.0.1:' +
        String(connection.port) +
        '/postgres';
      const compiled: unknown =
        options.initial?.compiled ??
        readCompiledRelease('apps/web/release/app.compiled');
      // The one-time installer seeds a record through the real operation gateway.
      // Both HTTP listeners below use only the staff entry adapter.
      let installer: ComposedApplicationRuntime['identity'] | null = null;
      const { debts } = options;
      const app = await operatorInstallsTenantWithCompany(debts, () =>
        createComposedApplicationRuntime({
          authenticateRequest: async () => installer,
          compiledApplication: compiled,
          databaseUrl: db('postgres'),
          tenantSlug: 'staff-browser',
          migrationsDirectory: 'db/migrations',
          providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
          writeInvariants: INVENTORY_WRITE_INVARIANTS,
          inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
          capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
        }),
      );
      installer = app.identity;
      const { tenantId, environmentId } = app.identity;
      const seedRole = [tenantId, environmentId, randomUUID()];
      const locationId = randomUUID();
      const location = storageTarget(
        parseCompiledApplication(compiled).application.compiled,
      ).entities.find(
        (entity) => entity.entityId === 'northstar.app:entity.location',
      );
      assert.ok(location);
      assert.match(location.physicalTableName, /^nsm_t_[a-z2-7]+$/u);
      try {
        // OWNER-SEAT-1: a blank company skips the installer's seeded
        // location-create role and its location entirely.
        if (!options.blank)
          await fixtureSeedsFirstLocation(debts, async () => {
            await pool.query(
              "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'fixture-location-create')",
              seedRole,
            );
            await pool.query(
              'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id) VALUES($1,$2,$3,gen_random_uuid(),$4)',
              [...seedRole, app.identity.principalId],
            );
            const invoke = CURRENT_POLICY_RUNTIME_BINDINGS.find(
              (b) =>
                b.resourceId === 'northstar.runtime:gateway.semantic-operation',
            );
            assert.ok(invoke);
            await pool.query(
              `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
          VALUES($1,$2,$3,$4,$5), ($1,$2,$3,'northstar.app:permission.location_create','northstar.app:entity.location')`,
              [...seedRole, invoke.permissionId, invoke.resourceId],
            );
            const created = await app.entry.run({ headers: {} }, (view) =>
              app.operationGateway.invoke(
                view,
                {
                  confirmationGrant: null,
                  idempotencyKey: randomUUID(),
                  input: {
                    recordId: locationId,
                    relations: {},
                    values: {
                      'northstar.app:field.location_code': 'NORTH',
                      'northstar.app:field.location_name': 'North depot',
                      'northstar.app:field.location_type':
                        'northstar.app:option.warehouse',
                    },
                  },
                  operationId: 'northstar.app:operation.location_create',
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                },
                app.operationMediation.issueInvocation(view, 'UI'),
              ),
            );
            assert.equal(created.outcome, 'succeeded');
            await pool.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND role_id=$3',
              seedRole,
            );
          });
        installer = null;
      } finally {
        await app.close();
      }
      await options.afterInstall?.({ compiled, databaseUrl: db });
      const dir = await mkdtemp(join(tmpdir(), 'staff-tls-'));
      const services: Server[] = [];
      // OWNER-JOURNEYS-4: a failing close is reported after every other
      // close has run (and never hides the journey's own failure).
      const closeFailures: unknown[] = [];
      let result: T | undefined;
      const cleanup: CloseStep[] = [];
      try {
        await promisify(execFile)('openssl', [
          'req',
          '-x509',
          '-newkey',
          'rsa:2048',
          '-nodes',
          '-keyout',
          join(dir, 'key'),
          '-out',
          join(dir, 'cert'),
          '-days',
          '1',
          '-subj',
          '/CN=localhost',
          '-addext',
          'subjectAltName=DNS:localhost,DNS:erp.staff.test,DNS:login.other.test',
        ]);
        const tls = {
          key: await readFile(join(dir, 'key')),
          cert: await readFile(join(dir, 'cert')),
        };
        const { X509Certificate, createHash } = await import('node:crypto');
        const spki = createHash('sha256')
          .update(
            new X509Certificate(tls.cert).publicKey.export({
              type: 'spki',
              format: 'der',
            }),
          )
          .digest('base64');
        const erp = createServer(tls),
          id = createServer(tls);
        services.push(erp, id);
        const erpPort = await listen(erp),
          idPort = await listen(id);
        const r = {
          tenantId,
          environmentId,
          erpOrigin: 'https://erp.staff.test:' + erpPort,
          identityOrigin: 'https://localhost:' + idPort,
          rpId: 'localhost',
        };
        const invitation = await operatorInvitesFirstOwner(debts, () =>
          bootstrapStaff(pool, r, {
            name: 'Pilot owner',
            contact: 'attended channel',
          }),
        );
        // OWNER-SEAT-1: the install step seated the owner with the verified
        // design's permissions; no fixture grant. A test that needs the owner
        // without some permission revokes that seat row (sync never revives it).
        const seat = await pool.query<{ permission_id: string }>(
          `SELECT g.permission_id FROM platform.current_policy_permission_grants g
             JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
            WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
              AND g.revoked_at IS NULL`,
          [tenantId, environmentId],
        );
        const seated = new Set(seat.rows.map((row) => row.permission_id));
        for (const binding of [
          ...CURRENT_POLICY_RUNTIME_BINDINGS,
          ...currentPolicyBindingsFromPermissions(
            parseNormalizedApplicationPackageJson(
              parseCompiledApplication(compiled).application
                .normalizedDefinitionBytes,
            ).permissions.filter(
              (permission) => permission.lifecycle === 'active',
            ),
          ),
        ])
          assert.ok(
            seated.has(binding.permissionId),
            'the install step did not seat the owner with ' +
              binding.permissionId,
          );
        for (const excluded of options.initial?.excludePermissions ?? []) {
          const revoked = await pool.query(
            `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp()
               FROM platform.current_policy_roles r
              WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                AND g.permission_id=$3 AND g.revoked_at IS NULL`,
            [tenantId, environmentId, excluded],
          );
          assert.equal(revoked.rowCount, 1, 'unseated ' + excluded);
        }
        const idPool = new pg.Pool({
          ...connection,
          user: 'north_star_identity',
        });
        cleanup.push({
          closing: 'the identity database pool',
          close: () => idPool.end(),
        });
        await assertPilotDatabase(idPool, 'north_star_identity', r);
        const identity = new StaffIdentity(idPool, r, randomBytes(32));
        if (!options.deployed) id.on('request', identityHandler(identity));
        const rateKey = randomBytes(32);
        // STAFF-DRAFTS-1: each ERP listener drafts through the production
        // drafting service on its own runtime login; the installer-owned
        // writer below remains only for the steps tests record as debts.
        let drafting: StaffDrafting | undefined;
        let customizing: StaffCustomizeSource | undefined;
        let review: BrowserStaffFixture['review'];
        if (options.drafts) {
          const authoredPath = 'apps/web/release/app.authored.json';
          const authored =
            options.initial?.authored ??
            JSON.parse(await readFile(authoredPath, 'utf8'));
          const verifier = new pg.Pool({
            ...connection,
            user: 'north_star_activation_verifier',
          });
          cleanup.push({
            closing: 'the activation verifier database pool',
            close: () => verifier.end(),
          });
          // OWNER-JOURNEYS-5: the installer-owned writer and the in-process
          // drafting service open on first use only; a deployed fixture's
          // journey that never asks for them never opens them.
          const lazily = <T extends { close(): Promise<unknown> }>(
            open: () => Promise<T>,
          ) => {
            let opened: Promise<T> | undefined;
            return () =>
              (opened ??= open().then((value) => {
                cleanup.push({
                  closing: 'a publishing or drafting service',
                  close: () => value.close(),
                });
                return value;
              }));
          };
          const openWriter = lazily(() =>
            openCustomizationService({
              activationKernel: () => {
                options.beforeSwap?.();
                return new PostgresReleaseActivationService(verifier, {
                  transaction: withActivationVerifierTransaction,
                });
              },
              acknowledgement: readUnboundPermissionAcknowledgementFor(
                authoredPath,
                authored.package.packageId,
              ),
              firstPartyAuthored: authored,
              compiledApplication: compiled,
              databaseUrl: db('postgres'),
              tenantSlug: 'staff-browser',
              migrationsDirectory: 'db/migrations',
              capabilityOperationExecutorFactories:
                CAPABILITY_EXECUTOR_FACTORIES,
              providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
              writeInvariants: INVENTORY_WRITE_INVARIANTS,
            }),
          );
          const openDrafts = lazily(() =>
            openStaffDraftingService(
              db('north_star_runtime'),
              r,
              {
                authored,
                compiled,
                acknowledgement: readUnboundPermissionAcknowledgementFor(
                  authoredPath,
                  authored.package.packageId,
                ),
              },
              {
                ...(options.storageReviews === false && {
                  storageReviews: false,
                }),
                ...(options.setupCheck !== undefined && {
                  setupCheck: options.setupCheck,
                }),
                ...(options.setUpStop && { setUpStop: options.setUpStop }),
                ...(options.smallFixes && { smallFixes: true }),
              },
            ),
          );
          // Observe the exact diff returned by the first real save, without
          // re-drafting it later to compute the expected review.
          let saved: Extract<DraftOutcome, { status: 'drafted' }> | undefined;
          // OWNER-JOURNEYS-2: the journeys' save and submit are recorded at
          // this one point. STAFF-APPROVAL-MERGE-1: since STAFF-DRAFTS-1 they
          // run on the production drafting service (runtime login) and the
          // worker's request step; the debt stays recorded until the program
          // retires it on the merged tree (listed follow-up, not decided here).
          const hosted = <T>(run: () => Promise<T>) =>
            fixtureHostsStaffDraftWriter(debts, run);
          const draftStaffPreview: StaffDrafting['draftStaffPreview'] = async (
            ...args
          ) => {
            await review?.beforeWriter?.('save');
            const result = await hosted(() =>
              drafts.drafting.draftStaffPreview(...args),
            );
            if (result.status === 'drafted') saved ??= result;
            return result;
          };
          const runtime = new pg.Pool({
            ...connection,
            user: 'north_star_runtime',
          });
          cleanup.push({
            closing: 'the runtime database pool',
            close: () => runtime.end(),
          });
          const approvals = new pg.Pool({
            ...connection,
            user: 'north_star_approval_issuer',
            max: 2,
          });
          cleanup.push({
            closing: 'the approval issuer database pool',
            close: () => approvals.end(),
          });
          // The staff worker's publishing service, opened as `staff worker`
          // opens it: installer-owned, swap on the verifier login, storage on
          // the checked materializer login.
          const openPublished = lazily(() =>
            openStaffPublisher(db('postgres'), r, verifier, {
              authored,
              compiled,
              acknowledgement: readUnboundPermissionAcknowledgementFor(
                authoredPath,
                authored.package.packageId,
              ),
            }),
          );
          // OWNER-JOURNEYS-5: in a deployed fixture these three in-process
          // services (installer-owned writer, drafting service, publisher)
          // are never opened; a step that reaches one fails at once.
          const absent = <T extends object>(what: string) =>
            new Proxy({} as T, {
              get: () => {
                throw new Error(
                  'a deployed staff fixture opened no in-process ' + what,
                );
              },
            });
          const writer = options.deployed
            ? absent<Awaited<ReturnType<typeof openWriter>>>('writer')
            : await openWriter();
          const drafts = options.deployed
            ? absent<Awaited<ReturnType<typeof openDrafts>>>('drafting service')
            : await openDrafts();
          const published = options.deployed
            ? absent<Awaited<ReturnType<typeof openPublished>>>('publisher')
            : await openPublished();
          const failures: ActivationWorker['failures'] = new Map();
          const staging: NonNullable<ActivationWorker['staging']> = new Map();
          // OWNER-ACTIVATION-3: a worker opened with other logins lives as long
          // as the fixture, so consecutive passes share one publisher.
          const kept = new Map<
            string,
            Awaited<ReturnType<typeof openStaffPublisher>>
          >();
          const prepareRequested = async () => {
            const outcomes =
              await published.publisher.prepareRequestedReviews();
            return outcomes;
          };
          // The screen's "Send for review": the request, then the worker's
          // request step, as the NOTIFY-woken worker runs it in production.
          const requestAndPrepare: StaffDrafting['requestStaffReview'] = async (
            ...args
          ) => {
            await review?.beforeWriter?.('submit');
            return hosted(async () => {
              const requested = await drafts.drafting.requestStaffReview(
                ...args,
              );
              const taken = await prepareRequested();
              // A journey may also run the deployment's own worker process,
              // which the same NOTIFY wakes. When that one took the request,
              // this pass claims nothing: wait for its answer, as a person
              // reading the status line does.
              const deadline = Date.now() + 240_000;
              while (
                !taken.some((one) => one.request === requested.requestId) &&
                Date.now() < deadline
              ) {
                const { rowCount } = await pool.query(
                  `SELECT FROM platform.staff_customize_review_requests
                    WHERE request_id = $1 AND status = 'PREPARING'`,
                  [requested.requestId],
                );
                if (!rowCount) break;
                await new Promise((resolve) => setTimeout(resolve, 250));
              }
              return requested;
            });
          };
          // ROAD-SIGNED-2: the pages run a version of ours, and a later one once
          // the test says that they were updated (`serves`).
          let serving = drafts;
          const served = <K extends 'customize' | 'drafting'>(part: K) =>
            Object.fromEntries(
              Object.keys(drafts[part]).map((name) => [
                name,
                (...args: unknown[]) =>
                  (
                    serving[part] as unknown as Record<
                      string,
                      (...all: unknown[]) => unknown
                    >
                  )[name]!(...args),
              ]),
            ) as unknown as (typeof drafts)[K];
          customizing = options.deployed ? undefined : served('customize');
          drafting = options.deployed
            ? undefined
            : {
                ...served('drafting'),
                draftStaffPreview,
                requestStaffReview: requestAndPrepare,
                staffReviewWithheld: async (...args) =>
                  review?.offerWithheldReviews
                    ? null
                    : drafts.drafting.staffReviewWithheld(...args),
              };
          review = {
            databaseUrl: db,
            // OWNER-JOURNEYS-2 review M1: an in-process worker pass applies
            // passkey decisions and makes designs live, both retired steps.
            activations: (options) =>
              serviceAppliesReviewerDecision(debts, () =>
                serviceActivatesApprovedRelease(debts, async () => {
                  const key =
                    options?.keep ??
                    (options?.logins && JSON.stringify(options.logins));
                  const reused =
                    key && !options?.seams ? kept.get(key) : undefined;
                  const cut =
                    !reused &&
                    (options?.seams || options?.logins || options?.release) &&
                    (await openStaffPublisher(
                      db('postgres'),
                      r,
                      verifier,
                      options.release ?? {
                        authored,
                        compiled,
                        acknowledgement:
                          readUnboundPermissionAcknowledgementFor(
                            authoredPath,
                            authored.package.packageId,
                          ),
                      },
                      {
                        ...(options.seams && { seams: options.seams }),
                        ...(options.logins && { logins: options.logins }),
                      },
                    ));
                  try {
                    const worker = {
                      verifier,
                      publisher: (reused || cut || published).publisher,
                      failures: options?.failures ?? failures,
                      staging: options?.staging ?? staging,
                      ...(options?.stagingClock && {
                        stagingClock: options.stagingClock,
                      }),
                      ...(options?.retryLimit
                        ? { retryLimit: options.retryLimit }
                        : {}),
                      ...(options?.waits && { waits: options.waits }),
                      ...(options?.noticeAfter && {
                        noticeAfter: options.noticeAfter,
                      }),
                      ...(options?.upgrades === false && { upgrades: false }),
                    };
                    if (options?.realm)
                      return await runApprovedActivations(
                        worker,
                        options.realm,
                      );
                    const pass = await runStaffWorkerPass(worker, r);
                    options?.staged?.push(...pass.staged);
                    return pass.activations;
                  } finally {
                    if (cut && key && !options?.seams) {
                      kept.set(key, cut);
                      cleanup.push({
                        closing: 'a kept publishing service',
                        close: () => cut.close(),
                      });
                    } else if (cut) await cut.close();
                  }
                }),
              ),
            onClose: (close, closing = 'what the test opened') => {
              cleanup.push({ closing, close });
            },
            serves: async (release) => {
              serving = await openStaffDraftingService(
                db('north_star_runtime'),
                r,
                release,
              );
              cleanup.push({
                closing: 'the drafting service of a later version',
                close: serving.close,
              });
            },
            verifier,
            runtime,
            approvals,
            saved: () => saved,
            draft: (...args) =>
              hosted(() => drafts.drafting.draftStaffPreview(...args)),
            draftByAi: (...args) =>
              hosted(() => drafts.drafting.draftByAi(...args)),
            get drafting() {
              return serving.drafting;
            },
            prepareRequested,
            prepare: async (...args) => {
              const requested = await requestAndPrepare(...args);
              const { rows } = await pool.query<{
                status: string;
                refusal_code: string | null;
                preparation_id: string | null;
              }>(
                `SELECT status, refusal_code, preparation_id
                   FROM platform.staff_customize_review_requests
                  WHERE request_id = $1`,
                [requested.requestId],
              );
              const row = rows[0];
              if (row?.status === 'PREPARED' && row.preparation_id)
                return {
                  status: 'prepared' as const,
                  preparationId: row.preparation_id,
                };
              throw new CustomizationServiceRefusal(
                row?.refusal_code === 'STALE' ||
                  row?.refusal_code === 'ANOTHER_REVIEW_PENDING'
                  ? 'CUSTOMIZE_DRAFT_STALE'
                  : row?.refusal_code === 'ROLE_NOT_DELEGABLE'
                    ? 'CUSTOMIZE_ROLE_NOT_DELEGABLE'
                    : 'CUSTOMIZE_CHANGE_NOT_FOUND',
                'The staff worker did not prepare the review: ' +
                  (row?.refusal_code ?? row?.status ?? 'no request'),
              );
            },
            approve: (target, author, options) =>
              fixtureFabricatesReviewer(debts, () =>
                approveSubmittedField(
                  pool,
                  connection,
                  r,
                  target,
                  author,
                  options,
                ),
              ),
            activate: (patch) =>
              serviceActivatesApprovedRelease(debts, () =>
                writer.service.activate(patch),
              ),
            materializeAttempt: (attempt, preparation) =>
              serviceMaterializesApprovedStorage(debts, async () => {
                const worker = new pg.Pool({
                  ...connection,
                  user: 'north_star_module_materializer',
                  max: 2,
                });
                try {
                  const client = await worker.connect();
                  let generation;
                  try {
                    const session = (
                      await client.query<{
                        user: string;
                        superuser: boolean;
                        elevated: boolean;
                      }>(
                        `SELECT session_user::text AS user,
                              (SELECT rolsuper FROM pg_roles WHERE rolname = session_user) AS superuser,
                              pg_has_role(session_user, 'north_star_activation_verifier', 'MEMBER')
                                OR pg_has_role(session_user, 'north_star_runtime', 'MEMBER')
                                OR pg_has_role(session_user, 'north_star_approval_issuer', 'MEMBER') AS elevated`,
                      )
                    ).rows[0]!;
                    assert.deepEqual(session, {
                      user: 'north_star_module_materializer',
                      superuser: false,
                      elevated: false,
                    });
                    await client.query('BEGIN READ ONLY');
                    await client.query(
                      `SELECT set_config('north_star.tenant_id', $1, true),
                            set_config('north_star.environment_id', $2, true)`,
                      [tenantId, environmentId],
                    );
                    const found = await client.query<{
                      generation_id: string;
                      state: string;
                    }>(
                      `SELECT generation_id, state
                       FROM north_star_internal.module_storage_generations
                      WHERE tenant_id = $1 AND environment_id = $2
                        AND preparation_id = $3`,
                      [tenantId, environmentId, preparation],
                    );
                    await client.query('COMMIT');
                    assert.equal(
                      found.rowCount,
                      1,
                      'no single prepared generation',
                    );
                    generation = found.rows[0]!;
                  } finally {
                    client.release(true);
                  }
                  const context = await new AuthenticatedRequestEntryAdapter(
                    async () => ({
                      tenantId,
                      environmentId,
                      principalId: SYSTEM_EXECUTION_PRINCIPAL.principalId,
                    }),
                  ).enter({});
                  const result = await new PostgresModuleStorageMaterializer(
                    worker,
                  ).executeApprovedAttempt({
                    activationAttemptId: attempt,
                    context,
                    coordinatorId: randomUUID(),
                    generationId: generation.generation_id,
                  });
                  return { generation, result };
                } finally {
                  await worker.end();
                }
              }),
          };
        }
        const instances = [];
        const filtered = options.filteredListener;
        const processes: StaffErpProcess[] = [];
        let chosen = 0;
        const startProcess = () =>
          startStaffErpProcess({
            runtimeDatabaseUrl: db('north_star_runtime'),
            ...(review && {
              approvalDatabaseUrl: db('north_star_approval_issuer'),
            }),
            realm: r,
            rateKey,
            identityCa: tls.cert,
            ...(options.confirmationGrantRows && {
              confirmationGrantRows: options.confirmationGrantRows,
            }),
          });
        for (let i = 0; i < (options.erpProcesses ?? 0); i++)
          processes.push(await startProcess());
        cleanup.push({
          closing: 'the further ERP processes',
          close: async () => {
            for (const child of processes) await child.kill();
          },
        });
        const erpControl: BrowserStaffFixture['erp'] = processes.length
          ? {
              use: (index) => {
                chosen = index;
              },
              process: (index) => processes[index]!,
              kill: (index) => processes[index]!.kill(),
              restart: async (index) => {
                await processes[index]!.kill();
                processes[index] = await startProcess();
              },
            }
          : undefined;
        let deployedErp: DeployedStaffProcess | undefined;
        let erpEnvironment: Record<string, string> | undefined;
        let signing: CustomerSigning | undefined;
        if (options.deployed) {
          assert.ok(review && !filtered, 'a deployed fixture drafts alone');
          assert.ok(
            !processes.length,
            'a deployed fixture starts no other ERP process',
          );
          await writeFile(join(dir, 'rate'), rateKey, { mode: 0o600 });
          const settings = {
            STAFF_TENANT_ID: r.tenantId,
            STAFF_ENVIRONMENT_ID: r.environmentId,
            STAFF_ERP_ORIGIN: r.erpOrigin,
            STAFF_IDENTITY_ORIGIN: r.identityOrigin,
            STAFF_RP_ID: r.rpId,
            STAFF_TLS_KEY_FILE: join(dir, 'key'),
            STAFF_TLS_CERT_FILE: join(dir, 'cert'),
            STAFF_RATE_KEY_FILE: join(dir, 'rate'),
          };
          signing =
            options.signing &&
            (await prepareCustomerSigning({
              pool,
              realm: r,
              databaseUrl: db,
              directory: dir,
              settings,
              permissions: options.signing,
              debts,
              onClose: (close) =>
                cleanup.push({ closing: 'a customer signing service', close }),
            }));
          const identityProcess = await startDeployedStaffProcess({
            mode: 'identity',
            host: 'localhost',
            port: idPort,
            address: '127.0.0.2',
            ...(options.clientAddresses && { clientAddresses: true }),
            ca: tls.cert,
            env: {
              ...settings,
              STAFF_IDENTITY_DATABASE_URL: db('north_star_identity'),
              ...signing?.settings.identity,
            },
          });
          cleanup.push({
            closing: 'the identity process',
            close: () => identityProcess.stop(),
          });
          id.on('request', identityProcess.forward);
          erpEnvironment = {
            ...settings,
            STAFF_RUNTIME_DATABASE_URL: db('north_star_runtime'),
            STAFF_APPROVAL_DATABASE_URL: db('north_star_approval_issuer'),
            STAFF_IDENTITY_CA_FILE: join(dir, 'cert'),
            // STORAGE-ON-1: STAFF_ERP_DRAFTING stays unset, as deployed: the
            // default sends changes that add storage for review.
            ...signing?.settings.erp,
            ...(options.customize && { STAFF_ERP_CUSTOMIZE: 'on' }),
            ...options.erpSettings,
          };
          deployedErp = await startDeployedStaffProcess({
            mode: 'erp',
            host: 'erp.staff.test',
            port: erpPort,
            address: '127.0.0.2',
            ...(options.clientAddresses && { clientAddresses: true }),
            ca: tls.cert,
            env: erpEnvironment,
          });
          cleanup.push({
            closing: 'the ERP process',
            close: () => deployedErp!.stop(),
          });
          await signing?.start();
        }
        for (
          let i = 0;
          i < (processes.length || deployedErp ? 0 : filtered ? 3 : 2);
          i++
        ) {
          const pilot = await createPilotApplication({
            queryPolicyNarrowing:
              i === 2 && filtered ? filtered.policy : 'none',
            runtimeDatabaseUrl: db('north_star_runtime'),
            ...(review && {
              approvalDatabaseUrl: db('north_star_approval_issuer'),
            }),
            realm: r,
            rateKey,
            identityCa: tls.cert,
            ...(drafting && { drafting }),
            ...(options.formFill && { formFill: options.formFill }),
            ...(options.assistantModel && {
              assistantModel: options.assistantModel,
            }),
            ...(customizing &&
              options.customize && {
                customize: { ...customizing, ...options.customize },
              }),
            ...(options.chat && { chat: options.chat }),
          });
          cleanup.push({ closing: 'an ERP instance', close: pilot.close });
          instances.push(pilot.server);
        }
        const [primary, replica, narrowed] = instances;
        let next = 0;
        // OWNER-JOURNEYS-4: a sticky balancer pins each session cookie to the
        // instance its first request reached (requests before sign-in, which
        // carry no session, still alternate).
        const pinned = new Map<string, number>();
        erp.on('request', (req, res) => {
          if (processes.length) {
            options.onErpRequest?.({
              method: req.method ?? '',
              path: req.url ?? '',
              userAgent: req.headers['user-agent'] ?? '',
              instance: String(chosen),
            });
            res.setHeader('x-test-instance', String(chosen));
            processes[chosen]!.forward(req, res);
            return;
          }
          if (deployedErp) {
            options.onErpRequest?.({
              method: req.method ?? '',
              path: req.url ?? '',
              userAgent: req.headers['user-agent'] ?? '',
              instance: 'erp process',
            });
            deployedErp.forward(req, res);
            return;
          }
          const path = new URL(req.url ?? '/', r.erpOrigin).pathname;
          const session = options.sticky?.()
            ? /(?:^|;\s*)__Host-erp-session=([^;]+)/u.exec(
                req.headers.cookie ?? '',
              )?.[1]
            : undefined;
          if (session && pinned.has(session)) next = pinned.get(session)!;
          else if (path === '/') next = 1 - next;
          if (session && !pinned.has(session)) pinned.set(session, next);
          const useNarrowing = filtered?.active();
          const instance = useNarrowing ? '2' : String(next);
          options.onErpRequest?.({
            method: req.method ?? '',
            path: req.url ?? '',
            userAgent: req.headers['user-agent'] ?? '',
            instance,
          });
          res.setHeader('x-test-instance', instance);
          const server = useNarrowing ? narrowed! : next ? primary! : replica!;
          server.emit('request', req, res);
        });
        result = await run({
          ...(erpControl && { erp: erpControl }),
          ...(erpEnvironment && { erpEnvironment }),
          realm: r,
          pool,
          identity,
          invitation,
          spki,
          ca: tls.cert,
          company: COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
          locationId: options.blank ? '' : locationId,
          locationTable: location.physicalTableName,
          ...(debts ? { debts } : {}),
          ...(signing ? { signing } : {}),
          ...(review ? { review } : {}),
        });
      } finally {
        // OWNER-JOURNEYS-4 (OWNER-JOURNEYS-2 review M4, ruling 6): the
        // listeners, then the worker process and the browsers (registered
        // last, through onClose), then the rest in reverse order, then the
        // TLS directory. No step can throw here, so a failing close never
        // replaces the journey's error; it fails a passing journey below.
        closeFailures.push(
          ...(await closeInOrder([
            ...services.map((server) => ({
              closing: 'a listener',
              close: async () => {
                server.closeAllConnections();
                await new Promise<void>((resolve) =>
                  server.close(() => resolve()),
                );
              },
            })),
            ...cleanup.reverse(),
            {
              closing: 'the TLS directory',
              close: () => rm(dir, { recursive: true }),
            },
          ])),
        );
      }
      if (closeFailures.length) throw closeFailures[0];
      return result as T;
    },
    LINEAGE_INSTALL_VOLUME,
  );
}
