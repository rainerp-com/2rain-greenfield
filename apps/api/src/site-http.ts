import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { staticAsset } from '../../web/src/surface-assets.js';
import type { SiteAddresses } from './site-address.js';
import {
  askedList,
  askedOf,
  MOST_ASKED,
  type OutsideAsked,
} from '../../web/src/outside-seek.js';
import type { SiteAsked as GateAsked, SiteGate } from './site-limits.js';
import {
  drawingOfPage,
  drawingOfRecord,
  NOT_HERE,
  SHORTLY,
  sitePage,
  TOO_MANY,
  type PageAnswer,
  type RecordAnswer,
  type RecordsAnswer,
  viewsOf,
  type SiteAnswer,
  type SiteAsked,
  type SiteDrawing,
  type SiteLinks,
} from './site-pages.js';

/**
 * OUTSIDE-1, the public site (docs/design-notes/OUTSIDE-1-SITE.md, sections 2
 * to 4): what a request gets. It reads by the five functions of the visitor's
 * login and by nothing else, keeps nothing between two requests, and works
 * without script. Whether something is shown is asked at every request, of a
 * picture that the browser still holds as well. Whoever asks too often meets
 * one sentence, before the database is asked (site-limits.ts).
 */
export interface SiteReader {
  site(): Promise<SiteAnswer | null>;
  page(address: string): Promise<PageAnswer | null>;
  /** `after`: the record it goes on from. */
  records(
    door: string,
    view: string,
    after: string | null,
    asked: OutsideAsked,
  ): Promise<RecordsAnswer | null>;
  record(
    door: string,
    view: string,
    record: string,
  ): Promise<RecordAnswer | null>;
  picture(
    door: string,
    view: string,
    record: string,
    field: string,
  ): Promise<Buffer | null>;
}

/** Nothing comes from elsewhere, nothing is framed, and no other site learns
 * which page somebody came from. */
const HEADERS = Object.freeze({
  'content-security-policy':
    "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'same-origin',
  'strict-transport-security': 'max-age=31536000',
});
/** A browser may keep a picture that everyone sees for five minutes, and asks
 * then; a store between it and us never. One for customers is kept nowhere: the
 * next person at the same computer would see it. */
export const pictureCaching = (audience: 'customer' | 'everyone'): string =>
  audience === 'everyone' ? 'private, max-age=300' : 'no-store';
const RETRY_AFTER_SECONDS = '30';
/** What one answer may take of the database, all its questions together. */
const ANSWER_MS = 2_000;
const PAGE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

type Answer = {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | Buffer;
};
const html = (status: number, body: string, more = {}): Answer => ({
  status,
  headers: {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    ...more,
  },
  body,
});
const notHere = html(404, NOT_HERE);
const shortly = html(503, SHORTLY, { 'retry-after': RETRY_AFTER_SECONDS });
/** The same for everybody, whatever was asked for: it tells nothing of whose
 * site this is, nor whether something is there. */
const tooMany = html(429, TOO_MANY, { 'retry-after': '60' });
const moved = (to: string): Answer => html(301, '', { location: to });

