/**
 * PUBLISH-SET-1 review fixes (M1 to M4, L1, L2; orchestrator rulings 1 to 3):
 * a member section is never cut at a blank line; the consent step-up keeps
 * its own 16-step limit (signature-slot-consent-plan.test.ts pins it); every
 * change kind has an effect entry and a kind without one is named; the panel
 * never claims a set has no effect; price and customer access is its own
 * class; stock, stage, posting and permission effects are seen in the diff
 * itself, not only through the kind table; refusals found by a check over
 * every member, and the link check, name the member.
 * test/evidence/PUBLISH-SET-1.expected-red.json names the controls.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  authoredBindingIdsProblem,
  applyCustomizationPatches,
  changeKindEffects,
  changeSetPreviewBuilder,
  compileCustomizationCandidate,
  createChainApplier,
  CUSTOMIZATION_PATCH_KINDS,
  ASSISTANT_EFFECT_LINES,
  changeSetEffectsSentence,
  CustomizationPatchSchema,
  memberWhere,
  NO_EFFECT_DETECTED,
  previewChangeSet,
  type ChangeSetPreview,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { classifyDraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import {
  changeSetEffects,
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { escapeHtml } from '../../apps/web/src/html.js';
import {
  acknowledgement,
  base,
  composeBusinesses,
  tip,
} from '../helpers/combined-business.js';

type Json = Record<string, unknown>;
const id = (suffix: string) => 'northstar.app:' + suffix;
const SANDBOX = {
  kind: 'processIsolatedCompile',
  heapLimitBytes: 2 * 1024 * 1024 * 1024,
  wallClockLimitMilliseconds: 120_000,
} as const;
const set = (patches: readonly unknown[]) =>
  CustomizationPatchSchema.parse({ kind: 'changeSet', patches });
const field = (label: string, entity = 'northstar.app:entity.party') => ({
  kind: 'addField',
  entity,
  field: { label, type: 'text' },
});

/** The preview of `patches` as one set on `authored`, through the applier hook. */
function previewOn(
  authored: Json,
  patches: readonly unknown[],
): ChangeSetPreview {
  const change = set(patches) as CustomizationPatch & {
    patches: { kind: string }[];
  };
  const builder = changeSetPreviewBuilder(
    change.patches,
    normalizeApplicationPackage(authored as never) as never,
  );
  const applied = applyCustomizationPatches(
    authored,
    [change],
    undefined,
    false,
    undefined,
    undefined,
    builder.add,
  );
  assert.equal(applied.status, 'applied', JSON.stringify(applied));
  return builder.finish();
}

// ---- M1: a consent with two paragraphs is shown whole --------------------

const FIRST = 'By typing my name I agree to the attached document.';
const SECOND =
  'I also accept the damage waiver printed on its second page, in full.';

function signedRecordBase(): Json {
  let authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
  const apply = (change: unknown) => {
    const result = applyCustomizationPatches(authored, [
      CustomizationPatchSchema.parse(change),
    ]);
    assert.equal(result.status, 'applied', JSON.stringify(result));
    authored = (result as { authored: Json }).authored;
  };
  apply({
    kind: 'changeSet',
    patches: [
      {
        kind: 'addRecordType',
        label: 'Job sheet',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      },
      {
        kind: 'addLink',
        entity: id('entity.custom_job_sheet'),
        target: id('entity.party'),
        recipientScope: 'tenantShared',
        label: 'Signer',
        required: false,
      },
    ],
  });
  apply({
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    templateId: id('template.custom_job_sheet'),
    revisionId: id('revision.custom_job_sheet_1'),
    previousRevisionId: null,
    entityId: id('entity.custom_job_sheet'),
    label: 'Job sheet',
    documentKind: 'workOrder',
    headerQueryId: id('query.custom_job_sheet_get'),
    identityFieldId: id('field.custom_job_sheet_name'),
    currencyFieldId: null,
    format: {
      locale: 'en-CA',
      timeZone: 'America/Edmonton',
      currency: 'CAD',
      dateStyle: 'medium',
      numberGrouping: true,
      pageSize: 'LETTER',
    },
    layout: [{ kind: 'heading', text: 'Job sheet' }],
    pageNumbers: true,
  });
  return authored;
}

