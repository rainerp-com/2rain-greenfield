/**
 * OUTSIDE-1, looking further in the records of a page: more of them, narrowed
 * by a shown choice, or found by a word. It works without script, so all of it
 * stands in the address of the page: `list` which view of the page, counted
 * from one; `find` the words; `by:<name>` what was chosen of a field, in the
 * words that people read; `after` where it goes on. One view of a page at a
 * time. What does not fit the page of now is not looked at.
 *
 * The public site and the preview for staff both ask and draw by this file.
 */

/** What a view lets people choose by: without `words` it is a yes or a no. */
export interface OutsideNarrow {
  readonly name: string;
  readonly label: string;
  readonly words?: readonly string[];
}
export interface OutsideLooking {
  readonly narrow?: readonly OutsideNarrow[];
  readonly search?: boolean;
}
/** What was asked of the one view, as the reader takes it. */
export interface OutsideAsked {
  readonly search?: string;
  readonly by?: Readonly<Record<string, string>>;
}
/** One view of a page and how people look further in it. */
export interface OutsideSeek {
  /** Its place among the views of the page. */
  readonly list: number;
  readonly narrow: readonly OutsideNarrow[];
  readonly search: boolean;
  readonly asked: OutsideAsked;
  /** The form is sent here, with these beside what somebody chose. */
  readonly action: string;
  readonly kept: readonly (readonly [string, string])[];
  /** Where there are more, and, on such a page, the beginning again. */
  readonly next: string | null;
  readonly start: string | null;
  /** The record that it went on from is not shown any more. */
  readonly changed: boolean;
}

/** As long as the reader looks (migration `outside_more`). */
export const MOST_SEARCHED = 80;
export const YES_NO = ['yes', 'no'] as const;
/** The longest that a form or a link of a page makes of what is asked, in the
 * letters of an address: `list`, the search, four choices with the longest name
 * and word that a design can have, and where it goes on. A letter takes nine
 * signs in some scripts, and one that counts as two takes twelve. */
export const MOST_CHOICES = 4;
export const MOST_LABEL = 240;
export const MOST_ASKED =
  'list=99&find='.length +
  12 * MOST_SEARCHED +
  MOST_CHOICES * ('&by%3A+%2816%29='.length + 2 * 9 * MOST_LABEL) +
  '&after='.length +
  1_410;

/** Which view the address asks about, or null. */
export function askedList(params: URLSearchParams): number | null {
  const list = params.get('list') ?? '';
  return /^[1-9]\d?$/u.test(list) ? Number(list) : null;
}
/** What the address asks of a view that lets people look further so. */
export function askedOf(
  params: URLSearchParams,
  { narrow = [], search }: OutsideLooking,
): OutsideAsked {
  const words = (params.get('find') ?? '')
    // No letter that a text cannot hold.
    .replaceAll(/[\p{Cc}\p{Cs}\s]+/gu, ' ')
    .trim();
  const by = Object.fromEntries(
    narrow.flatMap(({ name, words: known = YES_NO }) => {
      const chosen = params.get(`by:${name}`);
      return chosen !== null && known.includes(chosen)
        ? [[name, chosen] as const]
        : [];
    }),
  );
  return {
    ...(search &&
      words && { search: [...words].slice(0, MOST_SEARCHED).join('').trim() }),
    ...(Object.keys(by).length > 0 && { by }),
  };
}

/** Everything that is drawn beside the records of one view. `address`: of this
 * page, with `kept` in it; `after` names the last record, as an address. */
export function outsideSeek(
  list: number,
  { narrow = [], search = false }: OutsideLooking,
  asked: OutsideAsked,
  page: {
    readonly address: string;
    readonly kept?: readonly (readonly [string, string])[];
  },
  went: {
    readonly on: boolean;
    readonly changed: boolean;
    readonly after: string | null;
  },
): OutsideSeek {
  const place = `#list-${String(list)}`;
  const { kept = [] } = page;
  const to = (more: readonly (readonly [string, string])[]) =>
    `${page.address}?${new URLSearchParams(
      [
        ...kept,
        ['list', String(list)],
        ...(asked.search ? [['find', asked.search]] : []),
        ...Object.entries(asked.by ?? {}).map(([name, chosen]) => [
          `by:${name}`,
          chosen,
        ]),
        ...more,
      ].map(([key, value]) => [key!, value!] as [string, string]),
    ).toString()}${place}`;
  return {
    list,
    narrow,
    search,
    asked,
    action: `${page.address}${place}`,
    kept: [...kept, ['list', String(list)]],
    next: went.after === null ? null : to([['after', went.after]]),
    start: went.on && !went.changed ? to([]) : null,
    changed: went.changed,
  };
}
