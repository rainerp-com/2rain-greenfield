import {
  formFillEndpoint,
  type FormFillServices,
} from './form-fill-services.js';
import type { StagedDocumentScanner } from '../../../packages/postgres-provider/src/document-content.js';
import { bookedStockRead } from '../../../packages/postgres-provider/src/booked-stock-read.js';
import { slipStockPositionRead } from '../../../packages/postgres-provider/src/line-stock-position-read.js';
import { registerConfirmationGrantSweep } from '../../../packages/postgres-provider/src/confirmation-grant-store.js';
import { draftRecordTemplateContent } from '../../../packages/customization/src/record-template-content-draft.js';
import type { StarterDefinition } from '../../../packages/customization/src/starter.js';
import { CAPABILITY_EXECUTOR_FACTORIES } from './erp-capabilities.js';
import { NO_MAIL_SERVICE } from '../../../packages/runtime/src/mail-sender.js';
import { localDemoActor } from '../../../packages/runtime/src/local-demo-actor.js';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import { trustedContextForRequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { readFile } from 'node:fs/promises';
import type { Server } from 'node:http';

import {
  createComposedApplicationRuntime,
  parseCompiledApplication,
  type ComposedApplicationRuntime,
  type InventoryScopeProvisioning,
} from '@north-star/postgres-provider/composed-application-runtime';
import { registerDiscussionInboxWork } from '@north-star/postgres-provider/personal-inbox';
import { assertZoneDataCurrentAt } from '@north-star/postgres-provider/zone-data-guard';
import { startPreparingBills } from '../../../packages/postgres-provider/src/prepared-bills.js';
import { standingYesWork } from '../../../packages/postgres-provider/src/standing-yes.js';
import { registerScheduledReversalWork } from '@north-star/postgres-provider/ledger-scheduled-reversals';
import { registerDocumentEmailWork } from '@north-star/postgres-provider/document-email';
import { registerBookingDueWork } from '@north-star/postgres-provider/booking-capability-executor';
import { INVENTORY_PROVIDER_ERROR_MAPPINGS } from '@north-star/postgres-provider/inventory-provider-error-mappings';
import { INVENTORY_WRITE_INVARIANTS } from '@north-star/postgres-provider/inventory-write-invariants';
import {
  AGENT_KEY_FILE_VARIABLE,
  anthropicModel,
  assistantRoute,
  DEFAULT_ANTHROPIC_MODEL,
  loadModelKey,
  type ModelAdapter,
} from '@north-star/operations-agent';
import {
  openCustomizationService,
  type CustomizationServiceOptions,
} from '@north-star/postgres-provider/customization-service';
import { createRequestWorkProbe } from '@north-star/postgres-provider/request-work-meter';
import {
  startWorkflowScheduler,
  type WorkflowSchedulerConfig,
} from '@north-star/postgres-provider/workflow-worker';
import {
  assistantCompany,
  liveDoorOver,
  servedOnPages,
  createSurfaceRuntimeServer,
  fileImportPages,
  mapDisplayOrigins,
} from '@north-star/web/app-server';
import { GOOGLE_MAP_FRAME } from '@north-star/web/google-basemap';

import { rolePool } from '../../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  createAssistantEndpoint,
  loopbackAuthorities,
  type AssistantEndpoint,
  type AssistantEndpointOptions,
} from './assistant-endpoint.js';
import { createAssistantRuns } from './assistant-runs.js';
import { startBulkWorker } from './bulk-worker.js';
import { budgetedDraftingModel, DRAFT_BUDGET } from './draft-budget.js';

import {
  composedApplicationSeed,
  DISTRIBUTOR_COMPANY_NAME,
  type ComposedApplicationSeedProfile,
} from '../../../packages/domain/src/app/seed.js';
import { limitNames } from '../../../packages/postgres-provider/src/ai-limit-names.js';
import { firstPartyImmediateEdits } from '../../../packages/domain/src/app/immediate-edits.js';
import {
  narrowAcknowledgementToDeclared,
  readUnboundPermissionAcknowledgementFor,
} from '../../web/scripts/unbound-permission-acknowledgement.js';
import type { PaymentServices } from '../../../packages/postgres-provider/src/payment-worker.js';
import { readCompiledRelease } from '../../web/scripts/compiled-release-files.js';

