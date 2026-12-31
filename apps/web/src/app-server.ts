import { heldByFormerCopy } from '../../../packages/runtime/src/agreed-prices.js';
import { TIME_SOURCES } from '../../../packages/canonical-model/src/time-source.js';
import { STEP_FILE, STEP_FILE_BYTES } from './step-button.js';
import {
  APPROVAL_SOURCES,
  APPROVALS_UNTOLD,
} from '../../../packages/canonical-model/src/approval-source.js';
import {
  APPROVAL_OUTCOMES,
  approvalLabel,
  changeRefusal,
} from '../../../packages/runtime/src/approval-card.js';
import {
  approvalFormOffered,
  waitsForReader,
  type RecordApprovalRequest,
} from '../../../packages/runtime/src/record-approvals.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { companyCodeRefused } from '../../../packages/canonical-model/src/company-code.js';
import {
  answerFrame,
  asksFromOurFrame,
  DRAWING,
  DRAWING_DRAFT,
} from './drawings.js';
import {
  isStaffFieldType,
  isStaffLineValueType,
  isStaffLineFormat,
  isStaffStockPlan,
  takesStaffStock,
  isStaffStockReceipt,
  type StaffLineColumn,
  type StaffLineReference,
  type StaffInvoiceReceipt,
} from '../../../packages/canonical-model/src/record-members.js';
import { comparisonOfKey } from '../../../packages/canonical-model/src/receipt-comparison.js';
import { PAID_AHEAD_ROLES } from '../../../packages/canonical-model/src/recognition.js';
import {
  STOCK_NUMBER_ITEM_PARAMETER,
  STOCK_NUMBER_PARAMETER,
} from './stock-number-page.js';
import { MAX_BOOKING_BACKDATE_DAYS } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  CanonicalIdSchema,
  mapCentre,
  RoleChoicesSchema,
} from '@north-star/canonical-model';
import {
  previewApproval,
  STAFF_APPROVAL_CONTROLS,
} from './staff-approval-screen.js';
import {
  createFormFillRoute,
  withFormFillOffer,
  type FormFillEndpoint,
  type FormFillEndpointOptions,
} from './form-fill.js';
import {
  type MapFrameDocument,
  type mapDisplayOrigins,
} from './map-display-origins.js';
export { mapDisplayOrigins } from './map-display-origins.js';
export type { MapFrameDocument } from './map-display-origins.js';
import { addressSettings } from './address-settings.js';
import { offerPlaces } from './address-context.js';
import { createServer } from 'node:http';
import {
  brotliCompressSync,
  constants as zlibConstants,
  gzipSync,
} from 'node:zlib';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';

