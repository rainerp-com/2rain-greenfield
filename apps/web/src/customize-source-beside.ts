/**
 * REPORT-TWO-1: the half of the report form for a second side: what is set
 * beside the rows, how the two meet, and what is worked out between them. It
 * knows the columns of the two sources and nothing of any engine.
 */
import type { SourceReportHost } from '@north-star/customization';

import type {
  EngineSourceDeclaration as EngineSource,
  EngineSourceName,
} from '../../../packages/canonical-model/src/engine-sources.js';
import {
  isFigureColumn,
  reportColumns,
} from '../../../packages/canonical-model/src/source-report-columns.js';
import type { SourceReportChoices } from '../../../packages/canonical-model/src/source-report.js';
import {
  CONDITION_HINT,
  conditionIn,
  conditionInputs,
} from './customize-source-condition.js';
import {
  hidden,
  named,
  select,
  SHOW,
  text,
  tick,
} from './customize-source-inputs.js';
import { escapeHtml as h } from './html.js';

const KEEP = 4;
export const MOST_MEET = 3;
const TURNS = 6;
type Form = Readonly<Record<string, string>>;

/** The way to a second side, by a page of this form that has it. What was
 * typed and not saved is not taken along, and the form says so. */
export function besideOffer(
  target: SourceReportHost,
  source: EngineSource,
  reportId: string | undefined,
  names: readonly EngineSourceName[],
): string {
  if (!names.length) return '';
  const to = (sourceId: string) =>
    `/?${h(
      new URLSearchParams({
        customize: '',
        report: target.source.listSurfaceId,
        ...(reportId ? { editReport: reportId } : { reads: source.sourceId }),
        beside: sourceId,
      }).toString(),
    )}`;
  return `<details class="panel" data-beside-offer><summary>Set another list beside it</summary><p>Ours and theirs, planned and done, sold and cost: with the difference and the percent. Choose first what stands beside it; what you typed on this page is not kept.</p><ul>${names
    .map(
      ({ sourceId, label, row }) =>
        `<li><a href="${to(sourceId)}">${h(label)}</a>: ${h(row)}</li>`,
    )
    .join('')}</ul></details>`;
}

const MEET = [
  ['code', 'by the code of the record'],
  ['name', 'by the name of the record'],
  ['month', 'by month (two days)'],
] as const;

export function besideFields(
  source: EngineSource,
  theirs: EngineSource,
  choices: SourceReportChoices | undefined,
): string {
  const saved = choices?.beside;
  // Another source was chosen for a saved report: its columns are others.
  const beside = saved?.sourceId === theirs.sourceId ? saved : undefined;
  const words = theirs.columns.filter((c) => !isFigureColumn(c));
  const figures = reportColumns(theirs).filter(
    (c) => isFigureColumn(c) && c.adds,
  );
  const days = words.filter((c) => c.value.kind === 'date');
  const rows = <T>(length: number, one: (i: number) => T) =>
    Array.from({ length }, (_, i) => one(i));
  return `<fieldset class="panel" data-beside><legend>Beside it: ${h(theirs.label)}</legend>${hidden('besideReads', theirs.sourceId)}<p>One row there is ${h(theirs.row)}.</p>${text('ours', `“${source.label}” is called`, beside?.ours ?? source.label)}${text('theirs', `“${theirs.label}” is called`, beside?.theirs ?? (theirs.label === source.label ? `${theirs.label}, beside` : theirs.label))}<fieldset><legend>Which of its rows count</legend>${conditionInputs(theirs, 'besideKeep', beside?.keep, KEEP)}<small class="form-hint">${h(CONDITION_HINT)}</small></fieldset>${
    theirs.speaksOf === 'now' && days.length
      ? select(
          'besideDay',
          'A row of it counts in the period by its',
          named(days),
          beside?.day ?? '',
          'No period: all there is now',
        )
      : ''
  }<fieldset><legend>When is it the same row?</legend><p>Column 1 of the list above meets this one, and so on. One to three columns. A record meets the same record by itself; anything else meets by the words a person reads. Take the code of a record where it has one: two records may have one name, and are then not set against anything.</p>${rows(
    MOST_MEET,
    (i) =>
      `<p>${select(`on${String(i)}.column`, `Column ${String(i + 1)} meets`, named(words), beside?.on[i]?.columnId ?? '', 'None')} ${select(`on${String(i)}.by`, 'How', MEET, beside?.on[i]?.by ?? '', 'as it stands')} ${tick(`on${String(i)}.loose`, 'Whatever the capitals and spaces', beside?.on[i]?.loose ?? false)} ${tick(`on${String(i)}.empty`, 'Rows without one, on either side, are the same row', beside?.on[i]?.emptyMeets ?? false)}</p>`,
  ).join(
    '',
  )}</fieldset><fieldset><legend>Its figures, and what is worked out</legend><p>Figure 1 above is set against figure 1 here. Leave a name empty to leave that column out.</p>${rows(
    MOST_MEET,
    (i) => {
      const one = beside?.pairs[i];
      return `<p>${select(`pair${String(i)}.column`, `Against figure ${String(i + 1)}`, named(figures), one?.columnId ?? (beside || i ? '' : (figures[0]?.columnId ?? '')), 'None')} ${select(`pair${String(i)}.show`, 'Shows', SHOW, one?.show ?? 'net')} ${text(`pair${String(i)}.label`, 'Called', one?.label ?? '')} ${tick(`pair${String(i)}.turned`, 'With the other sign', one?.turned ?? false)} ${text(`pair${String(i)}.difference`, 'The difference (first less second) is called', one ? (one.difference ?? '') : i ? '' : 'Difference')} ${text(`pair${String(i)}.ofOurs`, 'Its percent of the first is called', one?.ofOurs ?? '')} ${text(`pair${String(i)}.ofTheirs`, 'Its percent of the second is called', one?.ofTheirs ?? '')}</p>`;
    },
  ).join(
    '',
  )}</fieldset><fieldset><legend>A row that is only on one side</legend><p>It says “Not there”, and no difference, unless you say that missing is nothing.</p>${tick('nothingOurs', 'What is missing in the first counts as 0', beside?.missingIsNothing?.ours ?? false)}${tick('nothingTheirs', 'What is missing in the second counts as 0', beside?.missingIsNothing?.theirs ?? false)}</fieldset><details${beside?.turns ? ' open' : ''}><summary>The two count in other units</summary><p>Two units are never subtracted. Say how many of one are one of the other, as in: 1 BOX is 12 EA. It counts for every thing in the report, whatever that thing is. A currency is never turned.</p>${rows(
    TURNS,
    (i) =>
      `<p>${text(`turn${String(i)}.from`, '1', beside?.turns?.[i]?.from ?? '')} ${text(`turn${String(i)}.is`, 'is', beside?.turns?.[i]?.is ?? '')} ${text(`turn${String(i)}.to`, 'of', beside?.turns?.[i]?.to ?? '')}</p>`,
  ).join(
    '',
  )}</details>${text('differsMore', 'Open with only what differs by more than (empty: every row)', beside?.differs?.more ?? '')} ${select(
    'differsBy',
    'as',
    [
      ['amount', 'an amount'],
      ['ofOurs', 'a percent of the first'],
      ['ofTheirs', 'a percent of the second'],
    ],
    beside?.differs?.by ?? 'amount',
  )} ${select(
    'chart',
    'Bars of',
    [
      ['difference', 'The difference'],
      ['ours', 'The first figure'],
      ['theirs', 'The second figure'],
    ],
    beside?.chart ?? '',
    'No chart',
  )}</fieldset>`;
}

