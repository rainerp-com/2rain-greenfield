// BATCH-249B: who may Dismiss another person's unfinished Task is decided by
// the general edit of the record's type -- every active update of that type,
// eligible for the person -- never by the first update in catalog order,
// which may be a narrow one (a notes-only edit).
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { mayEditRecord } from '../../apps/web/src/surface-composition.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';

type Row = Record<string, unknown> & {
  operationId: string;
  lifecycle: string;
  effect: { kind: string; entity?: { targetId: string } };
};

function shippedCatalog(): Record<string, unknown> & { operations: Row[] } {
  const release = readCompiledRelease('apps/web/release/app.compiled') as {
    applications: { artifacts: { canonicalBytesBase64: string }[] }[];
  };
  for (const artifact of release.applications.at(-1)!.artifacts) {
    const text = Buffer.from(artifact.canonicalBytesBase64, 'base64').toString(
      'utf8',
    );
    if (text.startsWith('{"kind":"operationCatalogPayload'))
      return JSON.parse(text) as Record<string, unknown> & {
        operations: Row[];
      };
  }
  throw new Error('no operation catalog in the shipped release');
}

const ITEM = 'northstar.app:entity.item';
const GENERAL = 'northstar.app:operation.item_update';
const NARROW = 'northstar.app:operation.item_update_notes_only';

/** The shipped catalog with a narrow item update listed before the general one. */
function withNarrowUpdateFirst() {
  const payload = shippedCatalog();
  const general = payload.operations.find((op) => op.operationId === GENERAL);
  assert.ok(general, 'the shipped release has no item update');
  assert.equal(general.effect.kind, 'updateRecordEffect');
  assert.equal(general.effect.entity?.targetId, ITEM);
  const narrow = { ...structuredClone(general), operationId: NARROW };
  return { ...payload, operations: [narrow, ...payload.operations] };
}

const view = (payload: unknown) =>
  ({
    projections: { operation: { payload } },
  }) as unknown as RequestRuntimeView;

/** A policy preview that admits exactly the `held` operations. */
function holding(...held: string[]) {
  const asked: string[][] = [];
  return {
    asked,
    gateways: {
      operationGateway: {
        async previewTaskEligibility(
          _view: unknown,
          operationIds: readonly string[],
        ) {
          asked.push([...operationIds]);
          return operationIds.length > 0 &&
            operationIds.every((id) => held.includes(id))
            ? ('eligible' as const)
            : ('ineligible' as const);
        },
      },
    } as never,
  };
}

test('holding only a narrow update listed first does not make a person an editor who may dismiss', async () => {
  const payload = withNarrowUpdateFirst();
  const narrowOnly = holding(NARROW);
  assert.equal(
    await mayEditRecord(view(payload), narrowOnly.gateways, ITEM, null),
    false,
    'the first update in catalog order was enough to dismiss',
  );
  assert.ok(narrowOnly.asked[0]!.includes(GENERAL));
  const general = holding(NARROW, GENERAL);
  assert.equal(
    await mayEditRecord(view(payload), general.gateways, ITEM, null),
    true,
  );
});

test('a record type with no active update, or a failing preview, answers no', async () => {
  const payload = shippedCatalog();
  const none = holding(GENERAL);
  assert.equal(
    await mayEditRecord(
      view({
        ...payload,
        operations: payload.operations.filter(
          (op) =>
            !(
              op.effect.kind === 'updateRecordEffect' &&
              op.effect.entity?.targetId === ITEM
            ),
        ),
      }),
      none.gateways,
      ITEM,
      null,
    ),
    false,
  );
  assert.deepEqual(none.asked, [], 'a preview was asked with no update');
  assert.equal(
    await mayEditRecord(
      view(payload),
      {
        operationGateway: {
          previewTaskEligibility: () => Promise.reject(new Error('down')),
        },
      } as never,
      ITEM,
      null,
    ),
    false,
  );
});
