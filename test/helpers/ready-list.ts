/**
 * SMART-LIST-1: “Ready to bill” as a company makes it, with one press on its
 * ready-made design in Customize, and as tests read it.
 */
import {
  READY,
  READY_SOURCE,
} from '../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../packages/runtime/src/semantic-query-gateway.js';
import { readSourceView, readyList } from './source-lists.js';

export const READY_LIST = 'northstar.app:surface.custom_ready_to_bill_list';
export const READY_VIEW = 'Still to bill';
export const readyToBillList = {
  name: 'The list “Ready to bill”',
  draft: readyList(READY_SOURCE),
};

/** Each row as the page writes it: record, customer, amount and note. */
export const readReadyRows = async (
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  company: string,
) => {
  const { rows, total, totals } = await readSourceView(
    gateway,
    view,
    READY_LIST,
    READY_VIEW,
    company,
  );
  return {
    total,
    totals,
    rows: rows.map(({ recordId, entityId, text }) => ({
      recordId,
      entityId,
      name: text[READY.title] ?? null,
      customer: text[READY.customer] ?? null,
      amount: text[READY.amount] ?? null,
      since: text[READY.since] ?? null,
      note: text[READY.note] ?? null,
    })),
  };
};
