/**
 * TOGETHER-1: what a company adds by itself in Customize to see its companies as
 * one: a list of its own that places its accounts on shared lines, and reports
 * over the source. The list and its words are of the tests only.
 */
import {
  sharedLineLists,
  TOGETHER_LIST_CHOICE,
} from '../../packages/canonical-model/src/together-sources.js';
import { booksAuthored, NS, type Json } from './monthly-books-designs.js';
import { sourceReportPatch } from './source-report-designs.js';

export const PLACES = 'custom_tide_mark';
export const placesField = (local: string) => `${NS}:field.${PLACES}_${local}`;
export const JOURNALS = `${NS}:surface.bookkeeping_draft_list`;

/** Made up in Customize this morning; no code names it. */
export const placesType = (): Json => ({
  kind: 'addRecordType',
  label: 'Tide mark',
  companyOwnership: 'entityOwned',
  fields: [
    { label: 'Number', type: 'text', required: true },
    { label: 'Stands on', type: 'text', required: true },
  ],
});

/** A ready-made report, opened and sent from the form of Customize. */
export function togetherReport(
  before: readonly Json[],
  ready: string,
  filled: Readonly<Record<string, string>> = {},
): Json {
  const authored = booksAuthored(before as never);
  return sourceReportPatch(
    authored,
    JOURNALS,
    { ready },
    { chosen0: listOption(authored), ...filled },
  );
}
/** The answer that names the list, by the words a person reads on the form. */
function listOption(authored: Json): string {
  const found = [...sharedLineLists(authored)].find(([, { label }]) =>
    label.includes('“Number” stands on “Stands on”'),
  );
  if (!found) throw new Error(`${TOGETHER_LIST_CHOICE} offers no such list`);
  return found[0];
}
