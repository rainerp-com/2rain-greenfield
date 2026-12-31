/**
 * FILE-TYPES-1: may this file be kept and handed on? For every record type
 * alike. The bytes are looked at in a process of its own (closed-worker.ts):
 * no environment, only its pipes, bounds on memory, work and the clock.
 *
 * It says what a file holds, never whether somebody may add it: the types and
 * sizes a field takes are the design's.
 */
import {
  CSV_CONTENT_TYPE,
  XLSX_CONTENT_TYPE,
} from '@north-star/runtime/file-table';
import { inClosedWorker } from './closed-worker.js';

export const DOCX_CONTENT_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const TEXT_CONTENT_TYPE = 'text/plain';
export type OfficeOrTextContentType =
  | typeof DOCX_CONTENT_TYPE
  | typeof XLSX_CONTENT_TYPE
  | typeof TEXT_CONTENT_TYPE
  | typeof CSV_CONTENT_TYPE;

/** What a person reads: what is wrong, and what to do. */
const SENTENCES = {
  empty: 'This file is empty.',
  tooLarge:
    'This file is larger than 100 MB. Make it smaller or split it, then add it again.',
  damaged:
    'This file is damaged or not complete. Save it again, then add it again.',
  hidden:
    'This file holds something that most programs would not show. Print it to a new PDF, then add that one.',
  encrypted:
    'This file has a password. Save it without one, then add it again.',
  script: 'This PDF holds a program. Print it to a new PDF, then add that one.',
  action:
    'This PDF does something by itself or opens another file. Print it to a new PDF, then add that one.',
  form: 'This PDF is a form that holds a program or sends its answers. Print it to a new PDF, then add that one.',
  fileInside:
    'This PDF has other files inside. Take them out and add them on their own.',
  media:
    'This PDF holds sound, film or a 3D model. Print it to a new PDF, then add that one.',
  link: 'This file has a link to a program, or to a file on a computer or network. Take the link out, then add the file again.',
  tooMuch:
    'This file is too large or too complex to check. Split it, then add the parts.',
  tooManyPages:
    'This PDF has more than 5,000 pages. Split it, then add the parts.',
  oldOffice:
    'This file was saved by an old Office program. Save it as .docx or .xlsx, then add it again.',
  notOffice:
    'This is no Word (.docx) or Excel (.xlsx) file. Save it as .docx, .xlsx or PDF, then add it again.',
  template: 'This is a template. Save it as .docx or .xlsx, then add it again.',
  macros:
    'This file holds macros. Save it as .docx or .xlsx, without macros, then add it again.',
  programInside:
    'This file holds an object of another program. Take it out or save the file as PDF, then add it again.',
  outside:
    'This file fetches something from outside when it is opened. Take that out or save the file as PDF, then add it again.',
  outsideTemplate:
    'This file uses a template that stands elsewhere. Save it as PDF, or set its template to Normal, then add it again.',
  wrongName:
    'The end of the file name does not fit what the file holds. Give it the right ending (.txt, .csv, .docx, .xlsx, .pdf, .jpg or .png), then add it again.',
  encoding:
    'This text is not saved as UTF-8. Save it again as UTF-8 (in Excel: "CSV UTF-8"), then add it again.',
  notText: 'This is no text file.',
  webPage: 'This is a web page, not a text. Save it as PDF, then add it again.',
} as const;
export type FileCheckCode = keyof typeof SENTENCES;

/** The file is refused; `message` is a sentence for the person who adds it. */
export class FileCheckRefusal extends Error {
  readonly code: FileCheckCode;
  constructor(code: FileCheckCode) {
    super(SENTENCES[code]);
    this.name = 'FileCheckRefusal';
    this.code = code;
  }
}

const TEXT_ENDINGS = ['txt', 'text', 'log', 'md', 'csv', 'tsv'];
const ENDINGS: Readonly<Record<string, readonly string[]>> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg', 'jpe', 'jfif'],
  'image/png': ['png'],
  [DOCX_CONTENT_TYPE]: ['docx'],
  [XLSX_CONTENT_TYPE]: ['xlsx'],
  [TEXT_CONTENT_TYPE]: TEXT_ENDINGS,
  [CSV_CONTENT_TYPE]: TEXT_ENDINGS,
};

