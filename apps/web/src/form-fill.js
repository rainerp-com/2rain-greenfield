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
import { admitReply, fileReadParts, fillOutputSchema, fillSystemPrompt, FileReadRefusal, FORM_FILL_LIMITS, } from '../../../packages/runtime/src/file-read.js';
import { DocumentRequestError } from '../../../packages/runtime/src/document-gateway.js';
/** Set only while a page is served beside the composed fill route. */
const formFillOffer = new AsyncLocalStorage();
export const withFormFillOffer = (work) => formFillOffer.run(true, work);
export const formFillOffered = () => formFillOffer.getStore() === true;
export const FORM_FILL_UNAVAILABLE = 'This form cannot be filled from a file here.';
/** Base64 adds a third; names and JSON fit in the rest. */
const MAX_BODY_BYTES = Math.ceil((FORM_FILL_LIMITS.totalBytes * 4) / 3) + 64 * 1024;
const MAX_ACTIVE = 2;
const READ_MILLISECONDS = 120_000;
export function createFormFillRoute(options, resolveTarget) {
    let active = 0;
    return {
        async handle(request, response, url, trusted) {
            response.setHeader('cache-control', 'private, no-store');
            response.setHeader('x-content-type-options', 'nosniff');
            const answer = (status, value) => {
                // A refusal may leave the body unread; let the connection go.
                request.resume();
                response.statusCode = status;
                response.setHeader('content-type', 'application/json; charset=utf-8');
                response.end(JSON.stringify(value));
            };
            if (request.method !== 'POST' ||
                !trusted ||
                url.searchParams.get('formFill') !== 'read') {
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
                answer(200, await options.entry.run({ headers: request.headers }, (view) => fill(view, request, url.searchParams, signal)));
            }
            catch (error) {
                const known = error instanceof FileReadRefusal ||
                    error instanceof DocumentRequestError;
                answer(known ? error.status : 500, {
                    message: known
                        ? error.message
                        : 'The file could not be read. Try again.',
                });
            }
            finally {
                active -= 1;
                response.off('close', leave);
            }
        },
    };
    async function fill(view, request, claim, signal) {
        const target = await resolveTarget(options, view, claim);
        if (target.fields.length === 0)
            throw new FileReadRefusal(404, FORM_FILL_UNAVAILABLE);
        const files = [];
        let pages = 0;
        for (const file of await readFiles(request, signal)) {
            const read = await options.intake(file, signal);
            pages += read.pages;
            if (pages > FORM_FILL_LIMITS.pdfPages)
                throw new FileReadRefusal(413, `Add at most ${String(FORM_FILL_LIMITS.pdfPages)} PDF pages at a time.`);
            files.push(read);
        }
        const cells = files.some((file) => file.tables);
        const turn = await options.model.read({
            system: fillSystemPrompt(target.formName, target.fields, { cells }),
            parts: fileReadParts(files),
            schema: fillOutputSchema(target.fields, { cells }),
            signal,
        });
        if (turn.stop !== 'end')
            throw new FileReadRefusal(422, turn.stop === 'refusal'
                ? 'The assistant declined to read this file.'
                : 'The assistant could not finish reading. Try fewer files.');
        return admitReply(target.fields, files, turn.text, target.others);
    }
}
const tooLarge = () => new FileReadRefusal(413, 'These files are too large to fill a form from (10 MB each, 12 MB together).');
/** The body: `{"files":[{"name","type","data"}]}`, data in base64. */
async function readFiles(request, signal) {
    const chunks = [];
    let size = Number(request.headers['content-length'] ?? 0);
    if (size > MAX_BODY_BYTES)
        throw tooLarge();
    size = 0;
    // A stalled upload must not hold one of the few reading places.
    signal.addEventListener('abort', () => request.destroy(), { once: true });
    for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES)
            throw tooLarge();
        chunks.push(chunk);
    }
    let body;
    try {
        body = JSON.parse(Buffer.concat(chunks, size).toString('utf8'));
    }
    catch {
        body = null;
    }
    const listed = body?.files;
    if (!Array.isArray(listed) ||
        listed.length < 1 ||
        listed.length > FORM_FILL_LIMITS.files)
        throw new FileReadRefusal(400, `Add 1 to ${String(FORM_FILL_LIMITS.files)} files to fill from.`);
    let total = 0;
    return listed.map((entry) => {
        const { name, type, data } = (entry ?? {});
        if (typeof name !== 'string' ||
            typeof type !== 'string' ||
            typeof data !== 'string')
            throw new FileReadRefusal(400, 'The file could not be read. Try again.');
        const bytes = Buffer.from(data, 'base64');
        total += bytes.length;
        if (bytes.length > FORM_FILL_LIMITS.fileBytes ||
            total > FORM_FILL_LIMITS.totalBytes)
            throw tooLarge();
        return {
            fileName: name.replace(/\p{Cc}/gu, ' ').slice(0, 200) || 'file',
            declaredType: type || 'application/octet-stream',
            bytes,
        };
    });
}
