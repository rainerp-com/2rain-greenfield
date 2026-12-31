import type { IncomingMessage, ServerResponse } from 'node:http';

import type { EngineRow } from '../../../packages/postgres-provider/src/engine-source-reads.js';
import type { SourceRowsOfRecord } from '../../../packages/postgres-provider/src/engine-source-list.js';
import type {
  FormActAsk,
  FormActs,
} from '../../../packages/postgres-provider/src/form-act-engines.js';
import { givesRows } from '../../../packages/postgres-provider/src/engine-source-reads.js';
import { reachWords } from '../../../packages/canonical-model/src/source-list.js';
import { workedOutWords } from '../../../packages/canonical-model/src/company-code.js';
import {
  NOT_ALL_SHOWN,
  type ProvidedSource,
} from '../../../packages/canonical-model/src/engine-sources.js';
import {
  FORM_ACTS,
  type FormActKind,
} from '../../../packages/canonical-model/src/form-acts.js';
import type { SourceForm } from '../../../packages/canonical-model/src/source-forms.js';
import type {
  AuthenticatedRequestRuntimeEntryAdapter,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import { recordReadState } from '../../../packages/runtime/src/record-read-state.js';
import type { SemanticQueryGateway } from '../../../packages/runtime/src/semantic-query-gateway.js';
import type { LiveDoor } from './side-place.js';

/**
 * CHAT-BLOCK-1: the general door. Any source of the catalogue that has a form is
 * live through it, without a line of its own: its rows are asked of the source's
 * reader with the rights of whoever looks, at every request, and an act is done
 * by the half its engine registered (`form-act-engines.ts`). It names no source.
 *
 * It holds nothing open: a page that looks asks again after a while. An engine
 * whose news cannot wait brings a door of its own, with the same answers.
 */
export const LIVE_DOOR = 'live';
/** The newest of a talk, the first of a list. That there is more is said, and a
 * talk gives the older ones when it is asked for them. */
const MOST = 200;

export interface LiveDoorOptions {
  readonly entry: Pick<AuthenticatedRequestRuntimeEntryAdapter, 'run'>;
  readonly rowsOfRecord: SourceRowsOfRecord;
  readonly queryGateway: SemanticQueryGateway;
  readonly formActs: FormActs;
  readonly sameOrigin: (request: IncomingMessage) => boolean;
  /** The company of the page, proved for this person now. */
  readonly company: (
    view: RequestRuntimeView,
    page: { readonly surfaceId: string | null; readonly search: string },
  ) => Promise<{ readonly companyId: string } | null>;
  /** The type whose records a page shows. */
  readonly typeOf: (
    view: RequestRuntimeView,
    surfaceId: string,
  ) => string | undefined;
}

type Sent = Readonly<Record<string, unknown>>;
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const text = (value: unknown, most: number): string | undefined =>
  typeof value === 'string' && value.length <= most ? value : undefined;

async function readBody(request: IncomingMessage): Promise<Sent> {
  if (
    !String(request.headers['content-type'] ?? '').startsWith(
      'application/json',
    )
  )
    return {};
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request) {
    const buffer = Buffer.from(chunk as Buffer);
    bytes += buffer.byteLength;
    if (bytes > 32 * 1024) return {};
    chunks.push(buffer);
  }
  try {
    const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Sent)
      : {};
  } catch {
    return {};
  }
}

/** What a page asks for, as the act it is; `watch` and `list` only read. */
function actOf(what: string, body: Sent): [FormActKind, FormActAsk] | null {
  const rowId = text(body.task ?? body.conversation, 200);
  const row = rowId === undefined ? {} : { rowId };
  switch (what) {
    case 'say':
      return ['say', { text: text(body.text, 4_000)?.trim() ?? '' }];
    case 'decide':
      return [
        'answer',
        {
          ...(text(body.planId, 200) && { rowId: text(body.planId, 200)! }),
          yes: body.approve === true,
          digest: text(body.digest, 200) ?? '',
        },
      ];
    case 'stop':
      return ['stop', row];
    case 'stopAll':
      return ['stopAll', {}];
    case 'tick':
      switch (body.do) {
        case 'add':
          return ['add', { text: text(body.title, 200)?.trim() ?? '' }];
        case 'done':
        case 'reopen':
          return ['tick', { ...row, done: body.do === 'done' }];
        case 'drop':
          return ['drop', row];
        case 'move':
          return [
            'reorder',
            { ...row, before: text(body.before, 200) ?? null },
          ];
        default:
          return null;
      }
    default:
      return null;
  }
}

interface LiveRow {
  readonly rowId: string;
  readonly values: EngineRow;
}
const at = (row: LiveRow, ref: { readonly columnId: string } | undefined) =>
  (ref && row.values[ref.columnId]) ?? '';

