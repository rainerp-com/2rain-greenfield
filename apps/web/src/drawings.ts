/**
 * CODE-SCREEN-1: a saved view drawn by the company's own program, one more way
 * to look at a list. The list page holds a frame; the frame's own address
 * answers with a page of the platform's, in which the picture stands in a box
 * of its own. Nothing here knows a record type or a list: a drawing is found
 * by the list and view it was made for.
 */
import { createHash } from 'node:crypto';

import {
  DRAWING_HEIGHTS,
  PICTURE_LIMITS,
  writePicture,
  type Picture,
  type SurfaceList,
} from '../../../packages/canonical-model/src/index.js';
import type { ProvidedSource } from '../../../packages/canonical-model/src/engine-sources.js';
import { NOT_VISIBLE_TO_YOU } from '../../../packages/canonical-model/src/role-reads.js';
import {
  DRAWING_WORDS,
  type Drawing,
  type DrawingGateway,
  type DrawingRefusal,
  type DrawnCell,
  type DrawnRow,
  type DrawnRows,
} from '../../../packages/runtime/src/drawings.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { escapeHtml } from './html.js';
import {
  columnNameWithheld,
  declaredCellText,
  type FieldPresenter,
} from './list-declaration.js';

/** `frame`: the picture alone, only inside the page. `table`: the rows as any
 * list shows them. `wall`: the picture over the whole window. */
export const DRAWING = 'drawing';
export const DRAWING_PROGRAM = 'program';
/** A recorded change that draws, looked at before it is approved. */
export const DRAWING_DRAFT = 'drawingDraft';

/** A frame may hold the platform's page, and nothing else may hold it. */
export const DRAWING_SANDBOX = 'allow-top-navigation-by-user-activation';

/**
 * Whether a request is a page of ours putting the drawing into its frame. The
 * address opened by hand, by a link or as a frame of another site is not one:
 * it gets the list, and no program runs. A missing header is a no.
 */
export function asksFromOurFrame(
  method: string | undefined,
  headers: Readonly<Record<string, string | string[] | undefined>>,
): boolean {
  return (
    method === 'GET' &&
    headers['sec-fetch-dest'] === 'iframe' &&
    headers['sec-fetch-site'] === 'same-origin'
  );
}

