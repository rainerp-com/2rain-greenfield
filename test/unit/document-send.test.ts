/** MARK-SENT-1: the derived actions, the design's own choice, and the words. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { sentTexts } from '../../apps/web/src/document-send.js';
import { documentSendPanel } from '../../apps/web/src/surface-runtime.js';
import {
  DocumentNotSentArguments,
  DocumentSentArguments,
  type DocumentSend,
  type DocumentSending,
} from '../../packages/canonical-model/src/document-send.js';
import { documentMarkEngine } from '../../packages/postgres-provider/src/document-mark-action.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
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
  openItemApplication,
  openItemAuthored,
  openItemCustomized,
  patches,
  RECEIPT,
  rolePatches,
} from '../helpers/open-item-fixture.js';
import { pinnedViewOf } from '../helpers/read-right-fixture.js';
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
    may: { sent: true, notSent: true },
    print: null,
    ...over,
  });

test('the page says what is known, offers only what is allowed, and escapes names', () => {
  assert.equal(panel({ state: 'draft' }), '');
  assert.equal(panel({ state: 'void' }), '');
  assert.match(panel({}), /Not sent yet\..*“Mark as sent”/u);
  const reader = panel({ may: { sent: false, notSent: false } });
  assert.match(reader, /Not sent yet/u);
  assert.ok(!reader.includes('<form'));
  assert.match(panel({ sending: null }), /cannot be shown now/u);
  const marked = { sends: [SEND], carriedIn: false };
  const sent = panel({ sending: marked });
  assert.match(sent, /Recorded by a person without a staff name on/u);
  assert.match(sent, /by hand, to &lt;b&gt;Ann&lt;\/b&gt;\./u);
  // BUTTON-ACTS-2: the panel tells, a button of the company does.
  assert.ok(!sent.includes('<form') && !panel({}).includes('<form'));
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

const RECORD = '00000000-0000-4000-8000-000000000001';
const FIRM = '00000000-0000-4000-8000-000000000002';
let issuedNote: RequestRuntimeView | undefined;
/** The engine over a compiled fee note, whose reads are said here. */
function marking(
  act: 'markSent' | 'takeBackSent',
  over: {
    readonly state?: 'draft' | 'open' | 'void';
    readonly day?: string;
    readonly today?: string | null;
    readonly sends?: readonly DocumentSend[];
  } = {},
) {
  const view = (issuedNote ??= pinnedViewOf({
    applications: [openItemApplication({ posting: true }).application],
  }));
  const { documentSend } = documentSendOf(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    NOTE,
  )!;
  const { states } = documentSend;
  const record = {
    recordId: RECORD,
    entityId: NOTE,
    revision: 4,
    archived: false,
    values: {
      [documentSend.stateFieldId]:
        over.state === 'draft' || over.state === 'void'
          ? states[over.state]
          : states.issued[0],
      ...(over.day && { [documentSend.documentDateFieldId!]: over.day }),
    },
  };
  const calls: unknown[] = [];
  const engine = documentMarkEngine(act, {
    operationGateway: {
      previewTaskEligibility: () => Promise.resolve('eligible'),
      invoke: (_view: unknown, request: unknown) => {
        calls.push(request);
        return Promise.resolve({ outcome: 'succeeded' });
      },
    } as never,
    mediation: {
      issueOrdinaryGrant: (_view: unknown, _id: string, input: unknown) =>
        `grant ${JSON.stringify(input)}`,
      issueInvocation: () => ({}),
    } as never,
    queryGateway: {
      invoke: () => Promise.resolve({ outcome: 'exact', records: [record] }),
    } as never,
    receipts: () => Promise.resolve(false),
    sends: () =>
      Promise.resolve(
        new Map([[RECORD, { sends: over.sends ?? [], carriedIn: false }]]),
      ),
    companyCivilDays: () =>
      over.today === null
        ? Promise.reject(new Error('no calendar'))
        : Promise.resolve(
            new Map([[0, { day: over.today ?? '2026-06-04' }]]) as never,
          ),
  });
  const thing = {
    entityId: NOTE,
    company: FIRM,
    recordId: RECORD,
    rowId: null,
  };
  const read = async (answers: Record<string, string> | null) =>
    engine.read(view, thing, answers ?? {}, {
      filled: answers !== null,
      search: {},
      proof: null,
    } as never);
  return { read, calls };
}
const SAID = { sentOn: '2026-06-03', way: 'post', sentTo: ' Ann ' };

