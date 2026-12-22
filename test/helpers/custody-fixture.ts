import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  CUSTODY_CAPABILITY,
  type CustodyBinding,
} from '../../packages/canonical-model/src/custody.js';
import {
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import * as customization from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { compileOpenItems } from './open-item-fixture.js';
import { withoutDocumentPosting } from './without-document-posting.js';
import type { Authored } from './line-totals-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

const ns = 'northstar.app:';
const id = (prefix: string, local: string) => ns + prefix + '.custom_' + local;
const entity = (name: string) => id('entity', name);
const field = (name: string, label: string) => id('field', name + '_' + label);
const relation = (name: string, label: string) =>
  id('relation', name + '_' + label);
const query = (name: string) => id('query', name + '_get');

export const custodySources = [
  {
    name: 'dispatch',
    header: 'dispatch',
    count: 'units',
    date: 'handover',
    holder: 'recipient',
    kind: 'article',
    direction: 'out',
  },
  {
    name: 'intake_detail',
    header: 'waybill',
    count: 'pieces',
    date: 'arrival',
    holder: 'carrier',
    kind: 'fixture',
    direction: 'in',
  },
] as const;

export function custodyFixture() {
  const type = (label: string, fields: unknown[]) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields,
  });
  const text = (label: string) => ({ label, type: 'text' });
  const link = (name: string, label: string, target: string) => ({
    kind: 'addLink',
    entity: entity(name),
    label,
    target: entity(target),
  });
  const point = (name: string, label: string) => ({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: entity(name) },
    fieldId: field(name, label),
    label,
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
  });
  const lifecycle = (name: string) => ({
    kind: 'declareLifecycle',
    entity: entity(name),
    initial: 'Ready',
    states: [{ label: 'Ready' }, { label: 'Closed' }],
    transitions: [{ label: 'Close', from: 'Ready', to: 'Closed' }],
  });
  const patches: unknown[] = [
    type('Partner', [text('Name')]),
    type('Rack kind', [text('Measure')]),
    type('Holding', [text('Direction')]),
    type('Handback', [
      text('Action'),
      { label: 'Delta', type: 'decimal', scale: 0, required: true },
      text('Recorder'),
      text('Source'),
      text('Detail'),
      text('Issue'),
    ]),
    link('holding', 'Holder', 'partner'),
    link('holding', 'Kind', 'rack_kind'),
    link('handback', 'Holding', 'holding'),
    point('handback', 'occurred'),
    type('Waybill', [text('Name')]),
    lifecycle('waybill'),
  ];
  for (const x of custodySources) {
    patches.push(
      type(x.name.replaceAll('_', ' '), [
        text('Name'),
        { label: x.count, type: 'number' },
        text('Explanation'),
      ]),
      link(x.header, x.holder, 'partner'),
      link(x.name, x.kind, 'rack_kind'),
      link(x.name, 'Lot', 'handback'),
      point(x.name, x.date),
    );
    if (x.header === x.name) patches.push(lifecycle(x.name));
    else patches.push(link(x.name, 'Waybill', 'waybill'));
  }
  const base = withoutDocumentPosting(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  );
  const result = customization.applyCustomizationPatches(
    base,
    patches.map((p) => customization.CustomizationPatchSchema.parse(p)),
  );
  assert.ok(
    result.status === 'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  const a = result.authored as Authored;
  const child = (id: string) => {
    const r = a.relations.find((v: Authored) => v.relationId === id);
    r.ownership = 'parentScopedChild';
    r.required = true;
    const source = a.entities.find(
      (e: Authored) => e.entityId === r.sourceEntity.targetId,
    );
    const parent = a.entities.find(
      (e: Authored) => e.entityId === r.targetEntity.targetId,
    );
    for (const item of [...a.queries, ...a.surfaces, ...a.operations]) {
      if (item.module?.targetId === source.module.targetId)
        item.module = parent.module;
    }
    source.module = parent.module;
    source.orderKey = parent.orderKey + 1;
    for (const surface of a.surfaces) {
      if (surface.list)
        surface.list.columns = surface.list.columns.filter(
          (col: Authored) => col.field !== id,
        );
      if (surface.composition)
        surface.composition.fields = surface.composition.fields.filter(
          (col: Authored) => col.field !== id,
        );
    }
  };
  child(relation('handback', 'holding'));
  child(relation('intake_detail', 'waybill'));
  const detail = a.surfaces.find(
    (surface: Authored) =>
      surface.surfaceId === id('surface', 'holding_detail'),
  );
  detail.composition.fields.push({
    columnId: id('column', 'holding_outstanding'),
    label: 'Outstanding',
    field: field('holding', 'balance'),
    orderKey:
      Math.max(
        0,
        ...detail.composition.fields.map((c: Authored) => c.orderKey),
      ) + 10,
  });
  detail.composition.children.push({
    columns: ['occurred', 'action', 'delta', 'recorder'].map(
      (label, index) => ({
        columnId: id('column', 'handback_history_' + label),
        field: field('handback', label),
        label,
        orderKey: (index + 1) * 10,
      }),
    ),
    datasetId: id('dataset', 'handback_history'),
    label: 'Dated history',
    orderKey: 10,
    parent: {
      relationId: relation('handback', 'holding'),
      value: { source: 'record', field: 'recordId' },
      ownership: 'parentScopedChild',
    },
    presentation: { selection: 'none', compact: 'scrollTable' },
    query: {
      kind: 'queryReference',
      schemaVersion: 'v6',
      targetId: id('query', 'handback_list'),
    },
    sort: [{ fieldId: field('handback', 'occurred'), direction: 'ascending' }],
  });
  a.rollups = [
    ...(a.rollups ?? []),
    {
      schemaVersion: 'v6',
      fieldId: field('holding', 'balance'),
      entityId: entity('holding'),
      label: 'Outstanding',
      relationId: relation('handback', 'holding'),
      operator: 'sum',
      aggregandFieldId: field('handback', 'delta'),
      maximumLines: 100,
      materialize: 'onRead',
    },
  ];
  a.operations = a.operations.filter(
    (o: Authored) =>
      ![entity('handback'), entity('holding')].includes(
        o.effect.entity?.targetId,
      ),
  );
  for (const name of ['holding', 'handback']) {
    const assertion = a.assertions.find(
      (item: Authored) => item.invocation.query?.targetId === query(name),
    );
    assertion.invocation.query.targetId = id('query', name + '_list');
    assertion.evidenceKinds = ['provider'];
  }
  const protectedOps = new Set(
    ['holding', 'handback'].flatMap((n) =>
      ['create', 'update', 'archive', 'restore'].map((v) =>
        id('operation', n + '_' + v),
      ),
    ),
  );
  for (const surface of a.surfaces) {
    if (Array.isArray(surface.operationBindings))
      surface.operationBindings = surface.operationBindings.filter(
        (o: Authored) => !protectedOps.has(o.operation?.targetId),
      );
  }
  for (const x of custodySources) {
    const operand = (source: string, n: string, target: string) => ({
      relationId: relation(source, n),
      queryId: query(target),
    });
    for (const action of ['issue', 'return', 'forfeit'] as const) {
      const binding: CustodyBinding = {
        bindingVersion: 'custody/v1',
        parentLock: 'forNoKeyUpdate',
        action,
        direction: x.direction,
        recordQueryId: query(x.name),
        ...(x.header !== x.name && {
          parent: operand(x.name, 'waybill', x.header),
        }),
        eligibleState: {
          fieldId: ns + 'derived_state_field.machine.custom_' + x.header,
          value: id('state', x.header + '_ready'),
        },
        holder: operand(x.header, x.holder, 'partner'),
        obligor: operand(x.header, x.holder, 'partner'),
        kind: operand(x.name, x.kind, 'rack_kind'),
        ...(action !== 'issue' && { lot: operand(x.name, 'lot', 'handback') }),
        quantityFieldId: field(x.name, x.count),
        effectiveFieldId: field(x.name, x.date),
        ...(action === 'forfeit' && {
          reasonFieldId: field(x.name, 'explanation'),
        }),
        countUnitFieldId: field('rack_kind', 'measure'),
        position: {
          entityId: entity('holding'),
          queryId: query('holding'),
          listQueryId: id('query', 'holding_list'),
          holderRelationId: relation('holding', 'holder'),
          kindRelationId: relation('holding', 'kind'),
          directionFieldId: field('holding', 'direction'),
        },
        event: {
          entityId: entity('handback'),
          positionRelationId: relation('handback', 'holding'),
          deltaFieldId: field('handback', 'delta'),
          actionFieldId: field('handback', 'action'),
          dateFieldId: field('handback', 'occurred'),
          actorFieldId: field('handback', 'recorder'),
          sourceFieldId: field('handback', 'source'),
          lineFieldId: field('handback', 'detail'),
          lotFieldId: field('handback', 'issue'),
        },
        aggregateFieldId: field('holding', 'balance'),
        maximumLines: 100,
      };
      const base = a.operations.find(
        (o: Authored) => o.operationId === id('operation', x.name + '_update'),
      );
      a.operations.push({
        ...base,
        operationId: id('operation', x.name + '_' + action),
        effect: {
          kind: 'registeredCapabilityEffect',
          schemaVersion: 'v6',
          capability: {
            kind: 'capabilityReference',
            schemaVersion: 'v6',
            targetId: CUSTODY_CAPABILITY,
          },
        },
        confirmation: 'humanRequired',
        tier: 'o1',
        custody: binding,
      });
    }
  }
  a.capabilityRequirements.push({
    capabilityId: CUSTODY_CAPABILITY,
    capabilityVersion: 1,
    declaredEffects: ['recordMutation'],
    kind: 'capabilityRequirement',
    requiredProjections: [
      'storage',
      'policy',
      'query',
      'operation',
      'surface',
      'agent',
      'reporting',
      'verification',
    ],
    schemaVersion: 'v6',
    supportStatus: 'supported',
  });
  return { authored: a, bindings: result.permissionBindings };
}
export function custodyApplication() {
  const { authored, bindings } = custodyFixture();
  const compiled = compileOpenItems(authored, bindings);
  assert.ok(
    compiled.status === 'compiled',
    JSON.stringify(
      compiled.status === 'compiled' ? null : compiled.diagnostics,
    ),
  );
  const { bootstrap } = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
  );
  return {
    schemaVersion: 'northstar.web:compiled-application-release/v1',
    bootstrap: customization.serializeRelease(bootstrap),
    application: customization.serializeRelease({
      compiled,
      normalizedDefinitionBytes: new TextEncoder().encode(
        canonicalize(
          normalizeApplicationPackage({
            ...authored,
            package: { ...authored.package, provenance: 'firstParty' },
          }),
        ),
      ),
    }),
  };
}
