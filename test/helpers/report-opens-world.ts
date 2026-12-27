/** REPORT-OPENS-1: the pages of the reports of `report-opens-design.ts`. */
import assert from 'node:assert/strict';

import { COMPANY } from '../agent/agent-world.js';
import type { ProofWorld } from './proof-world.js';

export * from './report-opens-design.js';

const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
export const plain = (html: string) =>
  html
    .replace(/<small>[\s\S]*?<\/small>/gu, '')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ')
    .trim();

/** A report page as a browser reads it. */
export function reportPages(w: ProofWorld, headers = MANAGER) {
  const address = (name: string, more: Record<string, string> = {}) => {
    const surface = (
      w.authored().surfaces as {
        label: string;
        surfaceId: string;
        report?: unknown;
        dataSource: { targetId: string };
      }[]
    ).find((s) => s.report && s.label === name);
    assert.ok(surface, `there is no report ${name}`);
    const url = new URL('/', w.app.baseUrl);
    url.searchParams.set('surface', surface.surfaceId);
    url.searchParams.set(
      `${surface.dataSource.targetId.replace(':query.', ':parameter.')}_legal_entity_scope`,
      COMPANY,
    );
    for (const [k, v] of Object.entries(more)) url.searchParams.set(k, v);
    return url;
  };
  const read = async (url: URL | string) => {
    const answer = await fetch(new URL(url, w.app.baseUrl), headers);
    const html = await answer.text();
    const table = /class="grouped-report-table[\s\S]*?<\/table>/u.exec(
      html,
    )?.[0];
    const rows = [...(table ?? '').matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
      .slice(1)
      .map(([, row]) =>
        [...row!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, cell]) => ({
          text: plain(cell!),
          href: /href="([^"]+)"/u.exec(cell!)?.[1]?.replaceAll('&amp;', '&'),
        })),
      );
    return {
      status: answer.status,
      type: answer.headers.get('content-type'),
      html,
      text: plain(/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html),
      rows,
      cells: rows.map((row) => row.map(({ text }) => text)),
      note: plain(/<p data-void-papers>[\s\S]*?<\/p>/u.exec(html)?.[0] ?? ''),
    };
  };
  const report = (name: string, more?: Record<string, string>) =>
    read(address(name, more));
  /** The figure of the row that starts so, opened. */
  const open = async (
    page: Awaited<ReturnType<typeof read>>,
    first: string,
    column = -1,
  ) => {
    const row = page.rows.find(([cell]) => cell?.text === first);
    const href = row?.at(column)?.href;
    assert.ok(href, `no figure of ${first} opens: ${page.text.slice(0, 900)}`);
    return read(href);
  };
  return { address, read, report, open };
}
