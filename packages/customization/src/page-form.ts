import {
  pagePartKey,
  type ListedPagePart,
  type PagePart,
} from '../../canonical-model/src/page-parts.js';
import type { ChangeKindBuilderField } from './change-kinds/descriptor.js';

/**
 * PAGES-1: the one form of a page, whoever reads it: its name, its texts and
 * its parts in order. A page writes a text in place; the form and the assistant
 * keep the texts apart and place them as "text 1", "text 2". How much a page
 * holds is the page's to say, not this file's.
 */
export interface PageFormLimits {
  readonly texts: number;
  readonly characters: number;
  readonly parts: number;
}

export interface PageFormChoice {
  readonly value: string;
  readonly label: string;
}
export interface PageFormWords {
  readonly texts: readonly string[];
  readonly parts: readonly string[];
}

/** What a page says and shows, as the form and the assistant write it. */
export function pageFormWords(parts: readonly PagePart[]): PageFormWords {
  const texts: string[] = [];
  return {
    parts: parts.map((part) => {
      if (part.kind !== 'words') return pagePartKey(part);
      texts.push(part.text);
      return `text ${String(texts.length)}`;
    }),
    texts,
  };
}

/** The places of the texts, offered beside the listed parts. */
export const pageTextChoices = ({
  texts,
}: PageFormLimits): readonly PageFormChoice[] =>
  Array.from({ length: texts }, (_, at) => ({
    value: `text ${String(at + 1)}`,
    label: `Text ${String(at + 1)}`,
  }));

/** The parts a form names, or the sentence that says what is wrong with it. */
export function partsOfPageForm<P extends ListedPagePart>(
  { texts, parts }: PageFormWords,
  choices: ReadonlyMap<string, P>,
): readonly (P | Extract<PagePart, { kind: 'words' }>)[] | string {
  const found: (P | Extract<PagePart, { kind: 'words' }>)[] = [];
  const placed = new Set<string>();
  for (const value of parts) {
    if (placed.has(value)) return 'Choose each part once.';
    placed.add(value);
    const nth = /^text ([1-9]\d?)$/u.exec(value)?.[1];
    if (nth !== undefined) {
      const text = texts[Number(nth) - 1]?.trim();
      if (!text) return `Text ${nth} is empty. Write it, or leave it out.`;
      found.push({ kind: 'words', text });
      continue;
    }
    const part = choices.get(value);
    if (!part) return `Choose a listed part (${value}).`;
    found.push(part);
  }
  const unplaced = texts.findIndex(
    (text, at) => text.trim() !== '' && !placed.has(`text ${String(at + 1)}`),
  );
  return unplaced >= 0
    ? `Text ${String(unplaced + 1)} stands nowhere on the page. Choose its place, or leave it empty.`
    : found;
}

/** The two fields every form of a page has beside its name. */
export const pageFormFields = <O>(
  limits: PageFormLimits,
  read: (offer: O) => {
    readonly choices: readonly PageFormChoice[];
    readonly now: PageFormWords | undefined;
  },
  shown: (offer: O) => boolean = () => true,
): readonly [ChangeKindBuilderField, ChangeKindBuilderField] => [
  {
    name: 'texts',
    label:
      'Texts. “# ” begins a heading, “- ” a line of a list, an empty line a new paragraph',
    control: 'texts',
    places: limits.texts,
    maxLength: limits.characters,
    chosen: (offer) => read(offer as O).now?.texts ?? [],
    shown: (offer) => shown(offer as O),
  },
  {
    name: 'parts',
    label: 'On the page, in this order',
    control: 'ordered',
    places: limits.parts,
    options: (offer) => read(offer as O).choices,
    chosen: (offer) => read(offer as O).now?.parts ?? [],
  },
];