test('a member whose text has a blank line is shown whole, and the next member too', () => {
  const preview = previewOn(signedRecordBase(), [
    {
      kind: 'addDocumentField',
      schemaVersion: 'northstar.document-field/v1',
      type: 'signature',
      entityId: id('entity.custom_job_sheet'),
      fieldId: id('field.custom_job_sheet_signature'),
      label: 'Signer signature',
      source: { kind: 'template', templateId: id('template.custom_job_sheet') },
      consent: {
        consentId: id('consent.custom_job_sheet'),
        revision: 1,
        locale: 'en-CA',
        title: 'Job sheet consent',
        text: `${FIRST}\n\n${SECOND}`,
      },
      order: 'sequential',
      signers: [
        {
          position: 1,
          roleId: id('signer.custom_job_sheet'),
          label: 'Signer',
          party: {
            kind: 'contact',
            relationId: id('relation.custom_job_sheet_signer'),
          },
          capacityLabel: 'Authorized representative',
        },
      ],
      completion: { kind: 'none' },
    },
    field('After the consent'),
  ]);
  const consent = preview.members[0]!;
  const text = consent.lines.join('\n');
  assert.ok(text.includes(FIRST));
  assert.ok(text.includes(SECOND), 'the member section is cut at a blank line');
  assert.ok(
    !text.includes('Rolling back hides'),
    "the whole release's closing lines are in a member section",
  );
  assert.ok(preview.text.includes(SECOND));
  // A signature a customer signs: the price and customer-access class.
  assert.ok(consent.effects.includes('price'));
});

// ---- Ruling 3: every kind has an effect entry; a kind without one is named -

test('every change kind has an effect entry', () => {
  const missing = CUSTOMIZATION_PATCH_KINDS.filter(
    (kind) => changeKindEffects(kind) === null,
  );
  assert.deepEqual(
    missing,
    [],
    `kinds without an effect entry: ${missing.join(', ')}`,
  );
  assert.equal(changeKindEffects('toString'), null);
});

test('a member kind with no effect entry is named, never passed as no effect', () => {
  const before = normalizeApplicationPackage(base as never);
  const preview = previewChangeSet({
    members: [{ kind: 'someFutureKind' }],
    before: before as never,
    after: [base as Json],
  });
  const line = preview.effects.find((e) => e.memberIndex === 0);
  assert.equal(
    line?.effect,
    'unclassified',
    'a kind without an effect entry is not named',
  );
  assert.match(line.detail, /someFutureKind/u);
  assert.ok(!preview.text.includes(NO_EFFECT_DETECTED));
});

// ---- M3: the panel says what was detected, never that there is no effect --

test('a set with no detected effect says so and sends the reader to the diff', () => {
  const preview = previewOn(base as Json, [
    field('Plain one'),
    field('Plain two'),
  ]);
  assert.equal(preview.effects.length, 0);
  assert.ok(preview.text.includes(NO_EFFECT_DETECTED));
  assert.match(
    NO_EFFECT_DETECTED,
    /was detected.*read the whole diff/su,
    'the panel claims a set has no effect',
  );
  assert.ok(!/touches permissions/u.test(preview.text));
});

test('the screen and the assistant say "none detected" in the one sentence (BATCH-247A)', () => {
  const none = { memberCount: 2, effects: [], members: [], text: '' };
  const html = changeSetEffects(none as never);
  const escaped = escapeHtml(NO_EFFECT_DETECTED);
  assert.ok(
    html.includes(`<p data-customize-set-effects-none>${escaped}</p>`),
    'the screen has its own copy of the none-detected sentence',
  );
  assert.equal(
    changeSetEffectsSentence(none),
    ` Check first: ${NO_EFFECT_DETECTED}`,
    'the assistant has its own copy of the none-detected sentence',
  );
});

test('the assistant shortens a long effect list and says how many more (BATCH-247A)', () => {
  const line = (index: number) => ({
    memberIndex: index,
    title: `Field ${String(index + 1)}`,
    effect: 'posting',
    detail: 'a posting rule',
  });
  const short = changeSetEffectsSentence({
    effects: Array.from({ length: ASSISTANT_EFFECT_LINES }, (_, i) => line(i)),
  });
  assert.ok(!short.includes('more'), short);
  assert.equal(short.split('; ').length, ASSISTANT_EFFECT_LINES);
  const long = changeSetEffectsSentence({
    effects: Array.from({ length: 100 }, (_, i) => line(i)),
  });
  assert.ok(long.includes(`change ${String(ASSISTANT_EFFECT_LINES)} (`));
  assert.ok(!long.includes(`change ${String(ASSISTANT_EFFECT_LINES + 1)} (`));
  assert.ok(
    long.endsWith(
      `; and ${String(100 - ASSISTANT_EFFECT_LINES)} more effects, listed on the Customize review page.`,
    ),
    long,
  );
  assert.ok(
    changeSetEffectsSentence({
      effects: Array.from({ length: ASSISTANT_EFFECT_LINES + 1 }, (_, i) =>
        line(i),
      ),
    }).endsWith('; and 1 more effect, listed on the Customize review page.'),
  );
});

