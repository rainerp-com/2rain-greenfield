import {
  pagePartKey,
  type ListedPagePart,
  type PagePart,
  type TryPart,
} from '../../canonical-model/src/page-parts.js';
import type { ChangeKindBuilderField } from './change-kinds/descriptor.js';

/**
 * PAGES-1: the one form of a page, whoever reads it: its name, its texts and
 * its parts in order. A page writes a text in place; the form and the assistant
 * keep the texts apart and place them as "text 1", "text 2", and what a page asks
 * (OUTSIDE-1-B1) as "question 1". How much a page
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
/** OUTSIDE-1-B1: one question on a page, and the company's own answers to it. */
export interface PageFormAsk {
  readonly question: string;
  readonly title?: string | undefined;
  readonly yes: string;
  readonly no: string;
  readonly unsure: string;
  readonly most: number;
}
export interface PageFormWords {
  readonly texts: readonly string[];
  /** Null: a place left empty. */
  readonly asks?: readonly (PageFormAsk | null)[];
  readonly parts: readonly string[];
}

/** What a page says and shows, as the form and the assistant write it. */
export function pageFormWords(parts: readonly PagePart[]): PageFormWords {
  const texts: string[] = [];
  const asks: PageFormAsk[] = [];
  const placed = parts.map((part) => {
    if (part.kind === 'try') {
      const { question, title, says, most } = part;
      asks.push({ question, ...(title && { title }), ...says, most });
      return `question ${String(asks.length)}`;
    }
    if (part.kind !== 'words') return pagePartKey(part);
    texts.push(part.text);
    return `text ${String(texts.length)}`;
  });
  return { parts: placed, texts, ...(asks.length && { asks }) };
}

/** The places of the texts, offered beside the listed parts. */
export const pageTextChoices = ({
  texts,
}: PageFormLimits): readonly PageFormChoice[] =>
  Array.from({ length: texts }, (_, at) => ({
    value: `text ${String(at + 1)}`,
    label: `Text ${String(at + 1)}`,
  }));

/** The places of the questions, where the page can ask any. */
export const pageAskChoices = (places: number): readonly PageFormChoice[] =>
  Array.from({ length: places }, (_, at) => ({
    value: `question ${String(at + 1)}`,
    label: `Question ${String(at + 1)}`,
  }));

type Words = Extract<PagePart, { kind: 'words' }>;
/** The parts a form names, or the sentence that says what is wrong with it. */
export function partsOfPageForm<P extends ListedPagePart>(
  words: PageFormWords,
  choices: ReadonlyMap<string, P>,
): readonly (P | Words)[] | string;
/** `questions`: those this page may ask; any other page takes no such part. */
export function partsOfPageForm<P extends ListedPagePart>(
  words: PageFormWords,
  choices: ReadonlyMap<string, P>,
  questions: ReadonlySet<string>,
): readonly (P | Words | TryPart)[] | string;
export function partsOfPageForm<P extends ListedPagePart>(
  { texts, parts, asks = [] }: PageFormWords,
  choices: ReadonlyMap<string, P>,
  questions: ReadonlySet<string> = new Set(),
): readonly (P | Words | TryPart)[] | string {
  const found: (P | Words | TryPart)[] = [];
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
    const asked = /^question ([1-9])$/u.exec(value)?.[1];
    if (asked !== undefined) {
      const ask = asks[Number(asked) - 1];
      if (!ask)
        return `Question ${asked} is empty. Choose what it asks, or leave it out.`;
      const { question, title, most, ...says } = ask;
      if (!questions.has(question))
        return `Choose a listed question (${question}).`;
      found.push({
        kind: 'try',
        question,
        ...(title && { title }),
        says,
        most,
      });
      continue;
    }
    const part = choices.get(value);
    if (!part) return `Choose a listed part (${value}).`;
    found.push(part);
  }
  const unplaced = texts.findIndex(
    (text, at) => text.trim() !== '' && !placed.has(`text ${String(at + 1)}`),
  );
  const unasked = asks.findIndex(
    (ask, at) => ask !== null && !placed.has(`question ${String(at + 1)}`),
  );
  if (unasked >= 0)
    return `Question ${String(unasked + 1)} stands nowhere on the page. Choose its place, or leave it empty.`;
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
