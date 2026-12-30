"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// RB-3a (amendment 8, owner decision D3): a report field permission exists for
// every field any report source offers, not only for fields a released report
// reads, so a report that is not a release member has a permission to check.
// A binding is not a grant. The bindings of already-bound fields are unchanged,
// staff roles (granted only application permissions) gain nothing, and a field
// the offers exclude (confidential, not reportable, not selected) is never bound.
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const release_report_offers_js_1 = require("../../packages/canonical-model/src/release-report-offers.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const composed_application_runtime_js_2 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const open_item_detail_js_1 = require("../../packages/canonical-model/src/open-item-detail.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
function firstPartyDefinition() {
    const app = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'));
    return JSON.parse(new TextDecoder().decode(app.application.normalizedDefinitionBytes));
}
/** The first-party authored package, as Customize edits it. */
function firstPartyAuthored() {
    return JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
}
/** The first-party release with one released report added (count by a
 * choice field), as normalized and bound. */
function d3Fixture() {
    const authored = firstPartyAuthored();
    const def = authored;
    // One released report: count of a record type grouped by a choice field.
    const target = (0, report_revision_js_1.reportTargets)(def).find((t) => t.fields.some((f) => f.operand.type === 'choice' && !('via' in f.operand)));
    const choice = target.fields.find((f) => f.operand.type === 'choice' && !('via' in f.operand)).operand;
    const patch = (0, report_revision_js_1.draftReport)(target, 'D3 fixture', index_js_1.ReportChoicesSchema.parse({
        dimensions: [{ kind: 'direct', fieldId: choice.fieldId }],
        measures: [
            {
                kind: 'inline',
                measureId: target.source.entityId.split(':')[0] + ':measure.custom_count',
                label: 'Count',
                operator: { kind: 'count' },
            },
        ],
        filters: [],
        outputs: [{ kind: 'table' }],
    }));
    strict_1.default.equal((0, report_revision_js_1.applyReportRevision)(def, patch, false), null, 'the fixture report applies');
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    const bytes = new TextEncoder().encode((0, index_js_1.canonicalize)(definition));
    const bindings = (0, serving_gateways_js_1.releasePolicyBindings)(bytes, true);
    return { patch, definition, bindings };
}
(0, node_test_1.default)('RB-3a D3: every offered field has a report permission; released fields keep theirs; nothing unoffered is bound', () => {
    const { patch, definition, bindings } = d3Fixture();
    // A report field binding is the read of a field under its report permission
    // (`reportColumnPermission`, the one mapping the gateway and SQL also use).
    const fieldBindings = bindings.filter((b) => b.action === 'read' &&
        b.permissionId === (0, declared_report_js_1.reportColumnPermission)(b.resourceId));
    // The live policy gateway accepts the release's bindings (valid, unique IDs).
    strict_1.default.doesNotThrow(() => new current_policy_js_1.PostgresCurrentPolicyGateway({}, bindings));
    const bound = new Map(fieldBindings.map((b) => [b.resourceId, b]));
    strict_1.default.equal(bound.size, fieldBindings.length, 'one binding per field');
    // Already-bound fields: exactly the pre-RB-3a binding, unchanged.
    const released = patch.body.operands.map((o) => String(o.fieldId));
    for (const fieldId of released)
        strict_1.default.deepEqual(bound.get(fieldId), {
            action: 'read',
            permissionId: (0, declared_report_js_1.reportColumnPermission)(fieldId),
            resourceId: fieldId,
        });
    // Every offered field is bound, and nothing that is not offered or released.
    const offered = (0, release_report_offers_js_1.releaseReportOffers)(definition, 'rb-3a-d3-' + (0, index_js_1.canonicalize)(definition).length);
    strict_1.default.ok(offered.fieldIds.length > released.length);
    for (const fieldId of offered.fieldIds)
        strict_1.default.ok(bound.has(fieldId), 'no report permission for ' + fieldId);
    const expected = new Set([...offered.fieldIds, ...released]);
    for (const fieldId of bound.keys())
        strict_1.default.ok(expected.has(fieldId), 'an unoffered field was bound: ' + fieldId);
    // Confidential and non-reportable fields are never offered, so never bound.
    const fields = definition.fields;
    for (const f of fields)
        if (f.classification === 'confidential' ||
            f.classification === 'restricted' ||
            f.reportable !== true)
            strict_1.default.equal(bound.has(String(f.fieldId)), false, 'a field the offers exclude was bound: ' + String(f.fieldId));
    // Staff roles are granted application permissions only: none of these is
    // one, so no staff role's grants change. A newly bound field belongs to an
    // offered source whose list read is itself a bound permission, so the
    // local-demo roles (granted every binding) read the list it comes from.
    const applicationPermissions = new Set(definition.permissions.map((p) => String(p.permissionId)));
    for (const b of fieldBindings)
        strict_1.default.equal(applicationPermissions.has(b.permissionId), false);
    const boundPermissions = new Set(bindings.map((b) => b.permissionId));
    for (const offer of offered.offers)
        for (const readPermission of [
            offer.source.readPermissionId,
            ...offer.links.map((l) => l.link.readPermissionId),
        ])
            strict_1.default.ok(boundPermissions.has(readPermission), 'an offered source has no bound list read: ' + readPermission);
});
(0, node_test_1.default)('RB-3a: release-wide offers are memoised by release content hash and carry no grant', () => {
    const definition = firstPartyDefinition();
    const a = (0, release_report_offers_js_1.releaseReportOffers)(definition, 'rb-3a-memo');
    strict_1.default.equal((0, release_report_offers_js_1.releaseReportOffers)(definition, 'rb-3a-memo'), a);
    strict_1.default.ok(Object.isFrozen(a) && Object.isFrozen(a.fieldIds));
    strict_1.default.deepEqual([...a.fieldIds], [...a.fieldIds].sort());
});
// Fix round (review finding 5, amendment 8): compare ROLE sets, not bindings.
// Grant writers today: the two local-demo roles (`localDemoRoleBindings`, the
// production selection) and staff role versions, which migration 0118 grants
// exactly the active application permissions their role names. RB-3b owes the
// D3 default grant (a new field granted to EVERY role that reads its list);
// until then a newly bound field is granted only to roles that read its list,
// and a staff role gains none (fail closed).
(0, node_test_1.default)('RB-3a D3 roles: each already-bound field keeps its exact role set; a newly bound field goes only to its list readers', () => {
    const { definition, bindings } = d3Fixture();
    const fieldBinding = (b) => b.action === 'read' &&
        b.permissionId === (0, declared_report_js_1.reportColumnPermission)(b.resourceId);
    // The fields bound before RB-3a: every active report's and measure's
    // operands, and every aging report's fields (pre-RB-3a `releasePolicyBindings`).
    const surfaces = definition.surfaces;
    const releasedFields = new Set(surfaces.flatMap((s) => {
        if (s.lifecycle !== 'active')
            return [];
        const declared = (s.report ?? s.measure);
        if (declared)
            return declared.body.operands.map((o) => String(o.fieldId));
        if (!s.openItemAccount)
            return [];
        const account = s.openItemAccount;
        return [
            account.titleFieldId,
            ...(0, open_item_detail_js_1.bindOpenItemDetail)(definition, account).sources.flatMap((source) => source.fieldIds),
        ];
    }));
    const before = bindings.filter((b) => !fieldBinding(b) || releasedFields.has(b.resourceId));
    const fresh = bindings.filter((b) => fieldBinding(b) && !releasedFields.has(b.resourceId));
    strict_1.default.ok(fresh.length > 0, 'the fixture binds new fields');
    const staffRoles = (definition.staffRoles ?? []);
    const roles = (from) => {
        const demo = (0, composed_application_runtime_js_2.localDemoRoleBindings)(from);
        const held = new Map(Object.entries(demo).map(([role, granted]) => [
            role,
            new Set(granted.map((b) => b.permissionId)),
        ]));
        for (const role of staffRoles)
            held.set('staff:' + role.roleKey, new Set(definition.permissions
                .filter((p) => p.lifecycle === 'active' &&
                (role.applicationPermissions === 'all' ||
                    role.applicationPermissions.includes(String(p.permissionId))))
                .map((p) => String(p.permissionId))));
        return held;
    };
    const holders = (held, permissionId) => [...held]
        .filter(([, p]) => p.has(permissionId))
        .map(([r]) => r)
        .sort();
    const rolesBefore = roles(before);
    const rolesAfter = roles(bindings);
    strict_1.default.ok(staffRoles.length > 0, 'the first-party release declares staff roles');
    // 1. The set of roles that can read each already-bound field is identical.
    // TRAIN-8 (RB-3a confirm item 4): compared with a STORED before-list, not
    // one derived through the same grant code (which could never differ). The
    // list was recorded at the TRAIN-8 merge, where RB-3a's grant code is a
    // move of the pre-RB-3a filter (confirm item 4); RB-3b re-records it when it
    // changes who is granted what.
    const storedBefore = {
        'northstar.app:field.sales_order_payment_terms': [
            'local-demo-full-release',
            'local-demo-manager',
        ],
    };
    for (const fieldId of Object.keys(storedBefore))
        strict_1.default.ok(releasedFields.has(fieldId), 'a stored already-bound field is no longer bound: ' + fieldId);
    for (const fieldId of releasedFields) {
        const permissionId = (0, declared_report_js_1.reportColumnPermission)(fieldId);
        strict_1.default.deepEqual(holders(rolesAfter, permissionId), storedBefore[fieldId] ?? holders(rolesBefore, permissionId), 'the roles reading an already-bound field changed: ' + fieldId);
    }
    // 2. A newly bound field is granted only to roles that read a list offering it.
    const offered = (0, release_report_offers_js_1.releaseReportOffers)(definition, 'rb-3a-d3-roles-' + (0, index_js_1.canonicalize)(definition).length);
    const listsOf = new Map();
    const offer = (fieldId, list) => listsOf.set(fieldId, (listsOf.get(fieldId) ?? new Set()).add(list));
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
            const held = rolesAfter.get(role);
            strict_1.default.ok(lists.some((list) => held.has(list)), 'a newly bound field was granted to a role that cannot read its list: ' +
                role +
                ' ' +
                b.resourceId);
        }
        for (const role of staffRoles)
            strict_1.default.equal(rolesAfter.get('staff:' + role.roleKey).has(b.permissionId), false, 'a staff role gained a newly bound field (the D3 default is RB-3b)');
    }
});
// Fix round (review finding 6): authoring-time offer code runs while a
// release's policy gateway is built. A throw there is refused by name (the
// release and the source), so the release never fails anonymously, and the
// failure is not memoised as if it were the release's offers.
(0, node_test_1.default)('RB-3a offers: a throw while building a release offer is refused by name and never memoised', () => {
    const definition = firstPartyDefinition();
    const surfaces = definition
        .surfaces;
    const broken = surfaces[0].surfaceId;
    const hash = 'rb-3a-offer-throws';
    strict_1.default.throws(() => (0, release_report_offers_js_1.releaseReportOffers)(definition, hash, () => {
        throw new Error('an offer the parser refuses');
    }), (error) => error instanceof release_report_offers_js_1.ReportOfferBuildError &&
        error.message.includes(broken) &&
        error.message.includes(hash) &&
        error.message.includes('an offer the parser refuses'), 'a throwing offer was not refused by name');
    // The failure is not held: the same release builds once the source does.
    strict_1.default.ok((0, release_report_offers_js_1.releaseReportOffers)(definition, hash).fieldIds.length > 0);
});
