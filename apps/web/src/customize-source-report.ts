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
  asksOf,
  unsaidChoice,
  theirChoices,
  type SourceReportChoices,
} from '../../../packages/canonical-model/src/source-report.js';
import type { RowPaperLayout } from '../../../packages/canonical-model/src/row-papers.js';
import { causeColumns } from '../../../packages/canonical-model/src/source-explain-schema.js';
import {
  answersThereAre,
  conditionColumns,
} from '../../../packages/canonical-model/src/source-condition.js';
import {
  CONDITION_HINT,
  conditionIn,
  conditionInputs,
  listOf,
  listText,
} from './customize-source-condition.js';
import {
  besideChoices,
  besideFields,
  besideOffer,
} from './customize-source-beside.js';
import { explainChoices, explainFields } from './customize-source-explain.js';
import {
  editing,
  hidden,
  named,
  select,
  SHOW,
  text,
  tick,
} from './customize-source-inputs.js';
import { escapeHtml as h } from './html.js';

const KEEP = 4;
const ROWS = 8;
const FIGURES = 6;
/** Empty lines to fill in; saving and opening again gives as many more. */
const MORE_LINES = 4;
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

/** Columns the report was saved with that its source has no more: their boxes
 * stand on None below, and saving leaves them out. */
function goneWords(
  source: EngineSource,
  choices: SourceReportChoices | undefined,
): string {
  if (!choices) return '';
  const there = new Set(reportColumns(source).map((c) => c.columnId));
  const { rows, figures, keep, balance, day, explain } = choices;
  const names = [
    ...figures.filter((f) => !there.has(f.columnId)).map((f) => f.label),
    ...[
      ...(rows.kind === 'by'
        ? rows.columns.map((c) => c.columnId)
        : [
            ...rows.lines.flatMap((l) =>
              l.kind === 'sorted' ? conditionColumns(l.when) : [],
            ),
            ...(rows.restBy ? [rows.restBy] : []),
          ]),
      ...conditionColumns(keep),
      ...(balance?.by ?? []),
      ...(day ? [day] : []),
      ...(explain ? causeColumns(explain) : []),
    ]
      .filter((id) => !there.has(id))
      .map(
        (id) =>
          (rows.kind === 'by' &&
            rows.columns.find((c) => c.columnId === id)?.label) ||
          id.slice(id.lastIndexOf('.') + 1).replaceAll('_', ' '),
      ),
  ];
  return names.length
    ? `<p role="alert">${h(`Not there any more, and left out when you save: ${[...new Set(names)].join(', ')}.`)}</p>`
    : '';
}

