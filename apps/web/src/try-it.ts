/**
 * OUTSIDE-1-B1, “Try it”: a question on a page of the company's own. It draws
 * what is asked by the kind of each ask, and one sentence of the company for
 * each line. It knows no engine and no question; how many there are, and why it
 * cannot be told, never reached this file. Of a question of amounts the words
 * of an answer are its amount, with the catalogue's sentence for it beside.
 *
 * The form is sent as an address (GET): asking changes nothing, so the page can
 * be read again, reloaded and gone back to.
 */
import type { TryPart } from '../../../packages/canonical-model/src/page-parts.js';
import type {
  QuestionAsked,
  QuestionShown,
  QuestionTyped,
} from '../../../packages/postgres-provider/src/engine-questions.js';
export type { EngineQuestionsGateway } from '../../../packages/postgres-provider/src/engine-questions.js';
import type { StepAskShown } from '../../../packages/postgres-provider/src/step-engines.js';
import { wallTime } from '../../../packages/runtime/src/time-words.js';
import { askError, askField, askFields, askHint } from './ask-fields.js';
import { escapeHtml as h } from './html.js';
import { control, widthOf, type BoxNames } from './step-button.js';

// No ask begins so: these two are the form's own.
const FIND = '_find';
const PRESS = '_press';
const ASK = 'ask';
const prefixOf = (place: string) => `try.${place}.`;

/** What an address says of the question at one place of a page. */
export const typedState = (
  place: string,
  address: URLSearchParams,
): readonly (readonly [string, string])[] =>
  [...address].filter(
    ([name, value]) => name.startsWith(prefixOf(place)) && value !== '',
  );
export function questionTyped(
  place: string,
  address: URLSearchParams,
): QuestionTyped {
  const said = Object.fromEntries(
    typedState(place, address).map(([name, value]) => [
      name.slice(prefixOf(place).length),
      value,
    ]),
  );
  const { [FIND]: find = '', [PRESS]: press, ...answers } = said;
  return { answers, find, asks: press === ASK };
}

const words = (asked: readonly QuestionAsked[]) =>
  asked.map(({ label, value }) => `${label}: ${value}`).join(' · ');

export function tryItPart(
  part: TryPart,
  shown: QuestionShown,
  page: {
    readonly place: string;
    readonly key: string;
    /** The page as it is read now: the rest of it goes along with the form. */
    readonly address: URLSearchParams;
    readonly find: string;
  },
): string {
  const { place } = page;
  const prefix = prefixOf(place);
  const names: BoxNames = {
    name: (askId) => prefix + askId,
    id: (askId) => `${place}-${askId}`,
    // One search for the whole form stands above it.
    find: () => '',
  };
  const { problem, said, each } = shown;
  const box = (ask: StepAskShown, called = '') => {
    const id = names.id(ask.id);
    const wrong = problem?.at === ask.id;
    return {
      box: control(
        ask,
        '',
        called,
        { describedBy: wrong ? `${id}-error` : '', wrong },
        undefined,
        names,
      ),
      under: wrong ? askError(problem.says, `${id}-error`) : '',
    };
  };
  const once = shown.once
    .map((ask) =>
      askField({
        id: names.id(ask.id),
        label: ask.label,
        required: ask.required,
        width: widthOf(ask),
        ...box(ask),
      }),
    )
    .join('');
  const heads = each.lines[0] ?? [];
  const lines = `<fieldset class="form-field ask-lines" id="${h(names.id(each.id))}"><legend>${h(each.label)}</legend><table><thead><tr>${heads.map(({ label }) => `<th scope="col">${h(label)}</th>`).join('')}</tr></thead><tbody>${each.lines
    .map(
      (line, at) =>
        `<tr>${line
          .map((ask) => {
            const one = box(ask, `${ask.label}, line ${String(at + 1)}`);
            return `<td data-column-label="${h(ask.label)}" data-ask-width="${widthOf(ask)}">${one.box}${one.under}</td>`;
          })
          .join('')}</tr>`,
    )
    .join(
      '',
    )}</tbody></table>${problem?.at === each.id ? askError(problem.says, `${names.id(each.id)}-error`) : ''}${each.lines.length < each.most ? `<button class="secondary-action" name="${h(prefix + PRESS)}" value="more" formnovalidate>More lines</button>` : ''}${askHint(`${String(each.most)} lines at most.`)}</fieldset>`;
  const search = [...shown.once, ...heads].some(({ type }) => type === 'record')
    ? `<span class="ask-search"><input type="search" name="${h(prefix + FIND)}" value="${h(page.find)}" aria-label="Search what can be chosen" placeholder="Search what can be chosen"><button class="secondary-action" name="${h(prefix + PRESS)}" value="find" formnovalidate>Search</button></span>`
    : '';
  const along = [...page.address]
    .filter(([name]) => !name.startsWith(prefix))
    .map(
      ([name, value]) =>
        `<input type="hidden" name="${h(name)}" value="${h(value)}">`,
    )
    .join('');
  const answer = said
    ? `<div role="status" data-try-said>${said.once.length ? `<p>${h(words(said.once))}</p>` : ''}<ul>${said.lines
        .map(
          (line) =>
            `<li data-try-answer><strong>${h(line.words)}</strong> <span>${h(words(line.asked))}</span>${line.beside ? `<p data-try-beside>${h(line.beside)}</p>` : ''}</li>`,
        )
        .join(
          '',
        )}</ul>${said.total ? `<p data-try-total><strong>${h(said.total)}</strong></p>` : ''}<p>Asked at <time datetime="${h(said.at)}">${h(wallTime(said.at, said.zone))}${said.zone ? '' : ' UTC'}</time>.</p></div>`
    : '';
  return `<section class="panel own-try" data-own-try data-own-place="${h(place)}" data-first-page-part="${h(page.key)}" aria-labelledby="${h(place)}-title"><h2 id="${h(place)}-title">${h(part.title ?? shown.label)}</h2><p>${h(shown.about)}</p><form method="get" action="/">${along}${askFields(once + search + lines, true)}<p class="ask-actions"><button class="primary-action" name="${h(prefix + PRESS)}" value="${ASK}">Ask</button></p></form>${answer}</section>`;
}
