#!/usr/bin/env node
/**
 * CHANGE-KIND-SCAFFOLD-1: scaffold a new Customize change kind that starts
 * green.
 *
 *   node scripts/new-change-kind.mjs declareRecordTag --title "Record tag" \
 *     [--packet RECORD-TAG-1] [--dry-run] [--no-regen]
 *
 * It writes the kind's descriptor (with its persisted member schema and its
 * builder offers), a no-op apply stub that refuses a record type the owner
 * did not build, a unit test, and an expected-red manifest for that refusal.
 * The registries derived from CHANGE_KINDS (drafter registration, authoring
 * rule, repairable allowlist, upgrade admission, patch kinds, builder offers,
 * apply dispatch, review label, declarative form) need no edit. It then
 * inserts the lines that stay hand-written because they are the type
 * authority or a coverage record: the change-set member schema (patch.ts),
 * the refusal code (apply/shared.ts), the target key (targets.ts), the
 * registry entry (change-kinds/index.ts), the upgrade replay case and the
 * AI-COVERAGE row.
 *
 * It decides nothing a gate checks. It writes NO eval-case exception (gate
 * (a) of customization-ai-draft-gates.test.ts stays red until a person adds a
 * scored case or a dated, named exception), scaffolds `repairable: false`
 * and writes NO EXPECTED_REPAIRABLE line (that table stays the hand-kept,
 * independent answer, and its Record type fails the typecheck until a person
 * adds the line). The scaffold's own unit test starts green; the merge gate
 * does not: the apply stub is wrapped in `unfinishedApply` and the guidance
 * and rule carry TODO, so change-kind-descriptors.test.ts is red until a
 * person writes the real apply and the drafter text.
 *
 * --dry-run prints the plan and checks every insertion anchor without
 * writing; the unit test `new-change-kind.test.ts` runs it so an anchor
 * cannot silently disappear.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const ROOT = resolve(import.meta.dirname, '..');

export function names(kind, title) {
  const match = /^(add|declare)([A-Z][A-Za-z0-9]+)$/u.exec(kind);
  if (!match)
    throw new Error(
      `${kind}: a change kind is add<Thing> or declare<Thing> in camelCase`,
    );
  const pascal = match[2];
  const camel = pascal[0].toLowerCase() + pascal.slice(1);
  const words = pascal.replace(/([a-z0-9])([A-Z])/gu, '$1 $2').split(' ');
  const snake = words.map((w) => w.toUpperCase()).join('_');
  const slug = [match[1], ...words.map((w) => w.toLowerCase())].join('-');
  return {
    kind,
    pascal,
    camel,
    slug,
    title:
      title ??
      words
        .join(' ')
        .toLowerCase()
        .replace(/^./u, (c) => c.toUpperCase()),
    code: `CUSTOMIZE_${snake}_INVALID`,
    descriptor: `${camel}Kind`,
    targetKey: `${camel}Offers`,
  };
}

/** Each insertion: a file, a unique anchor, and the text placed after it. */
export function insertions(n, packet) {
  return [
    {
      file: 'packages/customization/src/change-kinds/index.ts',
      anchor: "import { bookingSet } from './booking-set.js';\n",
      text: `import { ${n.descriptor} } from './${n.slug}.js';\n`,
    },
    {
      file: 'packages/customization/src/change-kinds/index.ts',
      anchor: '  readyBeforeKind,\n] as const);',
      text: null,
      replace: `  readyBeforeKind,\n  ${n.descriptor},\n] as const);`,
    },
    {
      file: 'packages/customization/src/change-kinds/index.ts',
      anchor:
        'export { boardView, calendarView, resourceRowsView, timelineView, bookingSet };\n',
      text: `export { ${n.descriptor} } from './${n.slug}.js';\n`,
    },
    {
      file: 'packages/customization/src/patch.ts',
      anchor: "import { BookingSetPatch } from './booking-set.js';\n",
      text: `import { ${n.pascal}Patch } from './change-kinds/${n.slug}.js';\n`,
    },
    {
      file: 'packages/customization/src/patch.ts',
      anchor: '  ReadyBeforePatch,\n  TemplateBindingPatchSchema,\n',
      text: null,
      replace: `  ReadyBeforePatch,\n  ${n.pascal}Patch,\n  TemplateBindingPatchSchema,\n`,
    },
    {
      file: 'packages/customization/src/apply/shared.ts',
      anchor: "  | 'CUSTOMIZE_GUARD_MOVE_INVALID'",
      text: `\n  | '${n.code}'`,
    },
    {
      file: 'packages/customization/src/targets.ts',
      anchor: '  readonly bookingSets?: readonly BookingSetTarget[];\n',
      text: `  readonly ${n.targetKey}?: readonly ${n.pascal}Offer[];\n`,
    },
    {
      file: 'packages/customization/src/targets.ts',
      anchor: "import type { BookingSetTarget } from './booking-set.js';\n",
      text: `import type { ${n.pascal}Offer } from './change-kinds/${n.slug}.js';\n`,
    },
    {
      file: 'test/unit/customization-upgrade.test.ts',
      anchor:
        '} satisfies Record<customization.CustomizationPatchKind, ReplayCase>;',
      text: null,
      replace: `  // ${packet}: scaffolded; a retired record type identifies it.\n  ${n.kind}: {\n    source: repairOrders,\n    conflict: retiredRepairOrders,\n    change: {\n      kind: '${n.kind}',\n      entity: id('entity.custom_repair_order'),\n      label: 'Example',\n    },\n    code: 'RETIRED_TARGET',\n    subject: id('entity.custom_repair_order'),\n  },\n} satisfies Record<customization.CustomizationPatchKind, ReplayCase>;`,
    },
    {
      file: 'docs/execution/audits/AI-COVERAGE.md',
      anchor: '| addTimelineViewRevision | yes (schema) | yes | - |\n',
      text: `| ${n.kind} | yes (schema) | yes | - |\n`,
    },
  ];
}

