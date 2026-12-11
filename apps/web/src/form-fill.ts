/**
 * FILL-FROM-FILE slice 1: "Fill from file" on record forms and pop-ups
 * (docs/design-notes/FILL-FROM-FILE.md §2, §3, §5, §6).
 *
 * The person drops PDFs or photos on the button; each is staged as a `read`
 * stage and virus-scanned; the AI reads them and proposes values, streamed as
 * newline-delimited JSON; the browser writes each value into the UNSAVED form
 * and marks it. Nothing here saves, creates or changes a business record: the
 * route holds no operation write path (C5). Save is the form's own post.
 *
 * The Critical part (§3): the model sees, and the server accepts back, only
 * `fillableFieldIds` -- the fields the renderer draws for this form
 * (`formFieldIds(surface)` ∩ the binding's `operation.inputFields`) ∩ the
 * gateway contract's `writableFieldIds`, minus assigned, derived and resolved
 * targets and, on edit, create-only fields. The renderer marks inputs with
 * the SAME function (C1). The operation is checked with
 * `previewTaskEligibility` -- the entry point that offers the form at all --
 * before any file is read or model called (C2); the company is the page's,
 * proved through the person's workspace entry, never the request's (C8).
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';

import type { CompiledPopup } from '../../../packages/canonical-model/src/popup-actions.js';
import {
  admitProposal,
  fileReadFloorTokens,
  fileReadParts,
  fillOutputSchema,
  fillSystemPrompt,
  spreadsheetTexts,
  FileReadRefusal,
  FORM_FILL_RECOMMENDED,
  isFillableKind,
  isNeverFilled,
  PROVIDER_OFF_SENTENCE,
  ProposalStreamParser,
  type FileReaderModel,
  type FileReadInput,
  type FileReadStore,
  type FillField,
  type FillableFieldKind,
  type FormFillLogRow,
  type FormFillSettings,
} from '../../../packages/runtime/src/file-read.js';
import { availablePopups } from '../../../packages/runtime/src/popup-actions.js';
import type { AuthenticatedRequestRuntimeEntryAdapter } from '@north-star/runtime/request-runtime-view';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import {
  evaluateRegisteredOperationPrecondition,
  parsePinnedOperationCatalog,
  type RegisteredOperationInputContract,
  type SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { dateTimeBindings } from './date-time-field.js';
import { escapeHtml } from './html.js';
import {
  compositionValueResolver,
  loadSurfaceComposition,
} from './surface-composition.js';
import {
  formFieldIds,
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
  type CompiledSurfaceDefinition,
  type CompiledSurfaceOperationBinding,
} from './surface-contract.js';

type View = RuntimeViewContract.RequestRuntimeView;
export type FillMode = 'create' | 'edit';

/**
 * Fix round 1, review 1: the button is drawn only where the fill route is
 * composed for THIS request. The page server runs the request inside this
 * store when (and only when) it holds the route; the renderer finds no
 * store anywhere else and draws nothing. The store also carries the owner
 * settings the route answers with, so the renderer and the route agree.
 */
const formFillOffer = new AsyncLocalStorage<{
  readonly settings: FormFillSettings;
}>();

export function withFormFillOffer<T>(
  settings: FormFillSettings,
  work: () => T,
): T {
  return formFillOffer.run({ settings }, work);
}

/** The settings of the request's composed fill route, or null without one. */
function offeredSettings(): FormFillSettings | null {
  return formFillOffer.getStore()?.settings ?? null;
}

function inputContract(
  view: View,
  operationId: string,
): RegisteredOperationInputContract | null {
  const definition = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((candidate) => candidate.operationId === operationId);
  return definition?.lifecycle === 'active'
    ? (definition.inputContract ?? null)
    : null;
}

/** Fields a write assigns, derives or resolves itself: never an input. */
function serverOwned(
  contract: RegisteredOperationInputContract,
  mode: FillMode,
): Set<string> {
  return new Set([
    ...(contract.assignedFields ?? []).map((field) => field.fieldId),
    ...(contract.derivedFields ?? []).map((field) => field.fieldId),
    ...(contract.resolvedValues ?? []).map((rule) => rule.fieldId),
    ...(mode === 'edit' ? (contract.createOnlyFieldIds ?? []) : []),
  ]);
}

