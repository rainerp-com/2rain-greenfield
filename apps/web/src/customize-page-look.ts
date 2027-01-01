import {
  BUTTON_ICONS,
  BUTTON_PURPOSES,
  COLUMN_OVERFLOWS,
  COLUMN_WIDTHS,
  FIELD_SPANS,
  MAX_BUTTON_MENUS,
  MAX_NEXT_BUTTONS,
  TONES,
  type ButtonIcon,
  type ButtonLook,
  type ButtonPurpose,
  type Tone,
} from '../../../packages/canonical-model/src/surface-presentation-schema.js';
import { canonicalizeAndHash } from '../../../packages/canonical-model/src/index.js';
import {
  presentationMember,
  type PresentationTarget,
} from '../../../packages/customization/src/presentation-revision.js';
import { lookValues } from '../../../packages/canonical-model/src/surface-presentation.js';
import { conditionFromForm, conditionRows } from './customize-condition.js';
import { escapeHtml as h } from './html.js';

/**
 * SCREENS-UPGRADE-1: the Customize editor of how one list or record page
 * looks: widths, the columns of its line tables, its buttons, and what is
 * coloured, greyed out or hidden when something is true. It offers the listed
 * parts only and submits the draft the assistant would write, so both reach
 * the one builder (`presentationMember`).
 */
type Form = Readonly<Record<string, string>>;
type Choice = readonly [value: string, label: string];

const TONE_WORDS: Readonly<Record<Tone, string>> = {
  blocked: 'Red: stop, a problem',
  attention: 'Amber: look at this',
  success: 'Green: good, done',
  inProgress: 'Company colour: under way',
  neutral: 'Grey: for information',
};
const PURPOSE_WORDS: Readonly<Record<ButtonPurpose, string>> = {
  main: 'Main: the thing to do next (one a page)',
  ordinary: 'Ordinary',
  quiet: 'Quiet: like a link',
  danger: 'Careful: removes or cannot be undone',
};
const ICON_WORDS: Readonly<Record<ButtonIcon, string>> = {
  check: 'Tick',
  cross: 'Cross',
  plus: 'Plus',
  edit: 'Pencil',
  print: 'Printer',
  send: 'Paper plane',
  calendar: 'Calendar',
  clock: 'Clock',
  truck: 'Truck',
  box: 'Box',
  invoice: 'Invoice',
  person: 'Person',
  phone: 'Phone',
  flag: 'Flag',
  wrench: 'Wrench',
  arrow: 'Arrow',
  lock: 'Lock',
};
const SPAN_WORDS = {
  full: 'Whole row',
  half: 'Half',
  third: 'A third',
  quarter: 'A quarter',
} as const;
const WIDTH_WORDS = {
  narrow: 'Narrow',
  normal: 'Normal',
  wide: 'Wide',
  auto: 'As wide as it needs',
} as const;
const select = (
  name: string,
  label: string,
  choices: readonly Choice[],
  now = '',
  hideLabel = false,
) =>
  `<label>${hideLabel ? `<span class="sr-only">${h(label)}</span>` : h(label)} <select name="${h(name)}">${choices.map(([value, words]) => `<option value="${h(value)}"${value === now ? ' selected' : ''}>${h(words)}</option>`).join('')}</select></label>`;
const groups = (
  name: string,
  label: string,
  of: readonly (readonly [string, readonly Choice[]])[],
) =>
  `<label>${h(label)} <select name="${h(name)}" required><option value="">Choose…</option>${of
    .filter(([, choices]) => choices.length)
    .map(
      ([title, choices]) =>
        `<optgroup label="${h(title)}">${choices.map(([value, words]) => `<option value="${h(value)}">${h(words)}</option>`).join('')}</optgroup>`,
    )
    .join('')}</select></label>`;

const digest = (target: PresentationTarget) =>
  canonicalizeAndHash(target as never).contentHash;
const pageName = (target: PresentationTarget) =>
  target.label.replace(/ detail$/iu, '');
const active = (target: PresentationTarget) =>
  target.current?.status === 'active' ? target.current : null;