export interface ComposedApplicationServerOptions {
  /**
   * A compiled release envelope to serve instead of the checked-in one. Tests
   * use it to serve a metadata-only variation through the unchanged runtime.
   */
  readonly compiledApplication?: unknown;
  /**
   * STARTER-2: the ready-made companies, instead of the ones shipped with the
   * release. A test stands a second one beside the first.
   */
  readonly starters?: readonly StarterDefinition[];
  readonly databaseUrl: string;
  /** TASKS-SURVIVE-2: `'issue'` writes rendered confirmation grants as rows. */
  readonly confirmationGrantRows?: 'accept' | 'issue';
  readonly documentDemoScanner?: true;
  /** STANDING-YES-1: the migrations of an older version, for a test of what an
   * update finds. `main.ts` never passes it. */
  readonly migrationsDirectory?: string;
  /** MAIL-1: a test's own app at Microsoft. `main.ts` never passes one, so the
   * way to Outlook and back is closed. */
  readonly outlookApp?: {
    readonly clientId: string;
    readonly redirect: string;
  };
  readonly stagedScanner?: StagedDocumentScanner;
  readonly host?: string;
  readonly port?: number;
  readonly rollbackReleaseRoot?: string;
  readonly workflowScheduler?: WorkflowSchedulerConfig;
  /** REPEAT-BILL-1: prepare due draft invoices each day, in the local demo only,
   * for an owner who signed for it. Absent, nothing is prepared by itself. */
  readonly prepareBills?: Parameters<typeof startPreparingBills>[0];
  /**
   * Which authored seed to install. Defaults to `demo`, the small fixed
   * fixture the browser suite asserts against; the dev entry point asks for
   * `distributor`, which is a superset carrying enough volume to judge the
   * surfaces by eye.
   */
  readonly seedProfile?: ComposedApplicationSeedProfile;
  readonly tenantSlug?: string;
  /**
   * The assistant panel's model (AGENT-3). Tests pass a scripted model; by
   * default the panel reads the key file named by NORTH_STAR_AGENT_KEY_FILE
   * on first use and says plainly when there is none. The panel is served
   * only under the local demo identity.
   */
  /** Scripted providers can exercise the same metered drafting service in CI. */
  readonly draftingProvider?: () => Promise<ModelAdapter>;
  readonly assistantModel?: () => Promise<
    ModelAdapter | { unavailable: string }
  >;
  /** How many runs of the AI this process works on at once; 0 leaves them to
   * another process. Without it the worker's own number. */
  readonly assistantRunsAtOnce?: number;
  /**
   * FILL-FROM-FILE-2: what "Fill from file" reads and scans with. No provider
   * reads files yet, so nothing deployed passes it; absent, no form draws the
   * button and the route does not exist. BANK-LINES-1: a button that takes a
   * file reads a PDF or a picture with the same two.
   */
  readonly formFill?: FormFillServices;
  /** PAY-ONLINE-1: made-up payment services of a test; none ships. */
  readonly paymentServices?: PaymentServices;
}

export interface RunningComposedApplication {
  readonly baseUrl: string;
  readonly runtime: ComposedApplicationRuntime;
  readonly seededRecords: readonly ComposedApplicationSeedReceipt[];
  readonly server: Server;
  close(): Promise<void>;
}

export interface ComposedApplicationSeedReceipt {
  readonly operationId: string;
  readonly recordId: string;
  readonly trust: {
    readonly changeDocumentId: string;
    readonly domainEventId: string;
    readonly invocationId: string;
    readonly outboxId: string;
  };
}

/**
 * The office's inventory policy (POSTING-FORWARD-DATE owner rulings,
 * 2026-09-30): the business day is Calgary's, and a posting may be dated up to
 * seven business days back. Provisioning asserts these against the stored
 * values, so a changed value needs a fresh database (pre-tenant, ADR-0066).
 */
export const COMPOSED_APPLICATION_INVENTORY_SCOPE = Object.freeze({
  adjustmentApprovalThreshold: null,
  // STOCK-REASON-1: how a customer’s first company begins. Its owner may choose otherwise, so
  // this one is not compared with what is stored.
  adjustmentReasonRequirement: 'codeOnly',
  businessDayBoundary: '00:00:00',
  configurationVersion: 1,
  correctionApprovalThreshold: null,
  correctionReasonRequirement: 'codeAndNarrative',
  countApprovalThreshold: null,
  countReasonRequirement: 'codeAndNarrative',
  entityCode: 'DEFAULT',
  entityName: 'Default legal entity',
  legalEntityId: '74000000-0000-4000-8000-000000000001',
  maximumBackdateDays: 7,
  negativeStock: 'reject',
  rebaselineApprovalThreshold: null,
  rebaselineReasonRequirement: 'codeAndNarrative',
  timeZone: 'America/Edmonton',
  transferApprovalThreshold: null,
  transferReasonRequirement: 'codeOnly',
} as const satisfies InventoryScopeProvisioning);

