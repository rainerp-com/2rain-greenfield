/**
 * BOOKS-REPORT-1: the form for a report over what an engine lists, and what it
 * sends. Every choice is a list to pick from or a name to type; the form knows
 * the columns of the source and nothing of any engine.
 */
import {
  draftSourceReport,
  type ReadySourceReport,
  type SourceReportHost,
  type SourceReportTargets,
} from '@north-star/customization';

import type {
  EngineSourceDeclaration as EngineSource,
  EngineSourceName,
} from '../../../packages/canonical-model/src/engine-sources.js';
import {
  recordSourceId,
  recordSourceList,
} from '../../../packages/canonical-model/src/record-sources.js';
import {
  isFigureColumn,
  reportColumns,
  SourceReportChoicesSchema,
  type SourceReportChoices,
} from '../../../packages/canonical-model/src/source-report.js';
import {
  sourceExact,
  sourceExactText,
} from '../../../packages/canonical-model/src/source-report-read.js';
import {
  answersThereAre,
  MAXIMUM_SOURCE_TESTS,
  type SourceConditions,
  type SourceTest,
} from '../../../packages/canonical-model/src/source-test.js';
import { MAXIMUM_VIEW_DAYS } from '../../../packages/canonical-model/src/view-conditions.js';
import { sourceAnswerLabel } from '../../../packages/canonical-model/src/source-report-words.js';
import { escapeHtml as h } from './html.js';

const KEEP = 4;
const ROWS = 8;
const FIGURES = 6;
/** Empty lines to fill in; saving and opening again gives as many more. */
const MORE_LINES = 4;
/** How a column is asked, and what is typed beside it. */
const HOW = [
  ['oneOf', 'is one of'],
  ['noneOf', 'is not'],
  ['filled', 'is given'],
  ['empty', 'is not given'],
  ['beforeToday', 'is before today'],
  ['today', 'is today'],
  ['afterToday', 'is after today'],
  ['thisWeek', 'is this week'],
  ['thisMonth', 'is this month'],
  ['nextDays', 'is within the next so many days'],
  ['lastDays', 'is within the last so many days'],
  ['olderThanDays', 'is more than so many days ago'],
  ['betweenDays', 'is from one day to another'],
  ['moreThan', 'is more than'],
  ['lessThan', 'is less than'],
  ['between', 'is from one number to another'],
] as const;
const MATCH = [
  ['all', 'All of them hold'],
  ['any', 'Any of them holds'],
] as const;
const SHOW = [
  ['net', 'All of it'],
  ['in', 'What came in'],
  ['out', 'What went out'],
] as const;

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
const select = (
  name: string,
  label: string,
  options: readonly (readonly [string, string])[],
  chosen: string,
  none?: string,
) =>
  `<label>${h(label)} <select name="${h(name)}">${none === undefined ? '' : `<option value="">${h(none)}</option>`}${options
    .map(
      ([value, text]) =>
        `<option value="${h(value)}"${value === chosen ? ' selected' : ''}>${h(text)}</option>`,
    )
    .join('')}</select></label>`;
const text = (name: string, label: string, value: string, more = '') =>
  `<label>${h(label)} <input name="${h(name)}" value="${h(value)}" maxlength="2000"${more}></label>`;
const tick = (name: string, label: string, on: boolean) =>
  `<label><input type="checkbox" name="${h(name)}"${on ? ' checked' : ''}> ${h(label)}</label>`;

const named = (columns: ReturnType<typeof reportColumns>) =>
  columns.map((c) => [c.columnId, c.label] as const);

/** What is typed beside a test: names with commas between, quoted when a name
 * has a comma of its own; days; numbers, an amount after its currency. */
