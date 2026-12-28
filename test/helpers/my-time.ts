/**
 * SOURCES-MORE-1: a person's own time as the lists a company makes tell it. The
 * tests of the page "My time", which is such a list now, read it here.
 */
import {
  TIME,
  TIME_SOURCES,
} from '../../packages/canonical-model/src/index.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SemanticQueryPolicyDeniedError } from '../../packages/runtime/src/semantic-query-gateway.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { applied } from './line-host-fixture.js';
import { readSourceView, readyList } from './source-lists.js';

type Row = Record<string, unknown>;

/** A design with the ready lists of clocked time, as one press adds each. */
export const withTimeLists = (
  authored: Row,
  sources: readonly (keyof typeof TIME_SOURCES)[] = ['entries', 'shifts'],
): Row => {
  let design = authored;
  for (const source of sources)
    design = applied(design as never, [
      readyList(TIME_SOURCES[source])(design) as unknown as CustomizationPatch,
    ]) as unknown as Row;
  return { ...design, package: authored.package };
};

const hours = (value: unknown) =>
  typeof value === 'string' ? Number(value) : null;

export async function myTime(
  runtime: Pick<ComposedApplicationRuntime, 'queryGateway'>,
  view: RequestRuntimeView,
  {
    companies = [COMPANY],
    days = true,
  }: { readonly companies?: readonly string[]; readonly days?: boolean } = {},
) {
  const read = (list: string, company: string) =>
    readSourceView(
      runtime.queryGateway,
      view,
      `${NS}:surface.custom_${list}_list`,
      'Mine',
      company,
    ).catch((error: unknown) => {
      // The page says that the list is not this person's to open.
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
      return { rows: [], partly: true };
    });
  const time = await Promise.all(
    companies.map((company) => read('time', company)),
  );
  const whole = days
    ? await Promise.all(companies.map((company) => read('whole_days', company)))
    : [];
  return {
    partly: time.some((one) => one.partly),
    rows: time.flatMap(({ rows }) =>
      rows.map(({ rowId, recordId, values, text }) => ({
        entryId: rowId,
        recordId,
        title: text[TIME.title] ?? null,
        note: values[TIME.note] ?? null,
        marks: String(values[TIME.marks] ?? '')
          .split(' · ')
          .filter(Boolean),
        mine: values[TIME.mine] === 'true',
      })),
    ),
    days: whole.flatMap(({ rows }) =>
      rows.map(({ rowId, recordId, values, text }) => ({
        entryId: rowId,
        recordId,
        title: text[TIME.title] ?? null,
        hours: hours(values[TIME.hours]),
        onJobs: hours(values[TIME.onJobs]),
        onNoJob: hours(values[TIME.onNoJob]),
      })),
    ),
  };
}
