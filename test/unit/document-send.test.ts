/** MARK-SENT-1: the derived actions, the design's own choice, and the words. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { readSendForm } from '../../apps/web/src/document-send.js';
import { documentSendPanel } from '../../apps/web/src/surface-runtime.js';
import {
  DOCUMENT_SENDING_OPERATION_READER,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../packages/canonical-model/src/open-item.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { documentSendOf } from '../../packages/runtime/src/document-send-operations.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  compileOpenItems,
  CREDIT,
  NOTE,
  openItemCustomized,
  patches,
  RECEIPT,
  rolePatches,
} from '../helpers/open-item-fixture.js';

type Compiled = ReturnType<typeof compileOpenItems>;
function catalog(compiled: Compiled) {
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(compiled.status === 'failed' && compiled.diagnostics),
  );
  const payload = compiled.bundle.artifacts
    .map(
      ({ canonicalBytes }) =>
        JSON.parse(Buffer.from(canonicalBytes).toString('utf8')) as unknown,
    )
    .find(
      (value) =>
        (value as { kind?: string }).kind === 'operationCatalogPayload',
    );
  const rung = compiled.bundle.releaseManifest.projections.find(
    (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
  )!.requiredRuntimeCapability.minimumVersion;
  return { payload, rung, operations: parsePinnedOperationCatalog(payload) };
}
/** The fee note's declaration with these keys changed, applied as a design. */
function designed(change: Record<string, unknown>) {
  const [declared] = rolePatches as readonly { entity: string }[];
  const before = customization.applyCustomizationPatches(
    JSON.parse(
      readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
    ) as Record<string, unknown>,
    [...patches, { ...declared, ...change }].map((patch) =>
      customization.CustomizationPatchSchema.parse(patch),
    ),
  );
  assert.ok(before.status === 'applied', JSON.stringify(before));
  return catalog(
    compileOpenItems(before.authored as never, before.permissionBindings),
  );
}

test('every customer document that is issued has both actions under its own Issue’s right', () => {
  const { bindings, authored } = openItemCustomized();
  const { payload, operations } = catalog(compileOpenItems(authored, bindings));
  for (const entity of [NOTE, RECEIPT, CREDIT]) {
    const sent = documentSendOf(operations, entity)!;
    const undo = documentSendOf(operations, entity, 'notSent')!;
    const issue = operations.find(
      (op) => op.operationId === sent.documentSend.issueOperationId,
    )!;
    assert.equal(
      issue.effect.kind === 'registeredCapabilityEffect' &&
        issue.effect.capability.targetId,
      OPEN_ITEM_ISSUE_CAPABILITY,
    );
    for (const op of [sent, undo]) {
      assert.equal(op.permissionId, issue.permissionId);
      assert.equal(op.readBackQueryId, issue.readBackQueryId);
      assert.equal(op.confirmation, 'humanRequired');
    }
  }
  assert.ok(!JSON.stringify(payload).includes('mark_sent'));
});

test('a design may leave it out, or give it to a supplier document; silence changes no byte', () => {
  const plain = designed({});
  assert.ok(documentSendOf(plain.operations, NOTE));
  assert.ok(!JSON.stringify(plain.payload).includes('sending'));
  assert.ok(plain.rung < DOCUMENT_SENDING_OPERATION_READER);
  const left = designed({ sending: 'notMarked' });
  assert.equal(documentSendOf(left.operations, NOTE), null);
  assert.equal(left.rung, DOCUMENT_SENDING_OPERATION_READER);
  const payable = { direction: 'payable' };
  assert.equal(documentSendOf(designed(payable).operations, NOTE), null);
  assert.ok(
    documentSendOf(
      designed({ ...payable, sending: 'marked' }).operations,
      NOTE,
    ),
  );
});

const SEND = {
  sendNo: 1,
  sentOn: '2026-06-03',
  way: 'byHand',
  sentTo: '<b>Ann</b>',
  recordedBy: null,
  recordedOn: '2026-06-04',
  withdrawn: null,
} as const;
const panel = (over: Partial<Parameters<typeof documentSendPanel>[0]>) =>
  documentSendPanel({
    state: 'issued',
    sends: [],
    may: { sent: true, notSent: true },
    path: '/?record=1',
    revision: 2,
    today: '2026-06-04',
    print: null,
    ...over,
  });

test('the page says what is known, offers only what is allowed, and escapes names', () => {
  assert.equal(panel({ state: 'draft' }), '');
  assert.equal(panel({ state: 'void' }), '');
  assert.match(panel({}), /Not sent yet\..*<form/u);
  const reader = panel({ may: { sent: false, notSent: false } });
  assert.match(reader, /Not sent yet/u);
  assert.ok(!reader.includes('<form'));
  assert.match(panel({ sends: null }), /cannot be shown now/u);
  const sent = panel({ sends: [SEND] });
  assert.match(sent, /by hand, to &lt;b&gt;Ann&lt;\/b&gt;\./u);
  assert.ok(!sent.includes('>Mark as sent</button>'));
  const print = { href: '/?print=document', label: 'Print' };
  assert.match(panel({ print }), /href="\/\?print=document">Print<\/a>/u);
  const after = panel({ state: 'void', sends: [SEND] });
  assert.match(after, /voided after it was sent/u);
  assert.match(after, /Sent on 2026-06-03/u);
});

test('a form names exactly what it may, and nothing else', () => {
  const form = {
    sendAction: 'review',
    sendKind: 'sent',
    expectedRevision: '2',
    sentOn: '2026-06-03',
    way: 'post',
    sentTo: ' Ann ',
  };
  assert.deepEqual(readSendForm(form)?.row, ['2026-06-03', 'Post', 'Ann']);
  for (const wrong of [
    { ...form, way: 'pigeon' },
    { ...form, sentTo: '' },
    { ...form, expectedRevision: '0' },
    { ...form, confirmationGrant: 'x' },
    { ...form, recordedBy: 'x' },
    { ...form, sendKind: 'notSent' },
  ])
    assert.equal(readSendForm(wrong), null);
});
