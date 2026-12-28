/** MARK-SENT-1: what a page that has read documents is told of their sending. */
import type { DocumentSending } from '../../../packages/canonical-model/src/document-send.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/** What was recorded for documents the page has already read. */
export type DocumentSendGateway = (
  view: RequestRuntimeView,
  entityId: string,
  companies: readonly string[],
  recordIds: readonly string[],
) => Promise<ReadonlyMap<string, DocumentSending>>;

/** Said of a document taken over at cut-over that nobody marked here. */
export const CARRIED_IN_SENDING =
  'Taken over from your old system; sending is not recorded here';