import {
  AuthenticationRequiredError,
  UntrustedIdentityInputError,
} from '@north-star/runtime/request-context';
import { RequestRuntimeViewRefusalError } from '@north-star/runtime/request-runtime-view';
import { trustedContextForRequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import {
  cameBackPage,
  returnShown,
  withLandingNotice,
  openAccountsCompanies,
  withMergedNotice,
  withTaskCookieToken,
  withTimeClockIndicator,
} from './surface-runtime.js';
import {
  MENU_OF_HEADER,
  menuCountMemory,
  menuSession,
  menuTurns,
  pressBegins,
  pressOfDoor,
  sessionNow,
} from './menu-count.js';
import { MY_RESULT_PARAMETER } from './my-result.js';
import { OPEN_ACCOUNTS_PARAMETER } from './open-accounts.js';
import {
  LOT_EXPIRY_PARAMETER,
  PICK_LIST_PARAMETER,
  pickChoiceFor,
} from './daily-stock.js';
import {
  asksInOurFrame,
  awayFromFrame,
  drawAs,
  drawnAs,
  frameSources,
  inOurFrame,
} from './own-page.js';
import { OWN_FRAME_CSP_HASH, OWN_PAGE_CSP_HASH } from './own-page-client.js';
import { OUTSIDE_PARAMETER } from './outside-page.js';
import { TAX_REPORT_PARAMETER } from './tax-report.js';
import { TAX_PARAMETER } from './tax-settings.js';
import type {
  AuthenticatedRequestRuntimeEntryAdapter,
  RequestRuntimeView,
} from '@north-star/runtime/request-runtime-view';
import { SURFACE_CLIENT_CSP_HASH, withPageScript } from './surface-client.js';
import {
  CAMERA_HEADERS,
  CAMERA_PATH,
  cameraPage,
  NO_CAMERA,
} from './scan-camera.js';
import { cameraReads } from '../../../packages/canonical-model/src/record-codes.js';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { CompiledCustomization } from '../../../packages/customization/src/candidate.js';
import {
  openRoleGuide,
  type GuideAudience,
  type GuideTask,
} from '../../../packages/customization/src/learn-guide.js';
import { ROLE_GUIDE_HREF } from './role-guide.js';
import {
  GUIDE_TOUR_CSP_HASH,
  GUIDE_TOUR_PARAMETER,
  guideTourCookie,
  guideTourDestination,
  parseGuideTourCookie,
  parseGuideTourValue,
  safeReturnPath,
  withGuideTourBanner,
} from './guide-tour.js';
import { DEFAULT_SIDE_PLACE } from '../../../packages/canonical-model/src/side-place-defaults.js';
import {
  doorNamed,
  listeningForSide,
  servedBy,
  toldSide,
  withSidePlace,
  type LiveDoor,
} from './side-place.js';
import { LIVE_PARTS_CSP_HASH } from './live-parts-client.js';
import { withLiveParts } from './live-parts.js';
import { SIDE_PARTS_CSP_HASH } from './side-parts-client.js';
import { createLiveDoor, type LiveDoorOptions } from './live-door.js';
import { DESIGN_CONTROLS, staffDesignChoice } from './staff-design-screen.js';
import { staticAsset, type StaticAsset } from './surface-assets.js';
import type { StaffTransport } from './staff-names-screen.js';
import type { DocumentGateway } from '../../../packages/runtime/src/document-gateway.js';
import { CSRF_REQUEST_HEADER, mountDocumentHttp } from './document-http.js';

import { MAXIMUM_LIFECYCLE_STATES } from '../../../packages/canonical-model/src/line-rows.js';
import { PLANNED_STAGE_LABELS } from '../../../packages/customization/src/bill-stage-words.js';
import {
  renderCustomizeScreen,
  withPickChoice,
  renderCustomizeUnavailable,
  renderStaffActivationSettings,
  renderStockTrackingSettings,
  renderStaffNames,
  renderStaffReviewWithdrawn,
  type CustomizeScreenService,
  type QueryTrial,
  type RuleTrial,
} from './customize-screen.js';

import {
  FRAGMENT_REQUEST_HEADER,
  renderAppBeingUpdated,
  sentFrom,
  renderApplicationDiagnostic,
  loadStaffNames,
  renderSurfaceRuntime,
  renderTaxReport,
  renderDailyStock,
  renderOutsidePreview,
  renderTaxSettings,
  loadShellMenu,
  loadSidePanel,
  MENU_COUNTS_PARAMETER,
  menuStandsIn,
  readMenuCounts,
  renderMyResult,
  renderOpenAccounts,
  renderStockNumberPage,
  renderListAddress,
  renderGuideTourBanner,
  renderRoleGuidePage,
  withLocalDemoIdentity,
  withStaffSession,
  drawingDraftAddress,
  renderSurfaceRuntimeWithData,
  mapFragment,
  isRecordImportSurface,
  renderFileImport,
  submitSurfaceRuntimeFragment,
  submitSurfaceRuntimeIntent,
  SURFACE_STYLESHEET,
  taskRecoveryNotice,
  resolveFormFillTarget,
  type ProposedDocument,
  type SurfaceRuntimeGateways,
  type SurfaceRuntimeResponse,
} from './surface-runtime.js';

/**
 * Dev and test only (SPEED-1): each request handled inside a fresh work meter,
 * whose counts the response carries as `Server-Timing`. Composed by the local
 * composition root; absent, nothing is measured and no header is sent.
 */
export interface RequestWorkProbe {
  measure<T>(handle: (serverTiming: () => string) => Promise<T>): Promise<T>;
}

export interface SurfaceRuntimeServerOptions {
  readonly mapDisplay?: ReturnType<typeof mapDisplayOrigins>;
  /** Browser map frame documents by the name a provider descriptor declares. */
  readonly mapFrames?: Readonly<Record<string, MapFrameDocument>>;
  /**
   * SPEED-1: a page read (a GET, or a task's step) runs all its reads in one
   * read snapshot, ended by `finishReads` or when the page is assembled; a
   * policy change while it was held discards the page. Absent, each read is
   * a transaction of its own.
   */
  readonly readSnapshot?: <T>(
    work: (finishReads: () => Promise<void>) => Promise<T>,
    options?: { readonly retry?: boolean },
  ) => Promise<T>;
  readonly requestWork?: RequestWorkProbe;
  /**
   * GO-LIVE-WAIT-1: told every error that leaves a person without their page;
   * it logs the real reason and answers true only when a go-live caused it.
   * Absent, or when it cannot tell, the page keeps its own words.
   */
  readonly pageFailed?: (failed: {
    readonly error: unknown;
    readonly where: string;
    readonly fence: number | null;
  }) => Promise<boolean>;
  /** How long opening a page keeps trying while a go-live is the cause. */
  readonly goLivePatienceMs?: number;
  readonly selectedDemoActor?: (
    cookie: string | undefined,
  ) => 'buyer' | 'manager';
  readonly staffTransport?: (
    request: IncomingMessage,
    response: ServerResponse,
  ) => Promise<StaffTransport | null>;
  /** CHAT-BLOCK-1: the doors to what is live. A part of a page and the place at
   * the side show what one of these serves; absent, there is neither. */
  readonly live?: readonly LiveDoor[];
  /** FILL-FROM-FILE-2: absent, no form draws the button. */
  readonly formFill?: FormFillEndpoint;
  readonly documents?: DocumentGateway;
  /** LEARN-1 S1: the role guide's inputs; absent, `/?guide` is not served. */
  readonly roleGuide?: RoleGuideSource;
}

/** The role guide's inputs for the release a request pinned (LEARN-1 S1). */
export type RoleGuideSource = (
  actor: TrustedRequestContext,
  releaseId: string,
) => Promise<{
  readonly release: CompiledCustomization;
  readonly predecessor: CompiledCustomization | null;
  readonly audience: GuideAudience;
}>;

/**
 * LEARN-1 S2 review item 8: the tour route's own C2 decisions, by (tenant,
 * environment, principal, release, role, task). Written only after
 * `openRoleGuide` let that principal read that role's guide on that release,
 * so a toured page finds its task here with no database work of its own. A
 * cookie naming anything else finds nothing and takes the full path below.
 */
export interface GuideTourMemory {
  readonly tasks: Map<string, GuideTask>;
}

const GUIDE_TOUR_MEMORY_LIMIT = 512;

function tourMemoryKey(
  view: RequestRuntimeView,
  state: { readonly roleKey: string; readonly taskId: string },
): string {
  const context = trustedContextForRequestRuntimeView(view);
  return [
    context.tenantId,
    context.environmentId,
    context.principalId,
    view.release.releaseId,
    state.roleKey,
    state.taskId,
  ].join('\u0000');
}

function rememberTourTask(
  memory: GuideTourMemory,
  key: string,
  task: GuideTask,
): void {
  memory.tasks.delete(key);
  memory.tasks.set(key, task);
  while (memory.tasks.size > GUIDE_TOUR_MEMORY_LIMIT)
    memory.tasks.delete(memory.tasks.keys().next().value!);
}

/**
 * LEARN-1 S2: the page with the current tour step's banner, when the person
 * has a tour on and may still read that role's guide; otherwise unchanged.
 * `view` is the page's own request view: the remembered decision for it
 * costs nothing; only without one is the guide decided again (C2).
 */
async function withTourOnPage<T extends SurfaceRuntimeResponse>(
  entry: AuthenticatedRequestRuntimeEntryAdapter,
  request: IncomingMessage,
  roleGuide: RoleGuideSource,
  page: T,
  memory: GuideTourMemory,
  view: RequestRuntimeView | undefined,
): Promise<T> {
  const state = parseGuideTourCookie(request.headers.cookie);
  if (!state) return page;
  const remembered = view && memory.tasks.get(tourMemoryKey(view, state));
  const task =
    remembered ??
    (await entry.run({ headers: request.headers }, async (fresh) => {
      const outcome = openRoleGuide({
        ...(await roleGuide(
          trustedContextForRequestRuntimeView(fresh),
          fresh.release.releaseId,
        )),
        roleKey: state.roleKey,
      });
      const found =
        outcome.kind === 'guide'
          ? outcome.guide.document.tasks.find(
              (candidate) => candidate.taskId === state.taskId,
            )
          : undefined;
      if (found) rememberTourTask(memory, tourMemoryKey(fresh, state), found);
      return found;
    }));
  if (!task || state.step >= task.steps.length) return page;
  return withGuideTourBanner(
    page,
    renderGuideTourBanner(task, state, request.url ?? '/'),
  );
}

/** Each measured response's `Server-Timing` value, read as it is written. */
const serverTimings = new WeakMap<ServerResponse, () => string>();

/**
 * CODE-READ-1: a query that is still being written, answered for the person at
 * the form in their main company, by the ordinary run. Nothing keeps the rows.
 */
const queryTrial =
  (
    view: RequestRuntimeView,
    gateways: SurfaceRuntimeGateways,
    queries: NonNullable<SurfaceRuntimeGateways['companyQueries']>,
  ): QueryTrial =>
  async (block) => {
    const asked = await queries(view);
    const plan = asked.planned(block);
    const companies = await openAccountsCompanies(view, gateways.queryGateway);
    const at = companies.find(({ main }) => main) ?? companies[0];
    return {
      company: at?.label ?? '',
      answer: at
        ? await asked.ask({ plan, company: at.recordId })
        : companyCodeRefused('notShown'),
    };
  };

/** BANK-RULES-1: the same for a rule for rows nobody agreed to yet. */
const ruleTrial =
  (
    view: RequestRuntimeView,
    gateways: SurfaceRuntimeGateways,
    { tries, looked }: NonNullable<SurfaceRuntimeGateways['ruleTrial']>,
  ): RuleTrial =>
  async (rules) => {
    // A rule holds in every company, so each this person opens is shown, the main
    // one first.
    const companies = [
      ...(await openAccountsCompanies(view, gateways.queryGateway)),
    ].sort((a, b) => Number(b.main) - Number(a.main));
    const shown = [];
    const looks = [];
    for (const { label, recordId } of companies.slice(0, RULE_COMPANIES)) {
      const tried = await tries(view, recordId, rules);
      shown.push({ company: label, tried });
      for (const { whole } of tried)
        if (whole) looks.push({ company: recordId, rule: whole });
    }
    // Only now all of the page is there.
    await looked(view, looks);
    return {
      shown,
      left: companies.slice(RULE_COMPANIES).map(({ label }) => label),
    };
  };
/** So many companies on one page; the others are named. */
const RULE_COMPANIES = 12;

/** HTTP composition owns transport only; the issued view owns definition. */
export function createSurfaceRuntimeServer(
  entry: AuthenticatedRequestRuntimeEntryAdapter,
  gateways?: SurfaceRuntimeGateways,
  demoActors?: readonly { key: 'buyer' | 'manager'; label: string }[] | null,
  /**
   * The Customize screen at `/?customize`; absent, the page is not served.
   * SIGNIN-PAGE-1: null for a signed-in person who may not author changes.
   */
  customize?: (
    view: RequestRuntimeView,
  ) => Promise<CustomizeScreenService | null>,
  options: SurfaceRuntimeServerOptions = {},
): Server {
  const offersList: SurfaceRuntimeGateways['offersList'] = async (
    view,
    sourceId,
  ) => {
    const service = await customize?.(view);
    const targets = await service?.targets(
      trustedContextForRequestRuntimeView(view),
    );
    return (targets?.lists ?? []).some(
      ({ surfaceId, ofSource }) =>
        surfaceId === sourceId &&
        ofSource?.isNew === true &&
        ofSource.ready !== undefined,
    );
  };
  const draftsChange: SurfaceRuntimeGateways['draftsChange'] = async (
    view,
    kind,
  ) => {
    const service = await customize?.(view);
    return (
      !!service && (!service.review || service.review.kinds.includes(kind))
    );
  };
  const tourMemory: GuideTourMemory = { tasks: new Map() };
  const documents =
    options.documents &&
    mountDocumentHttp(
      entry,
      options.documents,
      undefined,
      gateways?.receiptRootKids,
    );
  const origins = options.mapDisplay;
  const frames = options.mapFrames ?? {};
  return createServer((request, response) => {
    // SCAN-1: the camera is for the one page that scans (`scan-camera.ts`).
    response.setHeader('permissions-policy', NO_CAMERA);
    if (origins && request.headers.host === origins.maps.host) {
      const name = /^\/basemap\/([a-z0-9-]{1,64})$/u.exec(
        request.url ?? '',
      )?.[1];
      const frame = name && Object.hasOwn(frames, name) && frames[name];
      if (
        frame &&
        request.method === 'GET' &&
        request.headers['sec-fetch-dest'] === 'iframe'
      ) {
        response.writeHead(200, {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'referrer-policy': 'origin',
          'content-security-policy': frame.csp(origins.app),
        });
        response.end(frame.document(origins.app));
      } else {
        response.writeHead(404);
        response.end();
      }
      return;
    }
    htmlEncodings.set(response, acceptedEncoding(request));
    const handle = async () => {
      const fill = gateways ? options.formFill : undefined;
      const fills = (url: URL) =>
        fill && url.pathname === '/' && url.searchParams.has('formFill')
          ? fill
          : undefined;
      if (options.staffTransport) {
        try {
          const transport = await options.staffTransport(request, response);
          if (!transport) return;
          const url = new URL(request.url ?? '/', 'https://staff.invalid');
          const forbidden = (key: string) =>
            /^(?:localDemoActAs|principal[_-]?id|tenant[_-]?id|environment[_-]?id)$/iu.test(
              key,
            );
          if ([...url.searchParams.keys()].some(forbidden)) throw new Error();
          if (
            request.method === 'POST' &&
            ((documents && url.pathname === '/documents') ||
              fills(url) ||
              // SIGNIN-KEY-1: the chat's JSON, on this one route only.
              (gateways &&
                url.pathname === '/' &&
                doorNamed(options.live, url) &&
                (request.headers['content-type'] ?? '').startsWith(
                  'application/json',
                )))
          ) {
            if (request.headers[CSRF_REQUEST_HEADER] !== transport.csrf)
              throw new Error();
          } else if (request.method === 'POST') {
            const importUpload = await acceptsImportMultipart(
              request,
              entry,
              gateways,
              url,
            );
            if (
              !importUpload &&
              !(request.headers['content-type'] ?? '').startsWith(
                'application/x-www-form-urlencoded',
              )
            )
              throw new Error();
            const form = await readFormSubmission(
              request,
              importUpload,
              gateways?.fileImport && url.searchParams.has('importFile')
                ? FILE_IMPORT_FORM_BYTES
                : undefined,
            );
            if (
              (request.headers['x-erp-csrf'] ?? form._csrf) !==
                transport.csrf ||
              Object.keys(form).some(forbidden)
            )
              throw new Error();
            const clean = { ...form };
            delete clean._csrf;
            staffForms.set(request, clean);
          }
          staffResponses.set(response, transport);
        } catch {
          response.statusCode = 403;
          response.end();
          return;
        }
      }
      // MENU-COUNT-1: whatever this person presses, the numbers of their menu
      // are asked anew: those from before it, and those counted beside it.
      const session = signInOf(request, response);
      menuSession.enterWith(session);
      const url = new URL(request.url ?? '/', 'http://surface-runtime.local');
      const asks =
        url.pathname === '/' ? doorNamed(options.live, url) : undefined;
      const pressed =
        request.method === 'GET'
          ? 'none'
          : gateways && asks
            ? pressOfDoor(url.searchParams.get(asks.name))
            : 'press';
      if (pressed !== 'none') {
        const ended = pressBegins(session, pressed);
        for (const done of ['finish', 'close']) response.once(done, ended);
      }
      const reading = fills(url);
      if (reading)
        return reading.handle(
          request,
          response,
          url,
          sameOriginRequest(request),
        );
      const page = () =>
        listeningForSide(() =>
          handleRequest(
            entry,
            gateways && { ...gateways, offersList, draftsChange },
            request,
            response,
            demoActors,
            customize,
            options.readSnapshot,
            gateways ? options.live : undefined,
            documents,
            options.selectedDemoActor,
            origins,
            frames,
            options.roleGuide,
            tourMemory,
            options.pageFailed,
            options.goLivePatienceMs,
          ),
        );
      // FILL-FROM-FILE-2: forms draw the button only when this request is
      // served beside the composed fill route.
      const answer = () =>
        fill ? withFormFillOffer(page, fill.here, fill.lines) : page();
      // PAGES-1: the record beside a company's own page asks in a frame of ours.
      // A drawing's frame is answered by a rule of its own.
      return gateways &&
        asksInOurFrame(request.headers) &&
        url.searchParams.get(DRAWING) !== 'frame'
        ? drawAs('frame', answer)
        : answer();
    };
    const probe = options.requestWork;
    void (probe
      ? probe.measure((serverTiming) => {
          serverTimings.set(response, serverTiming);
          return handle();
        })
      : handle());
  });
}

async function handleRequest(
  entry: AuthenticatedRequestRuntimeEntryAdapter,
  composed: SurfaceRuntimeGateways | undefined,
  request: IncomingMessage,
  response: ServerResponse,
  demoActors?: readonly { key: 'buyer' | 'manager'; label: string }[] | null,
  customize?: (
    view: RequestRuntimeView,
  ) => Promise<CustomizeScreenService | null>,
  readSnapshot?: SurfaceRuntimeServerOptions['readSnapshot'],
  live?: readonly LiveDoor[],
  documents?: ReturnType<typeof mountDocumentHttp>,
  selectedDemoActor?: (cookie: string | undefined) => 'buyer' | 'manager',
  origins?: ReturnType<typeof mapDisplayOrigins>,
  frames: Readonly<Record<string, MapFrameDocument>> = {},
  roleGuide?: RoleGuideSource,
  tourMemory: GuideTourMemory = { tasks: new Map() },
  pageFailed?: SurfaceRuntimeServerOptions['pageFailed'],
  goLivePatienceMs = 8_000,
): Promise<void> {
  // CHAT-BLOCK-1: what is live for this person, asked once and only by a page
  // that shows such a part or has the place at the side.
  let liveHere: Promise<readonly LiveDoor[]> | undefined;
  const doorsHere = async () => {
    const doors: LiveDoor[] = [];
    for (const one of live ?? [])
      if (!one.offered || (await one.offered(request.headers.cookie)))
        doors.push(one);
    return doors;
  };
  const here = () => (liveHere ??= doorsHere());
  /** For the parts of the page itself. */
  const served = async () => servedOnPages(await here());
  const gateways =
    // Not in a frame: the record beside a page has no script of such parts, and
    // the whole window shows them.
    composed && live?.length && drawnAs() !== 'frame'
      ? { ...composed, live: served }
      : composed;
  response.setHeader('cache-control', 'no-store');
  response.setHeader(
    'content-security-policy',
    // `connect-src 'self'` admits only the owned script's same-origin fragment
    // POSTs (ADR-0036 behaviour 7); script, style and form rules are unchanged.
    `default-src 'none'; script-src '${SURFACE_CLIENT_CSP_HASH}'${live?.length ? ` '${LIVE_PARTS_CSP_HASH}'` : ''}${roleGuide ? ` '${GUIDE_TOUR_CSP_HASH}'` : ''}; style-src 'self'; font-src 'self'; img-src 'self' data:; connect-src ${gateways ? "'self'" : "'none'"}; base-uri 'none'; form-action ${gateways ? "'self'" : "'none'"}; frame-ancestors 'none'`,
  );
  response.setHeader('x-content-type-options', 'nosniff');
  // PAGES-1: only a page asked for by a frame of our own site may stand in one,
  // and only our own site may hold it.
  const framed = drawnAs() === 'frame';
  if (framed) {
    response.setHeader(
      'content-security-policy',
      String(response.getHeader('content-security-policy'))
        .replace("frame-ancestors 'none'", "frame-ancestors 'self'")
        .replace('script-src ', `script-src '${OWN_FRAME_CSP_HASH}' `),
    );
    const asked = new URL(request.url ?? '/', 'http://surface-runtime.local');
    if (
      asked.pathname !== '/' ||
      !asked.searchParams.has('surface') ||
      WHOLE_WINDOW_ONLY.some((name) => asked.searchParams.has(name))
    ) {
      writeHtml(response, awayFromFrame(asked.pathname + asked.search));
      return;
    }
  }

  if (request.method !== 'GET' && (request.method !== 'POST' || !gateways)) {
    // One code had two sentences here, branching on whether gateways are
    // composed. That is the same defect ADR-0048 was ruled on, and the branch
    // is not a fact the user can act on: the accepted-method list belongs in an
    // `Allow` header, not in two copies of one message.
    writeHtml(
      response,
      renderApplicationDiagnostic(405, {
        code: 'METHOD_NOT_ALLOWED',
      }),
    );
    return;
  }

  /** With the place at the side, and what the parts of the page need. */
  const beside = async <T extends { statusCode: number; html: string }>(
    page: T,
    /** The pages of the platform itself have it without being asked. */
    ask = true,
  ): Promise<T> => {
    if (!live?.length) return page;
    const doors = ask ? await here() : live;
    const placed = withSidePlace(page, {
      place: DEFAULT_SIDE_PLACE,
      served: servedBy(doors),
      // Where doors serve the place alone, as behind the real sign-in, it is as
      // it comes: nobody arranges it there.
      ...(doors.some(({ sideOnly }) => !sideOnly) && { arranged: toldSide() }),
    });
    if (placed.html.includes(' data-side-asks='))
      response.setHeader(
        'content-security-policy',
        String(response.getHeader('content-security-policy')).replace(
          'script-src ',
          `script-src '${SIDE_PARTS_CSP_HASH}' `,
        ),
      );
    return placed.html.includes('data-live-holder=')
      ? { ...placed, html: withLiveParts(placed.html) }
      : placed;
  };

  const url = new URL(request.url ?? '/', 'http://surface-runtime.local');
  // GO-LIVE-WAIT-1: the release this request first saw; a page read again
  // under a newer one still began on this one.
  let firstFence: number | null = null;
  const seen = (view: RequestRuntimeView) => {
    firstFence ??= view.pointer.fence;
    return view;
  };
  // One failure is asked about, and logged, once.
  const asked = new Map<unknown, boolean>();
  const goLiveCaused = async (error: unknown, where: string) => {
    // Signed out, or an identity the request may not choose: a real refusal.
    if (
      error instanceof AuthenticationRequiredError ||
      error instanceof UntrustedIdentityInputError
    )
      return false;
    const known = asked.get(error);
    if (known !== undefined) return known;
    const updating =
      (await pageFailed?.({ error, where, fence: firstFence }).catch(
        () => false,
      )) === true;
    asked.set(error, updating);
    return updating;
  };
  // BATCH-254: when the policy or the release changes more than once around a
  // go-live, a page can meet it on both of the snapshot's two attempts. Opening
  // a page changes nothing: it is read again, each time whole and under the
  // policy then current, while a go-live is the cause and time is left.
  const readThroughGoLive = async <T>(read: () => Promise<T>): Promise<T> => {
    let until: number | undefined;
    for (;;)
      try {
        return await read();
      } catch (error) {
        until ??= Date.now() + goLivePatienceMs;
        if (
          request.method !== 'GET' ||
          Date.now() >= until ||
          response.destroyed ||
          !(await goLiveCaused(error, 'page'))
        )
          throw error;
        await new Promise((next) => setTimeout(next, 250));
      }
  };
  /** The form this request sent, once it is read. */
  let sent: Readonly<Record<string, string>> | null = null;
  const failedPage = async (
    error: unknown,
    where: string,
    otherwise: () => SurfaceRuntimeResponse,
  ): Promise<SurfaceRuntimeResponse> => {
    if (!(await goLiveCaused(error, where))) return otherwise();
    response.setHeader('retry-after', '5');
    return renderAppBeingUpdated(
      request.method === 'GET'
        ? url.pathname + url.search
        : sentFrom(policyChangedRedirect(url).location!, sent),
    );
  };
  // Preview, Save draft and Send for review share the staff Builder route.
  // Never dispatch these submissions as a task, operation or fragment.
  const form = staffForms.get(request);
  // OWNER-ACTIVATION-3: the owner's go-live setting, on its own page. A POST
  // carries exactly one control; the database refuses anyone but an owner.
  if (
    gateways?.activationSettings &&
    url.pathname === '/' &&
    url.searchParams.get('customize') === 'activation'
  ) {
    const change = form?.activationUpgrades;
    const posted = request.method === 'POST';
    if (
      posted &&
      (!form ||
        !sameOriginRequest(request) ||
        Object.keys(form).length !== 1 ||
        (change !== 'automatic' && change !== 'hold'))
    ) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const read = gateways.activationSettings;
    const result = await entry
      .run({ headers: request.headers }, async (view) => {
        const settings = await read(
          view,
          posted ? (change as 'automatic' | 'hold') : undefined,
        );
        if (!settings) throw new Error('Go-live settings unavailable.');
        return renderStaffActivationSettings(
          settings,
          SURFACE_STYLESHEET.href,
          posted,
        );
      })
      .catch((error: unknown) =>
        failedPage(error, 'go-live settings', () =>
          renderApplicationDiagnostic(403, {
            code: 'OPERATION_PERMISSION_DENIED',
          }),
        ),
      );
    writeHtml(response, result);
    return;
  }
  // LOT-SERIAL-2: the owner's switch for lot and serial numbers. A POST names
  // a company, and the second one its confirmation; the database refuses
  // anyone but the owner.
  if (
    gateways?.stockTracking &&
    url.pathname === '/' &&
    url.searchParams.get('customize') === 'stock-tracking'
  ) {
    const posted = request.method === 'POST';
    const company = form?.stockTrackingCompany;
    const confirmation = form?.stockTrackingConfirmation;
    if (
      posted &&
      (!form ||
        !sameOriginRequest(request) ||
        Object.keys(form).length !== (confirmation === undefined ? 1 : 2) ||
        typeof company !== 'string' ||
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(company))
    ) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const { settings } = gateways.stockTracking;
    const result = await entry
      .run({ headers: request.headers }, async (view) => {
        const read = await settings(
          view,
          company !== undefined && confirmation !== undefined
            ? { company, confirmation }
            : undefined,
        );
        return renderStockTrackingSettings(
          read,
          await loadStaffNames(
            view,
            gateways,
            'company',
            url.searchParams.get('search') ?? '',
          ),
          SURFACE_STYLESHEET.href,
          company ?? null,
          confirmation !== undefined && read.refusal === null,
        );
      })
      .catch((error: unknown) =>
        failedPage(error, 'lot and serial settings', () =>
          renderApplicationDiagnostic(403, {
            code: 'OPERATION_PERMISSION_DENIED',
          }),
        ),
      );
    writeHtml(response, result);
    return;
  }
  // STAFF-PICKERS-1: the contact or company a staff page asks for, by name.
  const names = url.searchParams.get('staff-names');
  if (gateways && names !== null && url.pathname === '/') {
    const staff = staffResponses.get(response);
    const result =
      staff?.sealNames &&
      request.method === 'GET' &&
      (names === 'contact' || names === 'company')
        ? await entry
            .run({ headers: request.headers }, async (view) =>
              renderStaffNames(
                await loadStaffNames(
                  view,
                  gateways,
                  names,
                  url.searchParams.get('search') ?? '',
                ),
                staff.identityOrigin,
                staff.sealNames!,
                SURFACE_STYLESHEET.href,
              ),
            )
            .catch(() =>
              renderApplicationDiagnostic(403, {
                code: 'OPERATION_PERMISSION_DENIED',
              }),
            )
        : renderApplicationDiagnostic(400, {
            code: 'UNTRUSTED_CONTEXT_REJECTED',
          });
    writeHtml(response, result);
    return;
  }
  // STAFF-APPROVAL-MERGE-1 (review M2): the status line's Withdraw button.
  // A POST carries exactly the one saved change; the session-bound database
  // function withdraws only the signed-in author's own undecided request.
  if (
    gateways?.withdrawReview &&
    url.pathname === '/' &&
    url.searchParams.get('customize') === 'withdraw-review'
  ) {
    const patch = form?.withdrawReview;
    if (
      request.method !== 'POST' ||
      !form ||
      !sameOriginRequest(request) ||
      Object.keys(form).length !== 1 ||
      typeof patch !== 'string' ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(patch)
    ) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const withdraw = gateways.withdrawReview;
    const result = await entry
      .run({ headers: request.headers }, async (view) =>
        renderStaffReviewWithdrawn(
          await withdraw(view, patch),
          SURFACE_STYLESHEET.href,
        ),
      )
      .catch((error: unknown) =>
        failedPage(error, 'withdraw a review', () =>
          renderApplicationDiagnostic(403, {
            code: 'OPERATION_PERMISSION_DENIED',
          }),
        ),
      );
    writeHtml(response, result);
    return;
  }
  // RENTAL-FORMS-1: the booked record and price rule forms carry their own
  // closed set of controls; one that is not exactly theirs is refused.
  if (form && Object.hasOwn(form, 'designKind')) {
    const design = staffDesignChoice(form);
    const { previewSave: save, previewReview: review } = form;
    if (
      !gateways?.fieldPreview ||
      !gateways.designDraft ||
      !readSnapshot ||
      url.pathname !== '/' ||
      request.headers[FRAGMENT_REQUEST_HEADER] !== undefined ||
      !sameOriginRequest(request) ||
      !design ||
      !/^[a-f0-9]{64}$/u.test(form.previewBase ?? '') ||
      (save !== undefined &&
        (review !== undefined || !/^[a-f0-9]{64}$/u.test(save))) ||
      (review !== undefined &&
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-f0-9]{64}$/u.test(
          review,
        )) ||
      !url.searchParams.get('surface') ||
      [...url.searchParams.keys()].some(
        (key) => url.searchParams.getAll(key).length !== 1,
      )
    ) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const preview = {
      base: form.previewBase!,
      label: form.previewLabel!,
      design,
      ...(save !== undefined && { save }),
      ...(review !== undefined && { review }),
    };
    const result = await readSnapshot(
      (finishReads) =>
        entry.run({ headers: request.headers }, (view) =>
          renderSurfaceRuntimeWithData(seen(view), url.href, gateways, null, {
            finishReads,
            preview,
          }),
        ),
      { retry: save === undefined && review === undefined },
    ).catch((error: unknown) =>
      failedPage(error, 'customize', () =>
        renderApplicationDiagnostic(403, {
          code: 'OPERATION_PERMISSION_DENIED',
        }),
      ),
    );
    writeHtml(response, result);
    return;
  }
  // AI-NEW-RECORD-1: "Describe it" on the Builder. The assistant's choices are
  // rendered as the form filled in, by the ordinary preview below in a snapshot
  // of its own, never as something that can be saved.
  if (form && Object.hasOwn(form, 'previewAsk')) {
    const words = form.previewAsk?.trim() ?? '';
    const base = form.previewBase ?? '';
    if (
      !gateways?.fieldPreview ||
      !readSnapshot ||
      url.pathname !== '/' ||
      request.headers[FRAGMENT_REQUEST_HEADER] !== undefined ||
      !sameOriginRequest(request) ||
      Object.keys(form).length !== 2 ||
      !words ||
      words.length > ASSISTANT_REQUEST_LIMIT ||
      !/^[a-f0-9]{64}$/u.test(base) ||
      !url.searchParams.get('surface') ||
      [...url.searchParams.keys()].some(
        (key) => url.searchParams.getAll(key).length !== 1,
      )
    ) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const page = (
      reads: Pick<
        NonNullable<Parameters<typeof renderSurfaceRuntimeWithData>[4]>,
        'ask' | 'preview'
      >,
      retry: boolean,
    ) =>
      readSnapshot(
        (finishReads) =>
          entry.run({ headers: request.headers }, (view) =>
            renderSurfaceRuntimeWithData(seen(view), url.href, gateways, null, {
              finishReads,
              ...reads,
            }),
          ),
        { retry },
      );
    let choices: ProposedDocument | undefined;
    const result = await page(
      {
        ask: {
          base,
          request: words,
          proposed: (proposal) => {
            choices = proposal;
          },
        },
      },
      // The model is asked once.
      false,
    )
      .then((answered) =>
        choices
          ? page(
              { preview: { base, ...choices, proposed: { request: words } } },
              true,
            )
          : answered,
      )
      .catch((error: unknown) =>
        failedPage(error, 'customize', () =>
          renderApplicationDiagnostic(403, {
            code: 'OPERATION_PERMISSION_DENIED',
          }),
        ),
      );
    writeHtml(response, result);
    return;
  }
  // IMPORT-FILE-1: the import page, before any other reader of a posted form.
  if (
    gateways?.fileImport &&
    url.pathname === '/' &&
    url.searchParams.has('importFile')
  ) {
    const posted = request.method === 'POST';
    // A signed-in host has read it with its token; the local demo reads it here.
    const sent =
      posted && sameOriginRequest(request)
        ? (form ??
          (await readFormSubmission(
            request,
            await acceptsImportMultipart(request, entry, gateways, url),
            FILE_IMPORT_FORM_BYTES,
          ).catch(() => null)))
        : null;
    if (posted && !sent) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const fileImport = gateways.fileImport;
    const result = await entry
      .run({ headers: request.headers }, (view) =>
        renderFileImport(
          view,
          url.href,
          fileImport,
          gateways.queryGateway,
          sent,
          gateways.readySets,
        ),
      )
      .catch((error: unknown) =>
        failedPage(error, 'import from a file', () =>
          renderApplicationDiagnostic(500, {
            code: 'REQUEST_RUNTIME_VIEW_UNAVAILABLE',
          }),
        ),
      );
    writeHtml(response, result);
    return;
  }
  if (
    form &&
    (Object.hasOwn(form, 'previewBase') ||
      Object.hasOwn(form, 'previewLabel') ||
      Object.hasOwn(form, 'previewType') ||
      lineControlNames.some((name) => Object.hasOwn(form, name)) ||
      Object.hasOwn(form, 'previewLines') ||
      Object.hasOwn(form, 'previewValue') ||
      Object.hasOwn(form, 'previewSave') ||
      Object.hasOwn(form, 'previewReview'))
  ) {
    const save = form.previewSave;
    const review = form.previewReview;
    // BUILDER-REFUND-SUBMIT-1: a saved refund is sent for review with its
    // own control, never previewReview, so the two review tokens never meet.
    const refundReview = form.previewRefundReview;
    // ROLE-PUBLISH-SIGNED-1: a saved role has its own review control too.
    const roleReview = form.previewRoleReview;
    // APPROVAL-FORM-2: and a saved approval of a move.
    const approvalReview = form.previewApprovalReview;
    const previewOnly =
      save === undefined &&
      review === undefined &&
      refundReview === undefined &&
      roleReview === undefined &&
      approvalReview === undefined;
    const fieldType = form.previewType ?? 'text';
    const extra = previewColumns(form, previewOnly);
    const charge = previewCharge(form);
    const chain = previewChain(form);
    const booking = previewBooking(form);
    const receipt = previewReceipt(form);
    const starter = previewStarter(form);
    const refund = previewRefund(form);
    const role = previewRole(form);
    const approval = previewApproval(form);
    const payable = previewPayable(form);
    const additions = previewAdditions(form, previewOnly);
    const stock = form.previewStock;
    const progressLabel = form.previewProgress?.trim();
    const progressRateLabel = form.previewProgressRate?.trim();
    const stockLimitLabel = form.previewStockLimit?.trim();
    const document =
      form.previewLines !== undefined && form.previewValue !== undefined
        ? {
            linesLabel: form.previewLines,
            valueLabel: form.previewValue,
            ...(progressLabel && { progressLabel }),
            ...(progressRateLabel && { progressRateLabel }),
            ...(form.previewProgressBaseUnit === 'yes' && {
              progressBaseUnit: true as const,
            }),
            ...(stockLimitLabel && { stockLimitLabel }),
            ...(form.previewEnteredUnits === 'yes' && {
              enteredUnits: true as const,
            }),
            ...(form.previewOpenApproval === 'yes' && {
              openApproval: true as const,
            }),
            // RETURN-PART-2: ticked before an action is chosen, it says nothing.
            ...(form.previewPartReturns === 'yes' &&
              (stock === 'take' ||
                stock === 'valued' ||
                takesStaffStock(stock)) && {
                partReturns: true as const,
              }),
            ...(form.previewRecordCost === 'yes' && {
              recordCost: true as const,
            }),
            ...(form.previewTimeEntries === 'yes' && {
              timeEntries: true as const,
            }),
            ...(extra?.invoice && { invoice: extra.invoice }),
            ...(extra?.columns.length && { columns: extra.columns }),
            ...(extra?.headerReference && {
              headerReference: extra.headerReference,
            }),
            ...(extra?.reference && { reference: extra.reference }),
            ...(stock === 'take' && { stock: true as const }),
            ...(stock === 'valued' && { stock: 'withCost' as const }),
            ...(isStaffStockPlan(stock) && { stock }),
          }
        : undefined;
    if (
      !gateways?.fieldPreview ||
      !readSnapshot ||
      url.pathname !== '/' ||
      request.headers[FRAGMENT_REQUEST_HEADER] !== undefined ||
      !sameOriginRequest(request) ||
      !isStaffLineValueType(fieldType) ||
      (!document && !isStaffFieldType(fieldType)) ||
      !extra ||
      charge === null ||
      chain === null ||
      booking === null ||
      payable === null ||
      additions === null ||
      (additions &&
        (charge ||
          booking ||
          chain ||
          receipt ||
          payable ||
          refund ||
          role ||
          document ||
          fieldType !== 'text')) ||
      receipt === null ||
      starter === null ||
      (starter &&
        (charge ||
          booking ||
          additions ||
          chain ||
          receipt ||
          payable ||
          refund ||
          role ||
          document ||
          form.previewType !== undefined)) ||
      refund === null ||
      role === null ||
      approval === null ||
      (approval &&
        (review !== undefined ||
          refundReview !== undefined ||
          roleReview !== undefined ||
          role ||
          charge ||
          chain ||
          receipt ||
          payable ||
          refund ||
          document ||
          fieldType !== 'text')) ||
      (approvalReview !== undefined &&
        (!approval ||
          save !== undefined ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-f0-9]{64}$/u.test(
            approvalReview,
          ))) ||
      (role && review !== undefined) ||
      (roleReview !== undefined &&
        (!role ||
          save !== undefined ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-f0-9]{64}$/u.test(
            roleReview,
          ))) ||
      (role &&
        (charge ||
          booking ||
          chain ||
          receipt ||
          payable ||
          refund ||
          document ||
          fieldType !== 'text' ||
          !form.previewLabel?.trim())) ||
      (refund && review !== undefined) ||
      (refundReview !== undefined &&
        (!refund ||
          save !== undefined ||
          !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-f0-9]{64}$/u.test(
            refundReview,
          ))) ||
      [charge, booking, chain, receipt, payable].filter(Boolean).length > 1 ||
      (refund && (charge || booking || chain || receipt || payable)) ||
      ((charge || booking || chain || receipt || payable || refund) &&
        (document || fieldType !== 'text' || !form.previewLabel?.trim())) ||
      ((extra.pairs > 0 || extra.invoiceFields) && !document) ||
      (form.previewStockLimit !== undefined &&
        (!document ||
          form.previewStockLimit.length > 80 ||
          (stockLimitLabel &&
            (fieldType !== 'exactDecimal' ||
              (stock !== 'demandAndTake' &&
                stock !== 'demandAndTakeWithCost'))) ||
          (!stockLimitLabel && !previewOnly))) ||
      (form.previewProgressBaseUnit !== undefined &&
        (form.previewProgressBaseUnit !== 'yes' || !progressLabel)) ||
      (form.previewEnteredUnits !== undefined &&
        (form.previewEnteredUnits !== 'yes' ||
          !document ||
          fieldType !== 'exactDecimal' ||
          !(
            stock === 'take' ||
            stock === 'valued' ||
            isStaffStockReceipt(stock)
          ))) ||
      // OWNER-REPAIR-1: ticked boxes of a new record with lines. The draft
      // provider refuses a box that does not fit the chosen stock action.
      [
        'previewOpenApproval',
        'previewPartReturns',
        'previewRecordCost',
        'previewTimeEntries',
        // SIGNIN-KEY-1: the assistant filled this form in; it decides nothing.
        'previewAssisted',
      ].some(
        (box) => form[box] !== undefined && (form[box] !== 'yes' || !document),
      ) ||
      (form.previewProgressRate !== undefined &&
        (!document ||
          form.previewProgressRate.length > 80 ||
          (progressRateLabel ? !progressLabel : !previewOnly))) ||
      (form.previewProgress !== undefined &&
        (!document ||
          form.previewProgress.length > 80 ||
          (progressLabel &&
            (fieldType !== 'exactDecimal' ||
              (stock !== 'supply' && stock !== 'demand'))) ||
          (!progressLabel && !previewOnly))) ||
      (isStaffStockReceipt(stock) &&
        (fieldType !== 'exactDecimal' || !document?.headerReference)) ||
      (stock !== undefined &&
        ((stock !== 'take' &&
          stock !== 'valued' &&
          !isStaffStockPlan(stock) &&
          !(stock === 'off' && previewOnly)) ||
          !document?.reference ||
          (fieldType !== 'number' && fieldType !== 'exactDecimal'))) ||
      Object.keys(form).length !==
        (previewOnly ? 2 : 3) +
          (form.previewType === undefined ? 0 : 1) +
          (document ? 2 : 0) +
          (stock === undefined ? 0 : 1) +
          (form.previewProgress === undefined ? 0 : 1) +
          (form.previewProgressRate === undefined ? 0 : 1) +
          (form.previewProgressBaseUnit === undefined ? 0 : 1) +
          (form.previewEnteredUnits === undefined ? 0 : 1) +
          (form.previewStockLimit === undefined ? 0 : 1) +
          (form.previewOpenApproval === undefined ? 0 : 1) +
          (form.previewPartReturns === undefined ? 0 : 1) +
          (form.previewRecordCost === undefined ? 0 : 1) +
          (form.previewTimeEntries === undefined ? 0 : 1) +
          (form.previewAssisted === undefined ? 0 : 1) +
          extra.invoiceFields +
          (charge ? (charge.product ? 3 : 2) : 0) +
          (form.chargePrefix === undefined ? 0 : 1) +
          (form.chargeComparison === undefined ? 0 : 1) +
          (chain ? 2 : 0) +
          (booking
            ? bookingControls.filter((key) => Object.hasOwn(form, key)).length
            : 0) +
          (receipt ? 3 : 0) +
          (form.previewCreditRole === undefined ? 0 : 1) +
          (form.previewReceiptGoesTo === undefined ? 0 : 1) +
          (starter
            ? 1 +
              (starter.second === undefined ? 0 : 1) +
              (starter.prefix === undefined ? 0 : 1)
            : 0) +
          (refund ? 3 : 0) +
          (form.previewRefundHeldFor === undefined ? 0 : 1) +
          (role ? (role.sharedNames ? 2 : 1) + (role.ticks ? 1 : 0) : 0) +
          STAFF_APPROVAL_CONTROLS.filter((name) => Object.hasOwn(form, name))
            .length +
          // An unticked box sends nothing.
          (payable
            ? payableControls.length - (payable.stockCosts ? 0 : 1)
            : 0) +
          additionControls.filter((name) => form[name] !== undefined).length +
          2 * extra.pairs ||
      (document &&
        (form.previewType === undefined ||
          document.linesLabel.length > 80 ||
          document.valueLabel.length > 80)) ||
      (review !== undefined &&
        !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.[a-f0-9]{64}$/u.test(
          review,
        )) ||
      (save !== undefined && !/^[a-f0-9]{64}$/u.test(save)) ||
      !form.previewBase ||
      !/^[a-f0-9]{64}$/u.test(form.previewBase) ||
      form.previewLabel === undefined ||
      form.previewLabel.length > 80 ||
      !url.searchParams.get('surface') ||
      [...url.searchParams.keys()].some(
        (key) => url.searchParams.getAll(key).length !== 1,
      )
    ) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    const preview = {
      base: form.previewBase,
      label: form.previewLabel,
      ...(document && { document }),
      ...(form.previewAssisted === 'yes' && { assisted: true as const }),
      ...(charge && { charge }),
      ...(chain && { chain }),
      ...(booking && { booking }),
      ...(receipt && { receipt }),
      ...(starter && { starter }),
      ...(refund && {
        refund: { ...refund, label: form.previewLabel.trim() },
      }),
      ...(refundReview !== undefined && { review: refundReview }),
      ...(role && { role }),
      ...(approval && { approval }),
      ...(approvalReview !== undefined && { review: approvalReview }),
      ...(roleReview !== undefined && { review: roleReview }),
      ...(payable && { payable }),
      ...(additions && { additions }),
      fieldType,
      ...(save !== undefined && { save }),
      ...(review !== undefined && { review }),
    };
    const result = await readSnapshot(
      (finishReads) =>
        entry.run({ headers: request.headers }, (view) =>
          renderSurfaceRuntimeWithData(seen(view), url.href, gateways, null, {
            finishReads,
            preview,
          }),
        ),
      { retry: previewOnly },
    ).catch((error: unknown) =>
      failedPage(error, 'customize', () =>
        renderApplicationDiagnostic(403, {
          code: 'OPERATION_PERMISSION_DENIED',
        }),
      ),
    );
    writeHtml(response, result);
    return;
  }
  if (
    gateways?.addresses &&
    demoActors &&
    url.pathname === '/' &&
    url.searchParams.get('customize') === 'address'
  ) {
    try {
      if (request.method === 'POST' && !sameOriginRequest(request))
        throw Error();
      const form =
        request.method === 'POST'
          ? await readFormSubmission(request)
          : undefined;
      const html = await entry.run({ headers: request.headers }, (view) =>
        addressSettings(
          view,
          gateways.addresses!,
          gateways.queryGateway,
          SURFACE_STYLESHEET.href,
          form,
        ),
      );
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end(html);
    } catch {
      response.writeHead(403);
      response.end('Company settings unavailable for this account.');
    }
    return;
  }
  const speculative = [
    request.headers['sec-purpose'],
    request.headers.purpose,
  ].some((purpose) => /prefetch|prerender/iu.test(String(purpose)));
  if (url.pathname === '/map/display') {
    try {
      if (
        speculative ||
        request.method !== 'POST' ||
        !origins ||
        request.headers.host !== origins.app.host ||
        request.headers.origin !== origins.app.origin ||
        !sameOriginRequest(request) ||
        !gateways?.addresses?.viewportDisplay
      )
        throw Error();
      const display = await entry.run({ headers: request.headers }, (view) =>
        gateways.addresses!.viewportDisplay!(
          view,
          url.searchParams.get('image') ?? '',
        ),
      );
      // The installed provider's descriptor names the frame document.
      if (!Object.hasOwn(frames, display.frame.document)) throw Error();
      const centre = mapCentre(display.viewport);
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          frame: new URL('/basemap/' + display.frame.document, origins.maps)
            .href,
          title: display.frame.title,
          camera: {
            key: display.browserKey,
            center: { lat: centre.latitude, lng: centre.longitude },
            zoom: display.viewport.zoom,
          },
        }),
      );
    } catch {
      response.writeHead(404);
      response.end();
    }
    return;
  }
  if (url.pathname === '/map/image') {
    if (
      request.method !== 'GET' ||
      !gateways?.addresses?.viewportImage ||
      speculative
    ) {
      response.writeHead(403);
      response.end();
      return;
    }
    try {
      const image = await entry.run({ headers: request.headers }, (view) =>
        gateways.addresses!.viewportImage!(
          view,
          url.searchParams.get('image') ?? '',
          url.searchParams.get('company') ?? '',
        ),
      );
      response.writeHead(200, {
        'content-type': 'image/png',
        'cache-control': 'private, no-store',
      });
      response.end(image);
    } catch {
      response.writeHead(404);
      response.end();
    }
    return;
  }
  if (gateways?.addresses && url.pathname === '/address/suggest') {
    if (request.method !== 'POST' || !sameOriginRequest(request)) {
      response.writeHead(403);
      response.end();
      return;
    }
    try {
      const form = await readFormSubmission(request);
      const answer = await entry.run(
        { headers: request.headers },
        async (view) => {
          const gateway = gateways.addresses!;
          const account = (await gateway.installations(view)).find(
            (i) => i.installationId === form.installationId,
          );
          if (!account) throw new Error();
          const t = {
            companyId: account.companyId,
            recordId: form.recordId ?? '',
            fieldId: form.fieldId ?? '',
          };
          const session = form.session ?? '';
          const result = await gateway.suggest(
            view,
            t,
            form.queryId ?? '',
            form.text ?? '',
            session,
          );
          return {
            attribution: result.attribution,
            suggestions: offerPlaces(
              view,
              t.recordId,
              t.fieldId,
              account,
              session,
              result.suggestions,
              result.attribution,
            ),
          };
        },
      );
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify(answer));
    } catch {
      response.writeHead(422);
      response.end();
    }
    return;
  }
  if (
    gateways?.cameBack &&
    request.method === 'GET' &&
    url.pathname === '/steps/back'
  ) {
    // The state in it is this person's own, for one use, so a link somebody else
    // made does nothing here. The address holds a code: it goes nowhere on.
    const { html, statusCode } = cameBackPage(
      await entry
        .run({ headers: request.headers }, (view) =>
          gateways.cameBack!(view, url.searchParams),
        )
        .catch(() => null),
    );
    response.writeHead(statusCode, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    });
    response.end(html);
    return;
  }
  if (documents && url.pathname === '/documents') {
    await documents(request, response, url, sameOriginRequest(request));
    return;
  }
  const asset =
    request.method === 'GET' ? staticAsset(url.pathname) : undefined;
  if (asset) {
    writeStaticAsset(request, response, asset);
    return;
  }
  const door = url.pathname === '/' ? doorNamed(live, url) : undefined;
  if (
    door &&
    (await door.handle(request, response, url).catch(() => {
      if (!response.headersSent) response.statusCode = 500;
      response.end();
      return true;
    }))
  )
    return;
  if (
    url.pathname === CAMERA_PATH &&
    request.method === 'GET' &&
    gateways &&
    (await entry
      .run({ headers: request.headers }, (view) =>
        Promise.resolve(cameraReads(view.projections.surface.payload)),
      )
      .catch(() => false))
  ) {
    for (const [name, value] of Object.entries(CAMERA_HEADERS))
      response.setHeader(name, value);
    response.setHeader('content-type', 'text/html; charset=utf-8');
    response.end(cameraPage(SURFACE_STYLESHEET.href));
    return;
  }
  if (url.pathname !== '/') {
    writeHtml(
      response,
      renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' }),
    );
    return;
  }

  const submitTask = (
    posted: Readonly<Record<string, string>>,
    fragment: boolean,
  ) => {
    const submission = posted;
    const submit = () =>
      entry.run({ headers: request.headers }, (view) =>
        submitSurfaceRuntimeIntent(
          view,
          url.href,
          // TASKS-SURVIVE-1: Finish on a record page presents the Task's
          // token from the cookie this person's reviewing browser holds.
          withTaskCookieToken(view, posted, url.href, request.headers.cookie),
          gateways!,
          fragment ? 'task-fragment' : 'page',
          sameOriginRequest(request),
        ),
      );
    if (!readSnapshot) return submit();
    // ADR-0071: the step's reads are checked at the response boundary.
    // An invocation leaves that snapshot and checks policy live.
    return readSnapshot(submit, { retry: false }).catch((error: unknown) => {
      if (!policyChangedDuringStep(error)) throw error;
      return ['confirm', 'apply', 'retry', 'requestApproval'].includes(
        submission.taskStage ?? '',
      ) && typeof submission.taskToken === 'string'
        ? taskRecoveryNotice(url.href, submission, fragment)
        : policyChangedRedirect(url);
    });
  };

  // A fragment is the owned script's same-origin POST: it must carry the custom
  // header (which a cross-site form cannot set) and prove its origin -- by
  // same-origin fetch metadata where the browser sends it, otherwise by an
  // Origin naming this server. Anything else is an ordinary request.
  const fragmentRequest = request.headers[FRAGMENT_REQUEST_HEADER];
  const taskFragment = fragmentRequest === 'task';
  const mapRequest = fragmentRequest === 'map';
  if (gateways) livePages.add(response);
  const fragment =
    request.method === 'POST' &&
    gateways !== undefined &&
    (fragmentRequest === '1' || taskFragment || mapRequest);
  if (fragment) {
    const site = request.headers['sec-fetch-site'];
    response.setHeader(FRAGMENT_REQUEST_HEADER, 'fragment');
    // OWNER-JOURNEYS-4: the script reads only the header; an error status
    // made every ordinary "repeat as the page" answer a browser console error.
    const fallback = () => {
      response.setHeader(`${FRAGMENT_REQUEST_HEADER}-fallback`, 'page');
      writeHtml(response, { html: '', statusCode: 200 });
    };
    const origin = request.headers.origin;
    let sameOrigin = site === 'same-origin';
    if (site === undefined && typeof origin === 'string') {
      try {
        sameOrigin = new URL(origin).host === request.headers.host;
      } catch {
        sameOrigin = false;
      }
    }
    if (!sameOrigin) {
      writeHtml(response, { html: '', statusCode: 403 });
      return;
    }
    try {
      const submission = await readFormSubmission(request);
      if (mapRequest) {
        const render = () =>
          entry.run({ headers: request.headers }, (view) =>
            mapFragment(view, url.href, {
              ...gateways,
              viewportNavigation: !speculative,
            }),
          );
        const result = readSnapshot
          ? await readSnapshot(render)
          : await render();
        writeHtml(response, result);
        return;
      }
      if (taskFragment) {
        if (!taskStep(submission)) {
          fallback();
          return;
        }
        const result = await submitTask(submission, true);
        if (result.location) {
          response.setHeader(
            `${FRAGMENT_REQUEST_HEADER}-refresh`,
            result.location,
          );
          writeHtml(response, { html: '', statusCode: 200 });
        } else if (result.html === '' && result.statusCode === 409) fallback();
        else writeHtml(response, result);
        return;
      }
      const result = await entry.run({ headers: request.headers }, (view) =>
        submitSurfaceRuntimeFragment(view, url.href, submission, gateways),
      );
      if (result.fallback) fallback();
      else writeHtml(response, result);
    } catch {
      if (taskFragment) writeHtml(response, { html: '', statusCode: 500 });
      else {
        // BATCH-250B (OWNER-JOURNEYS-4 P1): a thrown error is a server error,
        // not a 200; the fallback header still makes the page submit itself
        // whole, and a watching journey fails on the 500.
        response.setHeader(`${FRAGMENT_REQUEST_HEADER}-fallback`, 'page');
        writeHtml(response, { html: '', statusCode: 500 });
      }
    }
    return;
  }

  try {
    const submission =
      request.method === 'POST'
        ? await readFormSubmission(
            request,
            !staffForms.has(request) &&
              (await acceptsImportMultipart(request, entry, gateways, url)),
          )
        : null;
    sent = submission;
    if (submission?.templateAction && !sameOriginRequest(request)) {
      writeHtml(response, { statusCode: 403, html: '' });
      return;
    }
    if (
      gateways?.openAccounts &&
      request.method === 'GET' &&
      url.searchParams.has(OPEN_ACCOUNTS_PARAMETER)
    ) {
      const page = await entry.run({ headers: request.headers }, (view) =>
        renderOpenAccounts(view, url, gateways),
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          page,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
          url.pathname + url.search,
        ),
      );
      return;
    }
    // MENU-COUNT-1: the numbers of the menu, after its page was drawn. Each is
    // a read of its own, so no snapshot is held while they are counted.
    if (
      gateways &&
      request.method === 'GET' &&
      url.pathname === '/' &&
      url.searchParams.has(MENU_COUNTS_PARAMETER)
    ) {
      const company = url.searchParams.get('company');
      // The AI changed something for this person: what was kept is old.
      if (url.searchParams.get(MENU_COUNTS_PARAMETER) === 'anew')
        menuCountMemory.pressed(sessionNow());
      const answer = await entry.run(
        { headers: request.headers },
        // A page somebody else left open in this browser gets none of theirs.
        (view) =>
          request.headers[MENU_OF_HEADER] === view.principalId
            ? menuCountMemory.ask(
                view,
                sessionNow(),
                menuStandsIn(view, company),
                () => response.destroyed,
                (gone, begins) =>
                  menuTurns.menu(gone, begins, (one) =>
                    readMenuCounts(view, company, gateways, one),
                  ),
              )
            : Promise.resolve({ age: 0, counts: {} }),
      );
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(answer));
      return;
    }
    // ONE-SHOP-ROLE-1.
    if (
      gateways?.ownResult &&
      request.method === 'GET' &&
      url.searchParams.has(MY_RESULT_PARAMETER)
    ) {
      const page = await entry.run({ headers: request.headers }, (view) =>
        renderMyResult(view, url, gateways),
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          page,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
          url.pathname + url.search,
        ),
      );
      return;
    }
    // SALES-TAX-T8: reads only; its print and its spreadsheet too.
    if (
      gateways?.taxReport &&
      request.method === 'GET' &&
      url.searchParams.has(TAX_REPORT_PARAMETER)
    ) {
      const page = await entry.run({ headers: request.headers }, (view) =>
        renderTaxReport(view, url, gateways),
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          page,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
          url.pathname + url.search,
        ),
      );
      return;
    }
    // SALES-TAX-T2: one page for reading, the review and the yes.
    if (
      gateways?.taxSettings &&
      url.searchParams.has(TAX_PARAMETER) &&
      !submission?.localDemoActAs
    ) {
      if (submission && !sameOriginRequest(request)) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      const page = await entry.run({ headers: request.headers }, (view) =>
        renderTaxSettings(view, url, gateways, submission),
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          page,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
          url.pathname + url.search,
        ),
      );
      return;
    }
    // SHOP-STOCK-1: the pick list and the expiry dates of lots.
    if (
      gateways?.dailyStock &&
      (url.searchParams.has(PICK_LIST_PARAMETER) ||
        url.searchParams.has(LOT_EXPIRY_PARAMETER)) &&
      !submission?.localDemoActAs
    ) {
      if (submission && !sameOriginRequest(request)) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      const daily = () =>
        entry.run({ headers: request.headers }, (view) =>
          renderDailyStock(view, url, gateways, submission ?? null),
        );
      // PICK-LIST-1: lines, stock and lots of one list are of one moment.
      const page =
        readSnapshot && !submission ? await readSnapshot(daily) : await daily();
      writeHtml(
        response,
        withLocalDemoIdentity(
          page,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
          url.pathname + url.search,
        ),
      );
      return;
    }
    // OUTSIDE-1: a page for people outside, as staff see it before anybody.
    if (
      gateways?.outsideRecords &&
      url.searchParams.has(OUTSIDE_PARAMETER) &&
      !submission?.localDemoActAs
    ) {
      // It is drawn as people outside will get it: a script of ours stands only
      // in the band for staff, which puts it there itself.
      livePages.delete(response);
      const said = submission?.outsideDoor;
      const press = said === 'open' || said === 'close' ? said : undefined;
      if (submission && (!sameOriginRequest(request) || !press)) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      writeHtml(
        response,
        await entry.run({ headers: request.headers }, (view) =>
          renderOutsidePreview(view, url, gateways, press),
        ),
      );
      return;
    }
    if (
      gateways?.recordApprovals &&
      url.searchParams.has('recordApprovals') &&
      !submission?.localDemoActAs
    ) {
      if (submission && !sameOriginRequest(request)) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      const approvalGateway = gateways.recordApprovals;
      const result = await entry.run(
        { headers: request.headers },
        async (view) => {
          const id = submission?.approvalId;
          const decision = submission?.decision;
          const reason = submission?.reason?.trim();
          const asked =
            submission && id
              ? (await approvalGateway.worklist(view, undefined, id)).find(
                  ({ approvalId }) => approvalId === id,
                )
              : undefined;
          const outcome = !submission
            ? null
            : id &&
                /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u.test(id) &&
                (decision === 'APPROVED' || decision === 'DECLINED') &&
                reason &&
                reason.length <= 1000
              ? // Nobody answers a request they may not read.
                asked?.valuesHidden
                ? APPROVAL_OUTCOMES.notDecidable
                : await approvalGateway
                    .decide(view, id, decision, reason)
                    .then((answer) => APPROVAL_OUTCOMES[answer])
                    .catch((error: unknown) => {
                      const said = changeRefusal(error);
                      if (said === null) throw error;
                      return said;
                    })
              : 'Choose a decision and enter a reason of up to 1,000 characters.';
          const operations = parsePinnedOperationCatalog(
            view.projections.operation.payload,
          );
          const after = (one: RecordApprovalRequest) =>
            approvalFormOffered(one)
              ? ''
              : one.viewerMayDecide
                ? ` (an earlier yes no longer counts${one.companyId === null ? '' : '; it is given again from the list'})`
                : ' (nobody can answer it now; the record says why)';
          return renderListAddress(
            view,
            gateways,
            APPROVAL_SOURCES.waiting,
            {
              title: 'Approvals',
              none: 'No requests are waiting for your decision.',
              named: 'These wait for you. Open one to read and answer it:',
              instead: 'A request is read and answered on its record.',
              untold: APPROVALS_UNTOLD,
            },
            {
              ...(outcome !== null && {
                done: {
                  sentence: outcome,
                  from:
                    asked && !asked.valuesHidden
                      ? {
                          entityId: asked.recordType,
                          recordId: asked.recordId,
                          company: asked.companyId,
                        }
                      : undefined,
                },
              }),
              beside: async (told) => {
                const waiting = await approvalGateway.worklist(view, told);
                return {
                  kept: waiting.flatMap((one) =>
                    one.valuesHidden && approvalFormOffered(one)
                      ? [one.companyId]
                      : [],
                  ),
                  waits: waiting
                    .filter(
                      (one) =>
                        !one.valuesHidden &&
                        waitsForReader(one, view.principalId),
                    )
                    .map((one) => ({
                      label: `${approvalLabel(operations, one)}${one.companyName ? `, ${one.companyName}` : ''}, asked by ${one.requestedByName ?? 'somebody'}${after(one)}`,
                      entityId: one.recordType,
                      recordId: one.recordId,
                      company: one.companyId,
                    })),
                };
              },
            },
          );
        },
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          result,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
          '/?recordApprovals',
        ),
      );
      return;
    }
    // My time is a list of the company's own over the clocked time.
    if (
      request.method === 'GET' &&
      gateways?.timeClock &&
      url.searchParams.has('myTime')
    ) {
      const clock = gateways.timeClock;
      const result = await entry.run(
        { headers: request.headers },
        async (view) => {
          await loadShellMenu(view, gateways);
          return renderListAddress(view, gateways, TIME_SOURCES.entries, {
            title: 'My time',
            instead: 'The time on a record stands on its own page.',
          });
        },
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          await withTimeClockIndicator(
            result,
            url,
            clock,
            (read) => entry.run({ headers: request.headers }, read),
            takeTimeClockOutcome(request, response),
          ),
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
        ),
      );
      return;
    }
    // LOT-SERIAL-2 part C: where one lot or serial number went.
    if (
      request.method === 'GET' &&
      gateways?.stockNumbers?.trace &&
      url.searchParams.has(STOCK_NUMBER_PARAMETER)
    ) {
      const itemId = url.searchParams.get(STOCK_NUMBER_ITEM_PARAMETER);
      const result = await entry.run(
        { headers: request.headers },
        async (view) =>
          renderStockNumberPage(view, gateways, {
            number: (url.searchParams.get(STOCK_NUMBER_PARAMETER) ?? '')
              .trim()
              .slice(0, 80),
            itemId:
              itemId &&
              /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u.test(itemId)
                ? itemId
                : null,
          }),
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          result,
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
        ),
      );
      return;
    }
    // LEARN-1 S2: start, move or end a tour. Only a cookie changes; the
    // guide decides (C2) whether this person may tour this role's task.
    if (
      roleGuide &&
      request.method === 'GET' &&
      url.searchParams.has(GUIDE_TOUR_PARAMETER)
    ) {
      const role = url.searchParams.get('role') ?? '';
      const wanted = url.searchParams.get(GUIDE_TOUR_PARAMETER) ?? '';
      if (wanted === 'end') {
        response.appendHeader('set-cookie', guideTourCookie(null));
        writeHtml(response, {
          statusCode: 303,
          html: '',
          location: /^[a-z][a-z0-9-]{0,63}$/u.test(role)
            ? `${ROLE_GUIDE_HREF}=${role}`
            : ROLE_GUIDE_HREF,
        });
        return;
      }
      const state = parseGuideTourValue(
        `${role}|${wanted}|${url.searchParams.get('step') ?? ''}`,
      );
      const result = await entry.run(
        { headers: request.headers },
        async (view) => {
          const inputs = await roleGuide(
            trustedContextForRequestRuntimeView(view),
            view.release.releaseId,
          );
          const outcome = openRoleGuide({
            ...inputs,
            roleKey: state?.roleKey ?? role,
          });
          const task =
            outcome.kind === 'guide' && state
              ? outcome.guide.document.tasks.find(
                  (candidate) => candidate.taskId === state.taskId,
                )
              : undefined;
          if (!state || !task || state.step >= task.steps.length)
            return {
              ...renderRoleGuidePage(
                outcome.kind === 'guide'
                  ? { kind: 'refused', roles: outcome.roles }
                  : outcome,
                SURFACE_STYLESHEET.href,
              ),
              statusCode: outcome.kind === 'guide' ? 404 : 403,
            };
          rememberTourTask(tourMemory, tourMemoryKey(view, state), task);
          response.appendHeader('set-cookie', guideTourCookie(state));
          return {
            statusCode: 303,
            html: '',
            location: guideTourDestination(
              task,
              state.step,
              safeReturnPath(url.searchParams.get('return')),
            ),
          };
        },
      );
      writeHtml(response, result);
      return;
    }
    // LEARN-1 S1: the read-only role guide. The audience is the request's
    // own principal; the role is a filter the guide decides on (C2).
    if (
      roleGuide &&
      request.method === 'GET' &&
      url.searchParams.has('guide')
    ) {
      const roleKey = url.searchParams.get('guide') || null;
      let guideView: RequestRuntimeView | undefined;
      const result = await entry.run(
        { headers: request.headers },
        async (view) => {
          guideView = view;
          const inputs = await roleGuide(
            trustedContextForRequestRuntimeView(view),
            view.release.releaseId,
          );
          return renderRoleGuidePage(
            openRoleGuide({ ...inputs, roleKey }),
            SURFACE_STYLESHEET.href,
          );
        },
      );
      writeHtml(
        response,
        withLocalDemoIdentity(
          // A tour in progress shows here too, so it can be resumed.
          await withTourOnPage(
            entry,
            request,
            roleGuide,
            result,
            tourMemory,
            guideView,
          ),
          demoActors,
          (demoActors && selectedDemoActor?.(request.headers.cookie)) ||
            'buyer',
        ),
      );
      return;
    }
    if (
      customize &&
      url.searchParams.has('customize') &&
      !(submission && Object.hasOwn(submission, 'localDemoActAs'))
    ) {
      // A cross-site form cannot draft, approve, activate or roll back.
      if (submission && !sameOriginRequest(request)) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      const result = await entry.run(
        { headers: request.headers },
        async (view) => {
          const service = await customize(view);
          if (gateways) await loadSidePanel(view, gateways);
          return service
            ? withPickChoice(
                // Its first page alone, and never after a press.
                submission || url.searchParams.size > 1
                  ? null
                  : pickChoiceFor(
                      (await gateways?.dailyStock?.shown(view as never)) ??
                        null,
                    ),
                await renderCustomizeScreen(
                  service,
                  url.href,
                  submission,
                  SURFACE_STYLESHEET.href,
                  trustedContextForRequestRuntimeView(view),
                  gateways?.companyQueries &&
                    queryTrial(view, gateways, gateways.companyQueries),
                  gateways?.ruleTrial &&
                    ruleTrial(view, gateways, gateways.ruleTrial),
                  heldByFormerCopy(view).map((one) => ({
                    ...one,
                    label: pageFieldLabels(view)(one.fieldId),
                  })),
                ),
              )
            : renderCustomizeUnavailable(SURFACE_STYLESHEET.href);
        },
      );
      const customizePage = withLocalDemoIdentity(
        result,
        demoActors,
        (demoActors && selectedDemoActor?.(request.headers.cookie)) || 'buyer',
      );
      // The assistant links here ("Review it on the Customize screen"); the
      // panel comes along (end review X15).
      writeHtml(response, await beside(customizePage, false));
      return;
    }
    // TIME-CLOCK (A1): the indicator's Clock out of the viewer's own entry.
    // Its own entry point: the person comes from the request, never the form.
    if (
      gateways?.timeClock &&
      url.searchParams.get('timeClock') === 'clockOut' &&
      submission &&
      !Object.hasOwn(submission, 'localDemoActAs')
    ) {
      if (!sameOriginRequest(request)) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      const clock = gateways.timeClock;
      const outcome = await entry.run({ headers: request.headers }, (view) =>
        clock.ownClockOut(view as never, {
          entryId: submission.entryId ?? '',
          entryRevision: Number(submission.entryRevision),
          ...(submission.jobToo === 'yes' && { jobToo: true }),
          ...(submission.breakOnly === 'yes' && { breakOnly: true }),
        }),
      );
      // The outcome travels in a short-lived cookie this post sets, never in
      // the link, so a crafted URL cannot make the page say a clock stopped.
      response.appendHeader(
        'set-cookie',
        `${TIME_CLOCK_OUTCOME_COOKIE}=${'refused' in outcome ? outcome.refused : submission.breakOnly === 'yes' ? 'breakEnded' : 'clockedOut'}; Path=/; Max-Age=30; HttpOnly; SameSite=Strict`,
      );
      writeHtml(response, {
        statusCode: 303,
        html: '',
        location: timeClockReturnTo(submission.returnTo),
      });
      return;
    }
    if (
      demoActors &&
      submission &&
      Object.hasOwn(submission, 'localDemoActAs')
    ) {
      const actor = demoActors.find(
        (candidate) => candidate.key === submission.localDemoActAs,
      );
      if (!actor) {
        writeHtml(response, { statusCode: 400, html: '' });
        return;
      }
      // A cross-site form cannot switch the fixture's selected identity.
      const origin = request.headers.origin;
      if (
        request.headers['sec-fetch-site'] !== 'same-origin' &&
        (typeof origin !== 'string' ||
          new URL(origin).host !== request.headers.host)
      ) {
        writeHtml(response, { statusCode: 403, html: '' });
        return;
      }
      // MAIL-1: who comes back from an outside service comes from another site,
      // where a browser keeps a strict cookie to itself. Only the fixture's
      // person is in it, and only a demo that has such a way back is looser: the
      // cookie of a real sign-in is another one, made elsewhere.
      response.setHeader(
        'set-cookie',
        `northstar-demo-actor=${actor.key}; Path=/; HttpOnly; SameSite=${gateways?.cameBack ? 'Lax' : 'Strict'}`,
      );
      // Return to the page, dropping any prepared Task owned by the prior actor.
      for (const name of [...url.searchParams.keys()])
        if (name.toLowerCase().includes('task')) url.searchParams.delete(name);
      writeHtml(response, {
        statusCode: 303,
        html: '',
        location: `${url.pathname}${url.search}`,
      });
      return;
    }
    // CODE-SCREEN-1: a draft's drawing is looked at by whoever may open
    // Customize, on the list it is of, with the rows they may see.
    const draftId = url.searchParams.get(DRAWING_DRAFT);
    const draftGateway = gateways?.drawings;
    if (draftId !== null && request.method === 'GET') {
      // Its address, or null where it is none, or not theirs to look at.
      const address =
        gateways && draftGateway && customize
          ? await entry.run({ headers: request.headers }, async (view) => {
              const draft = (await customize(view))
                ? await draftGateway.ofDraft(view, draftId)
                : null;
              return (
                draft && drawingDraftAddress(view, gateways, draft, draftId)
              );
            })
          : null;
      if (address === null) {
        writeHtml(
          response,
          renderApplicationDiagnostic(404, { code: 'ROUTE_NOT_FOUND' }),
        );
        return;
      }
      if (!url.searchParams.has('surface')) {
        writeHtml(response, { statusCode: 303, html: '', location: address });
        return;
      }
    }
    // Only a user-activated document navigation or the owned same-origin Map
    // form can issue a handle. Programmatic reads still get the linked stops.
    const pageGateways = gateways && {
      ...gateways,
      viewportNavigation:
        request.method === 'GET' &&
        !speculative &&
        request.headers['sec-fetch-user'] === '?1' &&
        request.headers['sec-fetch-dest'] === 'document',
    };
    // LEARN-1 S2 review item 8: the page's own view, for its tour banner.
    let pageView: RequestRuntimeView | undefined;
    // CODE-SCREEN-1: the drawing of a view, asked by our own page for its
    // frame. Whoever else asks at this address gets the list, and no program
    // runs. A place is taken before a connection, and the reading is closed
    // before the program runs.
    const drawings = pageGateways?.drawings;
    if (
      drawings &&
      readSnapshot &&
      url.pathname === '/' &&
      url.searchParams.get(DRAWING) === 'frame' &&
      asksFromOurFrame(request.method, request.headers)
    ) {
      const answer = await answerFrame(drawings, {
        place: () =>
          entry.run({ headers: request.headers }, (view) =>
            drawings.place(view),
          ),
        read: async () =>
          (
            await readSnapshot((finishReads) =>
              entry.run({ headers: request.headers }, (view) =>
                renderSurfaceRuntimeWithData(
                  view,
                  url.href,
                  pageGateways,
                  null,
                  { finishReads, drawing: true },
                ),
              ),
            )
          ).drawing,
        url,
      });
      response.setHeader('content-security-policy', answer.policy);
      response.setHeader('referrer-policy', 'no-referrer');
      response.setHeader('content-type', 'text/html; charset=utf-8');
      response.statusCode = answer.statusCode;
      response.end(answer.html);
      return;
    }
    const rendered = pageGateways
      ? submission
        ? taskStep(submission)
          ? await submitTask(submission, false)
          : await entry.run({ headers: request.headers }, (view) =>
              submitSurfaceRuntimeIntent(
                view,
                url.href,
                submission,
                pageGateways,
                'page',
                sameOriginRequest(request),
              ),
            )
        : readSnapshot
          ? await readThroughGoLive(() =>
              readSnapshot((finishReads) =>
                entry.run({ headers: request.headers }, (view) =>
                  renderSurfaceRuntimeWithData(
                    (pageView = seen(view)),
                    url.href,
                    pageGateways,
                    null,
                    {
                      finishReads,
                    },
                  ),
                ),
              ),
            )
          : await entry.run({ headers: request.headers }, (view) =>
              renderSurfaceRuntimeWithData(
                (pageView = view),
                url.href,
                pageGateways,
              ),
            )
      : await entry.run({ headers: request.headers }, (view) => {
          pageView = view;
          return renderSurfaceRuntime(view, url.href);
        });
    // MERGE-RECORDS-1: an archived record says which record it became.
    const merges = gateways?.recordMerges;
    const landing =
      merges && pageView && request.method === 'GET' && !submission
        ? returnShown(pageView, url)
        : null;
    const result =
      merges &&
      request.method === 'GET' &&
      url.searchParams.get('archived') === 'yes' &&
      url.searchParams.has('record')
        ? await entry.run({ headers: request.headers }, (view) =>
            withMergedNotice(view, rendered, url, merges),
          )
        : landing
          ? await entry.run({ headers: request.headers }, (view) =>
              withLandingNotice(view, rendered, landing, merges!),
            )
          : rendered;
    const page = withLocalDemoIdentity(
      !framed && gateways?.timeClock && request.method === 'GET'
        ? await withTimeClockIndicator(
            result,
            url,
            gateways.timeClock,
            (read) => entry.run({ headers: request.headers }, read),
            takeTimeClockOutcome(request, response),
          )
        : result,
      framed ? null : demoActors,
      (demoActors && selectedDemoActor?.(request.headers.cookie)) || 'buyer',
    );
    const policy = String(response.getHeader('content-security-policy'));
    response.setHeader(
      'content-security-policy',
      (page.ownPage
        ? policy.replace('script-src ', `script-src '${OWN_PAGE_CSP_HASH}' `)
        : policy) +
        frameSources([
          ...(origins &&
          request.headers.host === origins.app.host &&
          page.mapPage
            ? [origins.maps.origin]
            : []),
          ...(page.holdsDrawing || page.ownPage || page.opensBeside
            ? ["'self'"]
            : []),
        ]),
    );
    // NEW-BESIDE-1: only a small form stands in a frame, and only in ours.
    if (page.besideForm)
      response.setHeader(
        'content-security-policy',
        String(response.getHeader('content-security-policy')).replace(
          "frame-ancestors 'none'",
          "frame-ancestors 'self'",
        ),
      );
    const toured =
      !framed &&
      roleGuide &&
      request.method === 'GET' &&
      page.statusCode === 200
        ? await withTourOnPage(
            entry,
            request,
            roleGuide,
            page,
            tourMemory,
            pageView,
          )
        : page;
    // NEW-BESIDE-1: the small form in a frame has no place at its side.
    writeHtml(
      response,
      framed || page.besideForm ? toured : await beside(toured),
    );
  } catch (error) {
    if (error instanceof AuthenticationRequiredError) {
      writeHtml(
        response,
        renderApplicationDiagnostic(401, { code: 'AUTHENTICATION_REQUIRED' }),
      );
      return;
    }
    if (error instanceof UntrustedIdentityInputError) {
      writeHtml(
        response,
        renderApplicationDiagnostic(400, {
          code: 'UNTRUSTED_CONTEXT_REJECTED',
        }),
      );
      return;
    }
    writeHtml(
      response,
      await failedPage(error, 'page', () =>
        renderApplicationDiagnostic(
          500,
          error instanceof RequestRuntimeViewRefusalError
            ? runtimeViewRefusalMessage(error)
            : { code: 'REQUEST_RUNTIME_VIEW_UNAVAILABLE' },
        ),
      ),
    );
  }
}