/**
 * THE fillable set of a record form (§3.2). The renderer calls this to mark
 * inputs `data-fillable`; the route calls it to build the model's schema and
 * to admit what comes back. One function, so the two cannot drift (C1).
 */
export function fillableFieldIds(
  view: View,
  surface: CompiledSurfaceDefinition,
  operation: CompiledSurfaceOperationBinding,
  mode: FillMode,
  settings: Pick<FormFillSettings, 'neverFill'> = offeredSettings() ??
    FORM_FILL_RECOMMENDED,
): string[] {
  const contract = inputContract(view, operation.operationId);
  if (!contract || operation.inputFields === null) return [];
  // Review 6: with a stored layout the form draws only the fields it places.
  const layout = surface.layouts?.find((l) => l.body.mode === mode)?.body;
  const placed = layout
    ? new Set(layout.sections.flatMap((s) => s.fields.map((f) => f.id)))
    : null;
  const rendered = new Map(
    operation.inputFields.map((field) => [field.fieldId, field]),
  );
  const writable = new Set(contract.writableFieldIds);
  const owned = serverOwned(contract, mode);
  for (const field of operation.derivedFields ?? []) owned.add(field.fieldId);
  if (mode === 'edit')
    for (const id of operation.createOnlyFieldIds ?? []) owned.add(id);
  const dateTimes = dateTimeBindings(view.projections.surface.payload);
  return formFieldIds(surface).filter((fieldId) => {
    const field = rendered.get(fieldId);
    return (
      field !== undefined &&
      writable.has(fieldId) &&
      !owned.has(fieldId) &&
      !dateTimes.has(fieldId) &&
      (placed === null || placed.has(fieldId)) &&
      !isNeverFilled(fieldId, settings) &&
      isFillableKind(field.kind)
    );
  });
}

/**
 * A pop-up's fillable set (A5): only inputs the person enters (`userEntry`),
 * never `recordField` or `constant`, and only fields the target operation
 * accepts as written input.
 */
export function popupFillableFieldIds(
  view: View,
  popup: CompiledPopup,
  settings: Pick<FormFillSettings, 'neverFill'> = offeredSettings() ??
    FORM_FILL_RECOMMENDED,
) {
  const contract = inputContract(view, popup.revision.target.operationId);
  if (!contract) return [];
  const writable = new Set(contract.writableFieldIds);
  const owned = serverOwned(contract, 'edit');
  const kinds = new Map(contract.fields.map((f) => [f.fieldId, f.fieldKind]));
  return popup.revision.inputs
    .filter(
      (input) =>
        input.source.kind === 'userEntry' &&
        writable.has(input.binding) &&
        !owned.has(input.binding) &&
        !isNeverFilled(input.binding, settings) &&
        isFillableKind(kinds.get(input.binding) ?? ''),
    )
    .map((input) => input.binding);
}

/** The fields as the model is told about them (labels, types, options). */
function describeFields(
  view: View,
  surface: CompiledSurfaceDefinition,
  operationId: string,
  ids: readonly string[],
  labelOf: (fieldId: string) => string | undefined,
): FillField[] {
  const contract = inputContract(view, operationId);
  const byId = new Map(contract?.fields.map((f) => [f.fieldId, f]));
  const declared = new Map(
    (surface.form?.fields ?? []).map((f) => [String(f.fieldId), f]),
  );
  return ids.flatMap((fieldId) => {
    const field = byId.get(fieldId);
    if (!field || !isFillableKind(field.fieldKind)) return [];
    const help = (declared.get(fieldId) as { help?: unknown } | undefined)
      ?.help;
    return [
      {
        fieldId,
        label: labelOf(fieldId) ?? humanName(fieldId),
        help: typeof help === 'string' && help.trim() ? help : null,
        kind: field.fieldKind as FillableFieldKind,
        maximumLength: field.bounds.maximumLength,
        precision: field.bounds.precision,
        scale: field.bounds.scale,
        options: field.enumOptionIds.map((id) => ({
          id,
          label: humanName(id),
        })),
        allowedTexts: field.allowedTexts ?? null,
      },
    ];
  });
}

