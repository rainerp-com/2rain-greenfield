"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stageColumn = stageColumn;
exports.withBuyingList = withBuyingList;
exports.buyingPages = buyingPages;
/** BUY-FROM-LIST-1 and MADE-PLAN-1 as lists with a button (TICK-ACT-1), read and
 * pressed as a person does it: every press sends the fields of the page's own
 * form, changed or not. */
const strict_1 = __importDefault(require("node:assert/strict"));
const buying_needs_source_js_1 = require("../../packages/canonical-model/src/buying-needs-source.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
const source_lists_js_1 = require("./source-lists.js");
const tick_pages_js_1 = require("./tick-pages.js");
const visible_text_js_1 = require("./visible-text.js");
const boxes = (page, items) => (0, tick_pages_js_1.tickBoxes)(page.html, items);
/** The stage is a column of its own, or one the platform derives. */
function stageColumn(w) {
    const stage = `${part_for_record_designs_js_1.ns}derived_state_field.machine.${part_for_record_designs_js_1.ORDER}`;
    const stored = w.storage.entities.find((e) => e.entityId === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER));
    return (stored.columns.find((c) => c.canonicalFieldId === stage) ??
        stored.derivedStateFields.find((d) => d.fieldId === stage)).physicalName;
}
/** `change` on `design`, and the ready-made list over what must be ordered, or
 * over the plan for made parts, with its button, as Customize offers it: one
 * change that puts both live. Without a change the list is in the design. */
function withBuyingList(design, change, what = 'order') {
    const list = (0, source_lists_js_1.readyList)(LISTS[what].source)(change ? (0, part_for_record_designs_js_1.changed)(design, change) : design);
    if (!change)
        return [(0, part_for_record_designs_js_1.changed)(design, list), undefined];
    const members = (of) => of.kind === 'changeSet' ? of.patches : [of];
    return [
        design,
        { kind: 'changeSet', patches: [...members(change), ...members(list)] },
    ];
}
const LISTS = {
    order: {
        source: buying_needs_source_js_1.TO_ORDER_SOURCE,
        surface: 'custom_what_to_order',
        button: 'Order',
        asks: ['supplier', 'quantity', 'price', 'currency'],
        once: ['place', 'expected'],
    },
    plan: {
        source: buying_needs_source_js_1.MADE_PLAN_SOURCE,
        surface: 'custom_plan_for_made_parts',
        button: 'Make the drafts',
        asks: ['quantity', 'supplier', 'price', 'currency'],
        once: ['place', 'madeAt', 'expected'],
    },
};
/** What stands under each heading of a row of the list. */
const cells = (row) => Object.fromEntries([
    ...row.matchAll(/<t[dh][^>]*data-column-label="([^"]*)"[^>]*>([\s\S]*?)<\/t[dh]>/gu),
].map(([, label, cell]) => [label, (0, visible_text_js_1.pageText)(cell).trim()]));
/**
 * "Order" over the list of what must be ordered, or "Make the drafts" over the
 * plan. A page that asks has its boxes under the names `<question>_<item>`
 * (`quantity_…`) and, for one answer for all, `<question>`.
 */