export function lookPicker(targets: readonly PresentationTarget[]): string {
  const options = (page: boolean): Choice[] =>
    targets
      .filter((target) => !!target.page === page)
      .map((target) => [target.surfaceId, pageName(target)]);
  return targets.length
    ? `<form method="get" action="/"><fieldset class="panel"><legend>Looks and rules</legend><input type="hidden" name="customize" value=""><p>Field and column sizes, buttons, and what is coloured, greyed out or hidden when something is true.</p>${groups(
        'looks',
        'Page',
        [
          ['Record pages', options(true)],
          ['Lists', options(false)],
        ],
      )} <button class="primary-action">Choose its looks</button></fieldset></form>`
    : '';
}

export function lookEditor(target: PresentationTarget): string {
  const hidden = (name: string, value: string) =>
    `<input type="hidden" name="${h(name)}" value="${h(value)}">`;
  const source =
    hidden('action', 'draft') +
    hidden('kind', 'addPresentationRevision') +
    hidden('looks', target.surfaceId) +
    hidden('source', digest(target));
  const now = active(target);
  return `${target.page ? pageSizes(target, source) + nextSteps(target, source) : listSizes(target, source)}${newRules(target, source)}${
    (now?.toneRules.length ?? 0) + (now?.states?.length ?? 0)
      ? `<section class="panel"><h2>Rules now</h2><ul class="look-rules">${[
          ...(now?.toneRules ?? []).map(
            (rule) =>
              [rule.reason.text, TONE_WORDS[rule.tone].split(':')[0]!] as const,
          ),
          ...(now?.states ?? []).map(
            (rule) =>
              [
                rule.reason.text,
                rule.effect === 'hide' ? 'Hidden' : 'Greyed out',
              ] as const,
          ),
        ]
          .map(
            ([reason, effect]) =>
              `<li><form method="post">${source}${hidden('look', 'remove')}${hidden('reason', reason)}<span><strong>${h(reason)}</strong> · ${h(effect)}</span> <button class="secondary-action">Remove</button></form></li>`,
          )
          .join('')}</ul></section>`
      : ''
  }`;
}