/** Thin transport root: provider assembly owns persistence and runtime wiring. */
export async function startComposedApplication(
  options: ComposedApplicationServerOptions,
): Promise<RunningComposedApplication> {
  const host = options.host ?? '127.0.0.1';
  if (!['127.0.0.1', '::1', 'localhost'].includes(host)) {
    throw new Error('the composed demo identity may bind only to loopback');
  }
  // TIME-ZONE-DATA-1: refuse to start on zone data older than current IANA
  // data (Node's or PostgreSQL's), with one plain operator sentence.
  await assertZoneDataCurrentAt(options.databaseUrl);
  const runtime = await openComposedApplicationRuntime({
    ...options,
    // TOTALS-RULE-1: this server configures no additional per-query filters,
    // so a rule may read a total here, as it may on the signed-in server.
    queryPolicyNarrowing: 'none',
  });
  // The Customize screen's service opens on first use (CUSTOMIZE), so a
  // server nobody customizes holds no extra connections.
  let customization: ReturnType<typeof openCustomizeService> | undefined;
  const generalDoor = liveDoorOver(runtime);
  const doors = () => [...(assistant ? [assistant] : []), generalDoor];
  const customize = async () => {
    customization ??= openCustomizeService({
      ...options,
      servesForm: (source) =>
        servedOnPages(doors()).of(source.sourceId, source) !== undefined,
    }).catch((error: unknown) => {
      customization = undefined;
      throw error;
    });
    return (await customization).service;
  };
  const closeCustomization = async () => {
    await (await customization?.catch(() => undefined))?.close();
  };
  // Everything after the runtime exists must hand it back closed on failure.
  // Seeding is 176 operations and `listen` can fail with EADDRINUSE; either
  // one previously threw past an open runtime, leaving the caller with no
  // object to close and its pools and container still held.
  let seededRecords: readonly ComposedApplicationSeedReceipt[];
  let server: Server | undefined;
  let assistant: AssistantEndpoint | undefined;
  let addressTimer: ReturnType<typeof setInterval> | undefined;
  let pollingAddresses: Promise<void> | undefined;
  async function stopAddresses() {
    clearInterval(addressTimer);
    await pollingAddresses;
  }
  let workflows: ReturnType<typeof startWorkflowScheduler> | undefined;
  let runs: ReturnType<typeof createAssistantRuns> | undefined;
  let runWorkerPool: ReturnType<typeof rolePool> | undefined;
  let bulk: ReturnType<typeof startBulkWorker> | undefined;
  const closeRuns = async () => {
    await Promise.all([runs?.close(), bulk?.close()]);
    await runWorkerPool?.end();
  };
  let bills: Awaited<ReturnType<typeof startPreparingBills>> | undefined;
  // The Host values the assistant answers to, known once the server listens;
  // nothing is accepted before then (end review X10).
  let authorities: readonly string[] = [];
  try {
    seededRecords = await seedComposedApplication(
      runtime,
      options.seedProfile ?? 'demo',
    );
    if (runtime.identityMode === 'LOCAL_DEMO') {
      const shared = {
        immediateEdits: firstPartyImmediateEdits(),
        runtime,
        filePages: fileImportPages,
        businessCalendar: COMPOSED_APPLICATION_INVENTORY_SCOPE,
        model: options.assistantModel ?? keyFileAssistantModel(),
        // The panel's handoff drafts through the Customize screen's
        // own lazily opened service: one service per server. A panel
        // draft runs inside its conversation's budget (X13).
        customize: async () => {
          const service = await customize();
          return {
            draftFromRequest: (request, budget, cookie) =>
              runtime.entry.run({ headers: { cookie } }, (view) => {
                const actor = trustedContextForRequestRuntimeView(view);
                const draft = budget
                  ? DRAFT_BUDGET.run(budget, () =>
                      service.draftFromRequest(request, budget.signal, actor),
                    )
                  : service.draftFromRequest(request, undefined, actor);
                return withSetUp(draft, service, actor);
              }),
          };
        },
      } satisfies Partial<AssistantEndpointOptions>;
      // AI-BASE-1: chats that go on without a page and after a restart.
      runWorkerPool = rolePool(
        options.databaseUrl,
        'north_star_workflow_worker',
        4,
      );
      runs = createAssistantRuns({
        ...shared,
        workerPool: runWorkerPool,
        ...(options.assistantRunsAtOnce === undefined
          ? {}
          : { atOnce: options.assistantRunsAtOnce }),
        cookies: (runtime.localDemoActors ?? []).map(
          ({ key }) => `northstar-demo-actor=${key}`,
        ),
      });
      // BULK-1: jobs that go on without a page and after a restart.
      bulk = startBulkWorker({
        runtime,
        workerPool: runWorkerPool,
        cookies: (runtime.localDemoActors ?? []).map(
          ({ key }) => `northstar-demo-actor=${key}`,
        ),
      });
      assistant = createAssistantEndpoint({
        ...shared,
        runs,
        aiLimits: (cookie, companyId) =>
          runtime.entry.run({ headers: { cookie } }, (view) =>
            runtime.agentRuns!.limitsOf(view, companyId).list(),
          ),
        authorities: () => authorities,
        aiEmployees: runtime.aiEmployees,
        // The page's company, proved through the person's workspace
        // entry as the page proves it (end review X9).
        company: ({ cookie, surfaceId, search }) =>
          runtime.entry.run({ headers: { cookie } }, (view) =>
            assistantCompany(view, runtime.queryGateway, {
              surfaceId,
              search,
            }),
          ),
      });
    }
    if (options.workflowScheduler && runtime.identityMode === 'LOCAL_DEMO') {
      workflows = startWorkflowScheduler(
        // The local demo holds no customer's login.
        {
          ...options.workflowScheduler,
          companyCodeHere: true,
          narrowsNoQuery: true,
        },
        () => {
          process.stderr.write('WORKFLOW_SCHEDULER_POLL_FAILED\n');
        },
        [
          registerBookingDueWork,
          registerDiscussionInboxWork,
          // Reported under the ruling that allows it (SIGNIN-CARE-1), so the
          // demo's cards say "automatically", as is true here.
          (pool) =>
            registerScheduledReversalWork(pool, undefined, {
              date: '2026-12-23',
              answer: 9,
            }),
          registerConfirmationGrantSweep,
          registerDocumentEmailWork(NO_MAIL_SERVICE),
          // STANDING-YES-1: beside the workflows whose proposals it answers. One
          // look at an index where no owner signed anything.
          standingYesWork(runtime.standingYesHost),
        ],
        INVENTORY_WRITE_INVARIANTS,
      );
    }
    if (options.prepareBills && runtime.identityMode === 'LOCAL_DEMO')
      bills = await startPreparingBills(options.prepareBills, runtime, () => {
        process.stderr.write('PREPARE_BILLS_POLL_FAILED\n');
      });
    if (
      runtime.identityMode === 'LOCAL_DEMO' &&
      process.env.NORTH_STAR_CONNECTOR_WORKER === '1'
    ) {
      addressTimer = setInterval(() => {
        if (pollingAddresses) return;
        pollingAddresses = (async () => {
          for (const actor of ['buyer', 'manager']) {
            await runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=' + actor } },
              (view) => runtime.addresses.workOne(view),
            );
          }
          // ADR-0080: provider coordinates are removed once they expire.
          await runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => runtime.addresses.sweep(view),
          );
        })()
          .catch(() => {
            process.stderr.write('ADDRESS_WORKER_UNAVAILABLE\n');
          })
          .finally(() => {
            pollingAddresses = undefined;
          });
      }, 2000);
      addressTimer.unref();
    }
    const { agentRuns } = runtime;
    server = createSurfaceRuntimeServer(
      runtime.entry,
      {
        companyCivilDays: runtime.companyCivilDays,
        addresses: runtime.addresses,
        recordTemplates: runtime.recordTemplates,
        draftRecordTemplate: async (binding, request) =>
          draftRecordTemplateContent(
            await configuredDraftingModel(options.draftingProvider),
            binding,
            request,
          ),
        ...(runtime.recordImports
          ? { recordImports: runtime.recordImports }
          : {}),
        ...(runtime.documents ? { documents: runtime.documents } : {}),
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        queryGateway: runtime.queryGateway,
        recordApprovals: runtime.recordApprovals,
        listsAreMade: true,
        taskInputReview: runtime.taskInputReview,
        ratePrices: runtime.ratePrices,
        lineStockPosition: runtime.lineStockPosition,
        bookedStock: bookedStockRead(runtime.queryGateway),
        slipStockPosition: slipStockPositionRead(runtime.queryGateway),
        returnCredit: runtime.returnCredit,
        stockDifferences: runtime.stockDifferences,
        chargesSoFar: runtime.chargesSoFar,
        priceOfTime: runtime.priceOfTime,
        // TICK-ACT-1: only a design an installer put there has such a button.
        tickRun: runtime.tickRun,
        bulkJobs: runtime.bulkJobs,
        documentSends: runtime.documentSends,
        itemVoids: runtime.itemVoids,
        documentEmails: {
          read: runtime.documentEmails,
          senderOf: runtime.companySender,
        },
        ...(runtime.cameBack && { cameBack: runtime.cameBack }),
        recordInvoiced: runtime.recordInvoiced,
        recordOrdered: runtime.recordOrdered,
        appUnchecked: runtime.appUnchecked,
        formAsks: runtime.formAsks,
        raisedFrom: runtime.raisedFrom,
        madeByPress: runtime.madeByPress,
        unbilledLines: runtime.unbilledLines,
        journalReversals: runtime.journalReversals,
        linkedFigures: runtime.linkedFigures,
        orderedFor: runtime.orderedFor,
        // BOOKS-MONTH-1: the local demo only; closed in the real sign-in.
        ...(runtime.identityMode === 'LOCAL_DEMO' && {
          // CODE-SCREEN-1: no program of a company runs in the real sign-in.
          drawings: runtime.drawings,
          // CODE-READ-1: a company's code runs beside no login of a customer.
          companyQueries: (view) => runtime.companyQueries(view as never),
          repeatingJournals: runtime.repeatingJournals,
          // AI-BASE-1: beside the runs it is about, which are kept there alone.
          ...(agentRuns && {
            aiLimits: (view, companyId) =>
              agentRuns.limitsOf(view, companyId).list(),
            aiLimitNames: (view) => limitNames(view, runtime.ownMoney),
          }),
          ...(runtime.bulkJobs && {
            companyJobs: (view, companyId) =>
              runtime.bulkJobs!.ofCompany(view, companyId).list(),
          }),
          // SHOP-PLAN-2: a work plan waits for its own review there.
          workPlanDates: runtime.workPlanDates,
          // BOOKS-START-1: a set waits for its own review there.
          readySets: runtime.readySets,
        }),
        whoHas: runtime.whoHas,
        kindShort: runtime.kindShort,
        bookingPlaces: runtime.bookingPlaces,
        stockTracking: runtime.stockTracking,
        dailyStock: runtime.dailyStock as never,
        // SALES-TAX-T2 and T8: the local demo only; closed in the real sign-in.
        ...(runtime.identityMode === 'LOCAL_DEMO' && {
          taxSettings: runtime.taxSettings,
          taxReasons: runtime.taxReasons,
          draftProofs: runtime.draftProofs,
          taxReport: runtime.taxReport,
        }),
        stockNumbers: runtime.stockNumbers,
        creditsWaiting: runtime.creditsWaiting,
        billedBeyond: runtime.billedBeyond,
        taskJournal: runtime.taskJournal,
        timeClock: runtime.timeClock as never,
        viewer: runtime.viewer as never,
        openAccounts: runtime.openAccounts as never,
        dueAgain: runtime.dueAgain as never,
        outsideDoors: runtime.outsideDoors,
        erasing: runtime.erasing,
        outsideRecords: runtime.outsideRecords as never,
        heldRoles: runtime.heldRoles as never,
        ownResult: runtime.ownResult as never,
        recordChanges: runtime.recordChanges as never,
        recordStays: runtime.recordStays as never,
        recordTrees: runtime.recordTrees,
        linkChanges: runtime.linkChanges,
        recordCodes: runtime.recordCodes as never,
        readyBefore: runtime.readyBefore as never,
        listFiles: runtime.listFiles,
        fileImport: runtime.fileImport,
        pressTold: runtime.pressTold,
        askedShort: runtime.askedShort,
        recordMerges: runtime.recordMerges as never,
        stepButtons: runtime.stepButtons,
        ruleTrial: runtime.ruleTrial,
        figuresOfRecord: runtime.figuresOfRecord,
        engineQuestions: runtime.engineQuestions,
        rowsOfRecord: runtime.rowsOfRecord,
      },
      runtime.identityMode === 'LOCAL_DEMO' ? runtime.localDemoActors : null,
      runtime.identityMode === 'LOCAL_DEMO' ? customize : undefined,
      // Loopback-only dev and test server: each response reports its
      // database work as `Server-Timing` (SPEED-1).
      {
        mapDisplay: mapDisplayOrigins(
          process.env.NORTH_STAR_MAP_APP_ORIGIN,
          process.env.NORTH_STAR_MAP_DISPLAY_ORIGIN,
        ),
        mapFrames: { 'google-maps-js': GOOGLE_MAP_FRAME },
        readSnapshot: (work, snapshotOptions) =>
          runtime.readSnapshot(work, snapshotOptions),
        selectedDemoActor: localDemoActor,
        requestWork: createRequestWorkProbe(),
        ...(runtime.documents ? { documents: runtime.documents } : {}),
        live: doors(),
        ...(options.formFill
          ? {
              formFill: formFillEndpoint(
                runtime,
                options.formFill,
                // MAIL-2: in the local demo alone.
                runtime.identityMode === 'LOCAL_DEMO'
                  ? runtime.mailFiles
                  : undefined,
                runtime.identityMode === 'LOCAL_DEMO'
                  ? runtime.papers
                  : undefined,
              ),
            }
          : {}),
        // LEARN-1 S1: the role guide reads the Customize service's release
        // loader, so it is served where Customize is (local demo).
        ...(runtime.identityMode === 'LOCAL_DEMO'
          ? {
              roleGuide: async (actor, releaseId) =>
                (await customize()).guideInputs(actor, releaseId as never),
            }
          : {}),
      },
    );
    const listener = server;
    await new Promise<void>((resolve, reject) => {
      listener.once('error', reject);
      listener.listen(options.port ?? 4174, host, () => {
        listener.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    server?.close();
    assistant?.close();
    await stopAddresses();
    await closeRuns();
    await workflows?.close();
    await bills?.close();
    await closeCustomization();
    await runtime.close();
    throw error;
  }
  const address = server.address();
  if (!address || typeof address === 'string') {
    await new Promise<void>((resolve) => {
      server.close(() => {
        resolve();
      });
    });
    await stopAddresses();
    await closeRuns();
    await workflows?.close();
    await bills?.close();
    await closeCustomization();
    await runtime.close();
    throw new Error('composed application server has no TCP address');
  }
  authorities = loopbackAuthorities(host, address.port);
  let closed = false;
  return Object.freeze({
    baseUrl: `http://${host}:${String(address.port)}`,
    async close() {
      if (closed) return;
      closed = true;
      assistant?.close();
      // Before the server: an open answer would keep it open.
      await closeRuns();
      // An open page with the panel asks every few seconds, so its connection
      // never rests long enough to go by itself. What is being answered is
      // finished first.
      const letGo = setInterval(() => server.closeIdleConnections(), 100);
      try {
        await new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        });
      } finally {
        clearInterval(letGo);
      }
      await stopAddresses();
      await workflows?.close();
      await bills?.close();
      await closeCustomization();
      await runtime.close();
    },
    runtime,
    seededRecords,
    server,
  });
}

