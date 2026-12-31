/**
 * FILE-SEARCH-1: the words of one stored file, each with its place.
 *
 * For a background job, never for a request that saves a file: a manual of a
 * thousand pages takes about 17 seconds. Nothing here reads a database or
 * keeps anything.
 */
import {
  detectFileText,
  FILE_TEXT_LIMITS,
  type FileText,
  type FileTextRefusalCode,
} from '@north-star/runtime/file-text';
import { inClosedWorker } from './closed-worker.js';

/** Rises when a file is read better than before: every file is read again. */
export const FILE_TEXT_READER = 1;

export type FileTextAnswer =
  | { readonly kind: 'read'; readonly text: FileText }
  /** `unknown`: nothing here reads such a file; `tooLarge`: it asks for more
   * time or room than one file gets. Neither changes when asked again. */
  | { readonly kind: 'none'; readonly why: FileTextRefusalCode };

const BOUNDS = Object.freeze({
  output: 64,
  clock: 240,
  cpu: 180,
  memory: 3072,
  heap: 1536,
});

export async function readFileText(
  bytes: Uint8Array,
  /** Its name or its content type: tells a text from what only looks like one. */
  kind: string | null,
  signal?: AbortSignal,
): Promise<FileTextAnswer> {
  const format = detectFileText(bytes, kind);
  if (format === null) return { kind: 'none', why: 'unknown' };
  if (bytes.length > FILE_TEXT_LIMITS.fileBytes)
    return { kind: 'none', why: 'tooLarge' };
  // A photo has no words of its own: the whole of it is unseen until a reader
  // of pictures is allowed (owner question read-scans-and-photos).
  if (format === 'picture')
    return {
      kind: 'read',
      text: {
        format,
        pieces: [],
        gaps: { unseenPages: [1], hidden: false, cut: false },
      },
    };
  const { output, ended } = await inClosedWorker(
    {
      specifier: '@north-star/postgres-provider/document-text-worker',
      args: [format],
      ...BOUNDS,
    },
    bytes,
    signal,
  );
  if (ended === 'bounds') return { kind: 'none', why: 'tooLarge' };
  // Not the file's doing: whoever asked asks again later.
  if (ended) throw new Error('The file text worker did not start');
  const answer = JSON.parse(output) as {
    text?: FileText;
    refused?: { code: FileTextRefusalCode };
  };
  return answer.text
    ? { kind: 'read', text: answer.text }
    : { kind: 'none', why: answer.refused?.code ?? 'damaged' };
}