test('BATCH-247: a drafted set without sharing opens a review page that lists every effect the assistant cut', async () => {
  const effects = Array.from(
    { length: ASSISTANT_EFFECT_LINES + 4 },
    (_, i) => ({
      memberIndex: i,
      title: `Field ${String(i + 1)}`,
      effect: 'posting' as const,
      detail: `posting rule number ${String(i + 1)}.`,
    }),
  );
  const changeSet = { memberCount: effects.length, effects, members: [] };
  assert.ok(
    changeSetEffectsSentence({ effects }).endsWith(
      '; and 4 more effects, listed on the Customize review page.',
    ),
  );
  let reviewed: string | undefined;
  const patch = (patchId: string, kind: string) => ({
    patchId,
    kind,
    state: 'drafted',
    displayLabel: 'A drafted change',
    createdAt: '2026-12-20T00:00:00.000Z',
  });
  const service = {
    status: () =>
      Promise.resolve({
        activeChain: [],
        activeFence: 1n,
        activeReleaseId: 'r',
        rollbackAvailable: false,
        patches: [patch('set-1', 'changeSet'), patch('one-1', 'addField')],
        upgrades: [],
      }),
    targets: () =>
      Promise.resolve({ choiceFields: [], lists: [], recordTypes: [] }),
    reviewChange: (patchId: string) => {
      reviewed = patchId;
      return Promise.resolve({
        status: 'drafted',
        patchId,
        renderedDiff: 'the whole diff',
        changeSet,
        assumed: ['You did not say what the signer signs as.'],
      });
    },
  } as unknown as CustomizeScreenService;
  const list = (
    await renderCustomizeScreen(service, 'http://local/?customize', null)
  ).html;
  const row = (id: string) =>
    list.slice(list.indexOf(`data-patch-id="${id}"`)).split('</tr>')[0]!;
  assert.ok(
    row('set-1').includes('value="reviewChange"') &&
      !row('set-1').includes('value="approve"'),
    'a drafted set has no way to its review page',
  );
  assert.ok(row('set-1').includes('Review the set'));
  // One change that is not a set is approved from the list, as before.
  assert.ok(row('one-1').includes('value="approve"'));
  const review = (
    await renderCustomizeScreen(service, 'http://local/?customize', {
      action: 'reviewChange',
      patchId: 'set-1',
    })
  ).html;
  assert.equal(reviewed, 'set-1');
  for (const { detail } of effects)
    assert.ok(review.includes(escapeHtml(detail)), detail);
  assert.ok(
    review.includes('You did not say what the signer signs as.'),
    'what the assistant assumed is not said',
  );
  assert.ok(review.includes('value="approve"'));
});

// ---- Detection in the diff itself, member by member ----------------------

const PREFIX = 70; // record types, stages, open items, a rate plan, documents, customer links, buttons, line stock
let memo:
  { members: { kind: string }[]; preview: ChangeSetPreview } | undefined;
function combined() {
  if (memo) return memo;
  const members = composeBusinesses(createChainApplier())
    .chain.flatMap((change) =>
      change.kind === 'changeSet' ? [...change.patches] : [change],
    )
    .slice(0, PREFIX);
  const compiled = compileCustomizationCandidate({
    acknowledgement,
    base,
    chain: [set(members)],
    parent: tip,
    sandbox: SANDBOX,
    changeSetPreview: true,
  });
  assert.equal(compiled.status, 'compiled');
  memo = {
    members,
    preview: (compiled as { changeSet: ChangeSetPreview }).changeSet,
  };
  return memo;
}
const detailOf = (kind: string, effect: string) => {
  const { members, preview } = combined();
  const index = members.findIndex((m) => m.kind === kind);
  assert.ok(index >= 0, `no ${kind} in the first ${String(PREFIX)} members`);
  return preview.effects.find(
    (line) => line.memberIndex === index && line.effect === effect,
  )?.detail;
};

test('a stock effect is seen in the line-stock member’s own diff', () => {
  assert.match(
    detailOf('declareLineStock', 'stock') ?? '',
    /^changes .*lineStock/u,
    'the stock effect is not seen in the diff',
  );
});

