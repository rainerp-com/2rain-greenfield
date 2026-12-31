/**
 * SEND-MAIL-1 in Customize: what "Send by email" writes, what it refuses and
 * in which words, that a design without it keeps its bytes, that an older
 * runtime is refused, whose permission the action has, and that the form and
 * the scripted AI drafter propose the same change.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  bindDocumentEmails,
  canonicalize,
  DOCUMENT_EMAIL_OPERATION_READER,
  documentEmailBindings,
  DocumentEmailArguments,
  emailNamesIn,
  fillEmailNames,
  isEmailAddress,
  normalizeApplicationPackage,
  postingOperationReaderFloors,
} from '../../packages/canonical-model/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { documentEmailKind } from '../../packages/customization/src/change-kinds/index.js';
import { documentEmailChangeSentences } from '../../packages/customization/src/document-email-offers.js';
import { documentEmailOf } from '../../packages/runtime/src/document-email-operations.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { BUILD_CASES, dueDraftProblem } from '../agent/build-eval-cases.js';
import { projectionPayload } from '../compiler/helpers.js';
import {
  EMAIL,
  quoteEmail,
  quoteTypes,
} from '../helpers/document-email-changes.js';
import {
  ACCOUNT_EMAIL,
  creditEmail,
  emailTypes,
  noteEmail,
} from '../helpers/document-email-fixture.js';
import {
  compileOpenItems,
  ISSUE_NOTE,
  NOTE,
  note,
  openItemCustomized,
  RECEIPT,
} from '../helpers/open-item-fixture.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const apply = (chain: readonly unknown[], over: Json = base) =>
  customization.applyCustomizationPatches(
    structuredClone(over),
    chain.map((input) => {
      const parsed = customization.parseCustomizationPatch(input);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
      return (parsed as { patch: customization.CustomizationPatch }).patch;
    }),
  );
const plain = openItemCustomized(emailTypes());
const live = openItemCustomized([
  ...emailTypes(),
  noteEmail(),
  creditEmail(),
  quoteEmail(),
]);
const refusal = (member: Json, over: Json = plain.authored): string | null => {
  const applied = apply([member], over);
  if (applied.status === 'applied') return null;
  const { code, message } = applied as unknown as Record<string, string>;
  assert.equal(code, 'CUSTOMIZE_DOCUMENT_EMAIL_INVALID');
  return message!;
};
const compiled = ({ authored, bindings }: typeof live) => {
  const result = compileOpenItems(authored, bindings);
  assert.ok(
    result.status === 'compiled',
    JSON.stringify(result.status === 'compiled' ? '' : result.diagnostics),
  );
  return result;
};

test('it writes one block and gives nobody a permission', () => {
  for (const key of Object.keys(live.authored))
    if (key !== 'documentEmails')
      assert.equal(
        canonicalize(live.authored[key] as never),
        canonicalize(plain.authored[key] as never),
        key,
      );
  assert.deepEqual(live.bindings, plain.bindings);
  assert.equal((live.authored.documentEmails as Json[]).length, 3);
});

test('a design without it keeps its bytes and its reader', () => {
  const off = [NOTE, live.authored.documentEmails[1].entityId, EMAIL.quote].map(
    (entity) => ({ kind: 'declareDocumentEmail', entity, remove: 'yes' }),
  );
  const taken = apply(off, live.authored);
  assert.equal(taken.status, 'applied', JSON.stringify(taken));
  const authored = (taken as { authored: Json }).authored;
  assert.ok(!('documentEmails' in authored), 'an empty list was left behind');
  assert.equal(
    compiled({ ...plain, authored: authored as never }).releaseRoot,
    compiled(plain).releaseRoot,
    'taking it off does not give back the release of an app without it',
  );
  assert.ok(
    !postingOperationReaderFloors(plain.authored).includes(
      DOCUMENT_EMAIL_OPERATION_READER,
    ),
  );
  assert.ok(!('documentEmails' in normalizeApplicationPackage(base as never)));
});

test('a design with it asks for a runtime that knows it, and only its catalog says so', () => {
  assert.deepEqual(postingOperationReaderFloors(live.authored), [
    DOCUMENT_EMAIL_OPERATION_READER,
  ]);
  const payloads = (release: ReturnType<typeof compiled>) =>
    new Map(
      release.bundle.releaseManifest.projections.map((p) => [
        String(p.familyId),
        p.artifactRoot,
      ]),
    );
  const [with_, without] = [
    payloads(compiled(live)),
    payloads(compiled(plain)),
  ];
  // No screen, query, stored column or permission of the design differs.
  assert.deepEqual(
    [...with_]
      .filter(([key, root]) => without.get(key) !== root)
      .map(([key]) => key.split('.').at(-1)),
    ['agent-discovery', 'operation-catalog', 'storage-transition'],
  );
  const family = PROJECTION_FAMILY_IDS.operationCatalog;
  const { documentEmails, ...rest } = projectionPayload<Json>(
    compiled(live),
    family,
  );
  assert.equal((documentEmails as Json[]).length, 3);
  assert.equal(
    canonicalize(rest as never),
    canonicalize(projectionPayload(compiled(plain), family)),
  );
});

test('the action carries the permission of the Issue, or of the action that makes it final', () => {
  const payload = projectionPayload(
    compiled(live),
    PROJECTION_FAMILY_IDS.operationCatalog,
  );
  const operations = parsePinnedOperationCatalog(payload);
  const by = (id: string) => operations.find((o) => o.operationId === id)!;
  for (const [entity, gate] of [
    [NOTE, ISSUE_NOTE],
    [EMAIL.quote, EMAIL.quoteFinal],
  ] as const) {
    const send = documentEmailOf(operations, entity)!;
    assert.equal(send.operationId, `${gate}.send_email`);
    assert.equal(send.permissionId, by(gate).permissionId);
    assert.equal(send.confirmation, 'humanRequired');
    assert.deepEqual(send.excludedRoleKeys, by(gate).excludedRoleKeys);
  }
  assert.equal(documentEmailOf(operations, RECEIPT), null);
  const [, , quote] = [...documentEmailBindings(payload)].sort((a, b) =>
    a.entityId.localeCompare(b.entityId),
  );
  assert.equal(quote!.issued, false);
  assert.deepEqual(quote!.stateIds, [EMAIL.quoteState('offered')]);
});

test('what does not hold together is refused in words', () => {
  for (const [over, words] of [
    [{ template: undefined }, /Choose the PDF/u],
    [
      { template: EMAIL.quoteTemplate },
      /PDF layout of Fee note that is in use/u,
    ],
    [{ address: note('name') }, /never of the document/u],
    [{ customer: EMAIL.quoteClient }, /link from Fee note to the customer/u],
    [
      {
        finalAction: ISSUE_NOTE,
        stages: ['northstar.app:state.custom_fee_note_draft'],
      },
      /has its own Issue/u,
    ],
    [{ subject: 'Fee note {password}' }, /not \{password\}/u],
    [{ words: 'Due {due}' }, /does not say the date it is due/u],
  ] as const)
    assert.match(String(refusal(noteEmail(over))), words);
  for (const [over, words] of [
    [{ finalAction: undefined, stages: undefined }, /has no Issue/u],
    [{ stages: [EMAIL.quoteState('draft')] }, /a new one and a cancelled one/u],
    [{ stages: [] }, /Choose both the action/u],
    [{ finalAction: ISSUE_NOTE }, /action of Quote that makes it final/u],
  ] as const)
    assert.match(String(refusal(quoteEmail(over))), words);
  assert.match(
    String(refusal(quoteEmail({ entity: 'northstar.app:entity.sales_order' }))),
    /record type you built/u,
  );
  const hidden = customization.parseCustomizationPatch(
    noteEmail({ subject: 'Fee note\r\nBcc: x@example.test' }),
  );
  assert.equal(hidden.status, 'invalid', 'a subject may bring a header');
});

test('a PDF layout that is taken away takes the sending with it, in words', () => {
  const retired = structuredClone(live.authored);
  retired.documentTemplatePointers.find(
    (p: Json) => p.templateId === EMAIL.quoteTemplate,
  ).activeRevisionId = null;
  const result = compileOpenItems(retired, live.bindings);
  assert.equal(result.status, 'failed');
  assert.match(JSON.stringify(result), /PDF layout of Quote that is in use/u);
});

test('the approver reads what leaves the company, to whom, and who may send', () => {
  const words = documentEmailChangeSentences(
    plain.authored,
    live.authored,
  ).join('\n');
  assert.match(
    words,
    /Adds “Send by email” on Fee note: the PDF “Fee note PDF” leaves the company/u,
  );
  assert.match(words, /The address comes from “Email” of the Account/u);
  assert.match(
    words,
    /Whoever may issue it may send it, while it is Open or Partially settled or Settled/u,
  );
  assert.match(
    words,
    /Whoever may do “Offer” may send it, while it is Offered/u,
  );
  assert.match(words, /Nothing is sent without that yes/u);
  assert.match(
    documentEmailChangeSentences(live.authored, plain.authored).join('\n'),
    /Takes “Send by email” off Quote/u,
  );
  assert.deepEqual(
    documentEmailChangeSentences(live.authored, live.authored),
    [],
  );
});

test('one address, one subject line, and values that are not read as names', () => {
  for (const good of ['a@b.co', "o'neil+bills@mail.example-shop.test"])
    assert.ok(isEmailAddress(good), good);
  for (const bad of [
    'a@b',
    'a b@c.test',
    'a@b.test,c@d.test',
    'a@b.test;c@d.test',
    'Ann <a@b.test>',
    'a@b.test\nBcc: c@d.test',
    'a@b.test ',
    '"a b"@c.test',
    'a..b@c.test',
    '@c.test',
    `${'a'.repeat(200)}@c.test`,
  ])
    assert.ok(!isEmailAddress(bad), `accepted as one address: ${bad}`);
  const said = {
    to: 'a@b.test',
    toFieldId: ACCOUNT_EMAIL,
    subject: 'Fee note',
    words: 'Hello\n\nBye',
    versionId: '74000000-0000-4000-8000-000000000001',
    digest: 'a'.repeat(64),
    earlier: 0,
    earlierGone: 0,
    standingSend: 0,
    reminder: null,
    owed: null,
    sender: 'noMailService',
  };
  assert.ok(DocumentEmailArguments.safeParse(said).success);
  for (const over of [
    { subject: 'a\nb' },
    { subject: 'a\u202eb' },
    { words: 'a\u200bb' },
    { words: 'a\rb' },
    { words: ' \n' },
    { bcc: 'c@d.test' },
  ])
    assert.ok(
      !DocumentEmailArguments.safeParse({ ...said, ...over }).success,
      JSON.stringify(over),
    );
  // A customer called "{total}" stays that, and brings nothing else in.
  assert.equal(
    fillEmailNames('Hello {customer}: {total}', {
      customer: '{total}',
      total: '40.00',
    }),
    'Hello {total}: 40.00',
  );
  assert.deepEqual(emailNamesIn('{due} {x}'), {
    names: ['due'],
    unknown: ['x'],
  });
});

test('the builder form and the AI drafter propose the same change', async () => {
  const applied = apply([{ kind: 'changeSet', patches: quoteTypes() }]);
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      (applied as { authored: Json }).authored as never,
    ) as never,
  );
  const offers = customization.changeKindOffers(documentEmailKind, targets);
  assert.equal(
    offers.length,
    1,
    'a type without a PDF or a customer is offered',
  );
  const member = quoteEmail();
  const input = customization.changeKindFormInput(
    documentEmailKind,
    offers[0],
    {
      template: member.template,
      customer: member.customer,
      address: member.address,
      finalAction: member.finalAction,
      [`stages:${EMAIL.quoteState('offered')}`]: 'yes',
      subject: member.subject,
      words: member.words.replaceAll('\n', '\r\n'),
      remove: '',
    },
  );
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(
    documentEmailKind,
    input,
    targets,
  );
  const scored = BUILD_CASES.find((c) => c.id === 'EM01')!;
  let step = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareDocumentEmail'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: 'scripted',
    next() {
      const answer = answers[step++];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    scored.request,
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
  assert.ok(scored.expect.outcome === 'documentEmail');
  assert.equal(dueDraftProblem(scored.expect, result.patch), null);
  assert.notEqual(
    dueDraftProblem(scored.expect, { ...member, address: undefined }),
    null,
  );
});

test('the resolved entry names what the database reads', () => {
  const [entry] = bindDocumentEmails(live.authored).filter(
    (e) => e.entityId === NOTE,
  );
  assert.deepEqual(entry!.names, {
    number: note('number'),
    total: note('total'),
    owed: note('balance'),
  });
  assert.equal(entry!.currencyFieldId, note('currency'));
  assert.equal(entry!.issued, true);
});

test('no product code can choose another sender than the one that sends nothing, or a mailbox that is closed', () => {
  const sources = globSync('{apps,packages}/*/src/**/*.ts').map(
    (file) => [file, readFileSync(file, 'utf8')] as const,
  );
  const found = (pattern: RegExp) =>
    sources.flatMap(([file, text]) =>
      [...text.matchAll(pattern)].map(
        ([, what]) => `${file.replaceAll('\\', '/')}: ${what!.trim()}`,
      ),
    );
  // The one sender there is, and it answers "not sent" whatever it gets.
  assert.deepEqual(found(/(\w+): MailSender = /gu), [
    'packages/runtime/src/mail-sender.ts: NO_MAIL_SERVICE',
  ]);
  assert.deepEqual(found(/(implements MailSender|as MailSender)/gu), []);
  // MAIL-1: a mail server's own yes, which needs a dialler that no product code
  // has, and Outlook's, which needs an app at Microsoft that none brings
  // (`connector-egress-sites.test.ts`, both).
  assert.deepEqual(found(/(?<!readonly )outcome: ('sent')/gu).sort(), [
    "packages/postgres-provider/src/mail-outlook.ts: 'sent'",
    "packages/postgres-provider/src/mail-server-transport.ts: 'sent'",
  ]);
  assert.deepEqual(found(/registerMailOutboxWork\(\s*([^)\n]*)/gu), [
    'packages/postgres-provider/src/mail-outbox-work.ts: options: MailOutboxOptions',
  ]);
  // Each place that names a sender names that one, in code.
  assert.deepEqual(
    found(/registerDocumentEmailWork\(\s*([^)\n]*)/gu)
      .filter((at) => !at.startsWith('packages/postgres-provider/'))
      .sort(),
    [
      'apps/api/src/composition-root.ts: NO_MAIL_SERVICE',
      'apps/api/src/staff-sweeps.ts: NO_MAIL_SERVICE',
    ],
  );
  // Before the yes the page asks how the company sends, and is told that nothing
  // leaves: with a mailbox and without one.
  assert.deepEqual(found(/\bsender: ([A-Z_]{4,}|\w+\()/gu), []);
  assert.deepEqual(found(/\bnothingLeaves: ([A-Z_]{4,}|null),/gu), [
    'packages/postgres-provider/src/document-email.ts: MAIL_IS_CLOSED',
  ]);
});