/**
 * Refuses a name whose ending is not that of the content: the ending chooses
 * the program that opens a file, so a text called .hta is a program. No ending,
 * one of figures alone ("Rev 2.3") or with room in it ("Mr. Smith") is no
 * program's. Windows leaves out dots
 * and spaces at the end, and signs that do not show are left out here.
 */
export function checkFileName(
  fileName: string | null,
  contentType: string,
): void {
  const bare = (fileName ?? '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .replace(/[\s.]+$/u, '');
  const ending = /\.([^.]*)$/u.exec(bare)?.[1]?.toLowerCase();
  if (ending === undefined || /^\d+$|\s/u.test(ending)) return;
  if (!ENDINGS[contentType]?.includes(ending))
    throw new FileCheckRefusal('wrongName');
}

export const CHECKED_FILE_MAX_BYTES = 100 * 1024 * 1024;

/** Megabytes, and seconds. Most files are small and get little, so a small file
 * made to cost much is ended soon; measured, see the record of FILE-TYPES-1. */
const SMALL_FILE = 512 * 1024;
const SMALL = { output: 1, clock: 5, cpu: 4, memory: 1024, heap: 192 } as const;
const LARGE = {
  output: 1,
  clock: 60,
  cpu: 45,
  memory: 3072,
  heap: 1024,
} as const;

async function check(
  worker: 'document-pdf-worker' | 'document-office-worker',
  args: readonly string[],
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<{ readonly pages?: number; readonly type?: string }> {
  if (bytes.length === 0) throw new FileCheckRefusal('empty');
  if (bytes.length > CHECKED_FILE_MAX_BYTES)
    throw new FileCheckRefusal('tooLarge');
  const { output, ended } = await inClosedWorker(
    {
      specifier: `@north-star/postgres-provider/${worker}`,
      args,
      ...(bytes.length > SMALL_FILE ? LARGE : SMALL),
    },
    bytes,
    signal,
  );
  // Out of memory ends the worker like any failure, so a file is never let
  // through because its check did not come to an end.
  if (ended) throw new FileCheckRefusal('tooMuch');
  if (!output) throw new FileCheckRefusal('damaged');
  const answer = JSON.parse(output) as {
    pages?: number;
    type?: string;
    refused?: string;
  };
  if (answer.refused !== undefined)
    throw new FileCheckRefusal(
      answer.refused in SENTENCES
        ? (answer.refused as FileCheckCode)
        : 'damaged',
    );
  return answer;
}

/** Refuses an unsafe PDF (FileCheckRefusal); answers how many pages it has. */
export async function validatePdf(
  bytes: Uint8Array,
  signal?: AbortSignal,
): Promise<number> {
  const { pages } = await check('document-pdf-worker', [], bytes, signal);
  if (!pages) throw new FileCheckRefusal('damaged');
  return pages;
}

/**
 * Refuses (FileCheckRefusal) what is no safe Word, Excel, text or CSV file, and
 * answers what it is. The bytes alone say Word, Excel or text; between text and
 * CSV, which look alike, the name or the declared type chooses. The ending of
 * the name must fit (`checkFileName`).
 */
export async function validateOfficeOrText(
  bytes: Uint8Array,
  named: { readonly contentType: string; readonly fileName: string | null },
  signal?: AbortSignal,
): Promise<OfficeOrTextContentType> {
  const { type } = await check('document-office-worker', [], bytes, signal);
  const isCsv =
    /^text\/csv\b/iu.test(named.contentType) ||
    /\.csv$/iu.test(named.fileName ?? '');
  const found =
    type === 'word'
      ? DOCX_CONTENT_TYPE
      : type === 'excel'
        ? XLSX_CONTENT_TYPE
        : type === 'text'
          ? isCsv
            ? CSV_CONTENT_TYPE
            : TEXT_CONTENT_TYPE
          : null;
  if (found === null) throw new FileCheckRefusal('damaged');
  checkFileName(named.fileName, found);
  return found;
}