export function sourceReportEditor(
  target: SourceReportHost,
  source: EngineSource,
  start: {
    readonly label: string;
    readonly choices: SourceReportChoices | undefined;
    readonly reportId?: string;
    readonly revisionId?: string;
    /** REPORT-TWO-1: what stands beside it, once that is chosen. */
    readonly beside?: EngineSource;
    /** YEAR-SLIPS-1: the layouts in use for rows of a report. */
    readonly layouts?: readonly RowPaperLayout[];
  },
  /** What can stand beside it, by name. */
  offered: readonly EngineSourceName[] = [],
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
    const when = one?.kind === 'sorted' ? one.when : undefined;
    const adds =
      one?.kind === 'sum'
        ? listText(
            one.of.map((id) => lines.find((l) => l.lineId === id)?.label ?? id),
          )
        : '';
    return `<fieldset><legend>Line ${String(i + 1)}</legend>${hidden(`line${String(i)}.id`, one?.lineId ?? '')}<label>Place <input type="number" name="line${String(i)}.place" value="${one ? String(i + 1) : ''}" min="0" step="any"></label>${text(`line${String(i)}.label`, 'Name', one?.label ?? '')}${conditionInputs(source, `line${String(i)}.when`, when, 1)}${text(`line${String(i)}.adds`, 'Or adds up these lines, by name', adds)} ${tick(`line${String(i)}.turned`, 'Show with the other sign, as income is in a statement', one?.turned ?? false)} ${tick(`line${String(i)}.apart`, 'It counts in the sum, but neither came in nor went out', one?.kind === 'sorted' && one.apart === true)}</fieldset>`;
  };
  return `<form class="panel" method="post" data-source-report-form>${hidden('action', 'draft')}${hidden('kind', 'addReportRevision')}${hidden('surface', target.source.listSurfaceId)}${hidden('reads', source.sourceId)}${hidden('reportId', start.reportId ?? '')}${hidden('prior', start.revisionId ?? '')}<p>Reads “${h(source.label)}”: one row is ${h(source.row)}. It stands beside the list “${h(target.label)}”.</p><label>Report name <input name="label" value="${h(start.label)}" required maxlength="240"></label>
${goneWords(source, choices)}${start.beside && choices?.beside?.sourceId === start.beside.sourceId ? goneWords(start.beside, theirChoices(choices)) : ''}${asksOf(
    source,
    start.beside,
  )
    .map(
      ({ choiceId, label, words, options }, i) =>
        // Nothing is chosen for anybody: the first answer is that nobody said.
        `<fieldset class="panel" data-source-choice><legend>${h(label)}</legend>${select(
          `chosen${String(i)}`,
          label,
          options.map((o) => [o.optionId, o.label] as const),
          choices?.chosen?.find((one) => one.choiceId === choiceId)?.optionId ??
            '',
          'Choose one',
        )}<small class="form-hint">${h(words)}</small></fieldset>`,
    )
    .join(
      '',
    )}<fieldset class="panel"><legend>Which rows count</legend>${conditionInputs(source, 'keep', choices?.keep, KEEP)}<small class="form-hint">${h(CONDITION_HINT)}</small>${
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
      `<p>${select(`by${String(i)}.column`, `Column ${String(i + 1)}`, named(words), by[i]?.columnId ?? '', 'None')} ${text(`by${String(i)}.label`, 'Called', by[i]?.label ?? '')} ${tick(`by${String(i)}.sum`, 'Add up what is alike up to here', (rows?.kind === 'by' && rows.sums?.includes(by[i]?.columnId ?? '')) || false)} ${tick(`by${String(i)}.ask`, 'The reader may choose', (rows?.kind === 'by' && rows.ask?.includes(by[i]?.columnId ?? '')) || false)} ${text(`by${String(i)}.none`, 'A row without one is called', by[i]?.none ?? '', ' placeholder="Not given"')}</p>`,
  ).join(
    '',
  )}</details><details${sorted ? ' open' : ''}><summary>A statement: its lines, in order</summary>${
    source.together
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
      return `<p>${select(`figure${String(i)}.column`, `Figure ${String(i + 1)}`, named(figures), one?.columnId ?? (choices || i ? '' : (figures[0]?.columnId ?? '')), 'None')} ${select(`figure${String(i)}.show`, 'Shows', SHOW, one?.show ?? 'net')} ${text(`figure${String(i)}.label`, 'Called', one?.label ?? '')}${start.beside ? ` ${tick(`figure${String(i)}.turned`, 'With the other sign, as income is in the books', one?.turned ?? false)}` : ''}</p>`;
    },
  ).join(
    '',
  )}${text('total', 'All of it together is called (empty: not shown)', choices ? (choices.total ?? '') : 'Total')}</fieldset>${
    start.beside
      ? besideFields(source, start.beside, choices)
      : besideOffer(target, source, start.reportId, offered)
  }${
    source.stoodAt && !start.beside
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
        } ${
          start.beside
            ? ''
            : select(
                'compare',
                'Beside it',
                [
                  ['before', 'The period before'],
                  ['yearBefore', 'The same period a year earlier'],
                ],
                choices?.compare ?? '',
                'Nothing',
              )
        } ${select(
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
  }${papersPart(source, start.layouts ?? [], choices)}${
    start.beside || source.speaksOf !== 'now' || days.length
      ? explainFields(source, choices, start.beside)
      : ''
  }${tick('csv', 'Allow audited CSV', choices?.csv ?? true)}<button class="primary-action" name="status" value="active">Draft report</button>${start.reportId ? `${COPY_REPORT}<button class="secondary-action" name="status" value="retired">Draft retirement</button>` : ''}</form>`;
}

