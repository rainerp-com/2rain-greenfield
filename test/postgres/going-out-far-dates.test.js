"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-661 (estimate 120 s)
/**
 * GOING-OUT-1 on PostgreSQL, through the pages: a date that is further away
 * than a year is said before it is saved, and the same yes goes on; a company
 * that named another distance for a record type is told after that one. An edit
 * says nothing of a date that stood there. Permits and visits are a test case
 * only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'tenantShared',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Ends on', type: 'date' },
    ],
});
const ahead = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const words = (html) => html
    .replace(/<[^>]+>/gu, ' ')
    .replace(/&quot;/gu, '"')
    .replace(/\s+/gu, ' ');
(0, node_test_1.default)('a date that is far away is said before the yes', { timeout: 600_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('going-out-far-dates', async ({ connection }) => {
    const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
    const options = { databaseUrl, tenantSlug: 'going-out-far-dates' };
    const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
    const opened = await (0, composition_root_js_1.openCustomizeService)(options);
    try {
        const change = await opened.service.draft({
            kind: 'changeSet',
            patches: [
                type('Permits'),
                type('Visits'),
                {
                    kind: 'declareFarDates',
                    entity: `${agent_world_js_1.NS}:entity.custom_visits`,
                    days: '90',
                },
            ],
        }, 'visualBuilder');
        strict_1.default.equal(change.status, 'drafted', JSON.stringify(change));
        await opened.service.approve(change.patchId);
        await opened.service.activate(change.patchId);
        const headers = {
            cookie: 'northstar-demo-actor=manager',
            origin: new URL(app.baseUrl).origin,
        };
        const inputsOf = (html) => {
            const body = new URLSearchParams();
            for (const [input] of html.matchAll(/<input\b[^>]*>/gu)) {
                const name = /\bname="([^"]+)"/u.exec(input)?.[1];
                if (name)
                    body.set(name, (/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '')
                        .replace(/&quot;/gu, '"')
                        .replace(/&amp;/gu, '&'));
            }
            for (const [, name, options] of html.matchAll(/<select\b[^>]*\bname="([^"]+)"[^>]*>([\s\S]*?)<\/select>/gu))
                body.set(name, /<option value="([^"]*)"(?: selected)?>/u.exec(options)?.[1] ??
                    '');
            return body;
        };
        /** The form as a person fills it: opened, typed and sent. */
        const form = async (local, values, record) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${local}_form`);
            if (record)
                url.searchParams.set('record', record);
            const html = await (await fetch(url, { headers })).text();
            const found = /<form id="surface-record-form"[^>]*>([\s\S]*?)<\/form>/u.exec(html);
            strict_1.default.ok(found, words(html).slice(0, 600));
            const body = inputsOf(found[1]);
            for (const [name, value] of Object.entries(values)) {
                const field = `${agent_world_js_1.NS}:field.${local}_${name}`;
                body.set(`value:${field}`, value);
            }
            const send = async (sent) => {
                const answer = await fetch(url, {
                    method: 'POST',
                    headers,
                    body: sent,
                    redirect: 'manual',
                });
                return { status: answer.status, html: await answer.text() };
            };
            const first = await send(body);
            strict_1.default.doesNotMatch(first.html, /OPERATION_INPUT_INVALID/u);
            return {
                id: body.get('recordId'),
                asked: first.html.includes('data-confirmation-step="farDates"'),
                said: words(first.html),
                yes: async () => {
                    const done = await send(inputsOf(/data-confirmation-step="farDates">([\s\S]*?)<\/form>/u.exec(first.html)[1]));
                    strict_1.default.ok(done.status < 400 && !done.html.includes('role="alert"'), `${String(done.status)} ${words(done.html).slice(-1500)}`);
                },
            };
        };
        const saved = async (local) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.${local}_list`);
            return words(await (await fetch(url, { headers })).text());
        };
        await t.test('a year, where nothing was named', async () => {
            const near = await form('custom_permits', {
                name: 'Near',
                ends_on: ahead(360),
            });
            strict_1.default.equal(near.asked, false, near.said.slice(0, 400));
            strict_1.default.match(await saved('custom_permits'), /Near/u);
            const far = await form('custom_permits', {
                name: 'Far',
                ends_on: ahead(3650),
            });
            strict_1.default.match(far.said, new RegExp(`Nothing is saved yet\\. “Ends on” is ${ahead(3650)}, 3650 days from today\\. That is further away than a year\\. Check that it is the date you mean\\.`, 'u'));
            strict_1.default.doesNotMatch(await saved('custom_permits'), /Far/u);
            // A warning, never a refusal: the ordinary yes goes on.
            await far.yes();
            strict_1.default.match(await saved('custom_permits'), /Far/u);
            // It stood there: another change of the record asks nothing.
            const named = await form('custom_permits', { name: 'Renamed' }, far.id);
            strict_1.default.equal(named.asked, false, named.said.slice(0, 400));
            strict_1.default.match(await saved('custom_permits'), /Renamed/u);
            const moved = await form('custom_permits', { ends_on: ahead(4000) }, far.id);
            strict_1.default.match(moved.said, /4000 days from today/u);
        });
        await t.test('the distance the company named', async () => {
            const near = await form('custom_visits', {
                name: 'Soon',
                ends_on: ahead(80),
            });
            strict_1.default.equal(near.asked, false, near.said.slice(0, 400));
            const far = await form('custom_visits', {
                name: 'Later',
                ends_on: ahead(120),
            });
            strict_1.default.match(far.said, /120 days from today\. That is further away than the 90 days your company set\./u);
            await far.yes();
            strict_1.default.match(await saved('custom_visits'), /Later/u);
        });
    }
    finally {
        await opened.close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