export function runtimeViewRefusalMessage(
  error: RequestRuntimeViewRefusalError,
) {
  return {
    code: 'REQUEST_RUNTIME_VIEW_REFUSED' as const,
    subject: error.code,
  };
}

/**
 * The provider's `ReadSnapshotPolicyChangedError`, known by name: the web
 * layer never imports the provider.
 */
function policyChangedDuringStep(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.name === 'ReadSnapshotPolicyChangedError' &&
    (error as { code?: unknown }).code === 'READ_SNAPSHOT_POLICY_CHANGED'
  );
}

/**
 * The step's page again, under the policy now current. Whatever the step
 * committed stays committed (its receipt is the invocation's own); the
 * protected page is assembled afresh, or refused, by the GET.
 */
function policyChangedRedirect(url: URL): SurfaceRuntimeResponse {
  const page = new URL(url.href);
  for (const name of [...page.searchParams.keys()])
    if (name.toLowerCase().includes('task')) page.searchParams.delete(name);
  return {
    html: '',
    location: `${page.pathname}${page.search}`,
    statusCode: 303,
  };
}

/**
 * A composition task's step: open, fill, Review or Confirm. Every other POST
 * (a form's save, a draft editor) keeps a transaction per read.
 */
function taskStep(submission: Readonly<Record<string, string>>): boolean {
  return (
    typeof submission.compositionAction === 'string' &&
    submission.compositionAction !== ''
  );
}

