/**
 * SMART-LIST-1: lists over an engine's source as tests make and read them: made
 * from the ready-made design of the source, read as the page reads them, with
 * the page's own arguments, words and rights.
 */
import assert from 'node:assert/strict';

import {
  engineRowsWritten,
  sourceOfList,
  standsForRecord,
} from '../../apps/web/src/engine-list.js';
import {
  declaredListArguments,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
} from '../../apps/web/src/surface-contract.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import {
  OperationsAgentSession,
  type OperationsAgentSessionOptions,
} from '../../packages/operations-agent/src/session.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../packages/runtime/src/semantic-query-gateway.js';

type Json = Record<string, unknown>;

/** What a press on “Draft …” in Customize proposes for a source of the design. */
export const readyList =
  (sourceId: string, at = 0) =>
  (authored: Json) => {
    const found = customizationTargets(
      normalizeApplicationPackage(structuredClone(authored) as never) as never,
    ).lists.find(({ surfaceId }) => surfaceId === sourceId);
    const ready = found?.ofSource?.ready?.[at];
    assert.ok(ready, `Customize offers no ready list over ${sourceId}`);
    // A set holds two changes or more; one stands by itself, as the form sends it.
    return ready.patches.length === 1
      ? (ready.patches[0] as Json)
      : { kind: 'changeSet', patches: ready.patches };
  };

export interface ReadRow {
  readonly rowId: string;
  readonly entityId: string | undefined;
  readonly recordId: string | undefined;
  /** By column ID: as stored, and as the page writes it. */
  readonly values: Readonly<Record<string, unknown>>;
  readonly text: Readonly<Record<string, string | null>>;
}

/** One view of a list over a source, as this person reads it. */
export async function readSourceView(
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  view: RequestRuntimeView,
  surfaceId: string,
  viewLabel: string,
  company: string,
  pageSize = 100,
  /** The words somebody typed into its search. */
  typed = '',
) {
  const surface = readCompiledSurfaceManifest(view).surfaces.find(
    (one) => one.surfaceId === surfaceId,
  );
  assert.ok(surface?.list, `no list ${surfaceId}`);
  const binding = readCompiledSurfaceDataBinding(view, surface);
  const url = new URL('http://list.local/');
  const chosen = surface.list.views.find(({ label }) => label === viewLabel);
  assert.ok(chosen, `no view ${viewLabel}`);
  url.searchParams.set('view', chosen.viewId);
  if (typed) url.searchParams.set('q', typed);
  const list = { ...surface.list, pageSize };
  const { records, listCoverage } = await gateway.invoke(view as never, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: binding.query.queryId,
    arguments: declaredListArguments(list, readDeclaredListState(list, url), {
      mode: 'page',
      now: new Date(),
      // The count on every tab, as the page asks for them with its rows.
      viewCounts: list.views.map(({ viewId, conditions }) => ({
        viewId,
        filters: [],
        ...(conditions && { conditions }),
      })),
      queryId: binding.query.queryId,
      scopeArguments: {
        [binding.query.legalEntityScope!.operand.parameterId]: company,
      },
    }),
  });
  const source = sourceOfList(view, surface.list)!;
  return {
    total: listCoverage!.totalCount,
    partly: listCoverage!.partly === true,
    /** The parts that could not be read just now, by their IDs. */
    unread: listCoverage!.unread ?? [],
    notYet: listCoverage!.notYet ?? [],
    counts: (listCoverage!.viewCounts ?? []).map((one) => one.totalCount),
    reaches: listCoverage!.reaches,
    untold: listCoverage!.untold,
    /** What is no row here, as a sentence. */
    leftOut: listCoverage!.untold,
    totals: listCoverage!.totals ?? [],
    rows: engineRowsWritten(source.columns, records, listCoverage!.on).map(
      (record): ReadRow => {
        const of = standsForRecord(source, record);
        return {
          rowId: record.recordId,
          entityId: of?.entityId,
          recordId: of?.recordId,
          values: record.values,
          text: record.displayValues ?? {},
        };
      },
    ),
  };
}

/** BATCH-283 point 47: what the assistant is told when it reads a type's list,
 * as this person: by a Today card, or by a view. */
export const assistantReads = (
  runtime: OperationsAgentSessionOptions['runtime'],
  actor: string,
  company: string,
  queryId: string,
  ask: Record<string, string>,
  parts?: OperationsAgentSessionOptions['parts'],
) =>
  new OperationsAgentSession({
    ...(parts && { parts }),
    immediateEdits: [],
    runtime,
    personHeaders: { cookie: `northstar-demo-actor=${actor}` },
    companyId: company,
    approve: () => Promise.resolve(false),
  }).call('erp_query', { queryId, arguments: ask });