/** One entry of a talk as every door tells it. Who said it stands with it, so
 * nobody's words are taken for those of the person who looks. */
const entryOf = (
  form: Extract<SourceForm, { kind: 'talk' }>,
  row: LiveRow,
): Readonly<Record<string, unknown>> =>
  at(row, form.entry) === 'mine'
    ? { type: 'said', text: at(row, form.words) }
    : {
        type: 'other',
        who: at(row, form.by),
        at: at(row, form.when),
        text: at(row, form.words),
      };

const told = (
  form: Extract<SourceForm, { kind: 'talk' }>,
  row: LiveRow,
): Readonly<Record<string, unknown>> => ({
  id: row.rowId,
  entry: entryOf(form, row),
});

/** `Dec 10, 2026`, as the pages write a day. */
const dayAsShown = (day: string): string =>
  new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));

type Read = NonNullable<Awaited<ReturnType<SourceRowsOfRecord>>>;
/** What a reader must know of the rows, whichever they are: the words every
 * other block has for it. */
const says = ({
  leftOut,
  workedOut,
  reaches,
  beside = [],
}: Read): readonly string[] => [
  ...(reaches
    ? [`${reachWords({ ...reaches, since: dayAsShown(reaches.since) })}.`]
    : []),
  ...beside,
  // The day it says at its end, never one in the name of the program.
  ...(workedOut
    ? [
        workedOutWords(workedOut).replace(
          /\d{4}-\d\d-\d\d(?= \d\d:\d\d UTC\.$)/u,
          dayAsShown,
        ),
      ]
    : []),
  ...(leftOut ? [`${NOT_ALL_SHOWN}.`] : []),
];
const listSays = (read: Read): readonly string[] => [
  ...(read.more
    ? [`Only the first ${String(MOST)} are shown. There are more.`]
    : []),
  ...says(read),
];

