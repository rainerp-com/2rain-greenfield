"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LABOUR-COST-1 part 1: a viewing permission of something the owner built can
 * be declared given by name only. The member applies, is refused where it
 * must be, survives compile and raises the reader floor; every TypeScript
 * mirror of "all" leaves it out while a naming role keeps it; the review card
 * names the roles that lose or regain it; and the builder form and the AI
 * drafter propose the same member.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const capability_engine_grants_js_1 = require("../../packages/canonical-model/src/capability-engine-grants.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const upgrade_replay_js_1 = require("../../packages/customization/src/upgrade-replay.js");
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const fixture = __importStar(require("../helpers/line-stock-fixture.js"));
const declare_permission_by_name_js_1 = require("../../packages/customization/src/apply/declare-permission-by-name.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const base = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8'));
const READ = 'northstar.app:permission.custom_example_read';
const recordType = {
    kind: 'addRecordType',
    label: 'Example',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
};
const mark = {
    kind: 'declarePermissionByName',
    permission: READ,
    mark: 'byName',
};
const unmark = { ...mark, mark: 'all' };
const parse = (input) => {
    const parsed = customization.parseCustomizationPatch(input);
    strict_1.default.equal(parsed.status, 'parsed', JSON.stringify(parsed));
    return parsed.patch;
};
const apply = (chain, from = base) => customization.applyCustomizationPatches(from, chain.map(parse));
function applied(chain, from = base) {
    const result = apply(chain, from);
    strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 300));
    return result.authored;
}
/** A role that names the marked permission, beside the shipped "all" Admin. */
function withNamingRole(authored) {
    const copy = structuredClone(authored);
    copy.staffRoles.push({
        roleKey: 'pay-clerk',
        label: 'Pay clerk',
        applicationPermissions: [READ],
        manageStaff: false,
    });
    return copy;
}
const release = (definition) => ({
    normalizedDefinitionBytes: new TextEncoder().encode(JSON.stringify(definition)),
});
const ENTITY = 'northstar.app:entity.custom_example';
const lines = {
    kind: 'addLineTable',
    entity: ENTITY,
    label: 'Example lines',
    fields: [{ label: 'Item', type: 'text', required: true }],
};
const lifecycle = {
    kind: 'declareLifecycle',
    entity: ENTITY,
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Closed' }],
    transitions: [{ label: 'Close', from: 'Open', to: 'Closed' }],
};
const markedIds = (authored) => authored.permissions
    .filter((p) => p.byNameOnly === true)
    .map((p) => String(p.permissionId))
    .sort();
const ownerBuiltOn = (authored, entities) => authored.permissions
    .filter((p) => p.lifecycle !== 'retired' &&
    entities.includes(String(p.resource.targetId)))
    .map((p) => String(p.permissionId))
    .sort();