function sameOriginRequest(request: IncomingMessage): boolean {
  if (request.headers['sec-fetch-site'] === 'same-origin') return true;
  const origin = request.headers.origin;
  if (request.headers['sec-fetch-site'] !== undefined) return false;
  if (typeof origin !== 'string') return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

/** PAGES-1: pages that are never answered in a frame, whatever else their
 * address says. */
const WHOLE_WINDOW_ONLY = [
  'customize',
  'staff-names',
  'importFile',
  'guide',
  'assistant',
  OUTSIDE_PARAMETER,
];

/** AI-NEW-RECORD-1: the longest request the Builder's assistant reads. */
const ASSISTANT_REQUEST_LIMIT = 2000;
const lineColumnSlots = [1, 2, 3] as const;
const payableControls = [
  'previewPayableTarget',
  'previewBillPrefix',
  'previewPayment',
  'previewPaymentPrefix',
  'previewAllocation',
  'previewStockCosts',
];
const bookingControls = [
  'previewBooked',
  'previewBookedItem',
  'previewBookedHome',
  'previewBookedOut',
  'previewBookedLate',
  'previewBookedExchange',
];
// BILL-LINES-STAGE-1: the ticked stages, each by its label.
const INVOICE_STAGE_CONTROLS = PLANNED_STAGE_LABELS.map(
  (_, i) => `previewInvoiceStage${String(i)}`,
);
const ADDITION_STAGE_CONTROLS = Array.from(
  { length: MAXIMUM_LIFECYCLE_STATES },
  (_, i) => `previewAddBillStage${String(i)}`,
);
/** The labels in the order of the boxes; null when one is not a label. */
function tickedStages(
  form: Readonly<Record<string, string>>,
  controls: readonly string[],
): readonly string[] | null {
  const ticked = controls.flatMap((name) => form[name] ?? []);
  return ticked.some((label) => !label.trim() || label.length > 80)
    ? null
    : ticked;
}
// BUILDER-EXISTING-1: "Add to <record type>".
const additionControls = [
  'previewAdd',
  'previewAddTime',
  'previewAddCost',
  'previewAddPartReturns',
  'previewAddReturnCredit',
  'previewAddOrderedOn',
  'previewAddDirect',
  'previewAddGoodsBack',
  'previewAddGoodsAgain',
  'previewAddFinished',
  'previewAddFinishUndone',
  'previewAddMakes',
  'previewAddBill',
  'previewAddBillPrefix',
  'previewAddBillFrom',
  ...ADDITION_STAGE_CONTROLS,
  'previewAddReceipt',
  'previewAddReceiptPrefix',
  'previewAddApplication',
];
const lineControlNames = [
  ...bookingControls,
  'starterStep',
  'starterSecond',
  'starterPrefix',
  ...payableControls,
  ...additionControls,
  'chargeTarget',
  'chargeAccount',
  'chargeProduct',
  'chargePrefix',
  'chargeComparison',
  'previewChainTarget',
  'previewChainNext',
  ...lineColumnSlots.flatMap((i) => ['previewColumn' + i, 'previewFormat' + i]),
  'previewHeaderLink',
  'previewHeaderLinkLabel',
  'previewLink',
  'previewLinkLabel',
  'previewStock',
  'previewProgress',
  'previewProgressRate',
  'previewProgressBaseUnit',
  'previewEnteredUnits',
  'previewStockLimit',
  'previewOpenApproval',
  'previewPartReturns',
  'previewRecordCost',
  'previewTimeEntries',
  'previewAssisted',
  'previewInvoice',
  'previewInvoiceAmount',
  'previewInvoicePrice',
  'previewInvoicePrefix',
  ...INVOICE_STAGE_CONTROLS,
  'previewInvoiceReceipt',
  'previewInvoiceReceiptPrefix',
  'previewInvoiceApplication',
  'previewReceiptTarget',
  'previewReceiptPrefix',
  'previewReceiptGoesTo',
  'previewApplication',
  'previewCreditRole',
  'previewRefundCredit',
  'previewRefundPrefix',
  'previewRefundApplication',
  'previewRefundHeldFor',
  'previewRefundReview',
  'previewRolePermission',
  'previewRoleReview',
  'previewRoleSharedNames',
  'previewRoleChoice',
  'previewApprovalReview',
  ...STAFF_APPROVAL_CONTROLS,
];
// STARTER-INSTALL-1: a starter's step and the names given to it. Nothing
// else may ride along: the server makes the other choices from the starter.
function previewStarter(form: Readonly<Record<string, string>>) {
  const step = form.starterStep;
  const second = form.starterSecond;
  const prefix = form.starterPrefix;
  if (step === undefined && second === undefined && prefix === undefined)
    return undefined;
  if (
    !step ||
    !/^[a-z][a-z0-9-]{0,63}$/u.test(step) ||
    form.previewLabel === undefined ||
    (second !== undefined && second.length > 80) ||
    (prefix !== undefined && prefix.length > 8)
  )
    return null;
  return {
    step,
    name: form.previewLabel,
    ...(second !== undefined && { second }),
    ...(prefix !== undefined && { prefix }),
  };
}
function previewCharge(form: Readonly<Record<string, string>>) {
  const target = form.chargeTarget;
  const account = form.chargeAccount;
  const product = form.chargeProduct;
  const prefix = form.chargePrefix;
  const selection = form.chargeComparison;
  if (
    selection === '' &&
    (form.previewSave !== undefined ||
      form.previewReview !== undefined ||
      prefix === undefined)
  )
    return null;
  const comparison = selection ? comparisonOfKey(selection) : null;
  if (
    selection &&
    (!prefix ||
      !comparison ||
      !Object.values(comparison).every(
        (id) => CanonicalIdSchema.safeParse(id).success,
      ))
  )
    return null;
  if (
    prefix !== undefined &&
    (prefix === ''
      ? form.previewSave !== undefined || form.previewReview !== undefined
      : !product || !/^[A-Z][A-Z0-9]{0,7}$/u.test(prefix))
  )
    return null;
  if (
    target === undefined &&
    account === undefined &&
    product === undefined &&
    prefix === undefined
  )
    return undefined;
  if (
    product !== undefined &&
    (!product.includes(':entity.') ||
      !CanonicalIdSchema.safeParse(product).success)
  )
    return null;
  if (
    !target ||
    !CanonicalIdSchema.safeParse(target).success ||
    !target.includes(':entity.') ||
    !account ||
    !CanonicalIdSchema.safeParse(account).success ||
    !account.includes(':entity.')
  )
    return null;
  return {
    target,
    account,
    ...(product && { product }),
    ...(prefix && { prefix }),
    ...(comparison && { comparison }),
  };
}

/** UNIT-STOCK-2: the four names beside the booking record's own, and how many
 * days late a move may be recorded. */
function previewBooking(form: Readonly<Record<string, string>>) {
  if (!bookingControls.some((key) => Object.hasOwn(form, key)))
    return undefined;
  const [record, itemLink, homeLink, outLink, late, exchange] =
    bookingControls.map((key) => form[key]?.trim());
  const lateDays = Number(late || 0);
  return record &&
    itemLink &&
    homeLink &&
    outLink &&
    [record, itemLink, homeLink, outLink].every((name) => name.length <= 80) &&
    Number.isInteger(lateDays) &&
    lateDays >= 0 &&
    lateDays <= MAX_BOOKING_BACKDATE_DAYS
    ? {
        record,
        itemLink,
        homeLink,
        outLink,
        ...(lateDays && { lateDays }),
        ...(exchange && { exchange: true as const }),
      }
    : null;
}

function previewChain(form: Readonly<Record<string, string>>) {
  const target = form.previewChainTarget;
  const next = form.previewChainNext;
  if (target === undefined && next === undefined) return undefined;
  const label = form.previewLabel?.trim();
  if (
    !target ||
    !CanonicalIdSchema.safeParse(target).success ||
    !target.includes(':entity.') ||
    !label ||
    !next?.trim() ||
    next.length > 80 ||
    label.normalize('NFC').toLowerCase() ===
      next.trim().normalize('NFC').toLowerCase()
  )
    return null;
  return { target, nextLabel: next.trim() };
}

function previewPayable(form: Readonly<Record<string, string>>) {
  if (!payableControls.some((key) => Object.hasOwn(form, key)))
    return undefined;
  const target = form.previewPayableTarget;
  const prefix = form.previewBillPrefix;
  const paymentPrefix = form.previewPaymentPrefix;
  const paymentLabel = form.previewPayment;
  const applicationLabel = form.previewAllocation;
  if (
    !target ||
    !CanonicalIdSchema.safeParse(target).success ||
    !target.includes(':entity.') ||
    !paymentLabel?.trim() ||
    paymentLabel.length > 80 ||
    !applicationLabel?.trim() ||
    applicationLabel.length > 80 ||
    !prefix ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(prefix) ||
    !paymentPrefix ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(paymentPrefix) ||
    prefix === paymentPrefix ||
    !['yes', undefined].includes(form.previewStockCosts)
  )
    return null;
  return {
    target,
    prefix,
    paymentPrefix,
    paymentLabel: paymentLabel.trim(),
    applicationLabel: applicationLabel.trim(),
    ...(form.previewStockCosts && { stockCosts: true as const }),
  };
}

// BUILDER-EXISTING-1: the ticked boxes. Text left blank by a browser is no
// invoice (or no payment); a signed decision carries only what was chosen.
function previewAdditions(
  form: Readonly<Record<string, string>>,
  previewOnly: boolean,
) {
  if (!additionControls.some((key) => Object.hasOwn(form, key)))
    return undefined;
  const group = (keys: readonly string[]) => {
    const values = keys.map((key) => form[key]?.trim());
    const sent = values.filter((value) => value !== undefined).length;
    if (values.every((value) => !value))
      return sent && !previewOnly ? null : undefined;
    return values.every((value) => value && value.length <= 400)
      ? (values as string[])
      : null;
  };
  const bill = group([
    'previewAddBill',
    'previewAddBillPrefix',
    'previewAddBillFrom',
  ]);
  const paid = group([
    'previewAddReceipt',
    'previewAddReceiptPrefix',
    'previewAddApplication',
  ]);
  const stages = tickedStages(form, ADDITION_STAGE_CONTROLS);
  const goods = group(['previewAddGoodsBack', 'previewAddGoodsAgain']);
  // MAKE-STOCK-1: the two names, and what it makes: `new`, or its own item
  // link and number. The offer decides which pairs there are.
  const finished = group([
    'previewAddFinished',
    'previewAddFinishUndone',
    'previewAddMakes',
  ]);
  const [item, quantity, more] =
    finished && finished[2] !== 'new' ? finished[2]!.split('|') : [];
  if (
    finished === null ||
    (finished &&
      (goods ||
        bill ||
        paid ||
        finished.slice(0, 2).some((name) => name.length > 80) ||
        (finished[2] !== 'new' &&
          (more !== undefined ||
            !item?.includes(':relation.') ||
            !quantity?.includes(':field.') ||
            !CanonicalIdSchema.safeParse(item).success ||
            !CanonicalIdSchema.safeParse(quantity).success))))
  )
    return null;
  const prefixed = /^[A-Z][A-Z0-9]{0,7}$/u;
  if (
    goods === null ||
    stages === null ||
    (stages.length > 0 && !bill && !previewOnly) ||
    (goods && (bill || paid || goods.some((name) => name.length > 80))) ||
    !form.previewAdd?.includes(':entity.') ||
    !CanonicalIdSchema.safeParse(form.previewAdd).success ||
    !form.previewLabel ||
    [
      'previewAddTime',
      'previewAddCost',
      'previewAddPartReturns',
      'previewAddReturnCredit',
    ].some((box) => form[box] !== undefined && form[box] !== 'yes') ||
    bill === null ||
    paid === null ||
    (paid && !bill)
  )
    return null;
  const [amount, customer, extra] = bill?.[2]?.split('|') ?? [];
  if (
    bill &&
    (bill[0]!.length > 80 ||
      !prefixed.test(bill[1]!) ||
      extra !== undefined ||
      !amount?.includes(':field.') ||
      !customer?.includes(':relation.') ||
      !CanonicalIdSchema.safeParse(amount).success ||
      !CanonicalIdSchema.safeParse(customer).success)
  )
    return null;
  if (
    paid &&
    (paid[0]!.length > 80 || !prefixed.test(paid[1]!) || paid[2]!.length > 80)
  )
    return null;
  // PART-FOR-JOB-1: the record type to order on; its offer decides the rest.
  const orderedOn = form.previewAddOrderedOn;
  if (
    orderedOn &&
    (!orderedOn.includes(':entity.') ||
      !CanonicalIdSchema.safeParse(orderedOn).success)
  )
    return null;
  // DROP-SHIP-1: the field with the address; alone in its change.
  const direct = form.previewAddDirect;
  if (
    direct !== undefined &&
    (!direct.includes(':field.') ||
      !CanonicalIdSchema.safeParse(direct).success)
  )
    return null;
  const boxes = {
    ...(direct && { direct: { address: direct } }),
    ...(form.previewAddTime && { timeEntries: true as const }),
    ...(form.previewAddCost && { recordCost: true as const }),
    ...(form.previewAddPartReturns && { partReturns: true as const }),
    ...(form.previewAddReturnCredit && { returnCredit: true as const }),
    ...(orderedOn && {
      orderedOn: { recordType: orderedOn, expected: true as const },
    }),
    ...(goods && {
      goodsBack: { label: goods[0]!, againLabel: goods[1]! },
    }),
    ...(finished && {
      finishedGoods: {
        label: finished[0]!,
        undoLabel: finished[1]!,
        ...(item && quantity && { makes: { item, quantity } }),
      },
    }),
    ...(bill &&
      amount &&
      customer && {
        invoice: {
          label: bill[0]!,
          prefix: bill[1]!,
          amount,
          customer,
          ...(stages.length && { stages }),
          ...(paid && {
            receipt: {
              label: paid[0]!,
              prefix: paid[1]!,
              applicationLabel: paid[2]!,
            },
          }),
        },
      }),
  };
  return { target: form.previewAdd, boxes };
}

function previewReceipt(form: Readonly<Record<string, string>>) {
  const target = form.previewReceiptTarget;
  const applicationLabel = form.previewApplication;
  const prefix = form.previewReceiptPrefix;
  // OWNER-PURCHASE-2: present only on a credit note.
  const creditRole = form.previewCreditRole;
  // MONEY-TO-BANK-1: empty or absent waits in undeposited funds.
  const goesTo = form.previewReceiptGoesTo;
  if (
    goesTo === undefined &&
    target === undefined &&
    applicationLabel === undefined &&
    prefix === undefined &&
    creditRole === undefined
  )
    return undefined;
  if (
    !target ||
    !CanonicalIdSchema.safeParse(target).success ||
    !target.includes(':entity.') ||
    !applicationLabel?.trim() ||
    applicationLabel.length > 80 ||
    !prefix ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(prefix) ||
    (creditRole !== undefined &&
      !CanonicalIdSchema.safeParse(creditRole).success) ||
    (goesTo && goesTo !== 'bank')
  )
    return null;
  return {
    target,
    applicationLabel: applicationLabel.trim(),
    prefix,
    ...(creditRole !== undefined && { creditRole }),
    ...(goesTo ? { goesTo: 'bank' as const } : {}),
  };
}

// BUILDER-REFUND-SCREEN-1: the customer credit and two refund controls.
// The record name is previewLabel. The provider checks every choice again.
function previewRefund(form: Readonly<Record<string, string>>) {
  const credit = form.previewRefundCredit;
  const applicationLabel = form.previewRefundApplication;
  const prefix = form.previewRefundPrefix;
  // DEPOSIT-HOLD-1: empty or absent pays the customer back in cash.
  // BILL-CONTROL-1: or, for a payment to a supplier, the account it stands on.
  const said = form.previewRefundHeldFor;
  const standsOn = PAID_AHEAD_ROLES.find((role) => role === said);
  const heldFor = standsOn ? '' : said;
  if (
    credit === undefined &&
    applicationLabel === undefined &&
    prefix === undefined &&
    heldFor === undefined
  )
    return undefined;
  if (
    !credit ||
    !CanonicalIdSchema.safeParse(credit).success ||
    !credit.includes(':entity.') ||
    !applicationLabel?.trim() ||
    applicationLabel.length > 80 ||
    !prefix ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(prefix) ||
    (heldFor &&
      (!CanonicalIdSchema.safeParse(heldFor).success ||
        !heldFor.includes(':entity.')))
  )
    return null;
  return {
    credit,
    applicationLabel: applicationLabel.trim(),
    prefix,
    ...(heldFor ? { heldFor } : {}),
    ...(standsOn ? { standsOn } : {}),
  };
}

// ROLE-PUBLISH-SIGNED-1: the role name is previewLabel; the selection is one
// line per permission ID. The provider checks every choice again.
function previewRole(form: Readonly<Record<string, string>>) {
  const selected = form.previewRolePermission;
  if (selected === undefined) {
    return form.previewRoleReview === undefined &&
      form.previewRoleSharedNames === undefined &&
      form.previewRoleChoice === undefined
      ? undefined
      : null;
  }
  // SHARED-NAMES-1: one box, sent only when ticked.
  const names = form.previewRoleSharedNames;
  if (names !== undefined && names !== 'yes') return null;
  // ROLE-CHOICES-1: the boxes ticked, each once.
  const ticks = form.previewRoleChoice?.split('\n').sort();
  if (ticks && !RoleChoicesSchema.safeParse(ticks).success) return null;
  const label = form.previewLabel?.trim();
  const permissionIds = selected.split('\n');
  if (
    !label ||
    permissionIds.length === 0 ||
    permissionIds.length > 64 ||
    new Set(permissionIds).size !== permissionIds.length ||
    permissionIds.some(
      (id) =>
        !CanonicalIdSchema.safeParse(id).success ||
        !id.includes(':permission.'),
    )
  )
    return null;
  return {
    label,
    permissionIds,
    ...(names && { sharedNames: true }),
    ...(ticks && { ticks: RoleChoicesSchema.parse(ticks) }),
  };
}

function previewColumns(
  form: Readonly<Record<string, string>>,
  previewOnly: boolean,
) {
  const columns: StaffLineColumn[] = [];
  let pairs = 0;
  for (const slot of lineColumnSlots) {
    const label = form['previewColumn' + slot];
    const format = form['previewFormat' + slot];
    if (label === undefined && format === undefined) continue;
    if (label === undefined || label.length > 80 || !isStaffLineFormat(format))
      return null;
    pairs++;
    if (label.trim()) columns.push({ label: label.trim(), format });
  }
  const links: {
    headerReference?: StaffLineReference;
    reference?: StaffLineReference;
  } = {};
  for (const [key, control] of [
    ['headerReference', 'previewHeaderLink'],
    ['reference', 'previewLink'],
  ] as const) {
    const target = form[control];
    const label = form[control + 'Label'];
    if (target === undefined && label === undefined) continue;
    if (target === undefined || label === undefined || label.length > 80)
      return null;
    pairs++;
    if (target === '' && !label.trim()) continue;
    if (
      !label.trim() ||
      !CanonicalIdSchema.safeParse(target).success ||
      !target.includes(':entity.')
    )
      return null;
    links[key] = { target, label: label.trim() };
  }
  const label = form.previewInvoice?.trim();
  const amountLabel = form.previewInvoiceAmount;
  const prefix = form.previewInvoicePrefix;
  // BILL-TAKEN-1: a fourth, optional control; blank bills whole lines.
  const price = form.previewInvoicePrice;
  const invoiceFields = price === undefined ? 3 : 4;
  const fields = { columns, pairs, ...links, invoice: undefined };
  if (
    label === undefined &&
    amountLabel === undefined &&
    prefix === undefined &&
    price === undefined
  )
    return { ...fields, invoiceFields: 0 };
  // OWNER-REPAIR-1: the payment applied to the invoice, all three or none.
  const receipt = {
    label: form.previewInvoiceReceipt?.trim(),
    prefix: form.previewInvoiceReceiptPrefix,
    applicationLabel: form.previewInvoiceApplication?.trim(),
  };
  const stages = tickedStages(form, INVOICE_STAGE_CONTROLS);
  if (!stages) return null;
  const sent = Object.values(receipt).filter((v) => v !== undefined).length;
  if (sent !== 0 && sent !== 3) return null;
  const paid = Object.values(receipt).some((value) => value);
  if (sent && !paid && !previewOnly) return null;
  // A browser posts the unused controls even when changing the plan.
  // A signed decision must omit the entire group or name the exact choice.
  if (
    previewOnly &&
    label === '' &&
    amountLabel === '' &&
    prefix === '' &&
    !price &&
    !paid
  )
    return { ...fields, invoiceFields: invoiceFields + sent + stages.length };
  const matches = columns.filter((column) => column.label === amountLabel);
  if (
    !label ||
    label.length > 80 ||
    !prefix ||
    !/^[A-Z][A-Z0-9]{0,7}$/u.test(prefix) ||
    !links.headerReference ||
    (form.previewStock !== 'demandAndTake' &&
      form.previewStock !== 'demandAndTakeWithCost') ||
    !amountLabel ||
    matches.length !== 1 ||
    matches[0]?.format !== 'money' ||
    (!previewOnly && price === '') ||
    (price &&
      (price === amountLabel ||
        columns.filter((c) => c.label === price && c.format === 'money')
          .length !== 1)) ||
    (paid &&
      (!receipt.label ||
        receipt.label.length > 80 ||
        !receipt.applicationLabel ||
        receipt.applicationLabel.length > 80 ||
        !receipt.prefix ||
        !/^[A-Z][A-Z0-9]{0,7}$/u.test(receipt.prefix)))
  )
    return null;
  return {
    ...fields,
    invoiceFields: invoiceFields + sent + stages.length,
    invoice: {
      label,
      amountLabel,
      ...(price && { priceLabel: price }),
      prefix,
      ...(stages.length && { stages }),
      ...(paid && { receipt: receipt as StaffInvoiceReceipt }),
    },
  };
}

const staffForms = new WeakMap<
  IncomingMessage,
  Readonly<Record<string, string>>
>();
const staffResponses = new WeakMap<ServerResponse, StaffTransport>();
/** One sign-in from another, for what is remembered of it alone. */
const signInOf = (request: IncomingMessage, response: ServerResponse): string =>
  staffResponses.get(response)?.csrf ??
  /(?:^|;\s*)northstar-demo-actor=([^;]*)/u.exec(
    request.headers.cookie ?? '',
  )?.[1] ??
  '';
/** SCAN-1: the pages a signed-in person works on; the others run no script. */
const livePages = new WeakSet<ServerResponse>();

async function acceptsImportMultipart(
  request: IncomingMessage,
  entry: AuthenticatedRequestRuntimeEntryAdapter,
  gateways: SurfaceRuntimeGateways | undefined,
  url: URL,
) {
  if (
    gateways?.fileImport &&
    url.pathname === '/' &&
    url.searchParams.has('importFile') &&
    (request.headers['content-type'] ?? '').startsWith('multipart/form-data;')
  )
    // Signed in first: nothing is read from someone who is not.
    return entry.run({ headers: request.headers }, () => true);
  if (
    gateways?.stepButtons &&
    url.pathname === '/' &&
    (request.headers['content-type'] ?? '').startsWith('multipart/form-data;')
  ) {
    const takes = await entry.run({ headers: request.headers }, (view) =>
      gateways.stepButtons!.takesFiles(view),
    );
    // A page of the older import keeps its own reading of what it is sent.
    if (
      takes &&
      !(
        gateways.recordImports &&
        (await entry.run({ headers: request.headers }, (view) =>
          isRecordImportSurface(view, url.href),
        ))
      )
    )
      return 'button' as const;
  }
  return Boolean(
    gateways?.recordImports &&
    url.pathname === '/' &&
    (request.headers['content-type'] ?? '').startsWith(
      'multipart/form-data;',
    ) &&
    (await entry.run({ headers: request.headers }, (view) =>
      isRecordImportSurface(view, url.href),
    )),
  );
}

/** EXCEL-IN-1: a file that becomes a job is sent once, as it is. */
const FILE_IMPORT_UPLOAD_BYTES = 16 * 1024 * 1024;
/** IMPORT-FILE-1: a 256 KB file in base64, form-encoded, and its choices. */
const FILE_IMPORT_FORM_BYTES = 640 * 1024;

/** BANK-LINES-1: the form of a button that asks for a file: its fields as ever, and
 * each file under the name of its ask. A larger one is heard to its end, so that
 * the page can say it; what is far beyond is not. */
async function readButtonForm(
  request: IncomingMessage,
  contentType: string,
): Promise<Readonly<Record<string, string>>> {
  const most = STEP_FILE_BYTES + 256 * 1024;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const part of request) {
    const chunk = Buffer.from(part);
    bytes += chunk.length;
    if (bytes > 4 * most)
      throw new Error('The upload exceeds the request limit.');
    chunks.push(chunk);
  }
  const form = await new Response(Buffer.concat(chunks), {
    headers: { 'content-type': contentType },
  }).formData();
  const found: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (Object.hasOwn({}, key) || Object.hasOwn(found, key))
      throw new Error('Invalid upload.');
    if (typeof value === 'string') found[key] = value;
    else if (key.startsWith(STEP_FILE)) {
      // No file was chosen: the browser sends one without a name.
      if (!value.name && !value.size) continue;
      found[key] = Buffer.from(await value.arrayBuffer()).toString('base64');
      found[`fileName:${key.slice(STEP_FILE.length)}`] = value.name;
    } else throw new Error('Invalid upload.');
  }
  return Object.freeze(found);
}