const humanName = (id: string) => {
  const local = id.split(':').pop()?.split('.').pop() ?? id;
  const words = local.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A pop-up input's own label (review 8), else the field's name. */
function popupLabel(popup: CompiledPopup, fieldId: string) {
  const label = popup.task?.inputs.find(
    (input) => String(input.inputId) === fieldId,
  )?.label as unknown;
  if (typeof label === 'string') return label;
  const text = (label as { text?: unknown } | undefined)?.text;
  return typeof text === 'string' ? text : undefined;
}

function formLabels(surface: CompiledSurfaceDefinition, mode: FillMode) {
  const labels = new Map<string, string>();
  for (const field of surface.form?.fields ?? [])
    if (field.label) labels.set(String(field.fieldId), String(field.label));
  const layout = surface.layouts?.find((l) => l.body.mode === mode)?.body;
  for (const section of layout?.sections ?? [])
    for (const field of section.fields) labels.set(field.id, field.label.text);
  return labels;
}

/**
 * The button (§2): on by default, and only where the fill route is composed
 * for this request (review 1). With the provider switched off by the owner
 * it is shown disabled with the reason, and reads nothing.
 */
export function renderFillButton(
  target: {
    readonly surfaceId: string;
    readonly operationId: string;
    readonly mode: FillMode | 'popup';
    readonly recordId: string | null;
    readonly actionId?: string;
    readonly fieldIds: readonly string[];
    readonly namePrefix: string;
  },
  settings: Pick<
    FormFillSettings,
    'sendFilesToProvider'
  > | null = offeredSettings(),
): string {
  if (settings === null || target.fieldIds.length === 0) return '';
  if (!settings.sendFilesToProvider)
    return `<div class="form-fill" data-form-fill-off><button type="button" class="secondary-action" disabled>Fill from file</button><p class="form-fill__status">${escapeHtml(PROVIDER_OFF_SENTENCE)}</p></div>`;
  const attributes = [
    ['data-form-fill', ''],
    ['data-fill-surface', target.surfaceId],
    ['data-fill-operation', target.operationId],
    ['data-fill-mode', target.mode],
    ['data-fill-record', target.recordId ?? ''],
    ['data-fill-action', target.actionId ?? ''],
    ['data-fill-prefix', target.namePrefix],
    ['data-fill-fields', target.fieldIds.join(' ')],
  ]
    .map(([name, value]) => ` ${name}="${escapeHtml(value!)}"`)
    .join('');
  return `<div class="form-fill"${attributes}><button type="button" class="secondary-action" data-fill-pick>Fill from file</button><input type="file" accept="application/pdf,image/jpeg,image/png,text/csv,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,.xlsx" multiple hidden data-fill-input><span class="form-fill__status" role="status" aria-live="polite" data-fill-status>PDF, photo or spreadsheet. Nothing is saved until you press Save.</span><button type="button" class="link-action" data-fill-undo hidden>Undo fill</button><button type="button" class="link-action" data-fill-harder hidden>Try harder</button></div>`;
}

/** A pop-up's button, for the Task dialog's entry step. */
export function renderPopupFillButton(
  view: View,
  surface: CompiledSurfaceDefinition,
  popup: CompiledPopup,
  recordId: string,
): string {
  return renderFillButton({
    surfaceId: surface.surfaceId,
    operationId: popup.revision.target.operationId,
    mode: 'popup',
    recordId,
    actionId: popup.revision.actionId,
    fieldIds: popupFillableFieldIds(view, popup),
    namePrefix: '',
  });
}

// ---------------------------------------------------------------------------
// The route: `POST /?formFill=stage` (one file) and `POST /?formFill=start`.

export interface FormFillEndpointOptions {
  readonly entry: AuthenticatedRequestRuntimeEntryAdapter;
  readonly operationGateway: SemanticOperationGateway;
  readonly queryGateway: SemanticQueryGateway;
  readonly store: FileReadStore;
  /** The page's company, proved through the person's workspace entry (C8). */
  readonly company: (
    view: View,
    page: { readonly surfaceId: string; readonly search: string },
  ) => Promise<{ readonly companyId: string } | null>;
  /** The reader for a model id, or a sentence saying why there is none. */
  readonly model: (
    modelId: string,
  ) => Promise<FileReaderModel | { readonly unavailable: string }>;
  /** Micro-USD for a model's usage (the AI usage line and the daily cap). */
  readonly cost: (
    modelId: string,
    usage: { inputTokens: number; outputTokens: number },
  ) => number;
  /** The owner settings; Recommended until `ai_settings` exists (§9). */
  readonly settings?: () => FormFillSettings;
  readonly provider?: string;
  /**
   * The page's own Task gateways, so a pop-up whose condition reads a
   * declared value (a booking slot) is offered exactly as the page offers
   * it (review 1). Absent, such a condition fails closed, as on the page.
   */
  readonly operationMediation?: SemanticOperationMediationAuthority;
}

interface ResolvedTarget {
  readonly view: View;
  readonly surface: CompiledSurfaceDefinition;
  readonly operationId: string;
  readonly formKind: FormFillLogRow['formKind'];
  readonly entityId: string;
  readonly scope: string;
  readonly fields: readonly FillField[];
  readonly formName: string;
}

class Refusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const UNAVAILABLE = 'This form cannot be filled from a file here.';
const MAX_FILE_BYTES = 10 * 1024 * 1024;

/**
 * Resolves the browser's claim (surface, operation, mode, record, action)
 * against the pinned release, as this person, in the page's company (A6).
 * Every refusal happens here, before any file is read or model called.
 */
async function resolveTarget(
  options: FormFillEndpointOptions,
  view: View,
  claim: Record<string, unknown>,
  settings: FormFillSettings,
): Promise<ResolvedTarget> {
  const str = (key: string) =>
    typeof claim[key] === 'string' ? (claim[key] as string) : '';
  const surfaceId = str('surface');
  const mode = str('mode');
  const surface = readCompiledSurfaceManifest(view).surfaces.find(
    (s) => s.surfaceId === surfaceId && s.lifecycle === 'active',
  );
  if (!surface || !['create', 'edit', 'popup'].includes(mode))
    throw new Refusal(404, UNAVAILABLE);
  const search = str('page');
  const company = await options.company(view, {
    surfaceId,
    search: search.length <= 2000 ? search : '',
  });
  const query = registeredSemanticQueryFromPinnedView(
    view,
    surface.dataSourceQueryId,
  );
  if (!query) throw new Refusal(404, UNAVAILABLE);
  // C8: the company is the page's, proved through the person's workspace
  // entry; a company the request merely names is never used.
  const scope = query.legalEntityScope ? company?.companyId : 'shared';
  if (!scope) throw new Refusal(404, UNAVAILABLE);
  const recordId = str('record');
  const readRecord = async (): Promise<SemanticRecordDto> => {
    if (!/^[0-9a-f-]{36}$/u.test(recordId)) throw new Refusal(404, UNAVAILABLE);
    const result = await options.queryGateway
      .invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: surface.dataSourceQueryId,
        arguments: {
          recordId,
          includeArchived: false,
          ...(query.legalEntityScope
            ? { [query.legalEntityScope.operand.parameterId]: scope }
            : {}),
        },
      })
      .catch(() => null);
    if (!result || result.outcome !== 'exact' || result.records.length !== 1)
      throw new Refusal(404, UNAVAILABLE);
    return result.records[0]!;
  };
  const entityId = surfaceSourceEntityId(view, surface);
  if (!entityId) throw new Refusal(404, UNAVAILABLE);
  const eligible = async (operationId: string) =>
    (await options.operationGateway
      .previewTaskEligibility(
        view,
        [operationId],
        query.legalEntityScope ? scope : null,
      )
      .catch(() => 'ineligible')) === 'eligible';

  if (mode === 'popup') {
    const popup = surface.popupActions?.find(
      (p) => p.revision.actionId === str('action'),
    );
    if (!popup) throw new Refusal(404, UNAVAILABLE);
    const record = await readRecord();
    // The page's own resolver for conditions over declared values (review 1).
    const resolve =
      surface.composition && options.operationMediation
        ? compositionValueResolver(
            await loadSurfaceComposition(
              view,
              surface,
              record,
              `/${search.startsWith('?') ? search : `?${search}`}`,
              query.legalEntityScope ? scope : (company?.companyId ?? null),
              {
                queryGateway: options.queryGateway,
                operationGateway: options.operationGateway,
                operationMediation: options.operationMediation,
              },
            ).catch(() => undefined),
          )
        : undefined;
    const offered = await availablePopups(
      view,
      [popup],
      record,
      query.legalEntityScope ? scope : null,
      options.operationGateway,
      resolve,
    );
    if (offered.length !== 1) throw new Refusal(404, UNAVAILABLE);
    const operationId = popup.revision.target.operationId;
    if (!(await eligible(operationId)))
      throw new Refusal(403, 'You cannot use this action.');
    return {
      view,
      surface,
      operationId,
      formKind: 'popup',
      entityId,
      scope,
      formName: popup.revision.label.text,
      fields: describeFields(
        view,
        surface,
        operationId,
        popupFillableFieldIds(view, popup, settings),
        (id) => popupLabel(popup, id),
      ),
    };
  }
  const fillMode = mode as FillMode;
  const binding = readCompiledSurfaceDataBinding(view, surface);
  const operation = binding.operations.find(
    (candidate) =>
      candidate.operationId === str('operation') &&
      candidate.intent === (fillMode === 'edit' ? 'update' : 'create'),
  );
  if (!operation) throw new Refusal(404, UNAVAILABLE);
  // Claim 4 on edit: the record is read as this person, in the page's
  // company, and the update's precondition holds on it.
  if (fillMode === 'edit') {
    const current = await readRecord();
    if (
      evaluateRegisteredOperationPrecondition(
        operation.precondition,
        current.values,
      ).outcome !== 'holds'
    )
      throw new Refusal(404, UNAVAILABLE);
  }
  if (!(await eligible(operation.operationId)))
    throw new Refusal(
      403,
      'You cannot save this form, so it cannot be filled.',
    );
  const labels = formLabels(surface, fillMode);
  return {
    view,
    surface,
    operationId: operation.operationId,
    formKind: fillMode === 'edit' ? 'recordEdit' : 'recordCreate',
    entityId,
    scope,
    formName: surface.label,
    fields: describeFields(
      view,
      surface,
      operation.operationId,
      fillableFieldIds(view, surface, operation, fillMode, settings),
      (id) => labels.get(id),
    ),
  };
}

