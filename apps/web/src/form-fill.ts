/**
 * FILL-FROM-FILE-2: `POST /?formFill=read` reads files into an UNSAVED form.
 *
 * The request names its form in the query and carries the files in its body.
 * The form, the company and the person's permission to save it are proved
 * first; only then is the body read, each file checked and scanned, and the
 * injected reader asked. The answer proposes values; nothing is kept, saved
 * or changed here (Save is the form's own post). The files exist for this
 * request only: there is no stored file a request could name.
 *
 * This file is the route only. The target and the button belong to the
 * composition interpreter behind SurfaceRuntime (`resolveFormFillTarget`,
 * `renderFillButton`), the one seam every screen renders through.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';

import {
  admitReply,
  fileReadParts,
  fillOutputSchema,
  fillSystemPrompt,
  FileReadRefusal,
  FORM_FILL_LIMITS,
  type DrawnField,
  type FileIntake,
  type FileReaderModel,
  type FileReadInput,
  type FillFileSource,
  type FillField,
  type FormFillAnswer,
} from '../../../packages/runtime/src/file-read.js';
import type { AuthenticatedRequestRuntimeEntryAdapter } from '@north-star/runtime/request-runtime-view';
import type * as RuntimeViewContract from '@north-star/runtime/request-runtime-view';
import {
  readPaper,
  type PaperReading,
  type PaperService,
  type PaperTarget,
} from '../../../packages/runtime/src/file-lines.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { DocumentRequestError } from '../../../packages/runtime/src/document-gateway.js';
import type {
  SemanticOperationGateway,
  SemanticOperationMediationAuthority,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';

type View = RuntimeViewContract.RequestRuntimeView;
export type FillMode = 'create' | 'edit';

/** Set only while a page is served beside the composed fill route. */
const formFillOffer = new AsyncLocalStorage<{
  readonly here: boolean;
  readonly lines: boolean;
}>();
export const withFormFillOffer = <T>(
  work: () => T,
  /** MAIL-2: there are files that are here already to choose from. */
  here = false,
  /** BILL-IN-1: forms with lines are filled here too. */
  lines = false,
): T => formFillOffer.run({ here, lines }, work);
export const formFillOffered = () => formFillOffer.getStore() !== undefined;
export const linesFillOffered = () => formFillOffer.getStore()?.lines === true;
export const filesHereOffered = () => formFillOffer.getStore()?.here === true;

export interface FormFillEndpointOptions {
  readonly entry: AuthenticatedRequestRuntimeEntryAdapter;
  readonly operationGateway: SemanticOperationGateway;
  readonly queryGateway: SemanticQueryGateway;
  /** Read by a pop-up's conditions only; this route issues no invocation. */
  readonly operationMediation: SemanticOperationMediationAuthority;
  readonly intake: FileIntake;
  readonly model: FileReaderModel;
  /** MAIL-2: files that are here already, such as those of an email. */
  readonly here?: FillFileSource;
  /** BILL-IN-1: what a paper with lines is, for any record type. */
  readonly papers?: PaperService;
  /** The page's company, proved through the person's workspace entry. */
  readonly company: (
    view: View,
    page: { readonly surfaceId: string; readonly search: string },
  ) => Promise<{ readonly companyId: string } | null>;
}

/** What the browser's claim resolved to, as this person, in the page's company. */
export interface FormFillTarget {
  readonly fields: readonly FillField[];
  /** What else the form draws: names to judge a heading by, never filled. */
  readonly others: readonly DrawnField[];
  readonly formName: string;
}

/** Every refusal is thrown before any file is read or the reader called. */
export type FormFillTargetResolver = (
  options: FormFillEndpointOptions,
  view: View,
  claim: URLSearchParams,
) => Promise<FormFillTarget>;

/** BILL-IN-1: the open, unsaved form with lines that a paper is laid into. It
 * is this person's own; the paper waits there until the page takes it in. */
export interface OpenPaperForm {
  readonly entityId: string;
  readonly company: string;
  /** Only what this form draws, by the names it draws it with. */
  readonly drawn: (target: PaperTarget) => PaperTarget;
  /** So many lines it can still take. */
  readonly room: number;
  readonly lay: (
    reading: PaperReading,
    fileNames: readonly string[],
    /** Asked when the page takes it in, of the form as it stands then. */
    compare: (
      view: View,
      given: PaperReading['given'],
    ) => ReturnType<PaperService['compare']>,
  ) => void;
}
export type PaperFormOpener = (
  view: View,
  session: string,
) => OpenPaperForm | null;

export interface FormFillEndpoint {
  readonly here: boolean;
  readonly lines: boolean;
  handle(
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    /** Proved by the server: the page's own origin (and its form token). */
    trusted: boolean,
  ): Promise<void>;
}

export const FORM_FILL_UNAVAILABLE =
  'This form cannot be filled from a file here.';