function stripMarks(authored) {
    const copy = structuredClone(authored);
    for (const p of copy.permissions)
        delete p.byNameOnly;
    return copy;
}
(0, node_test_1.default)('owner ruling 4: the mark covers every permission of the record type and its lines, nothing else; removing it restores the bytes', () => {
    const before = applied([recordType, lines, lifecycle]);
    const marked = applied([recordType, lines, lifecycle, mark]);
    const lineEntity = 'northstar.app:entity.custom_example_lines';
    const family = ownerBuiltOn(marked, [ENTITY, lineEntity]);
    // read, create, update, archive, restore, the move and the lines' own.
    strict_1.default.ok(family.length >= 11, family.join(', '));
    strict_1.default.ok(family.some((id) => id.endsWith('_action_close')), family.join());
    strict_1.default.deepEqual(markedIds(marked), family, 'the mark left a permission of the record type held by "all"');
    strict_1.default.deepEqual(stripMarks(marked), before, 'the mark changed something else');
    strict_1.default.deepEqual(applied([recordType, lines, lifecycle, mark, unmark]), before, 'the unmark left a permission of the record type given by name only');
});
(0, node_test_1.default)('owner ruling 4: a permission minted later for a marked record type is born marked', () => {
    const later = applied([recordType, mark, lines, lifecycle]);
    const lineEntity = 'northstar.app:entity.custom_example_lines';
    strict_1.default.deepEqual(markedIds(later), ownerBuiltOn(later, [ENTITY, lineEntity]), 'a permission minted after the mark was born held by "all"');
    // The same release as marking afterwards, and the unmark clears them all.
    strict_1.default.deepEqual(later, applied([recordType, lines, lifecycle, mark]));
    strict_1.default.deepEqual(markedIds(applied([recordType, mark, lines, lifecycle, unmark])), [], 'the unmark left a permission of the record type given by name only');
});
(0, node_test_1.default)('the mark is refused where it does not belong', () => {
    const refused = (chain) => {
        const result = apply(chain);
        strict_1.default.equal(result.status, 'refused', JSON.stringify(result));
        strict_1.default.equal(result.code, 'CUSTOMIZE_PERMISSION_BY_NAME_INVALID');
    };
    // Not a viewing permission; a first-party permission; unknown.
    refused([
        recordType,
        { ...mark, permission: 'northstar.app:permission.custom_example_update' },
    ]);
    const firstParty = base.permissions.find((p) => p.action === 'read' && !customization.isTenantId(String(p.permissionId))).permissionId;
    refused([{ ...mark, permission: firstParty }]);
    refused([{ ...mark, permission: 'northstar.app:permission.custom_nothing' }]);
    // A lines table is covered by its record type, never marked alone.
    refused([
        recordType,
        lines,
        {
            ...mark,
            permission: 'northstar.app:permission.custom_example_lines_read',
        },
    ]);
    // Already in the chosen state.
    refused([recordType, mark, mark]);
    refused([recordType, unmark]);
});
(0, node_test_1.default)('the mark survives compile and raises the operation reader floor', () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(applied([recordType, mark]));
    strict_1.default.equal(definition.permissions.find((p) => p.permissionId === READ)?.byNameOnly, true, 'the mark was dropped by normalization');
    strict_1.default.equal((0, index_js_1.postingOperationReaderFloors)(definition)[0], index_js_1.PERMISSION_BY_NAME_OPERATION_READER, 'the reader floor was not raised');
    strict_1.default.ok(reader_rungs_js_1.OPERATION_READER_MAXIMUM >= index_js_1.PERMISSION_BY_NAME_OPERATION_READER);
    // Absent means unchanged: no mark, no floor from it.
    const plain = (0, index_js_1.normalizeApplicationPackage)(applied([recordType]));
    strict_1.default.equal('byNameOnly' in
        plain.permissions.find((p) => p.permissionId === READ), false);
    strict_1.default.notEqual((0, index_js_1.postingOperationReaderFloors)(plain)[0], index_js_1.PERMISSION_BY_NAME_OPERATION_READER);
});
(0, node_test_1.default)('the compiled release keeps the mark (sandbox compile)', async () => {
    const marked = {
        ...mark,
        permission: 'northstar.app:permission.custom_repair_order_read',
    };
    const result = await customization.compileInSandbox({
        acknowledgement: fixture.acknowledgement(),
        base: fixture.base(),
        chain: [fixture.hostChange(), marked]
            .map(fixture.parse)
            .map((patch) => customization.preparePatchForRecording(patch)),
        tip: fixture.serializeRelease(fixture.tip()),
    });
    strict_1.default.equal(result.status, 'compiled', JSON.stringify(result).slice(0, 800));
    const step = result.steps.at(-1);
    const definition = JSON.parse(Buffer.from(step.release.normalizedDefinitionBytesBase64, 'base64').toString('utf8'));
    strict_1.default.equal(definition.permissions.find((p) => p.permissionId === marked.permission)
        ?.byNameOnly, true, 'the mark was dropped in compile');
});
(0, node_test_1.default)('every TypeScript mirror of "all" leaves a marked permission out; a naming role keeps it', () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(withNamingRole(applied([recordType, mark])));
    // capability-engine-grants
    strict_1.default.equal((0, capability_engine_grants_js_1.explicitOnlyPermissions)(definition).has(READ), true, 'the capability-engine-grants mirror gave it to "all"');
    // the role guide (staff_role_catalog's mirror)
    const held = (key) => customization
        .staffRoleGrants(release(definition), key)
        .grants.map(([p]) => p);
    strict_1.default.equal(held('admin').includes(READ), false, '"all" received it');
    strict_1.default.equal(held('pay-clerk').includes(READ), true, 'naming role lost it');
    // the local demo's full role
    strict_1.default.equal((0, composed_application_runtime_js_1.localDemoFullRoleWithheld)({
        operations: definition.operations,
        permissions: definition.permissions,
    }, []).has(READ), true, 'the local demo full role received it');
    // Unmarked, "all" holds it again everywhere.
    const plain = (0, index_js_1.normalizeApplicationPackage)(withNamingRole(applied([recordType])));
    strict_1.default.equal((0, capability_engine_grants_js_1.explicitOnlyPermissions)(plain).has(READ), false);
    strict_1.default.equal(customization
        .staffRoleGrants(release(plain), 'admin')
        .grants.some(([p]) => p === READ), true);
});
(0, node_test_1.default)('the review card lists what the mark covers, names the roles that lose it, and says an unmark gives nobody anything at go-live', () => {
    const card = (from, to) => customization
        .renderReleaseDiff({
        diff: { changes: [] },
        from: from,
        to: to,
        storage: [],
    })
        .lines.join('\n');
    const before = withNamingRole(applied([recordType]));
    const after = withNamingRole(applied([recordType, mark]));
    const marked = card(before, after);
    for (const action of ['read', 'create', 'update', 'archive', 'restore'])
        strict_1.default.match(marked, new RegExp(`“Example ${action}” \\(northstar\\.app:permission\\.custom_example_${action}\\)`, 'u'), `the card does not list Example ${action}`);
    strict_1.default.match(marked, /People with full roles will not see it, add it, change it or archive it until it is given to them by name\. Everyone who holds a role with all permissions \(“Admin”\) loses these when this goes live, in their open sessions and in the approvals waiting for them; nobody given such a role later receives them\. Roles that name them keep what they name: “Pay clerk” keeps “Example read”\./u, marked);
    // BATCH-250A fix (review N1-b): the card says what the mark does not take.
    strict_1.default.ok(marked.includes('The owner keeps them and can give them by name. Other record types that copy values from it, such as linked documents or credit and refund documents, are separate: people with full roles keep them unless you give them by name too.'), marked);
    const unmarked = card(after, before);
    strict_1.default.match(unmarked, /Access change: no longer given by name only: [^\n]*“Example read” \(northstar\.app:permission\.custom_example_read\).*This opens them to every role with all permissions \(“Admin”\)\. Nobody gains them when this goes live: people who already hold such a role do not get them; a person gets them with the next assignment of a role with all permissions\./u, unmarked);
    strict_1.default.doesNotMatch(unmarked, /holds it again/u);
});
(0, node_test_1.default)('owner ruling 6: a reader rung family refuses two entries with the same rung', () => {
    strict_1.default.deepEqual((0, reader_rungs_js_1.rungTable)({ A_READER: 1, B_READER: 2 }), {
        A_READER: 1,
        B_READER: 2,
    });
    strict_1.default.throws(() => (0, reader_rungs_js_1.rungTable)({ A_READER: 139, B_READER: 139 }), /reader rung 139 is taken twice in one family: A_READER and B_READER/u);
});
(0, node_test_1.default)('the builder form and the AI drafter propose the same member', async () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(applied([recordType]));
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.permissionByNameKind, targets);
    const offer = offers.find((o) => o.permissionId === READ);
    strict_1.default.ok(offer, 'the builder offers the viewing permission');
    strict_1.default.equal(offers.some((o) => o.permissionId.endsWith('_update')), false, 'a non-viewing permission was offered');
    const input = customization.changeKindFormInput(index_js_2.permissionByNameKind, offer, {
        mark: 'byName',
    });
    strict_1.default.deepEqual(input, mark);
    const [built] = customization.changeKindMembers(index_js_2.permissionByNameKind, input, targets);
    const seen = [];
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declarePermissionByName'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'declare-permission-by-name',
        next(request) {
            seen.push(request);
            const answer = answers[seen.length - 1];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(seen.length)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, 'Only people I name may see examples', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
});
// BATCH-250A (LABOUR-COST-1 review N1): the stock slip and return record
// types a line-stock link makes are linked by reference, not as lines, yet
// they say which items left stock for which record. The mark takes them with
// their host, whether the link came before or after the mark, the card lists
// them, and unmarking the slip alone while its record stays marked is refused.
(0, node_test_1.default)('review N1: the mark takes in the stock slip and return types of the marked record type', () => {
    const RO_READ = 'northstar.app:permission.custom_repair_order_read';
    const roMark = {
        kind: 'declarePermissionByName',
        permission: RO_READ,
        mark: 'byName',
    };
    const stockTypes = (authored) => {
        const binding = authored.operations.find((o) => o.lineStock)
            .lineStock;
        const headerOf = (operationId) => String(authored.operations.find((o) => o.operationId === operationId).documentPosting.header.entity);
        return [
            headerOf(binding.slip.issueOperation),
            headerOf(binding.return.returnOperation),
        ];
    };
    const lineStockFirst = (() => {
        const result = fixture.applyChain([
            fixture.hostChange(),
            fixture.lineStockMember(),
            roMark,
        ]);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result).slice(0, 300));
        return result.authored;
    })();
    const [slip, putBack] = stockTypes(lineStockFirst);
    const slipPermissions = lineStockFirst.permissions.filter((p) => p.lifecycle !== 'retired' &&
        [slip, putBack].includes(String(p.resource.targetId)));
    // view, add, change, archive, restore of each, take, put back, and draft.
    strict_1.default.ok(slipPermissions.length >= 8, String(slipPermissions.length));
    strict_1.default.ok(slipPermissions.some((p) => String(p.label).startsWith('Take ')), 'no take permission found');
    strict_1.default.deepEqual(slipPermissions.filter((p) => p.byNameOnly !== true).map((p) => p.label), [], 'a stock slip or return permission of the marked record type stays held by "all"');
    // Born marked: the link added after the mark gives the same marks.
    const markFirst = fixture.applyChain([
        fixture.hostChange(),
        roMark,
        fixture.lineStockMember(),
    ]);
    strict_1.default.equal(markFirst.status, 'applied');
    strict_1.default.deepEqual(markedIds(markFirst.authored), markedIds(lineStockFirst), 'a stock link added after the mark left its slips with "all"');
    // The card's offer lists them.
    const offer = (0, declare_permission_by_name_js_1.byNameOffers)(fixture.applyChain([fixture.hostChange(), fixture.lineStockMember()]).authored).find((o) => o.permissionId === RO_READ);
    strict_1.default.ok(offer.covers.some((label) => label.startsWith('Take ')), offer.covers.join(', '));
    // The slip type alone cannot be unmarked while its record stays marked.
    const slipRead = slipPermissions.find((p) => p.action === 'read');
    const refused = fixture.applyChain([
        fixture.hostChange(),
        fixture.lineStockMember(),
        roMark,
        {
            kind: 'declarePermissionByName',
            permission: slipRead.permissionId,
            mark: 'all',
        },
    ]);
    strict_1.default.equal(refused.status, 'refused', JSON.stringify(refused).slice(0, 300));
    strict_1.default.match(JSON.stringify(refused), /is given by name only with/u);
});
// BATCH-250A (LABOUR-COST-1 review M4): every write to an owner-built record
// returns it, so the operation gateway asks for its read. A composed role
// that may add but not view would be refused every add; the composer asks for
// the view, by name, when the role is made, and takes the role with it.
(0, node_test_1.default)('review M4: a composed role that may add an owner-built record but not view it is asked for the view', () => {
    const CREATE = 'northstar.app:permission.custom_example_create';
    const role = (applicationPermissions) => ({
        kind: 'saveStaffRole',
        role: {
            roleKey: 'example-clerk',
            label: 'Example clerk',
            applicationPermissions,
        },
    });
    // BATCH-250A fix (review F1): asked by the draft step, on the candidate.
    const refused = customization.draftedRoleMissingRead(parse(role([CREATE])), applied([recordType, role([CREATE, READ])])) ?? { status: 'made' };
    strict_1.default.equal(refused.status, 'refused', 'a role that may add but not view was made without asking for the view');
    strict_1.default.match(JSON.stringify(refused), /A role that may “[^”]+” must also view the record it changes: add “[^”]+” \(northstar\.app:permission\.custom_example_read\)\./u, 'the refusal does not name the view the role needs');
    const made = applied([recordType, role([CREATE, READ])]);
    strict_1.default.ok(made.staffRoles.some((r) => r.roleKey === 'example-clerk'));
});
// BATCH-250A fix (review F1, ruling): the view is asked for only of a role
// written by the change being drafted now. A role recorded before the rule
// (add, no view) was legal and worked; the recorded chain is replayed from the
// base on every draft, by the worker and at go-live (all through
// applyCustomizationPatches) and by the release upgrade
// (replayCustomizationPatches), and none of them may refuse it.
(0, node_test_1.default)('review F1: a role recorded with add but no view replays on every later draft, its fix and the upgrade; a new one is still asked', () => {
    const CREATE = 'northstar.app:permission.custom_example_create';
    const role = (applicationPermissions, roleKey = 'time-clerk') => ({
        kind: 'saveStaffRole',
        role: { roleKey, label: 'Time clerk ' + roleKey, applicationPermissions },
    });
    const recorded = [recordType, role([CREATE])];
    const unrelated = {
        kind: 'addField',
        entity: 'northstar.app:entity.custom_example',
        field: { label: 'Shelf', type: 'text' },
    };
    // An unrelated change drafted on top of the old role applies.
    const later = apply([...recorded, unrelated]);
    strict_1.default.equal(later.status, 'applied', 'an unrelated change was refused because of a role recorded before the view rule: ' +
        JSON.stringify(later).slice(0, 300));
    strict_1.default.equal(customization.draftedRoleMissingRead(parse(unrelated), later.authored), null, 'the draft step asked an unrelated change for a role it does not write');
    // The change that adds the view to the old role applies and is not asked.
    const fix = role([CREATE, READ]);
    const fixed = applied([...recorded, unrelated, fix]);
    strict_1.default.equal(customization.draftedRoleMissingRead(parse(fix), fixed), null);
    strict_1.default.deepEqual(fixed.staffRoles.find((r) => r.roleKey === 'time-clerk')
        ?.applicationPermissions, [CREATE, READ].sort());
    // The release upgrade replays the whole chain over it.
    for (const chain of [
        [...recorded, unrelated],
        [...recorded, unrelated, fix],
    ]) {
        const upgraded = (0, upgrade_replay_js_1.replayCustomizationPatches)(base, chain.map(parse));
        strict_1.default.notEqual(upgraded.status, 'replayConflict', 'the upgrade replay refused a role recorded before the view rule: ' +
            JSON.stringify(upgraded).slice(0, 400));
    }
    // A role with add but no view written by the change drafted now is asked.
    const fresh = role([CREATE], 'new-clerk');
    const candidate = applied([...recorded, unrelated, fresh]);
    strict_1.default.match(JSON.stringify(customization.draftedRoleMissingRead(parse(fresh), candidate)), /must also view the record it changes/u, 'a role drafted now with add but no view was not asked for the view');
});
// BATCH-250A fix (ruling): the owner is told, on the roles page, about every
// existing role that may add or change an owner-built record but not view it;
// the role is not widened.
(0, node_test_1.default)('review F1 ruling: the roles page names an existing role that may add a record but not view it', async () => {
    const CREATE = 'northstar.app:permission.custom_example_create';
    const authored = applied([
        recordType,
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: 'time-clerk',
                label: 'Time clerk',
                applicationPermissions: [CREATE],
            },
        },
    ]);
    const unread = customization.rolesMissingRead(authored);
    strict_1.default.deepEqual(unread.map((entry) => [entry.roleLabel, entry.readId]), [['Time clerk', READ]], 'an existing role that may add but not view is not named');
    strict_1.default.deepEqual(authored.staffRoles.find((r) => r.roleKey === 'time-clerk')
        ?.applicationPermissions, [CREATE], 'the role was widened');
    const { unreadRoles } = await import('../../apps/web/src/component-registry.js');
    const line = unreadRoles({ choices: [], unread });
    strict_1.default.match(line, /The role <strong>Time clerk<\/strong> may “[^”]+” but cannot view that record, so its holders are refused that change: add “[^”]+” <code>northstar\.app:permission\.custom_example_read<\/code> to it\./u);
    strict_1.default.equal(customization.rolesMissingRead(applied([
        recordType,
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: 'time-clerk',
                label: 'Time clerk',
                applicationPermissions: [CREATE, READ],
            },
        },
    ])).length, 0);
});
// BATCH-250A fix (review N1-a, ruling): a retired stock link keeps its slip
// and return types in the marked record type's family, so the slips already
// written stay marked and the slip's view cannot be unmarked on its own.
(0, node_test_1.default)('review N1-a: a retired stock link keeps its slip types in the family', () => {
    const RO_READ = 'northstar.app:permission.custom_repair_order_read';
    const marked = fixture.applyChain([
        fixture.hostChange(),
        fixture.lineStockMember(),
        { kind: 'declarePermissionByName', permission: RO_READ, mark: 'byName' },
    ]);
    strict_1.default.equal(marked.status, 'applied');
    const retired = structuredClone(marked.authored);
    const links = retired.operations.filter((o) => o.lineStock);
    strict_1.default.ok(links.length > 0, 'the fixture has no stock link');
    for (const link of links)
        link.lifecycle = 'retired';
    const binding = links[0].lineStock;
    const slipHeader = String(retired.operations.find((o) => o.operationId === binding.slip.issueOperation).documentPosting.header.entity);
    const slipRead = retired.permissions.find((p) => p.action === 'read' &&
        p.lifecycle !== 'retired' &&
        String(p.resource.targetId) === slipHeader);
    const unmarkSlip = fixture.applyChain([
        {
            kind: 'declarePermissionByName',
            permission: slipRead.permissionId,
            mark: 'all',
        },
    ], retired);
    strict_1.default.equal(unmarkSlip.status, 'refused', 'the slip view of a retired stock link was unmarked on its own while its record stays marked');
    const offer = (0, declare_permission_by_name_js_1.byNameOffers)(retired).find((o) => o.permissionId === RO_READ);
    strict_1.default.ok(offer.covers.some((label) => label.startsWith('Take ')), 'the card no longer lists the slip permissions of a retired stock link');
});
