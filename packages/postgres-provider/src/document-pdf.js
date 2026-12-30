import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import { isLabelSize, MAX_LABELS, } from '../../canonical-model/src/label-paper.js';
import { LABEL_TOO_FULL, labelPoints } from './paper-code.js';
export const DOCUMENT_PDF_MAX_BYTES = 1024 * 1024;
export async function renderDocumentPdf(input, signal) {
    if (isLabelSize(input.paper) !== (input.labels !== undefined))
        throw renderRefusal();
    if ((input.labels?.length ?? 1) > MAX_LABELS)
        throw renderRefusal();
    const result = await runRenderer(input, signal);
    if (result === 'full')
        throw new DocumentRequestError(422, LABEL_TOO_FULL);
    if (!(result instanceof Uint8Array) ||
        !result.length ||
        result.length > DOCUMENT_PDF_MAX_BYTES)
        throw renderRefusal();
    return Buffer.from(result);
}
/** Exercise the guest using the same Wasm boundary as a render. */
export async function probeDocumentPdfNetwork(signal) {
    return runRenderer(null, signal);
}
async function runRenderer(input, signal) {
    signal.throwIfAborted();
    if (Buffer.byteLength(JSON.stringify(input)) > 512 * 1024)
        throw renderRefusal();
    const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
    // tsx also loads this source through CJS, where import.meta.resolve is absent.
    // Plain Node uses the production ESM hook for provider-local dependencies.
    const resolveDependency = extension === 'ts'
        ? (name) => pathToFileURL(createRequire(import.meta.url).resolve(name)).href
        : (name) => import.meta.resolve(name);
    const worker = new Worker(new URL(`./document-pdf-worker.${extension}`, import.meta.url), {
        env: {},
        execArgv: [],
        resourceLimits: { maxOldGenerationSizeMb: 40, stackSizeMb: 2 },
        workerData: {
            engine: resolveDependency('quickjs-emscripten'),
            pdfkit: fileURLToPath(resolveDependency('pdfkit/js/pdfkit.standalone.js')),
            input,
            sheet: input && isLabelSize(input.paper) ? labelPoints(input.paper) : null,
            outputLimit: DOCUMENT_PDF_MAX_BYTES,
        },
    });
    let timer;
    let abort;
    try {
        return await new Promise((resolve, reject) => {
            abort = () => reject(signal.reason);
            signal.addEventListener('abort', abort, { once: true });
            timer = setTimeout(() => reject(renderRefusal()), 18_000);
            worker.once('message', resolve);
            worker.once('error', () => reject(renderRefusal()));
            worker.once('exit', () => reject(renderRefusal()));
        });
    }
    finally {
        if (abort)
            signal.removeEventListener('abort', abort);
        clearTimeout(timer);
        await worker.terminate();
    }
}
function renderRefusal() {
    return new DocumentRequestError(422, 'The template could not produce a PDF within the rendering limits.');
}
