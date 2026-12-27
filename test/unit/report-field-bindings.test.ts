// RB-3a (amendment 8, owner decision D3): a report field permission exists for
// every field any report source offers, not only for fields a released report
// reads, so a report that is not a release member has a permission to check.
// A binding is not a grant. The bindings of already-bound fields are unchanged,
// staff roles (granted only application permissions) gain nothing, and a field
// the offers exclude (confidential, not reportable, not selected) is never bound.
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  ReportChoicesSchema,
  canonicalize,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import { reportColumnPermission } from '../../packages/canonical-model/src/declared-report.js';
import {
  ReportOfferBuildError,
  releaseReportOffers,
} from '../../packages/canonical-model/src/release-report-offers.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { releasePolicyBindings } from '../../packages/postgres-provider/src/serving-gateways.js';
import { localDemoRoleBindings } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { bindOpenItemDetail } from '../../packages/canonical-model/src/open-item-detail.js';
import {
  applyReportRevision,
  draftReport,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

type Json = Record<string, unknown>;

function firstPartyDefinition(): Json {
  const app = parseCompiledApplication(
    readCompiledRelease('apps/web/release/app.compiled'),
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

/** The first-party release with one released report added (count by a
 * choice field), as normalized and bound. */
function d3Fixture() {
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
  return { patch, definition, bindings };
}

test('RB-3a D3: every offered field has a report permission; released fields keep theirs; nothing unoffered is bound', () => {
  const { patch, definition, bindings } = d3Fixture();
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

// Fix round (review finding 5, amendment 8): compare ROLE sets, not bindings.
// Grant writers today: the two local-demo roles (`localDemoRoleBindings`, the
// production selection) and staff role versions, which migration 0118 grants
// exactly the active application permissions their role names. RB-3b owes the
// D3 default grant (a new field granted to EVERY role that reads its list);
// until then a newly bound field is granted only to roles that read its list,
// and a staff role gains none (fail closed).
test('RB-3a D3 roles: each already-bound field keeps its exact role set; a newly bound field goes only to its list readers', () => {
  const { definition, bindings } = d3Fixture();
  const fieldBinding = (b: {
    action: string;
    permissionId: string;
    resourceId: string;
  }) =>
    b.action === 'read' &&
    b.permissionId === reportColumnPermission(b.resourceId);
  // The fields bound before RB-3a: every active report's and measure's
  // operands, and every aging report's fields (pre-RB-3a `releasePolicyBindings`).
  const surfaces = definition.surfaces as Json[];
  const releasedFields = new Set<string>(
    surfaces.flatMap((s) => {
      if (s.lifecycle !== 'active') return [];
      const declared = (s.report ?? s.measure) as
        { body: { operands: Json[] } } | undefined;
      if (declared) return declared.body.operands.map((o) => String(o.fieldId));
      if (!s.openItemAccount) return [];
      const account = s.openItemAccount as { titleFieldId: string };
      return [
        account.titleFieldId,
        ...bindOpenItemDetail(
          definition as never,
          account as never,
        ).sources.flatMap((source) => source.fieldIds),
      ];
    }),
  );
  const before = bindings.filter(
    (b) => !fieldBinding(b) || releasedFields.has(b.resourceId),
  );
  const fresh = bindings.filter(
    (b) => fieldBinding(b) && !releasedFields.has(b.resourceId),
  );
  assert.ok(fresh.length > 0, 'the fixture binds new fields');

  const staffRoles = (definition.staffRoles ?? []) as {
    roleKey: string;
    applicationPermissions: 'all' | string[];
  }[];
  const roles = (
    from: readonly {
      action: string;
      permissionId: string;
      resourceId: string;
    }[],
  ) => {
    const demo = localDemoRoleBindings(from as never);
    const held = new Map<string, Set<string>>(
      Object.entries(demo).map(([role, granted]) => [
        role,
        new Set(granted.map((b) => b.permissionId)),
      ]),
    );
    for (const role of staffRoles)
      held.set(
        'staff:' + role.roleKey,
        new Set(
          (definition.permissions as Json[])
            .filter(
              (p) =>
                p.lifecycle === 'active' &&
                (role.applicationPermissions === 'all' ||
                  role.applicationPermissions.includes(String(p.permissionId))),
            )
            .map((p) => String(p.permissionId)),
        ),
      );
    return held;
  };
  const holders = (held: Map<string, Set<string>>, permissionId: string) =>
    [...held]
      .filter(([, p]) => p.has(permissionId))
      .map(([r]) => r)
      .sort();
  const rolesBefore = roles(before);
  const rolesAfter = roles(bindings);
  assert.ok(
    staffRoles.length > 0,
    'the first-party release declares staff roles',
  );

  // 1. The set of roles that can read each already-bound field is identical.
  // TRAIN-8 (RB-3a confirm item 4): compared with a STORED before-list, not
  // one derived through the same grant code (which could never differ). The
  // list was recorded at the TRAIN-8 merge, where RB-3a's grant code is a
  // move of the pre-RB-3a filter (confirm item 4); RB-3b re-records it when it
  // changes who is granted what.
  const storedBefore: Readonly<Record<string, readonly string[]>> = {
    'northstar.app:field.sales_order_payment_terms': [
      'local-demo-full-release',
      'local-demo-manager',
    ],
  };
  for (const fieldId of Object.keys(storedBefore))
    assert.ok(
      releasedFields.has(fieldId),
      'a stored already-bound field is no longer bound: ' + fieldId,
    );
  for (const fieldId of releasedFields) {
    const permissionId = reportColumnPermission(fieldId);
    assert.deepEqual(
      holders(rolesAfter, permissionId),
      storedBefore[fieldId] ?? holders(rolesBefore, permissionId),
      'the roles reading an already-bound field changed: ' + fieldId,
    );
  }

  // 2. A newly bound field is granted only to roles that read a list offering it.
  const offered = releaseReportOffers(
    definition as never,
    'rb-3a-d3-roles-' + canonicalize(definition).length,
  );
  const listsOf = new Map<string, Set<string>>();
  const offer = (fieldId: string, list: string) =>
    listsOf.set(fieldId, (listsOf.get(fieldId) ?? new Set()).add(list));
  for (const o of offered.offers) {
    for (const f of o.fields)
      offer(String(f.operand.fieldId), o.source.readPermissionId);
    for (const l of o.links)
      for (const f of l.fields)
        offer(String(f.operand.fieldId), l.link.readPermissionId);
  }
  for (const b of fresh) {
    const lists = [...(listsOf.get(b.resourceId) ?? [])];
    for (const role of holders(rolesAfter, b.permissionId)) {
      const held = rolesAfter.get(role)!;
      assert.ok(
        lists.some((list) => held.has(list)),
        'a newly bound field was granted to a role that cannot read its list: ' +
          role +
          ' ' +
          b.resourceId,
      );
    }
    for (const role of staffRoles)
      assert.equal(
        rolesAfter.get('staff:' + role.roleKey)!.has(b.permissionId),
        false,
        'a staff role gained a newly bound field (the D3 default is RB-3b)',
      );
  }
});

// Fix round (review finding 6): authoring-time offer code runs while a
// release's policy gateway is built. A throw there is refused by name (the
// release and the source), so the release never fails anonymously, and the
// failure is not memoised as if it were the release's offers.
test('RB-3a offers: a throw while building a release offer is refused by name and never memoised', () => {
  const definition = firstPartyDefinition() as never;
  const surfaces = (definition as { surfaces: { surfaceId: string }[] })
    .surfaces;
  const broken = surfaces[0]!.surfaceId;
  const hash = 'rb-3a-offer-throws';
  assert.throws(
    () =>
      releaseReportOffers(definition, hash, () => {
        throw new Error('an offer the parser refuses');
      }),
    (error: unknown) =>
      error instanceof ReportOfferBuildError &&
      error.message.includes(broken) &&
      error.message.includes(hash) &&
      error.message.includes('an offer the parser refuses'),
    'a throwing offer was not refused by name',
  );
  // The failure is not held: the same release builds once the source does.
  assert.ok(releaseReportOffers(definition, hash).fieldIds.length > 0);
});
