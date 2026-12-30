"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.plain = void 0;
exports.rulesWorld = rulesWorld;
/**
 * TIME-RULES-1: the company of time-billing-world.ts on the application of
 * time-rules-fixture.ts, its clocks in Denver, and its pages over HTTP: a Task
 * of a record, a button of an engine, the top bar.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("./engine-press.js");
const time_billing_world_js_1 = require("./time-billing-world.js");
const time_clock_world_js_1 = require("./time-clock-world.js");
const time_rules_fixture_js_1 = require("./time-rules-fixture.js");
const plain = (html) => (/<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&amp;', '&')
    .replace(/\s+/gu, ' ');
exports.plain = plain;
async function rulesWorld(name) {
    const s = await (0, time_billing_world_js_1.timeBillingWorld)(name, (0, time_rules_fixture_js_1.rulesRelease)());
    const { w } = s;
    const client = await w.admin.connect();
    try {
        await client.query('BEGIN');
        // A link is append-only, so the test turns its guard off once.
        await client.query("SET LOCAL session_replication_role='replica'");
        await client.query("UPDATE platform.staff_record_links SET linked_at='2024-01-01T00:00:00Z' WHERE tenant_id=$1 AND unlinked_at IS NULL", [w.tenant]);
        for (const company of [agent_world_js_1.COMPANY, w.companyB]) {
            const calendar = (0, node_crypto_1.randomUUID)();
            await client.query('INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)', [calendar, w.tenant, w.environment, company]);
            await client.query("INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES($1,$2,1,'2000-01-01T00:00:00Z','America/Denver','00:00')", [w.tenant, calendar]);
        }
        await client.query('COMMIT');
    }
    finally {
        client.release();
    }
    const { runtime } = w.world;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
        operationGateway: runtime.operationGateway,
        operationMediation: runtime.operationMediation,
        queryGateway: runtime.queryGateway,
        timeClock: runtime.timeClock,
        stepButtons: runtime.stepButtons,
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
    const base = `http://127.0.0.1:${String(server.address().port)}`;
    const send = async (who, path, form, cookie = '') => {
        const own = (0, time_clock_world_js_1.headers)(who.actor).headers;
        const response = await fetch(new URL(path, base), {
            redirect: 'manual',
            headers: {
                cookie: [own.cookie, cookie].filter(Boolean).join('; '),
                ...(form && {
                    origin: base,
                    'sec-fetch-site': 'same-origin',
                    'content-type': 'application/x-www-form-urlencoded',
                }),
            },
            ...(form && { method: 'POST', body: new URLSearchParams(form) }),
        });
        const html = await response.text();
        return {
            status: response.status,
            html,
            text: (0, exports.plain)(html),
            /** The top bar too. */
            whole: (0, exports.plain)(html.replaceAll(/<\/?main[^>]*>/gu, ' ')),
            cookie: response.headers.get('set-cookie'),
        };
    };
    const recordPath = (type, recordId, company = agent_world_js_1.COMPANY) => `/?${new URLSearchParams({
        surface: `${agent_world_js_1.NS}:surface.${type}_detail`,
        record: recordId,
        [(0, time_clock_world_js_1.SCOPE)(type)]: company,
    }).toString()}`;
    const listPath = (type, company = agent_world_js_1.COMPANY) => `/?${new URLSearchParams({
        surface: `${agent_world_js_1.NS}:surface.${type}_list`,
        [`${agent_world_js_1.NS}:parameter.${type}_list_legal_entity_scope`]: company,
    }).toString()}`;
    /** A Task of a record's page, from the button to the yes. */
    const task = async (who, type, recordId, act, typed = {}, company = agent_world_js_1.COMPANY) => {
        const path = recordPath(type, recordId, company);
        const action = { compositionAction: `${agent_world_js_1.NS}:action.${type}_${act}` };
        const opened = await send(who, path, action);
        const token = /name="taskToken" value="([^"]+)"/u.exec(opened.html)?.[1];
        if (!token)
            return opened;
        const asked = {
            ...action,
            taskToken: token,
            taskStage: 'prepare',
            ...Object.fromEntries(Object.entries(typed).map(([name, value]) => [
                `${agent_world_js_1.NS}:input.${type}_${act}_${name}`,
                value,
            ])),
        };
        const prepared = await send(who, path, asked);
        const preparedId = /name="preparedId" value="([^"]+)"/u.exec(prepared.html)?.[1];
        if (!preparedId)
            return prepared;
        return send(who, path, {
            ...action,
            taskToken: /name="taskToken" value="([^"]+)"/u.exec(prepared.html)?.[1] ?? token,
            taskStage: 'confirm',
            preparedId,
        });
    };
    /** An engine's button: the form, what follows, and the yes to it. */
    const button = async (who, act, type, on, typed, company = agent_world_js_1.COMPANY) => {
        const path = on === 'list'
            ? listPath(type, company)
            : recordPath(type, on.record, company);
        const form = {
            stepButton: (0, engine_press_js_1.placedButton)(act, type, on === 'list' ? 'list' : 'detail'),
            ...(on !== 'list' && { stepRow: on.entry }),
        };
        const asked = await send(who, path, form);
        const review = await send(who, path, {
            ...form,
            stepStage: 'review',
            ...Object.fromEntries(Object.entries(typed).map(([id, value]) => [`ask:${id}`, value])),
        });
        const fields = (0, engine_press_js_1.engineForm)(review.html, 'review');
        return {
            asked,
            review,
            yes: (more = {}) => send(who, path, { ...fields, ...more }),
        };
    };
    return {
        ...s,
        send,
        task,
        button,
        recordPath,
        listPath,
        page: (who, type, recordId, company = agent_world_js_1.COMPANY) => send(who, recordPath(type, recordId, company)),
        /** One picture on the record, as its upload leaves it. */
        async picture(who, recordId, at) {
            const bytes = Buffer.from(`picture ${(0, node_crypto_1.randomUUID)()}`);
            const digest = (0, node_crypto_1.createHash)('sha256').update(bytes).digest('hex');
            const scope = agent_world_js_1.COMPANY;
            await w.admin.query("INSERT INTO platform.document_blobs(tenant_id,environment_id,owner_scope,digest,content_type,bytes) VALUES($1,$2,$3,$4,'image/png',$5)", [w.tenant, w.environment, scope, digest, bytes]);
            await w.admin.query(`INSERT INTO platform.document_versions(tenant_id,environment_id,link_id,version_id,upload_id,owner_scope,digest,entity_id,record_id,
             record_revision,field_id,file_name,actor_id,release_id,scan_policy_version,created_at)
           SELECT $1,$2,gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),$3,$4,$5,$6,1,$7,'kiln.png',$8,p.release_id,'test',coalesce($9::timestamptz,clock_timestamp())
             FROM platform.active_release_pointers p WHERE p.tenant_id=$1`, [
                w.tenant,
                w.environment,
                scope,
                digest,
                `${agent_world_js_1.NS}:entity.${time_rules_fixture_js_1.FIRING}`,
                recordId,
                time_rules_fixture_js_1.PHOTO,
                who.principal,
                at ?? null,
            ]);
        },
        /** The key of this person's roles, as a published role has one; null: as
         * the demo gave them. */
        role: (who, key) => w.admin.query(`UPDATE platform.current_policy_roles r
            SET role_key = CASE WHEN $4::text IS NULL THEN 'demo-' || r.role_id::text
                                ELSE 'staff-business:' || $4 || ':' || r.role_id::text END
           FROM platform.current_policy_memberships m
          WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
            AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`, [w.tenant, w.environment, who.principal, key]),
        /** What stands of a record's time now, in whole seconds. */
        seconds: async (type, recordId) => (await w.entries('manager', type, recordId)).map((one) => one.seconds),
        async one(type, recordId) {
            const rows = await w.entries('manager', type, recordId);
            strict_1.default.equal(rows.length, 1, JSON.stringify(rows));
            return rows[0];
        },
        async labour(type, recordId, who = w.ana) {
            const reader = await w.admin.connect();
            try {
                await reader.query('BEGIN');
                for (const [key, value] of [
                    ['tenant_id', w.tenant],
                    ['environment_id', w.environment],
                    ['principal_id', who.principal],
                ])
                    await reader.query('SELECT set_config($1,$2,true)', [
                        `north_star.${key}`,
                        value,
                    ]);
                const { rows } = await reader.query(`SELECT north_star_internal.labour_cost_for_record(p.release_id,$1,$2,$3) AS cost
             FROM platform.active_release_pointers p WHERE p.tenant_id=$4`, [`${agent_world_js_1.NS}:entity.${type}`, recordId, agent_world_js_1.COMPANY, w.tenant]);
                return rows[0].cost;
            }
            finally {
                await reader.query('ROLLBACK');
                reader.release();
            }
        },
        /** Whether a merge finds time of the record that is still to bill. */
        async stillDue(type, recordId, invoice) {
            const reader = await w.admin.connect();
            try {
                await reader.query('BEGIN');
                for (const [key, value] of [
                    ['tenant_id', w.tenant],
                    ['environment_id', w.environment],
                ])
                    await reader.query('SELECT set_config($1,$2,true)', [
                        `north_star.${key}`,
                        value,
                    ]);
                const { rows } = await reader.query(`SELECT north_star_internal.time_still_due($1,$2,s.counterparty_id,s.currency,NULL) AS due
             FROM platform.open_item_supplied_lines s
            WHERE s.issued_at IS NOT NULL AND s.sources @> jsonb_build_array(jsonb_build_object('recordId',$2::text)) LIMIT 1`, [`${agent_world_js_1.NS}:entity.${type}`, recordId]);
                strict_1.default.equal(rows.length, 1, `no issued line of ${invoice}`);
                return rows[0].due;
            }
            finally {
                await reader.query('ROLLBACK');
                reader.release();
            }
        },
        async stop() {
            server.closeAllConnections();
            await new Promise((resolve) => server.close(() => resolve()));
        },
    };
}