async function readFormSubmission(
  request: IncomingMessage,
  importUpload: boolean | 'button' = false,
  // NUMBERS-MANY-1: 200 saved lines with a number each are about 80 KB.
  maximumBytes = 256 * 1024,
): Promise<Readonly<Record<string, string>>> {
  const prepared = staffForms.get(request);
  if (prepared) return prepared;
  const contentType = String(request.headers['content-type'] ?? '');
  if (importUpload === 'button') return readButtonForm(request, contentType);
  if (importUpload) {
    const most =
      maximumBytes === FILE_IMPORT_FORM_BYTES
        ? FILE_IMPORT_UPLOAD_BYTES
        : 1024 * 1024;
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const part of request) {
      const chunk = Buffer.from(part);
      bytes += chunk.length;
      if (bytes <= most + 8192) chunks.push(chunk);
      // A person's file is heard to its end, so that the page can say it.
      else if (
        maximumBytes !== FILE_IMPORT_FORM_BYTES ||
        bytes > 8 * FILE_IMPORT_UPLOAD_BYTES
      )
        throw new Error('Import upload exceeds the request limit.');
    }
    if (bytes > most + 8192)
      return { importAction: 'upload', artifact: '', tooLarge: 'yes' };
    const form = await new Response(Buffer.concat(chunks), {
      headers: { 'content-type': contentType },
    }).formData();
    const file = form.get('artifact');
    // What a page of a company's own asks beside the file (IMPORT-BOOKS-1).
    const asked = [...form.entries()].filter(
      ([key]) =>
        maximumBytes === FILE_IMPORT_FORM_BYTES &&
        /^(?:currency|total):./u.test(key),
    );
    if (
      typeof file !== 'object' ||
      !file ||
      file.size > most ||
      form.get('importAction') !== 'upload' ||
      asked.length > 64 ||
      [...form.entries()].some(
        ([key, value]) =>
          !(
            ['artifact', 'importAction', '_csrf'].includes(key) ||
            (asked.some(([one]) => one === key) &&
              typeof value === 'string' &&
              key.length <= 300 &&
              value.length <= 200)
          ) || form.getAll(key).length !== 1,
      )
    )
      throw new Error('Invalid import upload.');
    return {
      ...(Object.fromEntries(asked) as Record<string, string>),
      importAction: 'upload',
      artifact: Buffer.from(await file.arrayBuffer()).toString('base64'),
      ...(maximumBytes === FILE_IMPORT_FORM_BYTES && { fileName: file.name }),
      _csrf: String(form.get('_csrf') ?? ''),
    };
  }
  if (
    !String(request.headers['content-type'] ?? '').startsWith(
      'application/x-www-form-urlencoded',
    )
  ) {
    return Object.freeze({});
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += buffer.byteLength;
    if (bytes > maximumBytes) return Object.freeze({});
    chunks.push(buffer);
  }
  const values = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  if (
    (DESIGN_CONTROLS.some((name) => values.has(name)) ||
      values.has('previewBase') ||
      values.has('previewLabel') ||
      values.has('previewType') ||
      lineControlNames.some((name) => values.has(name)) ||
      values.has('previewLines') ||
      values.has('previewValue') ||
      values.has('previewSave') ||
      values.has('previewReview')) &&
    [...values.keys()].some(
      (key) =>
        ![
          '_csrf',
          'previewBase',
          'previewAsk',
          'previewLabel',
          'previewType',
          ...lineControlNames,
          ...DESIGN_CONTROLS,
          'previewLines',
          'previewValue',
          'previewSave',
          'previewReview',
        ].includes(key) ||
        (key === 'previewRolePermission' || key === 'previewRoleChoice'
          ? values.getAll(key).length > 64
          : values.getAll(key).length !== 1),
    )
  )
    throw new Error('Invalid preview form.');
  // ROLE-PUBLISH-SIGNED-1: the role's permissions and (ROLE-CHOICES-1) its
  // boxes are the only repeated controls.
  const repeated = ['previewRolePermission', 'previewRoleChoice'];
  const entries = [...values.entries()].filter(
    ([key]) => !Object.hasOwn({}, key) && !repeated.includes(key),
  );
  for (const key of repeated)
    if (values.has(key)) entries.push([key, values.getAll(key).join('\n')]);
  return Object.freeze(Object.fromEntries(entries));
}

