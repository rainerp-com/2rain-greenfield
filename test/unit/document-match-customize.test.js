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
 * P2P-1: the `documentMatches` declaration on two unrelated tenant-built
 * families (a mill bill against a material request and a yard intake; a
 * client invoice against a client order and a dispatch: design read
 * amendment 2). The shared binder accepts both and refuses by name what the
 * engine could not evaluate exactly; the compiler surfaces its refusal; the
 * Customize member appends the rule with derived IDs and compiles; the
 * drafter offers only listed IDs and a scripted model drafts the member.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const builder_incoming_match_js_1 = require("../helpers/builder-incoming-match.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const document_match_js_1 = require("../fixtures/document-match.js");
const FAMILIES = [document_match_js_1.MILL, document_match_js_1.SHOP];
function bind(authored) {
    return (0, index_js_1.bindDocumentMatches)((0, index_js_1.normalizeApplicationPackage)(authored));
}
function declared(v, overrides = {}) {
    const { authored } = (0, document_match_js_1.matchCustomized)(v);
    (0, document_match_js_1.withDeliveryProgress)(authored, v);
    authored.documentMatches = [
        JSON.parse(JSON.stringify((0, document_match_js_1.matchDeclaration)(authored, v, overrides))),
    ];
    return authored;
}
/** An order-only rule: no delivery, no classes (compiles without X31). */
function orderOnly(authored, v) {
    const full = (0, document_match_js_1.matchDeclaration)(authored, v);
    return {
        ...full,
        line: {
            quantityFieldId: full.line.quantityFieldId,
            unitPriceFieldId: full.line.unitPriceFieldId,
            discountFieldId: full.line.discountFieldId,
            unitFieldId: full.line.unitFieldId,
        },
        delivery: undefined,
        twoWayClasses: undefined,
        priceBasis: 'order',
    };
}
/** `label` names the case, so a red says which refusal was lost. */
function refusedWith(authored, message, label) {
    const bound = bind(authored);
    strict_1.default.ok(bound.status === 'refused', label);
    strict_1.default.match(bound.message, message, label);
    return bound;
}
(0, node_test_1.default)('one match rule binds on a purchasing-shaped and a sales-shaped family alike', () => {
    for (const v of FAMILIES) {
        const authored = declared(v);
        const bound = bind(authored);
        strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
        strict_1.default.deepEqual(bound.matches.get((0, document_match_js_1.ids)(v).charge), (0, index_js_1.normalizeApplicationPackage)(authored).documentMatches?.[0]);
    }
});
(0, node_test_1.default)('the binder refuses by name what the engine could not evaluate exactly', () => {
    const v = document_match_js_1.MILL;
    const id = (0, document_match_js_1.ids)(v);
    const line = (over) => ({
        line: { ...(0, document_match_js_1.matchDeclaration)((0, document_match_js_1.matchCustomized)(v).authored, v).line, ...over },
    });
    const order = (over) => ({
        order: {
            ...(0, document_match_js_1.matchDeclaration)((0, document_match_js_1.matchCustomized)(v).authored, v).order,
            ...over,
        },
    });
    const delivery = (over) => ({
        delivery: {
            ...(0, document_match_js_1.matchDeclaration)((0, document_match_js_1.matchCustomized)(v).authored, v).delivery,
            ...over,
        },
    });
    const kind = id.chargeField('kind');
    const option = (name) => `northstar.app:option.${kind.split(':field.')[1]}_${name}`;
    const cases = [
        [
            'a type without an issuing role with lines was matched',
            () => declared(v, { entityId: id.order }),
            /issuing role with lines/u,
        ],
        [
            'a text unit price was bound',
            () => declared(v, line({ unitPriceFieldId: id.chargeField('unit') })),
            /stored exact decimals/u,
        ],
        [
            'the line amount as a discount was bound',
            () => declared(v, line({ discountFieldId: id.chargeField('amount') })),
            /its own field, apart from the line amount/u,
        ],
        [
            'a derived decimal as the unit price was bound',
            () => {
                const authored = declared(v, line({ unitPriceFieldId: id.chargeField('net_price') }));
                authored.derivedDecimals = [
                    {
                        schemaVersion: 'v6',
                        fieldId: id.chargeField('net_price'),
                        entityId: id.chargeLines,
                        expression: {
                            kind: 'field',
                            fieldId: id.chargeField('unit_price'),
                        },
                        rounding: 'halfAwayFromZero',
                    },
                ];
                return authored;
            },
            /stored exact decimals of its line type/u,
        ],
        [
            'a unit price wider than 24 whole digits was bound',
            () => {
                const authored = declared(v);
                const field = authored.fields.find((f) => f.fieldId === id.chargeField('unit_price'));
                field.fieldType = { ...field.fieldType, precision: 38, scale: 4 };
                return authored;
            },
            /stored exact decimals of its line type/u,
        ],
        [
            'one field in two line roles was bound',
            () => declared(v, line({ discountFieldId: id.chargeField('unit_price') })),
            /its own field/u,
        ],
        [
            'an order link that is the line parent was bound',
            () => declared(v, order({ relationId: id.chargeParent })),
            /order line through a required, company-scoped link/u,
        ],
        [
            'a text order price was bound',
            () => declared(v, order({ unitPriceFieldId: id.orderField('unit') })),
            /stored exact decimals of the order line type/u,
        ],
        [
            'a decimal order currency was bound',
            () => declared(v, order({ currencyFieldId: id.orderField('unit_price') })),
            /order's currency/u,
        ],
        [
            'an optional order currency was bound',
            () => {
                const authored = declared(v);
                authored.fields.find((f) => f.fieldId === id.orderCurrency).presence = 'optional';
                return authored;
            },
            /order's currency is a required text field/u,
        ],
        [
            "another line type's parent as the order parent was bound",
            () => declared(v, order({ parentRelationId: id.deliveryParent })),
            /parent is a required/u,
        ],
        [
            'half a unit pair was bound',
            () => declared(v, line({ unitFieldId: undefined })),
            /declare their unit together/u,
        ],
        [
            'an undeclared progress link was bound',
            () => declared(v, delivery({ progressLinkId: `northstar.app:link.custom_nothing` })),
            /declared progress link/u,
        ],
        [
            'a progress link over the order link was bound',
            () => {
                const authored = declared(v);
                authored.progressLinks[0].sourceRelation = id.chargeOrderLine;
                return authored;
            },
            /two different lines/u,
        ],
        [
            "the order's currency as the delivery's was bound",
            () => declared(v, delivery({ currencyFieldId: id.orderCurrency })),
            /delivery's currency/u,
        ],
        [
            'a text delivery cost was bound',
            () => declared(v, delivery({ unitCostFieldId: id.deliveryField('unit') })),
            /delivery's unit cost/u,
        ],
        [
            'a delivery-cost basis without a delivery was bound',
            () => declared(v, { delivery: undefined }),
            /delivery-cost price basis/u,
        ],
        [
            'a two-way class named twice was bound',
            () => declared(v, { twoWayClasses: ['freight', 'freight'] }),
            /distinct values/u,
        ],
        [
            'a two-way class that is not a choice of the class field was bound',
            () => declared(v, {
                ...line({ classFieldId: kind }),
                twoWayClasses: [option('freight'), 'Barge'],
            }),
            /distinct values of the line's class field/u,
        ],
        [
            'two-way classes without a delivery were bound',
            () => declared(v, { delivery: undefined, priceBasis: 'order' }),
            /only differ from goods lines when the rule declares a delivery/u,
        ],
        [
            'a line class without two-way classes was bound',
            () => declared(v, { twoWayClasses: undefined }),
            /declared with the classes/u,
        ],
        [
            'an unknown decider was bound',
            () => declared(v, { deciderPermissionId: 'northstar.app:permission.nobody' }),
            /transition permission/u,
        ],
        [
            'a decider that is not a transition permission was bound',
            () => {
                const authored = declared(v);
                const other = authored.permissions.find((p) => p.resource?.targetId === id.charge && p.action !== 'transition');
                authored.documentMatches[0].deciderPermissionId = other.permissionId;
                return authored;
            },
            /transition permission on the matched document type/u,
        ],
        [
            'a transition permission on another type as the decider was bound',
            () => {
                const authored = declared(v);
                const other = authored.permissions.find((p) => p.action === 'transition' && p.resource?.targetId !== id.charge);
                authored.documentMatches[0].deciderPermissionId = other.permissionId;
                return authored;
            },
            /transition permission on the matched document type/u,
        ],
    ];
    for (const [label, build, message] of cases)
        refusedWith(build(), message, label);
    // An order line parented by itself: the normalizer refuses that topology
    // first, so the binder's own guard is driven on a normalized package.
    const normalized = structuredClone((0, index_js_1.normalizeApplicationPackage)(declared(v)));
    const parent = normalized.relations.find((r) => r.relationId === id.orderParent);
    normalized.relations.push({
        ...parent,
        relationId: 'northstar.app:relation.custom_self_parent',
        targetEntity: { ...parent.sourceEntity },
    });
    normalized.documentMatches[0].order.parentRelationId =
        'northstar.app:relation.custom_self_parent';
    const self = (0, index_js_1.bindDocumentMatches)(normalized);
    const selfLabel = 'an order line parented by itself was bound';
    strict_1.default.ok(self.status === 'refused', selfLabel);
    strict_1.default.match(self.message, /parent is a required, company-scoped header relation/u, selfLabel);
    // A choice class binds when its classes are among the field's options.
    const choice = bind(declared(v, {
        ...line({ classFieldId: kind }),
        twoWayClasses: [option('service'), option('freight')],
    }));
    strict_1.default.ok(choice.status === 'bound', JSON.stringify(choice));
    // A rule twice on one type, and one rule ID twice.
    const twice = declared(v);
    twice.documentMatches.push({
        ...twice.documentMatches[0],
        matchId: 'northstar.app:match.second',
    });
    refusedWith(twice, /one match rule on a document type/u, 'a second rule on one type was bound');
    const sameId = declared(v);
    sameId.documentMatches.push({ ...sameId.documentMatches[0] });
    refusedWith(sameId, /match rule ID once/u, 'one rule ID twice was bound');
    // The progress link consumes with another quantity than the charged one.
    const otherQuantity = declared(v);
    otherQuantity.progressLinks[0].quantityField = id.chargeField('discount');
    refusedWith(otherQuantity, /with the quantity it charges for/u, 'a delivery consumed with another quantity was bound');
});
(0, node_test_1.default)('I10: the order link, its parent and the delivery parent are required and company-scoped on both ends', () => {
    for (const v of FAMILIES) {
        const id = (0, document_match_js_1.ids)(v);
        const owned = (entityId, authored = declared(v)) => {
            authored.entities.find((e) => e.entityId === entityId).companyOwnership = 'tenantShared';
            return authored;
        };
        refusedWith(owned(id.order), /parent is a required, company-scoped/u, 'an order header outside the company wall was matched');
        refusedWith(owned(id.orderLines), /order line through a required, company-scoped link/u, 'an order line outside the company wall was matched');
        refusedWith(owned(id.chargeLines), /order line through a required, company-scoped link/u, 'a matched line type outside the company wall was bound');
        const optional = declared(v);
        optional.relations.find((r) => r.relationId === id.chargeOrderLine).required = false;
        refusedWith(optional, /order line through a required, company-scoped link/u, 'an optional order link was bound');
        refusedWith(owned(id.delivery), /delivery's currency is a required text field of the delivery header/u, 'a delivery header outside the company wall was matched');
    }
});
(0, node_test_1.default)("the compiler accepts an order-only rule and refuses a bad one by the binder's name", () => {
    for (const v of FAMILIES) {
        const { authored, bindings } = (0, document_match_js_1.matchCustomized)(v);
        const without = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        strict_1.default.equal(without.status, 'compiled');
        authored.documentMatches = [
            JSON.parse(JSON.stringify(orderOnly(authored, v))),
        ];
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
        authored.documentMatches[0].order.currencyFieldId =
            (0, document_match_js_1.ids)(v).orderField('unit_price');
        const failed = (0, open_item_fixture_js_1.compileOpenItems)(authored, bindings);
        strict_1.default.ok(failed.status !== 'compiled', 'a bad match rule compiled');
        strict_1.default.deepEqual(failed.diagnostics.map((d) => [d.code, d.path, d.rule]), [
            [
                'COMPILER_TYPE_INVALID',
                '$.documentMatches',
                "The order's currency is a required text field of the order header.",
            ],
        ]);
    }
});
function member(authored, v, extra = {}) {
    const rule = orderOnly(authored, v);
    return {
        kind: 'declareDocumentMatch',
        schemaVersion: 'v6',
        entity: rule.entityId,
        line: rule.line,
        order: rule.order,
        priceBasis: 'order',
        deciderPermissionId: rule.deciderPermissionId,
        ...extra,
    };
}
function apply(authored, change) {
    return customization.applyCustomizationPatches(authored, [
        customization.CustomizationPatchSchema.parse(change),
    ]);
}
(0, node_test_1.default)('declareDocumentMatch appends the rule with derived IDs, compiles, and refuses by name', () => {
    for (const v of FAMILIES) {
        const { authored, bindings } = (0, document_match_js_1.matchCustomized)(v);
        const result = apply(authored, member(authored, v));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        const patched = result.authored;
        const local = (0, document_match_js_1.ids)(v).charge.split(':entity.')[1];
        strict_1.default.deepEqual(patched.documentMatches, [
            JSON.parse(JSON.stringify({
                ...orderOnly(authored, v),
                matchId: `northstar.app:match.${local}`,
                toleranceSettingId: `northstar.app:setting.${local}_match_tolerance`,
            })),
        ]);
        const compiled = (0, open_item_fixture_js_1.compileOpenItems)(patched, bindings);
        strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
        // Twice on one type; on a type without an issuing role with lines.
        const twice = apply(patched, member(authored, v));
        strict_1.default.ok(twice.status === 'refused', JSON.stringify(twice));
        strict_1.default.match(twice.message, /already declares a match rule/u);
        const wrong = apply(authored, member(authored, v, { entity: (0, document_match_js_1.ids)(v).order }));
        strict_1.default.equal(wrong.missingCapability, customization.DOCUMENT_MATCH_TARGET_CAPABILITY);
        // The Customize preview says what the rule does, in words.
        strict_1.default.match(customization.renderReleaseDiff({
            diff: { changes: [] },
            from: authored,
            to: patched,
            storage: [],
        }).text, /Checks each line of “.+” against its order line to the cent/u);
    }
});
(0, node_test_1.default)('the drafter lists matchable types with only the IDs the member may name', () => {
    const v = document_match_js_1.MILL;
    const id = (0, document_match_js_1.ids)(v);
    const { authored } = (0, document_match_js_1.matchCustomized)(v);
    (0, document_match_js_1.withDeliveryProgress)(authored, v);
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(authored));
    const [target, ...rest] = targets.documentMatchTargets ?? [];
    strict_1.default.deepEqual(rest, []);
    strict_1.default.equal(target?.entityId, id.charge);
    strict_1.default.deepEqual(target.orderLinks.map((l) => [l.relationId, l.parentRelationId]), [
        [id.chargeOrderLine, id.orderParent],
        [id.chargeDeliveryLine, id.deliveryParent],
    ]);
    strict_1.default.ok(target.orderLinks[0].headerFields.some((f) => f.fieldId === id.orderCurrency));
    strict_1.default.deepEqual(target.progressLinks.map((l) => l.progressLinkId), [id.link]);
    strict_1.default.ok(target.progressLinks[0].lineFields.some((f) => f.fieldId === id.deliveryField('unit_cost')));
    strict_1.default.ok(target.deciders.some((d) => d.permissionId === (0, document_match_js_1.issuePermission)(authored, v)));
    for (const decider of target.deciders)
        strict_1.default.ok(authored.permissions.some((p) => p.permissionId === decider.permissionId &&
            p.action === 'transition' &&
            p.resource.targetId === id.charge), 'a decider that is not a transition permission on the type was offered');
    const system = customization.draftingSystemPrompt(targets);
    strict_1.default.match(system, /Matchable document types \(declareDocumentMatch\)/u);
    strict_1.default.ok(customization.DRAFTING_TOOL.description.includes('declareDocumentMatch'));
    // A matched type is no longer offered.
    const matched = apply(authored, member(authored, v));
    strict_1.default.ok(matched.status === 'applied');
    const after = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(matched.authored));
    strict_1.default.deepEqual(after.documentMatchTargets ?? [], []);
});
(0, node_test_1.default)('a scripted model drafts the member from listed IDs (offline eval; live case owed by P2P-10)', async () => {
    strict_1.default.ok('declareDocumentMatch' in build_eval_cases_js_1.EVAL_CASE_EXCEPTIONS);
    const v = document_match_js_1.SHOP;
    const { authored } = (0, document_match_js_1.matchCustomized)(v);
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    const targets = customization.customizationTargets(definition);
    const answer = member(authored, v);
    let turn = 0;
    const model = {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)([answer]));
            turn += 1;
            return Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: `call-${String(turn)}`,
                        name: customization.DRAFT_CUSTOMIZATION_TOOL,
                        input: answer,
                    },
                ],
            });
        },
    };
    const drafted = await customization.draftPatchFromRequest(model, 'Hold client invoices whose prices differ from the client order.', targets, { definition });
    strict_1.default.equal(drafted.status, 'parsed', JSON.stringify(drafted));
    if (drafted.status !== 'parsed')
        return;
    const result = customization.applyCustomizationPatches(authored, [
        drafted.patch,
    ]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    strict_1.default.equal(result.authored.documentMatches.length, 1);
});
(0, node_test_1.default)('an incoming Builder plan and payable bind their own fields for order-only variance', () => {
    const { match, amount, currency } = (0, builder_incoming_match_js_1.incomingMatch)();
    strict_1.default.equal(match.delivery, undefined);
    // Key sample values by the fields the author created, independently of
    // the rule. This is the first charge, so the full order remains available.
    const prefix = 'northstar.app:field.custom_';
    const fields = new Map([
        ['incoming_requests_currency', 'CAD'],
        ['incoming_requests_lines_expected', '2.5'],
        ['incoming_requests_lines_unit_rate', '3.25'],
        ['incoming_requests_lines_unit', 'm'],
        ['supplier_bill_currency', 'CAD'],
        ['supplier_bill_lines_billed', '2.5'],
        ['supplier_bill_lines_price', '3.25'],
        ['supplier_bill_lines_unit', 'm'],
        ['supplier_bill_lines_amount', '813'],
    ].map(([key, value]) => [prefix + key, value]));
    const read = (key) => {
        strict_1.default.ok(key && fields.has(key), 'missing role ' + String(key));
        return fields.get(key);
    };
    const evaluate = () => (0, index_js_1.matchVariance)({
        matchId: match.matchId,
        version: match.version,
        priceBasis: match.priceBasis,
        currency: read(currency),
        moneyScale: 2,
        deliveryDeclared: Boolean(match.delivery),
        twoWayClasses: match.twoWayClasses ?? [],
        tolerance: {
            revision: 1,
            pricePercent: null,
            lineAbsoluteMinor: 0n,
            absoluteCurrency: 'CAD',
            documentAbsoluteMinor: null,
            holdFavourable: true,
        },
        lines: [
            {
                lineId: 'bill-line',
                amountMinor: BigInt(read(amount)),
                quantity: read(match.line.quantityFieldId),
                unitPrice: read(match.line.unitPriceFieldId),
                unit: read(match.line.unitFieldId),
                remainingQuantity: read(match.order.quantityFieldId),
                order: {
                    lineId: 'request-line',
                    unitPrice: read(match.order.unitPriceFieldId),
                    unit: read(match.order.unitFieldId),
                    currency: read(match.order.currencyFieldId),
                },
                delivery: null,
            },
        ],
    });
    const exact = evaluate();
    strict_1.default.ok(exact.ok);
    strict_1.default.equal(exact.outcome, 'within');
    strict_1.default.equal(exact.expectedTotalMinor, 813n);
    strict_1.default.equal(exact.totalVarianceMinor, 0n);
    fields.set(prefix + 'supplier_bill_lines_unit', 'cm');
    const unit = evaluate();
    strict_1.default.ok(!unit.ok);
    strict_1.default.equal(unit.code, 'MATCH_UNIT_MISMATCH');
    fields.set(prefix + 'supplier_bill_lines_unit', 'm');
    fields.set(prefix + 'incoming_requests_currency', 'USD');
    const mismatch = evaluate();
    strict_1.default.ok(!mismatch.ok);
    strict_1.default.equal(mismatch.code, 'MATCH_CURRENCY_MISMATCH');
    fields.set(prefix + 'incoming_requests_currency', 'CAD');
    fields.set(prefix + 'supplier_bill_lines_price', '3.254');
    const stale = evaluate();
    strict_1.default.ok(!stale.ok);
    strict_1.default.equal(stale.code, 'MATCH_AMOUNT_MISMATCH');
    fields.set(prefix + 'supplier_bill_lines_amount', '814');
    const over = evaluate();
    strict_1.default.ok(over.ok);
    strict_1.default.equal(over.outcome, 'held');
    strict_1.default.equal(over.totalVarianceMinor, 1n);
    strict_1.default.deepEqual(over.lines[0]?.held, ['lineAbsolute']);
    fields.set(prefix + 'supplier_bill_lines_billed', '2.500000001');
    const excess = evaluate();
    strict_1.default.ok(!excess.ok);
    strict_1.default.equal(excess.code, 'MATCH_QUANTITY_OVER_CAP');
});
(0, node_test_1.default)('a progress reversal cannot yet use the payable’s Issue and Void transitions', () => {
    const result = (0, builder_incoming_match_js_1.attemptDeliveryMatch)();
    strict_1.default.equal(result.status, 'unsupported');
    strict_1.default.equal(result.missingCapability, 'this line progress rule');
    strict_1.default.equal(result.message, 'Choose an action from the initial state and the action that takes it back.');
});
(0, node_test_1.default)('a posted charge previews issue and void against the delivery allocation', () => {
    const fixture = (0, builder_incoming_match_js_1.pricedChargeSetup)();
    const before = JSON.stringify(fixture);
    const { revision, rule, deliveryRelationId } = fixture;
    const ns = 'northstar.app:';
    const measureId = ns + 'measure.custom_supplier_bill';
    const preview = (candidate) => (0, index_js_1.previewPostedCharge)(revision, candidate, deliveryRelationId, measureId);
    const result = preview(rule);
    strict_1.default.ok(result, 'missing charge preview');
    const { link, measure, source } = result;
    strict_1.default.equal(result.issueOperationId, ns + 'operation.custom_supplier_bill_action_issue', 'wrong issue operation');
    strict_1.default.equal(result.voidOperationId, ns + 'operation.custom_supplier_bill_action_void', 'wrong void operation');
    strict_1.default.equal(link.applyTransition, ns + 'transition.custom_supplier_bill_issue', 'wrong issue transition');
    strict_1.default.equal(link.undoTransition, ns + 'transition.custom_supplier_bill_void', 'wrong void transition');
    strict_1.default.equal(link.quantityField, ns + 'field.custom_supplier_bill_lines_billed', 'wrong charge quantity');
    strict_1.default.equal(link.unitField, ns + 'field.custom_supplier_bill_lines_unit', 'wrong charge unit');
    strict_1.default.equal(link.id, ns + 'link.custom_supplier_bill', 'wrong charge link');
    strict_1.default.equal(source.linkId, ns + 'link.custom_intake', 'wrong source link');
    strict_1.default.equal(link.sourceRelation, deliveryRelationId, 'wrong delivery relation');
    strict_1.default.equal(link.measureId, measureId, 'wrong charge measure');
    strict_1.default.equal(measure.id, measureId, 'wrong measure identity');
    strict_1.default.equal(measure.sourceLineType, ns + 'entity.custom_intake_lines', 'wrong delivery lines');
    strict_1.default.equal(measure.sourceParentRelation, ns + 'relation.custom_intake_lines_parent', 'wrong delivery parent');
    strict_1.default.equal(measure.unitField, ns + 'field.custom_intake_lines_unit', 'wrong delivery unit');
    strict_1.default.deepEqual(measure.cap, { kind: 'storedField', fieldId: ns + 'field.custom_intake_lines_quantity' }, 'wrong delivery cap');
    strict_1.default.equal(result.rule.order.unitPriceFieldId, ns + 'field.custom_incoming_requests_lines_unit_rate', 'wrong order rate');
    strict_1.default.equal(result.rule.delivery?.unitCostFieldId, ns + 'field.custom_intake_lines_unit_cost', 'wrong delivery price');
    strict_1.default.equal(result.amountFieldId, ns + 'field.custom_supplier_bill_lines_amount', 'wrong charge amount');
    strict_1.default.deepEqual(result.rule, rule, 'changed charge rule');
    strict_1.default.equal(preview({
        ...rule,
        order: {
            ...rule.order,
            quantityFieldId: rule.order.unitPriceFieldId,
            unitPriceFieldId: rule.order.quantityFieldId,
        },
    }), null, 'accepted swapped order quantity');
    strict_1.default.equal(preview({
        ...rule,
        line: { ...rule.line, unitFieldId: undefined },
        order: { ...rule.order, unitFieldId: undefined },
    }), null, 'accepted missing units');
    strict_1.default.equal(preview({
        ...rule,
        delivery: {
            ...rule.delivery,
            unitCostFieldId: source.deliveryQuantityFieldId,
        },
    }), null, 'accepted delivery quantity as cost');
    strict_1.default.equal(preview({
        ...rule,
        delivery: {
            ...rule.delivery,
            currencyFieldId: ns + 'field.custom_intake_name',
        },
    }), null, 'accepted wrong delivery currency');
    strict_1.default.equal((0, index_js_1.previewPostedCharge)(revision, rule, rule.order.relationId, measureId), null, 'accepted order as delivery');
    strict_1.default.equal((0, index_js_1.previewPostedCharge)(revision, rule, deliveryRelationId, source.measureId), null, 'accepted existing measure');
    strict_1.default.equal(preview({
        ...rule,
        delivery: { ...rule.delivery, progressLinkId: source.linkId },
    }), null, 'accepted existing link');
    strict_1.default.equal((0, index_js_1.previewPostedCharge)(revision, rule, deliveryRelationId, link.id), null, 'accepted the same measure and link identity');
    strict_1.default.equal((0, index_js_1.previewPostedCharge)(revision, rule, deliveryRelationId, source.linkId), null, 'accepted an existing link as a measure');
    strict_1.default.equal(preview({
        ...rule,
        delivery: { ...rule.delivery, progressLinkId: source.measureId },
    }), null, 'accepted an existing measure as a link');
    const withoutVoid = {
        ...revision,
        openItems: revision.openItems.map((item) => item.entityId === rule.entityId ? { ...item, void: undefined } : item),
    };
    strict_1.default.equal((0, index_js_1.previewPostedCharge)(withoutVoid, rule, deliveryRelationId, measureId), null, 'accepted missing void');
    strict_1.default.equal(preview({
        ...rule,
        line: {
            ...rule.line,
            classFieldId: ns + 'field.custom_supplier_bill_lines_item',
        },
        twoWayClasses: ['Service'],
    }), null, 'accepted two-way classes');
    strict_1.default.equal(preview({ ...rule, delivery: undefined, priceBasis: 'order' }), null, 'accepted order-only rule');
    strict_1.default.ok(JSON.stringify(fixture) === before, 'preview changed inputs');
});
(0, node_test_1.default)('a proposed charge reads the stored cells of the selected order and bill', () => {
    const { revision, rule, deliveryRelationId } = (0, builder_incoming_match_js_1.pricedChargeSetup)();
    const ns = 'northstar.app:';
    const preview = (0, index_js_1.previewPostedCharge)(revision, rule, deliveryRelationId, ns + 'measure.custom_supplier_bill');
    strict_1.default.ok(preview, 'missing charge preview');
    const { link, source, amountFieldId, currencyFieldId } = preview;
    strict_1.default.equal(currencyFieldId, ns + 'field.custom_supplier_bill_currency', 'wrong charge currency');
    const charge = {
        recordId: 'bill',
        entityId: rule.entityId,
        values: { [currencyFieldId]: 'CAD' },
    };
    const order = {
        recordId: 'request',
        entityId: source.orderEntityId,
        values: { [rule.order.currencyFieldId]: 'CAD' },
    };
    const orderLine = {
        recordId: 'entry',
        entityId: source.orderLineEntityId,
        values: {
            [rule.order.parentRelationId]: order.recordId,
            [rule.order.unitFieldId]: 'EA',
            [rule.order.quantityFieldId]: '10',
            [rule.order.unitPriceFieldId]: '7',
        },
    };
    const receipt = {
        linkId: source.linkId,
        measureId: source.measureId,
        orderId: order.recordId,
        orderLineId: orderLine.recordId,
        deliveryLineId: 'intake-line',
        movementId: 'movement',
        currency: 'CAD',
        minorScale: 2,
        unit: 'EA',
        unitCost: '4',
        entitlement: { quantity: '5', amountMinor: 2000n },
        settlements: [],
    };
    const line = (changes = {}, recordId = 'bill-line') => ({
        recordId,
        entityId: link.targetLineType,
        values: {
            [link.lineParentRelation]: charge.recordId,
            [rule.order.relationId]: orderLine.recordId,
            [deliveryRelationId]: receipt.deliveryLineId,
            [rule.line.unitFieldId]: 'EA',
            [rule.line.quantityFieldId]: '5',
            [rule.line.unitPriceFieldId]: '4',
            [amountFieldId]: '20.00',
            ...changes,
        },
    });
    const read = {
        charge,
        lines: [line()],
        orders: [order],
        orderLines: [orderLine],
        sources: [receipt],
        tolerance: { ...index_js_1.DOCUMENT_TOLERANCE_STORED_DEFAULT, revision: 0 },
        toleranceSettingId: rule.toleranceSettingId,
        moneyScale: 2,
    };
    const match = (changes = {}) => (0, index_js_1.matchPostedCharge)(preview, { ...read, ...changes });
    const exact = match();
    strict_1.default.ok(exact.ok && exact.outcome === 'within', 'held the exact posted cost');
    strict_1.default.equal(exact.expectedTotalMinor, 2000n, 'ignored posted clearing');
    strict_1.default.equal(exact.chargedTotalMinor, 2000n, 'wrong stored charge in cents');
    strict_1.default.equal(exact.lines[0]?.expectedUnit, '4', 'used order rate instead of receipt cost');
    strict_1.default.equal(exact.lines[0]?.clearingMovementId, receipt.movementId, 'lost the posted movement');
    strict_1.default.deepEqual(match({ lines: [line({ [amountFieldId]: '20.0000' })] }), exact, 'trailing zeroes changed the match');
    const higher = match({
        lines: [
            line({ [rule.line.unitPriceFieldId]: '5', [amountFieldId]: '25.00' }),
        ],
    });
    strict_1.default.ok(higher.ok && higher.outcome === 'held', 'admitted a higher bill price');
    strict_1.default.equal(higher.totalVarianceMinor, 500n, 'wrong stored bill variance');
    const refuse = (message, changes, code) => {
        const result = match(changes);
        strict_1.default.ok(!result.ok, message);
        if (code)
            strict_1.default.equal(result.code, code, message);
    };
    refuse('accepted a stale stored amount', { lines: [line({ [amountFieldId]: '20.01' })] }, 'MATCH_AMOUNT_MISMATCH');
    refuse('rounded a fractional cent', {
        lines: [line({ [amountFieldId]: '20.001' })],
    });
    for (const key of ['charge', 'lines', 'orders', 'orderLines']) {
        const row = key === 'charge' ? read.charge : read[key][0];
        for (const id of Object.keys(row.values)) {
            const values = { ...row.values };
            delete values[id];
            const missing = { ...row, values };
            refuse('accepted missing ' + id, key === 'charge' ? { charge: missing } : { [key]: [missing] });
        }
    }
    refuse('accepted another bill parent', {
        lines: [line({ [link.lineParentRelation]: 'other' })],
    });
    refuse('accepted another order line', {
        lines: [line({ [rule.order.relationId]: 'other' })],
    });
    refuse('accepted another receipt line', {
        lines: [line({ [deliveryRelationId]: 'other' })],
    });
    refuse('accepted another order parent', {
        sources: [{ ...receipt, orderId: 'other' }],
    });
    refuse('accepted another allocation link', {
        sources: [{ ...receipt, linkId: link.id }],
    });
    refuse('accepted another allocation measure', {
        sources: [{ ...receipt, measureId: link.measureId }],
    });
    refuse('accepted another tolerance setting', {
        toleranceSettingId: ns + 'setting.other',
    });
    refuse('accepted another receipt scale', {
        sources: [{ ...receipt, minorScale: 3 }],
    });
    refuse('accepted duplicate posted sources', { sources: [receipt, receipt] });
    refuse('accepted duplicate order lines', {
        orderLines: [orderLine, orderLine],
    });
    refuse('accepted another charge type', {
        charge: { ...charge, entityId: order.entityId },
    });
    refuse('accepted another line type', {
        lines: [{ ...line(), entityId: orderLine.entityId }],
    });
    refuse('accepted another source type', {
        orders: [{ ...order, entityId: charge.entityId }],
    });
    refuse('accepted an unpriced movement', {
        sources: [{ ...receipt, unitCost: '' }],
    });
    refuse('accepted another order currency', {
        orders: [{ ...order, values: { [rule.order.currencyFieldId]: 'USD' } }],
    }, 'MATCH_CURRENCY_MISMATCH');
    refuse('accepted another order unit', {
        orderLines: [
            {
                ...orderLine,
                values: { ...orderLine.values, [source.orderUnitFieldId]: 'BOX' },
            },
        ],
    }, 'MATCH_UNIT_MISMATCH');
    refuse('accepted another charge unit', {
        lines: [line({ [link.unitField]: 'BOX' })],
    }, 'MATCH_UNIT_MISMATCH');
    refuse('accepted another posted order line', {
        sources: [{ ...receipt, orderLineId: 'other' }],
    });
    refuse('accepted an unrelated order header', {
        orders: [{ ...order, recordId: 'other' }],
    });
    const changedCost = match({
        sources: [{ ...receipt, unitCost: '4.0001' }],
    });
    strict_1.default.ok(changedCost.ok &&
        changedCost.outcome === 'held' &&
        changedCost.lines[0]?.expectedUnit === '4.0001', 'ignored the posted unit cost when comparing prices');
    const partial = match({
        lines: [line({ [rule.line.quantityFieldId]: '1.5', [amountFieldId]: '6' })],
    });
    strict_1.default.ok(partial.ok &&
        partial.chargedTotalMinor === 600n &&
        partial.expectedTotalMinor === 600n, 'lost a partial quantity');
    const two = line({ [rule.line.quantityFieldId]: '2', [amountFieldId]: '8.00' }, 'second');
    const three = line({
        [rule.line.quantityFieldId]: '3',
        [amountFieldId]: '12.00',
    });
    const split = match({ lines: [three, two] });
    strict_1.default.ok(split.ok && split.expectedTotalMinor === 2000n, 'refused a split within the receipt cap');
    refuse('gave each bill line a separate receipt cap', { lines: [three, { ...three, recordId: 'second' }] }, 'MATCH_QUANTITY_OVER_CAP');
    refuse('reused a settled receipt quantity', {
        sources: [
            {
                ...receipt,
                settlements: [{ quantity: '1', clearingMinor: 400n, live: true }],
            },
        ],
    }, 'MATCH_QUANTITY_OVER_CAP');
});
(0, node_test_1.default)('a charge draft requires both source headers and reconstructs all five members', () => {
    const { authored } = (0, builder_incoming_match_js_1.pricedChargeSetup)();
    const ns = 'northstar.app:entity.';
    const account = ns + 'party';
    const order = ns + 'custom_incoming_requests';
    const delivery = ns + 'custom_intake';
    const target = delivery + '_lines';
    const readable = customization.staffLineReferenceTargets(authored);
    const choices = customization.staffChargeTargets(authored, readable);
    strict_1.default.deepEqual(choices.map((c) => [c.target, c.orderLine]), [[target, order + '_lines']], 'charge source did not follow the installed receipt');
    // ROLLBACK-DRIFT-2: also when the order's lines have a name of their own.
    const own = (value) => JSON.parse(JSON.stringify(value).replaceAll(/custom_incoming_requests_lines(?![a-z0-9])/gu, 'custom_incoming_requests_goods'));
    strict_1.default.deepEqual(customization.staffChargeTargets(own(authored), own(readable)), own(choices), 'an order with lines of their own name can no longer be billed against');
    strict_1.default.deepEqual(choices[0].queries, [order, delivery].flatMap((header) => ['get', 'list'].map((kind) => header.replace(':entity.', ':query.') + '_lines_' + kind)), 'missing source line access check');
    for (const denied of [order, delivery]) {
        strict_1.default.deepEqual(customization.staffChargeTargets(authored, readable.filter((c) => c.target !== denied)), [], 'charge draft disclosed an unreadable source');
    }
    const draft = (source, party) => customization.draftChargeRecord(authored, 'Freight check', {
        account: party,
        target: source,
    });
    strict_1.default.equal(draft(order + '_lines', account), null, 'charge treated an order as a delivery');
    strict_1.default.equal(draft(target, order + '_lines'), null, 'charge treated a child line as an account');
    const proposed = draft(target, account);
    strict_1.default.ok(proposed);
    const parse = (value) => customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(value));
    const saved = parse(proposed);
    strict_1.default.ok(customization.matchesLinkedDocument(authored, saved), 'charge design was not reproducible');
    // Only the selected account is readable to the author. An approver
    // can also see the second type with the same visible name.
    const catalog = authored;
    const hidden = ns + 'item';
    const ambiguous = {
        ...catalog,
        entities: catalog.entities.map((e) => e.entityId === account
            ? { ...e, label: 'Ven\u200Bdor' }
            : e.entityId === hidden
                ? { ...e, label: 'Vendor' }
                : e),
    };
    const both = customization
        .staffLineReferenceTargets(ambiguous)
        .filter((r) => r.target === account || r.target === hidden);
    strict_1.default.equal(both.length, 2);
    strict_1.default.deepEqual(both.filter((r) => r.target !== hidden).map((r) => r.target), [account]);
    strict_1.default.equal(customization.draftChargeRecord(ambiguous, 'Freight check', {
        account,
        target,
    }), null, 'charge accepted a visually ambiguous account outside the author grants');
    strict_1.default.equal(customization.matchesLinkedDocument(ambiguous, saved), false, 'charge reconstruction accepted a visually ambiguous account');
    const existing = readable.find((r) => r.target === account).label;
    for (const visible of [existing, 'Intake', 'Incoming requests']) {
        const name = visible.slice(0, 1) + '\u200B' + visible.slice(1);
        strict_1.default.equal(customization.draftChargeRecord(authored, name, { account, target }), null, 'charge name obscured an existing account or source');
    }
    const renamed = {
        ...catalog,
        entities: catalog.entities.map((e) => e.entityId === hidden ? { ...e, label: 'Fre\u200Bight check' } : e),
    };
    strict_1.default.equal(customization.matchesLinkedDocument(renamed, saved), false, 'review rebuilt a charge that obscured an existing type');
    const reserved = 'Vendor bill';
    strict_1.default.ok(catalog.entities.some((e) => e.label === reserved));
    strict_1.default.equal(readable.some((r) => r.label === reserved), false);
    strict_1.default.equal(customization.draftChargeRecord(authored, reserved, { account, target }), null, 'charge copied the name of a non-selectable header');
    const shadowed = {
        ...catalog,
        entities: catalog.entities.map((e) => e.entityId === account ? { ...e, label: 'Vendor\u200B bill' } : e),
    };
    strict_1.default.equal(customization.matchesLinkedDocument(shadowed, saved), false, 'review confused the account with a non-selectable header');
    const override = '\u202ErodneV\u202C';
    strict_1.default.equal(customization.draftChargeRecord(authored, override, { account, target }), null, 'charge allowed explicit direction changes in the proposed name');
    for (const id of [account, order, delivery]) {
        const reordered = {
            ...catalog,
            entities: catalog.entities.map((e) => e.entityId === id ? { ...e, label: override } : e),
        };
        strict_1.default.equal(customization.matchesLinkedDocument(reordered, saved), false, 'review accepted a direction override on an account or source');
    }
    strict_1.default.ok(customization.draftChargeRecord(authored, 'مراجعة التكاليف', {
        account,
        target,
    }), 'ordinary right-to-left text remains usable');
    const legacy = {
        ...catalog,
        entities: catalog.entities.map((e) => e.entityId === hidden ? { ...e, label: override } : e),
    };
    strict_1.default.equal(customization.draftChargeRecord(legacy, 'Vendor', { account, target }), null, 'charge shadowed a legacy name with reordered text');
    strict_1.default.ok(customization.matchesLinkedDocument(legacy, saved), 'an unrelated legacy name blocked a distinct charge');
    const ambiguousLegacy = {
        ...legacy,
        entities: legacy.entities.map((e) => e.entityId === account ? { ...e, label: 'Vendor' } : e),
    };
    strict_1.default.equal(customization.matchesLinkedDocument(ambiguousLegacy, saved), false, 'a legacy override disguised the selected account');
    const [header, lines, party, request, receipt] = proposed.patches;
    strict_1.default.equal(proposed.patches.length, 5);
    strict_1.default.deepEqual(proposed.patches.map((m) => m.kind), ['addRecordType', 'addLineTable', 'addLink', 'addLink', 'addLink']);
    const edited = (members) => customization.matchesLinkedDocument(authored, parse({ ...proposed, patches: members }));
    strict_1.default.equal(edited([header, lines, party, { ...request, target }, receipt]), false, 'charge approval accepted a substituted source');
    strict_1.default.equal(edited([header, lines, party, request, { ...receipt, required: false }]), false, 'charge approval accepted an optional receipt');
    strict_1.default.equal(edited([
        ...proposed.patches,
        {
            kind: 'addLink',
            entity: ns + 'custom_freight_check',
            label: 'Extra',
            target: account,
            required: true,
        },
    ]), false, 'charge approval accepted an extra change');
    const applied = customization.applyCustomizationPatches(authored, [saved], undefined, true);
    strict_1.default.equal(applied.status, 'applied');
    if (applied.status !== 'applied')
        return;
    const model = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    const terms = customization.renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(authored),
        to: model,
    }).text;
    strict_1.default.ok(terms.includes('New required link "Request" from Freight check lines to Incoming requests lines.'), 'approval omitted the source request');
    strict_1.default.ok(terms.includes('New required link "Delivery" from Freight check lines to Intake lines.'), 'approval omitted the selected receipt');
    const fields = model.fields.filter((f) => f.entity.targetId === ns + 'custom_freight_check_lines');
    const id = (key) => 'northstar.app:field.custom_freight_check_lines_' + key;
    const field = (key) => fields.find((f) => f.fieldId === id(key));
    strict_1.default.equal(field('billed')?.presence, 'required');
    strict_1.default.equal(field('price')?.presence, 'required');
    strict_1.default.equal(field('amount')?.presence, 'required', 'charge amount must be supplied');
    const decimal = (key) => {
        const type = field(key)?.fieldType;
        return type?.kind === 'exactDecimalFieldType'
            ? [type.precision, type.scale]
            : null;
    };
    strict_1.default.deepEqual(decimal('billed'), [29, 9], 'charge changed stock quantity precision');
    strict_1.default.deepEqual(decimal('price'), [38, 18], 'charge changed price precision');
});
(0, node_test_1.default)('editable charge terms follow the selected request and never stand in for issue', () => {
    const { authored } = (0, builder_incoming_match_js_1.pricedChargeSetup)();
    const ns = 'northstar.app:';
    const entityId = ns + 'entity.custom_cost_review';
    const rate = ns + 'field.custom_incoming_requests_lines_unit_rate';
    const supplier = ns + 'relation.custom_incoming_requests_supplier';
    const choice = {
        entityId,
        orderUnitPriceFieldId: rate,
        orderAccountRelationId: supplier,
    };
    const proposed = customization.draftChargeRecord(authored, 'Cost review', {
        account: ns + 'entity.party',
        target: ns + 'entity.custom_intake_lines',
    });
    strict_1.default.ok(proposed);
    const applied = customization.applyCustomizationPatches(authored, [
        customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(proposed)),
    ], undefined, true);
    strict_1.default.ok(applied.status === 'applied');
    const model = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.ok(model.languageVersion === 'v6');
    const inspect = (revision) => customization.editableChargeTerms(revision, choice);
    const terms = inspect(model);
    strict_1.default.ok(terms, 'the editable charge could not be checked');
    const sourceView = customization.chargeSourceView(model, entityId);
    strict_1.default.deepEqual(sourceView?.terms, terms, 'saved price view did not follow the only source');
    const selectedRate = model.fields.find((f) => f.fieldId === rate);
    const selectedReference = model.relations.find((r) => r.relationId === supplier);
    strict_1.default.equal(customization.chargeSourceView({
        ...model,
        fields: [
            ...model.fields,
            {
                ...selectedRate,
                fieldId: index_js_1.CanonicalIdSchema.parse(rate + '_other'),
            },
        ],
    }, entityId), null, 'saved price view guessed between different rates');
    strict_1.default.equal(customization.chargeSourceView({
        ...model,
        relations: [
            ...model.relations,
            {
                ...selectedReference,
                relationId: index_js_1.CanonicalIdSchema.parse(supplier + '_other'),
            },
        ],
    }, entityId), null, 'saved price view guessed between different accounts');
    strict_1.default.equal(terms.source.deliveryLineEntityId, ns + 'entity.custom_intake_lines');
    strict_1.default.equal(terms.source.orderLineEntityId, ns + 'entity.custom_incoming_requests_lines');
    strict_1.default.equal(terms.rule.order.unitPriceFieldId, rate);
    strict_1.default.equal(terms.rule.toleranceSettingId, ns + 'setting.custom_cost_review_match_tolerance', 'charge used a different type’s tolerance');
    strict_1.default.equal(terms.rule.priceBasis, 'deliveryCostElseOrder', 'charge ignored the posted cost');
    strict_1.default.equal(terms.rule.line.unitPriceFieldId, ns + 'field.custom_cost_review_lines_price');
    strict_1.default.equal(terms.amountFieldId, ns + 'field.custom_cost_review_lines_amount');
    strict_1.default.equal('issueOperationId' in terms, false);
    strict_1.default.equal('deciderPermissionId' in terms.rule, false);
    strict_1.default.equal('applyTransition' in terms.link, false);
    const refuse = (revision, reason) => strict_1.default.equal(inspect(revision), null, 'editable charge accepted ' + reason);
    const first = model.stateMachines[0];
    const item = model.openItems[0];
    strict_1.default.ok(first && item);
    for (const id of [entityId, entityId + '_lines']) {
        refuse({
            ...model,
            stateMachines: [
                ...model.stateMachines,
                { ...first, entity: { ...first.entity, targetId: id } },
            ],
        }, 'an existing lifecycle');
        refuse({ ...model, openItems: [...model.openItems, { ...item, entityId: id }] }, 'an existing issuing role');
        refuse({
            ...model,
            entities: model.entities.map((e) => e.entityId === id ? { ...e, companyOwnership: 'tenantShared' } : e),
        }, 'a shared record');
    }
    const replaced = (relationId, patch) => ({
        ...model,
        relations: model.relations.map((r) => r.relationId === relationId ? { ...r, ...patch } : r),
    });
    const chargeAccount = ns + 'relation.custom_cost_review_account';
    strict_1.default.deepEqual(terms.account, { charge: chargeAccount, order: supplier });
    for (const id of [chargeAccount, ns + 'relation.missing']) {
        strict_1.default.equal(customization.editableChargeTerms(model, {
            ...choice,
            orderAccountRelationId: id,
        }), null, 'editable charge accepted an unrelated account link');
    }
    refuse(replaced(supplier, { lifecycle: 'retired' }), 'a retired order account');
    refuse(replaced(supplier, { required: false }), 'an optional order account');
    refuse(replaced(supplier, { ownership: 'parentScopedChild' }), 'an owned order account');
    refuse(replaced(supplier, { cardinality: 'oneToMany' }), 'a plural order account');
    refuse(replaced(chargeAccount, { targetEntity: { targetId: ns + 'entity.item' } }), 'different account types');
    const location = ns + 'relation.custom_incoming_requests_location';
    strict_1.default.ok(model.relations.some((r) => r.relationId === location));
    strict_1.default.equal(customization.editableChargeTerms(replaced(chargeAccount, {
        targetEntity: { targetId: ns + 'entity.location' },
    }), { ...choice, orderAccountRelationId: location }), null, 'editable charge accepted the stock location as its account');
    for (const id of [
        terms.link.lineParentRelation,
        terms.link.sourceRelation,
        terms.rule.order.relationId,
        ns + 'relation.custom_cost_review_account',
    ]) {
        refuse(replaced(id, { required: false }), 'an optional link');
    }
    refuse(replaced(terms.rule.order.relationId, {
        targetEntity: { targetId: terms.source.deliveryLineEntityId },
    }), 'a different order line type');
    refuse(replaced(terms.link.sourceRelation, {
        targetEntity: { targetId: terms.source.orderLineEntityId },
    }), 'an order as the posted receipt');
    const field = (id, patch) => ({
        ...model,
        fields: model.fields.map((f) => f.fieldId === id ? { ...f, ...patch } : f),
    });
    refuse(field(rate, { presence: 'optional' }), 'an optional order price');
    refuse(field(terms.link.quantityField, { lifecycle: 'retired' }), 'a retired quantity');
    // A subsequent design can keep the same decimal shape but change
    // its meaning. Neither money declaration can supply a quantity.
    const original = applied.authored;
    const billed = terms.link.quantityField;
    const logical = [
        ...(original.logicalFields ?? []),
        {
            schemaVersion: 'v6',
            entityId: entityId + '_lines',
            fieldId: billed,
            logicalType: 'money',
        },
    ];
    const monetary = original.entities.map((e) => {
        if (e.entityId !== entityId + '_lines')
            return e;
        const amounts = e.reportSource?.amounts ?? [];
        const amount = amounts.find((a) => a.fieldId === terms.amountFieldId);
        strict_1.default.ok(amount);
        return {
            ...e,
            reportSource: {
                ...e.reportSource,
                amounts: [...amounts, { ...amount, fieldId: billed }],
            },
        };
    });
    const revised = (0, index_js_1.normalizeApplicationPackage)({
        ...original,
        logicalFields: logical,
        entities: monetary,
    });
    strict_1.default.ok(revised.languageVersion === 'v6');
    refuse(revised, 'a monetary billed quantity');
    refuse({ ...model, logicalFields: revised.logicalFields }, 'a logical money quantity');
    refuse({ ...model, entities: revised.entities }, 'a reported money quantity');
    for (const [id, owner, role] of [
        [terms.rule.line.unitPriceFieldId, entityId + '_lines', 'charge rate'],
        [rate, terms.source.orderLineEntityId, 'order rate'],
    ]) {
        refuse({
            ...model,
            logicalFields: [
                ...(model.logicalFields ?? []),
                {
                    fieldId: id,
                    entityId: owner,
                    schemaVersion: 'v6',
                    logicalType: 'money',
                },
            ],
        }, 'a monetary ' + role);
        refuse({
            ...model,
            entities: model.entities.map((e) => {
                if (e.entityId !== owner)
                    return e;
                const amounts = e.reportSource?.amounts ?? [];
                strict_1.default.ok(amounts[0]);
                return {
                    ...e,
                    reportSource: {
                        ...e.reportSource,
                        amounts: [...amounts, { ...amounts[0], fieldId: id }],
                    },
                };
            }),
        }, 'a reported ' + role);
    }
    refuse({
        ...model,
        logicalFields: [
            ...(model.logicalFields ?? []),
            {
                fieldId: billed,
                entityId: entityId + '_lines',
                schemaVersion: 'v6',
                logicalType: 'quantity',
                unitLabel: 'kg',
            },
        ],
    }, 'a second unit on the billed quantity');
    const pricedAsMoney = {
        ...original,
        logicalFields: logical.map((f) => f.fieldId === billed
            ? { ...f, fieldId: terms.rule.line.unitPriceFieldId }
            : f),
        entities: monetary.map((e) => e.entityId !== entityId + '_lines'
            ? e
            : {
                ...e,
                reportSource: {
                    ...e.reportSource,
                    amounts: e.reportSource.amounts.map((a) => a.fieldId === billed
                        ? { ...a, fieldId: terms.rule.line.unitPriceFieldId }
                        : a),
                },
            }),
    };
    refuse((0, index_js_1.normalizeApplicationPackage)(pricedAsMoney), 'a price with a separate currency declaration');
    refuse({ ...model, derivedDecimals: [{ fieldId: rate }] }, 'a computed order price');
    refuse({
        ...model,
        logicalFields: model.logicalFields?.filter((f) => f.fieldId !== terms.currencyFieldId),
    }, 'a currency without a declaration');
    const changedMoney = (currency) => ({
        ...model,
        entities: model.entities.map((e) => e.entityId === entityId + '_lines'
            ? {
                ...e,
                reportSource: {
                    amounts: [
                        {
                            fieldId: terms.amountFieldId,
                            currency: {
                                kind: 'stored',
                                fieldId: terms.currencyFieldId,
                                via: [terms.link.lineParentRelation],
                                ...currency,
                            },
                        },
                    ],
                },
            }
            : e),
    });
    refuse(changedMoney({ fieldId: terms.rule.order.currencyFieldId }), 'another currency');
    refuse(changedMoney({ via: [terms.link.sourceRelation] }), 'a different currency path');
    refuse(changedMoney({
        via: [terms.link.lineParentRelation, terms.link.sourceRelation],
    }), 'an extra currency hop');
    strict_1.default.equal(customization.editableChargeTerms(model, {
        ...choice,
        orderUnitPriceFieldId: terms.rule.line.unitPriceFieldId,
    }), null, 'editable charge borrowed a price from another type');
});
(0, node_test_1.default)('charge product references follow the priced receipt and remain required on replay', () => {
    const { authored } = (0, builder_incoming_match_js_1.pricedChargeSetup)();
    const ns = 'northstar.app:';
    const target = ns + 'entity.custom_intake_lines';
    const product = ns + 'entity.item';
    const account = ns + 'entity.party';
    const readable = customization.staffLineReferenceTargets(authored);
    const offer = (types) => customization
        .staffChargeTargets(authored, types)
        .find((t) => t.target === target);
    strict_1.default.equal(offer(readable)?.product, product, 'the receipt did not offer its product type');
    strict_1.default.equal(offer(readable.filter((t) => t.target !== product))?.product, undefined, 'offered a hidden product type');
    const design = (product) => customization.draftChargeRecord(authored, 'Cost review', {
        account,
        target,
        product,
    });
    strict_1.default.equal(design(account), null, 'the account type was substituted for the product');
    const change = design(product);
    strict_1.default.ok(change);
    const saved = customization.preparePatchForRecording(customization.CustomizationPatchSchema.parse(change));
    strict_1.default.ok(customization.matchesLinkedDocument(authored, saved), 'the product choice was lost on replay');
    const applied = customization.applyCustomizationPatches(authored, [saved], undefined, true);
    strict_1.default.ok(applied.status === 'applied');
    const model = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.ok(model.languageVersion === 'v6');
    const approval = customization.renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(authored),
        to: model,
    }).text;
    strict_1.default.ok(approval.includes('New required link "Product" from Cost review lines to Item.'), 'approval omitted the product target');
    const terms = (definition) => customization.editableChargeTerms(definition, {
        entityId: ns + 'entity.custom_cost_review',
        orderUnitPriceFieldId: ns + 'field.custom_incoming_requests_lines_unit_rate',
        orderAccountRelationId: ns + 'relation.custom_incoming_requests_supplier',
    });
    const id = ns + 'relation.custom_cost_review_lines_product';
    strict_1.default.equal(terms(model)?.productRelationId, id, 'lost the required product binding');
    const link = model.relations.find((r) => r.relationId === id);
    strict_1.default.equal(link.targetEntity.targetId, product);
    strict_1.default.equal(link.required, true);
    const rest = model.relations.filter((r) => r !== link);
    strict_1.default.equal(terms({ ...model, relations: rest }), null, 'silently fell back to a plain charge');
    strict_1.default.equal(terms({ ...model, relations: [...rest, { ...link, required: false }] }), null, 'accepted an optional product');
    strict_1.default.equal(terms({
        ...model,
        relations: [
            ...rest,
            {
                ...link,
                targetEntity: {
                    ...link.targetEntity,
                    targetId: account,
                },
            },
        ],
    }), null, 'accepted a product link to another type');
});
(0, node_test_1.default)('a payable posting can bind the product, receipt and stored quantity without authorizing issue', () => {
    const ns = 'northstar.app:';
    const { receiptSource, revision, post, stockLines, goods, create, attempt } = (0, builder_incoming_match_js_1.stockBillSetup)();
    strict_1.default.equal(customization.OpenItemPostingChoiceSchema.safeParse({ ...post, stockLines })
        .success, false, 'offered unlisted stock columns to the role chooser');
    const choice = { ...post, stockLines };
    const patch = create(choice);
    const applied = attempt(patch);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? [] : applied));
    const model = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.ok(model.languageVersion === 'v6');
    const rule = model.openItemPostings?.find((r) => r.openItemEntityId === post.entity);
    strict_1.default.deepEqual(rule?.counterRole.stockLines, stockLines, 'lost stock classification during authoring');
    strict_1.default.notEqual(rule?.id, revision.openItemPostings?.find((r) => r.openItemEntityId === post.entity)
        ?.id, 'stock binding reused the unguarded posting ID');
    strict_1.default.equal(revision.openItemPostings?.find((r) => r.openItemEntityId === post.entity)
        ?.id, ns +
        'posting.custom_4a3cc9779bc0669ff38c51e17ddd56b05bace71cc9ce5032ae321f4fb22050e9', 'ordinary bill ID changed');
    strict_1.default.ok(patch.kind === 'changeSet');
    const credit = {
        ...patch,
        patches: patch.patches.map((m) => m.kind === 'declareOpenItem' ? { ...m, side: 'credit' } : m),
    };
    strict_1.default.notEqual(attempt(credit).status, 'applied', 'allowed stock on a credit');
    const pinned = customization.pinCompiledPostings(patch, model);
    strict_1.default.ok(pinned && pinned.kind === 'changeSet');
    strict_1.default.equal(attempt(pinned).status, 'applied');
    const unguarded = {
        ...pinned,
        patches: pinned.patches.map((m) => {
            if (m.kind !== 'declareOpenItemPosting')
                return m;
            const { stockLines: removed, ...plain } = m;
            strict_1.default.ok(removed);
            return plain;
        }),
    };
    strict_1.default.notEqual(attempt(unguarded).status, 'applied', 'replay stripped the stock binding');
    const terms = customization.renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(receiptSource),
        to: model,
    }).text;
    strict_1.default.ok(terms.includes('Companies using stock accounting cannot post stock lines to Expense.'), 'approval hid the stock restriction');
    strict_1.default.ok(terms.includes('Supplier bill uses "Goods" for the product, "Delivery" for the receipt and "Billed" for the quantity.'), 'approval lost the stock columns');
    strict_1.default.ok(!terms.includes('Supplier bill posts to Expense.'), 'approval promised unconditional expense posting');
    const compiled = (0, open_item_fixture_js_1.compileOpenItems)(applied.authored, customization.customPermissionBindings(applied.authored));
    strict_1.default.equal(compiled.status, 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    const refuse = (reason, opts, link = goods) => {
        strict_1.default.notEqual(attempt(create(opts, link)).status, 'applied', reason);
    };
    refuse('allowed an asset instead of the guarded expense', {
        ...choice,
        defaultRoleId: 'northstar.ledger:role.fixed_asset',
        allowedRoleIds: ['northstar.ledger:role.fixed_asset'],
    });
    refuse("accepted another line table's quantity", {
        ...choice,
        stockLines: {
            ...stockLines,
            quantityFieldId: ns + 'field.custom_intake_lines_quantity',
        },
    });
    refuse("accepted another line table's product", {
        ...choice,
        stockLines: {
            ...stockLines,
            itemFieldId: ns + 'relation.custom_intake_lines_material',
        },
    });
    refuse('allowed a different product type', choice, {
        ...goods,
        target: ns + 'entity.party',
    });
    refuse('allowed an optional stock link', choice, {
        ...goods,
        required: false,
    });
    refuse('accepted an order as a receipt', {
        ...choice,
        stockLines: {
            ...stockLines,
            receiptLink: ns + 'relation.custom_supplier_bill_lines_request',
        },
    });
    refuse('accepted the unit price as quantity', {
        ...choice,
        stockLines: {
            ...stockLines,
            quantityFieldId: ns + 'field.custom_supplier_bill_lines_price',
        },
    });
});
(0, node_test_1.default)('the receipt check follows the payable posting columns', () => {
    const { rule, post, stockLines, create, attempt } = (0, builder_incoming_match_js_1.stockBillSetup)();
    const saved = attempt(create({ ...post, stockLines }));
    strict_1.default.ok(saved.status === 'applied');
    const model = (0, index_js_1.normalizeApplicationPackage)(saved.authored);
    strict_1.default.ok(model.languageVersion === 'v6');
    const postings = model.openItemPostings;
    const selected = postings.find((p) => p.openItemEntityId === post.entity)
        ?.counterRole.stockLines;
    strict_1.default.ok(selected);
    const supplier = 'northstar.app:relation.custom_incoming_requests_supplier';
    const measure = 'northstar.app:measure.custom_supplier_bill';
    const bind = (account, revision = model) => (0, index_js_1.previewPostedCharge)(revision, rule, stockLines.receiptLink, measure, account);
    strict_1.default.equal(bind(), null, 'a stock comparison omitted the order account choice');
    strict_1.default.equal(bind('northstar.app:relation.custom_incoming_requests_location'), null, 'used a location for the order account');
    const account = model.relations.find((r) => r.relationId === supplier);
    strict_1.default.ok(account);
    const replace = (edit) => bind(supplier, {
        ...model,
        relations: model.relations.map((r) => r === account ? { ...r, ...edit } : r),
    });
    strict_1.default.equal(replace({ required: false }), null, 'accepted an optional order account');
    strict_1.default.equal(replace({
        sourceEntity: model.relations.find((r) => r.relationId === stockLines.receiptLink).sourceEntity,
    }), null, 'accepted an account on another type');
    strict_1.default.deepEqual(bind(supplier)?.account, {
        charge: 'northstar.app:relation.custom_supplier_bill_account',
        order: supplier,
    }, 'lost the selected order account');
    const check = (edit = {}) => (0, index_js_1.previewPostedCharge)({
        ...model,
        openItemPostings: postings.map((p) => p.openItemEntityId === post.entity
            ? {
                ...p,
                counterRole: {
                    ...p.counterRole,
                    stockLines: { ...selected, ...edit },
                },
            }
            : p),
    }, rule, stockLines.receiptLink, measure, supplier);
    strict_1.default.equal(check()?.productRelationId, stockLines.itemFieldId, 'missing the product from the payable posting');
    strict_1.default.equal(check({ quantityFieldId: rule.line.unitPriceFieldId }), null, 'ignored the quantity binding');
    strict_1.default.equal(check({ receiptLink: rule.order.relationId }), null, 'ignored the receipt binding');
    strict_1.default.equal(check({ itemFieldId: rule.order.relationId }), null, 'accepted an order link as the product');
});
(0, node_test_1.default)('a receipt payable draft composes priced lines and the guarded payable without a payment', () => {
    const { receiptSource } = (0, builder_incoming_match_js_1.pricedReceiptSetup)();
    const ns = 'northstar.app:';
    const account = ns + 'entity.party';
    const choice = {
        account,
        target: ns + 'entity.custom_intake_lines',
        product: ns + 'entity.item',
        prefix: 'PIN',
    };
    const draft = (edit = {}) => customization.draftReceiptPayable(receiptSource, 'Stock costs', {
        ...choice,
        ...edit,
    });
    strict_1.default.equal(draft({ prefix: 'invalid prefix' }), null, 'accepted an invalid bill prefix');
    strict_1.default.equal(draft({ product: account }), null, 'allowed an unrelated product');
    strict_1.default.equal(draft({ product: '' }), null, 'omitted the required product');
    strict_1.default.equal(draft({ account: ns + 'entity.location' }), null, 'treated a location as the supplier');
    strict_1.default.equal(draft({ account: choice.product }), null, 'offered an account with no required order link');
    const proposed = draft();
    strict_1.default.ok(proposed?.kind === 'changeSet');
    const prepared = customization.preparePatchForRecording(proposed);
    const apply = (proposal) => customization.applyCustomizationPatches(receiptSource, [proposal], undefined, true);
    const applied = apply(prepared);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? [] : applied));
    const model = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.ok(model.languageVersion === 'v6');
    const bill = ns + 'entity.custom_stock_costs';
    const source = {
        entityId: bill,
        orderUnitPriceFieldId: ns + 'field.custom_incoming_requests_lines_unit_rate',
        orderAccountRelationId: ns + 'relation.custom_incoming_requests_supplier',
    };
    const comparison = {
        orderAccountRelationId: source.orderAccountRelationId,
        orderUnitPriceFieldId: source.orderUnitPriceFieldId,
    };
    const rateOnly = (0, builder_incoming_match_js_1.pricedReceiptSetup)('incoming', false).receiptSource;
    const plain = customization.draftReceiptPayable(rateOnly, 'Stock costs', choice);
    strict_1.default.ok(plain, 'blocked the unset bill for an unpriced order');
    const offered = customization
        .staffChargeTargets(rateOnly, customization.staffLineReferenceTargets(rateOnly))
        .find((o) => o.target === choice.target);
    strict_1.default.ok(offered);
    strict_1.default.equal(offered.comparisons.length, 0, 'offered a rate without a request currency');
    strict_1.default.equal(customization.draftReceiptPayable(rateOnly, 'Stock costs', {
        ...choice,
        comparison,
    }), null, 'used the receipt currency for the order');
    const withComparison = (options = comparison) => customization.draftReceiptPayable(receiptSource, 'Stock costs', {
        ...choice,
        comparison: options,
    });
    strict_1.default.equal(withComparison({
        ...comparison,
        orderAccountRelationId: ns + 'relation.custom_stock_costs_supplier',
    }), null, 'accepted the bill link as an order input');
    strict_1.default.equal(withComparison({
        ...comparison,
        orderUnitPriceFieldId: ns + 'field.custom_incoming_requests_lines_quantity',
    }), null, 'accepted quantity as the request rate');
    strict_1.default.equal(customization.receiptPayableTerms(model, { entityId: bill }), null, 'inferred an unset source');
    const configured = withComparison();
    strict_1.default.ok(configured?.kind === 'changeSet', 'missing the configured bill');
    const proposal = customization.preparePatchForRecording(configured);
    const bound = apply(proposal);
    strict_1.default.ok(bound.status === 'applied', JSON.stringify(bound.status === 'applied' ? [] : bound));
    const installed = (0, index_js_1.normalizeApplicationPackage)(bound.authored);
    strict_1.default.ok(installed.languageVersion === 'v6');
    strict_1.default.deepEqual(installed.openItemPostings?.find((p) => p.openItemEntityId === bill)
        ?.receiptComparison, comparison, 'missing the approved order inputs');
    const approval = customization.renderReleaseDiff({
        diff: { changes: [] },
        storage: [],
        from: (0, index_js_1.normalizeApplicationPackage)(receiptSource),
        to: installed,
    }).text;
    strict_1.default.match(approval, /supplier link "Supplier" and unit price "Unit rate"/iu, 'approval omitted the selected request roles');
    strict_1.default.equal((0, index_js_1.bindOpenItems)(installed).status, 'bound');
    for (const bad of [
        {
            ...comparison,
            orderAccountRelationId: ns + 'relation.custom_stock_costs_supplier',
        },
        {
            ...comparison,
            orderUnitPriceFieldId: ns + 'field.custom_stock_costs_lines_price',
        },
    ]) {
        strict_1.default.notEqual((0, index_js_1.bindOpenItems)({
            ...installed,
            openItemPostings: (installed.openItemPostings ?? []).map((o) => o.openItemEntityId === bill ? { ...o, receiptComparison: bad } : o),
        }).status, 'bound', 'bound inputs from another record');
    }
    const verified = customization.pinCompiledPostings(proposal, installed);
    strict_1.default.ok(verified?.kind === 'changeSet');
    strict_1.default.ok(customization.matchesLinkedDocument(receiptSource, verified), 'review refused the configured bill');
    strict_1.default.equal(customization.matchesLinkedDocument(receiptSource, {
        ...verified,
        patches: verified.patches.map((m) => m.kind === 'declareOpenItemPosting'
            ? { ...m, receiptComparison: undefined }
            : m),
    }), false, 'removed the source from a pinned bill');
    const terms = customization.receiptPayableTerms(model, source);
    strict_1.default.ok(terms, 'the published payable lacked a comparison');
    strict_1.default.equal(terms.rule.matchId, ns + 'match.custom_stock_costs', 'the comparison used a different identity');
    strict_1.default.equal(terms.rule.toleranceSettingId, ns + 'setting.custom_stock_costs_match_tolerance', 'the wrong tolerance setting was selected');
    strict_1.default.equal(terms.rule.deciderPermissionId, ns + 'permission.custom_stock_costs_action_issue', 'the comparison used a different decision permission');
    strict_1.default.equal(terms.account.charge, ns + 'relation.custom_stock_costs_supplier');
    strict_1.default.equal(terms.account.order, source.orderAccountRelationId);
    strict_1.default.equal(terms.productRelationId, ns + 'relation.custom_stock_costs_lines_product');
    strict_1.default.equal(terms.rule.order.unitPriceFieldId, source.orderUnitPriceFieldId);
    strict_1.default.equal(terms.rule.line.unitPriceFieldId, ns + 'field.custom_stock_costs_lines_price');
    strict_1.default.equal(customization.editableChargeTerms(model, source), null, 'the payable became a plain charge');
    strict_1.default.equal(customization.receiptPayableTerms(model, {
        ...source,
        orderAccountRelationId: terms.account.charge,
    }), null, 'accepted a bill reference as the order supplier');
    strict_1.default.equal(customization.receiptPayableTerms(model, {
        ...source,
        orderUnitPriceFieldId: terms.rule.order.quantityFieldId,
    }), null, 'accepted ordered quantity as the rate');
    strict_1.default.equal(customization.receiptPayableTerms(model, {
        ...source,
        orderUnitPriceFieldId: ns + 'field.custom_incoming_requests_lines_amount',
    }), null, 'accepted the amount as the rate');
    strict_1.default.equal(customization.chargeSourceView(model, bill)?.terms.account.order, source.orderAccountRelationId, 'the unambiguous payable lacked its saved price comparison');
    const rate = model.fields.find((f) => f.fieldId === source.orderUnitPriceFieldId);
    strict_1.default.ok(rate);
    const extra = {
        ...rate,
        fieldId: index_js_1.CanonicalIdSchema.parse(ns + 'field.custom_incoming_requests_lines_other_rate'),
    };
    const ambiguous = { ...model, fields: [...model.fields, extra] };
    const twoRates = {
        ...installed,
        fields: [...installed.fields, { ...extra, label: 'Other rate' }],
    };
    strict_1.default.equal(customization.chargeSourceView(twoRates, bill)?.terms.rule.order
        .unitPriceFieldId, source.orderUnitPriceFieldId, 'the saved selection was lost on display');
    strict_1.default.equal(customization.receiptPayableTerms(twoRates, { entityId: bill })?.rule.order
        .unitPriceFieldId, source.orderUnitPriceFieldId, 'the saved selection was lost on recheck');
    strict_1.default.equal(customization.receiptPayableTerms(twoRates, {
        ...source,
        orderUnitPriceFieldId: extra.fieldId,
    }), null, 'overrode the released request rate');
    strict_1.default.equal(customization.chargeSourceView(ambiguous, bill), null, 'a payable guessed between two rates');
    strict_1.default.equal(customization.receiptPayableTerms(ambiguous, {
        ...source,
        orderUnitPriceFieldId: extra.fieldId,
    })?.rule.order.unitPriceFieldId, extra.fieldId, 'the explicitly selected rate was ignored');
    strict_1.default.equal(customization.receiptPayableTerms({ ...model, openItemPostings: [] }, source), null, 'accepted a bill without the stock binding');
    const posting = model.openItemPostings?.find((p) => p.openItemEntityId === bill);
    strict_1.default.deepEqual(posting?.counterRole.stockLines, {
        itemFieldId: ns + 'relation.custom_stock_costs_lines_product',
        receiptLink: ns + 'relation.custom_stock_costs_lines_delivery',
        quantityFieldId: ns + 'field.custom_stock_costs_lines_billed',
    }, 'the proposal lost its stock binding');
    const payable = model.openItems?.find((i) => i.entityId === bill);
    strict_1.default.equal(payable?.direction, 'payable', 'the proposal lost its payable role');
    strict_1.default.equal(payable?.side, 'debit');
    strict_1.default.equal(payable?.counterpartyRelationId, ns + 'relation.custom_stock_costs_supplier');
    strict_1.default.equal(proposed.patches.find((m) => m.kind === 'declareOpenItem')?.numbering
        .prefix, 'PIN', 'the bill lost its chosen prefix');
    const original = (0, index_js_1.normalizeApplicationPackage)(receiptSource);
    strict_1.default.equal(model.entities.length, original.entities.length + 2, 'the bill added an extra document');
    const pinned = customization.pinCompiledPostings(prepared, model);
    strict_1.default.ok(pinned);
    const replay = apply(pinned);
    strict_1.default.ok(replay.status === 'applied');
    strict_1.default.deepEqual(replay.authored, applied.authored);
    strict_1.default.equal(customization.matchesLinkedDocument(receiptSource, prepared), false, 'review accepted a payable without the compiled posting pin');
    strict_1.default.ok(pinned.kind === 'changeSet');
    for (const index of [3, 4, 5, 6, 8]) {
        strict_1.default.equal(customization.matchesLinkedDocument(receiptSource, {
            ...pinned,
            patches: pinned.patches.filter((_, i) => i !== index),
        }), false, 'review omitted a required payable member');
    }
    strict_1.default.equal(customization.matchesLinkedDocument(receiptSource, pinned), true, 'signed-in review refused the pinned payable');
});
(0, node_test_1.default)('an existing receipt bill can have a separate supplier payment design', () => {
    const { receiptSource } = (0, builder_incoming_match_js_1.pricedReceiptSetup)();
    const ns = 'northstar.app:';
    const party = ns + 'entity.party';
    const bill = ns + 'entity.custom_stock_costs';
    const initial = customization.draftReceiptPayable(receiptSource, 'Stock costs', {
        account: party,
        target: ns + 'entity.custom_intake_lines',
        product: ns + 'entity.item',
        prefix: 'PIN',
        comparison: {
            orderUnitPriceFieldId: ns + 'field.custom_incoming_requests_lines_unit_rate',
            orderAccountRelationId: ns + 'relation.custom_incoming_requests_supplier',
        },
    });
    strict_1.default.ok(initial);
    const installed = customization.applyCustomizationPatches(receiptSource, [customization.preparePatchForRecording(initial)], undefined, true);
    strict_1.default.ok(installed.status === 'applied');
    const base = installed.authored;
    const refs = customization.staffLineReferenceTargets(base);
    const choices = customization.staffSettlementTargets(base, refs);
    strict_1.default.deepEqual(choices
        .filter((c) => c.target === bill)
        .map((c) => [c.party, c.direction, c.stock]), [[party, 'payable', true]], 'the posted bill did not offer a payment');
    for (const hidden of [bill, party]) {
        strict_1.default.equal(customization
            .staffSettlementTargets(base, refs.filter((r) => r.target !== hidden))
            .some((c) => c.target === bill), false, 'offered a hidden supplier or bill');
    }
    strict_1.default.equal(customization
        .staffReceiptTargets(base, refs)
        .some((c) => c.target === bill), false, 'a payable appeared as an invoice');
    const choice = {
        target: bill,
        prefix: 'OUT',
        applicationLabel: 'Allocate funds',
    };
    strict_1.default.equal(customization.draftCustomerReceipt(base, 'Outgoing funds', choice), null, 'customer receipt accepted a payable');
    strict_1.default.equal(customization.draftSettlement(base, 'Outgoing funds', {
        ...choice,
        target: party,
    }), null, 'accepted a plain record');
    const payment = customization.draftSettlement(base, 'Outgoing funds', choice);
    const parsed = customization.parseCustomizationPatch(payment);
    strict_1.default.ok(parsed.status === 'parsed' && parsed.patch.kind === 'changeSet');
    const change = customization.preparePatchForRecording(parsed.patch);
    strict_1.default.ok(change.kind === 'changeSet');
    const credits = change.patches.filter((m) => m.kind === 'declareOpenItem');
    strict_1.default.deepEqual(credits.map((m) => [
        m.direction,
        m.side,
        m.counterparty,
        m.numbering.prefix,
    ]), [
        [
            'payable',
            'credit',
            ns + 'relation.custom_outgoing_funds_supplier',
            'OUT',
        ],
    ], 'payment did not use the payable side');
    const post = change.patches.find((m) => m.kind === 'declareOpenItemPosting');
    strict_1.default.equal(post?.defaultRoleId, 'northstar.ledger:role.cash', 'outgoing payment did not credit cash');
    const allocation = change.patches.at(-1);
    strict_1.default.ok(allocation?.kind === 'declareOpenItemApplication');
    strict_1.default.equal(allocation.source, ns + 'relation.custom_allocate_funds_payment', 'the source must be a payment');
    strict_1.default.equal(allocation.target, ns + 'relation.custom_allocate_funds_bill', 'the destination must be a bill');
    const applied = customization.applyCustomizationPatches(base, [change], undefined, true);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied.status === 'applied' ? null : applied));
    const model = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    strict_1.default.ok(model.languageVersion === 'v6');
    strict_1.default.equal((0, index_js_1.bindOpenItems)(model).status, 'bound', 'unbound payment design');
    strict_1.default.equal(model.openItems?.filter((i) => i.entityId === bill).length, 1);
    strict_1.default.ok(model.openItemPostings?.find((m) => m.openItemEntityId === bill)
        ?.receiptComparison);
    const pinned = customization.pinCompiledPostings(change, model);
    strict_1.default.ok(pinned?.kind === 'changeSet');
    strict_1.default.ok(customization.matchesLinkedDocument(base, pinned), 'could not replay payment approval');
    strict_1.default.equal(customization.matchesLinkedDocument(base, change), false, 'allowed a payment without a compiled posting');
    strict_1.default.equal(customization.matchesLinkedDocument(base, {
        ...pinned,
        patches: pinned.patches.map((m) => m.kind === 'declareOpenItemApplication'
            ? { ...m, target: m.source }
            : m),
    }), false, 'allowed a payment to apply to itself');
    const nextRefs = customization.staffLineReferenceTargets(applied.authored);
    strict_1.default.equal(customization
        .staffSettlementTargets(applied.authored, nextRefs)
        .some((c) => c.target === ns + 'entity.custom_outgoing_funds'), false, 'offered an existing credit as a bill');
});
