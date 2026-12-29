/**
 * SOURCES-MORE-1: the design of the open-item fixture with the lists that took
 * the place of the old "Sent" column and its filter: the papers that were
 * issued, and "Sent" as a column a company chose on the list of one type.
 */
import {
  PAPERS_SOURCE,
  paperFigureId,
} from '../../packages/canonical-model/src/index.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import type { ComposedApplicationRuntime } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { applied } from './line-host-fixture.js';
import {
  applicationFromFixture,
  NOTE,
  openItemAuthored,
  type Authored,
  type OpenItemOptions,
} from './open-item-fixture.js';
import { readSourceView, readyList } from './source-lists.js';

const NS = 'northstar.app:';
export const PAPERS_LIST = `${NS}surface.custom_issued_papers_list`;
export const NOTE_SENT = paperFigureId(NOTE);
/** The view of the paper's own list with “Sent” as a chosen column. */
export const NOTES_WITH_SENDING = `${NS}list_view.custom_custom_fee_note_list_with_sending`;

export function issuedPapersApplication(
  options: OpenItemOptions = {},
  /** BUTTON-ACTS-2: what the company places on its pages. */
  place?: (authored: Authored) => void,
) {
  const fixture = openItemAuthored(options);
  const base = fixture.authored as Record<string, unknown>;
  const listed = applied(base, [
    readyList(PAPERS_SOURCE)(base) as unknown as CustomizationPatch,
    {
      kind: 'saveListView',
      surface: `${NS}surface.custom_fee_note_list`,
      label: 'With sending',
      columns: [`${NS}list_column.custom_fee_note_list_name`, NOTE_SENT],
      sort: [],
      filters: [],
    } as unknown as CustomizationPatch,
  ]);
  const authored = { ...listed, package: base.package } as Authored;
  place?.(authored);
  return applicationFromFixture({ ...fixture, authored });
}

/** The issued papers of one company that nobody marked as sent, by record. */
export const papersNotSent = async (
  runtime: Pick<ComposedApplicationRuntime, 'queryGateway'>,
  view: RequestRuntimeView,
  company: string,
): Promise<string[]> => {
  const { rows, total } = await readSourceView(
    runtime.queryGateway,
    view,
    PAPERS_LIST,
    'Issued, not sent',
    company,
  );
  if (total !== rows.length)
    throw new Error(`${String(total)} counted, ${String(rows.length)} read`);
  return rows.map(({ recordId }) => recordId!);
};
