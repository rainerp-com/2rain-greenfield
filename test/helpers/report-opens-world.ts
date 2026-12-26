/**
 * REPORT-OPENS-1: orders with several units (SEVERAL-UNITS-1), billed by
 * Generate charges onto one invoice, and reports of those invoices. "Pump" is
 * only an example of what is out.
 */
import assert from 'node:assert/strict';

import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import {
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import {
  dimensionChoices,
  measureChoices,
} from '../../apps/web/src/customize-report.js';
import { COMPANY } from '../agent/agent-world.js';
import { N, entity, field } from './proof-names.js';
import type { ProofWorld } from './proof-world.js';
import type { Step } from './three-in-one-setup.js';
import { INVOICE } from './several-units.js';

export const LINES = `${INVOICE}_lines`;
export const targetOn = (authored: unknown, type: string) => {
  const target = reportTargets(catalogDefinition(authored)).find(
    (one) => one.source.entityId === entity(type),
  );
  assert.ok(target, `no report is offered on ${type}`);
  return target;
};
interface Choice {
  readonly name: string;
  readonly on: string;
  readonly groups: readonly string[];
  readonly sums: readonly string[];
  readonly filters?: readonly Record<string, unknown>[];
  readonly more?: Record<string, unknown>;
}
/** A report by the labels its form shows. */
export const reportStep = (choice: Choice): Step => ({
  name: choice.name,
  draft: (authored) => {
    const target = targetOn(authored, choice.on);
    const pick = <T extends { label: string; value: unknown }>(
      from: readonly T[],
      label: string,
    ) => {
      const found = from.find((one) => one.label === label);
      assert.ok(
        found,
        `${label} is not offered: ${from.map((one) => one.label).join(', ')}`,
      );
      return found.value;
    };
    return draftReport(target, choice.name, {
      ...(target.grain === 'line' && { grain: 'line' }),
      dimensions: choice.groups.map((g) =>
        pick(dimensionChoices(target, ''), g),
      ),
      measures: choice.sums.map((m) => pick(measureChoices(target), m)),
      filters: choice.filters ?? [],
      outputs: [{ kind: 'table' }, { kind: 'csv' }],
      ...choice.more,
    } as never);
  },
});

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
export const STATE = `${N}derived_state_field.machine.${INVOICE}`;
export const DAY_OF = field(`${INVOICE}_document_date`);