export function createLiveDoor(options: LiveDoorOptions): LiveDoor {
  const json = (response: ServerResponse, status: number, body?: unknown) => {
    response.statusCode = status;
    response.setHeader('cache-control', 'no-store');
    if (body !== undefined)
      response.setHeader('content-type', 'application/json; charset=utf-8');
    response.end(body === undefined ? undefined : JSON.stringify(body));
    return true;
  };

  return {
    name: LIVE_DOOR,
    forms: new Map(),
    everyOther: givesRows,
    async handle(request, response, url) {
      const what = url.searchParams.get(LIVE_DOOR) ?? '';
      if (
        request.method !== 'POST' ||
        request.headers[`x-northstar-${LIVE_DOOR}`] !== '1' ||
        !options.sameOrigin(request)
      )
        return json(response, 403);
      const body = await readBody(request);
      const answer = await options.entry
        .run({ headers: request.headers }, (view) => work(view, what, body))
        .catch((error: unknown) => {
          if (
            (error as { name?: string }).name === 'AuthenticationRequiredError'
          )
            return { status: 401 };
          throw error;
        });
      if ('lines' in answer) {
        response.setHeader(
          'content-type',
          'application/x-ndjson; charset=utf-8',
        );
        response.setHeader('cache-control', 'no-store');
        response.end(
          answer.lines.map((one) => `${JSON.stringify(one)}\n`).join(''),
        );
        return true;
      }
      return json(
        response,
        answer.status,
        'body' in answer ? answer.body : undefined,
      );
    },
  };

  async function work(
    view: RequestRuntimeView,
    what: string,
    body: Sent,
  ): Promise<
    | { readonly status: number; readonly body?: unknown }
    | { readonly lines: readonly unknown[] }
  > {
    const known = (id: unknown): ProvidedSource | undefined =>
      (view.engines?.sources ?? []).find(
        (one) => one.sourceId === id && one.form,
      );
    // A source that no page of the design shows any more is served to nobody.
    const source = known(body.source);
    if (!source) return { status: 404 };
    const screen = body.screen as
      | { readonly surfaceId?: unknown; readonly recordId?: unknown }
      | null
      | undefined;
    const surfaceId = text(screen?.surfaceId, 512) ?? null;
    const recordId = text(screen?.recordId, 64);
    const company = await options.company(view, {
      surfaceId,
      search: text(body.page, 2_000) ?? '',
    });
    if (!company) return { status: 404 };
    const entityId = surfaceId ? options.typeOf(view, surfaceId) : undefined;
    // What is about the person alone needs no record; anything else has one.
    const record =
      source.rows === 'mine'
        ? null
        : entityId && recordId && UUID.test(recordId)
          ? { entityId, recordId }
          : undefined;
    // The record itself is this person's to open: asked here, at every request,
    // whatever the engine asks.
    if (
      record === undefined ||
      (record &&
        (await recordReadState(options.queryGateway, view, {
          recordType: record.entityId,
          recordId: record.recordId,
          companyId: company.companyId,
        })) !== 'read')
    )
      return { status: 404 };
    const rowsOf = ({ sourceId, form: its }: ProvidedSource, before?: string) =>
      options.rowsOfRecord(view, {
        sourceId,
        company: company.companyId,
        ...record,
        most: MOST,
        // Who opens a talk reads what was said last.
        ...(its?.kind === 'talk' && {
          last: before === undefined ? {} : { before },
        }),
      });
    const form = source.form!;
    if (what === 'older') {
      const before = text(body.before, 200);
      if (form.kind !== 'talk' || before === undefined) return { status: 404 };
      const older = await rowsOf(source, before);
      return older
        ? {
            status: 200,
            body: {
              entries: older.rows.map((row) => told(form, row)),
              more: older.more,
            },
          }
        : { status: 404 };
    }
    const read = await rowsOf(source);
    // A right that is missing, or ended while the page was open.
    if (!read) return { status: 404 };
    if (what === 'watch')
      return form.kind === 'talk'
        ? { lines: talkLines(form, read, body) }
        : { status: 404 };
    if (what === 'list') {
      const ticks = body.ticks === true ? known(body.ticksSource) : undefined;
      const beside = ticks && ticks !== source ? await rowsOf(ticks) : read;
      return {
        status: 200,
        body: {
          rows: form.kind === 'standing' ? standingRows(form, read.rows) : [],
          say: form.kind === 'standing' ? listSays(read) : [],
          ...(ticks?.form?.kind === 'ticks' && {
            ticks: tickRows(ticks.form, beside?.rows ?? []),
            ticksSay: beside ? listSays(beside) : [],
          }),
        },
      };
    }
    const asked = actOf(what, body);
    if (!asked) return { status: 404 };
    const [act, ask] = asked;
    const refused = (reason: string) => ({
      status: 409,
      body: {
        text:
          (FORM_ACTS[act].refusals as Readonly<Record<string, string>>)[
            reason
          ] ?? FORM_ACTS[act].refusals.gone,
      },
    });
    const half = (form.takes as readonly string[]).includes(act)
      ? options.formActs(source.provider, act)
      : undefined;
    if (!half) return { status: 404 };
    if (ask.text === '') return refused('nothing');
    // A row is acted on only by who was given it: by the source's own reader.
    const given = (id: string | null | undefined) =>
      read.rows.some(({ rowId }) => rowId === id);
    if (ask.rowId === undefined ? FORM_ACTS[act].row : !given(ask.rowId))
      return refused('gone');
    if (typeof ask.before === 'string' && !given(ask.before))
      return refused('gone');
    const no = await half(
      {
        view,
        company: company.companyId,
        sourceId: source.sourceId,
        record,
      },
      ask,
    );
    if (no) return refused(no.refused);
    if (what === 'say') return { status: 200, body: { id: 'page' } };
    if (what !== 'tick') return { status: 204 };
    const now = await rowsOf(source);
    return form.kind === 'ticks'
      ? {
          status: 200,
          body: {
            ticks: tickRows(form, now?.rows ?? []),
            ticksSay: now ? listSays(now) : [],
          },
        }
      : { status: 204 };
  }

  function talkLines(
    form: Extract<SourceForm, { kind: 'talk' }>,
    read: Read,
    { after }: Sent,
  ): readonly unknown[] {
    const { rows } = read;
    // By the row the page saw last, never by how many it has: the window moves.
    const seen = text(after, 200);
    const had = rows.findIndex(({ rowId }) => rowId === seen);
    // That one is not among them any more: all again.
    const again = seen !== undefined && had < 0;
    const last = rows.at(-1);
    return [
      ...(again ? [{ type: 'again' }] : []),
      ...rows
        .slice(had + 1)
        .map((row) => ({ type: 'entry', ...told(form, row) })),
      {
        type: 'state',
        group: 'resting',
        says: '',
        now: 'resting',
        rests: true,
        step: null,
        pending: null,
        did: null,
        leadId: null,
        lastAt: (last && Date.parse(at(last, form.when))) || 0,
        older: read.more,
        say: says(read),
      },
    ];
  }
}

const standingRows = (
  form: Extract<SourceForm, { kind: 'standing' }>,
  rows: readonly LiveRow[],
) =>
  rows.map((row) => ({
    id: row.rowId,
    leadId: null,
    name: at(row, form.name),
    group: at(row, form.group),
    says: at(row, form.says),
    now: at(row, form.group),
    lastAt: Date.parse(at(row, form.since)) || 0,
  }));
const tickRows = (
  form: Extract<SourceForm, { kind: 'ticks' }>,
  rows: readonly LiveRow[],
) =>
  rows.map((row) => ({
    taskId: row.rowId,
    title: at(row, form.title),
    state: at(row, form.state),
    note: at(row, form.note) || null,
    waitsFor: [],
    stuck: false,
    runId: null,
  }));
