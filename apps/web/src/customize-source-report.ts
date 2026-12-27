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
  answersThereAre,
  isFigureColumn,
  reportColumns,
  SourceReportChoicesSchema,
  type SourceCondition,
  type SourceReportChoices,
} from '../../../packages/canonical-model/src/source-report.js';
import { sourceAnswerLabel } from '../../../packages/canonical-model/src/source-report-words.js';
import { escapeHtml as h } from './html.js';

const KEEP = 4;
const ROWS = 8;
const FIGURES = 6;
/** Empty lines to fill in; saving and opening again gives as many more. */
const MORE_LINES = 4;
const HOW = [
  ['oneOf', 'is'],
  ['noneOf', 'is not'],
  ['filled', 'is given'],
  ['empty', 'is not given'],
  ['withinDays', 'is over, or comes within days'],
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

/** Answers as they are typed: names with commas between, quoted when a name
 * has a comma of its own. */
const answersText = (source: EngineSource, one: SourceCondition | undefined) =>
  !one
    ? ''
    : one.kind === 'withinDays'
      ? String(one.days)
      : 'values' in one
        ? one.values
            .map((value) => sourceAnswerLabel(source, one.columnId, value))
            .map((name) =>
              /[",]/u.test(name) ? `"${name.replaceAll('"', '""')}"` : name,
            )
            .join(', ')
        : '';
const answersOf = (typed: string) =>
  [...typed.matchAll(/\s*(?:"((?:[^"]|"")*)"|([^,]+))/gu)]
    .map((found) => (found[1]?.replaceAll('""', '"') ?? found[2] ?? '').trim())
    .filter((name) => name !== '');

function conditionInputs(
  source: EngineSource,
  name: string,
  one: SourceCondition | undefined,
) {
  const words = source.columns.filter((c) => !isFigureColumn(c));
  return `<p>${select(`${name}.column`, 'Where', named(words), one?.columnId ?? '', 'Nothing asked')} ${select(`${name}.how`, 'How', HOW, one?.kind ?? 'oneOf')} ${text(`${name}.answers`, 'Answers, with commas between', answersText(source, one))}</p>`;
}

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
    const when = one?.kind === 'sorted' ? one.when : [];
    const adds =
      one?.kind === 'sum'
        ? one.of
            .map((id) => lines.find((l) => l.lineId === id)?.label ?? id)
            .join(', ')
        : '';
    return `<fieldset><legend>Line ${String(i + 1)}</legend>${hidden(`line${String(i)}.id`, one?.lineId ?? '')}${text(`line${String(i)}.label`, 'Name', one?.label ?? '')}${Array.from(
      { length: Math.min(8, when.length + 1) },
      (_, j) =>
        conditionInputs(source, `line${String(i)}.when${String(j)}`, when[j]),
    ).join(
      '',
    )}${text(`line${String(i)}.adds`, 'Or adds up these lines, by name', adds)} ${tick(`line${String(i)}.turned`, 'Show with the other sign, as income is in a statement', one?.turned ?? false)}</fieldset>`;
  };
  return `<form class="panel" method="post" data-source-report-form>${hidden('action', 'draft')}${hidden('kind', 'addReportRevision')}${hidden('surface', target.source.listSurfaceId)}${hidden('reads', source.sourceId)}${hidden('reportId', start.reportId ?? '')}${hidden('prior', start.revisionId ?? '')}<p>Reads “${h(source.label)}”: one row is ${h(source.row)}. It stands beside the list “${h(target.label)}”.</p><label>Report name <input name="label" value="${h(start.label)}" required maxlength="240"></label>
<fieldset class="panel"><legend>Which rows count</legend>${Array.from({ length: Math.max(KEEP, Math.min(8, (choices?.keep.length ?? 0) + 1)) }, (_, i) => conditionInputs(source, `keep${String(i)}`, choices?.keep[i])).join('')}${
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
      `<p>${select(`by${String(i)}.column`, `Column ${String(i + 1)}`, named(words), by[i]?.columnId ?? '', 'None')} ${text(`by${String(i)}.label`, 'Called', by[i]?.label ?? '')}</p>`,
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
  )}${text('total', 'All of it together is called', choices?.total ?? 'Total')}</fieldset>${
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
        )}</p>`
      : ''
  }${tick('csv', 'Allow audited CSV', choices?.csv ?? true)}<button class="primary-action" name="status" value="active">Draft report</button>${start.reportId ? '<button class="secondary-action" name="status" value="retired">Draft retirement</button>' : ''}</form>`;
}

type Form = Readonly<Record<string, string>>;

/** The chosen answers by their ID; a name that is none is said back. */
function condition(
  source: EngineSource,
  form: Form,
  name: string,
): SourceCondition[] {
  const id = form[`${name}.column`];
  if (!id) return [];
  const column = source.columns.find((c) => c.columnId === id);
  if (!column) throw new Error('Choose one of the offered columns.');
  const how = form[`${name}.how`] ?? 'oneOf';
  const typed = form[`${name}.answers`] ?? '';
  if (how === 'filled' || how === 'empty') return [{ kind: how, columnId: id }];
  if (how === 'withinDays') {
    if (!/^\d{1,4}$/u.test(typed.trim()))
      throw new Error(`“${column.label}”: enter a number of days.`);
    return [{ kind: how, columnId: id, days: Number(typed.trim()) }];
  }
  const answers = answersOf(typed);
  if (!answers.length)
    throw new Error(`“${column.label}”: name at least one answer.`);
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
  return [
    {
      kind: how === 'noneOf' ? 'noneOf' : 'oneOf',
      columnId: id,
      values: [...new Set(values)],
    },
  ];
}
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
    const when = each(
      count(form, new RegExp(`^line${i}\\.when(\\d+)\\.column$`, 'u')),
      (j) => condition(source, form, `line${i}.when${j}`),
    );
    if (adds.length && when.length)
      throw new Error(
        `“${name}”: say what stands in it, or which lines it adds up, not both.`,
      );
    if (!adds.length && !when.length)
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
  const parsed = SourceReportChoicesSchema.safeParse({
    sourceId: source.sourceId,
    keep: each(columns('keep'), (i) => condition(source, form, `keep${i}`)),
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
        : { kind: 'by', columns: by },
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
    total: form.total?.trim() || 'Total',
    ...(form.day && { day: form.day }),
    ...(form.compare && { compare: form.compare }),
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
