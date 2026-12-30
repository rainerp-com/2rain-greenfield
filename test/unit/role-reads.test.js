"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * READ-SCOPE-1: what a company may keep from one of its roles, what goes with
 * it, and what is refused because it would still show it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const role_reads_js_1 = require("../../packages/canonical-model/src/role-reads.js");
const declare_role_reads_js_1 = require("../../packages/customization/src/change-kinds/declare-role-reads.js");
const former_starting_values_js_1 = require("../../packages/postgres-provider/src/former-starting-values.js");
const role_reads_js_2 = require("../../packages/runtime/src/role-reads.js");
const role_read_words_js_1 = require("../../packages/customization/src/role-read-words.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const company_budget_fixture_js_1 = require("../helpers/company-budget-fixture.js");
const shown_prices_fixture_js_1 = require("../helpers/shown-prices-fixture.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const normal = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
(0, node_test_1.default)('a design without the choice holds nothing new, and taking it off gives the same bytes', () => {
    const plain = (0, role_reads_fixture_js_1.shop)();
    strict_1.default.equal((0, role_reads_js_1.declaresRoleReads)(plain.authored), false);
    strict_1.default.equal((0, role_reads_js_1.compiledRoleReads)(normal(plain.authored)), null);
    const off = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE));
    strict_1.default.equal(off.said, null);
    strict_1.default.equal(JSON.stringify(off.authored), JSON.stringify(plain.authored));
});
(0, node_test_1.default)('what is worked out from a hidden field is hidden with it', () => {
    const { authored, said } = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    strict_1.default.equal(said, null);
    strict_1.default.deepEqual([...(0, role_reads_js_1.hiddenWith)(authored, [role_reads_fixture_js_1.PRICE])].sort(), [role_reads_fixture_js_1.MARGIN, role_reads_fixture_js_1.PRICE]);
    strict_1.default.deepEqual((0, role_reads_js_1.compiledRoleReads)(normal(authored)), [
        {
            roleKey: 'technician',
            entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
            own: null,
            hiddenFieldIds: [role_reads_fixture_js_1.MARGIN, role_reads_fixture_js_1.PRICE],
        },
    ]);
});
(0, node_test_1.default)('own records take the lines of the record with them', () => {
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(role_reads_fixture_js_1.ownJobs);
    strict_1.default.equal(said, null);
    const link = (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_technician`);
    strict_1.default.deepEqual((0, role_reads_js_1.compiledRoleReads)(normal(authored)).map(({ own }) => own), [
        { kind: 'ownRecordsPlan', relationId: link, entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB) },
        {
            kind: 'ownRecordsPlan',
            relationId: link,
            entityId: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.TASK),
            parentRelationId: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.TASK}_parent`),
        },
    ]);
});
(0, node_test_1.default)('a role with every permission, a built-in field and a link to no person are refused in words', () => {
    strict_1.default.deepEqual((0, role_reads_js_1.restrictableRoles)((0, role_reads_fixture_js_1.shop)().authored).map(({ roleKey }) => roleKey), ['mechanic-driver', 'technician']);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)({ ...(0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), roleKey: 'admin' }).said, /A role with every permission, and the owner, cannot be kept from anything/u);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)('item', (0, role_reads_fixture_js_1.field)('item_sku'))).said, /Only a field you added to Items? can be hidden/u);
    // BATCH-281: nor the stage of a record, so a report that leaves void papers
    // out (REPORT-OPENS-1) asks nobody for a right to see it.
    strict_1.default.match((0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.JOB, `northstar.app:derived_state_field.machine.${role_reads_fixture_js_1.JOB}`)).said, /Only a field you added to .* can be hidden/u);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)({ ...(0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.JOB), ownBy: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_machine`) }).said, /Choose a link from Jobs, a record type you built, to a person who can sign in/u);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE)).said, /is kept from nothing on Machines now/u);
});
(0, node_test_1.default)('a field a role must fill in cannot be hidden from it', () => {
    strict_1.default.match((0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.TASK, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.TASK}_hours`))).said, /“Hours” cannot be hidden from “Technician”: it must be filled in when a record is added, and this role may add one/u);
});
const button = {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Make visit',
    source: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB),
    target: {
        kind: 'create',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
        backLink: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`),
        header: [{ from: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`), to: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_name`) }],
        repeat: 'once',
    },
};
(0, node_test_1.default)('a part that would still show it is named, whichever came last', () => {
    // The record's own name is what every link to it shows.
    strict_1.default.match((0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.JOB, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_name`))).said, /“Name” cannot be hidden from “Technician”: the search for records of Jobs would still show it/u);
    // A button that reads the jobs of everybody.
    const first = (0, role_reads_fixture_js_1.shop)(button, role_reads_fixture_js_1.ownJobs);
    strict_1.default.match(first.said, /“Technician” cannot be kept to its own records of Jobs: a button that makes another record or an invoice \(“Make visit”\) would still show, or use, those of others/u);
    const last = (0, role_reads_fixture_js_1.shop)(role_reads_fixture_js_1.ownJobs, button);
    strict_1.default.equal(last.said, first.said);
});
(0, node_test_1.default)('a value worked out from another record of the type is refused beside own records', () => {
    const copy = {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addField',
                entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
                field: { label: 'Job estimate', type: 'decimal', scale: 2 },
            },
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.VISIT),
                value: {
                    kind: 'derived',
                    fieldId: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_job_estimate`),
                    expression: {
                        kind: 'path',
                        relationIds: [(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`)],
                        fieldId: (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_estimate`),
                    },
                },
            },
        ],
    };
    strict_1.default.match((0, role_reads_fixture_js_1.shop)(copy, role_reads_fixture_js_1.ownJobs).said, /cannot be kept to its own records of Jobs/u);
    // A hidden field only takes such a copy along.
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(copy, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.JOB, (0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_estimate`)));
    strict_1.default.equal(said, null);
    strict_1.default.ok((0, role_reads_js_1.hiddenWith)(authored, [(0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.JOB}_estimate`)]).has((0, role_reads_fixture_js_1.field)(`${role_reads_fixture_js_1.VISIT}_job_estimate`)));
});
(0, node_test_1.default)('a part of a kind nobody has ruled on counts as one that shows it', () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const later = { ...authored, tomorrow: [{ label: 'New', fieldId: role_reads_fixture_js_1.PRICE }] };
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)(later).rule, /another part of the application \(“New”\) would still show it/u);
});
(0, node_test_1.default)('an automatic step that may read the record is refused beside a hidden field', () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const workflow = {
        workflowId: 'tell-somebody',
        grants: {
            operations: [],
            queries: [`northstar.app:query.${role_reads_fixture_js_1.MACHINE}_get`],
        },
    };
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)({ ...authored, workflows: [workflow] }).rule, /“Purchase price” cannot be hidden from “Technician”: an automatic step may read it and pass it on\. Take that step off first, or leave “Purchase price” visible/u);
});
(0, node_test_1.default)('rights add up, company by company; what is not known counts as kept', () => {
    const role = (roleKey, legalEntityId) => ({
        roleKey: `staff-business:${roleKey}:0b0f1c1e-1111-4111-8111-111111111111`,
        legalEntityId,
    });
    const [one, two] = ['company-1', 'company-2'];
    const kept = (groups, ...at) => (0, role_reads_js_2.everyHeldRoleKept)(groups, at, (key) => key === 'technician');
    const both = [role('technician', two), role('manager', one)];
    strict_1.default.equal(kept([both], two), true, 'a technician where they are one');
    strict_1.default.equal(kept([both], one), false, 'a manager where they are one');
    strict_1.default.equal(kept([both], one, two), true, 'both at once: the stricter');
    strict_1.default.equal(kept([both]), true, 'no company named: the stricter');
    strict_1.default.equal(kept([[...both, role('foreman', two)]], two), false, 'a second role in the same company lifts it');
    strict_1.default.equal(kept([[role('technician', null), role('foreman', two)]], one), true);
    strict_1.default.equal(kept([[]], one), true, 'no role that reads it');
    // An AI employee: its own role and the person's must both be free of it.
    strict_1.default.equal(kept([[role('manager', one)], [role('technician', one)]], one), true);
    strict_1.default.equal(kept([], one), false, 'the verifier is nobody');
});
(0, node_test_1.default)('the approver reads who no longer sees what, and when it is given back', () => {
    const plain = (0, role_reads_fixture_js_1.shop)().authored;
    const kept = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE), role_reads_fixture_js_1.ownJobs).authored;
    const [hidden, own, ...more] = (0, role_read_words_js_1.roleReadLines)(plain, kept);
    strict_1.default.equal(more.length, 0);
    strict_1.default.equal(hidden, 'Access change: “Technician” no longer sees “Purchase price” of Machines, nor what is worked out from it: “Margin”. It is gone from pages, lists, search, reports, exports and the assistant, and people with this role cannot fill it in or change it. This holds in the companies where somebody has this role, as soon as it goes live. Nobody has to be given the role again. Rights add up: somebody who has a second role there that reads Machines without this restriction goes on seeing it (a foreman who is also a technician sees everything the foreman sees). Papers and files made earlier stay as they are.');
    strict_1.default.match(own, /^Access change: “Technician” sees only those records of Jobs, with their lines, that name the signed-in person as “[^”]*Technician[^”]*”\./u);
    strict_1.default.deepEqual((0, role_read_words_js_1.roleReadLines)(kept, kept), []);
    strict_1.default.match((0, role_read_words_js_1.roleReadLines)(kept, plain).join('\n'), /sees “Purchase price”, “Margin” of Machines again[\s\S]*sees all records of Jobs again/u);
});
(0, node_test_1.default)('taking off a formula of a hidden field says that its values stay to be seen', () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const formulas = authored.derivedDecimals.filter(({ fieldId }) => fieldId !== role_reads_fixture_js_1.MARGIN);
    strict_1.default.match((0, role_read_words_js_1.roleReadLines)(authored, { ...authored, derivedDecimals: formulas }).join(), /“Technician” sees “Margin” of Machines again.* “Margin” keeps the values that were worked out from “Purchase price”, which stays hidden: hide it as well if they are not to be seen\./u);
});
(0, node_test_1.default)('the form and the assistant give the same change over listed choices', () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const offer = (0, declare_role_reads_js_1.roleReadsOffers)(authored).find((one) => one.roleKey === 'technician' && one.entity === (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE));
    strict_1.default.deepEqual(offer.hidden, [role_reads_fixture_js_1.PRICE]);
    strict_1.default.ok(offer.fields.some(({ id }) => id === role_reads_fixture_js_1.PRICE));
    const { builder, drafter } = declare_role_reads_js_1.roleReadsKind;
    const fromForm = {
        kind: 'declareRoleReads',
        ...builder.offerInput(offer),
        hiddenFields: [role_reads_fixture_js_1.PRICE],
    };
    strict_1.default.deepEqual(declare_role_reads_js_1.RoleReadsPatch.parse(fromForm), (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    strict_1.default.deepEqual(drafter.input.parse(fromForm), (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const jobs = (0, declare_role_reads_js_1.roleReadsOffers)(authored).find((one) => one.roleKey === 'technician' && one.entity === (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.JOB));
    strict_1.default.deepEqual(jobs.people.map(({ id }) => id), [(0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_technician`)]);
});
(0, node_test_1.default)('a stored role names its version; the company’s own key is read out of it', () => {
    strict_1.default.equal((0, role_reads_js_1.companyRoleKey)('staff-business:technician:0b0f1c1e-1111-4111-8111-111111111111'), 'technician');
    strict_1.default.equal((0, role_reads_js_1.companyRoleKey)('staff-owner'), 'staff-owner');
});
const costOfMaterial = (0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.MATERIALS}_cost`);
const readsOf = (authored, type) => (0, role_reads_js_1.compiledRoleReads)(normal(authored)).find((one) => one.entityId === (0, role_reads_fixture_js_1.entity)(type));
(0, node_test_1.default)('a price made of a cost is shown by a tick, and the mark-up is hidden with the same change', () => {
    const before = (0, shown_prices_fixture_js_1.priceShop)();
    strict_1.default.equal(before.said, null);
    const { authored, said } = (0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice);
    strict_1.default.equal(said, null);
    strict_1.default.deepEqual(readsOf(authored, starting_values_fixture_js_1.PARTS), {
        roleKey: 'technician',
        entityId: (0, role_reads_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
        own: null,
        // What starts from the mark-up tells it, but for the price that is shown.
        hiddenFieldIds: [
            ...[shown_prices_fixture_js_1.COMES_FROM, shown_prices_fixture_js_1.LOOKED_UP],
            ...[
                starting_values_fixture_js_1.SELLING,
                `${starting_values_fixture_js_1.SELLING}_comes_from`,
                `${starting_values_fixture_js_1.SELLING}_looked_up`,
                (0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_amount`),
            ],
        ].sort(),
        shownFieldIds: [starting_values_fixture_js_1.ITEM_PRICE],
    });
    strict_1.default.deepEqual(readsOf(authored, starting_values_fixture_js_1.BANDS).hiddenFieldIds, [shown_prices_fixture_js_1.UP_TO, shown_prices_fixture_js_1.PERCENT]);
    const words = (0, role_read_words_js_1.roleReadLines)(before.authored, authored).join('\n');
    strict_1.default.match(words, /Access change: “Technician” sees “Item price” of [^ ]+ and what is worked out from it \(“Item amount”, “Items total”\), also without the right to see what it is made of\. The cost, the mark-up and the note of where the price came from stay hidden from this role\..* Who sees the mark-up, through another role or once it is given back, does not see the price this way.* If the price ever started from the cost itself, with no mark-up between, it stays hidden\. If it was once made with another mark-up table that this role reads, hide the fields of that table from the role too: until then the price stays hidden\./u);
    strict_1.default.match(words, /“Technician” no longer sees “Cost up to”, “Percent” of Markups/u);
    // Taken back: the price goes, the mark-up stays hidden until it is given back.
    const off = (0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice, (0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS));
    strict_1.default.equal(off.said, null);
    strict_1.default.equal(readsOf(off.authored, starting_values_fixture_js_1.PARTS)?.shownFieldIds, undefined);
    strict_1.default.match((0, role_read_words_js_1.roleReadLines)(authored, off.authored).join('\n'), /“Technician” sees “Item price” of [^ ]+ only with the right to see what it is made of again/u);
});
(0, node_test_1.default)('only a price with a mark-up between can be shown, and only while the mark-up is hidden', () => {
    // The evidence, and a price that is made of no mark-up, are not offered.
    const { authored } = (0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice);
    const offer = (0, declare_role_reads_js_1.roleReadsOffers)(authored).find((one) => one.roleKey === 'technician' && one.entity === (0, role_reads_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS));
    strict_1.default.deepEqual(offer.prices.map(({ id }) => id).sort(), [
        starting_values_fixture_js_1.ITEM_PRICE,
        starting_values_fixture_js_1.SELLING,
    ]);
    strict_1.default.deepEqual(offer.shown, [starting_values_fixture_js_1.ITEM_PRICE]);
    for (const id of [shown_prices_fixture_js_1.COMES_FROM, (0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_quantity`)])
        strict_1.default.match((0, shown_prices_fixture_js_1.priceShop)({ ...(0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS), shownPrices: [id] }).said, /Only a price that starts from a cost with a mark-up can be shown without the cost/u);
    strict_1.default.match((0, shown_prices_fixture_js_1.priceShop)({ ...shown_prices_fixture_js_1.showItemPrice, hiddenFields: [starting_values_fixture_js_1.ITEM_PRICE] }).said, /it is hidden from this role as well\. Choose one of the two/u);
    // The cost of a material is one this role sees.
    strict_1.default.match((0, shown_prices_fixture_js_1.priceShop)({ ...(0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS), shownPrices: [starting_values_fixture_js_1.SELLING] }).said, /it starts from “Cost”, which this role sees, and with both the mark-up could be worked out/u);
    // The mark-up given back while the price is shown.
    strict_1.default.match((0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice, (0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.BANDS)).said, /“Item price” cannot be shown to “Technician” without the cost: with “Cost up to” of Markups the role could work the cost out\. Hide that from the role too, or take the price from the role first/u);
    // The rule changed so that the price is the cost itself, or may be it.
    const { markUp, atLeast, ...plain } = starting_values_fixture_js_1.itemRule;
    strict_1.default.match((0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice, plain).said, /“Item price” cannot be shown to “Technician” without the cost: it may be exactly “Standard cost[^”]*”, with no mark-up between/u);
    strict_1.default.match((0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice, {
        ...plain,
        markUp,
        atLeast: starting_values_fixture_js_1.itemRule.from,
    }).said, /it may be exactly “Standard cost/u);
    strict_1.default.ok(atLeast);
    // Taken off: the price stays shown, and what was hidden stays hidden.
    const off = (0, shown_prices_fixture_js_1.priceShop)(shown_prices_fixture_js_1.showItemPrice, {
        kind: 'declareStartingValue',
        entity: (0, role_reads_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
        fieldId: starting_values_fixture_js_1.ITEM_PRICE,
        remove: 'yes',
    });
    strict_1.default.equal(off.said, null);
    strict_1.default.deepEqual(readsOf(off.authored, starting_values_fixture_js_1.PARTS).shownFieldIds, [starting_values_fixture_js_1.ITEM_PRICE]);
});
(0, node_test_1.default)('a hidden field that a price starts from takes the price and its evidence with it', () => {
    const { authored, said } = (0, shown_prices_fixture_js_1.priceShop)((0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.MATERIALS, costOfMaterial));
    strict_1.default.equal(said, null);
    strict_1.default.deepEqual(readsOf(authored, starting_values_fixture_js_1.PARTS).hiddenFieldIds, [
        starting_values_fixture_js_1.SELLING,
        `${starting_values_fixture_js_1.SELLING}_comes_from`,
        `${starting_values_fixture_js_1.SELLING}_looked_up`,
        (0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_amount`),
    ].sort());
    strict_1.default.deepEqual(readsOf(authored, starting_values_fixture_js_1.JOBS).hiddenFieldIds, [
        (0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_parts_total`),
    ]);
    // With the tick the price is back, its evidence and the cost are not.
    const shown = (0, shown_prices_fixture_js_1.priceShop)((0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.MATERIALS, costOfMaterial), {
        ...(0, role_reads_fixture_js_1.hide)(starting_values_fixture_js_1.PARTS),
        shownPrices: [starting_values_fixture_js_1.SELLING],
    });
    strict_1.default.equal(shown.said, null);
    const now = readsOf(shown.authored, starting_values_fixture_js_1.PARTS);
    strict_1.default.ok(!now.hiddenFieldIds.includes(starting_values_fixture_js_1.SELLING));
    strict_1.default.ok(!now.hiddenFieldIds.includes((0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.PARTS}_amount`)));
    strict_1.default.ok(now.hiddenFieldIds.includes(`${starting_values_fixture_js_1.SELLING}_comes_from`));
    strict_1.default.deepEqual(readsOf(shown.authored, starting_values_fixture_js_1.JOBS).hiddenFieldIds, [
        (0, role_reads_fixture_js_1.field)(`${starting_values_fixture_js_1.JOBS}_items_total`),
    ]);
    // A rule of an older release says what its price may be a plain copy of.
    const [former] = (0, former_starting_values_js_1.startsIn)(Buffer.from(JSON.stringify(normal(authored)))).filter(({ fieldId }) => fieldId === starting_values_fixture_js_1.SELLING);
    strict_1.default.ok(former.from.includes(costOfMaterial));
    strict_1.default.ok(!former.copies.includes(costOfMaterial));
});
(0, node_test_1.default)('every key of an action and of a stage change is ruled on, and a new one is refused', () => {
    const bare = (node) => {
        const { type, innerType, in: into } = node.def;
        return innerType && type !== 'array'
            ? bare(innerType)
            : type === 'pipe'
                ? bare(into)
                : node;
    };
    const shapes = (node) => {
        const one = bare(node);
        return one.def.type === 'union'
            ? one.def.options.flatMap(shapes)
            : [one.shape];
    };
    const element = (node) => bare(node).def.element;
    const keys = (node) => [...new Set(shapes(node).flatMap((shape) => Object.keys(shape)))].sort();
    const language = schemas_js_1.VersionedNormalizedApplicationPackageSchema.options.at(-1)
        .shape;
    strict_1.default.deepEqual(Object.keys(role_reads_js_1.ACTION_KEYS).sort(), keys(element(language.operations)));
    strict_1.default.deepEqual(Object.keys(role_reads_js_1.STAGE_CHANGE_KEYS).sort(), [
        ...new Set(shapes(element(language.stateMachines)).flatMap((shape) => keys(element(shape.transitions)))),
    ].sort());
    // One written tomorrow, which names nothing.
    const { authored } = (0, role_reads_fixture_js_1.shop)(role_reads_fixture_js_1.ownJobs, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const withKey = (local) => ({
        ...authored,
        operations: authored.operations.map((one) => one.operationId === `northstar.app:operation.${local}_update`
            ? { ...one, tomorrow: { kind: 'new' } }
            : one),
    });
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)(withKey(role_reads_fixture_js_1.JOB)).rule, /to its own records/u);
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)(withKey(role_reads_fixture_js_1.MACHINE)).rule, /may still show it/u);
    strict_1.default.equal((0, role_reads_js_1.roleReadsProblem)(authored), null);
});
(0, node_test_1.default)('approvals stand beside both choices; what reaches further is refused by its place', () => {
    strict_1.default.equal((0, role_reads_fixture_js_1.shop)(...role_reads_fixture_js_1.jobApprovals, { ...role_reads_fixture_js_1.ownJobs, hiddenFields: [role_reads_fixture_js_1.ESTIMATE] }).said, null);
    strict_1.default.equal((0, role_reads_fixture_js_1.shop)(role_reads_fixture_js_1.ownJobs, ...role_reads_fixture_js_1.jobApprovals).said, null);
    strict_1.default.equal((0, role_reads_fixture_js_1.shop)(...role_reads_fixture_js_1.visitCalendar, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.VISIT, role_reads_fixture_js_1.FEE)).said, null);
    strict_1.default.match((0, role_reads_fixture_js_1.shop)(role_reads_fixture_js_1.bookMachines, {
        ...(0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.VISIT),
        ownBy: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.VISIT}_job`),
    }).said, /Choose a link from Visits/u);
});
(0, node_test_1.default)('an automatic step that reads a total worked out from a hidden field is refused too', () => {
    const total = {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: (0, role_reads_fixture_js_1.entity)(role_reads_fixture_js_1.MACHINE),
        value: {
            kind: 'total',
            label: 'Estimates',
            relationId: (0, role_reads_fixture_js_1.relation)(`${role_reads_fixture_js_1.JOB}_machine`),
            aggregandFieldId: role_reads_fixture_js_1.ESTIMATE,
        },
    };
    const { authored, said } = (0, role_reads_fixture_js_1.shop)(total, (0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.JOB, role_reads_fixture_js_1.ESTIMATE));
    strict_1.default.equal(said, null);
    const workflow = {
        workflowId: 'tell-somebody',
        grants: { operations: [], queries: [`northstar.app:query.${role_reads_fixture_js_1.MACHINE}_get`] },
    };
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)({ ...authored, workflows: [workflow] }).rule, /“Estimate” cannot be hidden from “Technician”: an automatic step may read it and pass it on/u);
});
(0, node_test_1.default)('a role that something is kept from is taken off only after that is given back', () => {
    const { authored } = (0, role_reads_fixture_js_1.shop)((0, role_reads_fixture_js_1.hide)(role_reads_fixture_js_1.MACHINE, role_reads_fixture_js_1.PRICE));
    const all = authored.staffRoles.map((role) => role.roleKey === 'technician'
        ? { ...role, applicationPermissions: 'all' }
        : role);
    strict_1.default.match((0, role_reads_js_1.roleReadsProblem)({ ...authored, staffRoles: all }).rule, /Something of Machines is kept from the role “Technician”, or shown to it alone\. Give that back first/u);
});
(0, node_test_1.default)('a price shown on the own records of one role is not shown on everybody’s through another', () => {
    const own = {
        kind: 'ownRecordsPlan',
        entityId: (0, role_reads_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
        relationId: (0, role_reads_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_technician`),
    };
    const entry = (roleKey, more) => ({
        roleKey,
        entityId: (0, role_reads_fixture_js_1.entity)(starting_values_fixture_js_1.PARTS),
        hiddenFieldIds: [],
        own: null,
        ...more,
    });
    const ofType = [
        entry('technician', { own, shownFieldIds: [starting_values_fixture_js_1.ITEM_PRICE] }),
        entry('helper', { own }),
        entry('planner', {
            own: { ...own, relationId: (0, role_reads_fixture_js_1.relation)(`${starting_values_fixture_js_1.JOBS}_planner`) },
        }),
        entry('foreman', { shownFieldIds: [starting_values_fixture_js_1.ITEM_PRICE] }),
    ];
    const shows = (...roles) => (0, role_reads_js_2.rolesShowPrice)(ofType, starting_values_fixture_js_1.ITEM_PRICE, roles);
    strict_1.default.equal(shows('technician'), true);
    strict_1.default.equal(shows('technician', 'helper'), true);
    strict_1.default.equal(shows('technician', 'planner'), false, 'the jobs they plan are other jobs');
    strict_1.default.equal(shows('technician', 'clerk'), false, 'a clerk reads them all');
    strict_1.default.equal(shows('clerk'), false);
    strict_1.default.equal(shows('clerk', 'foreman'), true);
    strict_1.default.equal(shows(), false);
});
(0, node_test_1.default)('a budget: an amount may be hidden from a role, its own rows alone may not stand beside it', () => {
    const amount = (0, company_budget_fixture_js_1.budgetType)();
    // An amount a role must fill in cannot be hidden from it.
    amount.fields[2].required = false;
    const hidden = (0, role_reads_fixture_js_1.shop)(amount, company_budget_fixture_js_1.isBudget, {
        ...(0, role_reads_fixture_js_1.hide)('custom_budget_row', (0, company_budget_fixture_js_1.budgetField)('amount')),
    });
    strict_1.default.equal(hidden.said, null);
    const planner = {
        kind: 'addLink',
        entity: company_budget_fixture_js_1.BUDGET,
        label: 'Planner',
        target: (0, role_reads_fixture_js_1.entity)('party'),
        required: false,
    };
    const own = {
        ...(0, role_reads_fixture_js_1.hide)('custom_budget_row'),
        ownBy: (0, role_reads_fixture_js_1.relation)('custom_budget_row_planner'),
    };
    strict_1.default.equal((0, role_reads_fixture_js_1.shop)(amount, planner, own).said, null);
    // In either order: a part of a budget would read as all of it.
    strict_1.default.ok((0, role_reads_fixture_js_1.shop)(amount, planner, company_budget_fixture_js_1.isBudget, own).said);
});