/**
 * SPEED-1: a static asset from its content-hash route (`surface-assets.ts`):
 * a year, immutable, precompressed where that helps. It holds no personal or
 * tenant data, so it may be cached anywhere.
 */
function writeStaticAsset(
  request: IncomingMessage,
  response: ServerResponse,
  asset: StaticAsset,
): void {
  const accepted = acceptedEncoding(request);
  const encoding = accepted && asset.encodings[accepted] ? accepted : null;
  response.statusCode = 200;
  response.setHeader('cache-control', 'public, max-age=31536000, immutable');
  response.setHeader('content-type', asset.contentType);
  response.setHeader('vary', 'accept-encoding');
  if (encoding) response.setHeader('content-encoding', encoding);
  response.end(encoding ? asset.encodings[encoding] : asset.body);
}

/** The best encoding the client accepts: brotli, then gzip, else none. */
function acceptedEncoding(request: IncomingMessage): 'br' | 'gzip' | null {
  const header = String(request.headers['accept-encoding'] ?? '');
  const accepts = (name: string) =>
    header
      .split(',')
      .map((part) => part.trim().split(';'))
      .some(
        ([token, ...parameters]) =>
          token?.trim().toLowerCase() === name &&
          !parameters.some((parameter) =>
            /^\s*q\s*=\s*0(?:\.0*)?\s*$/u.test(parameter),
          ),
      );
  return accepts('br') ? 'br' : accepts('gzip') ? 'gzip' : null;
}