function answersText(source: EngineSource, one: SourceTest | undefined) {
  if (!one) return '';
  const list = (all: readonly string[]) =>
    all
      .map((name) =>
        /[",]/u.test(name) ? `"${name.replaceAll('"', '""')}"` : name,
      )
      .join(', ');
  if ('values' in one)
    return list(
      one.values.map((value) => sourceAnswerLabel(source, one.of, value)),
    );
  if ('days' in one) return String(one.days);
  if ('from' in one) return list([one.from, one.to]);
  const money = 'currency' in one && one.currency ? `${one.currency} ` : '';
  if ('value' in one) return `${money}${one.value}`;
  return 'low' in one ? `${money}${one.low}, ${one.high}` : '';
}
const answersOf = (typed: string) =>
  [...typed.matchAll(/\s*(?:"((?:[^"]|"")*)"|([^,]+))/gu)]
    .map((found) => (found[1]?.replaceAll('""', '"') ?? found[2] ?? '').trim())
    .filter((name) => name !== '');

function conditionInputs(
  source: EngineSource,
  name: string,
  one: SourceTest | undefined,
) {
  return `<p>${select(`${name}.column`, 'Where', named(source.columns), one?.of ?? '', 'Nothing asked')} ${select(`${name}.how`, 'How', HOW, one?.is ?? 'oneOf')} ${text(`${name}.answers`, 'Answers', answersText(source, one))}</p>`;
}
const matchInput = (name: string, all: SourceConditions | undefined) =>
  select(`${name}.match`, 'When there are several', MATCH, all?.match ?? 'all');

const editing = (target: SourceReportHost, more: Record<string, string>) =>
  `/?${h(new URLSearchParams({ customize: '', report: target.source.listSurfaceId, ...more }).toString())}`;

/** The reports of this kind that stand beside a list, to open and change. */
export const sourceReportNav = (target: SourceReportHost): string =>
  target.reports
    .filter((r) => r.lifecycle === 'active')
    .map(
      (r) =>
        `<a href="${editing(target, { editReport: r.revision.reportId })}">${h(r.label)}</a>`,
    )
    .join(' ');

/** The sources to choose, and the ready-made reports, as links to this form. */
export function sourceReportLinks(
  target: SourceReportHost,
  sources: SourceReportTargets['sources'],
  ready: readonly ReadySourceReport[],
): string {
  const existing = sourceReportNav(target);
  const to = (more: Record<string, string>) => editing(target, more);
  const offered = ready.filter(
    (one) => sources.of(one.choices.sourceId) !== undefined,
  );
  const link = ({ sourceId, label, row }: EngineSourceName) =>
    `<li><a href="${to({ reads: sourceId })}">${h(label)}</a>: ${h(row)}</li>`;
  const own = recordSourceId(target.source.listSurfaceId);
  const isRecords = ({ sourceId }: EngineSourceName) =>
    recordSourceList(sourceId) !== null;
  const names = sources.names;
  const first = [
    ...names.filter((one) => one.sourceId === own),
    ...names.filter((one) => !isRecords(one)),
  ];
  const others = names.filter((one) => isRecords(one) && one.sourceId !== own);
  return `<section class="panel" data-report-sources>${existing && `<h2>Statements that stand here</h2><nav aria-label="Statements beside this list">${existing}</nav>`}<h2>A statement, or a report on something else</h2><p>It has named lines, two periods side by side, a start and an end. It stands beside this list, and whoever may not read its figures does not see it.</p><ul>${first
    .map(link)
    .join('')}</ul>${
    others.length
      ? `<details><summary>The records of another list</summary><ul>${others.map(link).join('')}</ul></details>`
      : ''
  }${
    offered.length
      ? `<h3>Ready to start from</h3><ul>${offered
          .map(
            (one) =>
              `<li><a href="${to({ reads: one.choices.sourceId, start: one.id })}">${h(one.label)}</a>: ${h(one.words)}</li>`,
          )
          .join('')}</ul>`
      : ''
  }</section>`;
}

export function sourceReportEditor(
  target: SourceReportHost,
  source: EngineSource,
  start: {
    readonly label: string;
    readonly choices: SourceReportChoices | undefined;
    readonly reportId?: string;
    readonly revisionId?: string;
  },
): string {
  const { choices } = start;
  const words = source.columns.filter((c) => !isFigureColumn(c));
  const figures = reportColumns(source).filter(
    (c) => isFigureColumn(c) && c.adds,
  );
  const rows = choices?.rows;
  const sorted = rows?.kind === 'lines' ? rows : undefined;
  const by = rows?.kind === 'by' ? rows.columns : [];
  const lines = sorted?.lines ?? [];
  const days = words.filter((c) => c.value.kind === 'date');
  const answers = words.filter(answersThereAre);
  const lineCount = Math.min(40, lines.length + MORE_LINES);
  const line = (i: number) => {
    const one = lines[i];
    const conditions = one?.kind === 'sorted' ? one.when : undefined;
    const when = conditions?.tests ?? [];
    const adds =
      one?.kind === 'sum'
        ? one.of
            .map((id) => lines.find((l) => l.lineId === id)?.label ?? id)
            .join(', ')
        : '';
    return `<fieldset><legend>Line ${String(i + 1)}</legend>${hidden(`line${String(i)}.id`, one?.lineId ?? '')}${text(`line${String(i)}.label`, 'Name', one?.label ?? '')}${Array.from(
      { length: Math.min(MAXIMUM_SOURCE_TESTS, when.length + 1) },
      (_, j) =>
        conditionInputs(source, `line${String(i)}.when${String(j)}`, when[j]),
    ).join(
      '',
    )}${when.length ? matchInput(`line${String(i)}`, conditions) : ''}${text(`line${String(i)}.adds`, 'Or adds up these lines, by name', adds)} ${tick(`line${String(i)}.turned`, 'Show with the other sign, as income is in a statement', one?.turned ?? false)}</fieldset>`;
  };
  return `<form class="panel" method="post" data-source-report-form>${hidden('action', 'draft')}${hidden('kind', 'addReportRevision')}${hidden('surface', target.source.listSurfaceId)}${hidden('reads', source.sourceId)}${hidden('reportId', start.reportId ?? '')}${hidden('prior', start.revisionId ?? '')}<p>Reads “${h(source.label)}”: one row is ${h(source.row)}. It stands beside the list “${h(target.label)}”.</p><label>Report name <input name="label" value="${h(start.label)}" required maxlength="240"></label>
<fieldset class="panel"><legend>Which rows count</legend>${Array.from({ length: Math.max(KEEP, Math.min(MAXIMUM_SOURCE_TESTS, (choices?.keep?.tests.length ?? 0) + 1)) }, (_, i) => conditionInputs(source, `keep${String(i)}`, choices?.keep?.tests[i])).join('')}${matchInput('keep', choices?.keep)}<small class="form-hint">Answers: names with commas between; a number of days; two days or two numbers with a comma between, such as 2027-01-01, 2027-01-31; an amount after its currency, such as CAD 100.</small>${
    answers.length
      ? `<details><summary>The answers there are</summary><dl>${answers
          .map(
            (c) =>
              `<dt>${h(c.label)}</dt><dd>${h(
                answersThereAre(c)!
                  .map((o) => o.label)
                  .join(', '),
              )}</dd>`,
          )
          .join('')}</dl></details>`
      : ''
  }</fieldset>
<fieldset class="panel"><legend>What it shows</legend>${select(
    'rows',
    'As',
    [
      ['by', 'A list, one row for each'],
      ['lines', 'A statement, sorted into named lines'],
    ],
    rows?.kind ?? 'by',
  )}<details${sorted ? '' : ' open'}><summary>A list: its columns, in order</summary>${Array.from(
    { length: ROWS },
    (_, i) =>
      `<p>${select(`by${String(i)}.column`, `Column ${String(i + 1)}`, named(words), by[i]?.columnId ?? '', 'None')} ${text(`by${String(i)}.label`, 'Called', by[i]?.label ?? '')} ${tick(`by${String(i)}.sum`, 'Add up what is alike up to here', (rows?.kind === 'by' && rows.sums?.includes(by[i]?.columnId ?? '')) || false)} ${tick(`by${String(i)}.ask`, 'The reader may choose', (rows?.kind === 'by' && rows.ask?.includes(by[i]?.columnId ?? '')) || false)}</p>`,
  ).join(
    '',
  )}</details><details${sorted ? ' open' : ''}><summary>A statement: its lines, in order</summary>${
    source.bundle
      ? tick(
          'against',
          'Sort each movement by what stands against it, such as money by what it was for',
          sorted?.against ?? false,
        )
      : ''
  }<p>A row stands in the first line it fits. What fits none is never left out.</p>${Array.from({ length: lineCount }, (_, i) => line(i)).join('')}${text('rest', 'What fits no line is called', sorted?.rest ?? 'Not sorted')} ${select('restBy', 'and stands under its own', named(words), sorted?.restBy ?? '', 'One name for all')} ${tick('onlyFilled', 'Leave out a line in which nothing stands', sorted?.onlyFilled ?? false)}</details></fieldset>
<fieldset class="panel"><legend>Figures</legend>${Array.from(
    { length: FIGURES },
    (_, i) => {
      const one = choices?.figures[i];
      return `<p>${select(`figure${String(i)}.column`, `Figure ${String(i + 1)}`, named(figures), one?.columnId ?? (choices || i ? '' : (figures[0]?.columnId ?? '')), 'None')} ${select(`figure${String(i)}.show`, 'Shows', SHOW, one?.show ?? 'net')} ${text(`figure${String(i)}.label`, 'Called', one?.label ?? '')}</p>`;
    },
  ).join(
    '',
  )}${text('total', 'All of it together is called (empty: not shown)', choices ? (choices.total ?? '') : 'Total')}</fieldset>${
    source.stoodAt
      ? `<fieldset class="panel"><legend>The start and the end</legend>${tick('balance', 'Show where it stood at the start and at the end', choices?.balance !== undefined)}${text('opening', 'The start is called', choices?.balance?.opening ?? 'At the start')}${text('movement', 'The movement is called', choices?.balance?.movement ?? 'Movement')}${text('closing', 'The end is called', choices?.balance?.closing ?? 'At the end')}${Array.from({ length: 3 }, (_, i) => select(`balanceBy${String(i)}`, i ? 'and' : 'For each', named(words), choices?.balance?.by[i] ?? '', 'None')).join('')}</fieldset>`
      : ''
  }${
    source.speaksOf !== 'now' || days.length
      ? `<p>${
          source.speaksOf === 'now'
            ? select(
                'day',
                'A row counts in a period by its',
                named(days),
                choices?.day ?? '',
                'No period: all there is now',
              )
            : ''
        } ${select(
          'compare',
          'Beside it',
          [
            ['before', 'The period before'],
            ['yearBefore', 'The same period a year earlier'],
          ],
          choices?.compare ?? '',
          'Nothing',
        )} ${select(
          'opens',
          'Opens with',
          [
            ['today', 'Today'],
            ['thisYear', 'This year'],
          ],
          choices?.opens ?? '',
          'This month',
        )}</p>`
      : ''
  }${tick('csv', 'Allow audited CSV', choices?.csv ?? true)}<button class="primary-action" name="status" value="active">Draft report</button>${start.reportId ? `${COPY_REPORT}<button class="secondary-action" name="status" value="retired">Draft retirement</button>` : ''}</form>`;
}

type Form = Readonly<Record<string, string>>;

/** On both report forms, of a report that stands: what the form says now, as a
 * report beside it. The one that stands does not change. */
export const COPY_REPORT =
  '<button class="secondary-action" name="status" value="copy">Draft as a new report</button>';
export const asNewReport = (form: Form): Form =>
  form.status === 'copy'
    ? { ...form, status: 'active', reportId: '', prior: '' }
    : form;

/** One test as it is stored; a name that is none is said back. */
function condition(
  source: EngineSource,
  form: Form,
  name: string,
): SourceTest[] {
  const of = form[`${name}.column`];
  if (!of) return [];
  const column = source.columns.find((c) => c.columnId === of);
  if (!column) throw new Error('Choose one of the offered columns.');
  const is = HOW.find(([how]) => how === form[`${name}.how`])?.[0] ?? 'oneOf';
  const typed = (form[`${name}.answers`] ?? '').trim();
  const wrong = (words: string) => new Error(`“${column.label}”: ${words}`);
  switch (is) {
    case 'nextDays':
    case 'lastDays':
    case 'olderThanDays':
      if (!/^\d{1,4}$/u.test(typed) || Number(typed) > MAXIMUM_VIEW_DAYS)
        throw wrong('enter a number of days.');
      return [{ of, is, days: Number(typed) }];
    case 'betweenDays': {
      const [from, to, more] = typed.split(',').map((day) => day.trim());
      const day = /^\d{4}-\d{2}-\d{2}$/u;
      if (!day.test(from ?? '') || !day.test(to ?? '') || more !== undefined)
        throw wrong('enter two days, such as 2027-01-01, 2027-01-31.');
      return [{ of, is, from: from!, to: to! }];
    }
    case 'moreThan':
    case 'lessThan':
    case 'between': {
      const said =
        /^(?:([A-Z]{3})\s+)?(-?\d+(?:\.\d+)?)(?:\s*,\s*(-?\d+(?:\.\d+)?))?$/u.exec(
          typed,
        );
      if (!said || (said[3] !== undefined) !== (is === 'between'))
        throw wrong(
          is === 'between'
            ? 'enter two numbers with a comma between.'
            : 'enter a number, an amount after its currency, such as CAD 100.',
        );
      const number = (text: string) =>
        sourceExactText({ ...sourceExact(text), places: 0 });
      const currency = said[1] !== undefined && { currency: said[1] };
      return is === 'between'
        ? [
            {
              of,
              is,
              low: number(said[2]!),
              high: number(said[3]!),
              ...currency,
            },
          ]
        : [{ of, is, value: number(said[2]!), ...currency }];
    }
    case 'oneOf':
    case 'noneOf':
      break;
    default:
      return [{ of, is }];
  }
  const answers = answersOf(typed);
  if (!answers.length) throw wrong('name at least one answer.');
  const key = (name_: string) => name_.normalize('NFKC').toLowerCase();
  const values = answers.map((name_) => {
    const offered = answersThereAre(column);
    if (!offered) return name_;
    const option =
      offered.find((o) => key(o.label) === key(name_)) ??
      offered.find((o) => o.optionId === name_);
    if (!option)
      throw new Error(
        `“${column.label}” has no answer “${name_}”. The form lists the answers there are.`,
      );
    return option.optionId;
  });
  return [{ of, is, values: [...new Set(values)] }];
}
/** All the tests under one name, or none. */
const conditionsOf = (
  form: Form,
  name: string,
  tests: readonly SourceTest[],
): SourceConditions | undefined =>
  tests.length
    ? { match: form[`${name}.match`] === 'any' ? 'any' : 'all', tests }
    : undefined;
const count = (form: Form, pattern: RegExp) =>
  1 +
  Math.max(
    -1,
    ...Object.keys(form).flatMap((name) => {
      const found = pattern.exec(name);
      return found ? [Number(found[1])] : [];
    }),
  );
const each = <T>(length: number, one: (i: string) => readonly T[]): T[] =>
  Array.from({ length }, (_, i) => one(String(i))).flat();

export function sourceReportChoices(
  source: EngineSource,
  form: Form,
): SourceReportChoices {
  const columns = (name: string) =>
    count(form, new RegExp(`^${name}(\\d+)(?:\\.column)?$`, 'u'));
  const label = (id: string) =>
    reportColumns(source).find((c) => c.columnId === id)?.label ?? id;
  const taken = new Set<string>();
  const written = each(count(form, /^line(\d+)\.label$/u), (i) => {
    const name = form[`line${i}.label`]?.trim();
    if (!name) {
      if (form[`line${i}.when0.column`] || form[`line${i}.adds`]?.trim())
        throw new Error(`Line ${String(Number(i) + 1)} needs a name.`);
      return [];
    }
    const wish =
      form[`line${i}.id`] ||
      `l_${name
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/gu, '_')}`.slice(0, 26);
    let id = wish;
    for (let n = 2; taken.has(id); n += 1) id = `${wish}_${String(n)}`;
    taken.add(id);
    return [{ i, id, name }];
  });
  const lines = written.map(({ i, id, name }) => {
    const adds = answersOf(form[`line${i}.adds`] ?? '');
    const when = conditionsOf(
      form,
      `line${i}`,
      each(
        count(form, new RegExp(`^line${i}\\.when(\\d+)\\.column$`, 'u')),
        (j) => condition(source, form, `line${i}.when${j}`),
      ),
    );
    if (adds.length && when)
      throw new Error(
        `“${name}”: say what stands in it, or which lines it adds up, not both.`,
      );
    if (!adds.length && !when)
      throw new Error(`“${name}”: say what stands in it.`);
    const turned = form[`line${i}.turned`] !== undefined && { turned: true };
    return adds.length
      ? {
          kind: 'sum',
          ...turned,
          lineId: id,
          label: name,
          of: adds.map((other) => {
            const found = written.find(
              (one) => one.name.toLowerCase() === other.toLowerCase(),
            );
            if (!found)
              throw new Error(
                `“${name}” adds up “${other}”, which is no line.`,
              );
            return found.id;
          }),
        }
      : { kind: 'sorted', lineId: id, label: name, when, ...turned };
  });
  const by = each(columns('by'), (i) => {
    const id = form[`by${i}.column`];
    const called = form[`by${i}.label`]?.trim();
    return id ? [{ columnId: id, ...(called && { label: called }) }] : [];
  });
  /** The chosen columns that are ticked: for a sum, for the reader. */
  const ticked = (name: string) =>
    each(columns('by'), (i) => {
      const id = form[`by${i}.column`];
      return id && form[`by${i}.${name}`] !== undefined ? [id] : [];
    });
  const [sums, ask] = [ticked('sum'), ticked('ask')];
  const keep = conditionsOf(
    form,
    'keep',
    each(columns('keep'), (i) => condition(source, form, `keep${i}`)),
  );
  const parsed = SourceReportChoicesSchema.safeParse({
    sourceId: source.sourceId,
    ...(keep && { keep }),
    rows:
      form.rows === 'lines'
        ? {
            kind: 'lines',
            against: form.against !== undefined,
            lines,
            rest: form.rest?.trim() || 'Not sorted',
            ...(form.restBy && { restBy: form.restBy }),
            onlyFilled: form.onlyFilled !== undefined,
          }
        : {
            kind: 'by',
            columns: by,
            ...(sums.length && { sums }),
            ...(ask.length && { ask }),
          },
    figures: each(columns('figure'), (i) => {
      const id = form[`figure${i}.column`];
      return id
        ? [
            {
              columnId: id,
              label: form[`figure${i}.label`]?.trim() || label(id),
              show: form[`figure${i}.show`] || 'net',
            },
          ]
        : [];
    }),
    ...(form.balance !== undefined && {
      balance: {
        opening: form.opening?.trim() || 'At the start',
        movement: form.movement?.trim() || 'Movement',
        closing: form.closing?.trim() || 'At the end',
        by: each(3, (i) =>
          form[`balanceBy${i}`] ? [form[`balanceBy${i}`]!] : [],
        ),
      },
    }),
    ...(form.total?.trim() && { total: form.total.trim() }),
    ...(form.day && { day: form.day }),
    ...(form.compare && { compare: form.compare }),
    ...(form.opens && { opens: form.opens }),
    csv: form.csv !== undefined,
  });
  if (!parsed.success)
    throw new Error(
      form.rows === 'lines' && !lines.length
        ? 'Name at least one line, and say what stands in it.'
        : form.rows !== 'lines' && !by.length
          ? 'Choose at least one column.'
          : 'Choose at least one figure, and keep every name under 240 letters.',
    );
  return parsed.data;
}

export function sourceReportSubmission(
  targets: SourceReportTargets | undefined,
  form: Form,
) {
  const host = targets?.hosts.find(
    (one) => one.source.listSurfaceId === form.surface,
  );
  const source = targets?.sources.of(form.reads ?? '');
  if (!targets || !host || !source)
    throw new Error('Report source unavailable.');
  const previous = host.reports.find(
    (r) => r.revision.reportId === form.reportId,
  );
  if ((previous?.revision.revisionId ?? '') !== form.prior)
    throw new Error('Reopen the report before editing.');
  const retired = form.status === 'retired';
  return draftSourceReport(
    targets,
    host.source.listSurfaceId,
    form.label ?? '',
    retired ? undefined : sourceReportChoices(source, form),
    form.reportId || undefined,
    retired ? 'retired' : 'active',
  );
}