function pageSizes(target: PresentationTarget, source: string): string {
  const page = target.page!;
  const now = active(target);
  const span = (fieldId: string) =>
    now?.sizing.find(
      (entry) => entry.kind === 'formField' && entry.fieldId === fieldId,
    ) as { span: string } | undefined;
  const looks = new Map((now?.buttons ?? []).map((one) => [one.buttonId, one]));
  const menus = now?.menus ?? [];
  const menuSlots = Array.from({ length: MAX_BUTTON_MENUS }, (_, n) => n);
  const places: Choice[] = [
    ['', 'Where it is'],
    ['bar', 'In the bar at the top'],
    ['menu', 'In the page’s “…” menu'],
    ...menuSlots.map((n, at): Choice => [
      `m${String(n)}`,
      `In drop-down ${String(n + 1)}${menus[at] ? `: ${menus[at].label.text}` : ''}`,
    ]),
    ...page.sections.map((one, at): Choice => [
      `s${String(at)}`,
      `In the section ${one.label}`,
    ]),
    ...page.fields.map((one, at): Choice => [
      `f${String(at)}`,
      `Beside ${one.label}`,
    ]),
  ];
  // Only a button that opens a pop-up can wait on a row or behind a field.
  const popupPlaces: Choice[] = [
    ['rows', 'On every row, as there is room'],
    ['rowsbutton', 'On every row, always in sight'],
    ['rowsmenu', 'On every row, in its “…” menu'],
    ...page.fields.map((one, at): Choice => [
      `o${String(at)}`,
      `Press ${one.label} to open it`,
    ]),
  ];
  const placeNow = (look: ButtonLook | undefined) => {
    const place = look?.place;
    return !place
      ? ''
      : place.at === 'rows'
        ? `rows${place.as ?? ''}`
        : place.at === 'menu' && place.menuId
          ? `m${String(menus.findIndex((one) => one.menuId === place.menuId))}`
          : place.at === 'section'
            ? `s${String(page.sections.findIndex((one) => one.id === place.sectionId))}`
            : place.at === 'field'
              ? `${place.opens ? 'o' : 'f'}${String(page.fields.findIndex((one) => one.id === place.fieldId))}`
              : place.at;
  };
  return `<form method="post" class="panel look-editor">${source}<input type="hidden" name="look" value="page"><h2>Sizes, columns and buttons</h2>
<details open><summary>How wide each field is</summary><p>On the record page and on its form. A phone gives every field the whole row.</p><div class="look-grid">${page.fields
    .map((one, at) =>
      select(
        `field${String(at)}`,
        one.label,
        [
          ['standard', 'Standard'],
          ...FIELD_SPANS.map((value): Choice => [value, SPAN_WORDS[value]]),
        ],
        span(one.id)?.span ?? 'standard',
      ),
    )
    .join('')}</div>${select(
    'labels',
    'Where each field’s name stands',
    [
      ['standard', 'As the application'],
      ['above', 'Above the field'],
      ['beside', 'Beside the field'],
    ],
    now?.labels ?? 'standard',
  )}</details>
${page.tables.map((table, at) => tableSizes(target, table, at)).join('')}
<details open><summary>Buttons</summary><p>The application paints each button for what it does, so a careful one looks the same everywhere.</p><div class="data-table-wrap"><table class="look-table"><thead><tr><th scope="col">Button</th><th scope="col">What it is for</th><th scope="col">Picture</th><th scope="col">Where it stands</th><th scope="col">Also on the form</th><th scope="col">Afterwards</th></tr></thead><tbody>${page.buttons
    .map((one, at) => {
      const look = looks.get(one.id);
      const n = String(at);
      return `<tr><th scope="row">${h(one.label)}</th><td>${select(`purpose${n}`, `What ${one.label} is for`, [['', 'As it is'], ...BUTTON_PURPOSES.map((value): Choice => [value, PURPOSE_WORDS[value]])], look?.purpose, true)}</td><td>${select(`icon${n}`, `Picture of ${one.label}`, [['', 'None'], ...BUTTON_ICONS.map((value): Choice => [value, ICON_WORDS[value]])], look?.icon, true)}</td><td>${select(`place${n}`, `Where ${one.label} stands`, [...places, ...(one.opens ? popupPlaces : one.id === 'edit' ? popupPlaces.slice(0, 3) : [])], placeNow(look), true)}</td><td>${one.opens ? `<label><input type="checkbox" name="form${n}" value="yes"${look?.onForm ? ' checked' : ''}><span class="sr-only"> ${h(one.label)} in the form’s “…” menu</span></label>` : '<span class="muted">—</span>'}</td><td>${one.makes ? `<label><input type="checkbox" name="goes${n}" value="made"${look?.goesTo ? ' checked' : ''}> Go to what it made<span class="sr-only">, after ${h(one.label)}</span></label>` : '<span class="muted">—</span>'}</td></tr>`;
    })
    .join('')}</tbody></table></div></details>
<details${menus.length ? ' open' : ''}><summary>Drop-downs</summary><p>Several buttons under one name, when they do not all fit. Name one here, then put buttons in it above. One without buttons goes away.</p><div class="data-table-wrap"><table class="look-table"><thead><tr><th scope="col">Drop-down</th><th scope="col">Name</th><th scope="col">What it is for</th><th scope="col">Picture</th><th scope="col">Where it stands</th></tr></thead><tbody>${menuSlots
    .map((at) => {
      const menu = menus[at];
      const n = String(at);
      const which = `drop-down ${String(at + 1)}`;
      const place = menu?.place;
      return `<tr><th scope="row">${String(at + 1)}</th><td><label><span class="sr-only">Name of ${which}</span><input name="menu${n}" maxlength="40" autocomplete="off" value="${h(menu?.label.text ?? '')}"></label></td><td>${select(`menupurpose${n}`, `What ${which} is for`, [['', 'Ordinary'], ...BUTTON_PURPOSES.filter((value) => value !== 'ordinary').map((value): Choice => [value, PURPOSE_WORDS[value]])], menu?.purpose, true)}</td><td>${select(`menuicon${n}`, `Picture of ${which}`, [['', 'None'], ...BUTTON_ICONS.map((value): Choice => [value, ICON_WORDS[value]])], menu?.icon, true)}</td><td>${select(
        `menuplace${n}`,
        `Where ${which} stands`,
        [
          ['', 'In the bar at the top'],
          ...page.sections.map((one, i): Choice => [
            `s${String(i)}`,
            `In the section ${one.label}`,
          ]),
          ...page.fields.map((one, i): Choice => [
            `f${String(i)}`,
            `Beside ${one.label}`,
          ]),
        ],
        place?.at === 'section'
          ? `s${String(page.sections.findIndex((one) => one.id === place.sectionId))}`
          : place?.at === 'field'
            ? `f${String(page.fields.findIndex((one) => one.id === place.fieldId))}`
            : '',
        true,
      )}</td></tr>`;
    })
    .join(
      '',
    )}</tbody></table></div></details><button class="primary-action">Draft change</button></form>`;
}