/** What the form says of the second side, as it is stored. */
export function besideChoices(theirs: EngineSource, form: Form) {
  const each = <T>(length: number, one: (i: string) => readonly T[]): T[] =>
    Array.from({ length }, (_, i) => one(String(i))).flat();
  const label = (id: string) =>
    reportColumns(theirs).find((c) => c.columnId === id)?.label ?? id;
  const said = (name: string) => form[name]?.trim() ?? '';
  const keep = conditionIn(theirs, form, 'besideKeep');
  const turns = each(TURNS, (i) => {
    const [from, is, to] = ['from', 'is', 'to'].map((part) =>
      said(`turn${i}.${part}`),
    ) as [string, string, string];
    if (!from && !is && !to) return [];
    if (!from || !to || !/^(?=.*[1-9])\d{1,12}(\.\d{1,6})?$/u.test(is))
      throw new Error(
        'Say of a unit how many it is of the other, as in: 1 BOX is 12 EA.',
      );
    return [{ from, is, to }];
  });
  const more = said('differsMore');
  if (more && !/^\d{1,15}(\.\d{1,6})?$/u.test(more))
    throw new Error(
      'Give what a row may differ by as a number, such as 0 or 2.50.',
    );
  const nothing = {
    ...(form.nothingOurs !== undefined && { ours: true as const }),
    ...(form.nothingTheirs !== undefined && { theirs: true as const }),
  };
  return {
    ours: said('ours') || 'The first',
    theirs: said('theirs') || 'The second',
    sourceId: theirs.sourceId,
    ...(keep && { keep }),
    ...(form.besideDay && { day: form.besideDay }),
    on: each(MOST_MEET, (i) => {
      const columnId = form[`on${i}.column`];
      const by = form[`on${i}.by`];
      return columnId
        ? [
            {
              columnId,
              ...(by && { by }),
              ...(form[`on${i}.loose`] !== undefined && { loose: true }),
              ...(form[`on${i}.empty`] !== undefined && { emptyMeets: true }),
            },
          ]
        : [];
    }),
    pairs: each(MOST_MEET, (i) => {
      const columnId = form[`pair${i}.column`];
      const worked = (name: string) => {
        const value = said(`pair${i}.${name}`);
        return value ? { [name]: value } : {};
      };
      return columnId
        ? [
            {
              columnId,
              label: said(`pair${i}.label`) || label(columnId),
              show: form[`pair${i}.show`] || 'net',
              ...(form[`pair${i}.turned`] !== undefined && { turned: true }),
              ...worked('difference'),
              ...worked('ofOurs'),
              ...worked('ofTheirs'),
            },
          ]
        : [];
    }),
    ...((nothing.ours ?? nothing.theirs) && { missingIsNothing: nothing }),
    ...(turns.length && { turns }),
    ...(more && { differs: { by: form.differsBy || 'amount', more } }),
    ...(form.chart && { chart: form.chart }),
  };
}