/** The panel's default model: the key file, read once on first use. */
function keyFileAssistantModel() {
  let key: ReturnType<typeof loadModelKey> | undefined;
  const models = new Map<string, ModelAdapter>();
  return async (request: string) => {
    const route = assistantRoute(request, process.env.NORTH_STAR_AGENT_MODEL);
    const id = `${route.modelId}/${route.effort}`;
    const cached = models.get(id);
    if (cached) return cached;
    try {
      const model = anthropicModel({
        key: await (key ??= loadModelKey('anthropic')),
        ...route,
      });
      models.set(id, model);
      return model;
    } catch {
      key = undefined;
      return {
        unavailable: `The assistant has no model key. Start the app with ${AGENT_KEY_FILE_VARIABLE} naming the key file, then ask again.`,
      };
    }
  };
}

/** The release this checkout compiled, as `pnpm dev` would install it. */
export async function readCompiledApplication(): Promise<unknown> {
  return readCompiledRelease(
    new URL('../../web/release/app.compiled', import.meta.url).pathname,
  ) as unknown;
}

/**
 * The composed runtime alone: no seed, no listener. `startComposedApplication`
 * serves it; the operations-agent terminal opens one against the database a
 * running `pnpm dev` already installed and seeded, because a confirmation grant
 * is signed by the mediation authority of the process that issues it.
 */