/** NEXT-STEP-1: what the page marks as the next step, stage by stage. */
function nextSteps(target: PresentationTarget, source: string): string {
  const { stages, buttons, listButtons } = target.page!;
  if (!stages.length) return '';
  const now = new Map(
    (active(target)?.nextSteps ?? []).map((one) => [one.stateId, one.buttons]),
  );
  const offered: Choice[] = [
    ...buttons.map((one, at): Choice => [`b${String(at)}`, one.label]),
    ...listButtons.map((one, at): Choice => [
      `l${String(at)}`,
      `${one.label} (from its list, for this one)`,
    ]),
  ];
  const valueOf = (id: string | undefined) => {
    const at = buttons.findIndex((one) => one.id === id);
    const listed = listButtons.findIndex((one) => one.id === id);
    return at >= 0 ? `b${String(at)}` : listed >= 0 ? `l${String(listed)}` : '';
  };
  return `<form method="post" class="panel look-editor" data-next-steps>${source}<input type="hidden" name="look" value="next"><h2>What comes next</h2><p>The page marks one button as the next step. Say for each stage which one it is. If the first cannot be pressed then, because it is done, hidden or not for this person, the next one counts. It gives nobody a right.</p><div class="data-table-wrap"><table class="look-table"><thead><tr><th scope="col">Stage</th><th scope="col">Next step</th>${Array.from({ length: MAX_NEXT_BUTTONS - 1 }, () => '<th scope="col">Else</th>').join('')}</tr></thead><tbody>${stages
    .map((stage, at) => {
      const chosen = now.get(stage.id);
      return `<tr><th scope="row">${h(stage.label)}</th>${Array.from(
        { length: MAX_NEXT_BUTTONS },
        (_, n) =>
          `<td>${select(
            `next${String(at)}_${String(n)}`,
            n
              ? `Else, at ${stage.label}, choice ${String(n + 1)}`
              : `Next step at ${stage.label}`,
            [
              ...(n
                ? ([['', '—']] as const)
                : ([
                    ['', 'As the page works it out'],
                    ['none', 'Nothing comes next'],
                  ] as const)),
              ...offered,
            ],
            n || chosen?.length ? valueOf(chosen?.[n]) : chosen ? 'none' : '',
            true,
          )}</td>`,
      ).join('')}</tr>`;
    })
    .join(
      '',
    )}</tbody></table></div><button class="primary-action">Draft change</button></form>`;
}

