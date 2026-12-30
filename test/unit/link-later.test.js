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
 * LINK-SET-LATER S3: "May be changed later" in Customize, the kinds of thing
 * that rest on a link, and what closes one. A distributor's order and a repair
 * shop's job (test words only, rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const link_later_js_1 = require("../../packages/canonical-model/src/link-later.js");
const document_posting_engines_js_1 = require("../../packages/canonical-model/src/document-posting-engines.js");
const declare_link_later_js_1 = require("../../packages/customization/src/apply/declare-link-later.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const part_pairs_company_js_1 = require("../helpers/part-pairs-company.js");
const part_pairs_run_js_1 = require("../helpers/part-pairs-run.js");
const link_later_change_js_1 = require("../helpers/link-later-change.js");
const parts = (0, part_pairs_run_js_1.tryParts)(['stage.plain', 'books.bill', 'raise.bill', 'raise.once', 'role.new'].map(part_pairs_run_js_1.partOf));
strict_1.default.equal(parts.stage, 'worked', parts.said);
const base = parts.authored;
const apply = (...patches) => customization.applyCustomizationPatches(base, patches);
const done = (...patches) => {
    const applied = apply(...patches);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    return applied.authored;
};
const refused = (...patches) => {
    const applied = apply(...patches);
    strict_1.default.equal(applied.status, 'refused', JSON.stringify(applied).slice(0, 300));
    return applied.message;
};
const action = (design, link) => design.operations.find((one) => one.operationId === `${part_pairs_company_js_1.NS}:operation.${link}`);
(0, node_test_1.default)('several links in one change, with stages, by the right to edit', () => {
    const design = done((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.JOB, ['customer', 'worker'], {
        stages: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_open`)],
    }));
    strict_1.default.deepEqual((0, link_later_js_1.laterLinks)(design).map((one) => one.relationId), [(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_customer`), (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_worker`)]);
    const set = action(design, `${part_pairs_company_js_1.JOB}_set_customer`);
    strict_1.default.equal(set.confirmation, 'humanRequired');
    strict_1.default.deepEqual(set.permission, action(design, `${part_pairs_company_js_1.JOB}_update`).permission, 'the right to edit, and no other');
    strict_1.default.ok(JSON.stringify(set.precondition).includes((0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_open`)));
    strict_1.default.match(refused((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.JOB, ['worker'], { stages: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_under_way`)] })), /Choose stages of Jobs in which it can be edited: Open\./u);
});
(0, node_test_1.default)('off keeps the records and retires the action; on brings it back', () => {
    const on = (0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.ORDER, ['customer']);
    const off = { ...on, change: 'no' };
    const design = done(on, off);
    strict_1.default.deepEqual((0, link_later_js_1.laterLinks)(design), []);
    strict_1.default.equal(action(design, `${part_pairs_company_js_1.ORDER}_set_customer`).lifecycle, 'retired');
    strict_1.default.deepEqual((0, link_later_js_1.laterLinks)(done(on, off, on)).map((one) => one.operationId), [`${part_pairs_company_js_1.NS}:operation.${part_pairs_company_js_1.ORDER}_set_customer`]);
    strict_1.default.match(refused(off), /nothing to take off/u);
    strict_1.default.match(refused(on, on), /already/u);
});
(0, node_test_1.default)('the kinds come from what the design says of the link', () => {
    const design = done((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.ORDER, ['customer']));
    strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`)).asks, link_later_js_1.LINK_RESTS, 'whoever is billed: everything done for him');
    // The worker of a job is of the same type of record as customers are: he
    // may be one, so everything is asked for him too.
    strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_worker`)).asks, link_later_js_1.LINK_RESTS);
    // A unit is nobody that anything is done for.
    strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`)).asks, []);
});
/** A design with one use at `path`, as deep as it says. */
const usedAt = (path, value) => {
    const whole = {};
    let at = whole;
    const steps = path.split('.');
    for (const [k, step] of steps.entries()) {
        const key = step.replace('[]', '');
        const last = k === steps.length - 1;
        const next = last ? value : {};
        at[key] = step.endsWith('[]') ? [next] : next;
        at = next;
    }
    return whole;
};
const linkTo = (id, of, to) => ({
    relationId: (0, part_pairs_company_js_1.relation)(id),
    sourceEntity: { targetId: `${part_pairs_company_js_1.NS}:entity.${of}` },
    targetEntity: { targetId: `${part_pairs_company_js_1.NS}:entity.${to}` },
    lifecycle: 'active',
});
(0, node_test_1.default)('C3: whom a design deals with anywhere, it is asked for everywhere', () => {
    strict_1.default.ok(link_later_js_1.DEALS_WITH.size >= 8);
    for (const path of link_later_js_1.DEALS_WITH) {
        const design = {
            ...usedAt(path, (0, part_pairs_company_js_1.relation)('bill_customer')),
            relations: [
                linkTo('bill_customer', 'bill', 'party'),
                // A quote with typed prices: nothing in the design names its customer.
                linkTo('quote_customer', 'quote', 'party'),
                linkTo('quote_room', 'quote', 'room'),
            ],
        };
        strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)('quote_customer')).asks, link_later_js_1.LINK_RESTS, path);
        strict_1.default.deepEqual((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)('quote_room')).asks, []);
    }
});
(0, node_test_1.default)('C3: what a link is copied into or starts is asked with it', () => {
    const relations = [
        linkTo('order_shop', 'order', 'shop'),
        linkTo('slip_shop', 'slip', 'shop'),
        linkTo('slip_owner', 'slip', 'order'),
        linkTo('bill_shop', 'bill', 'office'),
    ];
    const copy = {
        header: [{ from: (0, part_pairs_company_js_1.relation)('order_shop'), to: (0, part_pairs_company_js_1.relation)('slip_shop') }],
    };
    const starts = {
        kind: 'start',
        fieldId: (0, part_pairs_company_js_1.relation)('bill_shop'),
        relationId: (0, part_pairs_company_js_1.relation)('slip_shop'),
    };
    for (const operation of [
        { opens: copy },
        {
            booking: {
                asks: { record: { ...copy, ownerRelationId: (0, part_pairs_company_js_1.relation)('slip_owner') } },
            },
        },
    ]) {
        const design = {
            relations,
            operations: [operation],
            resolvedValues: [starts],
            ...usedAt('customerLinks[].contactRelationId', (0, part_pairs_company_js_1.relation)('bill_shop')),
        };
        // It was sent to the office that starts from what the slip was given.
        for (const kind of ['made', 'billed', 'sent', 'signed'])
            strict_1.default.ok((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)('order_shop')).asks.includes(kind), kind);
        // On the slip itself it is what the step wrote.
        strict_1.default.ok((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)('slip_shop')).asks.includes('from'));
    }
});
(0, node_test_1.default)('C3: the links of an exchange are never put on another one', () => {
    for (const key of ['ownerRelationId', 'backRelationId', 'outRelationId']) {
        const design = {
            ...usedAt(`operations[].booking.asks.record.${key}`, (0, part_pairs_company_js_1.relation)('a_b')),
            relations: [linkTo('a_b', 'a', 'b')],
        };
        strict_1.default.equal((0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)('a_b')).mayChange, false, key);
    }
});
(0, node_test_1.default)('BATCH-278: a paper that prints a linked name leaves the link open', () => {
    for (const at of ['', 'columns[].', 'lines.columns[].']) {
        const design = {
            ...usedAt(`documentTemplateRevisions[].layout[].${at}via[].relationId`, (0, part_pairs_company_js_1.relation)('order_place')),
            relations: [linkTo('order_place', 'order', 'place')],
        };
        const found = (0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)('order_place'));
        strict_1.default.equal(found.classification.decision, 'confirm', at);
        strict_1.default.equal(found.mayChange, true, at);
        strict_1.default.deepEqual(found.asks, ['sent', 'signed'], at);
    }
});
(0, node_test_1.default)('a link of posted papers, and one a button writes, never change', () => {
    strict_1.default.match(refused((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.BILL, ['customer'])), /cannot change on a saved record: what is posted in the books names it/u);
    strict_1.default.match(refused((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.JOB, ['order'])), /a button writes it, and it says where the record came from/u);
    strict_1.default.match(refused((0, link_later_change_js_1.mayChange)(`${part_pairs_company_js_1.ORDER}_lines`, ['product'])), /not one of its lines/u);
});
(0, node_test_1.default)('BATCH-278: a link that a step of an action goes by stays closed', () => {
    // An undo of that action finds the record the step moved then (LOST-SAYS-1).
    const stepped = (0, part_pairs_run_js_1.tryParts)(['step.unit'].map(part_pairs_run_js_1.partOf));
    strict_1.default.equal(stepped.stage, 'worked', stepped.said);
    const link = (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`);
    strict_1.default.equal((0, link_later_js_1.laterLinkOf)(stepped.authored, link).mayChange, false);
    strict_1.default.equal((0, link_later_js_1.laterLinkOf)(base, link).mayChange, true);
});
(0, node_test_1.default)('a use nobody has ruled on closes the link', () => {
    const design = structuredClone(base);
    design.futureThings = [{ goesBy: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`) }];
    const { classification, mayChange: may } = (0, link_later_js_1.laterLinkOf)(design, (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`));
    strict_1.default.equal(classification.decision, 'unclassified');
    strict_1.default.equal(may, false);
});
(0, node_test_1.default)('a part that comes later and fixes the link is refused by name', () => {
    const on = (0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.JOB, ['order']);
    // The button that writes the order of a job is not there yet.
    const before = (0, part_pairs_run_js_1.tryParts)(['stage.plain'].map(part_pairs_run_js_1.partOf)).authored;
    const chain = [on];
    const applied = customization.applyCustomizationPatches(before, chain);
    strict_1.default.equal(applied.status, 'applied', JSON.stringify(applied));
    const raise = (0, part_pairs_run_js_1.tryParts)(['raise.once'].map(part_pairs_run_js_1.partOf)).chain.at(-1);
    const said = customization.applyCustomizationPatches(before, [
        ...chain,
        raise,
    ]);
    strict_1.default.equal(said.status, 'refused');
    strict_1.default.match(said.message, /“Order” may be changed on saved records now, and with this change it could not: a button writes it/u);
});
(0, node_test_1.default)('the approver reads who, when, what follows and what refuses', () => {
    const design = done((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.ORDER, ['customer'], { stages: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.ORDER}_draft`)] }));
    const said = (0, declare_link_later_js_1.linkLaterSentences)(base, design).join('\n');
    strict_1.default.match(said, /“Customer” of Orders may be changed on a saved record/u);
    strict_1.default.match(said, /by whoever may edit Orders, while it is Draft/u);
    strict_1.default.match(said, /it goes to another record and is never left empty/u);
    strict_1.default.match(said, /The assistant, an import, an automation and a company rule cannot/u);
    strict_1.default.match(said, /once a button made it out of another record .*, it is billed/u);
    strict_1.default.deepEqual((0, declare_link_later_js_1.linkLaterSentences)(base, base), []);
    // BATCH-278: it is asked at every change of every design, so one that lets no
    // link change is not read through: two big companies could not go live.
    const unread = Object.defineProperty({ ...base }, 'surfaces', {
        enumerable: true,
        get: () => strict_1.default.fail('the whole design was read'),
    });
    strict_1.default.deepEqual((0, declare_link_later_js_1.linkLaterSentences)(unread, unread), []);
});
(0, node_test_1.default)('an older runtime refuses the release, and other designs keep their bytes', () => {
    const floor = (design) => Math.max(...(0, document_posting_engines_js_1.postingOperationReaderFloors)((0, index_js_1.normalizeApplicationPackage)(structuredClone(design))));
    strict_1.default.ok(floor(done((0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.ORDER, ['customer']))) >= link_later_js_1.LINK_LATER_OPERATION_READER);
    strict_1.default.ok(floor(base) < link_later_js_1.LINK_LATER_OPERATION_READER);
    strict_1.default.ok(!JSON.stringify(base).includes('"later"'));
});
(0, node_test_1.default)('the form and the assistant propose the same change', () => {
    const definition = (0, index_js_1.normalizeApplicationPackage)(structuredClone(base));
    const targets = customization.customizationTargets(definition);
    const offers = customization.changeKindOffers(index_js_2.linkLaterKind, targets);
    const offer = offers.find((one) => one.entityId === `${part_pairs_company_js_1.NS}:entity.${part_pairs_company_js_1.JOB}`);
    strict_1.default.ok(offer, 'jobs are offered');
    strict_1.default.deepEqual(offer.links
        .map((one) => one.label)
        .sort(), ['Customer', 'Unit', 'Worker'], 'the order is written by a button and is not offered');
    const input = customization.changeKindFormInput(index_js_2.linkLaterKind, offer, {
        [`links:${(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_customer`)}`]: 'yes',
        change: 'yes',
    });
    const members = customization.changeKindMembers(index_js_2.linkLaterKind, input, targets);
    strict_1.default.deepEqual(members, [
        { ...(0, link_later_change_js_1.mayChange)(part_pairs_company_js_1.JOB, ['customer']), stages: [], notFor: [] },
    ]);
    done(...members);
});