export function descriptorFile(n) {
  return `import { z } from 'zod';
import { apply${n.pascal} } from '../apply/${n.slug}.js';
import { isTenantId } from '../apply/shared.js';
import { defineChangeKind, unfinishedApply } from './descriptor.js';
import { draftId, draftName } from './draft-ids.js';

/** A record type the owner built, which ${n.kind} can be declared on. */
export interface ${n.pascal}Offer {
  readonly entityId: string;
  readonly label: string;
}

/** The persisted member (and the drafter input: the model emits it as is). */
export const ${n.pascal}Patch = z.strictObject({
  kind: z.literal('${n.kind}'),
  entity: draftId,
  label: draftName,
});

export function ${n.camel}Offers(
  definition: Readonly<Record<string, unknown>>,
): ${n.pascal}Offer[] {
  const entities = (definition.entities ?? []) as readonly Record<
    string,
    unknown
  >[];
  return entities
    .filter((entity) => isTenantId(String(entity.entityId)))
    .map((entity) => ({
      entityId: String(entity.entityId),
      label: String(entity.label),
    }))
    .sort((left, right) => left.label.localeCompare(right.label));
}

/**
 * Scaffolded by scripts/new-change-kind.mjs. Unfinished on purpose: the
 * descriptor gate (change-kind-descriptors.test.ts) is red until each TODO is
 * replaced and apply is the real apply, no longer wrapped in unfinishedApply.
 * Decide \`repairable\` yourself (may the AI drafter retry after this
 * refusal?) and add the same answer to EXPECTED_REPAIRABLE by hand.
 */
export const ${n.descriptor} = defineChangeKind({
  kind: '${n.kind}',
  upgrade: true,
  // The strictest it can hold: 'nothing' only where nobody may do more without
  // it, and nothing is checked, billed or booked less. And what can be under
  // way in it, if anything (taken-off.ts).
  takenOff: { holds: ['right', 'check', 'money', 'stock'] },
  refusal: {
    code: '${n.code}',
    repairable: false,
    rules: [
      'A ${n.title.toLowerCase()} names a record type you built. TODO: state every refusal apply produces.',
    ],
  },
  replayEntity: (patch) => patch.entity,
  targets: { key: '${n.targetKey}', offers: ${n.camel}Offers },
  apply: unfinishedApply(apply${n.pascal}),
  drafter: {
    input: ${n.pascal}Patch,
    guidance:
      'TODO: when to use ${n.kind}, in plain words, and what it does not do. Choose a record type you built by entity ID. Publishing adds no permissions.',
    examples: [
      {
        kind: '${n.kind}',
        entity: 'northstar.app:entity.custom_example',
        label: 'Example',
      },
    ],
  },
  builder: {
    reviewLabel: (label) => \`${n.title} “\${label}”\`,
    fields: [
      {
        name: 'label',
        label: 'Name',
        control: 'text',
        required: true,
        maxLength: 80,
      },
    ],
    offerInput: (offer) => ({ entity: (offer as ${n.pascal}Offer).entityId }),
    offerLabel: (offer) => (offer as ${n.pascal}Offer).label,
  },
});
`;
}

