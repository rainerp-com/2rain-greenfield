/**
 * The Tasks of a record's page, for any world: one container is the business of
 * who asks, so this file starts none.
 */
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  loadSurfaceComposition,
  renderCompositionActions,
  submitCompositionAction,
} from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { COMPANY, NS, type AgentWorld } from '../agent/agent-world.js';

const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

/** The record page's Tasks of one record, driven as a form post does; with
 * `line`, that row of the line table is the selected one. */
export function pageOf(
  world: Pick<AgentWorld, 'runtime' | 'read'>,
  type: string,
  recordId: string,
  line?: { readonly type: string; readonly recordId: string },
) {
  const pageId = `${NS}:surface.${type}_detail`;
  const scope = `${NS}:parameter.${type}_get_legal_entity_scope`;
  const datasetOf = (view: RequestRuntimeView) =>
    surfaceOf(view).composition!.children.find((child) =>
      child.query.targetId.endsWith(`:query.${line!.type}_list`),
    )!.datasetId;
  const urlOf = (view: RequestRuntimeView) =>
    `/?surface=${encodeURIComponent(pageId)}&record=${recordId}&${encodeURIComponent(scope)}=${COMPANY}${
      line
        ? `&dataset=${encodeURIComponent(datasetOf(view))}&${encodeURIComponent(`select:${datasetOf(view)}`)}=${line.recordId}`
        : ''
    }`;
  const {
    queryGateway,
    operationGateway,
    operationMediation,
    chargesSoFar,
    documents,
  } = world.runtime;
  const gateways = {
    queryGateway,
    operationGateway,
    operationMediation,
    chargesSoFar,
    documents,
  };
  let token = '';
  const surfaceOf = (view: RequestRuntimeView) =>
    readCompiledSurfaceManifest(view).surfaces.find(
      (s) => s.surfaceId === pageId,
    )!;
  return {
    /** The buttons and notices the page shows. */
    async actions() {
      return world.runtime.entry.run(manager, async (view) =>
        renderCompositionActions(
          surfaceOf(view),
          await loadSurfaceComposition(
            view,
            surfaceOf(view),
            await world.read(type, recordId),
            urlOf(view),
            COMPANY,
            gateways,
          ),
          view,
        ),
      );
    },
    async post(action: string, submission: Record<string, string> = {}) {
      const response = await world.runtime.entry.run(manager, (view) =>
        submitCompositionAction(
          view,
          surfaceOf(view),
          urlOf(view),
          {
            compositionAction: `${NS}:action.${line?.type ?? type}_${action}`,
            ...(token ? { taskToken: token } : {}),
            ...submission,
          },
          gateways,
          (html, _data, statusCode) => ({ html, statusCode }),
        ),
      );
      token =
        /name="taskToken" value="([^"]+)"/u.exec(response.html)?.[1] ?? token;
      return response.html;
    },
  };
}
