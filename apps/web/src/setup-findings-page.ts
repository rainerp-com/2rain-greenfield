/**
 * GATE-1: what the check of a set-up says, on the review of a change and for the
 * live design. It warns: no button waits for it, and nothing is refused by it.
 */
import {
  HINT_KINDS,
  type HintKind,
} from '../../../packages/canonical-model/src/config-check.js';
import {
  SETUP_WORDS,
  type ToldFault,
  type ToldSetUp,
  type ToldType,
} from '../../../packages/canonical-model/src/config-told.js';
import type { TrustedRequestContext } from '../../../packages/runtime/src/request-context.js';
import { findingsList, type FindingRow } from './findings-list.js';
import { escapeHtml } from './html.js';

export interface SetUpTelling {
  /** What the check says of a saved change; null: of the live design. It
   * answers null where there is nothing for this person to read. */
  setupFindings?(
    patchId: string | null,
    actor?: TrustedRequestContext,
  ): Promise<ToldSetUp | null>;
}

/** The address of the one list for the live design. */
export const LIVE_SETUP = '/?customize&setup=live';

/** A part of Customize, and the forms that stand in it. */
export interface CustomizePlace {
  readonly id: string;
  readonly title: string;
  readonly content: string;
}
/** Where a fault is cured: the first part of Customize that has a form for one
 * of its changes. `editors`: by the name of an editor, the change it drafts. */
export function pageOf(
  changes: readonly string[],
  places: readonly CustomizePlace[],
  editors: Readonly<Record<string, string>>,
): FindingRow['page'] {
  for (const change of changes) {
    const marks = [
      `value="${change}"`,
      ...Object.entries(editors).flatMap(([name, kind]) =>
        kind === change ? [`name="${name}"`, `?customize&amp;${name}=`] : [],
      ),
    ];
    const at = places.find(({ content }) =>
      marks.some((mark) => content.includes(mark)),
    );
    if (at)
      return { href: `/?customize#${at.id}`, label: `Customize: ${at.title}` };
  }
  return undefined;
}

const NO_FORM_HERE =
  'There is no form for it on your Customize page: tell whoever runs your application.';
const quoted = (types: readonly ToldType[], shown: number): string =>
  types.length
    ? `<p data-cannot-follow="${String(types.length)}">${types
        .slice(0, shown)
        .map(({ label }) => escapeHtml(SETUP_WORDS.cannotFollow(label)))
        .join(
          ' ',
        )}${types.length > shown ? ` The same of ${String(types.length - shown)} more.` : ''} Whether something there does not fit is not known.</p>`
    : '';

export function setupFindingsPanel(
  said: ToldSetUp | null,
  cured: (changes: readonly string[]) => FindingRow['page'],
  /** Of the live design alone, on a page of its own. */
  live = false,
): string {
  if (!said) return '';
  const panel = (body: string) =>
    `<section class="panel" data-setup-findings="${said.state}"><h2>Does it fit together?</h2>${body}</section>`;
  if (said.state !== 'checked')
    return panel(`<p role="status">${SETUP_WORDS[said.state]}</p>`);
  const rows = (all: readonly ToldFault[]): FindingRow[] =>
    all.map(({ says, cure, changes }) => {
      const page = cured(changes);
      return page
        ? { says, cure, page }
        : { says, cure: `${cure} ${NO_FORM_HERE}` };
    });
  const first = live ? said.stood : said.brings;
  const unknown = live ? said.couldNotFollow : said.cannotFollow;
  const kinds = (Object.keys(HINT_KINDS) as HintKind[]).flatMap((kind) => {
    const of = said.hints.filter((one) => one.kind === kind);
    return of.length ? [{ kind, of }] : [];
  });
  return panel(
    [
      '<p>This is a warning, and it stops nothing. It is checked as if somebody works in every role.</p>',
      first.length
        ? `<h3>${live ? 'What does not fit in what is live' : 'This change brings'}: ${String(first.length)}</h3>${findingsList(rows(first))}`
        : `<p role="status" data-nothing-found>${live ? '' : 'In what this change brings: '}${SETUP_WORDS.nothing}</p>`,
      quoted(unknown, 6),
      kinds.length
        ? `<details data-setup-hints><summary>Good to know: ${String(said.hints.length)}</summary>${kinds
            .map(
              ({ kind, of }) =>
                `<h4>${escapeHtml(HINT_KINDS[kind].charAt(0).toUpperCase() + HINT_KINDS[kind].slice(1))}</h4>${findingsList(of)}`,
            )
            .join('')}</details>`
        : '',
      !live && (said.stood.length || said.couldNotFollow.length)
        ? `<details data-setup-stood="${String(said.stood.length)}"><summary>${said.stood.length ? `Stood already: ${String(said.stood.length)}` : 'What it could not follow before either'}</summary>${findingsList(rows(said.stood))}${quoted(said.couldNotFollow, 6)}</details>`
        : '',
      said.leftOut
        ? `<p data-setup-left-out="${String(said.leftOut)}">${escapeHtml(SETUP_WORDS.leftOut(said.leftOut))}</p>`
        : '',
      live
        ? ''
        : `<p><a href="${escapeHtml(LIVE_SETUP)}">Everything of what is live, in one list</a></p>`,
    ].join(''),
  );
}