/** What the form above says: only the stages that it changes. */
function nextDraft(target: PresentationTarget, form: Form) {
  const page = target.page;
  if (!page) throw new Error('Choose a record page.');
  const now = new Map(
    (active(target)?.nextSteps ?? []).map((one) => [one.stateId, one.buttons]),
  );
  return {
    nextSteps: page.stages.flatMap((stage, at) => {
      const said = Array.from(
        { length: MAX_NEXT_BUTTONS },
        (_, n) => form[`next${String(at)}_${String(n)}`] ?? '',
      );
      const buttons = said.flatMap((value) => {
        const found = /^([bl])(\d+)$/u.exec(value);
        const one =
          found &&
          (found[1] === 'b' ? page.buttons : page.listButtons)[
            Number(found[2])
          ];
        return one ? [one.id] : [];
      });
      if (said[0] === 'none' && buttons.length)
        throw new Error(
          `Say at “${stage.label}” either that nothing comes next, or which button does.`,
        );
      if (new Set(buttons).size !== buttons.length)
        throw new Error(`Name each button once at “${stage.label}”.`);
      if (!buttons.length && said[0] !== 'none')
        return now.has(stage.id) ? [{ stage: stage.id }] : [];
      return [{ stage: stage.id, buttons }];
    }),
  };
}

type Table = NonNullable<PresentationTarget['page']>['tables'][number];
/** A line table's columns in the order they stand now. */
function arranged(target: PresentationTarget, table: Table) {
  const now = active(target)?.sizing.find(
    (entry) => entry.kind === 'lineTable' && entry.tableId === table.id,
  );
  const look = now?.kind === 'lineTable' ? now : { order: [], hidden: [] };
  const order: readonly string[] = look.order;
  const hidden: readonly string[] = look.hidden;
  const place = (id: string) =>
    order.includes(id) ? order.indexOf(id) : order.length;
  return table.columns
    .map((column, at) => ({ column, at, hidden: hidden.includes(column.id) }))
    .sort((a, b) => place(a.column.id) - place(b.column.id) || a.at - b.at);
}

function tableSizes(
  target: PresentationTarget,
  table: Table,
  index: number,
): string {
  const now = active(target);
  const columns = arranged(target, table);
  return `<details open><summary>Lines: ${h(table.label)}</summary><p>A hidden column leaves the page. Where lines are typed it waits under More.</p><div class="data-table-wrap"><table class="look-table"><thead><tr><th scope="col">Column</th><th scope="col">Place</th><th scope="col">Width</th><th scope="col">Long text</th><th scope="col">Hide</th></tr></thead><tbody>${columns
    .map(({ column, at, hidden }, place) => {
      const n = `${String(index)}_${String(at)}`;
      const entry = now?.sizing.find(
        (one) =>
          one.kind === 'lineColumn' &&
          one.tableId === table.id &&
          one.fieldId === column.id,
      );
      const size = entry?.kind === 'lineColumn' ? entry : undefined;
      return `<tr><th scope="row">${h(column.label)}</th><td>${select(
        `at${n}`,
        `Place of ${column.label}`,
        columns.map((_, one): Choice => [String(one + 1), String(one + 1)]),
        String(place + 1),
        true,
      )}</td><td>${widthSelect(`width${n}`, column.label, size?.width)}</td><td>${overflowSelect(`long${n}`, column.label, size?.overflow)}</td><td>${column.names ? '<span class="muted">Names the line</span>' : `<label><input type="checkbox" name="hide${n}" value="yes"${hidden ? ' checked' : ''}><span class="sr-only"> Hide ${h(column.label)}</span></label>`}</td></tr>`;
    })
    .join('')}</tbody></table></div></details>`;
}
const widthSelect = (name: string, label: string, now?: string) =>
  select(
    name,
    `Width of ${label}`,
    [
      ['', 'Standard'],
      ...COLUMN_WIDTHS.map((value): Choice => [value, WIDTH_WORDS[value]]),
    ],
    now,
    true,
  );
const overflowSelect = (name: string, label: string, now = 'wrap') =>
  select(
    name,
    `Long text of ${label}`,
    [
      ['wrap', 'On more lines'],
      [COLUMN_OVERFLOWS[1], 'Cut off with …'],
    ],
    now,
    true,
  );

