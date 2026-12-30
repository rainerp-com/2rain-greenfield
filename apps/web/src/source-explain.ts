/**
 * EXPLAIN-1: "what changed" under a report with two columns: each line over the
 * company's limit with its largest causes, whatever the report is of. The names
 * in it are the company's; every figure is the report's own.
 */
import {
  CHANGE_WORDS,
  changeWords,
  type ExplainedLine,
  type SourceExplained,
} from '../../../packages/canonical-model/src/source-explain.js';
import type { SourceReport } from '../../../packages/canonical-model/src/source-report-body.js';
import type { SourceRecord } from '../../../packages/canonical-model/src/source-report-read.js';
import { sourceColumnLabel } from '../../../packages/canonical-model/src/source-report-words.js';
import { figureText } from './figure-text.js';
import { escapeHtml as h } from './html.js';

const placeOf = ({ part, row, figure, per }: ExplainedLine) =>
  `changed-${[part, row, figure, per ?? ''].join('-').replace(/[^A-Za-z0-9-]/gu, '_')}`;
/** The way from a line of the table to what it is made of. */
export const changedMark = (
  explained: SourceExplained | undefined,
  part: number,
  row: number,
): string => {
  const first = explained?.lines.find(
    (one) => one.part === part && one.row === row,
  );
  return first
    ? ` <small><a data-over-limit href="#${h(placeOf(first))}">Over the limit</a></small>`
    : '';
};

const moreOrLess = (change: string) =>
  change.startsWith('-')
    ? `${figureText(change.slice(1))} less`
    : `${figureText(change)} more`;

export function explainedHtml(
  { source, choices }: SourceReport,
  explained: SourceExplained | undefined,
  /** What the line is called on the page. */
  lineName: (part: number, row: number) => string,
  hrefOf: (record: SourceRecord) => string | null,
  /** Where the changes can be read by themselves, when they do not fit here. */
  alone: string | null = null,
): string {
  if (!explained) return '';
  const { lines, said, passedOver } = explained;
  const line = (one: ExplainedLine) => {
    const { why, figure } = one;
    const name = `${lineName(one.part, one.row)}, ${choices.figures[figure]!.label}: ${changeWords({ ...one, change: figureText(one.change) })}`;
    const causes =
      why.kind === 'causes'
        ? `<p>${h(`By ${why.by.map((id) => sourceColumnLabel(source, id)).join(' and ')}:`)}</p><ul>${why.parts
            .map(({ names, opens, now, before, change }) => {
              const called = names
                .map((text, i) => {
                  const record = opens?.[i];
                  const href = record && hrefOf(record);
                  const shown = h(text ?? 'Not given');
                  return href ? `<a href="${h(href)}">${shown}</a>` : shown;
                })
                .join(', ');
              return `<li>${called}: ${h(`${moreOrLess(change)} (${figureText(before)} to ${figureText(now)})`)}</li>`;
            })
            .join('')}${
            why.rest.causes
              ? `<li>${h(`The rest, ${String(why.rest.causes)} of them: ${moreOrLess(why.rest.change)}`)}</li>`
              : ''
          }</ul>`
        : why.kind === 'tooMuch' && alone
          ? ''
          : `<p>${h(CHANGE_WORDS[why.kind])}</p>`;
    return `<li id="${h(placeOf(one))}" data-changed="${h(why.kind)}"><h4>${h(name)}</h4>${causes}</li>`;
  };
  return `<section data-what-changed><h3>What changed by more than the limit</h3>${
    lines.length
      ? `<ul>${lines.map(line).join('')}</ul>`
      : said.length
        ? ''
        : '<p>No line changed by more than that.</p>'
  }${
    alone && lines.some(({ why }) => why.kind === 'tooMuch')
      ? `<p>${h('The figures of this report need all the time there is.')} <a href="${h(alone)}">Take these changes apart on a page of their own</a></p>`
      : ''
  }${[
    // Where nothing was left to ask, each line says so itself.
    ...(passedOver && lines.some(({ why }) => why.kind !== 'notShown')
      ? [CHANGE_WORDS.passedOver]
      : []),
    ...said,
  ]
    .map((one) => `<p>${h(one)}</p>`)
    .join('')}</section>`;
}
