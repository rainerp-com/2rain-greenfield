/**
 * FILL-FROM-FILE-2: checks and scans a file that is READ, never attached.
 *
 * PDF, JPEG and PNG pass the check every upload passes; a CSV or XLSX is
 * parsed by code in its own bounded worker. The bytes stay in memory for the
 * request: there is no stage, no row and nothing to clean up. Attaching stays
 * PDF, JPEG and PNG only (`validateDocumentContent`).
 */
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import {
  checkFileSize,
  detectSpreadsheet,
  FILE_TABLE_LIMITS,
  FileTableRefusal,
  type FileTableLimits,
  type FileTables,
} from '@north-star/runtime/file-table';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import {
  FileReadRefusal,
  type FileIntake,
  type FileReadContentType,
} from '../../runtime/src/file-read.js';
import {
  documentDigest,
  validateDocumentContent,
  validatePdf,
  type DocumentScanner,
} from './document-content.js';

export function fileIntake(scanner: Pick<DocumentScanner, 'scan'>): FileIntake {
  return async ({ fileName, declaredType, bytes }, signal) => {
    const format = detectSpreadsheet(bytes, declaredType, fileName);
    let tables: FileTables | null = null;
    let contentType: FileReadContentType;
    if (format) {
      tables = await readSpreadsheet(bytes, format, signal);
      contentType = tables.contentType;
    } else
      try {
        contentType = (await validateDocumentContent(
          bytes,
          declaredType,
          signal,
        )) as FileReadContentType;
      } catch (error) {
        if (error instanceof DocumentRequestError && error.status === 415)
          throw new FileReadRefusal(
            415,
            'Choose a valid PDF, JPEG, PNG, CSV or Excel (.xlsx) file.',
          );
        throw error;
      }
    const digest = documentDigest(bytes);
    const verdict = await scanner.scan({ bytes, digest, contentType, signal });
    if (verdict.clean !== true || verdict.digest !== digest)
      throw new FileReadRefusal(
        422,
        'This file did not pass the safety check and was not read.',
      );
    return {
      contentType,
      fileName,
      bytes,
      tables,
      pages:
        contentType === 'application/pdf'
          ? await validatePdf(bytes, signal)
          : 0,
    };
  };
}

const TOO_COMPLEX =
  'This spreadsheet took too long or too much memory to read. Remove what the form does not need, then try again.';
/** 500 rows of 64 cells on 5 sheets are far below the first; EXCEL-IN-1: 5,000
 * rows of 64 cells need the second (measured: 150,000 cells are 6 MB, 0.8 s). */
const OUTPUT_MAX = 8 * 1024 * 1024;
const OUTPUT_MAX_OF_MANY = 32 * 1024 * 1024;

/**
 * Parses one spreadsheet in a worker with no environment and only its pipes:
 * `prlimit` bounds memory (1 GiB) and CPU (4 s), a 5 s clock ends it. Nothing
 * in the file is evaluated.
 */
export async function readSpreadsheet(
  bytes: Buffer,
  format: 'csv' | 'xlsx' | 'ole',
  signal?: AbortSignal,
  allowed: FileTableLimits = FILE_TABLE_LIMITS,
): Promise<FileTables> {
  signal?.throwIfAborted();
  const outputMax =
    allowed.rows > FILE_TABLE_LIMITS.rows ? OUTPUT_MAX_OF_MANY : OUTPUT_MAX;
  try {
    checkFileSize(bytes.length, allowed);
  } catch (error) {
    throw byName(error);
  }
  const specifier = '@north-star/postgres-provider/document-sheet-worker';
  // The production loader resolves from the source twin of a compiled module.
  const workerPath =
    typeof import.meta.resolve === 'function'
      ? fileURLToPath(import.meta.resolve(specifier))
      : createRequire(import.meta.url).resolve(specifier);
  const limits = ['--as=1073741824', '--cpu=4', '--core=0'];
  const worker = spawn(
    'prlimit',
    [
      ...limits,
      '--',
      process.execPath,
      '--jitless',
      '--max-old-space-size=384',
      workerPath,
      format,
      JSON.stringify(allowed),
    ],
    { stdio: ['pipe', 'pipe', 'ignore'], env: {} },
  );
  const stop = () => {
    worker.kill('SIGKILL');
  };
  const timer = setTimeout(stop, 5000);
  signal?.addEventListener('abort', stop, { once: true });
  try {
    const output = await new Promise<string | null>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      worker.once('error', reject);
      worker.stdout.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > outputMax) stop();
        else chunks.push(chunk);
      });
      worker.once('close', (code) =>
        resolve(
          code === 0 && size <= outputMax
            ? Buffer.concat(chunks).toString('utf8')
            : null,
        ),
      );
      worker.stdin.on('error', () => undefined);
      worker.stdin.end(bytes);
    });
    signal?.throwIfAborted();
    const answer = output
      ? (JSON.parse(output) as {
          tables?: FileTables;
          refused?: { code: string; message: string };
        })
      : null;
    if (answer?.tables) return answer.tables;
    throw new FileReadRefusal(422, answer?.refused?.message ?? TOO_COMPLEX);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

const byName = (error: unknown) =>
  error instanceof FileTableRefusal
    ? new FileReadRefusal(422, error.message)
    : error;