function listSizes(target: PresentationTarget, source: string): string {
  const now = active(target);
  return `<form method="post" class="panel look-editor">${source}<input type="hidden" name="look" value="list"><h2>Sizes</h2><div class="data-table-wrap"><table class="look-table"><thead><tr><th scope="col">Column</th><th scope="col">Width</th><th scope="col">Long text</th></tr></thead><tbody>${target.columns
    .map((column, at) => {
      const entry = now?.sizing.find(
        (one) => one.kind === 'listColumn' && one.fieldId === column.fieldId,
      );
      const size = entry?.kind === 'listColumn' ? entry : undefined;
      return `<tr><th scope="row">${h(column.label)}</th><td>${widthSelect(`width${String(at)}`, column.label, size?.width)}</td><td>${overflowSelect(`long${String(at)}`, column.label, size?.overflow)}</td></tr>`;
    })
    .join('')}</tbody></table></div>${select(
    'density',
    'Rows',
    [
      ['', 'As the application'],
      ['comfortable', 'Comfortable'],
      ['compact', 'Compact'],
    ],
    now?.density ?? '',
  )} <p>The order of the columns, and which show, are under “Arrange”.</p><button class="primary-action">Draft change</button></form>`;
}

/** One form for what goes by the record or row, and one for each line table:
 * a line is judged by the values of its own line. */
function newRules(target: PresentationTarget, source: string): string {
  const page = target.page;
  const listed = (
    kind: string,
    of: readonly { readonly id: string; readonly label: string }[],
  ) => of.map((one, at): Choice => [`${kind}${String(at)}`, one.label]);
  const tones = TONES.map((tone): Choice => [`tone:${tone}`, TONE_WORDS[tone]]);
  const form = (
    title: string,
    keep: string,
    subject: string,
    values: PresentationTarget['operands'],
    parts: readonly (readonly [string, readonly Choice[]])[],
    effects: readonly Choice[],
  ) =>
    values.length
      ? `<form method="post" class="panel look-editor">${source}<input type="hidden" name="look" value="rule"><input type="hidden" name="of" value="${h(subject)}"><h2>${h(title)}</h2><p>It changes what people see, not what they may do: who may use a button, and when, stays as it is set.</p>${conditionRows(
          lookValues(values),
          false,
          undefined,
          { keep, id: `look-${subject || 'own'}` },
        )}<div class="look-grid">${groups('part', 'Then', parts)}${select('effect', 'is', effects)}<label>and says <input name="reason" required maxlength="80" placeholder="Already invoiced"></label></div><p class="muted">Of several colours that hold, the first rule wins.${page && !subject ? ' Fields and sections are hidden on the record page; on a form, use “Show only for some answers” under Arrange.' : ''}</p><button class="primary-action">Draft rule</button></form>`
      : '';
  if (!page)
    return form(
      'Add a rule',
      'It holds for a row when',
      '',
      target.operands,
      [
        ['The list', [['row', 'The whole row']]],
        [
          'Columns',
          target.columns.map((one, at): Choice => [
            `column:${String(at)}`,
            one.label,
          ]),
        ],
      ],
      tones,
    );
  return (
    form(
      'Add a rule',
      'It holds when',
      '',
      target.operands,
      [
        ['Buttons', listed('button:', page.buttons)],
        ['Fields', listed('field:', page.fields)],
        ['Sections', listed('section:', page.sections)],
        ['Lines', listed('table:', page.tables)],
      ],
      [
        ['disable', 'Greyed out, with the reason'],
        ['hide', 'Hidden'],
        ...tones,
      ],
    ) +
    page.tables
      .map((table, at) =>
        form(
          `Colour the lines: ${table.label}`,
          'It holds for a line when',
          String(at),
          target.lines?.[table.id] ?? [],
          [
            [
              table.label,
              [
                [`line:${String(at)}`, 'The line'],
                ...listed(`cell:${String(at)}:`, table.columns),
              ],
            ],
          ],
          tones,
        ),
      )
      .join('')
  );
}

/** The draft a submitted editor stands for, on the page it was opened on. */
/** What a revision says, whatever it is called and whatever it follows. */
const lookHash = (revision: object) =>
  canonicalizeAndHash(
    Object.fromEntries(
      Object.entries(revision).filter(
        ([key]) => !['revisionId', 'predecessor', 'kind'].includes(key),
      ),
    ) as never,
  ).contentHash;

