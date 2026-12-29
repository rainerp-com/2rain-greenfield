/**
 * APP-SIZE-1, cure 1: work on the whole design is done once per release, and
 * nobody sees another release, another person or a gap because of it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canonicalize,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  customizationTargets,
  readOffers,
} from '../../packages/customization/src/index.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { projectionBinding } from '../../packages/postgres-provider/src/serving-gateways.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import { itemCostFieldIds } from '../../packages/runtime/src/item-costs.js';
import {
  admitImmutableProjections,
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type LoadedRequestRuntimeDefinition,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  composeSteps,
  entity,
  link,
  recordType,
  set,
} from '../helpers/three-in-one-setup.js';
import {
  applicationShowingCosts,
  costField,
  marginField,
} from '../helpers/item-cost-people.js';

type Projections = LoadedRequestRuntimeDefinition['projections'];
const PERSON = (n: number) => `c3000000-0000-4000-8000-00000000000${String(n)}`;
const frozen = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(frozen);
    Object.freeze(value);
  }
  return value;
};
const projection = (family: string, payload: unknown) => ({
  artifactRoot: 'c'.repeat(64),
  familyId: family,
  instanceId: `northstar.test:projection.${family.split('.').at(-1)!}`,
  payload,
  payloadSchemaVersion: 'v',
  semanticDigest: 'd'.repeat(64),
});
const families = REQUEST_RUNTIME_PROJECTION_FAMILIES;
const ITEM_QUERY = {
  queries: [{ sourceEntityId: entity('item') }],
};
/** One load of a release; every load is a set of its own, as a fill makes it. */
const loaded = (
  formulaRule?: unknown,
  { admit = true } = {},
): LoadedRequestRuntimeDefinition => {
  const projections = frozen({
    agent: projection(families.agent, {}),
    catalog: projection(families.catalog, {}),
    ...(formulaRule
      ? {
          formulaRule: projection(
            'northstar.compiler:projection-family.formula-rule',
            structuredClone(formulaRule),
          ),
        }
      : {}),
    operation: projection(families.operation, { operations: [] }),
    query: projection(families.query, structuredClone(ITEM_QUERY)),
    surface: projection(families.surface, { surfaces: [] }),
  }) as unknown as Projections;
  if (admit) admitImmutableProjections(projections);
  return {
    environmentId: 'c2000000-0000-4000-8000-000000000002',
    pointer: { fence: 1, pointerId: 'c7000000-0000-4000-8000-000000000007' },
    projections,
    release: {
      contentHash: 'b'.repeat(64),
      releaseId: 'c8000000-0000-4000-8000-000000000008',
    },
    tenantId: 'c1000000-0000-4000-8000-000000000001',
  };
};
async function opened(
  definition: LoadedRequestRuntimeDefinition,
  person = 1,
): Promise<RequestRuntimeView> {
  const { tenantId, environmentId } = definition;
  let issued: RequestRuntimeView | undefined;
  await new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () =>
      Object.freeze({ environmentId, principalId: PERSON(person), tenantId }),
    ),
    { load: async () => definition },
    {
      authorize: async () => ({
        decision: 'DENY' as const,
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'v',
      }),
      readCurrentVersion: async () => ({ policyVersion: 'v' }),
    },
  ).run({}, (view) => {
    issued = view;
  });
  return issued!;
}

test('the requests of one loaded release share its text, each with a person and a request of its own', async () => {
  const release = loaded();
  const [one, two] = [await opened(release, 1), await opened(release, 2)];
  for (const family of [
    'agent',
    'catalog',
    'operation',
    'query',
    'surface',
  ] as const)
    assert.equal(
      one.projections[family].payload,
      release.projections[family].payload,
      'a request copied the release',
    );
  assert.notEqual(one, two);
  assert.deepEqual([one.principalId, two.principalId], [PERSON(1), PERSON(2)]);
  assert.notEqual(one.requestId, two.requestId);
  assert.throws(() => {
    (one.projections.surface.payload as { surfaces: unknown[] }).surfaces.push(
      {},
    );
  }, TypeError);
});