const day = (iso: string) =>
  new Intl.DateTimeFormat('en', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
/** The platform's own line; it stands outside the frame and inside it. */
export function drawingLine(drawing: Drawing, onlyOwn: boolean): string {
  return [
    DRAWING_WORDS.line,
    ...(drawing.draftId ? [DRAWING_WORDS.draft] : []),
    ...(drawing.changedOn
      ? [`Changed last on ${day(drawing.changedOn)}.`]
      : []),
    ...(onlyOwn ? [DRAWING_WORDS.onlyOwn] : []),
  ].join(' ');
}

/**
 * The drawing of a view, or none: whatever goes wrong while looking for one is
 * the log's to say, and the table stands there. A company's program never takes
 * a page with it (BATCH-283 ruling 35).
 */
export async function drawingOfView(
  drawings: DrawingGateway | undefined,
  view: RequestRuntimeView,
  surfaceId: string,
  viewId: string | null,
): Promise<Drawing | null> {
  try {
    return (await drawings?.of(view, surfaceId, viewId)) ?? null;
  } catch (error) {
    // Its kind alone: a message could hold something of a record.
    console.error('DRAWINGS_NOT_FOUND_OUT', {
      surfaceId,
      error: error instanceof Error ? error.name : 'unknown',
    });
    return null;
  }
}

export interface DrawingAddresses {
  readonly frame: string;
  readonly table: string;
  readonly wall: string;
  readonly page: string;
}
/** The addresses of one state of a list: its company, view, filters, order. */
export function drawingAddresses(
  parameters: URLSearchParams,
  drawing: Drawing,
): DrawingAddresses {
  const at = (mode?: string, program?: string) => {
    const next = new URLSearchParams(parameters);
    if (drawing.draftId) next.set(DRAWING_DRAFT, drawing.draftId);
    if (mode) next.set(DRAWING, mode);
    if (program) next.set(DRAWING_PROGRAM, program);
    return `/?${next.toString()}`;
  };
  return {
    frame: at('frame', drawing.digest),
    table: at('table'),
    wall: at('wall'),
    page: at(),
  };
}

const frameTag = (drawing: Drawing, src: string, wall = false) =>
  `<iframe class="drawing-frame" src="${escapeHtml(src)}" title="${escapeHtml(drawing.label)}" sandbox="${DRAWING_SANDBOX}" referrerpolicy="no-referrer"${wall ? '' : ` loading="lazy" data-narrow="${drawing.height.narrow}" data-wide="${drawing.height.wide}"`}></iframe>`;

/** What stands on the list page in the place of its table. */
export function drawingStand(
  drawing: Drawing,
  addresses: DrawingAddresses,
  onlyOwn: boolean,
): string {
  return `<div class="drawing-stand" data-drawing="${escapeHtml(drawing.programId)}"><div class="drawing-line"><p>${escapeHtml(drawingLine(drawing, onlyOwn))}</p><p><a class="secondary-action" href="${escapeHtml(addresses.table)}">Show as a table</a> <a class="secondary-action" href="${escapeHtml(addresses.wall)}">Fill the screen</a></p></div><div class="drawing-box"><p class="drawing-waiting" aria-hidden="true">${escapeHtml(DRAWING_WORDS.waiting)}</p>${frameTag(drawing, addresses.frame)}</div><p class="drawing-paper">A drawing does not print. Choose “Show as a table” and print that.</p></div>`;
}

/** The way back from the table to the drawing. */
export const drawingTableNote = (
  drawing: Drawing,
  addresses: DrawingAddresses,
  hidden: boolean,
): string =>
  `<p class="drawing-note" data-drawing-table>${
    hidden
      ? escapeHtml(DRAWING_WORDS.hidden)
      : `<a class="secondary-action" href="${escapeHtml(addresses.page)}">Show the drawing “${escapeHtml(drawing.label)}”</a>`
  }</p>`;

/** The whole window, for a screen on a wall. It reads itself again every two
 * minutes, and stops when the sign-in ends: the page is asked like any other. */
export function drawingWall(
  drawing: Drawing,
  addresses: DrawingAddresses,
  onlyOwn: boolean,
  title: string,
  stylesheets: readonly string[],
): string {
  return `<!doctype html><html lang="en" class="drawing-wall"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><meta http-equiv="refresh" content="120"><title>${escapeHtml(title)}</title>${stylesheets.map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`).join('')}</head><body><div class="drawing-line"><p><strong>${escapeHtml(title)}</strong> ${escapeHtml(drawingLine(drawing, onlyOwn))}</p><p><a class="secondary-action" href="${escapeHtml(addresses.page)}">Leave the full screen</a></p></div>${frameTag(drawing, addresses.frame, true)}</body></html>`;
}

/**
 * The rows of a view as a drawing gets them: what the list shows, what is
 * stored, and which values are kept from this person. `shown` is the list as
 * it stands for them, `whole` as the design has it.
 */
export function drawnRows(input: {
  readonly drawing: Drawing;
  readonly whole: SurfaceList;
  readonly shown: SurfaceList;
  readonly records: readonly SemanticRecordDto[];
  readonly withoutLabels: ReadonlySet<string>;
  readonly present: FieldPresenter;
  /** BATCH-284: whether the currency of an amount of this record is kept from the
   * person: the amount then goes with it. */
  readonly currencyKept?: (
    record: SemanticRecordDto,
    fieldId: string,
  ) => boolean;
}): readonly DrawnRow[] | 'notShown' | 'misfit' {
  const { drawing, whole, shown, withoutLabels, currencyKept } = input;
  const columns = drawing.columns.flatMap((one) => {
    const column = whole.columns.find((has) => has.columnId === one.columnId);
    const kept = !shown.columns.some((has) => has.columnId === one.columnId);
    return column ? [{ ...one, column, kept }] : [];
  });
  // A draft written before the list lost the column.
  if (columns.length < drawing.columns.length) return 'misfit';
  const title = shown.columns.find(({ role }) => role === 'title');
  const rows: DrawnRow[] = [];
  for (const record of input.records) {
    const cells: Record<string, DrawnCell> = {};
    for (const { column, kept, canBeHidden } of columns) {
      const linked =
        column.reference &&
        record.relationLabels?.[
          column.relation ? column.field : column.columnId
        ];
      const hidden =
        kept ||
        columnNameWithheld(column, withoutLabels) ||
        record.withheldFieldIds?.includes(column.field) === true ||
        currencyKept?.(record, column.field) === true ||
        // A linked record the person may not see is not "no record", and what
        // the reader writes in its place is no name of one.
        linked?.label === NOT_VISIBLE_TO_YOU ||
        (!!linked && linked.label === null && linked.recordId !== null);
      if (hidden && !canBeHidden) return 'notShown';
      cells[column.columnId] = hidden
        ? { hidden: true }
        : {
            hidden: false,
            text: declaredCellText(
              column,
              record,
              input.present,
              withoutLabels,
            ),
            raw: record.values[column.field] ?? null,
          };
    }
    rows.push({
      recordId: record.recordId,
      name:
        (title &&
          declaredCellText(title, record, input.present, withoutLabels)) ??
        '',
      cells,
    });
  }
  return rows;
}

/**
 * The record a row of an engine stands for, as the row says it. None where the
 * column is kept from the person, where it is empty, or where the record has a
 * name and it is not told: an address would give away that it is there.
 */
export function recordOfSourceRow(
  source: Pick<ProvidedSource, 'standsFor' | 'columns'>,
  values: Readonly<Record<string, unknown>>,
): { readonly typeId: string; readonly recordId: string } | null {
  const column = source.columns.find(
    ({ columnId }) => columnId === source.standsFor?.columnId,
  );
  if (column?.value.kind !== 'record') return null;
  const { title } = column.value;
  const [typeId, recordId] = String(values[column.columnId] ?? '').split(' ');
  return typeId &&
    recordId &&
    (!title || typeof values[title.columnId] === 'string')
    ? { typeId, recordId }
    : null;
}

/** What the frame's address answers with, before the program has run. */
export interface FrameRequest {
  readonly handed: DrawnRows | null;
  readonly refused?: DrawingRefusal;
  readonly line: string;
  readonly title: string;
  readonly addresses: DrawingAddresses;
  /** Null: the row stands for no record this page can open. */
  href(recordId: string): string | null;
}

/** The platform's style of the frame's page, ahead of the drawing's own. A
 * drawing's rules name only `.s1` and `.u-...`, never a part of this. */
const FRAME_STYLE = `:root{color-scheme:light dark;background:Canvas;color:CanvasText}
body{margin:0;font:16px/1.4 system-ui,sans-serif}
body>p{margin:0;padding:6px 8px;font-size:13px}
#drawing{position:relative;overflow:hidden;contain:paint;isolation:isolate}
#drawing *{unicode-bidi:isolate}
#drawing{overflow-wrap:anywhere}
#drawing a{color:inherit}
#drawing a.on{display:grid;text-decoration:none}
#drawing a:focus-visible{outline:3px solid Highlight;outline-offset:2px}
table{border-collapse:collapse}td,th{padding:4px 12px 4px 0;text-align:start;border-bottom:1px solid GrayText}
@media (prefers-reduced-motion:reduce){#drawing *{transition:none!important}}
`;

export interface FrameAnswer {
  readonly html: string;
  readonly statusCode: number;
  readonly policy: string;
}

function frameDocument(
  { line, title }: Pick<FrameRequest, 'line' | 'title'>,
  body: string,
  css: string,
): FrameAnswer {
  const style = FRAME_STYLE + css;
  const own = `<p>${escapeHtml(line)}</p>`;
  return Object.freeze({
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${style}</style></head><body>${own}${body}${own}</body></html>`,
    statusCode: 200,
    policy: [
      "default-src 'none'",
      `style-src 'sha256-${createHash('sha256').update(style).digest('base64')}'`,
      "base-uri 'none'",
      "form-action 'none'",
      "frame-ancestors 'self'",
      `sandbox ${DRAWING_SANDBOX}`,
    ].join('; '),
  });
}

