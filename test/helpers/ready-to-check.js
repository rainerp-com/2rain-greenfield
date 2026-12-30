"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.readyToCheck = readyToCheck;
/**
 * TICK-ACT-1: "Ready to check" as a company has it now, three lists over what was
 * prepared, read and pressed as a browser does it: every press sends the fields
 * of the page it was on.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const agent_world_js_1 = require("../agent/agent-world.js");
const NS = 'northstar.app:';
const plain = (html) => html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;/gu, '"')
    .replace(/&amp;/gu, '&')
    .replace(/\s+/gu, ' ')
    .trim();
const attribute = (tag, name) => new RegExp(` ${name}="([^"]*)"`, 'u')
    .exec(tag)?.[1]
    ?.replace(/&quot;/gu, '"')
    .replace(/&amp;/gu, '&');
/** What a form sends when nothing was changed on it. */
const fieldsOf = (html, having) => {
    const form = [...html.matchAll(/<form[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => having.test(one));
    strict_1.default.ok(form, `no form with ${String(having)}: ${plain(html).slice(-1500)}`);
    return Object.fromEntries([...form.matchAll(/<input[^>]*>/gu)].flatMap(([tag]) => {
        const name = attribute(tag, 'name');
        return name ? [[name, attribute(tag, 'value') ?? '']] : [];
    }));
};
function readyToCheck(baseUrl, invoice, { actor = 'manager', company = agent_world_js_1.COMPANY, } = {}) {
    const urlOf = (list) => {
        const url = new URL('/', baseUrl);
        url.searchParams.set('surface', `${NS}surface.${list}_list`);
        // The query under each of these lists is that of the invoices.
        url.searchParams.set(`${NS}parameter.${invoice}_list_legal_entity_scope`, company);
        return url;
    };
    const urls = {
        check: urlOf('custom_ready_to_check'),
        left: urlOf('custom_not_prepared'),
        runs: urlOf('custom_daily_run'),
        invoices: urlOf(invoice),
    };
    const send = async (url, body) => {
        const answer = await fetch(url, {
            headers: {
                cookie: `northstar-demo-actor=${actor}`,
                ...(body && { origin: url.origin }),
            },
            ...(body && {
                method: 'POST',
                redirect: 'manual',
                body: new URLSearchParams(body),
            }),
        });
        const html = await answer.text();
        const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
        return { status: answer.status, html: main, text: plain(main) };
    };
    const list = async (which = 'check') => {
        const shown = await send(urls[which]);
        strict_1.default.equal(shown.status, 200, shown.text.slice(-1200));
        return shown;
    };
    const rowsOf = ({ html }, id) => [...html.matchAll(/<tr\b[\s\S]*?<\/tr>/gu)]
        .map(([row]) => row)
        .filter((row) => row.includes(id));
    /** The boxes of these records as the list offers them now. */
    const boxes = (shown, ids) => Object.fromEntries(ids.flatMap((id) => {
        const box = new RegExp(`<input[^>]*name="tick_${id}"[^>]*>`, 'u').exec(shown.html)?.[0];
        return box ? [[`tick_${id}`, attribute(box, 'value')]] : [];
    }));
    return {
        urls,
        send,
        list,
        rowsOf,
        boxes,
        /** Ticks them and presses a button of the list: the review of an act that
         * asks nothing, or the page that asks. */
        async tick(button, ids) {
            const ticked = boxes(await list(), ids);
            strict_1.default.equal(Object.keys(ticked).length, ids.length, 'a draft that should have a box has none');
            return send(urls.check, { tickButton: button, ...ticked });
        },
        review: (asked, answers = {}) => send(urls.check, {
            ...fieldsOf(asked.html, /name="tickButton"/u),
            ...answers,
            tickStep: 'review',
        }),
        /** What the yes of a review sends. */
        yes: (review) => ({
            ...fieldsOf(review.html, /name="tickKey"/u),
            tickStep: 'press',
        }),
        /** One date for all of them, from the list to what happened. */
        async date(ids, day) {
            const read = await this.review(await this.tick('Give them a date', ids), {
                once_0: day,
            });
            return send(urls.check, this.yes(read));
        },
        /** "Prepare what is due", above the list: what its yes sends, once it was
         * read. */
        async preparing() {
            const shown = await list();
            const opened = await send(urls.check, fieldsOf(shown.html, /Prepare what is due/u));
            return fieldsOf(opened.html, /name="stepKey"/u);
        },
        /** Presses it, and goes on for as long as the page does. */
        async prepare(yes) {
            let done = await send(urls.check, yes ?? (await this.preparing()));
            while (/data-step-go-on/u.test(done.html))
                done = await send(urls.check, fieldsOf(done.html, /name="stepCarry"/u));
            return done;
        },
    };
}