test('a stage effect is seen in a member whose kind does not list one', () => {
  // Tracking open amounts names stages (issue and void) in its diff only.
  assert.deepEqual(changeKindEffects('declareOpenItem'), ['posting']);
  assert.match(
    detailOf('declareOpenItem', 'lifecycle') ?? '',
    /transitionId/u,
    'the stage effect is hidden',
  );
});

test('new permissions are counted from the permission constructs a member adds', () => {
  assert.match(
    detailOf('addRecordType', 'permission') ?? '',
    /^\d+ permissions? added/u,
    'new permissions are not counted',
  );
});

test('a posting effect is seen in a member whose kind does not list one', () => {
  // Moving stock from lines also posts the moved goods' cost.
  assert.ok(!changeKindEffects('declareLineStock')!.includes('posting'));
  assert.match(
    detailOf('declareLineStock', 'posting') ?? '',
    /Posting/u,
    'the posting effect is hidden',
  );
});

test('a permission effect is seen in a member whose kind does not list one', () => {
  // A reservable record type adds read permissions on its bookings.
  assert.deepEqual(changeKindEffects('declareBookingClass'), []);
  assert.match(
    detailOf('declareBookingClass', 'permission') ?? '',
    /Permission/u,
    'the permission effect is hidden',
  );
});

test('price and customer access: rate plans, buttons, documents and customer links', () => {
  for (const kind of [
    'addRatePlanVersion',
    'declareDocumentGeneration',
    'addDocumentTemplateRevision',
    'declareCustomerLink',
  ])
    assert.ok(detailOf(kind, 'price'), `no price line for ${kind}`);
  const { preview } = combined();
  const firstSection = preview.text.indexOf(`Change 1 of ${String(PREFIX)}:`);
  const priceLine = preview.text.indexOf('prices and customer access:');
  assert.ok(priceLine >= 0 && priceLine < firstSection, 'listed first');
});

// ---- M4: refusals found over every member name the member ----------------

test('a check over every member names the member it is about', () => {
  const change = {
    kind: 'changeSet',
    patches: [
      { kind: 'addField', field: { label: 'A' } },
      { kind: 'bindRatePlan', ratePlan: { id: 'plan' } },
      { kind: 'bindRatePlan', ratePlan: { id: 'plan2' }, ids: { x: 1 } },
    ],
  };
  assert.ok(authoredBindingIdsProblem(change));
  const named = memberWhere(
    change,
    (m) => authoredBindingIdsProblem(m) !== null,
  );
  assert.equal(named.memberIndex, 2, 'the refusal names no member');
  assert.match(named.memberTitle ?? '', /price plan “plan2”/u);
  assert.deepEqual(
    memberWhere({ kind: 'addField' }, () => true),
    {},
  );
});

test('a link added later inside a set is refused naming that member', () => {
  const applied = applyCustomizationPatches(
    base,
    [
      set([
        field('Before'),
        {
          kind: 'addLink',
          entity: 'northstar.app:entity.party',
          target: 'northstar.app:entity.party',
          label: 'Referred by',
          required: false,
        },
      ]) as CustomizationPatch,
    ],
    undefined,
    true,
  );
  assert.notEqual(applied.status, 'applied');
  const refused = applied as { memberIndex?: number; memberTitle?: string };
  assert.equal(refused.memberIndex, 1, 'the link refusal names no member');
  assert.equal(refused.memberTitle, 'Adds the link “Referred by”');
});

test('the AI repair loop is told which member to repair', () => {
  const result = classifyDraftOutcome({
    status: 'invalid',
    message: 'the change is not well formed',
    issues: ['patches.3.field.type: invalid'],
    memberIndex: 3,
    memberTitle: 'Adds the field “D”',
  });
  assert.equal(result.status, 'repair');
  assert.ok(
    result.status === 'repair' &&
      result.diagnostics.some((d) =>
        d.includes('change 4 of the set (patches[3], Adds the field “D”)'),
      ),
    'the repair loop is not told the member',
  );
});

// ---- L1: a member that cannot be shown alone is carried, and said ---------

test('a member that cannot be shown alone is named in the next section', () => {
  const before = normalizeApplicationPackage(base as never);
  const preview = previewChangeSet({
    members: [{ kind: 'addField' }, { kind: 'addRecordType' }],
    before: before as never,
    after: [{ broken: true }, base as Json],
  });
  assert.match(preview.members[0]!.lines[0]!, /cannot be shown apart/u);
  assert.equal(
    preview.members[1]!.lines[0],
    'This section also includes change 1, which cannot be shown on its own.',
    'the next section does not say it carries change 1',
  );
});
