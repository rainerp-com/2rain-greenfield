import { createHash } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

import { staticAsset } from '../../web/src/surface-assets.js';
import type { SiteAddresses } from './site-address.js';
import {
  drawingOfPage,
  drawingOfRecord,
  NOT_HERE,
  SHORTLY,
  sitePage,
  type PageAnswer,
  type RecordAnswer,
  type RecordsAnswer,
  type SiteAnswer,
  type SiteDrawing,
  type SiteLinks,
} from './site-pages.js';

/**
 * OUTSIDE-1, the public site (docs/design-notes/OUTSIDE-1-SITE.md, sections 2
 * to 4): what a request gets. It reads by the five functions of the visitor's
 * login and by nothing else, keeps nothing between two requests, and works
 * without script. Whether something is shown is asked at every request, of a
 * picture that the browser still holds as well.
 */
export interface SiteReader {
  site(): Promise<SiteAnswer | null>;
  page(address: string): Promise<PageAnswer | null>;
  records(door: string, view: string): Promise<RecordsAnswer | null>;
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
    "default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; script-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
  'cross-origin-resource-policy': 'same-origin',
});
/** A browser may keep a picture that everyone sees for five minutes, and asks
 * then; a store between it and us never. One for customers is kept nowhere: the
 * next person at the same computer would see it. */
export const pictureCaching = (audience: 'customer' | 'everyone'): string =>
  audience === 'everyone' ? 'private, max-age=300' : 'no-store';
const RETRY_AFTER_SECONDS = '30';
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
const moved = (to: string): Answer => html(301, '', { location: to });

export function siteHandler(options: {
  /** As a browser names it: with the port, where it is not the usual one. */
  readonly host: string;
  readonly reader: SiteReader;
  readonly addresses: SiteAddresses;
  /** The number of an error, never its words: they can hold a value. */
  readonly failed: (code: string) => void;
}) {
  const { host, reader, addresses, failed } = options;
  /** `door` stands in the address of a picture. */
  const linksOf = (door: string): SiteLinks => ({
    record: (view, record) => `/r/${addresses.write('record', [view, record])}`,
    picture: (view, record, field) =>
      `/p/${addresses.write('picture', [door, view, record, field])}`,
  });

  async function answer(req: IncomingMessage): Promise<Answer> {
    if (
      (req.method !== 'GET' && req.method !== 'HEAD') ||
      req.headers.host?.toLowerCase() !== host
    )
      return notHere;
    const path = (req.url ?? '').split('?')[0]!;
    const [, kind, address] = /^\/([rp])\/([^/]+)$/u.exec(path) ?? [];
    const page = path.slice(1);
    const named =
      kind && address
        ? addresses.read(kind === 'r' ? 'record' : 'picture', address)
        : null;
    if (kind ? !named : page !== '' && !(page.length <= 80 && PAGE.test(page)))
      return notHere;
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
    const read = new Map<string, RecordsAnswer | null>();
    // One after the other: the login has few connections, for everybody.
    for (const part of asked.parts)
      if (part.kind === 'records' && !read.has(part.view))
        read.set(part.view, await reader.records(door, part.view));
    return drawn(drawingOfPage(site, asked, read, links));
  }

  return (req: IncomingMessage, res: ServerResponse): void => {
    const send = ({ status, headers, body }: Answer) => {
      res.writeHead(status, {
        ...HEADERS,
        ...headers,
        ...(status !== 304 && {
          'content-length': String(Buffer.byteLength(body)),
        }),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
    };
    // Styles and fonts are the same for every host, and tell of none.
    const asset =
      req.method === 'GET' || req.method === 'HEAD'
        ? staticAsset((req.url ?? '').split('?')[0]!)
        : null;
    if (asset) {
      const encoding = (['br', 'gzip'] as const).find(
        (one) =>
          asset.encodings[one] &&
          new RegExp(`(?:^|,)\\s*${one}\\s*(?:,|$)`, 'u').test(
            String(req.headers['accept-encoding'] ?? ''),
          ),
      );
      send({
        status: 200,
        headers: {
          'content-type': asset.contentType,
          'cache-control': 'public, max-age=31536000, immutable',
          vary: 'accept-encoding',
          ...(encoding && { 'content-encoding': encoding }),
        },
        body: encoding ? asset.encodings[encoding]! : asset.body,
      });
      return;
    }
    answer(req).then(send, (error: unknown) => {
      const { code } = error as { code?: unknown };
      failed(typeof code === 'string' && /^\w{1,40}$/u.test(code) ? code : '?');
      send(shortly);
    });
  };
}
