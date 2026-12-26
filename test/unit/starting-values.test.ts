/**
 * LOOKUP-KEEP-1: a field that starts from a linked record, as Customize, the
 * compiler and the exact arithmetic see it. What it does on PostgreSQL is in
 * test/postgres/starting-values.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { bindLineTotals } from '../../packages/canonical-model/src/line-totals.js';
import { standardCostFieldIds } from '../../packages/canonical-model/src/item-costs.js';
import {
  fieldsWithheldFrom,
  guardedFieldIds,
} from '../../packages/runtime/src/agreed-prices.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  type CurrentPolicyGateway,
} from '../../packages/runtime/src/request-runtime-view.js';
import {
  pinnedViewOf,
  readRightRelease,
  VISIT_BOOKING_DETAIL,
  VISIT_BOOKINGS,
  VISIT_GET,
  VISIT_READ,
} from '../helpers/read-right-fixture.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import {
  declaresStartingValues,
  STARTING_VALUE_OPERATION_READER,
  type CompiledStartingValue,
} from '../../packages/canonical-model/src/starting-value-schema.js';
import {
  markUpRowFor,
  notTypedOver,
  sameStartingValue,
  startingValueOf,
  StartingValueRefusal,
  typedOver,
  type StartingValueSources,
} from '../../packages/canonical-model/src/starting-value.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  changeKindFormInput,
  startingValueKind,
} from '../../packages/customization/src/change-kinds/index.js';
import {
  startingValueChangeSentences,
  startingValueOffers,
} from '../../packages/customization/src/starting-value-offers.js';
import {
  AMOUNT,
  BANDS,
  changeSet,
  entity,
  field,
  HOURLY,
  hourlyRule,
  JOBS,
  LABOUR,
  OWN_PRICE,
  PARTS_TOTAL,
  relation,
  SELLING,
  sellingRule,
  startingPatches,
} from '../helpers/starting-values-fixture.js';

type Json = Record<string, unknown>;
const base = JSON.parse(
  readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
) as Json;
const parse = (input: unknown) => {
  const parsed = customization.parseCustomizationPatch(input);
  assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
  return (parsed as { patch: customization.CustomizationPatch }).patch;
};
const TYPES = changeSet(startingPatches());
const apply = (...changes: unknown[]) =>
  customization.applyCustomizationPatches(base, [TYPES, ...changes].map(parse));
const authored = (...changes: unknown[]) => {
  const applied = apply(...changes);
  assert.equal(
    applied.status,
    'applied',
    JSON.stringify(applied).slice(0, 500),
  );
  return (applied as { authored: Json }).authored;
};
const refused = (...changes: unknown[]) => {
  const outcome = apply(...changes);
  assert.equal(outcome.status, 'refused');
  return (outcome as { message: string }).message;
};
const normal = (source: Json) =>
  normalizeApplicationPackage(structuredClone(source) as never);
const reader = (source: Json) =>
  Math.max(0, ...postingOperationReaderFloors(normal(source)));

const NAMES = {
  source: 'Cost of Material',
  otherwise: 'Set amount',
  bands: 'Markups',
  upTo: 'Cost up to',
  atLeast: 'List price of Material',
};
const rule = (over: Partial<CompiledStartingValue> = {}) =>
  ({
    kind: 'start',
    fieldId: 'f',
    relationId: 'r',
    sourceFieldId: 's',
    basisFieldId: 'b',
    referenceValueFieldId: 'k',
    names: NAMES,
    decimal: { precision: 20, scale: 2 },
    ...over,
  }) as CompiledStartingValue;
const bands = [
  { upTo: null, percent: '35' },
  { upTo: '50', percent: '60' },
];
const marked = (sources: StartingValueSources, rows = bands) =>
  startingValueOf(
    rule({ bands: { entityId: 't', upToFieldId: 'u', percentFieldId: 'p' } }),
    { bands: rows, ...sources },
  );

test('a mark-up by bands, exact to the cent', () => {
  assert.deepEqual(marked({ source: '20.00' }), {
    value: '32',
    basis: 'Cost of Material 20.00 plus 60 %',
  });
  for (const [cost, sells] of [
    ['50', '80'],
    ['50.00', '80'],
    ['50.01', '67.51'],
    ['100', '135'],
    ['0', '0'],
    ['0.01', '0.02'],
  ])
    assert.equal(marked({ source: cost! }).value, sells, cost);
});

test('the list price only when it is higher, and alone where no cost is known', () => {
  assert.equal(marked({ source: '100', atLeast: '134.99' }).value, '135');
  assert.deepEqual(marked({ source: '100', atLeast: '140' }), {
    value: '140',
    basis: 'List price of Material',
  });
  assert.equal(marked({ source: '100', atLeast: '135.00' }).value, '135');
  assert.equal(marked({ source: null, atLeast: '140' }).value, '140');
  assert.deepEqual(marked({ source: null }), {
    value: null,
    basis: 'Nothing in “Cost of Material”',
  });
});

test('two rows for one cost, or a row without a percentage, are refused without an amount', () => {
  const twice = [...bands, { upTo: '50.00', percent: '70' }];
  assert.throws(
    () => marked({ source: '20' }, twice),
    (error: Error) =>
      error instanceof StartingValueRefusal &&
      /Two records of “Markups” have the same “Cost up to”, or none/u.test(
        error.message,
      ) &&
      !/\d/u.test(error.message),
  );
  // The same limit twice does not matter for a cost another row covers.
  assert.equal(marked({ source: '100' }, twice).value, '135');
  assert.throws(
    () => marked({ source: '100' }, [bands[0]!, { upTo: null, percent: '1' }]),
    /have the same “Cost up to”, or none/u,
  );
  assert.equal(
    marked({ source: '9' }, [{ upTo: null, percent: '-100' }]).value,
    '0',
  );
  for (const source of ['9', '0'])
    assert.throws(
      () => marked({ source }, [{ upTo: null, percent: '-100.01' }]),
      /takes off more than everything/u,
    );
  assert.throws(
    () => markUpRowFor([{ upTo: null, percent: null }], '1', NAMES),
    StartingValueRefusal,
  );
  assert.deepEqual(marked({ source: '51' }, [bands[1]!]), {
    value: null,
    basis: 'No record of “Markups” covers it',
  });
});

test('otherwise, an agreed 0.00, and what is too large', () => {
  const plain = (sources: StartingValueSources) =>
    startingValueOf(rule(), { otherwise: '95.00', ...sources });
  assert.deepEqual(plain({ source: null }), {
    value: '95',
    basis: 'Set amount',
  });
  assert.equal(plain({ source: '0.00' }).value, '0');
  assert.equal(plain({ source: '85.00' }).basis, 'Cost of Material');
  assert.throws(
    () =>
      startingValueOf(rule({ decimal: { precision: 4, scale: 2 } }), {
        source: '100',
      }),
    StartingValueRefusal,
  );
});

test('the same amount is the same, however it is written', () => {
  assert.ok(sameStartingValue('85', '85.00'));
  assert.ok(!sameStartingValue('85', '85.01'));
  assert.ok(!sameStartingValue(null, '0'));
  const typed = typedOver({ value: '85', basis: 'Hourly price of Customer' });
  assert.equal(typed, 'Typed over: Hourly price of Customer');
  assert.equal(notTypedOver(typed), 'Hourly price of Customer');
});

test('the shipped application holds nothing new, and a design without the rule neither', () => {
  assert.equal(declaresStartingValues(base), false);
  assert.equal(declaresStartingValues(authored()), false);
  assert.ok(reader(authored()) < STARTING_VALUE_OPERATION_READER);
});

test('the rule asks for reader 211, and is taken off again', () => {
  const ruled = authored(hourlyRule, sellingRule);
  assert.equal(declaresStartingValues(ruled), true);
  assert.ok(reader(ruled) >= STARTING_VALUE_OPERATION_READER);
  const off = authored(hourlyRule, {
    kind: 'declareStartingValue',
    entity: hourlyRule.entity,
    fieldId: HOURLY,
    remove: 'yes',
  });
  assert.equal(declaresStartingValues(off), false);
  // Set again: the two evidence fields are found where they were.
  assert.equal(
    declaresStartingValues(
      authored(
        hourlyRule,
        {
          kind: 'declareStartingValue',
          entity: hourlyRule.entity,
          fieldId: HOURLY,
          remove: 'yes',
        },
        hourlyRule,
      ),
    ),
    true,
  );
});

test('a yes/no starts from the yes/no of a linked record', () => {
  const urgent = { label: 'Urgent', type: 'yesNo' };
  const fields = changeSet(
    [entity('party'), entity(JOBS)].map((on) => ({
      kind: 'addField',
      entity: on,
      field: urgent,
    })),
  );
  const starts = {
    kind: 'declareStartingValue',
    entity: entity(JOBS),
    fieldId: field(`${JOBS}_urgent`),
    from: `${relation(`${JOBS}_customer`)} ${field('custom_party_urgent')}`,
  };
  const offer = startingValueOffers(authored(fields)).find(
    ({ fieldId }) => fieldId === starts.fieldId,
  );
  assert.ok(offer?.sources.some(({ value }) => value === starts.from));
  const ruled = authored(fields, starts);
  const kind = (id: string) =>
    (
      (ruled.fields as Json[]).find(({ fieldId }) => fieldId === id)
        ?.fieldType as Json | undefined
    )?.kind;
  assert.equal(kind(starts.fieldId), 'booleanFieldType');
  assert.equal(kind(`${starts.fieldId}_looked_up`), 'booleanFieldType');
  assert.equal(kind(`${starts.fieldId}_comes_from`), 'textFieldType');
});

test('the evidence is on the page, and on no form and in no list', () => {
  const ruled = authored(hourlyRule, sellingRule);
  const surfaces = ruled.surfaces as Json[];
  const evidence = /_(?:looked_up|comes_from)"/u;
  for (const surface of surfaces) {
    if (!String(surface.surfaceId).includes(`${JOBS}_`)) continue;
    const { form, list, documentEditor, composition } = surface as Record<
      string,
      Json | undefined
    >;
    assert.doesNotMatch(
      JSON.stringify([form ?? 0, documentEditor ?? 0, list?.columns ?? 0]),
      evidence,
      String(surface.surfaceId),
    );
    if (String(surface.surfaceId).endsWith(`${JOBS}_detail`))
      assert.match(JSON.stringify(composition), evidence);
  }
});

test('what cannot hold is refused in words', () => {
  assert.match(
    refused({
      ...hourlyRule,
      from: `${relation(`${JOBS}_customer`)} ${HOURLY}`,
    }),
    /is not a field of the record this link points to/u,
  );
  assert.match(
    refused({ ...hourlyRule, from: `${relation(`${JOBS}_customer`)} none` }),
    /Choose from the listed fields/u,
  );
  assert.match(
    refused({ ...sellingRule, atLeast: hourlyRule.from }),
    /another field of the same linked record/u,
  );
  assert.match(
    refused({ ...hourlyRule, otherwise: hourlyRule.from }),
    /not both/u,
  );
  assert.match(refused(hourlyRule, hourlyRule), /already starts as this/u);
  assert.match(
    refused(LABOUR, { ...hourlyRule, fieldId: LABOUR.value.fieldId }),
    /not also computed/u,
  );
  const usd = {
    kind: 'addField',
    entity: 'northstar.app:entity.party',
    field: {
      label: 'Price in dollars',
      type: 'money',
      currency: { kind: 'fixed', code: 'USD' },
    },
  };
  assert.match(
    refused(usd, {
      ...hourlyRule,
      from: `${relation(`${JOBS}_customer`)} northstar.app:field.custom_party_price_in_dollars`,
    }),
    /not in the currency or unit of Hourly price; nothing is converted/u,
  );
});

test('a role that reads the job and not its customer stops the rule, in words', () => {
  const jobs = authored(LABOUR, hourlyRule) as Json & {
    staffRoles: Json[];
    queries: { queryId: string; permission: { targetId: string } }[];
  };
  const read = jobs.queries.find(({ queryId }) =>
    queryId.endsWith(`query.${JOBS}_get`),
  )!.permission.targetId;
  const bound = (role: readonly string[] | null) => {
    const copy = structuredClone(jobs);
    if (role)
      copy.staffRoles.push({
        ...structuredClone(copy.staffRoles[0]!),
        roleKey: 'job-reader',
        label: 'Job reader',
        applicationPermissions: [...role].sort(),
      });
    return bindLineTotals(normal(copy) as never);
  };
  assert.equal(bound(null).status, 'bound');
  const refusal = bound([read]);
  assert.equal(refusal.status, 'refused');
  assert.match(
    JSON.stringify(refusal),
    /Everyone who can see Hourly price must be able to see Hourly price on/u,
  );
});

test('a total of started prices may stand on the job, and a formula reads one', () => {
  const ruled = authored(LABOUR, AMOUNT, hourlyRule, sellingRule, PARTS_TOTAL);
  assert.equal(declaresStartingValues(ruled), true);
});

test('the form and the assistant draft the same member', () => {
  const targets = customization.customizationTargets(
    normal(authored()) as never,
  );
  const offers = targets.startingValueOffers ?? [];
  const offer = offers.find((one) => one.fieldId === HOURLY);
  assert.ok(offer);
  assert.deepEqual(
    offer.sources.map(({ value }) => value),
    // MARKUP-1: beside the linked record, another amount of the job itself.
    [hourlyRule.from, `this ${LABOUR.value.fieldId}`],
  );
  assert.deepEqual(
    changeKindFormInput(startingValueKind, offer, {
      from: hourlyRule.from,
      otherwiseAmount: '95.00',
    }),
    hourlyRule,
  );
  const selling = offers.find((one) => one.fieldId === SELLING)!;
  assert.ok(selling.sources.some(({ value }) => value === sellingRule.from));
  assert.deepEqual(
    selling.markUps.map(({ value }) => value),
    [sellingRule.markUp],
  );
  assert.ok(selling.markUps[0]!.label.startsWith('Markups: '));
  assert.ok(BANDS && OWN_PRICE);
});

test('the approver reads what it starts as, and that it then stays', () => {
  const before = normal(authored()) as unknown as Json;
  const after = normal(authored(hourlyRule, sellingRule)) as unknown as Json;
  const text = startingValueChangeSentences(before, after).join('\n');
  assert.match(
    text,
    /“Hourly price” on Jobs starts as “Hourly price of Customer”; where there is none, 95\.00\. It is filled in when a record is saved with the field empty/u,
  );
  assert.match(
    text,
    /“Selling price” on Parts starts as “Cost of Material” with the mark-up of “Markups” .*, or “List price of Material” if higher\./u,
  );
  assert.match(text, /changes no saved record/u);
  assert.deepEqual(startingValueChangeSentences(after, after), []);
});

test('whoever takes the rule off reads what stays hidden', () => {
  const on = (one: Json) => normal(authored(one)) as unknown as Json;
  const off = (one: Json) =>
    startingValueChangeSentences(
      on(one),
      normal(authored()) as unknown as Json,
    ).join('\n');
  // A price agreed with a customer guards the amount itself.
  assert.match(
    off(hourlyRule),
    /“Hourly price” on Jobs no longer starts as .* Saved records keep their values\. What it started as until now stays hidden: .* sees neither this field nor what shows where it came from, on new records too\./u,
  );
  // What was looked up on a type the company built guards what tells it.
  assert.match(
    off(sellingRule),
    /What shows where a saved value came from stays hidden from a person who may not read the records it was looked up in\. The value itself is shown/u,
  );
});

test('a sum of the amounts, and a count of the lines above one, are guarded as the amount is', () => {
  const N = 'northstar.app:';
  const item = `${N}entity.item`;
  const cost = standardCostFieldIds(item)[0]!;
  const view = {
    projections: {
      query: {
        payload: {
          queries: [
            { sourceEntityId: item },
            {
              rollups: [
                {
                  fieldId: 'dear',
                  operator: 'count',
                  filter: { left: { kind: 'field', fieldId: 'f' } },
                },
                { fieldId: 'sum', operator: 'sum', aggregandFieldId: 'f' },
                { fieldId: 'all', operator: 'count' },
              ],
            },
          ],
        },
      },
      operation: {
        payload: {
          operations: [
            {
              inputContract: {
                resolvedValues: [rule({ sourceFieldId: cost })],
              },
            },
          ],
        },
      },
      surface: { payload: {} },
    },
  } as never;
  const guarded = guardedFieldIds(view);
  for (const id of ['f', 'b', 'k', 'sum', 'dear'])
    assert.ok(guarded.has(id), id);
  assert.ok(!guarded.has('all'));
});

test('where a value came from is asked of the right that reads that record, not its bookings', async () => {
  // A Visit with a calendar has a second single-record read, for its bookings,
  // that stands first and asks a right of its own.
  const pinned = pinnedViewOf(readRightRelease()).projections;
  const digest = 'a'.repeat(64);
  const family = (familyId: string, payload: unknown) =>
    ({
      artifactRoot: digest,
      familyId,
      instanceId: 'one',
      payload,
      payloadSchemaVersion: 'v1',
      semanticDigest: digest,
    }) as never;
  const identity = {
    tenantId: randomUUID(),
    environmentId: randomUUID(),
    principalId: randomUUID(),
  };
  const told = async (rights: readonly string[]) => {
    const policy = {
      readCurrentVersion: async () => ({ policyVersion: '1' }),
      authorize: async ({ permissionId }: { permissionId: string }) => ({
        decision: rights.includes(permissionId) ? 'ALLOW' : 'DENY',
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: '1',
      }),
    } as unknown as CurrentPolicyGateway;
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      new AuthenticatedRequestEntryAdapter(async () => identity as never),
      {
        load: async () => ({
          ...identity,
          pointer: { fence: 1, pointerId: randomUUID() },
          release: { contentHash: digest, releaseId: randomUUID() },
          projections: {
            agent: family(REQUEST_RUNTIME_PROJECTION_FAMILIES.agent, {}),
            catalog: family(REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog, {}),
            operation: family(
              REQUEST_RUNTIME_PROJECTION_FAMILIES.operation,
              pinned.operation.payload,
            ),
            query: family(
              REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
              pinned.query.payload,
            ),
            surface: family(
              REQUEST_RUNTIME_PROJECTION_FAMILIES.surface,
              pinned.surface.payload,
            ),
          },
          formerStarts: [
            {
              entityId: 'part',
              fieldId: 'price',
              basisFieldId: 'comes_from',
              referenceValueFieldId: 'looked_up',
              sources: ['northstar.app:entity.custom_visit'],
              from: ['cost'],
              copies: [],
              markUp: [],
              prices: [],
            },
          ],
        }),
      },
      policy,
    );
    return entry.run({} as never, async (view) => {
      const hidden = await fieldsWithheldFrom(policy, view, [
        'price',
        'comes_from',
        'looked_up',
      ]);
      return ['price', 'comes_from', 'looked_up'].filter(
        (id) => !hidden.has(id),
      );
    });
  };
  const queries = (
    pinned.query.payload as { queries: { queryId: string }[] }
  ).queries.map(({ queryId }) => queryId);
  assert.ok(queries.indexOf(VISIT_BOOKING_DETAIL) < queries.indexOf(VISIT_GET));
  assert.deepEqual(await told([VISIT_BOOKINGS]), ['price']);
  assert.deepEqual(await told([VISIT_READ]), [
    'price',
    'comes_from',
    'looked_up',
  ]);
});