test('a yes names exactly what was typed, and nothing else goes through', async () => {
  const { read, calls } = marking('markSent');
  const seen = await read(SAID);
  assert.ok(seen.kind === 'review', JSON.stringify(seen));
  assert.match(
    JSON.stringify(seen.parts),
    /2026-06-03, by post, to Ann".*The app sends nothing itself/u,
  );
  const done = await seen.run({
    proof: await seen.proof!(),
    requestKey: RECORD,
  } as never);
  assert.equal(done.kind, 'done');
  assert.deepEqual((calls[0] as { input: unknown }).input, {
    recordId: RECORD,
    expectedRevision: 4,
    arguments: { sentOn: '2026-06-03', way: 'post', sentTo: 'Ann' },
  });
  // Without the yes that belongs to it, nothing is asked of the write.
  assert.equal(
    (await seen.run({ proof: null, requestKey: RECORD } as never)).kind,
    'refused',
  );
  assert.equal(calls.length, 1);
  for (const wrong of [
    { ...SAID, way: 'pigeon' },
    { ...SAID, sentTo: '' },
    { ...SAID, sentTo: 'A\u202eB' },
    { ...SAID, sentOn: '2026-02-31' },
  ]) {
    const asked = await read(wrong);
    assert.ok(asked.kind === 'ask' && asked.problem, JSON.stringify(wrong));
  }
  for (const [state, why] of [
    ['draft', /still a draft/u],
    ['void', /was voided/u],
  ] as const) {
    const refused = await marking('markSent', { state }).read(SAID);
    assert.ok(refused.kind === 'refused');
    assert.match(refused.sentence!, why);
  }
  const twice = await marking('markSent', { sends: [SEND] }).read(SAID);
  assert.ok(twice.kind === 'refused');
  assert.match(twice.sentence!, /already marked as sent/u);
});

test('taking back names one send, in the words the person confirms', async () => {
  const { read, calls } = marking('takeBackSent', { sends: [SEND] });
  const first = await read(null);
  assert.ok(first.kind === 'ask', JSON.stringify(first));
  assert.ok(
    JSON.stringify(first.parts).includes(
      'Sent by hand on 2026-06-03 to <b>Ann</b>, recorded by a person without a staff name',
    ),
  );
  const seen = await read({ reason: 'Wrong address' });
  assert.ok(seen.kind === 'review', JSON.stringify(seen));
  assert.match(JSON.stringify(seen.parts), /Wrong address/u);
  await seen.run({ proof: await seen.proof!(), requestKey: RECORD } as never);
  const { arguments: said } = (
    calls[0] as { input: { arguments: Record<string, unknown> } }
  ).input;
  assert.equal(said.sendNo, 1);
  assert.equal(said.sentTo, SEND.sentTo);
  assert.ok(DocumentNotSentArguments.safeParse(said).success);
  // Another send stands by now: what was agreed to is another thing.
  const other = await marking('takeBackSent', {
    sends: [{ ...SEND, sendNo: 2 }],
  }).read({ reason: 'Wrong address' });
  assert.ok(other.kind === 'review');
  assert.notDeepEqual(other.agreed, seen.agreed);
  // To whom it went is not theirs to see: nothing of it is told.
  const hidden = await marking('takeBackSent', {
    sends: [{ ...SEND, sentTo: null }],
  }).read({ reason: 'Wrong address' });
  assert.ok(hidden.kind === 'refused');
  assert.match(hidden.sentence!, /so you cannot take it back/u);
  assert.ok(!JSON.stringify(hidden).includes('Ann'));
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
  assert.match(page, /record that with “Mark as sent”/u);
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

test('a day is offered only when it is the company’s own, and never one before the document', async () => {
  const own = marking('markSent', { day: '2026-06-01' });
  const first = await own.read(null);
  assert.ok(first.kind === 'ask', JSON.stringify(first));
  assert.equal(first.starts!.sentOn, '2026-06-04');
  assert.ok(!JSON.stringify(first.hints).includes('By UTC'));
  for (const [sentOn, why] of [
    ['2026-05-31', /before the document’s own date/u],
    ['2026-06-05', /later than today/u],
  ] as const) {
    const refused = await own.read({ ...SAID, sentOn });
    assert.ok(refused.kind === 'ask');
    assert.match(refused.problem!, why);
  }
  const none = await marking('markSent', { today: null }).read(null);
  assert.ok(none.kind === 'ask');
  assert.equal(none.starts!.sentOn, undefined);
  assert.match(
    JSON.stringify(none.hints),
    new RegExp(
      `By UTC it is ${new Date().toISOString().slice(0, 10)} now`,
      'u',
    ),
  );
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