export async function openComposedApplicationRuntime(
  options: Pick<
    ComposedApplicationServerOptions,
    | 'compiledApplication'
    | 'databaseUrl'
    | 'confirmationGrantRows'
    | 'rollbackReleaseRoot'
    | 'tenantSlug'
    | 'documentDemoScanner'
    | 'migrationsDirectory'
    | 'outlookApp'
    | 'stagedScanner'
    | 'workflowScheduler'
    | 'formFill'
    | 'paymentServices'
  > & {
    /** Left out it stays unstated: a rule's read of a total fails closed. */
    readonly queryPolicyNarrowing?: 'none';
  },
): Promise<ComposedApplicationRuntime> {
  let compiledApplication: unknown;
  return createComposedApplicationRuntime({
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    ...(options.confirmationGrantRows
      ? { confirmationGrantRows: options.confirmationGrantRows }
      : {}),
    async loadCompiledApplication() {
      compiledApplication =
        options.compiledApplication ?? (await readCompiledApplication());
      return compiledApplication;
    },
    customization: {
      get acknowledgement() {
        return servedAcknowledgement(
          new URL('../../web/release/app.authored.json', import.meta.url)
            .pathname,
          'northstar.app:package.application',
          canonicalAuthoredProjection(
            parseNormalizedApplicationPackageJson(
              parseCompiledApplication(compiledApplication).application
                .normalizedDefinitionBytes,
            ),
          ),
        );
      },
      get firstPartyAuthored() {
        return canonicalAuthoredProjection(
          parseNormalizedApplicationPackageJson(
            parseCompiledApplication(compiledApplication).application
              .normalizedDefinitionBytes,
          ),
        ) as unknown as Record<string, unknown>;
      },
    },
    databaseUrl: options.databaseUrl,
    ...(options.formFill && { paperServices: options.formFill }),
    ...(options.outlookApp && { outlookApp: options.outlookApp }),
    ...(options.paymentServices && {
      paymentServices: options.paymentServices,
    }),
    documents: options.stagedScanner
      ? { stagedScanner: options.stagedScanner }
      : options.documentDemoScanner
        ? { demo: true }
        : {},
    inventoryScopeProvisioning: COMPOSED_APPLICATION_INVENTORY_SCOPE,
    localDemoIdentity: true,
    filePages: fileImportPages,
    ...(options.queryPolicyNarrowing && {
      queryPolicyNarrowing: options.queryPolicyNarrowing,
    }),
    ...(options.workflowScheduler
      ? { localDemoWorkflowApprovals: true as const }
      : {}),
    migrationsDirectory:
      options.migrationsDirectory ??
      new URL('../../../db/migrations/', import.meta.url).pathname,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
    ...(options.rollbackReleaseRoot !== undefined
      ? {
          releaseSelection: {
            kind: 'rollback' as const,
            targetReleaseRoot: options.rollbackReleaseRoot,
          },
        }
      : {}),
    tenantSlug: options.tenantSlug ?? 'local-composed-application',
  });
}