export interface FormFillEndpoint {
  /** The owner settings this route answers with (and the renderer draws). */
  settings(): FormFillSettings;
  handle(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ): Promise<boolean>;
}

/** The stage ids a start or discard names (at most what one fill takes). */
function stageIdsOf(body: Record<string, unknown>): string[] {
  return Array.isArray(body.stages)
    ? body.stages.filter((s): s is string => typeof s === 'string').slice(0, 20)
    : [];
}

export function createFormFillEndpoint(
  options: FormFillEndpointOptions,
): FormFillEndpoint {
  const settingsOf = options.settings ?? (() => FORM_FILL_RECOMMENDED);
  const provider = options.provider ?? 'anthropic';
  return {
    settings: () => settingsOf(),
    async handle(request, response, url) {
      const action = url.searchParams.get('formFill');
      if (action === null) return false;
      response.setHeader('cache-control', 'private, no-store');
      if (request.method !== 'POST' || !sameOrigin(request)) {
        send(response, 403, { message: 'This request is unavailable.' });
        return true;
      }
      try {
        await options.entry.run({ headers: request.headers }, async (view) => {
          if (action === 'stage') await stage(view, request, response, url);
          else if (action === 'start') await start(view, request, response);
          else if (action === 'discard') await discard(view, request, response);
          else throw new Refusal(404, 'This request is unavailable.');
        });
      } catch (error) {
        if (!response.headersSent) {
          const status =
            error instanceof Refusal || error instanceof FileReadRefusal
              ? error.status
              : 500;
          send(response, status, {
            message:
              status === 500
                ? 'The file could not be read. Try again.'
                : (error as Error).message,
          });
        } else response.end();
      }
      return true;
    },
  };

  async function stage(
    view: View,
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
  ) {
    const claim = Object.fromEntries(url.searchParams);
    const settings = settingsOf();
    const target = await resolveTarget(options, view, claim, settings);
    // C9: the owner's switch. Off, nothing is staged, read or sent.
    if (!settings.sendFilesToProvider)
      throw new Refusal(403, PROVIDER_OFF_SENTENCE);
    if (target.fields.length === 0) throw new Refusal(404, UNAVAILABLE);
    const bytes = await readBody(request, MAX_FILE_BYTES);
    const staged = await options.store.stage(
      view,
      {
        scope: target.scope,
        entityId: target.entityId,
        fileName: url.searchParams.get('fileName') ?? 'file',
        declaredType: String(
          request.headers['content-type'] ?? 'application/octet-stream',
        ),
        bytes,
      },
      AbortSignal.timeout(60_000),
    );
    send(response, 201, staged);
  }

  /**
   * Review 4: the browser stages files one by one; when one is refused it
   * discards the ones already staged. Only the caller's own read stages are
   * retired (unstage_document_upload binds the uploader).
   */
  async function discard(
    view: View,
    request: IncomingMessage,
    response: ServerResponse,
  ) {
    await options.store.retire(view, stageIdsOf(await readJson(request)));
    send(response, 200, { discarded: true });
  }

  async function start(
    view: View,
    request: IncomingMessage,
    response: ServerResponse,
  ) {
    const body = await readJson(request);
    const stageIds = stageIdsOf(body);
    // Review 4: every exit of a start -- refused, failed, stopped or done --
    // retires the stages it names, so none outlives its attempt.
    try {
      await read(view, body, stageIds, response);
    } finally {
      // A2: the bytes are retired when the fill ends, not after an hour.
      await options.store.retire(view, stageIds); // every exit
    }
  }

  async function read(
    view: View,
    body: Record<string, unknown>,
    stageIds: readonly string[],
    response: ServerResponse,
  ) {
    const settings = settingsOf();
    // C2/A6: target, record, company and permission before anything else.
    const target = await resolveTarget(options, view, body, settings);
    // C9: the owner's switch is checked before any file is read.
    const providerOff = !settings.sendFilesToProvider;
    if (providerOff) throw new Refusal(403, PROVIDER_OFF_SENTENCE);
    if (stageIds.length === 0 || stageIds.length > settings.maxFilesPerFill)
      throw new Refusal(
        400,
        `Add 1 to ${String(settings.maxFilesPerFill)} files to fill from.`,
      );
    if (target.fields.length === 0) throw new Refusal(404, UNAVAILABLE);
    const files: FileReadInput[] = [];
    for (const stageId of stageIds) {
      const file = await options.store.read(view, stageId);
      if (file.entityId !== target.entityId || file.scope !== target.scope)
        throw new Refusal(
          404,
          'One of your files is no longer available to read. Add it again.',
        );
      files.push(file);
    }
    const capMicroUsd = settings.dailyCapUsd * 1_000_000;
    if ((await options.store.spentTodayMicroUsd(view)) >= capMicroUsd)
      throw new Refusal(
        429,
        'You have used today’s AI allowance for reading files. Try again tomorrow.',
      );
    const modelId =
      body.tryHarder === true ? settings.strongModel : settings.fastModel;
    const model = await options.model(modelId);
    if ('unavailable' in model || !model.read)
      throw new Refusal(
        503,
        'unavailable' in model
          ? model.unavailable
          : 'Reading files needs the Anthropic provider.',
      );
    const row: FormFillLogRow = {
      fillId: randomUUID(),
      scope: target.scope,
      surfaceId: target.surface.surfaceId,
      operationId: target.operationId,
      formKind: target.formKind,
      digests: files.map((f) => f.digest),
      provider,
      modelId: model.modelId,
    };
    // A8: the audit row is written BEFORE the files leave the app.
    await options.store.logSent(view, row);
    response.writeHead(200, {
      'content-type': 'application/x-ndjson; charset=utf-8',
    });
    const emit = (event: Record<string, unknown>) =>
      response.write(`${JSON.stringify(event)}\n`);
    emit({ type: 'started', fieldIds: target.fields.map((f) => f.fieldId) });
    const filled = new Map<string, string>();
    let dropped = 0;
    const parser = new ProposalStreamParser();
    const take = (objects: unknown[]) => {
      for (const object of objects) {
        const outcome = admitProposal(target.fields, files, object, settings);
        if (
          outcome.kind === 'dropped' ||
          filled.has(outcome.proposal.fieldId)
        ) {
          dropped += 1;
          continue;
        }
        filled.set(outcome.proposal.fieldId, outcome.proposal.value);
        emit(outcome.proposal as unknown as Record<string, unknown>);
      }
    };
    // s2a: with a spreadsheet among the files the model names cells, and a
    // sheet too long for one read says which rows were not shown.
    const cells = files.some((file) => file.tables);
    for (const sheet of spreadsheetTexts(files).cut)
      emit({
        type: 'notice',
        message: `Sheet "${sheet}" is long; only its first rows were read.`,
      });
    const controller = new AbortController();
    response.once('close', () => controller.abort());
    // Review 7: a read the provider received is counted even when it ends
    // without a usage report (stopped, failed): at least the files' floor.
    let usage = { inputTokens: 0, outputTokens: 0 };
    let outcome: 'filled' | 'empty' | 'failed' | 'stopped' = 'failed';
    try {
      const turn = await model.read({
        system: fillSystemPrompt(target.formName, target.fields, null, {
          cells,
        }),
        parts: fileReadParts(files),
        schema: fillOutputSchema(target.fields, { cells }),
        signal: controller.signal,
        onText: (delta) => take(parser.push(delta)),
      });
      usage = turn.usage;
      outcome =
        turn.stop === 'refusal'
          ? 'failed'
          : filled.size > 0
            ? 'filled'
            : 'empty';
      if (turn.stop === 'refusal')
        emit({
          type: 'notice',
          message: 'The AI declined to read this file.',
        });
      // Review 7: a reply cut off at the output limit says so.
      else if (turn.stop === 'limit')
        emit({
          type: 'notice',
          message:
            'The AI stopped before the end of the file; some fields may be missing.',
        });
    } catch {
      outcome = controller.signal.aborted ? 'stopped' : 'failed';
      if (!controller.signal.aborted)
        emit({
          type: 'notice',
          message: 'The file could not be read. Try again.',
        });
    }
    const metered = {
      inputTokens: Math.max(usage.inputTokens, fileReadFloorTokens(files)),
      outputTokens: usage.outputTokens,
    };
    // The usage row and the retirement land before the stream closes, so
    // the person's "done" means the files are gone from the app.
    await options.store.logUsage(view, row, {
      ...metered,
      costMicroUsd: options.cost(model.modelId, metered),
      outcome,
      fieldsProposed: filled.size,
    });
    await options.store.retire(view, stageIds);
    emit({
      type: 'done',
      notFilled: target.fields
        .map((f) => f.fieldId)
        .filter((id) => !filled.has(id)),
      dropped,
    });
    response.end();
  }
}