/** YEAR-SLIPS-1: a paper for each record the first column names. It is offered
 * where a column names records, and says where a layout is made. */
function papersPart(
  source: EngineSource,
  layouts: readonly RowPaperLayout[],
  choices: SourceReportChoices | undefined,
): string {
  const types = new Set(
    source.columns.flatMap(({ value }) =>
      value.kind === 'record' ? value.typeIds : [],
    ),
  );
  if (!types.size) return '';
  const papers = choices?.papers;
  const offered = layouts.filter(({ entityId }) => types.has(entityId));
  return `<fieldset class="panel" data-row-papers><legend>A paper for each row</legend>${select(
    'papersLayout',
    'Layout',
    offered.map((one) => [one.templateId, one.label] as const),
    papers?.layout ?? '',
    'No papers',
  )}${select(
    'papersFigure',
    'No paper where',
    Array.from(
      { length: FIGURES },
      (_, i) =>
        [
          String(i),
          choices?.figures[i]?.label ?? `Figure ${String(i + 1)}`,
        ] as const,
    ),
    String(papers?.least?.figure ?? 0),
  )}${text('papersLeast', 'is below (empty: every row gets one)', papers?.least?.amount ?? '')}${text('papersCurrency', 'in the currency (for money that can be in several)', papers?.least?.currency ?? '')}<small class="form-hint">${h(
    `The first column then names a record, such as “… the record itself”. Whoever may add files makes the papers with a button on the report.${
      offered.length
        ? ''
        : ' There is no layout yet: under Document templates choose the record type, then “New layout for the rows of a report”.'
    }`,
  )}</small></fieldset>`;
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
  /** What stands beside it, when the form has a second side. */
  theirs?: EngineSource,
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
    // An empty place is the end; the same place twice, the new line first.
    const place = form[`line${i}.place`]?.trim();
    const at = place ? Number(place) : Infinity;
    if (Number.isNaN(at))
      throw new Error(`“${name}”: give its place as a number.`);
    return [{ i, id, name, at, kept: Boolean(form[`line${i}.id`]) }];
  }).toSorted((a, b) =>
    a.at === b.at ? Number(a.kept) - Number(b.kept) : a.at - b.at,
  );
  const lines = written.map(({ i, id, name }) => {
    const adds = listOf(form[`line${i}.adds`] ?? '');
    const when = conditionIn(source, form, `line${i}.when`);
    if (adds.length && when)
      throw new Error(
        `“${name}”: say what stands in it, or which lines it adds up, not both.`,
      );
    if (!adds.length && !when)
      throw new Error(`“${name}”: say what stands in it.`);
    const turned = form[`line${i}.turned`] !== undefined && { turned: true };
    const apart = form[`line${i}.apart`] !== undefined && { apart: true };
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
      : { kind: 'sorted', lineId: id, label: name, when, ...turned, ...apart };
  });
  const by = each(columns('by'), (i) => {
    const id = form[`by${i}.column`];
    const called = form[`by${i}.label`]?.trim();
    const none = form[`by${i}.none`]?.trim();
    return id
      ? [
          {
            columnId: id,
            ...(called && { label: called }),
            ...(none && { none }),
          },
        ]
      : [];
  });
  /** The chosen columns that are ticked: for a sum, for the reader. */
  const ticked = (name: string) =>
    each(columns('by'), (i) => {
      const id = form[`by${i}.column`];
      return id && form[`by${i}.${name}`] !== undefined ? [id] : [];
    });
  const [sums, ask] = [ticked('sum'), ticked('ask')];
  const keep = conditionIn(source, form, 'keep');
  const chosen = asksOf(source, theirs).flatMap(({ choiceId }, i) => {
    const optionId = form[`chosen${String(i)}`];
    return optionId ? [{ choiceId, optionId }] : [];
  });
  const figures = each(columns('figure'), (i) => {
    const id = form[`figure${i}.column`];
    return id
      ? [
          {
            at: i,
            columnId: id,
            label: form[`figure${i}.label`]?.trim() || label(id),
            show: form[`figure${i}.show`] || 'net',
            ...(form[`figure${i}.turned`] !== undefined && { turned: true }),
          },
        ]
      : [];
  });
  const explain = explainChoices(
    source,
    form,
    figures,
    form.rows === 'lines' ? [] : by.map(({ columnId }) => columnId),
    theirs,
  );
  const unsaid = unsaidChoice(source, { chosen }, theirs);
  if (unsaid !== null) throw new Error(unsaid);
  const parsed = SourceReportChoicesSchema.safeParse({
    sourceId: source.sourceId,
    ...(chosen.length && { chosen }),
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
    figures: figures.map(({ columnId, label: called, show, turned }) => ({
      columnId,
      label: called,
      show,
      ...(turned && { turned }),
    })),
    ...(theirs && { beside: besideChoices(theirs, form) }),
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
    ...(form.papersLayout && {
      papers: {
        layout: form.papersLayout,
        ...(form.papersLeast?.trim() && {
          least: {
            figure: Number(form.papersFigure ?? 0),
            amount: form.papersLeast.trim(),
            ...(form.papersCurrency?.trim() && {
              currency: form.papersCurrency.trim().toUpperCase(),
            }),
          },
        }),
      },
    }),
    ...(explain !== undefined && { explain }),
    csv: form.csv !== undefined,
  });
  if (
    !parsed.success &&
    parsed.error.issues.some(({ path }) => path[0] === 'papers')
  )
    throw new Error(
      'A paper for each row: write the amount below which none is made as a number, such as 500.00, and its currency by three letters, such as CAD.',
    );
  if (!parsed.success)
    throw new Error(
      form.rows === 'lines' && !lines.length
        ? 'Name at least one line, and say what stands in it.'
        : form.rows !== 'lines' && !by.length
          ? 'Choose at least one column.'
          : theirs
            ? 'Say for each column what it meets and for each figure what it is set against, one to three of each, and keep every name under 240 letters.'
            : 'Choose at least one figure, and keep every name under 240 letters.',
    );
  return parsed.data;
}

