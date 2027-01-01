import {
  arrangedColumns,
  stageOfStep,
} from '../../../packages/canonical-model/src/surface-page-look.js';
import {
  judgePage,
  type AppliedTone,
  type PageJudgement,
} from '../../../packages/canonical-model/src/surface-presentation.js';
import {
  COLUMN_OVERFLOWS,
  type ButtonIcon,
  type ButtonLook,
  type ButtonMenu,
} from '../../../packages/canonical-model/src/surface-presentation-schema.js';
import {
  evaluateRegisteredOperationPrecondition,
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { CompiledSurfaceDefinition } from './surface-contract.js';
import { DECLARED_ICONS, svgIcon } from './navigation-icons.js';
import { escapeHtml as h } from './html.js';

/**
 * SCREENS-UPGRADE-1: a record page as its company arranged it. The definition
 * names the parts and the rules (surface-presentation.ts); this draws them:
 * how wide a field is, which columns a line table shows, what a button is
 * for and where it stands, and what is hidden, greyed out or coloured on this
 * record. It takes nothing away from the server's own checks.
 */
const ICONS: Readonly<Record<ButtonIcon, string>> = Object.freeze({
  check: svgIcon('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
  cross: svgIcon('<path d="M6 6l12 12M18 6L6 18"/>'),
  plus: svgIcon('<path d="M12 5v14M5 12h14"/>'),
  edit: svgIcon('<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>'),
  print: svgIcon(
    '<path d="M7 8V3h10v5M7 17H4V9h16v8h-3"/><path d="M7 14h10v7H7z"/>',
  ),
  send: svgIcon('<path d="M4 12l16-8-6 16-3-6z"/>'),
  calendar: svgIcon(
    '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  ),
  clock: svgIcon('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'),
  truck: DECLARED_ICONS.truck,
  box: DECLARED_ICONS.box,
  invoice: DECLARED_ICONS.invoice,
  person: svgIcon(
    '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c0-3.9 3.1-6.5 7-6.5s7 2.6 7 6.5"/>',
  ),
  phone: svgIcon(
    '<path d="M6 4h3l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v3a2 2 0 01-2 2A14 14 0 014 6a2 2 0 012-2z"/>',
  ),
  flag: svgIcon('<path d="M6 21V4h11l-2 4 2 4H6"/>'),
  wrench: svgIcon(
    '<path d="M15 4a5 5 0 00-5 6.5L4 16.5 7.5 20l6-6A5 5 0 0020 9l-3 2-3-3z"/>',
  ),
  arrow: svgIcon('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  lock: DECLARED_ICONS.lock,
});
export const buttonIcon = (icon: ButtonIcon): string => ICONS[icon];

export const tonePill = (tone: AppliedTone): string =>
  ` <span class="status-pill"${tone.tone === 'neutral' ? '' : ` data-status-role="${tone.tone}"`} data-tone-rule="${h(tone.ruleId)}">${h(tone.reason)}</span>`;

/** A drop-down of buttons: it opens without a script, in its own place. */
export const buttonMenu = (
  buttons: string,
  menu?: ButtonMenu,
  name = 'More actions',
): string =>
  buttons
    ? `<details class="action-overflow button-menu"${menu ? ` data-menu-id="${h(menu.menuId)}"` : ''}><summary${menu?.purpose ? ` data-purpose="${menu.purpose}"` : ''}${menu ? '' : ` aria-label="${h(name)}"`}>${menu?.icon ? `<span class="button-icon" aria-hidden="true">${ICONS[menu.icon]}</span>` : ''}${menu ? `${h(menu.label.text)}<span class="button-menu__mark" aria-hidden="true">▾</span>` : '…'}</summary><div class="action-overflow__menu">${buttons}</div></details>`
    : '';

export class PageLook {
  /**
   * The buttons put somewhere: `bar`, `menu` (the page's own "…"),
   * `menu:<id>`, `field:<id>`, `opens:<field>` and `section:<id>`.
   */
  readonly #placed = new Map<string, { at: number; html: string }[]>();
  readonly #menus: readonly ButtonMenu[];
  readonly #drawn: ReadonlySet<string>;
  /** The bar was drawn, so what stands beside a part is known. */
  drawn = false;
  readonly #spans = new Map<string, string>();
  readonly #buttons: ReadonlyMap<string, ButtonLook>;
  readonly #judged: PageJudgement;

  constructor(
    readonly surface: CompiledSurfaceDefinition,
    readonly record: SemanticRecordDto | null,
  ) {
    const revision = activeRevision(surface);
    this.#buttons = new Map(
      (revision?.buttons ?? []).map((look) => [look.buttonId, look]),
    );
    this.#menus = revision?.menus ?? [];
    this.#drawn = drawnParts(surface);
    for (const entry of revision?.sizing ?? [])
      if (entry.kind === 'formField')
        this.#spans.set(entry.fieldId, entry.span);
    this.#judged = judgePage(surface.presentation, record?.values ?? {});
  }

  /** Begin drawing the bar; a second drawing starts again. */
  startBar(): void {
    this.#placed.clear();
    this.drawn = true;
  }

  /**
   * One of the page's buttons as it is looked at: '' when it is hidden, or
   * when the company put it somewhere else, where it is drawn instead.
   */
  offer(buttonId: string, html: string): string {
    if (!html) return html;
    const dressed = this.dress(buttonId, html);
    const place = this.#buttons.get(buttonId)?.place;
    if (!dressed || !place || place.at === 'rows') return dressed;
    let key: string;
    if (place.at === 'bar') key = 'bar';
    else if (place.at === 'menu') {
      const menu = this.#menus.find((one) => one.menuId === place.menuId);
      key = menu ? `menu:${menu.menuId}` : 'menu';
    } else {
      const part = partKey(place);
      // Beside a part this page does not draw now, it stays where it was.
      if (!this.#shows(part)) return dressed;
      key =
        place.at === 'field' && place.opens && !dressed.includes('button-off')
          ? `opens:${place.fieldId}`
          : part;
    }
    this.#placed.set(key, [
      ...(this.#placed.get(key) ?? []),
      { at: [...this.#buttons.keys()].indexOf(buttonId), html: dressed },
    ]);
    return '';
  }

  #shows(part: string): boolean {
    const hidden = part.startsWith('section:')
      ? `formSection:${part.slice('section:'.length)}`
      : part;
    return this.#drawn.has(part) && !this.#judged.hidden.has(hidden);
  }

  /** What stands at a place, in the company's order, its drop-downs last. */
  #at(key: string): string {
    const own = (of: string) =>
      [...(this.#placed.get(of) ?? [])]
        .sort((a, b) => a.at - b.at)
        .map(({ html }) => html)
        .join('');
    return (
      own(key) +
      this.#menus
        .filter((menu) => {
          const part = menu.place ? partKey(menu.place) : 'bar';
          return (this.#shows(part) ? part : 'bar') === key;
        })
        .map((menu) => buttonMenu(own(`menu:${menu.menuId}`), menu))
        .join('')
    );
  }

  /** The button in its own colours and state, in the place it has. */
  dress(buttonId: string, html: string): string {
    const key = `button:${buttonId}`;
    if (this.#judged.hidden.has(key)) return '';
    return dressButton(
      html,
      this.#buttons.get(buttonId),
      this.#judged.tones.get(key),
      this.#judged.disabled.get(key),
    );
  }

  get front(): string {
    return this.#at('bar');
  }
  get menu(): string {
    return this.#at('menu');
  }
  beside(kind: 'field' | 'section', id: string): string {
    const buttons = this.#at(`${kind}:${id}`);
    return buttons ? `<div class="placed-buttons">${buttons}</div>` : '';
  }

  /** A field's value; where the company put a pop-up behind it, its button. */
  fieldValue(fieldId: string, value: string): string {
    const opens = this.#placed.get(`opens:${fieldId}`)?.[0]?.html;
    const tag = opens && /<(button|a)\b[^>]*>/u.exec(opens);
    if (!tag) return value;
    // What can be pressed already keeps its own press; the button follows it.
    if (/<(?:a|button|input|form|details|div|ul|p|table)\b/u.test(value))
      return `${value}<div class="placed-buttons">${opens}</div>`;
    const from = tag.index + tag[0].length;
    const until = opens.indexOf(`</${tag[1]!}>`, from);
    return `<div class="field-opens">${opens.slice(0, from)}<span class="field-opens__value">${value}</span><span class="field-opens__does">${opens.slice(from, until)}</span>${opens.slice(until)}</div>`;
  }

  /** Hidden or greyed out now, so it is nobody's next step. */
  stops(buttonId: string): boolean {
    const key = `button:${buttonId}`;
    return this.#judged.hidden.has(key) || this.#judged.disabled.has(key);
  }
  /** NEXT-STEP-1: whether a person stands on what this button made. */
  goesToMade(buttonId: string): boolean {
    return this.#buttons.get(buttonId)?.goesTo === 'made';
  }

  hides(kind: 'field' | 'formSection' | 'lineTable', id: string): boolean {
    return this.#judged.hidden.has(`${kind}:${id}`);
  }
  greyedOut(fieldId: string): string | undefined {
    return this.#judged.disabled.get(`field:${fieldId}`);
  }
  tone(kind: 'field' | 'formSection', id: string): AppliedTone | undefined {
    return this.#judged.tones.get(`${kind}:${id}`);
  }
  /** The attributes of a field's own block: its width and its colour. */
  fieldMarks(fieldId: string): string {
    const span = this.#spans.get(fieldId);
    return `${span ? ` data-span="${span}"` : ''}${toneMark(this.tone('field', fieldId))}`;
  }
  /** What follows a field's value: its rule's word, and buttons put there. */
  fieldAfter(fieldId: string): string {
    const tone = this.tone('field', fieldId);
    return `${tone ? tonePill(tone) : ''}${this.beside('field', fieldId)}`;
  }
}

const partKey = (
  place:
    | { readonly at: 'field'; readonly fieldId: string }
    | { readonly at: 'section'; readonly sectionId: string },
) =>
  place.at === 'field'
    ? `field:${place.fieldId}`
    : `section:${place.sectionId}`;

/** The fields and sections this page draws, so nothing is put out of sight. */
function drawnParts(surface: CompiledSurfaceDefinition): Set<string> {
  const layout = surface.layouts?.find((one) => one.body.mode === 'detail');
  const composition = surface.composition;
  const facts = composition?.presentation?.header?.facts ?? [];
  const fields = layout
    ? layout.body.sections.flatMap((section) =>
        section.fields.map((field) => String(field.id)),
      )
    : (composition?.fields.map((column) => String(column.field)) ??
      surface.fieldIds.map(String));
  return new Set([
    ...fields.map((id) => `field:${id}`),
    ...(composition?.fields ?? [])
      .filter((column) => facts.includes(column.columnId))
      .map((column) => `field:${String(column.field)}`),
    ...(layout?.body.sections ?? []).map((section) => `section:${section.id}`),
  ]);
}

export const toneMark = (tone: AppliedTone | undefined): string =>
  tone ? ` data-part-tone="${tone.tone}"` : '';

const activeRevision = (surface: CompiledSurfaceDefinition) =>
  surface.presentation?.revision.status === 'active'
    ? surface.presentation.revision
    : undefined;

/** Where this page's field names stand, when it has a place of its own; a
 * form follows its record's page. */
export function labelsMark(
  page: CompiledSurfaceDefinition | undefined,
): string {
  const labels = page && activeRevision(page)?.labels;
  return labels ? ` data-labels="${labels}"` : '';
}

/** NEXT-STEP-1: the buttons the company named for the stage this record stands
 * at, in their order; undefined where it left that to the page. */
export function chosenNextButtons(
  surface: CompiledSurfaceDefinition,
  record: Pick<SemanticRecordDto, 'values'>,
): readonly string[] | undefined {
  const said = activeRevision(surface)?.nextSteps;
  if (!said) return undefined;
  const at = surface.composition?.presentation?.progression?.steps
    .map((step) => stageOfStep(step))
    .find((one) => one && record.values[one.fieldId] === one.stateId);
  return said.find((one) => one.stateId === at?.stateId)?.buttons;
}

const looks = new WeakMap<object, Map<string, PageLook>>();
/** One look per record and page of a request: its slots share what they drew. */
export function pageLook(
  surface: CompiledSurfaceDefinition | undefined,
  record: SemanticRecordDto | null | undefined,
): PageLook | null {
  if (surface?.surfaceRole !== 'record' || !activeRevision(surface))
    return null;
  if (!record) return new PageLook(surface, null);
  const known = looks.get(record) ?? new Map<string, PageLook>();
  looks.set(record, known);
  const look = known.get(surface.surfaceId) ?? new PageLook(surface, record);
  known.set(surface.surfaceId, look);
  return look;
}

/** The first link or button of `html`, with what its look and state ask. */
export function dressButton(
  html: string,
  look: ButtonLook | undefined,
  tone: AppliedTone | undefined,
  disabled: string | undefined,
): string {
  if (!look && !tone && disabled === undefined) return html;
  const tag = /<(button|a)\b([^>]*)>/u.exec(html);
  if (!tag) return html;
  const before = html.slice(0, tag.index);
  const from = tag.index + tag[0].length;
  const close = `</${tag[1]!}>`;
  const until = html.indexOf(close, from);
  if (until < 0) return html;
  const inner = html.slice(from, until);
  const after = html.slice(until + close.length);
  const marks = `${look?.purpose ? ` data-purpose="${look.purpose}"` : ''}${toneMark(tone)}`;
  const icon = look?.icon
    ? `<span class="button-icon" aria-hidden="true">${ICONS[look.icon]}</span>`
    : '';
  const word = tone
    ? ` <span class="button-word">${h(tone.reason)}</span>`
    : '';
  if (disabled === undefined)
    return `${before}<${tag[1]!}${tag[2]!}${marks}>${icon}${inner}${word}${close}${after}`;
  // A link that leads nowhere is no link: both become one button that is off,
  // with the reason in sight, since nothing off can be pointed at or focused.
  const named = /\saria-label="[^"]*"/u.exec(tag[2]!)?.[0] ?? '';
  return `<span class="button-off"><button type="button" disabled${named}${marks}>${icon}${inner}${word}</button><small class="button-off__why">${h(disabled)}</small></span>`;
}

/** A line table's columns, widths and colours, as the page's look has them. */
export interface LineTableLook {
  arrange<T>(columns: readonly T[], fieldOf: (column: T) => string): T[];
  /** The column leaves the table; where lines are typed it waits under More. */
  hidden(fieldId: string): boolean;
  marks(fieldId: string): string;
  clip(fieldId: string, html: string): string;
  judge(values: Readonly<Record<string, unknown>>): {
    readonly row: string;
    readonly rowWord: string;
    cell(fieldId: string): string;
  };
}
export function lineTableLook(
  surface: CompiledSurfaceDefinition | undefined,
  tableId: string,
): LineTableLook | null {
  const revision = surface && activeRevision(surface);
  if (!revision) return null;
  const widths = new Map(
    revision.sizing.flatMap((entry) =>
      entry.kind === 'lineColumn' && entry.tableId === tableId
        ? [[entry.fieldId, entry] as const]
        : [],
    ),
  );
  const table = revision.sizing.find(
    (entry) => entry.kind === 'lineTable' && entry.tableId === tableId,
  );
  const arrangement: {
    readonly order: readonly string[];
    readonly hidden: readonly string[];
  } = table?.kind === 'lineTable' ? table : { order: [], hidden: [] };
  const judged = revision.toneRules.some(
    (rule) => 'tableId' in rule.target && rule.target.tableId === tableId,
  );
  if (!widths.size && !table && !judged) return null;
  return {
    arrange: (columns, fieldOf) =>
      arrangedColumns(columns, fieldOf, arrangement),
    hidden: (fieldId) => arrangement.hidden.includes(fieldId),
    marks: (fieldId) => {
      const entry = widths.get(fieldId);
      return entry
        ? ` data-column-width="${entry.width}" data-column-wrap="${entry.overflow === 'wrap' ? 'wrap' : 'clip'}"`
        : '';
    },
    clip: (fieldId, html) =>
      widths.get(fieldId)?.overflow === COLUMN_OVERFLOWS[1]
        ? `<span class="cell-clip">${html}</span>`
        : html,
    judge: (values) => {
      const { tones } = judgePage(
        judged ? surface.presentation : undefined,
        values,
        tableId,
      );
      const row = tones.get(`lineRow:${tableId}`);
      return {
        row: row ? ` data-row-tone="${row.tone}"` : '',
        rowWord: row ? tonePill(row) : '',
        cell: (fieldId) => {
          const tone = tones.get(`lineCell:${tableId}:${fieldId}`);
          return tone ? tonePill(tone) : '';
        },
      };
    },
  };
}

/**
 * What a row has room for before the others wait in its menu: two buttons of
 * short names. A long name would push the row off the page.
 */
const ROW_ROOM = 2;
const ROW_LETTERS = 22;

/** Buttons of these records that a list or a line table shows on every row. */
export interface RowButton {
  readonly buttonId: string;
  readonly label: string;
  /** Always in sight, or in the row's own menu; unsaid, as there is room. */
  readonly as?: 'button' | 'menu';
  /** Whether a row's own values rule it out; what they do not hold does not. */
  readonly refusedBy: (record: SemanticRecordDto) => boolean;
}
type Task = NonNullable<
  NonNullable<CompiledSurfaceDefinition['popupActions']>[number]['task']
>;

/**
 * The buttons this person may use, asked once for the whole list; the edit
 * button is offered where the list's own Edit is (`mayEdit`).
 */
export async function loadRowButtons(
  view: RequestRuntimeView,
  page: CompiledSurfaceDefinition | undefined,
  scope: string | null,
  gateway: Pick<SemanticOperationGateway, 'previewTaskEligibility'>,
  mayEdit: boolean,
  where: 'rows' | 'form' = 'rows',
): Promise<RowButton[]> {
  const declared = page ? declaredRowButtons(page, where) : [];
  if (!declared.length) return [];
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const offered = await Promise.all(
    declared.map(async ({ task, ...button }) => {
      if (!task) return mayEdit ? [{ ...button, refusedBy: () => false }] : [];
      const ids = task.steps.map((step) => String(step.operation.targetId));
      const operations = catalog.filter(
        (one) => ids.includes(one.operationId) && one.lifecycle === 'active',
      );
      if (
        operations.length !== new Set(ids).size ||
        ids.some((id) => view.neverAnswered?.includes(id)) ||
        (await gateway
          .previewTaskEligibility(view, ids, scope)
          .catch(() => 'ineligible')) !== 'eligible'
      )
        return [];
      const first = operations.find((one) => one.operationId === ids[0])!;
      return [
        {
          ...button,
          refusedBy: (record: SemanticRecordDto) =>
            evaluateRegisteredOperationPrecondition(
              first.precondition,
              record.values,
              { absentUnknown: true },
            ).outcome === 'refused' || ruledOut(task, record),
        },
      ];
    }),
  );
  return offered.flat();
}

const POSITIVE = /^(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)$/u;
const ruledOut = (task: Task, record: SemanticRecordDto) =>
  task.conditions.some((condition) => {
    if (
      condition.value.source !== 'record' ||
      !Object.hasOwn(record.values, condition.value.field)
    )
      return false;
    const value = record.values[condition.value.field];
    return condition.operator === 'positive'
      ? typeof value !== 'string' || !POSITIVE.test(value)
      : condition.operator === 'equals'
        ? value !== condition.compare
        : value === condition.compare;
  });

function declaredRowButtons(
  page: CompiledSurfaceDefinition,
  where: 'rows' | 'form',
): (Pick<RowButton, 'buttonId' | 'label' | 'as'> & { task?: Task })[] {
  const tasks: { buttonId: string; label: string; task?: Task }[] = [
    ...(page.popupActions ?? []).flatMap((popup) =>
      popup.task && popup.revision.status === 'active'
        ? [
            {
              buttonId: popup.revision.actionId,
              label: popup.revision.label.text,
              task: popup.task,
            },
          ]
        : [],
    ),
    // A link to another record is followed on the page that names it.
    ...(page.composition?.actions ?? []).flatMap((action) =>
      action.navigate || action.datasetId
        ? []
        : [
            {
              buttonId: String(action.actionId),
              label: action.label,
              task: action,
            },
          ],
    ),
    { buttonId: 'edit', label: 'Edit' },
  ];
  return (activeRevision(page)?.buttons ?? []).flatMap((look) => {
    const button = tasks.find((one) => one.buttonId === look.buttonId);
    if (!button) return [];
    if (where === 'form') return look.onForm ? [button] : [];
    return look.place?.at === 'rows'
      ? [{ ...button, ...(look.place.as && { as: look.place.as }) }]
      : [];
  });
}
/**
 * They open the task on the record's own page, which checks it again: a row
 * may hold less than the page reads, so what cannot be told is still offered.
 */
export function rowButtonsHtml(
  page: CompiledSurfaceDefinition,
  record: SemanticRecordDto,
  buttons: readonly RowButton[],
  href: string,
  editHref: string | null,
  title: string,
  /** Those that start an engine's act, drawn already: they stand beside the
   * page's own, share their room and fold into the same menu. */
  engines: readonly DrawnButton[] = [],
): string {
  if (record.archived) return '';
  const look = pageLook(page, record);
  const drawn = buttons
    .map(({ buttonId, label, as, refusedBy }) => {
      const letters = label.length;
      if (refusedBy(record)) return { as, letters, html: '' };
      const name = ` aria-label="${h(`${label}, ${title}`)}"`;
      const html =
        buttonId === 'edit'
          ? editHref
            ? `<a class="secondary-action" href="${h(editHref)}"${name}>${h(label)}</a>`
            : ''
          : `<form method="post" action="${h(href)}"><input type="hidden" name="compositionAction" value="${h(buttonId)}"><button class="secondary-action" data-action-id="${h(buttonId)}"${name}>${h(label)}</button></form>`;
      return {
        as,
        letters,
        html: look ? look.dress(buttonId, html) : html,
      };
    })
    .concat(
      engines.map(({ actionId, label, html }) => ({
        as: undefined,
        letters: label.length,
        html: look ? look.dress(actionId, html) : html,
      })),
    );
  return foldedButtons(drawn, title);
}
export interface DrawnButton {
  readonly actionId: string;
  readonly label: string;
  readonly html: string;
}
/** What fits stands in sight, the others in the row's own "…". */
export function foldedButtons(
  buttons: readonly {
    readonly as?: 'button' | 'menu' | undefined;
    readonly letters: number;
    readonly html: string;
  }[],
  title: string,
): string {
  const shown: string[] = [];
  const folded: string[] = [];
  let room = ROW_ROOM;
  let space = ROW_LETTERS;
  for (const { as, letters, html } of buttons) {
    if (!html) continue;
    const fits = as === 'button' || (!as && room > 0 && letters <= space);
    if (fits && !as) {
      room -= 1;
      space -= letters;
    }
    (fits ? shown : folded).push(html);
  }
  return (
    shown.join('') + buttonMenu(folded.join(''), undefined, `More for ${title}`)
  );
}