/** A reason in words, and the rows it was about, where they were read. */
export function refusedFrame(
  request: FrameRequest,
  reason: DrawingRefusal,
): FrameAnswer {
  const link = (href: string | null, words: string) =>
    href === null
      ? escapeHtml(words)
      : `<a href="${escapeHtml(href)}" target="_top">${escapeHtml(words)}</a>`;
  const { handed, addresses } = request;
  const { columns = [] } = handed?.drawing ?? {};
  const table = handed?.rows.length
    ? `<table><thead><tr><th scope="col">Record</th>${columns.map(({ label }) => `<th scope="col">${escapeHtml(label)}</th>`).join('')}</tr></thead><tbody>${handed.rows
        .map(
          (row) =>
            `<tr><td>${link(request.href(row.recordId), row.name || 'Open')}</td>${columns
              .map(({ columnId }) => {
                const cell = row.cells[columnId]!;
                return `<td>${cell.hidden ? 'Not shown to you' : escapeHtml(cell.text ?? '—')}</td>`;
              })
              .join('')}</tr>`,
        )
        .join('')}</tbody></table>`
    : '';
  return frameDocument(
    request,
    `<p role="alert">${escapeHtml(DRAWING_WORDS[reason])} ${
      reason === 'changed' || reason === 'busy'
        ? link(addresses.page, 'Load it again')
        : link(addresses.table, 'Show as a table')
    }</p>${table}`,
    '',
  );
}