/** Base64 adds a third; names and JSON fit in the rest. */
const MAX_BODY_BYTES =
  Math.ceil((FORM_FILL_LIMITS.totalBytes * 4) / 3) + 64 * 1024;
const MAX_ACTIVE = 2;
const READ_MILLISECONDS = 120_000;

export function createFormFillRoute(
  options: FormFillEndpointOptions,
  resolveTarget: FormFillTargetResolver,
  openForm: PaperFormOpener = () => null,
): FormFillEndpoint {
  let active = 0;
  return {
    here: options.here !== undefined,
    lines: options.papers !== undefined,
    async handle(request, response, url, trusted) {
      response.setHeader('cache-control', 'private, no-store');
      response.setHeader('x-content-type-options', 'nosniff');
      const answer = (status: number, value: unknown) => {
        // A refusal may leave the body unread; let the connection go.
        request.resume();
        response.statusCode = status;
        response.setHeader('content-type', 'application/json; charset=utf-8');
        response.end(JSON.stringify(value));
      };
      if (
        request.method !== 'POST' ||
        !trusted ||
        !['read', 'here'].includes(url.searchParams.get('formFill')!)
      ) {
        answer(403, { message: 'This request is unavailable.' });
        return;
      }
      if (active >= MAX_ACTIVE) {
        response.setHeader('retry-after', '1');
        answer(429, { message: 'Other files are being read. Try again.' });
        return;
      }
      active += 1;
      const gone = new AbortController();
      const leave = () => gone.abort();
      response.once('close', leave);
      try {
        const signal = AbortSignal.any([
          gone.signal,
          AbortSignal.timeout(READ_MILLISECONDS),
        ]);
        answer(
          200,
          await options.entry.run<unknown>(
            { headers: request.headers },
            (view) =>
              url.searchParams.get('formFill') === 'here'
                ? listed(view, url.searchParams)
                : fill(view, request, url.searchParams, signal),
          ),
        );
      } catch (error) {
        const known =
          error instanceof FileReadRefusal ||
          error instanceof DocumentRequestError;
        answer(known ? error.status : 500, {
          message: known
            ? error.message
            : 'The file could not be read. Try again.',
        });
      } finally {
        active -= 1;
        response.off('close', leave);
      }
    },
  };

  /** The company of the page, as the target is proved with. */
  async function companyOf(view: View, claim: URLSearchParams) {
    const search = claim.get('page') ?? '';
    const found = await options.company(view, {
      surfaceId: claim.get('surface') ?? '',
      search: search.length <= 2000 ? search : '',
    });
    return found?.companyId ?? null;
  }
  /** The files that are here already and this person may fill this form from. */
  async function listed(view: View, claim: URLSearchParams) {
    const fields =
      claim.get('mode') === 'document'
        ? (await openedForm(view, claim)).target.fields
        : (await resolveTarget(options, view, claim)).fields;
    const company = options.here && (await companyOf(view, claim));
    return {
      files:
        fields.length > 0 && company
          ? await options.here!.list(view, company)
          : [],
    };
  }

  /** BILL-IN-1: the open form of the claim, as this person, in the company of
   * the page, where they may add the record and its lines. */
  async function openedForm(view: View, claim: URLSearchParams) {
    const unavailable = () => new FileReadRefusal(404, FORM_FILL_UNAVAILABLE);
    const form = openForm(view, claim.get('draft') ?? '');
    if (!options.papers || !form) throw unavailable();
    if ((await companyOf(view, claim)) !== form.company) throw unavailable();
    const whole = await options.papers.targetOf(view, form.entityId);
    if (!whole) throw unavailable();
    const target = form.drawn(whole);
    const types = new Set([
      form.entityId,
      ...target.lines.map(({ entityId }) => entityId),
    ]);
    const creates = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).flatMap((one) =>
      one.lifecycle === 'active' &&
      one.effect.kind === 'createRecordEffect' &&
      types.has(one.effect.entity.targetId)
        ? [one.operationId]
        : [],
    );
    for (const operationId of creates)
      if (
        (await options.operationGateway
          .previewTaskEligibility(view, [operationId], form.company)
          .catch(() => 'ineligible')) !== 'eligible'
      )
        throw new FileReadRefusal(
          403,
          'You cannot save this form, so it cannot be filled.',
        );
    return { form, target };
  }

  async function fill(
    view: View,
    request: IncomingMessage,
    claim: URLSearchParams,
    signal: AbortSignal,
  ): Promise<FormFillAnswer | { readonly laid: true }> {
    if (claim.get('mode') === 'document') {
      const { form, target } = await openedForm(view, claim);
      const { files, notices } = await checked(view, request, claim, signal);
      const { answer } = await readPaper(target, files, options.model, signal);
      const count = answer.lines.reduce(
        (sum, { rows }) => sum + rows.length,
        0,
      );
      if (count > form.room)
        throw new FileReadRefusal(
          413,
          `This paper has ${String(count)} lines, and this form can take ${String(form.room)} more. Nothing was filled in.`,
        );
      const reading = await options.papers!.given(view, {
        entityId: form.entityId,
        company: form.company,
        target,
        answer: { ...answer, notices: [...notices, ...answer.notices] },
      });
      form.lay(
        reading,
        files.map(({ fileName }) => fileName),
        (now, given) =>
          options.papers!.compare(now, {
            entityId: form.entityId,
            company: form.company,
            given,
          }),
      );
      return { laid: true };
    }
    const target = await resolveTarget(options, view, claim);
    if (target.fields.length === 0)
      throw new FileReadRefusal(404, FORM_FILL_UNAVAILABLE);
    const { files, notices } = await checked(view, request, claim, signal);
    const cells = files.some((file) => file.tables);
    const turn = await options.model.read({
      system: fillSystemPrompt(target.formName, target.fields, { cells }),
      parts: fileReadParts(files),
      schema: fillOutputSchema(target.fields, { cells }),
      signal,
    });
    if (turn.stop !== 'end')
      throw new FileReadRefusal(
        422,
        turn.stop === 'refusal'
          ? 'The assistant declined to read this file.'
          : 'The assistant could not finish reading. Try fewer files.',
      );
    const reply = admitReply(target.fields, files, turn.text, target.others);
    return notices.length
      ? { ...reply, notices: [...notices, ...reply.notices] }
      : reply;
  }

  /** The files of the request, checked and scanned; read after every refusal. */
  async function checked(
    view: View,
    request: IncomingMessage,
    claim: URLSearchParams,
    signal: AbortSignal,
  ) {
    const files: FileReadInput[] = [];
    const notices: string[] = [];
    let pages = 0;
    const here = async (ref: string) => {
      const company = options.here && (await companyOf(view, claim));
      const found = company && (await options.here!.read(view, company, ref));
      if (!found)
        throw new FileReadRefusal(
          404,
          'This file is not here any more. Choose another one.',
        );
      notices.push(found.notice);
      return found;
    };
    for (const file of await readFiles(request, signal, here)) {
      const read = await options.intake(file, signal);
      pages += read.pages;
      if (pages > FORM_FILL_LIMITS.pdfPages)
        throw new FileReadRefusal(
          413,
          `Add at most ${String(FORM_FILL_LIMITS.pdfPages)} PDF pages at a time.`,
        );
      files.push(read);
    }
    return { files, notices };
  }
}

