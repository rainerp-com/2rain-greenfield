/**
 * LINK-DAYS-1 without a database: which links may last for days, what the
 * approver reads, which reader a release asks for, and what the approver of
 * any change reads about open links.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { CustomerLinkDefinitionSchema } from '../../packages/canonical-model/src/document-template-schema.js';
import {
  CUSTOMER_LINK_DAYS_SURFACE_READER,
  CUSTOMER_LINK_READ_SURFACE_READER,
  customerLinkLifeRefusal,
  READ_DAYS_REFUSAL,
  READ_DAYS_SHORT_REFUSAL,
  customerLinksEndSentence,
  LINK_DAYS_REFUSAL,
} from '../../packages/canonical-model/src/documents.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/normalize.js';
import { SURFACE_READER_MAXIMUM } from '../../packages/canonical-model/src/reader-rungs.js';
import { compileDocuments } from '../../packages/compiler/src/documents.js';
import { applyCustomizationPatches } from '../../packages/customization/src/apply.js';
import {
  draftCustomerLink,
  draftCustomerLinkFromInput,
} from '../../packages/customization/src/customer-link.js';
import {
  CustomizationPatchSchema,
  type SingleCustomizationPatch,
} from '../../packages/customization/src/patch.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  openedKinds,
  partWaits,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { customizationTargets } from '../../packages/customization/src/targets.js';

const id = (suffix: string) => 'northstar.app:' + suffix;
const TYPE = 'custom_site_quote',
  entity = id('entity.' + TYPE);
type Authored = Record<string, unknown>;

const applied = (authored: Authored, change: unknown) =>
  applyCustomizationPatches(structuredClone(authored), [
    CustomizationPatchSchema.parse(change),
  ]);
const add = (authored: Authored, change: unknown): Authored => {
  const result = applied(authored, change);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return result.status === 'applied' ? result.authored : authored;
};
const base = [
  {
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Site Quote',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity,
        target: id('entity.party'),
        recipientScope: 'tenantShared',
        label: 'Approver',
        required: false,
      },
      {
        kind: 'addLineTable',
        entity,
        label: 'Lines',
        fields: [{ label: 'Description', type: 'text', required: true }],
      },
    ],
  },
  {
    kind: 'declareLifecycle',
    entity,
    initial: 'Waiting',
    states: ['Waiting', 'Approved', 'Declined'].map((label) => ({ label })),
    transitions: [
      { label: 'Approve', from: 'Waiting', to: 'Approved' },
      { label: 'Decline', from: 'Waiting', to: 'Declined' },
    ],
  },
  {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: id('template.' + TYPE),
    revisionId: id(`revision.${TYPE}_1`),
    previousRevisionId: null,
    entityId: entity,
    label: 'Quote for approval',
    documentKind: 'quote',
    headerQueryId: id(`query.${TYPE}_get`),
    identityFieldId: id(`field.${TYPE}_name`),
    currencyFieldId: null,
    format: {
      locale: 'en-CA',
      timeZone: 'America/Edmonton',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [
      { kind: 'heading', text: 'Quote' },
      { kind: 'field', label: 'Quote', fieldId: id(`field.${TYPE}_name`) },
    ],
    pageNumbers: true,
  },
].reduce<Authored>(
  add,
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
);
const definition = (authored: Authored) =>
  normalizeApplicationPackage(authored) as never;
const targets = customizationTargets(definition(base)).customerLinkTargets!;
const target = targets.find((t) => t.entityId === entity)!;
const choice = {
  kind: 'declareCustomerLink',
  label: 'Quote',
  revisionId: target.revisionId,
  contactRelationId: id(`relation.${TYPE}_approver`),
  maximumLifetimeHours: 8,
};
const moves = {
  approveOperationId: target.moves![0]!.operationId,
  declineOperationId: target.moves![1]!.operationId,
};
const compiled = (authored: Authored) =>
  compileDocuments(definition(authored)) as {
    message?: string;
    payload?: unknown;
  };
const words = (link: SingleCustomizationPatch) =>
  renderReleaseDiff({
    diff: { changes: [] } as never,
    from: definition(base),
    storage: [],
    to: definition(add(base, link)),
  }).text;

test('days are for a link that asks to approve or decline, and the hours stay what a company gets without choosing', () => {
  const hours = (value: object) =>
    draftCustomerLink(targets, value).maximumLifetimeHours;
  assert.equal(hours({ ...choice, ...moves }), 8);
  assert.equal(hours({ ...choice, ...moves, maximumLifetimeDays: 14 }), 336);
  for (const days of [0, 15, 1.5])
    assert.throws(() =>
      hours({ ...choice, ...moves, maximumLifetimeDays: days }),
    );
  assert.throws(() => hours({ ...choice, ...moves, maximumLifetimeHours: 25 }));
  for (const days of [1, 2])
    assert.throws(
      () => hours({ ...choice, maximumLifetimeDays: days }),
      { message: LINK_DAYS_REFUSAL },
      'a link only to read got days',
    );
  // The assistant's choice goes through the same builder.
  assert.deepEqual(
    draftCustomerLinkFromInput(
      { customerLinkTargets: targets },
      { ...choice, ...moves, maximumLifetimeDays: 14 },
    ),
    draftCustomerLink(targets, {
      ...choice,
      ...moves,
      maximumLifetimeDays: 14,
    }),
  );
});

test('a written design meets the same limit when it is applied and when it is compiled', () => {
  const read = draftCustomerLink(targets, choice);
  const longRead = { ...read, maximumLifetimeHours: 48 };
  const refused = applied(base, longRead);
  assert.notEqual(refused.status, 'applied');
  assert.match(JSON.stringify(refused), /approve or decline/u);
  const authored = add(base, read);
  assert.equal(compiled(authored).message, undefined);
  (
    authored.customerLinks as { maximumLifetimeHours: number }[]
  )[0]!.maximumLifetimeHours = 48;
  assert.equal(
    compiled(authored).message,
    LINK_DAYS_REFUSAL,
    'the compiler took it',
  );
  const link: Record<string, unknown> = {
    ...draftCustomerLink(targets, { ...choice, ...moves }),
    schemaVersion: 'v6',
  };
  delete link.kind;
  for (const [hours, fits] of [
    [24, true],
    [25, false],
    [48, true],
    [336, true],
    [360, false],
  ] as const)
    assert.equal(
      CustomerLinkDefinitionSchema.safeParse({
        ...link,
        maximumLifetimeHours: hours,
      }).success,
      fits,
      String(hours),
    );
});

test('the approver reads the days and what ends them; a link of hours reads as before', () => {
  const short = JSON.stringify(
    words(draftCustomerLink(targets, { ...choice, ...moves })),
  );
  assert.match(short, /for up to 8 hours\./u);
  assert.doesNotMatch(short, /days|again with the same passkey/u);
  const long = JSON.stringify(
    words(
      draftCustomerLink(targets, {
        ...choice,
        ...moves,
        maximumLifetimeDays: 14,
      }),
    ),
  );
  assert.match(long, /for up to 14 days\./u);
  assert.match(long, /every change published in Customize/u);
});

test('the approver of any change reads how many customer links end with it', () => {
  const said = (links: number, ofDays: number) =>
    customerLinksEndSentence({ links, ofDays });
  assert.equal(said(0, 0), '');
  assert.match(
    customerLinksEndSentence(null),
    /^Open links to customers, if there are any, end when this goes live\./u,
  );
  assert.equal(
    said(1, 0),
    '1 open link to customers ends when this goes live. Nothing is sent by itself.',
    'a company without links of days reads about a list it does not have',
  );
  assert.match(
    said(3, 1),
    /^3 open links to customers end .* stand under “Links to send again”/u,
  );
  assert.ok(CUSTOMER_LINK_DAYS_SURFACE_READER <= SURFACE_READER_MAXIMUM);
});

test('days wait in the real sign-in, whatever was opened', () => {
  const waits = (hours: number) =>
    partWaits(
      {
        kind: 'changeSet',
        patches: [{ kind: 'declareCustomerLink', maximumLifetimeHours: hours }],
      },
      openedKinds(['declareCustomerLink', 'declareLifecycle']),
    );
  assert.equal(waits(24), false);
  assert.equal(waits(48), true, 'days are taken from a signed-in owner');
});

test('days to read are for a link to look at or to answer, never shorter than its answer, and empty until a company chooses', () => {
  const made = (value: object) =>
    draftCustomerLink(targets, { ...choice, ...value });
  assert.equal('readableDays' in made({}), false);
  assert.equal(made({ readableDays: 90 }).readableDays, 90);
  for (const days of [0, 91, 1.5])
    assert.throws(() => made({ readableDays: days }));
  const both = made({ ...moves, maximumLifetimeDays: 14, readableDays: 90 });
  assert.deepEqual([both.maximumLifetimeHours, both.readableDays], [336, 90]);
  assert.throws(
    () => made({ ...moves, maximumLifetimeDays: 14, readableDays: 13 }),
    { message: READ_DAYS_SHORT_REFUSAL },
  );
  // The design that is stored, the assistant's builder and the reader it needs.
  assert.deepEqual(
    draftCustomerLinkFromInput(
      { customerLinkTargets: targets },
      { ...choice, readableDays: 90 },
    ),
    made({ readableDays: 90 }),
  );
  const stored = (authored: Authored) =>
    (authored.customerLinks as { readableDays?: number }[])[0]!;
  assert.equal(stored(add(base, both)).readableDays, 90);
  assert.equal('readableDays' in stored(add(base, made({}))), false);
  assert.equal(compiled(add(base, both)).message, undefined);
  assert.ok(CUSTOMER_LINK_READ_SURFACE_READER <= SURFACE_READER_MAXIMUM);
});

test('a link that takes a signature or files gets no days to read', () => {
  for (const kind of ['sign', 'submitFiles'])
    assert.equal(
      customerLinkLifeRefusal({
        maximumLifetimeHours: 8,
        readableDays: 90,
        purpose: { kind },
      }),
      READ_DAYS_REFUSAL,
      'it got days to read',
    );
});

test('the approver reads how long a link can be read, what is risked and what ends it early', () => {
  const said = (value: object) =>
    JSON.stringify(words(draftCustomerLink(targets, { ...choice, ...value })));
  const look = said({ readableDays: 90 });
  assert.match(look, /for up to 90 days\./u);
  assert.match(look, /always the document as it was sent/u);
  assert.match(look, /It ends early when the company withdraws it/u);
  assert.doesNotMatch(look, /What the company risks|approved or declined/u);
  const both = said({ ...moves, maximumLifetimeDays: 14, readableDays: 90 });
  assert.match(both, /as it was sent for 14 days from the sending\./u);
  assert.match(both, /until 90 days from the sending\./u);
});

test('days to read wait in the real sign-in', () => {
  for (const [patch, waits] of [
    [{}, false],
    [{ readableDays: 1 }, true],
  ] as const)
    assert.equal(
      partWaits(
        {
          kind: 'changeSet',
          patches: [
            { kind: 'declareCustomerLink', maximumLifetimeHours: 8, ...patch },
          ],
        },
        openedKinds(['declareCustomerLink']),
      ),
      waits,
      'days to read are taken from a signed-in owner',
    );
});
