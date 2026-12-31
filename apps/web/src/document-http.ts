import { requestDeadline } from '../../../packages/runtime/src/request-deadline.js';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AuthenticatedRequestRuntimeEntryAdapter } from '@north-star/runtime/request-runtime-view';
import {
  DocumentRequestError,
  DOCUMENT_PAGE_SIZE,
  documentDeadline,
  type DocumentGateway,
} from '../../../packages/runtime/src/document-gateway.js';
import { papersBack } from './row-papers.js';
import { labelledThing } from '../../../packages/runtime/src/label-address.js';
import { displayInstant } from './date-time-field.js';
import {
  DOCUMENT_BLOB_MAX_BYTES,
  DOCUMENT_LARGE_BYTES,
  DOCUMENT_RESPONSE_MILLISECONDS,
  transferMilliseconds,
} from '../../../packages/canonical-model/src/documents.js';

/** The header the page's script sends its form token in. */
export const CSRF_REQUEST_HEADER = 'x-erp-csrf';

/**
 * What an upload request names in its query. The page's script builds the
 * same names; a test holds the two together.
 */
export function uploadQueryParameters(url: URL) {
  return {
    retryKey: url.searchParams.get('retryKey') ?? '',
    fieldId: url.searchParams.get('field'),
    categoryId: url.searchParams.get('category'),
    fileName: url.searchParams.get('fileName') ?? '',
  };
}

/** SCAN-1: the address this person reached us by, for the QR code on a label.
 * Only a machine of one's own is reached without TLS. */
function ownAddress({ headers }: IncomingMessage): string {
  const host = String(headers.host ?? '');
  if (!/^[a-z0-9.-]{1,253}(?::\d{1,5})?$/iu.test(host))
    throw new DocumentRequestError(400, 'The address of this page is unknown.');
  const local = /^(?:localhost|127\.0\.0\.1)(?::|$)/iu.test(host);
  return `${local ? 'http' : 'https'}://${host.toLowerCase()}`;
}

/** FILE-ROOM-1: what a browser shows in the page; all else is only saved. */
const SHOWN = /^(?:application\/pdf|image\/(?:jpeg|png))$/u;

/** More than two pages of them; whoever comes after is told that it is busy. */
const PICTURES_WAITING = 64;

