import {
  DOCUMENT_CONTENT_TYPES,
  DOCUMENT_PHOTO_MAX_BYTES,
} from '../../canonical-model/src/documents.js';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import { validateDocumentContent } from './document-content.js';
import {
  FileCheckRefusal,
  validateOfficeOrText,
} from './document-file-check.js';
import { pictureToStore } from './small-picture.js';

/** How a JPEG and a PNG begin. */
const PICTURES = [
  ['image/jpeg', Buffer.from('ffd8', 'hex')],
  ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
] as const;
const begins = (bytes: Buffer, begin: Buffer) =>
  bytes.subarray(0, begin.length).equals(begin);
/** Which of the two it begins as, if it was sent as that or as no kind at all. */
const isPicture = (bytes: Buffer, declared: string) =>
  PICTURES.some(
    ([kind, begin]) =>
      begins(bytes, begin) &&
      (declared === kind || declared === 'application/octet-stream'),
  );

/** What a photo may weigh on the way in, where a place takes `most`. */
export const mostOnTheWay = (
  most: number,
  takes: readonly string[] | null,
): number =>
  !takes || takes.includes('image/jpeg')
    ? Math.max(most, DOCUMENT_PHOTO_MAX_BYTES)
    : most;

const isPdf = (bytes: Buffer) =>
  bytes.subarray(0, 5).toString('latin1') === '%PDF-';
const TEXTS = ['text/plain', 'text/csv'];

/** What the file is, by its bytes; refused when it was sent as another of the
 * kinds there are. Windows calls a CSV what it likes, so other words count for
 * nothing. */
async function checkedType(
  bytes: Buffer,
  declared: string,
  fileName: string,
  signal?: AbortSignal,
): Promise<string> {
  if (isPdf(bytes) || PICTURES.some(([, begin]) => begins(bytes, begin)))
    return validateDocumentContent(bytes, declared, signal);
  try {
    const type = await validateOfficeOrText(
      bytes,
      { contentType: declared, fileName },
      signal,
    );
    if (
      declared !== type &&
      (DOCUMENT_CONTENT_TYPES as readonly string[]).includes(declared) &&
      !(TEXTS.includes(type) && TEXTS.includes(declared))
    )
      throw new DocumentRequestError(
        415,
        'This file is not what its name says. Save it again, then add it again.',
      );
    return type;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof FileCheckRefusal)
      throw new DocumentRequestError(415, error.message);
    throw error;
  }
}

/** The endings a kind may have; the first is given to a name that has none of
 * them, so that no computer takes a file for something it is not: a text called
 * `a.hta` is handed back as `a.hta.txt`. */
const ENDINGS: Readonly<Record<string, readonly string[]>> = {
  'application/pdf': ['pdf'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/png': ['png'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': [
    'docx',
  ],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['xlsx'],
  'text/plain': ['txt', 'log', 'md'],
  'text/csv': ['csv'],
};
function named(fileName: string, contentType: string): string {
  const endings = ENDINGS[contentType]!;
  // Windows leaves out dots and spaces at the end of a name.
  const plain = fileName.replace(/[. ]+$/u, '');
  const ending = /\.([^.]*)$/u.exec(plain)?.[1]?.toLowerCase();
  return ending !== undefined && endings.includes(ending)
    ? plain
    : `${plain.slice(0, 175)}.${endings[0]!}`;
}

export interface FileTakenIn {
  readonly bytes: Buffer;
  readonly contentType: string;
  readonly fileName: string;
}

/**
 * FILE-ROOM-1: a file as it goes into the store, for every way in: a photo is
 * made smaller, then what is stored is checked, and must fit the place. The
 * same file always gives the same bytes, so a second try finds the first.
 *
 * `takes`: the kinds of the place, or null for every kind there is.
 */
export async function fileTakenIn(
  file: {
    readonly bytes: Buffer;
    readonly declared: string;
    readonly fileName: string;
  },
  place: { readonly most: number; readonly takes: readonly string[] | null },
  signal?: AbortSignal,
): Promise<FileTakenIn> {
  let { bytes, declared, fileName } = file;
  if (isPicture(bytes, declared)) {
    const made = await pictureToStore(bytes, signal);
    if ('cleaned' in made) bytes = made.cleaned;
    else if ('copy' in made) {
      bytes = made.copy;
      declared = 'image/jpeg';
      // What it was before no longer says anything.
      fileName = fileName.replace(/\.(?:heic|heif|png|webp)$/iu, '');
    } else if ('why' in made && made.why === 'large')
      throw new DocumentRequestError(
        413,
        'This picture is too large to be made smaller here. Save it smaller, then add it again.',
      );
    // A kind the maker cannot read, or a broken one: the check below decides.
  }
  if (bytes.length > place.most)
    throw new DocumentRequestError(413, 'The file exceeds this upload limit.');
  const contentType = await checkedType(bytes, declared, fileName, signal);
  if (place.takes && !place.takes.includes(contentType))
    throw new DocumentRequestError(
      415,
      'This category does not accept that file type.',
    );
  return { bytes, contentType, fileName: named(fileName, contentType) };
}
