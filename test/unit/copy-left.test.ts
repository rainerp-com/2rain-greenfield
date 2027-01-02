/**
 * COPY-LEFT-1: a button that makes a record copies only what is left of each
 * line, where what the line has is worked out from the records that link to
 * it. On made-up types that no code names.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  CustomizationPatchSchema,
  applyCustomizationPatches,
  customizationTargets,
  documentGenerationSentence,
  preparePatchForRecording,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { changedStoredComputations } from '../../packages/postgres-provider/src/derived-value-admission.js';
import {
  CAME,
  CAME_SO_FAR,
  CRATE,
  DESIGN,
  DONE_WITH,
  field,
  id,
  nextCrate,
  relation,
  TYPES,
  value,
  WISH,
  WISHED,
} from '../helpers/copy-left-design.js';
import { installableRelease } from '../helpers/combined-business.js';

type Row = Record<string, unknown>;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const put = (on: Row, ...members: readonly unknown[]) =>
  applyCustomizationPatches(
    on as never,
    members.map((one) =>
      preparePatchForRecording(CustomizationPatchSchema.parse(one)),
    ),
  );
const applied = (on: Row, ...members: readonly unknown[]): Row => {
  const outcome = put(on, ...members);
  assert.ok(outcome.status === 'applied', JSON.stringify(outcome));
  return outcome.authored as Row;
};
const refusal = (on: Row, member: unknown, why?: string): string => {
  const outcome = put(on, member);
  assert.notEqual(outcome.status, 'applied', why);
  return (outcome as { message: string }).message;
};
const design = applied(base, ...DESIGN);

test('a total of linked records, and a figure made of one, say what a line has', () => {
  for (const have of ['came_so_far', 'done_with']) {
    installableRelease([...DESIGN, nextCrate(have)] as never);
    const after = applied(design, nextCrate(have));
    const review = renderReleaseDiff({
      diff: { changes: [] } as never,
      from: normalizeApplicationPackage(design as never) as never,
      to: normalizeApplicationPackage(after as never) as never,
      storage: [],
    }).text;
    assert.match(
      review,
      have === 'came_so_far'
        ? /whose “Wanted” is more than their “Came so far” .* with the difference copied into “Came”; “Came so far” is worked out at the moment of the press/u
        : /more than their “Done with”/u,
    );
  }
});

test('the review promises nothing of a total that counts only some records', () => {
  const some = applied(
    design,
    value(WISHED, {
      kind: 'total',
      label: 'Came in red',
      relationId: relation(`${CAME}_of`),
      aggregandFieldId: field(`${CAME}_came`),
      where: [
        { fieldId: field(`${CAME}_kite`), operator: 'equal', value: 'Red' },
      ],
    }),
  );
  const review = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(some as never) as never,
    to: normalizeApplicationPackage(
      applied(some, nextCrate('came_in_red')) as never,
    ) as never,
    storage: [],
  }).text;
  assert.match(review, /another press copies the same rest again/u);
  assert.doesNotMatch(review, /never both take the rest/u);
});

test('what cannot say it is refused in words', () => {
  const more = applied(
    design,
    value(WISHED, {
      kind: 'total',
      label: 'Largest crate',
      operator: 'max',
      relationId: relation(`${CAME}_of`),
      aggregandFieldId: field(`${CAME}_came`),
    }),
    value(WISHED, {
      kind: 'derivedTotal',
      label: 'Half',
      expression: {
        kind: 'arithmetic',
        operator: 'divide',
        left: { kind: 'value', label: 'Came so far' },
        right: { kind: 'decimalLiteral', value: '2' },
      },
      scale: 4,
    }),
    value(WISH, {
      kind: 'total',
      label: 'All wanted',
      relationId: relation(`${WISHED}_parent`),
      aggregandFieldId: field(`${WISHED}_wanted`),
    }),
  );
  assert.match(
    refusal(more, nextCrate('largest_crate')),
    /smallest or the largest/u,
  );
  assert.match(refusal(more, nextCrate('half')), /more decimals than Came/u);
  // A figure of the whole record says nothing of one line.
  const whole = nextCrate();
  whole.target.lines.short.have = field(`${WISH}_all_wanted`);
  assert.match(refusal(more, whole), /figure of the line itself/u);
  // What the button makes has to count, or the next press makes it again.
  const unlinked = nextCrate();
  delete (unlinked.target.lines as { backLink?: string }).backLink;
  assert.match(
    refusal(more, unlinked),
    /has to write that link into each of them/u,
    'a button whose lines never count was let through',
  );
  const other = applied(
    more,
    value(WISHED, {
      kind: 'total',
      label: 'Crate lines',
      operator: 'count',
      relationId: relation(`${CAME}_of`),
    }),
  );
  assert.match(
    refusal(other, nextCrate('crate_lines')),
    /does not add up Came, so what the button makes would not count/u,
  );
  const once = nextCrate('crate_lines');
  once.target.repeat = 'once';
  applied(other, once);
  // Counted by two links of the new line: nobody can say which one to write.
  const twice = applied(
    more,
    {
      kind: 'addLink',
      entity: id('entity', CAME),
      label: 'Instead of',
      target: id('entity', WISHED),
      required: false,
    },
    value(WISHED, {
      kind: 'total',
      label: 'Came instead',
      relationId: relation(`${CAME}_instead_of`),
      aggregandFieldId: field(`${CAME}_came`),
    }),
    value(WISHED, {
      kind: 'derivedTotal',
      label: 'Came at all',
      expression: {
        kind: 'arithmetic',
        operator: 'add',
        left: { kind: 'value', label: 'Came so far' },
        right: { kind: 'value', label: 'Came instead' },
      },
      scale: 2,
    }),
  );
  const unclear = nextCrate('came_at_all');
  delete (unclear.target.lines as { backLink?: string }).backLink;
  assert.match(refusal(twice, unclear), /by 2 links of theirs/u);
  // Nor does a figure stand for what is needed.
  assert.match(
    refusal(more, nextCrate('lost', 'came', 'came_so_far')),
    /stored numbers|stored quantity/u,
  );
});

test('a difference in kg needs a quantity in kg, even on a single press', () => {
  const weighed = applied(
    base,
    ...TYPES.map((patch) =>
      'fields' in patch && patch.kind === 'addLineTable' && patch.fields
        ? {
            ...patch,
            fields: patch.fields.map((one) =>
              ['Wanted', 'Came', 'Lost'].includes(one.label)
                ? { ...one, type: 'quantity', unit: 'kg' }
                : one,
            ),
          }
        : patch,
    ),
    CAME_SO_FAR,
    DONE_WITH,
    value(WISHED, {
      kind: 'total',
      label: 'Crate lines',
      operator: 'count',
      relationId: relation(`${CAME}_of`),
    }),
    value(WISHED, {
      kind: 'derivedTotal',
      label: 'Share received',
      expression: {
        kind: 'arithmetic',
        operator: 'divide',
        left: { kind: 'value', label: 'Came so far' },
        right: { kind: 'field', fieldId: field(`${WISHED}_wanted`) },
      },
      scale: 2,
    }),
  );
  for (const have of ['came_so_far', 'done_with'])
    applied(weighed, nextCrate(have));
  for (const have of ['share_received', 'crate_lines']) {
    const copy = nextCrate(have);
    copy.target.repeat = 'once';
    assert.match(
      refusal(weighed, copy, 'a unitless figure was accepted as kg'),
      /different units/u,
      have,
    );
  }
  assert.match(
    refusal(weighed, nextCrate('share_received')),
    /different units/u,
  );
  const offer = customizationTargets(
    weighed as never,
  ).documentGenerations!.find(
    (one) =>
      one.source === id('entity', WISH) && one.entity === id('entity', CRATE),
  );
  const into = offer!.lineTables[0]!.short!.find(
    (one) => one.id === field(`${CAME}_came`),
  )!;
  assert.deepEqual(
    into.totals?.map(({ label }) => label),
    ['Came so far', 'Done with'],
  );
});

test('the form offers the figures, drafts the same change and says it', async () => {
  const targets = customizationTargets(design as never);
  const offered = targets.documentGenerations!.find(
    (one) =>
      one.source === id('entity', WISH) && one.entity === id('entity', CRATE),
  )!;
  const into = offered.lineTables[0]!.short!.find(
    (one) => one.id === field(`${CAME}_came`),
  )!;
  assert.deepEqual(
    into.totals?.map(({ label }) => label),
    ['Came so far', 'Done with'],
  );
  // The field without decimals takes none of them.
  assert.equal(
    offered.lineTables[0]!.short!.find(
      (one) => one.id === field(`${CAME}_whole`),
    ),
    undefined,
  );
  const member = nextCrate();
  assert.match(
    documentGenerationSentence(offered, member as never),
    /whose Wanted is more than its Came so far .* the difference in Came/u,
  );
  const drafted: unknown[] = [];
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(targets),
  } as unknown as CustomizeScreenService;
  const shown = await renderCustomizeScreen(
    service,
    'http://local/?customize',
    null,
  );
  assert.match(
    shown.html,
    /<optgroup label="Worked out at the press"><option value="[^"]*came_so_far">Came so far/u,
  );
  const { lines } = member.target;
  const at = `${lines.from} ${lines.to}`;
  const sent = await renderCustomizeScreen(service, 'http://local/?customize', {
    action: 'draft',
    kind: 'declareDocumentGeneration',
    raiseFrom: member.source,
    creates: member.target.entity,
    label: member.label,
    backLink: member.target.backLink,
    repeat: 'eachPress',
    lines: at,
    [`copy ${member.target.header[0]!.to}`]: member.target.header[0]!.from,
    [`line ${at} ${lines.map[0]!.to}`]: lines.map[0]!.from,
    [`short ${at} needed`]: lines.short.needed,
    [`short ${at} have`]: lines.short.have,
    [`short ${at} into`]: lines.short.into,
  });
  assert.equal(sent.statusCode, 200, sent.html);
  // The link too, which nobody is asked for: without it what the button makes
  // would not count, and the next press would copy the rest once more.
  assert.deepEqual(
    ((drafted[0] as Row).target as { lines: unknown }).lines,
    lines,
    'the form drafts another change than the button needs',
  );
});

test('a total worked out at the look goes live over records; one a saved value reads does not', () => {
  const bare = applied(base, ...TYPES);
  // None of these stands in a record: the first look counts what is there.
  assert.deepEqual(changedStoredComputations(bare, design), []);
  assert.deepEqual(changedStoredComputations(design, bare), []);
  // A value that is written when a wish is saved, made of a total of its lines.
  const header = applied(
    bare,
    {
      kind: 'addField',
      entity: id('entity', WISH),
      field: { label: 'Twice', type: 'decimal', scale: 2 },
    },
    value(WISH, {
      kind: 'total',
      label: 'All wanted',
      relationId: relation(`${WISHED}_parent`),
      aggregandFieldId: field(`${WISHED}_wanted`),
    }),
  );
  const stored = applied(
    header,
    value(WISH, {
      kind: 'derived',
      fieldId: field(`${WISH}_twice`),
      expression: {
        kind: 'arithmetic',
        operator: 'multiply',
        left: { kind: 'value', label: 'All wanted' },
        right: { kind: 'decimalLiteral', value: '2' },
      },
    }),
  );
  assert.deepEqual(changedStoredComputations(header, stored), [
    id('entity', WISH),
  ]);
  // The rule stays, and the total it reads counts something else.
  const other = structuredClone(stored);
  (other.rollups as Row[]).find(
    (one) => one.fieldId === field(`${WISH}_all_wanted`),
  )!.aggregandFieldId = field(`${WISHED}_lost`);
  assert.deepEqual(changedStoredComputations(stored, other), [
    id('entity', WISH),
    id('entity', WISHED),
  ]);
  void [CAME_SO_FAR, DONE_WITH];
});