export function mountDocumentHttp(
  entry: AuthenticatedRequestRuntimeEntryAdapter,
  gateway: DocumentGateway,
  responseMilliseconds = DOCUMENT_RESPONSE_MILLISECONDS,
  receiptRootKids: readonly string[] = [],
) {
  let reads = 0;
  let writes = 0;
  // FILE-ROOM-1: a place of its own for a large file, for minutes at a time.
  let large = false;
  let largeOut = false;
  // OUTSIDE-1: a page of pictures asks for all of them at once. They have one
  // place of their own and wait for it, so none is refused as busy and nobody's
  // download waits behind them.
  let drawing = false;
  const queue: (() => void)[] = [];
  const turnOf = (response: ServerResponse, patience: number) =>
    new Promise<boolean>((resolve) => {
      if (!drawing) {
        drawing = true;
        return resolve(true);
      }
      if (queue.length >= PICTURES_WAITING) return resolve(false);
      const leave = (mine: boolean) => {
        clearTimeout(timer);
        response.off('close', gone);
        const at = queue.indexOf(go);
        if (at >= 0) queue.splice(at, 1);
        resolve(mine);
      };
      const go = () => leave(true);
      const gone = () => leave(false);
      const timer = setTimeout(gone, patience);
      response.once('close', gone);
      queue.push(go);
    });
  /** The next one's turn; with nobody waiting the place is free. */
  const passOn = () => {
    const next = queue.shift();
    if (next) next();
    else drawing = false;
  };

  return async (
    request: IncomingMessage,
    response: ServerResponse,
    url: URL,
    sameOrigin: boolean,
  ) => {
    const mode = url.searchParams.get('mode');
    const upload = request.method === 'POST' && mode === 'upload';
    const generate =
      request.method === 'POST' && mode === 'generate' && gateway.generate;
    const templatePreview =
      request.method === 'GET' &&
      mode === 'template-preview' &&
      gateway.previewTemplate;
    // SCAN-1: labels to print, of one record or of several.
    const labels =
      request.method === 'GET' && mode === 'labels' && gateway.labels;
    // YEAR-SLIPS-1: the papers a report makes for its rows.
    const papersPrint =
      request.method === 'GET' && mode === 'report-papers' && gateway.rowPapers;
    const papersMake =
      request.method === 'POST' &&
      mode === 'report-papers-make' &&
      gateway.rowPapers;
    const statements = gateway.statements;
    const statementIssue =
      request.method === 'POST' && mode === 'statement-issue' && statements;
    const statementResume =
      request.method === 'POST' && mode === 'statement-resume' && statements;
    const statementPreview =
      request.method === 'GET' && mode === 'statement-preview' && statements;
    const statementDownload =
      request.method === 'GET' && mode === 'statement-download' && statements;
    const byteRead =
      request.method === 'GET' && (mode === 'download' || mode === 'preview');
    /** OUTSIDE-1: one picture on a page for people outside: the small copy they
     * get of it, never the file itself. */
    const outsidePicture = request.method === 'GET' && mode === 'picture';
    /** FILE-ROOM-1: a stored picture as a list shows it. */
    const listPicture = request.method === 'GET' && mode === 'small';
    const picture = outsidePicture || listPicture;
    const list = request.method === 'GET' && mode === 'list';
    // FILE-OFF-1: what was taken off, and the two presses.
    const changes =
      request.method === 'GET' && mode === 'changes' && gateway.fileChanges;
    const turn =
      request.method === 'POST' &&
      (mode === 'take-off' || mode === 'put-back') &&
      gateway.turnFile;
    const signatureReceipt =
      request.method === 'GET' &&
      mode === 'signature-receipt' &&
      gateway.signatureBundle;
    response.setHeader('cache-control', 'private, no-store');
    response.setHeader(
      'content-security-policy',
      "default-src 'none'; sandbox; frame-ancestors 'none'",
    );
    response.setHeader('x-content-type-options', 'nosniff');
    const write =
      upload ||
      Boolean(
        generate || statementIssue || statementResume || turn || papersMake,
      );
    const read =
      byteRead ||
      Boolean(
        templatePreview ||
        labels ||
        papersPrint ||
        statementPreview ||
        statementDownload ||
        signatureReceipt,
      );
    if (
      !(write || read || picture || list || changes) ||
      (write && !sameOrigin)
    ) {
      documentError(
        response,
        write ? 403 : 405,
        'This file request is unavailable.',
      );
      return;
    }
    const length = request.headers['content-length'];
    const sent = length ? Number(length) : DOCUMENT_BLOB_MAX_BYTES;
    const isLarge = upload && !(sent <= DOCUMENT_LARGE_BYTES);
    // Making papers can take long; whoever makes them counts how many do so at
    // once, and no upload waits for them.
    const counted = write && !papersMake;
    if (
      (counted && (isLarge ? large : writes >= 2)) ||
      (read && reads >= 2) ||
      (picture && !(await turnOf(response, responseMilliseconds)))
    ) {
      if (response.destroyed) return;
      response.setHeader('retry-after', '1');
      documentError(response, 429, 'File transfers are busy. Try again.');
      return;
    }
    let isLargeOut = false;
    if (isLarge) large = true;
    else if (counted) writes++;
    if (read) reads++;
    const controller = new AbortController();
    let publicationCommitting = false;
    // FILE-ROOM-1: a large file is longer under way.
    const allowed =
      responseMilliseconds +
      (upload ? transferMilliseconds(sent || DOCUMENT_BLOB_MAX_BYTES) : 0);
    const deadline = documentDeadline(
      controller.signal,
      undefined,
      () => {
        publicationCommitting = true;
      },
      allowed,
    );
    let settle: () => void;
    const responseDone = new Promise<void>((resolve) => {
      settle = resolve;
    });
    const close = () => {
      controller.abort(
        new DocumentRequestError(408, 'The file response expired.'),
      );
      settle();
    };
    response.once('close', close);
    response.once('finish', () => settle());
    const expire = () => {
      if (publicationCommitting) return;
      controller.abort(
        new DocumentRequestError(408, 'The file response expired.'),
      );
      if (response.headersSent) response.destroy();
      else documentError(response, 408, 'The file response expired.');
      // One that never got a connection neither finishes nor closes.
      settle();
    };
    let timer = setTimeout(expire, allowed);
    const { remainingMilliseconds } = deadline;

    try {
      const target = {
        surfaceId: url.searchParams.get('surface') ?? '',
        recordId: url.searchParams.get('record') ?? '',
        companyId: url.searchParams.get('company'),
      };
      await requestDeadline.run(remainingMilliseconds, () =>
        entry.run({ headers: request.headers }, async (view) => {
          remainingMilliseconds();
          const statementSelection = {
            surfaceId: target.surfaceId,
            companyId: target.companyId ?? '',
            partyId: target.recordId,
            currency: url.searchParams.get('currency') ?? '',
            templateId: url.searchParams.get('template') ?? '',
          };
          const digest = url.searchParams.get('review') ?? '';
          if (statements && (statementIssue || statementResume)) {
            const captureId = statementIssue
              ? await statementIssue.capture(
                  view,
                  statementSelection,
                  digest,
                  url.searchParams.get('occurrence') ?? '',
                  url.searchParams.get('predecessor'),
                  deadline,
                )
              : target.recordId;
            const metadata = await statements.publish(
              view,
              statementSelection.companyId,
              captureId,
              deadline,
            );
            const back = url.searchParams.get('back');
            if (back && back.startsWith('/?') && !/[\r\n]/u.test(back)) {
              response.writeHead(303, { location: back });
              return response.end();
            }
            return json(response, 201, { captureId, ...metadata });
          }
          if (statementPreview) {
            const bytes = await statementPreview.preview(
              view,
              statementSelection,
              digest,
              deadline,
            );
            remainingMilliseconds();
            response.setHeader('content-type', 'application/pdf');
            response.setHeader('content-length', bytes.length);
            response.setHeader(
              'content-disposition',
              'inline; filename="statement-preview.pdf"',
            );
            return response.end(bytes);
          }
          if (statementDownload) {
            await statementDownload.download(
              view,
              statementSelection.companyId,
              target.recordId,
              (metadata, bytes) => {
                remainingMilliseconds();
                const filename = encodeURIComponent(
                  metadata.fileName,
                ).replaceAll("'", '%27');
                response.setHeader('content-type', metadata.contentType);
                response.setHeader('content-length', metadata.byteLength);
                response.setHeader(
                  'content-disposition',
                  `attachment; filename*=UTF-8''${filename}`,
                );
                response.end(bytes);
              },
              deadline,
            );
            return;
          }
          if (signatureReceipt) {
            const outcome = url.searchParams.get('outcome') ?? '';
            const { bytes } = await signatureReceipt.call(
              gateway,
              view,
              target,
              outcome,
              receiptRootKids,
            );
            remainingMilliseconds();
            response.setHeader('content-type', 'application/zip');
            response.setHeader('content-length', bytes.length);
            response.setHeader(
              'content-disposition',
              `attachment; filename="signed-receipt-${outcome.replaceAll('-', '').slice(0, 8)}.zip"`,
            );
            return response.end(bytes);
          }
          if (changes) {
            const told = await changes.call(gateway, view, target, deadline);
            if (!told)
              throw new DocumentRequestError(
                404,
                'This attachment or record is unavailable.',
              );
            remainingMilliseconds();
            const { zone, ...rest } = told;
            return json(response, 200, {
              ...rest,
              files: told.files.map((file) => ({
                ...file,
                turns: file.turns.map(({ by, elsewhere, at, ...one }) => ({
                  ...one,
                  when:
                    displayInstant(at, zone) + (zone === 'UTC' ? ' UTC' : ''),
                  who:
                    by ??
                    (elsewhere
                      ? 'somebody at another company'
                      : 'name not known'),
                })),
              })),
            });
          }
          if (turn) {
            await turn.call(
              gateway,
              view,
              target,
              {
                linkId: url.searchParams.get('link') ?? '',
                off: mode === 'take-off',
                seen: Number(url.searchParams.get('seen') ?? 'none'),
                // Not in the address, which servers on the way write down.
                reason: await reasonOf(request, remainingMilliseconds),
              },
              deadline,
            );
            return json(response, 200, {});
          }
          if (generate) {
            const metadata = await generate.call(
              gateway,
              view,
              target,
              url.searchParams.get('template') ?? '',
              url.searchParams.get('retryKey') ?? '',
              controller.signal,
              deadline,
              url.searchParams.get('without'),
            );
            if (!publicationCommitting) remainingMilliseconds();
            return json(response, 201, metadata);
          }
          if (papersMake) {
            const all = (name: string) => url.searchParams.getAll(name);
            const back = url.searchParams.get('back') ?? '';
            const returns = back.startsWith('/?') && !/[\r\n]/u.test(back);
            const outcome = await papersMake
              .make(
                view,
                {
                  queryId: url.searchParams.get('report') ?? '',
                  company: target.companyId ?? '',
                  parameters: {
                    ...Object.fromEntries(
                      ['from', 'through', 'days'].flatMap((name) => {
                        const value = url.searchParams.get(name);
                        return value === null ? [] : [[name, value]];
                      }),
                    ),
                    ...(all('also').length && { also: all('also') }),
                  },
                },
                {
                  digest: url.searchParams.get('review') ?? '',
                  last: url.searchParams.get('last'),
                },
                deadline,
              )
              .then(({ kind }) => kind)
              .catch((error: unknown) => {
                // Without a page to go back to it is told as it is.
                if (!(error instanceof DocumentRequestError) || !returns)
                  throw error;
                // The look it goes back to says why, as it reads it now.
                return error.status === 409
                  ? 'changed'
                  : error.status === 429
                    ? 'busy'
                    : 'failed';
              });
            if (!returns) return json(response, 200, { outcome });
            response.writeHead(303, { location: papersBack(back, outcome) });
            return response.end();
          }
          if (papersPrint) {
            const bytes = await papersPrint.print(
              view,
              target.companyId ?? '',
              url.searchParams.getAll('paper'),
              deadline,
            );
            remainingMilliseconds();
            response.setHeader('content-type', 'application/pdf');
            response.setHeader('content-length', bytes.length);
            response.setHeader(
              'content-disposition',
              'inline; filename="papers.pdf"',
            );
            return response.end(bytes);
          }
          if (labels) {
            const bytes = await labels.call(
              gateway,
              view,
              {
                surfaceId: target.surfaceId,
                companyId: target.companyId,
                of: url.searchParams.getAll('record').map(labelledThing),
                copies: Number(url.searchParams.get('copies') ?? '1'),
                origin: ownAddress(request),
              },
              url.searchParams.get('template') ?? '',
              controller.signal,
              deadline,
            );
            remainingMilliseconds();
            response.setHeader('content-type', 'application/pdf');
            response.setHeader('content-length', bytes.length);
            response.setHeader(
              'content-disposition',
              'inline; filename="labels.pdf"',
            );
            return response.end(bytes);
          }
          if (templatePreview) {
            const bytes = await templatePreview.call(
              gateway,
              view,
              target,
              url.searchParams.get('template') ?? '',
              controller.signal,
              deadline,
            );
            remainingMilliseconds();
            response.setHeader('content-type', 'application/pdf');
            response.setHeader('content-length', bytes.length);
            response.setHeader(
              'content-disposition',
              'inline; filename="template-preview.pdf"',
            );
            return response.end(bytes);
          }
          if (upload) {
            const metadata = await gateway.upload(
              view,
              target,
              {
                ...uploadQueryParameters(url),
                contentType:
                  request.headers['content-type'] ?? 'application/octet-stream',
              },
              async (maximumBytes) => {
                const length = request.headers['content-length'];
                if (length && Number(length) > maximumBytes)
                  throw new DocumentRequestError(
                    413,
                    'The file exceeds this upload limit.',
                  );
                const chunks: Buffer[] = [];
                let size = 0;
                for await (const chunk of request.iterator({
                  destroyOnReturn: false,
                })) {
                  remainingMilliseconds();
                  const bytes = Buffer.isBuffer(chunk)
                    ? chunk
                    : Buffer.from(chunk);
                  size += bytes.length;
                  if (size > maximumBytes)
                    throw new DocumentRequestError(
                      413,
                      'The file exceeds this upload limit.',
                    );
                  chunks.push(bytes);
                }
                return Buffer.concat(chunks, size);
              },
              controller.signal,
              deadline,
            );
            if (!publicationCommitting) remainingMilliseconds();
            return json(response, 201, metadata);
          }
          if (list) {
            const after = url.searchParams.get('after');
            const limit = Number(
              url.searchParams.get('limit') ?? DOCUMENT_PAGE_SIZE,
            );
            if (
              !Number.isInteger(limit) ||
              limit < 1 ||
              limit > DOCUMENT_PAGE_SIZE
            )
              throw new DocumentRequestError(400, 'Invalid file page size.');
            const rows = await gateway.list(
              view,
              target,
              { after, limit: limit + 1, searched: true },
              deadline,
            );
            // FILE-SEARCH-3: where nothing reads files it is said once.
            if (rows.some((row) => row.notSearched === null))
              response.setHeader('x-files-unread', '1');
            if (rows.length > limit)
              response.setHeader(
                'x-next-document-link',
                rows[limit - 1]!.linkId,
              );
            // FILE-ROOM-1: people are told before the room is full.
            const used =
              after === null ? await gateway.roomUsed?.(view, target) : null;
            if (typeof used === 'number')
              response.setHeader('x-file-room', String(used));
            // FILE-OFF-1: said with the list, so that no page asks for it.
            if (after === null && (await gateway.takesFilesOff?.(view)))
              response.setHeader('x-files-off', '1');
            remainingMilliseconds();
            return json(
              response,
              200,
              rows
                .slice(0, limit)
                .map(({ notSearched, ...row }) =>
                  notSearched ? { ...row, notSearched } : row,
                ),
            );
          }
          if (picture) {
            const link = url.searchParams.get('link') ?? '';
            const version = url.searchParams.get('version') ?? '';
            const small = listPicture
              ? await gateway.listPicture?.(
                  view,
                  target,
                  link,
                  version,
                  deadline,
                )
              : await gateway.smallPicture?.(
                  view,
                  target,
                  url.searchParams.get('outside') ?? '',
                  link,
                  version,
                  false,
                  deadline,
                );
            if (!small || 'why' in small)
              throw new DocumentRequestError(
                404,
                'This attachment or record is unavailable.',
              );
            remainingMilliseconds();
            response.setHeader('content-type', 'image/jpeg');
            response.setHeader('content-length', small.copy.length);
            return void response.end(small.copy);
          }
          await gateway.read(
            view,
            target,
            url.searchParams.get('link') ?? '',
            url.searchParams.get('version') ?? '',
            (metadata, bytes) => {
              remainingMilliseconds();
              // As on the way in: two slow lines never stop what others open.
              if (bytes.length > DOCUMENT_LARGE_BYTES) {
                if (largeOut)
                  throw new DocumentRequestError(
                    429,
                    'Another large file is under way. Try again in a minute.',
                  );
                largeOut = true;
                isLargeOut = true;
                reads--;
              }
              clearTimeout(timer);
              timer = setTimeout(
                expire,
                responseMilliseconds + transferMilliseconds(bytes.length),
              );
              const filename = encodeURIComponent(metadata.fileName).replaceAll(
                "'",
                '%27',
              );
              response.setHeader('content-type', metadata.contentType);
              response.setHeader('content-length', metadata.byteLength);
              response.setHeader(
                'content-disposition',
                `${mode === 'preview' && SHOWN.test(metadata.contentType) ? 'inline' : 'attachment'}; filename*=UTF-8''${filename}`,
              );
              response.end(bytes);
            },
            deadline,
          );
        }),
      );
    } catch (error) {
      if (!response.headersSent) {
        const refusal =
          error instanceof DocumentRequestError
            ? error
            : new DocumentRequestError(
                404,
                'This attachment or record is unavailable.',
              );
        documentError(response, refusal.status, refusal.message, refusal.ask);
      }
    } finally {
      await responseDone;
      clearTimeout(timer);
      response.off('close', close);
      if (isLarge) large = false;
      else if (counted) writes--;
      if (isLargeOut) largeOut = false;
      else if (read) reads--;
      if (picture) passOn();
    }
  };
}

/** The reason as plain text: 500 characters are at most 2,000 bytes. */
async function reasonOf(
  request: IncomingMessage,
  remainingMilliseconds: () => number,
): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    remainingMilliseconds();
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += bytes.length;
    if (size > 8_000)
      throw new DocumentRequestError(
        422,
        'Say why the file is taken off, in 1 to 500 characters.',
      );
    chunks.push(bytes);
  }
  return Buffer.concat(chunks, size).toString('utf8');
}

function json(response: ServerResponse, status: number, value: unknown) {
  response.statusCode = status;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.end(JSON.stringify(value));
}

function documentError(
  response: ServerResponse,
  status: number,
  message: string,
  ask?: DocumentRequestError['ask'],
) {
  if (response.destroyed) return;
  response.setHeader('connection', 'close');
  json(response, status, { message, ...ask });
}