/** A report whose source is not there any more can still be taken off. */
export const goneSourceReportForm = (
  target: SourceReportHost,
  report: SourceReportHost['reports'][number],
): string =>
  `<form class="panel" method="post">${hidden('action', 'draft')}${hidden('kind', 'addReportRevision')}${hidden('surface', target.source.listSurfaceId)}${hidden('reads', 'gone')}${hidden('reportId', report.revision.reportId)}${hidden('prior', report.revision.revisionId)}${hidden('label', report.label)}<p>What “${h(report.label)}” reads is not there any more. It can be taken off; its figures come back by themselves if its source does.</p><button class="secondary-action" name="status" value="retired">Draft retirement</button></form>`;

export function sourceReportSubmission(
  targets: SourceReportTargets | undefined,
  form: Form,
) {
  const host = targets?.hosts.find(
    (one) => one.source.listSurfaceId === form.surface,
  );
  const source = targets?.sources.of(form.reads ?? '');
  const theirs = form.besideReads
    ? targets?.sources.of(form.besideReads)
    : undefined;
  const retired = form.status === 'retired';
  if (
    !targets ||
    !host ||
    ((!source || (form.besideReads && !theirs)) && !retired)
  )
    throw new Error('Report source unavailable.');
  const previous = host.reports.find(
    (r) => r.revision.reportId === form.reportId,
  );
  if ((previous?.revision.revisionId ?? '') !== form.prior)
    throw new Error('Reopen the report before editing.');
  return draftSourceReport(
    targets,
    host.source.listSurfaceId,
    form.label ?? '',
    retired ? undefined : sourceReportChoices(source!, form, theirs),
    form.reportId || undefined,
    retired ? 'retired' : 'active',
  );
}