export function lookSubmission(
  targets: readonly PresentationTarget[],
  form: Form,
): ReturnType<typeof presentationMember> {
  const target = targets.find((one) => one.surfaceId === form.looks);
  if (!target || digest(target) !== form.source)
    throw new Error('The page changed. Open its looks and rules again.');
  const draft =
    form.look === 'remove'
      ? { remove: [form.reason ?? ''] }
      : form.look === 'rule'
        ? ruleDraft(target, form)
        : form.look === 'list'
          ? listDraft(target, form)
          : form.look === 'next'
            ? nextDraft(target, form)
            : pageDraft(target, form);
  const member = presentationMember(targets, {
    kind: 'addPresentationRevision',
    surface: target.surfaceId,
    ...draft,
  });
  const now = active(target);
  if (now && lookHash(member) === lookHash(now))
    throw new Error('Nothing on this page would change.');
  return member;
}

const sized = (form: Form, n: string, fieldId: string) =>
  form[`width${n}`]
    ? [
        {
          fieldId,
          width: form[`width${n}`],
          overflow: form[`long${n}`] ?? 'wrap',
        },
      ]
    : form[`long${n}`] === COLUMN_OVERFLOWS[1]
      ? [{ fieldId, width: 'normal', overflow: COLUMN_OVERFLOWS[1] }]
      : [];

function listDraft(target: PresentationTarget, form: Form) {
  const columns = target.columns.flatMap((column, at) =>
    sized(form, String(at), column.fieldId),
  );
  // Every size is stated again: a column set back to standard loses its own.
  const now = active(target);
  return {
    replaceSizing: true,
    columns: columns.map((column) => {
      const entry = now?.sizing.find(
        (one) => one.kind === 'listColumn' && one.fieldId === column.fieldId,
      );
      return {
        ...column,
        ...(entry?.kind === 'listColumn' && entry.bar
          ? { bar: entry.bar }
          : {}),
      };
    }),
    ...(form.density ? { density: form.density } : {}),
  };
}