/** Each response's negotiated encoding for its HTML, read as it is written. */
const htmlEncodings = new WeakMap<ServerResponse, 'br' | 'gzip' | null>();

const TIME_CLOCK_OUTCOME_COOKIE = 'northstar-time-outcome';

/** Where a clock-out returns: the page the person was on, same origin only. */
function timeClockReturnTo(value: unknown): string {
  if (typeof value !== 'string' || !/^\/(?![/\\])/u.test(value)) return '/';
  try {
    const target = new URL(value, 'http://time-clock.invalid');
    if (target.origin !== 'http://time-clock.invalid') return '/';
    target.searchParams.delete('timeClock');
    return `${target.pathname}${target.search}`;
  } catch {
    return '/';
  }
}

/** The last clock-out outcome this browser posted, read once and cleared. */
function takeTimeClockOutcome(
  request: IncomingMessage,
  response: ServerResponse,
): string | null {
  const found = new RegExp(
    `(?:^|;\\s*)${TIME_CLOCK_OUTCOME_COOKIE}=([A-Za-z.]{1,64})`,
    'u',
  ).exec(request.headers.cookie ?? '');
  if (!found) return null;
  response.appendHeader(
    'set-cookie',
    `${TIME_CLOCK_OUTCOME_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict`,
  );
  return found[1]!;
}