export function applyFile(n) {
  return `import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, isTenantId, list, refusal } from './shared.js';

/**
 * ${n.kind} (scaffolded by scripts/new-change-kind.mjs). It refuses a record
 * type the owner did not build, so it can never write onto a first-party
 * record. TODO: write the declaration onto the authored package through an
 * existing engine (inventory, posting, booking, permission); until then the
 * change is accepted and changes nothing, and the descriptor wraps this
 * apply in unfinishedApply so the merge gate stays red.
 */
export function apply${n.pascal}(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: '${n.kind}' }>,
): Outcome | null {
  const entity = list(authored, 'entities').find(
    (candidate) => candidate.entityId === patch.entity,
  );
  if (
    !entity ||
    entity.lifecycle === 'retired' ||
    !isTenantId(String(entity.entityId))
  )
    return refusal(
      '${n.code}',
      'Choose a record type you built (' + patch.entity + ').',
    );
  return null; // TODO: the real apply; then drop unfinishedApply.
}
`;
}

export function testFile(n) {
  return `/**
 * ${n.kind} (scaffolded by scripts/new-change-kind.mjs): the member parses,
 * applies to a record type the owner built, is refused on a first-party
 * record type, and the builder form and the scripted AI drafter propose the
 * same member. The descriptor parity rows (change-kind-descriptors.test.ts)
 * cover its registries.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { ${n.descriptor} } from '../../packages/customization/src/change-kinds/index.js';

type Json = Record<string, unknown>;
type Request = Parameters<customization.DraftingModel['next']>[0];
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const EXAMPLE = 'northstar.app:entity.custom_example';
const recordType = {
  kind: 'addRecordType',
  label: 'Example',
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
};
const member = { kind: '${n.kind}', entity: EXAMPLE, label: 'Example' };
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const apply = (chain: unknown[]) =>
  customization.applyCustomizationPatches(base, chain.map(parse));
function withExample() {
  const applied = apply([recordType]);
  assert.equal(applied.status, 'applied');
  return (applied as { authored: Json }).authored;
}

test('${n.kind} applies to a record type the owner built', () => {
  assert.equal(apply([recordType, member]).status, 'applied');
});

test('${n.kind} refuses a record type the owner did not build', () => {
  const firstParty = String(
    (base.entities as Json[]).find(
      (e) => !customization.isTenantId(String(e.entityId)),
    )!.entityId,
  );
  const refused = apply([{ ...member, entity: firstParty }]);
  assert.equal(refused.status, 'refused');
  assert.equal((refused as { code: string }).code, '${n.code}');
});

test('${n.kind}: the builder form and the AI drafter propose the same member', async () => {
  const definition = normalizeApplicationPackage(withExample());
  const targets = customization.customizationTargets(
    definition as unknown as Parameters<
      typeof customization.customizationTargets
    >[0],
  );
  const offers = customization.changeKindOffers(${n.descriptor}, targets);
  const index = offers.findIndex(
    (o) => (o as { entityId: string }).entityId === EXAMPLE,
  );
  assert.ok(index >= 0, 'the builder offers the record type');
  const input = customization.changeKindFormInput(
    ${n.descriptor},
    offers[index],
    { label: 'Example' },
  );
  assert.deepEqual(input, member);
  const [built] = customization.changeKindMembers(${n.descriptor}, input, targets);

  const seen: Request[] = [];
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['${n.kind}'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const model: customization.DraftingModel = {
    modelId: '${n.slug}',
    next(request) {
      seen.push(request);
      const answer = answers[seen.length - 1];
      return Promise.resolve({
        text: answer ? '' : 'no tool',
        toolCalls: answer ? [{ id: \`c\${String(seen.length)}\`, ...answer }] : [],
      });
    },
  };
  const result = await customization.draftPatchFromRequest(
    model,
    'Add an example ${n.title.toLowerCase()}',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
`;
}

export function manifestFile(n, packet) {
  return (
    JSON.stringify(
      {
        version: 1,
        packet,
        entries: [
          {
            name: `${n.slug}-first-party-refused`,
            claim: `${n.kind} never writes onto a record type the owner did not build.`,
            file: `packages/customization/src/apply/${n.slug}.ts`,
            original: '    !isTenantId(String(entity.entityId))\n  )',
            replacement:
              '    (!isTenantId(String(entity.entityId)) && false)\n  )',
            test: { files: [`test/unit/${n.slug}-customize.test.ts`] },
            kills: [
              {
                file: `test/unit/${n.slug}-customize.test.ts`,
                name: `${n.kind} refuses a record type the owner did not build`,
                expected: "\\+ 'applied'",
              },
            ],
          },
        ],
      },
      null,
      2,
    ) + '\n'
  );
}