/**
 * The checked-in permission acknowledgement, narrowed to the permissions the
 * served first-party release declares. This is the release build's own rule
 * for every recorded revision (`narrowAcknowledgementToDeclared`, which only
 * removes entries): a permission bound after a release is not that release's,
 * so it is neither stale there nor unbound. It applies to whichever release is
 * served, with no branch on who handed it in. For the binary's own release it
 * is the identity (every acknowledged permission is declared there, or the
 * release build refuses), so production serving is unchanged; an earlier
 * release (a recorded base, an archived reader) gets its own census.
 */
function servedAcknowledgement(
  authoredPath: string,
  packageId: string,
  served: Readonly<Record<string, unknown>>,
) {
  return narrowAcknowledgementToDeclared(
    readUnboundPermissionAcknowledgementFor(authoredPath, packageId),
    new Set(
      (served.permissions as readonly { readonly permissionId: string }[]).map(
        (permission) => permission.permissionId,
      ),
    ),
  );
}

/** GATE-1: a drafted change with what was found in the set-up, as the same person
 * reads it on Customize. */
async function withSetUp<T extends { readonly status: string }>(
  draft: Promise<T>,
  service: Awaited<ReturnType<typeof openCustomizeService>>['service'],
  actor: Parameters<typeof service.setupFindings>[1],
) {
  const outcome = await draft;
  const setup =
    outcome.status === 'drafted' && 'patchId' in outcome
      ? await service.setupFindings(String(outcome.patchId), actor)
      : null;
  return setup ? { ...outcome, setup } : outcome;
}

