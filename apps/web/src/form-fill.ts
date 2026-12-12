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
 * This file is the ROUTE only. It reads no compiled surface and draws no
 * markup: the target (surface, operation, fillable set, company, permission)
 * is resolved by SurfaceRuntime, which delegates to the composition
 * interpreter (`resolveFormFillTarget`), and the button is drawn by that
 * interpreter (`renderFillButton`) -- the one seam every screen renders
 * through (ux-grammar rule 1; SURF001). The Critical part (§3) lives there:
 * the model sees, and the server accepts back, only `fillableFieldIds`, the
 * same function the renderer marks inputs with (C1); the operation is checked
 * with `previewTaskEligibility` before any file is read or model called (C2);
 * the company is the page's, proved through the person's workspace entry,
 * never the request's (C8). The route calls the resolver before every stage
 * and every read.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';

import {
  admitProposal,
  fileReadFloorTokens,
  fileReadParts,
  fillOutputSchema,
  fillSystemPrompt,
  spreadsheetTexts,
  FileReadRefusal,
  FORM_FILL_RECOMMENDED,
  PROVIDER_OFF_SENTENCE,
  ProposalStreamParser,
  type FileReaderModel,
  type FileReadInput,
  type FileReadStore,
  type FillField,
  type FormFillLogRow,
  type FormFillSettings,
} from '../../../packages/runtime/src/file-read.js';
import type { AuthenticatedRequestRuntimeEntryAdapter } from '@north-star/runtime/request-runtime-view';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';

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
export function offeredFormFillSettings(): FormFillSettings | null {
  return formFillOffer.getStore()?.settings ?? null;
}

/** The never-fill list the renderer and the route both read (C1). */
export function offeredNeverFill(): Pick<FormFillSettings, 'neverFill'> {
  return offeredFormFillSettings() ?? FORM_FILL_RECOMMENDED;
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

/** What SurfaceRuntime resolved the browser's claim to (A6). */
export interface FormFillTarget {
  readonly surfaceId: string;
  readonly operationId: string;
  readonly formKind: FormFillLogRow['formKind'];
  readonly entityId: string;
  readonly scope: string;
  readonly fields: readonly FillField[];
  readonly formName: string;
}

/**
 * Resolves the browser's claim (surface, operation, mode, record, action)
 * against the pinned release, as this person, in the page's company. Every
 * refusal is a `FormFillRefusal`, thrown before any file is read or model
 * called. SurfaceRuntime supplies it (`resolveFormFillTarget`).
 */
export type FormFillTargetResolver = (
  options: FormFillEndpointOptions,
  view: View,
  claim: Record<string, unknown>,
  settings: FormFillSettings,
) => Promise<FormFillTarget>;

export class FormFillRefusal extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const Refusal = FormFillRefusal;
export const FORM_FILL_UNAVAILABLE =
  'This form cannot be filled from a file here.';
const UNAVAILABLE = FORM_FILL_UNAVAILABLE;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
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

/**
 * The route over SurfaceRuntime's target resolver. The app server composes
 * it (`createFormFillEndpoint` there) with `resolveFormFillTarget`.
 */
export function createFormFillRoute(
  options: FormFillEndpointOptions,
  resolveTarget: FormFillTargetResolver,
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
   * retired (retire_read_stage refuses any other kind and binds the uploader).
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
      surfaceId: target.surfaceId,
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