function pageDraft(target: PresentationTarget, form: Form) {
  const page = target.page;
  if (!page) throw new Error('Choose a record page.');
  return {
    replaceSizing: true,
    ...(form.labels ? { labels: form.labels } : {}),
    fields: page.fields.flatMap((one, at) => {
      const width = form[`field${String(at)}`] ?? 'standard';
      return width === 'standard' ? [] : [{ fieldId: one.id, width }];
    }),
    lineTables: page.tables.flatMap((table, index) => {
      const key = (at: number) => `${String(index)}_${String(at)}`;
      const place = (at: number) => Number(form[`at${key(at)}`] ?? at + 1);
      const before = arranged(target, table).map(({ at }) => at);
      // Two columns given one place keep the order they had.
      const next = [...before].sort(
        (a, b) => place(a) - place(b) || before.indexOf(a) - before.indexOf(b),
      );
      const standard = next.every((at, index_) => at === index_);
      const one = {
        table: table.id,
        order: standard ? [] : next.map((at) => table.columns[at]!.id),
        hidden: table.columns.flatMap((column, at) =>
          form[`hide${key(at)}`] === 'yes' ? [column.id] : [],
        ),
        widths: table.columns.flatMap((column, at) =>
          sized(form, key(at), column.id),
        ),
      };
      return one.order.length || one.hidden.length || one.widths.length
        ? [one]
        : [];
    }),
    menus: Array.from({ length: MAX_BUTTON_MENUS }, (_, at) => {
      const n = String(at);
      const name = form[`menu${n}`]?.trim();
      const beside = /^([sf])(\d+)$/u.exec(form[`menuplace${n}`] ?? '');
      const used = page.buttons.some(
        (_one, button) => form[`place${String(button)}`] === `m${n}`,
      );
      // One that was emptied goes; one just named without a button is refused.
      const was = active(target)?.menus?.[at]?.label.text === name;
      return name && (used || !was)
        ? [
            {
              name,
              ...(form[`menupurpose${n}`]
                ? { purpose: form[`menupurpose${n}`] }
                : {}),
              ...(form[`menuicon${n}`] ? { icon: form[`menuicon${n}`] } : {}),
              ...(beside
                ? {
                    at: beside[1] === 's' ? 'section' : 'field',
                    beside: (beside[1] === 's' ? page.sections : page.fields)[
                      Number(beside[2])
                    ]?.id,
                  }
                : {}),
            },
          ]
        : [];
    }).flat(),
    buttons: page.buttons.flatMap((one, at) => {
      const n = String(at);
      const place = form[`place${n}`] ?? '';
      const beside = /^([sfo])(\d+)$/u.exec(place);
      const menu = /^m(\d+)$/u.exec(place)?.[1];
      const named = menu && form[`menu${menu}`]?.trim();
      if (menu && !named)
        throw new Error(
          `Give drop-down ${String(Number(menu) + 1)} a name; ${one.label} is put in it.`,
        );
      const asked = {
        button: one.id,
        ...(form[`purpose${n}`] ? { purpose: form[`purpose${n}`] } : {}),
        ...(form[`icon${n}`] ? { icon: form[`icon${n}`] } : {}),
        ...(form[`form${n}`] === 'yes' ? { onForm: true } : {}),
        ...(form[`goes${n}`] === 'made' ? { goesTo: 'made' } : {}),
        ...(named
          ? { at: 'menu', menu: named }
          : place.startsWith('rows')
            ? {
                at: 'rows',
                ...(place === 'rows'
                  ? {}
                  : { row: place.slice('rows'.length) }),
              }
            : beside
              ? {
                  ...(beside[1] === 'o' ? { opens: true } : {}),
                  at: beside[1] === 's' ? 'section' : 'field',
                  beside: (beside[1] === 's' ? page.sections : page.fields)[
                    Number(beside[2])
                  ]?.id,
                }
              : place
                ? { at: place }
                : {}),
      };
      const stated = Object.keys(asked).length > 1;
      return stated ||
        active(target)?.buttons?.some((look) => look.buttonId === one.id)
        ? [asked]
        : [];
    }),
  };
}

function ruleDraft(target: PresentationTarget, form: Form) {
  const page = target.page;
  const [part, first, second] = (form.part ?? '').split(':');
  const table = page?.tables[Number(first)];
  const ofLine = part === 'line' || part === 'cell';
  if (ofLine !== !!form.of || (ofLine && form.of !== first))
    throw new Error('Choose one of the parts this rule is about.');
  const { conditions: when } = conditionFromForm(form);
  if (!when) throw new Error('Say when the rule holds.');
  const condition = { when, reason: form.reason ?? '' };
  const effect = form.effect ?? '';
  if (effect.startsWith('tone:')) {
    if (part === 'table')
      throw new Error('Colour a line or one of its cells, not a whole table.');
    return {
      tones: [
        {
          ...condition,
          tone: effect.slice('tone:'.length),
          ...(part === 'row'
            ? { target: 'row' }
            : part === 'column'
              ? {
                  target: 'cell',
                  cellFieldId: target.columns[Number(first)]?.fieldId,
                }
              : part === 'line'
                ? { target: 'line', part: table?.id }
                : part === 'cell'
                  ? {
                      target: 'lineCell',
                      part: table?.id,
                      cellFieldId: table?.columns[Number(second)]?.id,
                    }
                  : { target: part, part: partId(target, part, first) }),
        },
      ],
    };
  }
  if (ofLine || part === 'row' || part === 'column')
    throw new Error(
      'A line is coloured, never hidden or greyed out, so its amounts always add up in sight.',
    );
  return {
    rules: [
      {
        ...condition,
        effect,
        target: part === 'table' ? 'lineTable' : part,
        part: part === 'table' ? table?.id : partId(target, part, first),
      },
    ],
  };
}

const partId = (
  target: PresentationTarget,
  part: string | undefined,
  at: string | undefined,
) =>
  target.page?.[
    part === 'button' ? 'buttons' : part === 'section' ? 'sections' : 'fields'
  ][Number(at)]?.id;