function sameOrigin(request: IncomingMessage): boolean {
  if (request.headers['x-northstar-fill'] !== '1') return false;
  const site = request.headers['sec-fetch-site'];
  if (site === 'same-origin') return true;
  if (site !== undefined) return false;
  const origin = request.headers.origin;
  if (typeof origin !== 'string') return false;
  try {
    return new URL(origin).host === request.headers.host;
  } catch {
    return false;
  }
}

function send(response: ServerResponse, status: number, value: unknown) {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(value));
}

async function readBody(request: IncomingMessage, maximum: number) {
  const declared = Number(request.headers['content-length'] ?? 0);
  if (declared > maximum)
    throw new Refusal(
      413,
      'This file is too large to fill a form from (10 MB at most).',
    );
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    const buffer = Buffer.isBuffer(chunk)
      ? chunk
      : Buffer.from(chunk as string);
    size += buffer.byteLength;
    if (size > maximum)
      throw new Refusal(
        413,
        'This file is too large to fill a form from (10 MB at most).',
      );
    chunks.push(buffer);
  }
  return Buffer.concat(chunks, size);
}

async function readJson(
  request: IncomingMessage,
): Promise<Record<string, unknown>> {
  if (
    !String(request.headers['content-type'] ?? '').startsWith(
      'application/json',
    )
  )
    return {};
  const raw = await readBody(request, 32 * 1024);
  try {
    const parsed = JSON.parse(raw.toString('utf8')) as unknown;
    return typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
