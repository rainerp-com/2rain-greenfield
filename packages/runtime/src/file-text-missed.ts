/**
 * FILE-SEARCH-3: what a person reads of files that a search did not look into.
 * The database tells only of files they may open (0499); here it becomes words,
 * the same for a file on a record of any type.
 */

/** `waiting`: nobody has looked yet; `noProgram`: pictures this server cannot
 * read; `unread`: it could not be read, or not all of it. */
export type FileMissedKind = 'waiting' | 'noProgram' | 'unread';

/** What is known of one file that was not read, or not all of it. */
export interface FileMissed {
  readonly missed: FileMissedKind;
  readonly photo: boolean;
  /** Why it gave no words at all. */
  readonly why: string | null;
  /** Its pages that gave none. */
  readonly pages: readonly number[];
  /** What came of looking at those pages as pictures. */
  readonly pictures: string | null;
  readonly hidden: boolean;
  readonly cut: boolean;
}

const WHOLE: Readonly<Record<string, string>> = {
  encrypted: 'it is locked with a password',
  tooLarge: 'it is too large to read',
  damaged: 'it is damaged',
  unknown: 'files of this kind cannot be read',
};
const PHOTO: Readonly<Record<string, string>> = {
  tooLarge: 'the picture is too large to read',
  damaged: 'the picture is damaged',
  unsupported: 'pictures of this kind cannot be read',
};

/** "page 3", "pages 2 to 4 and 9", "pages 1, 3, 5 and 40 more". */
function pagesSaid(pages: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const page of [...pages].sort((a, b) => a - b)) {
    const last = runs.at(-1);
    if (last && page === last[1] + 1) last[1] = page;
    else runs.push([page, page]);
  }
  const shown = runs.slice(0, 3);
  const told = shown.reduce((sum, [from, to]) => sum + to - from + 1, 0);
  const said = shown.flatMap(([from, to]) =>
    from === to
      ? [String(from)]
      : to === from + 1
        ? [String(from), String(to)]
        : [`${String(from)} to ${String(to)}`],
  );
  if (told < pages.length) said.push(`${String(pages.length - told)} more`);
  return `${pages.length === 1 ? 'page' : 'pages'} ${
    said.length === 1
      ? said[0]!
      : `${said.slice(0, -1).join(', ')} and ${said.at(-1)!}`
  }`;
}

/** What stands beside the file in the list of a record's files. */
export function fileMissedWords(file: FileMissed): string {
  const { photo, why, pictures } = file;
  if (why !== null)
    return `Not searched: ${WHOLE[why] ?? 'it could not be read'}.`;
  if (file.missed === 'waiting' && pictures === null)
    return 'Not searched yet: its words are still to be read.';
  if (photo)
    return pictures === 'waiting'
      ? 'Not searched yet: the words in the picture are still to be read.'
      : pictures === 'noProgram'
        ? 'Not searched: words in pictures cannot be read here. Whoever runs this system can add that.'
        : `Not searched: ${PHOTO[pictures ?? ''] ?? 'the picture could not be read'}.`;
  const parts: string[] = [];
  if (pictures !== null && pictures !== 'noWords' && file.pages.length)
    parts.push(
      pictures === 'waiting'
        ? `the words in the pictures on ${pagesSaid(file.pages)} are still to be read`
        : pictures === 'noProgram'
          ? `${pagesSaid(file.pages)} ${file.pages.length === 1 ? 'is a picture' : 'are pictures'}, and words in pictures cannot be read here (whoever runs this system can add that)`
          : `no words could be read on ${pagesSaid(file.pages)}`,
    );
  if (file.cut) parts.push('it is very long, and its end was left out');
  if (file.hidden) parts.push('what is hidden in it was left out');
  return `Not all of it is searched${file.missed === 'waiting' ? ' yet' : ''}: ${parts.join('; ')}.`;
}

/** The reader of files is not on: said once, never beside every file. */
export const NO_FILE_READ =
  'Words inside files are not searched here yet: no file has been read.';

/** The count itself failed; what was found stands beside it. */
export const MISSED_UNKNOWN =
  'Whether every file was searched could not be read just now.';

/** The most files that are told as a number. */
const COUNTED = 100;

/** What stands under the answer of a search, and what the assistant is told. */
export function filesMissedWords(
  files: Readonly<Record<FileMissedKind, number>>,
): readonly string[] {
  const say = (n: number, one: string, many: string) =>
    n === 0
      ? []
      : n === 1
        ? [`1 file on a record you may open ${one}`]
        : [
            `${n > COUNTED ? `More than ${String(COUNTED)}` : String(n)} files on records you may open ${many}`,
          ];
  return [
    ...say(
      files.unread,
      'could not be read, or not all of it.',
      'could not be read, or not all of them.',
    ),
    ...say(
      files.waiting,
      'is not read yet: search again later.',
      'are not read yet: search again later.',
    ),
    ...say(
      files.noProgram,
      'has pictures whose words cannot be read here. Whoever runs this system can add that.',
      'have pictures whose words cannot be read here. Whoever runs this system can add that.',
    ),
  ];
}