/** Tenant customization over the database the composed runtime serves. */
export async function openCustomizeService(
  options: Pick<
    ComposedApplicationServerOptions,
    | 'compiledApplication'
    | 'databaseUrl'
    | 'tenantSlug'
    | 'draftingProvider'
    | 'migrationsDirectory'
    | 'starters'
  > & {
    /** Test seam for the isolated author check. No request supplies it. */
    readonly reviewLiveRights?: true;
    /** CHAT-BLOCK-1: which sources this server's pages show by their form. */
    readonly servesForm?: Parameters<
      typeof openCustomizationService
    >[0]['servesForm'];
    /**
     * The isolated compile's wall-clock bound. The live eval raises it on a
     * loaded host so a slow machine is not scored as a failed draft; the app
     * keeps the sandbox default.
     */
    readonly sandboxWallClockMilliseconds?: number;
    /** Test seam: replaces the isolated child's launch (SANDBOXED-LOGIC-1). */
    readonly sandboxLaunch?: NonNullable<
      Parameters<typeof openCustomizationService>[0]['sandbox']
    >['launch'];
    /**
     * The release-activation kernel Customize swaps through; tests inject one
     * on a pool of their choosing (WRITE-FENCE-1: a REPEATABLE READ default).
     */
    readonly activationKernel?: Parameters<
      typeof openCustomizationService
    >[0]['activationKernel'];
    /** STOP-1: a test alone gives its own; else the switch decides. */
    readonly setUpStop?: Parameters<
      typeof openCustomizationService
    >[0]['setUpStop'];
    readonly smallFixes?: boolean;
  },
) {
  const authoredPath = new URL(
    '../../web/release/app.authored.json',
    import.meta.url,
  ).pathname;
  const firstPartyAuthored = options.compiledApplication
    ? (canonicalAuthoredProjection(
        parseNormalizedApplicationPackageJson(
          parseCompiledApplication(options.compiledApplication).application
            .normalizedDefinitionBytes,
        ),
      ) as unknown as Record<string, unknown>)
    : (JSON.parse(await readFile(authoredPath, 'utf8')) as Record<
        string,
        unknown
      >);
  return openCustomizationService({
    ...(options.reviewLiveRights && { reviewLiveRights: true as const }),
    ...(options.servesForm && { servesForm: options.servesForm }),
    acknowledgement: servedAcknowledgement(
      authoredPath,
      String((firstPartyAuthored.package as Record<string, unknown>).packageId),
      firstPartyAuthored,
    ),
    ...(options.sandboxWallClockMilliseconds || options.sandboxLaunch
      ? {
          sandbox: {
            ...(options.sandboxWallClockMilliseconds && {
              wallClockLimitMilliseconds: options.sandboxWallClockMilliseconds,
            }),
            ...(options.sandboxLaunch && { launch: options.sandboxLaunch }),
          },
        }
      : {}),
    ...(options.activationKernel
      ? { activationKernel: options.activationKernel }
      : {}),
    ...(options.setUpStop !== undefined && { setUpStop: options.setUpStop }),
    ...(options.smallFixes && { smallFixes: true }),
    capabilityOperationExecutorFactories: CAPABILITY_EXECUTOR_FACTORIES,
    compiledApplication:
      options.compiledApplication ??
      (readCompiledRelease(
        new URL('../../web/release/app.compiled', import.meta.url).pathname,
      ) as unknown),
    databaseUrl: options.databaseUrl,
    draftingModel: () => configuredDraftingModel(options.draftingProvider),
    firstPartyAuthored,
    localDemoIdentity: true,
    // STARTER-2: the ready-made companies, as data shipped with the release.
    starters:
      options.starters ??
      (JSON.parse(
        await readFile(
          new URL('../../web/release/starters.json', import.meta.url),
          'utf8',
        ),
      ) as readonly StarterDefinition[]),
    migrationsDirectory:
      options.migrationsDirectory ??
      new URL('../../../db/migrations/', import.meta.url).pathname,
    providerErrorMappings: INVENTORY_PROVIDER_ERROR_MAPPINGS,
    writeInvariants: INVENTORY_WRITE_INVARIANTS,
    tenantSlug: options.tenantSlug ?? 'local-composed-application',
  });
}

