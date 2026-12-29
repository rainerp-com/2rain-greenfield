/**
 * STARTER-INSTALL-1: the six steps of the first starter, drafted by the
 * Builder's own functions one after another on one application, and each
 * recorded change read back as the step it is.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  DISTRIBUTION_STARTER,
  READY_ROLES,
  STARTERS,
} from '../../packages/domain/src/starters/index.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  builderStarter,
  createdRecordTypes,
  draftLinkedDocument,
  draftReceiptPayable,
  draftSettlement,
  matchesLinkedDocument,
  parseCustomizationPatch,
  pinCompiledPostings,
  preparePatchForRecording,
  savedStarterStep,
  starterChoices,
  starterInvites,
  starterNames,
  starterProgress,
  requestedStarterStep,
  type StarterChange,
  type StarterChoices,
  type StarterDefinition,
  type StarterNames,
} from '../../packages/customization/src/index.js';

// The six steps the signed-in Builder takes, as before STARTER-2.
const starter: StarterDefinition = builderStarter(DISTRIBUTION_STARTER);
const NS = 'northstar.app';
const app = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;

/** What the Builder drafts for one form's choices. */
function draft(authored: unknown, choices: StarterChoices) {
  const { label, charge, receipt, document } = choices;
  return charge
    ? draftReceiptPayable(authored, label, {
        ...charge,
        prefix: charge.prefix!,
        product: charge.product!,
      })
    : receipt
      ? draftSettlement(authored, label, receipt)
      : draftLinkedDocument(
          authored,
          `${NS}:entity.${starter.on}`,
          label,
          'exactDecimal',
          document!,
        );
}

function installAll(names: Readonly<Record<string, StarterNames>> = {}) {
  let authored = app();
  const live = new Map<string, readonly string[]>();
  const saved: { id: string; base: unknown; change: unknown }[] = [];
  for (const step of starter.steps) {
    const chosen = names[step.id] ?? starterNames(step);
    const choices = starterChoices(NS, step, chosen, live);
    assert.ok(choices, step.id + ' is not open');
    const parsed = parseCustomizationPatch(draft(authored, choices));
    assert.equal(parsed.status, 'parsed', step.id + JSON.stringify(parsed));
    assert.ok(parsed.status === 'parsed');
    const applied = applyCustomizationPatches(
      authored,
      [parsed.patch],
      undefined,
      true,
    );
    assert.ok(
      applied.status === 'applied',
      step.id + ': ' + JSON.stringify(applied),
    );
    const change = pinCompiledPostings(
      preparePatchForRecording(parsed.patch),
      normalizeApplicationPackage(applied.authored),
    );
    assert.ok(change, step.id + ' has no recorded change');
    assert.ok(
      matchesLinkedDocument(authored, change),
      step.id + ' is not a shape the staff worker admits',
    );
    assert.deepEqual(savedStarterStep(NS, step, change, live), chosen);
    saved.push({ id: step.id, base: authored, change });
    live.set(
      step.id,
      createdRecordTypes(NS, change).map((one) => one.entityId),
    );
    authored = applied.authored as Record<string, unknown>;
  }
  return { live, saved };
}

const installed = installAll();
const change = (
  id: string,
  over: Partial<StarterChange> = {},
): StarterChange => ({
  patchId: id,
  change: installed.saved.find((one) => one.id === id)!.change,
  live: true,
  ...over,
});
/** Record types active once `ids` are live. */
const activeTypes = (...ids: string[]) =>
  new Map(
    ids.flatMap((id) =>
      createdRecordTypes(NS, change(id).change).map(
        (one) => [one.entityId, one.label] as const,
      ),
    ),
  );
const states = (
  active: ReadonlyMap<string, string>,
  changes: readonly StarterChange[],
) =>
  starterProgress(NS, starter, active, changes).steps.map((one) => one.state);

test('all six steps fit one application, in shapes the Builder clicks', () => {
  assert.equal(installed.saved.length, 6);
});

test('the steps are recognised under other names, and nothing else is', () => {
  const names = {
    'purchase-orders': { name: 'Buying' },
    'supplier-payments': { name: 'Paid out', second: 'Used on', prefix: 'OUT' },
    'sales-orders': { name: 'Selling', second: 'Charges', prefix: 'C1' },
  };
  // Each recorded change is read back under its names inside installAll.
  const renamed = installAll(names);
  const buying = renamed.saved[0]!.change;
  // The same change with one choice altered is no step of the starter.
  const altered = (edit: (text: string) => string) =>
    JSON.parse(edit(JSON.stringify(buying))) as unknown;
  const first = starter.steps[0]!;
  const none = new Map<string, readonly string[]>();
  assert.deepEqual(savedStarterStep(NS, first, buying, none), {
    name: 'Buying',
  });
  for (const [from, to] of [
    ['"supply"', '"demand"'],
    ['"Unit price"', '"Price each"'],
    ['entity.party', 'entity.item'],
    ['"Order lines"', '"Rows"'],
  ] as const) {
    const other = altered((text) => text.replaceAll(from, to));
    assert.notDeepEqual(other, buying);
    assert.equal(
      savedStarterStep(NS, first, other, none),
      null,
      'a change with ' + to + ' was read as the step',
    );
  }
  for (const [index, step] of starter.steps.entries())
    for (const [at, saved] of installed.saved.entries())
      assert.equal(
        savedStarterStep(NS, step, saved.change, installed.live) !== null,
        index === at,
        `${saved.id} read as ${step.id}`,
      );
});