const tooLarge = () =>
  new FileReadRefusal(
    413,
    'These files are too large to fill a form from (10 MB each, 12 MB together).',
  );

interface NamedFile {
  readonly fileName: string;
  readonly declaredType: string;
  readonly bytes: Buffer;
}
/** The body: `{"files":[{"name","type","data"}]}`, data in base64, or
 * `{"here"}`: the name of a file that is here already. */
async function readFiles(
  request: IncomingMessage,
  signal: AbortSignal,
  here: (ref: string) => Promise<NamedFile>,
): Promise<readonly NamedFile[]> {
  const chunks: Buffer[] = [];
  let size = Number(request.headers['content-length'] ?? 0);
  if (size > MAX_BODY_BYTES) throw tooLarge();
  size = 0;
  // A stalled upload must not hold one of the few reading places.
  signal.addEventListener('abort', () => request.destroy(), { once: true });
  for await (const chunk of request) {
    size += (chunk as Buffer).length;
    if (size > MAX_BODY_BYTES) throw tooLarge();
    chunks.push(chunk as Buffer);
  }
  let body: unknown;
  try {
    body = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
  } catch {
    body = null;
  }
  const listed = (body as { files?: unknown } | null)?.files;
  if (
    !Array.isArray(listed) ||
    listed.length < 1 ||
    listed.length > FORM_FILL_LIMITS.files
  )
    throw new FileReadRefusal(
      400,
      `Add 1 to ${String(FORM_FILL_LIMITS.files)} files to fill from.`,
    );
  let total = 0;
  const files: NamedFile[] = [];
  for (const entry of listed as unknown[]) {
    const {
      name,
      type,
      data,
      here: ref,
    } = (entry ?? {}) as Record<string, unknown>;
    if (typeof ref === 'string') {
      const found = await here(ref);
      total += found.bytes.length;
      if (total > FORM_FILL_LIMITS.totalBytes) throw tooLarge();
      files.push(found);
      continue;
    }
    if (
      typeof name !== 'string' ||
      typeof type !== 'string' ||
      typeof data !== 'string'
    )
      throw new FileReadRefusal(400, 'The file could not be read. Try again.');
    const bytes = Buffer.from(data, 'base64');
    total += bytes.length;
    if (
      bytes.length > FORM_FILL_LIMITS.fileBytes ||
      total > FORM_FILL_LIMITS.totalBytes
    )
      throw tooLarge();
    files.push({
      fileName: name.replace(/\p{Cc}/gu, ' ').slice(0, 200) || 'file',
      declaredType: type || 'application/octet-stream',
      bytes,
    });
  }
  return files;
}