/**
 * The operations agent's provider adapter drafts customizations too (slice 4).
 * It passes tool definitions to the provider unchanged; only its tool-name
 * type is narrowed to the agent's five, so the drafting tool is handed through.
 */
async function configuredDraftingModel(
  provider: ComposedApplicationServerOptions['draftingProvider'],
) {
  return draftingModelFrom(
    provider
      ? await provider()
      : anthropicModel({
          effort: 'medium',
          key: await loadModelKey('anthropic'),
          maxTokens: 8_000,
          modelId:
            process.env.NORTH_STAR_CUSTOMIZE_MODEL ?? DEFAULT_ANTHROPIC_MODEL,
        }),
  );
}

function draftingModelFrom(
  provider: ModelAdapter,
): NonNullable<
  Awaited<ReturnType<NonNullable<CustomizationServiceOptions['draftingModel']>>>
> {
  // A draft the panel asked for is metered against its conversation (X13).
  const adapter = budgetedDraftingModel(provider);
  return {
    modelId: adapter.modelId,
    next: (request) =>
      adapter.next(request as unknown as Parameters<ModelAdapter['next']>[0]),
  };
}

async function seedComposedApplication(
  runtime: ComposedApplicationRuntime,
  profile: ComposedApplicationSeedProfile,
): Promise<readonly ComposedApplicationSeedReceipt[]> {
  return runtime.entry.run(
    { headers: { authorization: 'local-demo-seed' } },
    async (view) => {
      const receipts: ComposedApplicationSeedReceipt[] = [];
      for (const seed of composedApplicationSeed(profile)) {
        const result = await runtime.operationGateway.invoke(
          view,
          {
            confirmationGrant: null,
            idempotencyKey: seed.idempotencyKey,
            input: {
              recordId: seed.recordId,
              values: seed.values,
              ...(seed.relations ? { relations: seed.relations } : {}),
            },
            operationId: seed.operationId,
            schemaVersion: 'northstar.semantic-operation-request/v1',
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        );
        if (
          result.outcome !== 'succeeded' ||
          !result.readBack ||
          !result.trust
        ) {
          throw new Error(`demo seed operation failed: ${seed.operationId}`);
        }
        receipts.push(
          Object.freeze({
            operationId: seed.operationId,
            recordId: result.readBack.recordId,
            trust: result.trust,
          }),
        );
      }
      // The distributor profile names its company (LOOK-1 round 2): one
      // update of the provisioned default company at its first revision,
      // replayed by its key when the server restarts on the same database.
      // Never fatal: a company someone renamed since keeps its name, and the
      // server still starts.
      if (profile === 'distributor') {
        await runtime.operationGateway.invoke(
          view,
          {
            confirmationGrant: null,
            idempotencyKey: '72000000-0000-4000-8000-000000009999',
            input: {
              recordId: COMPOSED_APPLICATION_INVENTORY_SCOPE.legalEntityId,
              expectedRevision: 1,
              patch: {
                'northstar.app:field.legal_entity_name':
                  DISTRIBUTOR_COMPANY_NAME,
              },
            },
            operationId: 'northstar.app:operation.legal_entity_update',
            schemaVersion: 'northstar.semantic-operation-request/v1',
          },
          runtime.operationMediation.issueInvocation(view, 'UI'),
        );
      }
      return Object.freeze(receipts);
    },
  );
}
