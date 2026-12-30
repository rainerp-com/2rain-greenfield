"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * UNIT-STOCK-1 slice 1: what a role whose unit is stock may be. Each refusal
 * is a sentence, because each would leave stock wrong or a hand-over that
 * moves none.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const booking_rule_fixture_js_1 = require("../helpers/booking-rule-fixture.js");
const delivered_unit_fixture_js_1 = require("../helpers/delivered-unit-fixture.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const base = (0, unit_stock_fixture_js_1.unitStockDefinition)();
/** The authored definition with the defaults the checks read. */
const definition = (change = () => undefined) => {
    const app = structuredClone(base);
    change(app);
    for (const collection of [
        'capabilityRequirements',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
    ])
        for (const row of app[collection])
            row.lifecycle ??= 'active';
    const always = { kind: 'booleanPredicate', schemaVersion: 'v6', value: true };
    for (const query of app.queries)
        query.filter ??= always;
    for (const op of app.operations)
        op.precondition ??= always;
    // Only this declaration is under test; the journal draft has its own.
    app.operations = app.operations.filter((o) => !o.documentPosting || o.operationId === unit_stock_fixture_js_1.MOVE);
    return app;
};
const context = {
    engines: document_posting_engines_js_1.DOCUMENT_POSTING_ENGINES,
    targetFamily: (id) => id.split(':entity.')[1] ?? null,
    storedLink: () => true,
    companyOwnedEntity: (id) => id === booking_rule_fixture_js_1.equipmentId || id === booking_rule_fixture_js_1.visitId,
    companyScopedRelation: () => true,
};
const operation = (app, id) => app.operations.find((o) => o.operationId === id);
const problem = (change, over = {}) => {
    const found = (0, document_posting_js_1.documentPostingDeclarationProblem)(definition(change), {
        ...context,
        ...over,
    });
    return found?.operationId === unit_stock_fixture_js_1.MOVE ? found.reason : found;
};
/** Another operation on the stock-linked role. */
const also = (app, verb, booking = {}) => {
    const start = operation(app, unit_stock_fixture_js_1.START);
    const added = structuredClone(start);
    added.operationId = `${unit_stock_fixture_js_1.START}_${verb.toLowerCase()}`;
    delete added.booking.stock;
    Object.assign(added.booking, { operation: verb }, booking);
    app.operations.push(added);
};
(0, node_test_1.test)('a unit role linked to stock compiles, activates its reader and is admitted', () => {
    strict_1.default.equal(problem(), undefined);
    strict_1.default.ok((0, unit_stock_fixture_js_1.unitStockRelease)());
});
(0, node_test_1.test)('each operation that would leave stock wrong is refused in words', () => {
    for (const verb of [
        'swap',
        'changeQuantity',
        'correctActuals',
        'recordExisting',
    ])
        strict_1.default.match(String(problem((app) => also(app, verb))), /cannot exchange a unit, change its quantity, correct its use or import a booking/u, verb);
    strict_1.default.match(String(problem((app) => also(app, 'start'))), /one Hand over and one Return/u);
    strict_1.default.match(String(problem((app) => also(app, 'start', { slotId: 'northstar.app:slot.another_role' }))), /Every role that hands this unit over moves its stock/u);
});
for (const [verb, can] of [
    ['start', 'hand it over'],
    ['recordExisting', 'import it as in use'],
    ['swap', 'exchange it'],
    ['correctActuals', 'correct its use'],
])
    (0, node_test_1.test)(`another role that can ${can} without moving stock is refused in words`, () => {
        const elsewhere = { slotId: 'northstar.app:slot.another_role' };
        const reason = String(problem((app) => also(app, verb, elsewhere)));
        strict_1.default.match(reason, /Every role that hands this unit over moves its stock/u);
        strict_1.default.ok(reason.includes(can), reason);
        // The same operation for a unit of another record type is no concern here.
        strict_1.default.equal(problem((app) => also(app, verb, { ...elsewhere, resourceEntity: booking_rule_fixture_js_1.visitId })), undefined);
    });
(0, node_test_1.test)('a pool, a kit member and a class member are refused', () => {
    strict_1.default.match(String(problem((app) => {
        operation(app, unit_stock_fixture_js_1.START).booking.kind = 'pool';
    })), /one tracked role of single units/u);
    strict_1.default.match(String(problem((app) => {
        const hold = operation(app, unit_stock_fixture_js_1.START.replace('_start', '_hold'));
        const kit = structuredClone(hold);
        kit.operationId = hold.operationId + '_kit';
        kit.booking.slotId = 'northstar.app:slot.kit';
        kit.booking.bindingVersion = 'booking.kit/v1';
        kit.booking.memberOperations = [hold.operationId];
        app.operations.push(kit);
    })), /cannot be part of a kit or a set/u);
    strict_1.default.match(String(problem((app) => {
        const assign = structuredClone(operation(app, unit_stock_fixture_js_1.START));
        assign.operationId = unit_stock_fixture_js_1.START + '_assign';
        delete assign.booking.stock;
        delete assign.booking.stewardPermission;
        delete assign.booking.maxCorrectionAgeDays;
        Object.assign(assign.booking, {
            bindingVersion: 'booking.class/v1',
            operation: 'assignUnit',
            kind: 'class',
            slotId: 'northstar.app:slot.class',
            memberEntity: booking_rule_fixture_js_1.equipmentId,
            memberReadPermission: assign.booking.resourceReadPermission,
        });
        app.operations.push(assign);
    })), /cannot be a member of a class/u);
});
(0, node_test_1.test)('the unit belongs to one company, and its links are its own', () => {
    strict_1.default.match(String(problem(undefined, { companyOwnedEntity: (id) => id !== booking_rule_fixture_js_1.equipmentId })), /belongs to one company/u);
    strict_1.default.match(String(problem(undefined, { companyOwnedEntity: (id) => id !== booking_rule_fixture_js_1.visitId })), /booked by a record of one company/u);
    strict_1.default.equal(problem((app) => {
        operation(app, unit_stock_fixture_js_1.MOVE).documentPosting.roles.outLocation =
            unit_stock_fixture_js_1.UNIT_LINKS.location;
    }), 'role.outLocation');
});
(0, node_test_1.test)('UNIT-LINK-LATER-1: a unit may leave its links empty, and each must still be named', () => {
    strict_1.default.equal(problem((app) => {
        for (const r of app.relations)
            if (Object.values(unit_stock_fixture_js_1.UNIT_LINKS).includes(r.relationId))
                r.required = false;
    }), undefined);
    for (const role of ['item', 'location', 'outLocation'])
        strict_1.default.equal(problem((app) => {
            delete operation(app, unit_stock_fixture_js_1.MOVE).documentPosting.roles[role];
        }), 'binding');
});
(0, node_test_1.test)('UNIT-LINK-LATER-1: a take, a return and a receipt still need links that are never empty', () => {
    const { app, take } = (0, unit_stock_fixture_js_1.costedUnitStock)();
    const links = take.block.roles;
    for (const role of ['item', 'location'])
        strict_1.default.throws(() => {
            const changed = structuredClone(app);
            changed.relations.find((r) => r.relationId === links[role]).required = false;
            (0, unit_stock_fixture_js_1.unitStockRelease)(changed);
        }, new RegExp(`role\\.${role}`, 'u'), role);
    // Every other stock engine keeps the rule in its own declaration.
    for (const engine of document_posting_engines_js_1.DOCUMENT_POSTING_ENGINES)
        for (const [role, r] of Object.entries({
            ...engine.roles,
            ...engine.returnRoles,
        }))
            if (['item', 'location', 'originalIssue'].includes(role))
                strict_1.default.equal(r.required, engine !== inventory_document_posting_js_1.INVENTORY_STOCK_TRANSFER_ENGINE, `${engine.bindingVersion} ${role}`);
});
(0, node_test_1.test)('the booking half names a stock operation that names it back', () => {
    strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(definition()), undefined);
    for (const change of [
        (app) => {
            operation(app, unit_stock_fixture_js_1.START).booking.stock = { operationId: unit_stock_fixture_js_1.RETURN };
        },
        (app) => {
            operation(app, unit_stock_fixture_js_1.MOVE).documentPosting.custody.out = unit_stock_fixture_js_1.RETURN;
        },
    ])
        strict_1.default.equal((0, index_js_1.bookingDeclarationProblem)(definition(change)), unit_stock_fixture_js_1.START);
    strict_1.default.match(String(problem((app) => {
        delete operation(app, unit_stock_fixture_js_1.RETURN).booking.stock;
    })), /Stock moves with the Hand over and Return/u);
});
(0, node_test_1.test)('DELIVER-UNIT-1: a linked step may hand over or return a unit whose stock moves, and an older runtime refuses the design', () => {
    const design = (stock, opens, operationId) => {
        const booking = structuredClone(operation(base, operationId));
        if (!stock)
            delete booking.booking.stock;
        if (opens)
            booking.opens = { entityId: 'northstar.app:entity.custom_check' };
        return {
            stateMachines: [
                {
                    entity: { targetId: 'northstar.app:entity.trip' },
                    transitions: [
                        {
                            transitionId: 'northstar.app:transition.go',
                            linkedSteps: [
                                {
                                    kind: 'linkedStep',
                                    relationId: 'northstar.app:relation.trip_visit',
                                    operationId,
                                    time: 'confirmation',
                                    whenLinkEmpty: 'stop',
                                    schemaVersion: 'v6',
                                    stepId: 'northstar.app:step.go',
                                },
                            ],
                        },
                    ],
                },
            ],
            operations: [
                booking,
                {
                    operationId: 'northstar.app:operation.go',
                    confirmation: 'humanRequired',
                    effect: {
                        kind: 'transitionStateEffect',
                        transition: { targetId: 'northstar.app:transition.go' },
                    },
                },
            ],
            relations: [
                {
                    relationId: 'northstar.app:relation.trip_visit',
                    ownership: 'reference',
                    sourceEntity: { targetId: 'northstar.app:entity.trip' },
                    targetEntity: { targetId: booking_rule_fixture_js_1.visitId },
                },
            ],
        };
    };
    for (const id of [unit_stock_fixture_js_1.START, unit_stock_fixture_js_1.RETURN]) {
        strict_1.default.equal((0, linked_step_js_1.compiledLinkedSteps)(design(true, false, id)).problem, null);
        strict_1.default.ok((0, linked_step_js_1.declaresStockStep)(design(true, false, id)), id);
        // A step whose unit is no stock keeps its readers and its bytes.
        strict_1.default.equal((0, linked_step_js_1.declaresStockStep)(design(false, false, id)), false, id);
    }
    // One that only opens a record asks for the reader by itself.
    strict_1.default.ok((0, linked_step_js_1.declaresStockStep)(design(false, true, unit_stock_fixture_js_1.RETURN)));
    const { moves } = (0, linked_step_js_1.compiledLinkedSteps)(design(true, false, unit_stock_fixture_js_1.START));
    strict_1.default.deepEqual(moves, (0, linked_step_js_1.compiledLinkedSteps)(design(false, false, unit_stock_fixture_js_1.START)).moves);
    strict_1.default.ok((0, delivered_unit_fixture_js_1.deliveredUnitRelease)());
    strict_1.default.ok((0, document_posting_engines_js_1.postingOperationReaderFloors)((0, delivered_unit_fixture_js_1.deliveredUnitAuthored)()).includes(linked_step_js_1.LINKED_STEP_STOCK_OPERATION_READER));
    strict_1.default.ok(!(0, document_posting_engines_js_1.postingOperationReaderFloors)(base).includes(linked_step_js_1.LINKED_STEP_STOCK_OPERATION_READER));
});