export function siteHandler(options: {
  /** As a browser names it: with the port, where it is not the usual one. */
  readonly host: string;
  /** For one answer; `left`: the time that it still has. */
  readonly reader: (left: () => number) => SiteReader;
  readonly addresses: SiteAddresses;
  readonly gate: SiteGate;
  /** The address of whoever asks: of the connection, or as our own server in
   * front says it; null: it says none. */
  readonly from: (req: IncomingMessage) => string | null;
  /** How long an answer may take to be fetched. */
  readonly takenMs: number;
  /** The number of an error, never its words: they can hold a value. */
  readonly failed: (code: string) => void;
}) {
  const { host, addresses, gate, from, takenMs, failed } = options;
  /** `door` stands in the address of a picture. */
  const linksOf = (door: string): SiteLinks => ({
    record: (view, record) => `/r/${addresses.write('record', [view, record])}`,
    picture: (view, record, field) =>
      `/p/${addresses.write('picture', [door, view, record, field])}`,
    next: (view, record) => addresses.write('next page', [view, record]),
  });

  /** What the address asks of one view of this page. An address to go on from
   * that is nothing, or of another view, is as a record that is not shown any
   * more: the list begins again. */
  function askedIn(query: string, page: PageAnswer): SiteAsked | null {
    if (!query || query.length > MOST_ASKED) return null;
    const params = new URLSearchParams(query);
    const part = viewsOf(page)[(askedList(params) ?? 0) - 1];
    if (!part) return null;
    const after = params.get('after');
    const [view, record] =
      (after && addresses.read('next page', after)?.parts) || [];
    return {
      view: part.view,
      asked: askedOf(params, part),
      ...(after !== null && {
        after: view === part.view ? (record ?? null) : null,
      }),
    };
  }

  async function answer(req: IncomingMessage): Promise<Answer> {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      req.headers.host?.toLowerCase() !== host
    )
      return notHere;
    const [path = '', query = ''] = (req.url ?? '').split(/\?(.*)/su);
    const [, kind, address] = /^\/([rp])\/([^/]+)$/u.exec(path) ?? [];
    const page = path.slice(1);
    const named =
      kind && address
        ? addresses.read(kind === 'r' ? 'record' : 'picture', address)
        : null;
    if (kind ? !named : page !== '' && !(page.length <= 80 && PAGE.test(page)))
      return notHere;
    const end = performance.now() + ANSWER_MS;
    const reader = options.reader(() => end - performance.now());
    const site = await reader.site();
    if (site?.state === 'shortly') return shortly;
    if (site?.state !== 'open') return notHere;
    const { door } = site;
    const links = linksOf(door);
    const drawn = (drawing: SiteDrawing) =>
      html(200, sitePage(site.name ?? '', drawing));

    if (kind === 'p') {
      const [from, view, record, field] = named!.parts;
      const copy =
        from === door
          ? await reader.picture(door, view!, record!, field!)
          : null;
      if (!copy) return notHere;
      if (named!.old) return moved(links.picture(view!, record!, field!));
      const mark = `"${createHash('sha256').update(copy).digest('base64url')}"`;
      const headers = {
        'content-type': 'image/jpeg',
        'cache-control': pictureCaching('everyone'),
        etag: mark,
      };
      return req.headers['if-none-match'] === mark
        ? { status: 304, headers, body: '' }
        : { status: 200, headers, body: copy };
    }
    if (kind === 'r') {
      const [view, record] = named!.parts;
      const shown = await reader.record(door, view!, record!);
      if (!shown) return notHere;
      // An old key says so only of what is still shown.
      if (named!.old) return moved(links.record(view!, record!));
      return drawn(drawingOfRecord(site, view!, shown, links));
    }
    const asked = await reader.page(page || site.first);
    if (!asked || asked.door !== door) return notHere;
    const further = askedIn(query, asked);
    const read = new Map<string, RecordsAnswer | null>();
    // One after the other: the login has few connections, for everybody.
    for (const part of asked.parts)
      if (part.kind === 'records' && !read.has(part.view)) {
        if (performance.now() > end)
          throw Object.assign(new Error('too long'), { code: 'LATE' });
        const mine = further?.view === part.view ? further : null;
        read.set(
          part.view,
          await reader.records(
            door,
            part.view,
            mine?.after ?? null,
            mine?.asked ?? {},
          ),
        );
      }
    return drawn(
      drawingOfPage(
        site,
        asked,
        read,
        links,
        `/${page || site.first}`,
        further,
      ),
    );
  }

  /** An answer once there is a place for the question; its place is given back
   * before the answer is sent, so that nobody holds it by reading slowly. */
  async function inTurn(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<Answer> {
    const address = from(req);
    // A server in front that does not say who asks is set up wrong.
    if (address === null) {
      failed('ADDRESS');
      return shortly;
    }
    const asked: GateAsked = req.url?.startsWith('/p/') ? 'picture' : 'page';
    const leave = await gate.enter(asked, address);
    if (!leave) return tooMany;
    try {
      // Whoever went away while they waited is not read for.
      return res.destroyed ? shortly : await answer(req);
    } catch (error) {
      const { code } = error as { code?: unknown };
      failed(typeof code === 'string' && /^\w{1,40}$/u.test(code) ? code : '?');
      return shortly;
    } finally {
      leave();
    }
  }

  /** Styles and fonts are the same for every host, and tell of none. */
  function sameForAll(req: IncomingMessage): Answer | null {
    const asset =
      req.method === 'GET' || req.method === 'HEAD'
        ? staticAsset((req.url ?? '').split('?')[0]!)
        : null;
    if (!asset) return null;
    const encoding = (['br', 'gzip'] as const).find(
      (one) =>
        asset.encodings[one] &&
        new RegExp(`(?:^|,)\\s*${one}\\s*(?:,|$)`, 'u').test(
          String(req.headers['accept-encoding'] ?? ''),
        ),
    );
    return {
      status: 200,
      headers: {
        'content-type': asset.contentType,
        'cache-control': 'public, max-age=31536000, immutable',
        vary: 'accept-encoding',
        ...(encoding && { 'content-encoding': encoding }),
      },
      body: encoding ? asset.encodings[encoding]! : asset.body,
    };
  }

  return (req: IncomingMessage, res: ServerResponse): void => {
    const send = ({ status, headers, body }: Answer) => {
      const late = setTimeout(() => res.destroy(), takenMs);
      res.once('close', () => clearTimeout(late));
      const length = Buffer.byteLength(body);
      res.writeHead(status, {
        ...HEADERS,
        ...headers,
        ...(status !== 304 && { 'content-length': String(length) }),
      });
      // It ends when all of it was taken over by the system: a stop closes at
      // once whatever Node holds for ended.
      if (req.method === 'HEAD' || length === 0) res.end();
      else res.write(body, () => res.end());
    };
    (async () => send(sameForAll(req) ?? (await inTurn(req, res))))().catch(
      () => {
        // This one answer is lost, and no other visitor learns of it.
        failed('SEND');
        res.destroy();
      },
    );
  };
}