/** What a person must decide; each item keeps a gate red until done. */
export function nextSteps(n) {
  return (
    `next (each keeps a gate red until a person does it):\n` +
    `  1. Write the real apply in packages/customization/src/apply/${n.slug}.ts and drop unfinishedApply from the descriptor;\n` +
    `     replace every TODO in its guidance and rules (change-kind-descriptors.test.ts).\n` +
    `  2. Decide refusal.repairable and add "${n.code}: <true|false>," to EXPECTED_REPAIRABLE in\n` +
    `     test/unit/customization-ai-draft-gates.test.ts (typecheck and gate (d)).\n` +
    `  3. Add a scored case for ${n.kind} to BUILD_CASES, or write a dated, named EVAL_CASE_EXCEPTIONS entry\n` +
    `     yourself in test/agent/build-eval-cases.ts (gate (a)).\n` +
    `then run: node --import tsx --test test/unit/${n.slug}-customize.test.ts test/unit/change-kind-descriptors.test.ts test/unit/customization-ai-draft-gates.test.ts\n`
  );
}

function main(argv) {
  const args = [...argv];
  const flag = (name) => {
    const at = args.indexOf(name);
    if (at < 0) return false;
    args.splice(at, 1);
    return true;
  };
  const option = (name) => {
    const at = args.indexOf(name);
    if (at < 0) return undefined;
    const [, value] = args.splice(at, 2);
    return value;
  };
  const dryRun = flag('--dry-run');
  const noRegen = flag('--no-regen');
  const title = option('--title');
  const packetOption = option('--packet');
  const [kind] = args;
  if (!kind) {
    process.stderr.write(
      'usage: node scripts/new-change-kind.mjs <addThing|declareThing> --title "Thing" [--packet ID] [--dry-run] [--no-regen]\n',
    );
    return 2;
  }
  const n = names(kind, title);
  const packet = packetOption ?? `${n.slug.toUpperCase()}-1`;
  const created = {
    [`packages/customization/src/change-kinds/${n.slug}.ts`]: descriptorFile(n),
    [`packages/customization/src/apply/${n.slug}.ts`]: applyFile(n),
    [`test/unit/${n.slug}-customize.test.ts`]: testFile(n),
    [`test/evidence/${packet}.expected-red.json`]: manifestFile(n, packet),
  };
  const problems = [];
  for (const path of Object.keys(created))
    if (existsSync(resolve(ROOT, path))) problems.push(`${path} exists`);
  const edits = new Map();
  for (const step of insertions(n, packet)) {
    const text =
      edits.get(step.file) ?? readFileSync(resolve(ROOT, step.file), 'utf8');
    const count = text.split(step.anchor).length - 1;
    if (count !== 1) {
      problems.push(
        `${step.file}: anchor found ${count} times: ${JSON.stringify(step.anchor)}`,
      );
      continue;
    }
    edits.set(
      step.file,
      step.replace !== undefined
        ? text.replace(step.anchor, step.replace)
        : text.replace(step.anchor, step.anchor + step.text),
    );
  }
  process.stdout.write(
    `${n.kind}: descriptor ${n.descriptor}, code ${n.code}, target ${n.targetKey}, packet ${packet}\n` +
      Object.keys(created)
        .map((path) => `  create ${path}\n`)
        .join('') +
      [...edits.keys()].map((path) => `  edit   ${path}\n`).join(''),
  );
  if (problems.length) {
    process.stderr.write(problems.map((p) => `refused: ${p}\n`).join(''));
    return 1;
  }
  if (dryRun) return 0;
  for (const [path, text] of Object.entries(created))
    writeFileSync(resolve(ROOT, path), text);
  for (const [path, text] of edits) writeFileSync(resolve(ROOT, path), text);
  const touched = [...Object.keys(created), ...edits.keys()].filter((p) =>
    /\.(ts|json)$/u.test(p),
  );
  spawnSync('npx', ['prettier', '--write', ...touched], {
    cwd: ROOT,
    stdio: 'ignore',
  });
  if (!noRegen)
    spawnSync(process.execPath, ['scripts/regen-shared.mjs'], {
      cwd: ROOT,
      stdio: 'inherit',
    });
  process.stdout.write(nextSteps(n));
  return 0;
}

if (import.meta.url === `file://${process.argv[1]}`)
  process.exitCode = main(process.argv.slice(2));