function writeHtml(
  response: ServerResponse,
  result: SurfaceRuntimeResponse,
): void {
  const staff = staffResponses.get(response);
  if (staff) result = withStaffSession(result, staff);
  if (drawnAs() === 'frame' && !result.download)
    result = { ...result, html: inOurFrame(result.html) };
  if (livePages.has(response))
    result = { ...result, html: withPageScript(result.html) };
  response.statusCode = result.statusCode;
  const secure =
    (response.req?.socket as { encrypted?: boolean } | undefined)?.encrypted ===
    true;
  // TASKS-SURVIVE-3 (L1): behind the staff ingress a Task cookie is
  // `__Host-` and always Secure, as the staff session cookies are.
  for (const cookie of result.cookies ?? [])
    response.appendHeader(
      'set-cookie',
      staff
        ? `__Host-${cookie.name}=${cookie.value}; Path=/; Max-Age=${String(cookie.maxAge)}; HttpOnly; SameSite=Strict; Secure`
        : `${cookie.name}=${cookie.value}; Path=/; Max-Age=${String(cookie.maxAge)}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`,
    );
  const serverTiming = serverTimings.get(response);
  if (serverTiming) response.setHeader('server-timing', serverTiming());
  if (result.location) response.setHeader('location', result.location);
  if (result.download) {
    response.setHeader('content-type', result.download.contentType);
    response.setHeader(
      'content-disposition',
      `attachment; filename="${result.download.fileName}"`,
    );
    response.end(result.download.body);
    return;
  }
  response.setHeader('content-type', 'text/html; charset=utf-8');
  // Personalized HTML stays `no-store`; it is compressed when the client
  // accepts it (a fast brotli level: this runs on every page).
  const encoding = htmlEncodings.get(response) ?? null;
  if (!encoding || result.html.length < 1024) {
    response.end(result.html);
    return;
  }
  response.setHeader('vary', 'accept-encoding');
  response.setHeader('content-encoding', encoding);
  response.end(
    encoding === 'br'
      ? brotliCompressSync(result.html, {
          params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 },
        })
      : gzipSync(result.html, { level: 6 }),
  );
}
import {
  assistantCompany,
  pageFieldLabels,
  typeOfPage,
} from './surface-runtime.js';
export {
  assistantCompany,
  fileImportPages,
  type AssistantCompany,
} from './surface-runtime.js';
export type { LiveDoor } from './side-place.js';

/** CHAT-BLOCK-1: the sources the pages themselves show by their form, for whom
 * Customize offers one: what serves the place at the side alone is not there. */
export const servedOnPages = (doors: readonly LiveDoor[]) =>
  servedBy(doors.filter(({ sideOnly }) => !sideOnly));

/** CHAT-BLOCK-1: the general door, with what the pages themselves know. */
export const liveDoorOver = (
  options: Pick<
    LiveDoorOptions,
    'entry' | 'rowsOfRecord' | 'queryGateway' | 'formActs'
  >,
): LiveDoor =>
  createLiveDoor({
    ...options,
    sameOrigin: sameOriginRequest,
    company: (view, page) => assistantCompany(view, options.queryGateway, page),
    typeOf: typeOfPage,
  });
import { openPaperForm } from './document-editor.js';
export type { FormFillEndpoint } from './form-fill.js';

/** FILL-FROM-FILE-2: the fill route over SurfaceRuntime's target resolver. */
export function createFormFillEndpoint(
  options: Omit<FormFillEndpointOptions, 'company'>,
): FormFillEndpoint {
  return createFormFillRoute(
    {
      ...options,
      company: (view, page) =>
        assistantCompany(view, options.queryGateway, page),
    },
    resolveFormFillTarget,
    openPaperForm,
  );
}
