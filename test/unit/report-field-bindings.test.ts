// RB-3a (amendment 8, owner decision D3): a report field permission exists for
// every field any report source offers, not only for fields a released report
// reads, so a report that is not a release member has a permission to check.
// A binding is not a grant. The bindings of already-bound fields are unchanged,
// staff roles (granted only application permissions) gain nothing, and a field
// the offers exclude (confidential, not reportable, not selected) is never bound.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ReportChoicesSchema,
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { reportColumnPermission } from '../../packages/canonical-model/src/declared-report.js';
import { releaseReportOffers } from '../../packages/canonical-model/src/release-report-offers.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  applyReportRevision,
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';

type Json = Record<string, unknown>;

function firstPartyDefinition(): Json {
  const app = parseCompiledApplication(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
  );
  return JSON.parse(
    new TextDecoder().decode(app.application.normalizedDefinitionBytes),
  ) as Json;
}

/** The first-party authored package, as Customize edits it. */
function firstPartyAuthored(): Json {
  return JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
}

test('RB-3a D3: every offered field has a report permission; released fields keep theirs; nothing unoffered is bound', () => {
  const authored = firstPartyAuthored();
  type Def = Parameters<typeof reportTargets>[0];
  const def = authored as unknown as Def;
  // One released report: count of a record type grouped by a choice field.
  const target = reportTargets(def).find((t) =>
    t.fields.some((f) => f.operand.type === 'choice' && !('via' in f.operand)),
  )!;
  const choice = target.fields.find(
    (f) => f.operand.type === 'choice' && !('via' in f.operand),
  )!.operand;
  const patch = draftReport(
    target,
    'D3 fixture',
    ReportChoicesSchema.parse({
      dimensions: [{ kind: 'direct', fieldId: choice.fieldId }],
      measures: [
        {
          kind: 'inline',
          measureId:
            target.source.entityId.split(':')[0] + ':measure.custom_count',
          label: 'Count',
          operator: { kind: 'count' },
        },
      ],
      filters: [],
      outputs: [{ kind: 'table' }],
    }),
  );
  assert.equal(
    applyReportRevision(def as never, patch, false),
    null,
    'the fixture report applies',
  );
  const definition = normalizeApplicationPackage(authored) as unknown as Json;
  const bytes = new TextEncoder().encode(canonicalize(definition));
  const bindings = releasePolicyBindings(bytes, true);
  // A report field binding is the read of a field under its report permission
  // (`reportColumnPermission`, the one mapping the gateway and SQL also use).
  const fieldBindings = bindings.filter(
    (b) =>
      b.action === 'read' &&
      b.permissionId === reportColumnPermission(b.resourceId),
  );
  // The live policy gateway accepts the release's bindings (valid, unique IDs).
  assert.doesNotThrow(
    () => new PostgresCurrentPolicyGateway({} as never, bindings),
  );
  const bound = new Map(fieldBindings.map((b) => [b.resourceId, b]));
  assert.equal(bound.size, fieldBindings.length, 'one binding per field');

  // Already-bound fields: exactly the pre-RB-3a binding, unchanged.
  const released = patch.body.operands.map((o) => String(o.fieldId));
  for (const fieldId of released)
    assert.deepEqual(bound.get(fieldId), {
      action: 'read',
      permissionId: reportColumnPermission(fieldId),
      resourceId: fieldId,
    });

  // Every offered field is bound, and nothing that is not offered or released.
  const offered = releaseReportOffers(
    definition as never,
    'rb-3a-d3-' + canonicalize(definition).length,
  );
  assert.ok(offered.fieldIds.length > released.length);
  for (const fieldId of offered.fieldIds)
    assert.ok(bound.has(fieldId), 'no report permission for ' + fieldId);
  const expected = new Set([...offered.fieldIds, ...released]);
  for (const fieldId of bound.keys())
    assert.ok(
      expected.has(fieldId),
      'an unoffered field was bound: ' + fieldId,
    );

  // Confidential and non-reportable fields are never offered, so never bound.
  const fields = definition.fields as Json[];
  for (const f of fields)
    if (
      f.classification === 'confidential' ||
      f.classification === 'restricted' ||
      f.reportable !== true
    )
      assert.equal(
        bound.has(String(f.fieldId)),
        false,
        'a field the offers exclude was bound: ' + String(f.fieldId),
      );

  // Staff roles are granted application permissions only: none of these is
  // one, so no staff role's grants change. A newly bound field belongs to an
  // offered source whose list read is itself a bound permission, so the
  // local-demo roles (granted every binding) read the list it comes from.
  const applicationPermissions = new Set(
    (definition.permissions as Json[]).map((p) => String(p.permissionId)),
  );
  for (const b of fieldBindings)
    assert.equal(applicationPermissions.has(b.permissionId), false);
  const boundPermissions = new Set(bindings.map((b) => b.permissionId));
  for (const offer of offered.offers)
    for (const readPermission of [
      offer.source.readPermissionId,
      ...offer.links.map((l) => l.link.readPermissionId),
    ])
      assert.ok(
        boundPermissions.has(readPermission),
        'an offered source has no bound list read: ' + readPermission,
      );
});

test('RB-3a: release-wide offers are memoised by release content hash and carry no grant', () => {
  const definition = firstPartyDefinition() as never;
  const a = releaseReportOffers(definition, 'rb-3a-memo');
  assert.equal(releaseReportOffers(definition, 'rb-3a-memo'), a);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.fieldIds));
  assert.deepEqual([...a.fieldIds], [...a.fieldIds].sort());
});
