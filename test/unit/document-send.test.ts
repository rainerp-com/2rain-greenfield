/** MARK-SENT-1: the derived actions, the design's own choice, and the words. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  readSendForm,
  sendReview,
  sentTexts,
  takeBack,
} from '../../apps/web/src/document-send.js';
import { documentSendPanel } from '../../apps/web/src/surface-runtime.js';
import {
  DocumentNotSentArguments,
  DocumentSentArguments,
  type DocumentSending,
} from '../../packages/canonical-model/src/document-send.js';
import {
  DOCUMENT_SENDING_OPERATION_READER,
  HELD_MONEY_ROLE,
  isHeldMoney,
  OPEN_ITEM_ISSUE_CAPABILITY,
} from '../../packages/canonical-model/src/open-item.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  documentSendOf,
  documentSendOperations,
} from '../../packages/runtime/src/document-send-operations.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredCapabilityOperationDefinition,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  compileOpenItems,
  CREDIT,
  NOTE,
  openItemAuthored,
  openItemCustomized,
  patches,
  RECEIPT,
  rolePatches,
} from '../helpers/open-item-fixture.js';
import { withoutLineNumbers } from '../helpers/without-line-numbers.js';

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
    // The shipped stock lines name lots and serials, a later reader (155).
    compileOpenItems(
      withoutLineNumbers(before.authored) as never,
      before.permissionBindings,
    ),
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
    sending: { sends: [], carriedIn: false },
    documentDay: null,
    may: { sent: true, notSent: true },
    path: '/?record=1',
    revision: 2,
    today: { day: '2026-06-04', own: true },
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
  assert.match(panel({ sending: null }), /cannot be shown now/u);
  const marked = { sends: [SEND], carriedIn: false };
  const sent = panel({ sending: marked });
  assert.match(sent, /Recorded by a person without a staff name on/u);
  assert.match(sent, /name="sendNo" value="1"/u);
  assert.match(sent, /by hand, to &lt;b&gt;Ann&lt;\/b&gt;\./u);
  assert.ok(!sent.includes('>Mark as sent</button>'));
  // BATCH-257: the customer's name is withheld from this person.
  const hidden = panel({
    sending: { sends: [{ ...SEND, sentTo: null }], carriedIn: false },
  });
  assert.match(hidden, /by hand, to \(not shown to you\)\./u);
  assert.match(hidden, /so you cannot take it back/u);
  assert.ok(!hidden.includes('<form'));
  const print = { href: '/?print=document', label: 'Print' };
  assert.match(panel({ print }), /href="\/\?print=document">Print<\/a>/u);
  const after = panel({ state: 'void', sending: marked });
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
  assert.deepEqual(sendReview(readSendForm(form)!, null).row, [
    '2026-06-03',
    'Post',
    'Ann',
  ]);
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

test('taking back names one send, in the words the person confirms', () => {
  const form = {
    sendAction: 'review',
    sendKind: 'notSent',
    expectedRevision: '2',
    reason: 'Wrong address',
  };
  assert.equal(readSendForm(form), null);
  const read = readSendForm({ ...form, sendNo: '1' })!;
  assert.equal(takeBack(read, { ...SEND, sendNo: 2 }), null);
  const undo = takeBack(read, SEND)!;
  assert.deepEqual(sendReview(undo, SEND).row, [
    'Sent by hand on 2026-06-03 to <b>Ann</b>, recorded by a person without a staff name',
    'Wrong address',
  ]);
  assert.ok(DocumentNotSentArguments.safeParse(undo.arguments).success);
  // The confirmation carries the same input, byte for byte.
  const { sendNo, ...said } = undo.arguments;
  assert.deepEqual(
    readSendForm({
      ...form,
      ...(said as Record<string, string>),
      sendNo: String(sendNo),
      sendAction: 'confirm',
      confirmationGrant: 'x',
    })?.arguments,
    undo.arguments,
  );
});

test('hidden characters are refused; joiners inside a name are not', () => {
  const says = (sentTo: string) =>
    DocumentSentArguments.safeParse({
      sentOn: '2026-06-03',
      way: 'email',
      sentTo,
    }).success;
  for (const hidden of [
    '\u200b',
    '\u2060',
    '\u00ad',
    '\ufeff',
    '\u3164',
    '\u{e0041}',
    '\u202e',
    '\u0007',
  ]) {
    assert.ok(!says(hidden), 'alone: ' + JSON.stringify(hidden));
    assert.ok(!says(`A${hidden}B`), 'inside: ' + JSON.stringify(hidden));
  }
  assert.ok(!says('\u200d\u200c'));
  assert.ok(says('\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645'));
  assert.ok(says('Zoë & Söhne 👩\u200d🔧'));
});

test('a document taken over is not called unsent, on the page and in the list', () => {
  const carried = { sends: [], carriedIn: true };
  const page = panel({ sending: carried });
  assert.match(
    page,
    /Taken over from your old system; sending is not recorded here\./u,
  );
  assert.ok(!page.includes('Not sent yet'));
  assert.match(page, />Mark as sent<\/button>/u);
  const { bindings, authored } = openItemCustomized();
  const { documentSend } = documentSendOf(
    catalog(compileOpenItems(authored, bindings)).operations,
    NOTE,
  )!;
  const record = (recordId: string) =>
    ({
      recordId,
      values: { [documentSend.stateFieldId]: documentSend.states.issued[0] },
    }) as never;
  assert.deepEqual(
    sentTexts(
      documentSend,
      [record('a'), record('b'), record('c')],
      new Map<string, DocumentSending>([
        ['a', carried],
        ['b', { sends: [SEND], carriedIn: true }],
      ]),
    ),
    {
      a: 'Taken over from your old system; sending is not recorded here',
      b: '2026-06-03, by hand',
      c: 'Not sent yet',
    },
  );
});

test('a day is offered only when it is the company’s own, and never one before the document', () => {
  const own = panel({ documentDay: '2026-06-01' });
  assert.match(own, /value="2026-06-04" max="2026-06-04" min="2026-06-01"/u);
  assert.ok(!own.includes('data-no-calendar'));
  const none = panel({ today: { day: '2026-06-05', own: false } });
  assert.match(none, /name="sentOn" required/u);
  assert.match(none, /By UTC it is 2026-06-05 now/u);
});

test('money held for a record is not sent to anybody unless the design says so', () => {
  const issue = catalog(
    compileOpenItems(
      openItemAuthored({ posting: true }).authored,
      openItemAuthored({ posting: true }).bindings,
    ),
  ).operations.find(
    (op) =>
      'openItem' in op &&
      op.openItem?.bindingVersion === 'openItem.issue/v2' &&
      op.openItem.item.entityId === RECEIPT,
  )! as RegisteredCapabilityOperationDefinition;
  const { openItem } = issue;
  assert.ok(openItem?.bindingVersion === 'openItem.issue/v2');
  const held = {
    ...openItem.item,
    posting: {
      ...openItem.item.posting!,
      counterRole: {
        ...openItem.item.posting!.counterRole!,
        allowedRoleIds: [HELD_MONEY_ROLE],
        defaultRoleId: HELD_MONEY_ROLE,
      },
    },
  };
  assert.ok(!isHeldMoney(openItem.item));
  assert.ok(isHeldMoney(held));
  const offered = (item: typeof held) =>
    documentSendOperations([{ ...issue, openItem: { ...openItem, item } }])
      .length;
  assert.equal(offered(openItem.item as typeof held), 2);
  assert.equal(offered(held), 0);
  assert.equal(offered({ ...held, sending: 'marked' }), 2);
});