test('a step is shown live only when its change went live and its records are there', () => {
  const first = 'purchase-orders';
  assert.deepEqual(states(new Map(), []), [
    'open',
    'closed',
    'closed',
    'closed',
    'open',
    'closed',
  ]);
  assert.deepEqual(
    starterProgress(NS, starter, new Map(), []).steps.map((one) => one.reason),
    [
      undefined,
      'Opens once Purchase orders is live.',
      'Opens once Goods receipts and Purchase orders are live.',
      'Opens once Supplier bills is live.',
      undefined,
      'Opens once Sales orders is live.',
    ],
  );
  assert.deepEqual(states(activeTypes(first), [change(first)]).slice(0, 3), [
    'live',
    'open',
    'closed',
  ]);
  // Approved and sent, but not switched on: a record type of that name that
  // came another way does not make the step live, nor opens the next one.
  const sent = change(first, {
    live: false,
    request: { status: 'APPROVED', sentence: 'Approved.' },
  });
  assert.deepEqual(states(activeTypes(first), [sent]).slice(0, 2), [
    'waiting',
    'closed',
  ]);
  // Went live once, and its record type is gone since.
  assert.deepEqual(states(new Map(), [change(first)]).slice(0, 2), [
    'open',
    'closed',
  ]);
  for (const [status, state] of [
    ['REQUESTED', 'waiting'],
    ['PREPARED', 'decision'],
    ['REFUSED', 'refused'],
    ['EXPIRED', 'refused'],
    ['WITHDRAWN', 'refused'],
    ['UNATTENDED', 'refused'],
    ['NOT_LIVE', 'refused'],
  ] as const)
    assert.equal(
      states(new Map(), [
        change(first, { live: false, request: { status, sentence: status } }),
      ])[0],
      state,
      status,
    );
  assert.equal(states(new Map(), [change(first, { live: false })])[0], 'saved');
  // Every step live.
  const ids = starter.steps.map((step) => step.id);
  assert.deepEqual(
    states(activeTypes(...ids), ids.map((id) => change(id)).reverse()),
    ids.map(() => 'live'),
  );
});

test('a renamed record type keeps its step live under its new name', () => {
  const active = activeTypes('purchase-orders');
  const [id] = [...active.keys()];
  active.set(id!, 'Buying');
  const { steps } = starterProgress(NS, starter, active, [
    change('purchase-orders'),
  ]);
  assert.equal(steps[0]!.state, 'live');
  assert.equal(steps[0]!.names.name, 'Buying');
});

test('names a step may not take are refused in plain words', () => {
  const active = activeTypes('purchase-orders');
  const progress = starterProgress(NS, starter, active, [
    change('purchase-orders'),
  ]);
  const taken = new Set(active.keys());
  const ask = (step: string, names: StarterNames) => {
    const made = requestedStarterStep(NS, starter, progress, taken, {
      step,
      ...names,
    });
    return 'refusal' in made ? made.refusal : 'accepted';
  };
  assert.equal(
    ask('goods-receipts', { name: ' purchase ORDERS ' }),
    'The name “purchase ORDERS” is already used in this app. Choose another name.',
  );
  assert.equal(
    ask('sales-orders', { name: 'Sales', second: 'sales', prefix: 'INV' }),
    'Give the two record types different names.',
  );
  assert.match(
    ask('sales-orders', { name: 'Sales', second: 'Bills', prefix: 'inv' }),
    /starts with a capital letter/u,
  );
  assert.match(
    ask('purchase-orders', { name: 'Purchase orders 2' }),
    /already live as Purchase orders/u,
  );
  assert.equal(ask('goods-receipts', { name: 'Goods receipts' }), 'accepted');
});

test('the starters shipped beside the application are the declared ones', () => {
  assert.deepEqual(
    JSON.parse(readFileSync('apps/web/release/starters.json', 'utf8')),
    STARTERS,
    'run node --import tsx apps/web/scripts/generate-starters.ts',
  );
  assert.deepEqual(
    JSON.parse(readFileSync('apps/web/release/ready-roles.json', 'utf8')),
    READY_ROLES,
    'run node --import tsx apps/web/scripts/generate-starters.ts',
  );
});

test('Today offers the starter to an empty application and while it is unfinished, not beside a design of one’s own', () => {
  const steps = starter.steps.map((step) => step.id);
  const own: StarterChange = {
    patchId: 'own',
    live: true,
    change: {
      kind: 'changeSet',
      patches: [{ kind: 'addRecordType', label: 'Site visits' }],
    },
  };
  const invites = (changes: readonly StarterChange[]) =>
    starterInvites(NS, starter, changes);
  assert.equal(invites([]), 0);
  assert.equal(invites([{ ...own, live: false }]), 0);
  assert.equal(invites([own]), null);
  assert.equal(invites([own, change(steps[0]!)]), 1);
  assert.equal(invites(steps.map((id) => change(id)).reverse()), null);
});
