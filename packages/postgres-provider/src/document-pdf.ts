import { createRequire } from 'node:module';
import { Worker } from 'node:worker_threads';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import {
  isLabelSize,
  MAX_LABELS,
  type LabelSize,
} from '../../canonical-model/src/label-paper.js';
import { LABEL_TOO_FULL, labelPoints, type DrawnCode } from './paper-code.js';

export interface DocumentPdfInput {
  readonly name: string;
  readonly identity: string | null;
  readonly paper: 'A4' | 'LETTER' | LabelSize;
  readonly ink: string;
  readonly accent: string;
  readonly logoDataUri: string | null;
  readonly pageNumbers: boolean;
  readonly blocks: readonly PdfBlock[];
  /** SCAN-1: on a label size, one label each, instead of `blocks`. */
  readonly labels?: ReadonlyArray<readonly PdfBlock[]>;
  /** YEAR-SLIPS-1: several papers in one file instead of `blocks`, each from a
   * page of its own and with its own page numbers. */
  readonly papers?: readonly PdfPaper[];
}
export interface PdfPaper {
  readonly name: string;
  readonly paper: 'A4' | 'LETTER';
  readonly ink: string;
  readonly accent: string;
  readonly pageNumbers: boolean;
  readonly blocks: readonly PdfBlock[];
}
type PdfBlock =
  | DrawnCode
  | { readonly kind: 'heading' | 'text'; readonly text: string }
  | {
      readonly kind: 'table';
      readonly title: string;
      readonly columns: readonly string[];
      readonly rows: ReadonlyArray<readonly string[]>;
      /** PAPERS-LINKED-1: one more row, under the last, in bold. */
      readonly total?: readonly string[];
      /** PAPERS-LINKED-1: the rows under each row, set in from the left. */
      readonly under?: {
        readonly columns: readonly string[];
        readonly rows: ReadonlyArray<ReadonlyArray<readonly string[]>>;
      };
    };

export const DOCUMENT_PDF_MAX_BYTES = 1024 * 1024;
/** Pages of one paper, as `document-pdf-worker.ts` stops at them; a file of
 * several holds as many for each. */
export const DOCUMENT_PDF_PAPER_PAGES = 20;

export async function renderDocumentPdf(
  input: DocumentPdfInput,
  signal: AbortSignal,
): Promise<Buffer> {
  if (isLabelSize(input.paper) !== (input.labels !== undefined))
    throw renderRefusal();
  if ((input.labels?.length ?? 1) > MAX_LABELS) throw renderRefusal();
  const result = await runRenderer(input, signal);
  if (result === 'full') throw new DocumentRequestError(422, LABEL_TOO_FULL);
  if (
    !(result instanceof Uint8Array) ||
    !result.length ||
    result.length > DOCUMENT_PDF_MAX_BYTES
  )
    throw renderRefusal();
  return Buffer.from(result);
}

/** Exercise the guest using the same Wasm boundary as a render. */
export async function probeDocumentPdfNetwork(signal: AbortSignal) {
  return runRenderer(null, signal);
}

async function runRenderer(
  input: DocumentPdfInput | null,
  signal: AbortSignal,
): Promise<unknown> {
  signal.throwIfAborted();
  if (Buffer.byteLength(JSON.stringify(input)) > 512 * 1024)
    throw renderRefusal();
  const extension = import.meta.url.endsWith('.ts') ? 'ts' : 'js';
  // tsx also loads this source through CJS, where import.meta.resolve is absent.
  // Plain Node uses the production ESM hook for provider-local dependencies.
  const resolveDependency =
    extension === 'ts'
      ? (name: string) =>
          pathToFileURL(createRequire(import.meta.url).resolve(name)).href
      : (name: string) => import.meta.resolve(name);
  const worker = new Worker(
    new URL(`./document-pdf-worker.${extension}`, import.meta.url),
    {
      env: {},
      execArgv: [],
      resourceLimits: { maxOldGenerationSizeMb: 40, stackSizeMb: 2 },
      workerData: {
        engine: resolveDependency('quickjs-emscripten'),
        pdfkit: fileURLToPath(
          resolveDependency('pdfkit/js/pdfkit.standalone.js'),
        ),
        input,
        sheet:
          input && isLabelSize(input.paper) ? labelPoints(input.paper) : null,
        outputLimit: DOCUMENT_PDF_MAX_BYTES,
      },
    },
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    return await new Promise<unknown>((resolve, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
      timer = setTimeout(() => reject(renderRefusal()), 18_000);
      worker.once('message', resolve);
      worker.once('error', () => reject(renderRefusal()));
      worker.once('exit', () => reject(renderRefusal()));
    });
  } finally {
    if (abort) signal.removeEventListener('abort', abort);
    clearTimeout(timer);
    await worker.terminate();
  }
}

function renderRefusal() {
  return new DocumentRequestError(
    422,
    'The template could not produce a PDF within the rendering limits.',
  );
}