function buyingPages(w, pool, what = 'order') {
    const own = LISTS[what];
    const at = (surface) => {
        const url = new URL('/', w.origin);
        url.searchParams.set('surface', `${part_for_record_designs_js_1.ns}surface.${surface}`);
        return url;
    };
    const worklist = at('item_buying_list');
    worklist.searchParams.set(`${part_for_record_designs_js_1.ns}parameter.item_buying_list_legal_entity_scope`, agent_world_js_1.COMPANY);
    const url = at(`${own.surface}_list`);
    // The query beneath the list is that of the orders.
    url.searchParams.set(`${part_for_record_designs_js_1.ns}parameter.${part_for_record_designs_js_1.ORDER}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
    /** The name a box has on the page, by the question and the item. */
    const boxOf = (name) => {
        const [question, item] = name.split('_');
        const once = own.once;
        const index = once.indexOf(question);
        if (item === undefined)
            return index < 0 ? name : `once_${String(index)}`;
        const inRow = own.asks.indexOf(question);
        return inRow < 0 ? name : `row_${String(once.length + inRow)}_${item}`;
    };
    const named = (fields) => {
        const all = [...own.once, ...own.asks];
        return Object.fromEntries(Object.entries(fields).flatMap(([name, value]) => {
            const [, kind, index, item] = /^(once|row)_(\d+)(?:_([0-9a-f-]{36}))?$/u.exec(name) ?? [];
            return kind
                ? [[`${all[Number(index)]}${item ? `_${item}` : ''}`, value]]
                : [];
        }));
    };
    const answer = async (to, body, actor = 'manager') => {
        const response = await fetch(to, {
            headers: {
                cookie: `northstar-demo-actor=${actor}`,
                ...(body && { origin: to.origin }),
            },
            ...(body && {
                method: 'POST',
                redirect: 'manual',
                body: new URLSearchParams(body),
            }),
        });
        const html = await response.text();
        const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
        const form = /name="tickStep"/u.test(main)
            ? (0, tick_pages_js_1.tickFields)(main, /type="hidden" name="tickButton"/u)
            : {};
        return {
            status: response.status,
            html: main,
            text: (0, visible_text_js_1.pageText)(main),
            sent: form,
            fields: named(form),
        };
    };
    const orders = w.table((0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER));
    const lines = w.table((0, part_for_record_designs_js_1.entity)(`${part_for_record_designs_js_1.ORDER}_lines`));
    /** The page that asks: what the row starts with, unless it is typed over. */
    const typedOver = (page, typed) => ({
        ...page.sent,
        ...Object.fromEntries(Object.entries(typed).map(([name, value]) => [boxOf(name), value])),
    });
    return {
        worklist: (actor) => answer(worklist, undefined, actor),
        open: (actor) => answer(url, undefined, actor),
        /** Whether an item has a box to tick. */
        box: (page, item) => `tick_${item}` in boxes(page, [item]),
        /** Ticks these items and presses the button: the page that asks. */
        ask: (page, items, actor) => answer(url, { tickButton: own.button, ...boxes(page, items) }, actor),
        /** The button, with boxes nobody offered. */
        press: (ticked, actor) => answer(url, { tickButton: own.button, ...ticked }, actor),
        /** Reads what will happen, with what is typed over what it starts with. */
        read: (page, typed = {}, actor) => answer(url, { ...typedOver(page, typed), tickStep: 'review' }, actor),
        /** The yes of a page that was read. */
        confirm: (page, actor) => answer(url, { ...page.sent, tickStep: 'press' }, actor),
        /** The row of an item on the list, under its headings. */
        row(page, sku) {
            const found = [...page.html.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
                .map(([row]) => row)
                .filter((row) => row.includes(`${sku} · `));
            strict_1.default.equal(found.length, 1, `${sku} is on the page ${String(found.length)} times`);
            return cells(found[0]);
        },
        /** Every stored line of an item on any order, oldest first. */
        async stored(item) {
            const h = (local) => `o.${orders.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_${local}`))}`;
            const l = (local) => `l.${lines.column((0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_lines_${local}`))}`;
            const { rows } = await pool.query(`SELECT ${h('name')} AS name, ${h('currency')} AS currency,
                trim_scale(${l('requested')})::text AS quantity,
                trim_scale(${l('unit_rate')})::text AS price,
                ${l('amount')}::text AS amount, ${l('unit')} AS unit,
                o.${orders.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_supplier`))}::text AS supplier,
                o.${orders.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_location`))}::text AS place,
                ${expectedColumn()} AS expected,
                split_part(o.${stageColumn(w)}, '_orders_', 2) AS state
           FROM ${lines.name} l JOIN ${orders.name} o
             ON o.record_id = l.${lines.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_parent`))}
          WHERE l.${lines.link((0, part_for_record_designs_js_1.relation)(`${part_for_record_designs_js_1.ORDER}_lines_product`))} = $1
            AND l.archived_at IS NULL AND o.archived_at IS NULL
          ORDER BY name, ${l('line_number')}`, [item]);
            return rows;
        },
        async count() {
            const { rows } = await pool.query(`SELECT (SELECT count(*) FROM ${orders.name})::text || '/' || (SELECT count(*) FROM ${lines.name})::text AS n`);
            return rows[0].n;
        },
    };
    function expectedColumn() {
        const day = w.storage.entities
            .find((e) => e.entityId === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER))
            .columns.find((c) => c.canonicalFieldId === (0, part_for_record_designs_js_1.field)(`${part_for_record_designs_js_1.ORDER}_expected_on`));
        return day ? `o.${day.physicalName}::text` : 'NULL::text';
    }
}