/** A reason where no drawing was found, or no place to run it. */
export function plainFrame(url: URL, reason: DrawingRefusal): FrameAnswer {
  const parameters = new URLSearchParams(url.searchParams);
  parameters.delete(DRAWING);
  parameters.delete(DRAWING_PROGRAM);
  const page = `/?${parameters.toString()}`;
  return refusedFrame(
    {
      handed: null,
      line: DRAWING_WORDS.line,
      title: 'Drawing',
      addresses: { frame: page, table: page, wall: page, page },
      href: () => page,
    },
    reason,
  );
}

/** The picture in its box, written by the platform from the closed lists. */
export function drawnFrame(
  request: FrameRequest & { readonly handed: DrawnRows },
  picture: Picture,
): FrameAnswer {
  const opened = new Map(
    request.handed.rows.flatMap(({ recordId }) => {
      const href = request.href(recordId);
      return href === null ? [] : [[recordId, href] as const];
    }),
  );
  const { html, css } = writePicture(
    picture,
    new Map(
      request.handed.rows
        .filter(({ recordId }) => opened.has(recordId))
        .map(({ recordId, name }) => [recordId, name]),
    ),
    (recordId) => opened.get(recordId)!,
  );
  const answer = frameDocument(request, `<div id="drawing">${html}</div>`, css);
  return Buffer.byteLength(answer.html) > PICTURE_LIMITS.sentBytes
    ? refusedFrame(request, 'tooMuch')
    : answer;
}

/**
 * One answer for one frame, and nothing of it is kept. In this order, always:
 * a place while nothing is held, then the reading as the person looking, which
 * is closed when it returns, and only then the program.
 */
export async function answerFrame(
  drawings: Pick<DrawingGateway, 'draw'>,
  steps: {
    place(): Promise<(() => void) | null>;
    read(): Promise<FrameRequest | undefined>;
    readonly url: URL;
  },
): Promise<FrameAnswer> {
  const leave = await steps.place();
  if (!leave) return plainFrame(steps.url, 'busy');
  try {
    const frame = await steps.read();
    // Not theirs to read, or no such view: one sentence for all of it.
    if (!frame) return plainFrame(steps.url, 'unreadable');
    const { handed } = frame;
    if (!handed) return refusedFrame(frame, frame.refused ?? 'unreadable');
    // Said by the platform: an empty picture could look like an empty yard.
    if (handed.rows.length === 0) return refusedFrame(frame, 'empty');
    const drawn = await drawings.draw(handed);
    return drawn.outcome === 'drawn'
      ? drawnFrame({ ...frame, handed }, drawn.picture)
      : refusedFrame(frame, drawn.reason);
  } finally {
    leave();
  }
}

const heights = Object.entries(DRAWING_HEIGHTS);
/** For the page around the frame; part of the one stylesheet. */
export const DRAWING_STYLES = `
.drawing-line{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between;padding:8px 0;background:var(--surface,Canvas);color:var(--muted)}
.drawing-line p{margin:0}
.drawing-box{position:relative}
.drawing-waiting{position:absolute;inset:16px auto auto 16px;margin:0;color:var(--muted)}
.drawing-frame{position:relative;display:block;width:100%;border:1px solid var(--rule)}
${heights.map(([name, pixels]) => `.drawing-frame[data-wide=${name}]{height:${String(pixels)}px}`).join('\n')}
@media(max-width:640px){
${heights.map(([name, pixels]) => `.drawing-frame[data-narrow=${name}]{height:${String(pixels)}px}`).join('\n')}
}
.drawing-paper{display:none}
@media print{.drawing-box,.drawing-line a{display:none}.drawing-paper{display:block}}
.drawing-wall,.drawing-wall body{height:100%;margin:0}
.drawing-wall body{display:flex;flex-direction:column}
.drawing-wall .drawing-line{padding:8px 16px}
.drawing-wall .drawing-frame{flex:1;border:0}
`;
