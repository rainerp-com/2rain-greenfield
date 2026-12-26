import { arrangedColumns } from '../../../packages/canonical-model/src/surface-page-look.js';
import {
  judgePage,
  type AppliedTone,
  type PageJudgement,
} from '../../../packages/canonical-model/src/surface-presentation.js';
import type {
  ButtonIcon,
  ButtonLook,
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

/** Where the bar's own buttons go; the rest stand beside a field or section. */
interface BarPlaces {
  /** Buttons the company put in the bar itself, in its order. */
  readonly front: string[];
  readonly menu: string[];
}

export class PageLook {
  /** Buttons beside a field (`field:…`) or a section (`section:…`). */
  readonly #beside = new Map<string, string[]>();
  #bar: BarPlaces = { front: [], menu: [] };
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
    for (const entry of revision?.sizing ?? [])
      if (entry.kind === 'formField')
        this.#spans.set(entry.fieldId, entry.span);
    this.#judged = judgePage(surface.presentation, record?.values ?? {});
  }

  /** Begin drawing the bar; a second drawing starts again. */
  startBar(): void {
    this.#beside.clear();
    this.#bar = { front: [], menu: [] };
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
    if (place.at === 'bar') this.#bar.front.push(dressed);
    else if (place.at === 'menu') this.#bar.menu.push(dressed);
    else {
      const key =
        place.at === 'field'
          ? `field:${place.fieldId}`
          : `section:${place.sectionId}`;
      this.#beside.set(key, [...(this.#beside.get(key) ?? []), dressed]);
    }
    return '';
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
    return this.#bar.front.join('');
  }
  get menu(): string {
    return this.#bar.menu.join('');
  }
  beside(kind: 'field' | 'section', id: string): string {
    const buttons = this.#beside.get(`${kind}:${id}`);
    return buttons
      ? `<span class="placed-buttons">${buttons.join('')}</span>`
      : '';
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

export const toneMark = (tone: AppliedTone | undefined): string =>
  tone ? ` data-part-tone="${tone.tone}"` : '';

const activeRevision = (surface: CompiledSurfaceDefinition) =>
  surface.presentation?.revision.status === 'active'
    ? surface.presentation.revision
    : undefined;

const looks = new WeakMap<object, Map<string, PageLook>>();
/** One look per record and page of a request: its slots share what they drew. */
export function pageLook(
  surface: CompiledSurfaceDefinition,
  record: SemanticRecordDto | null | undefined,
): PageLook | null {
  if (surface.surfaceRole !== 'record' || !activeRevision(surface)) return null;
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
      widths.get(fieldId)?.overflow === 'truncate'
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

/** Buttons of these records that a list or a line table shows on every row. */
export interface RowButton {
  readonly buttonId: string;
  readonly label: string;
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
): Promise<RowButton[]> {
  const declared = page ? declaredRowButtons(page) : [];
  if (!declared.length) return [];
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const offered = await Promise.all(
    declared.map(async ({ buttonId, label, task }) => {
      if (!task)
        return mayEdit ? [{ buttonId, label, refusedBy: () => false }] : [];
      const ids = task.steps.map((step) => String(step.operation.targetId));
      const operations = catalog.filter(
        (one) => ids.includes(one.operationId) && one.lifecycle === 'active',
      );
      if (
        operations.length !== new Set(ids).size ||
        (await gateway
          .previewTaskEligibility(view, ids, scope)
          .catch(() => 'ineligible')) !== 'eligible'
      )
        return [];
      const first = operations.find((one) => one.operationId === ids[0])!;
      return [
        {
          buttonId,
          label,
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
): { buttonId: string; label: string; task?: Task }[] {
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
    // A link to another record, and a task on this record's own rows, need
    // the page they stand on.
    ...(page.composition?.actions ?? []).flatMap((action) =>
      action.navigate || action.datasetId || action.rows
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
    return look.place?.at === 'rows' && button ? [button] : [];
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
): string {
  if (record.archived) return '';
  const look = pageLook(page, record);
  return buttons
    .map(({ buttonId, label, refusedBy }) => {
      if (refusedBy(record)) return '';
      const name = ` aria-label="${h(`${label}, ${title}`)}"`;
      const html =
        buttonId === 'edit'
          ? editHref
            ? `<a class="secondary-action" href="${h(editHref)}"${name}>${h(label)}</a>`
            : ''
          : `<form method="post" action="${h(href)}"><input type="hidden" name="compositionAction" value="${h(buttonId)}"><button class="secondary-action" data-action-id="${h(buttonId)}"${name}>${h(label)}</button></form>`;
      return look ? look.dress(buttonId, html) : html;
    })
    .join('');
}
