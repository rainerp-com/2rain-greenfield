import { DOCUMENT_PHOTO_MAX_BYTES } from '../../canonical-model/src/documents.js';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';
import { validateDocumentContent } from './document-content.js';
import { pictureToStore } from './small-picture.js';

/** How a JPEG and a PNG begin. */
const PICTURES = [
  ['image/jpeg', Buffer.from('ffd8', 'hex')],
  ['image/png', Buffer.from('89504e470d0a1a0a', 'hex')],
] as const;
/** Which of the two it begins as, if it was sent as that or as no kind at all. */
const isPicture = (bytes: Buffer, declared: string) =>
  PICTURES.some(
    ([kind, begin]) =>
      bytes.subarray(0, begin.length).equals(begin) &&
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
      if (!/\.jpe?g$/iu.test(fileName))
        fileName = `${fileName.replace(/\.[a-z0-9]{1,5}$/iu, '').slice(0, 176)}.jpg`;
    } else if ('why' in made && made.why === 'large')
      throw new DocumentRequestError(
        413,
        'This picture is too large to be made smaller here. Save it smaller, then add it again.',
      );
    // A kind the maker cannot read, or a broken one: the check below decides.
  }
  if (bytes.length > place.most)
    throw new DocumentRequestError(413, 'The file exceeds this upload limit.');
  const contentType = await validateDocumentContent(bytes, declared, signal);
  if (place.takes && !place.takes.includes(contentType))
    throw new DocumentRequestError(
      415,
      'This category does not accept that file type.',
    );
  return { bytes, contentType, fileName };
}