test('a set that can still change is not shared: it is refused, or each request has its own copy', async () => {
  const open = loaded(undefined, { admit: false }).projections;
  const query = { ...open.query, payload: { queries: [{}] } };
  Object.freeze(query.payload);
  assert.throws(
    () =>
      admitImmutableProjections(
        Object.freeze({ ...open, query: Object.freeze(query) }) as Projections,
      ),
    /must contain only immutable JSON values/u,
  );
  const release = loaded(undefined, { admit: false });
  const [one, two] = [await opened(release), await opened(release)];
  assert.notEqual(one.projections.query.payload, two.projections.query.payload);
  assert.notEqual(
    one.projections.query.payload,
    release.projections.query.payload,
  );
});

test('a go-live that only adds “price minus cost” withholds it at once', async () => {
  const { application } = parseCompiledApplication(applicationShowingCosts());
  const formulas = projectionBinding(
    application.compiled,
    PROJECTION_FAMILY_IDS.formulaRule,
  ).payload;
  const before = itemCostFieldIds(await opened(loaded()));
  assert.ok(before.has(costField));
  assert.ok(!before.has(marginField));
  assert.ok(
    itemCostFieldIds(await opened(loaded(formulas))).has(marginField),
    'a figure worked out from the cost is shown after the go-live',
  );
  // And rolled back, the old release says what it said.
  assert.ok(!itemCostFieldIds(await opened(loaded())).has(marginField));
});

/** A company with stages, lines, links and buttons between its types, so the
 * offers try many pairs. */
const company = () => {
  const [visits, jobs] = [entity('custom_visits'), entity('custom_jobs')];
  const named = { label: 'Name', type: 'text', required: true };
  const type = (label: string, own: string) => [
    recordType(label, [
      named,
      { label: 'Currency', type: 'currency', required: true },
      { label: 'Hours', type: 'decimal', scale: 2 },
      { label: 'Due on', type: 'date' },
    ]),
    link(own, 'Customer', entity('party')),
    {
      kind: 'declareLifecycle',
      entity: own,
      initial: 'New',
      states: [{ label: 'New' }, { label: 'Done', role: 'success' }],
      transitions: [{ label: 'Finish', from: 'New', to: 'Done' }],
    },
    {
      kind: 'addLineTable',
      entity: own,
      label: 'Lines',
      fields: [named, { label: 'Quantity', type: 'decimal', scale: 2 }],
    },
  ];
  const { authored } = composeSteps([
    {
      name: 'Two record types',
      draft: () =>
        set([
          ...type('Visits', visits),
          ...type('Jobs', jobs),
          link(jobs, 'Visit', visits, false),
        ]),
    },
  ]);
  return canonicalize(normalizeApplicationPackage(authored as never));
};

/** As plain data. A ready list with buttons brings new names for them each time
 * the offers are read; they are told by their order here, the same on both. */
const plain = (value: unknown) => {
  const order = new Map<string, string>();
  const text = JSON.stringify(value).replace(
    /(:action\.custom_|"revisionId":")([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})/gu,
    (_, before: string, id: string) => {
      if (!order.has(id)) order.set(id, `new-${String(order.size + 1)}`);
      return before + order.get(id)!;
    },
  );
  return JSON.parse(text) as unknown;
};

test('what Customize offers is whole on a frozen release, and trying the pairs changes nothing of it', () => {
  const text = company();
  const said: unknown[] = [];
  const error = console.error;
  console.error = (...words: unknown[]) => void said.push(words[0]);
  try {
    // A write that is forgotten throws here, and hides its form.
    const { targets, whole } = readOffers(
      parseNormalizedApplicationPackageJson(
        new TextEncoder().encode(text),
      ) as never,
    );
    assert.deepEqual(said, []);
    assert.ok(whole);
    assert.ok(targets.documentGenerations?.length, 'no button is offered');
    assert.ok(targets.boards?.length, 'no board is offered');
    // And here it would show: this design can be written.
    const open = JSON.parse(text) as never;
    assert.deepEqual(plain(customizationTargets(open)), plain(targets));
    assert.equal(canonicalize(open), text, 'an offer wrote into the design');
    // Shared by everybody who opens the page, so nobody can change it.
    assert.throws(() => {
      (targets.lists as unknown[]).push({});
    }, TypeError);
  } finally {
    console.error = error;
  }
});

test('offers with a form that could not be read are said to be so, and are not kept', () => {
  // A design that does not bind: its lists of what can be billed are left out.
  const definition = JSON.parse(company()) as { modules?: unknown };
  delete definition.modules;
  const error = console.error;
  console.error = () => undefined;
  try {
    assert.equal(readOffers(definition as never).whole, false);
  } finally {
    console.error = error;
  }
});
