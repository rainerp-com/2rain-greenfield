"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.money = exports.STAFF = exports.OWNER = exports.LAST = exports.day = void 0;
exports.programClock = programClock;
exports.formWith = formWith;
exports.asDrafted = asDrafted;
exports.openTasksWorld = openTasksWorld;
/**
 * TASKS-BOOKS: the company of `tasks-books-company.ts` on one database that
 * starts blank, and what its pages press, by the person who presses. Nora is
 * the installed owner of the tests; the four others take turns at the demo's
 * second sign-in, each with the rights of their own role and no other. The day
 * the books read is the test's clock.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const record_inquiry_js_1 = require("../../packages/runtime/src/record-inquiry.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("./billing-drafts-world.js");
const proof_names_js_1 = require("./proof-names.js");
const stock_setup_fixture_js_1 = require("./stock-setup-fixture.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const visible_text_js_1 = require("./visible-text.js");
/** The month of the forty tasks: 31 days, and none with a change of the hour. */
const day = (n) => `2026-01-${String(n).padStart(2, '0')}`;
exports.day = day;
exports.LAST = (0, exports.day)(31);
exports.OWNER = 'manager';
exports.STAFF = 'buyer';
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
const SHARED = ['party', 'party_role', 'item', 'location', 'legal_entity'];
const money = (minor) => (Number(minor ?? 0) / 100).toFixed(2);
exports.money = money;
/**
 * The program's own "now" (a stock paper is written at it) goes with the test's
 * clock: the same running clock, so many days back. The database keeps its own
 * for sign-ins, reviews and what must not be late.
 */
const RealDate = Date;
let behind = 0;
function programClock(run) {
    globalThis.Date = new Proxy(RealDate, {
        construct: (target, given, as) => Reflect.construct(target, given.length ? given : [RealDate.now() - behind], as === globalThis.Date ? target : as),
        get: (target, name) => name === 'now'
            ? () => RealDate.now() - behind
            : Reflect.get(target, name),
    });
    return run().finally(() => {
        globalThis.Date = RealDate;
    });
}
const decoded = (text) => text
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** What a form of a page would send now, found by a text that stands in it. */
function formWith(html, mark) {
    const form = [...html.matchAll(/<form\b[\s\S]*?<\/form>/gu)]
        .map(([one]) => one)
        .find((one) => one.includes(mark));
    strict_1.default.ok(form, `no form with ${mark}: ${(0, visible_text_js_1.pageText)(html).slice(0, 1500)}`);
    const fields = {};
    for (const [input] of form.matchAll(/<input\b[^>]*>/gu)) {
        const name = /\bname="([^"]+)"/u.exec(input)?.[1];
        // A box nobody ticked is not sent.
        if (name && (!/type="checkbox"/u.test(input) || / checked/u.test(input)))
            fields[decoded(name)] = decoded(/\bvalue="([^"]*)"/u.exec(input)?.[1] ?? '');
    }
    return fields;
}
/** The changes of Customize as its forms send them, each on what came before. */
function asDrafted(steps) {
    const sent = [];
    const made = (0, three_in_one_setup_js_1.composeSteps)(steps.map((step) => ({
        name: step.name,
        draft: (authored) => {
            const change = step.draft(authored);
            sent.push({ name: step.name, change: change });
            return change;
        },
    })));
    return { authored: made.authored, sent };
}
async function openTasksWorld({ connection: c, pool }, slug) {
    const options = {
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        tenantSlug: slug,
    };
    const app = await (0, composition_root_js_1.startComposedApplication)({
        ...options,
        port: 0,
        seedProfile: 'blank',
    });
    const customize = await (0, composition_root_js_1.openCustomizeService)(options);
    const { runtime } = app;
    const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database), options.databaseUrl, slug);
    const { tenantId, environmentId } = runtime.identity;
    /** Drafted, approved and made live: one approval. */
    const live = async (changes) => {
        const members = changes.flatMap((one) => one.kind === 'changeSet' ? one.patches : [one]);
        const change = await customize.service.draft((members.length === 1
            ? members[0]
            : {
                kind: 'changeSet',
                patches: members,
            }), 'visualBuilder');
        strict_1.default.ok(change.status === 'drafted', JSON.stringify(change));
        await customize.service.approve(change.patchId);
        const done = await customize.service.activate(change.patchId);
        strict_1.default.equal(done.status, 'activated', JSON.stringify(done));
    };
    /** Every "today" of the books is the test's own instant from here on. */
    const startClock = async () => {
        await pool.query('CREATE TABLE public.tasks_clock(instant timestamptz NOT NULL)');
        await pool.query('INSERT INTO public.tasks_clock VALUES (now())');
        await pool.query('GRANT SELECT ON public.tasks_clock TO PUBLIC');
        const reads = /(?<=ledger_business_day\(\s*\w+\s*,\s*)(?:statement|clock)_timestamp\(\)/gu;
        const { rows } = await pool.query(`SELECT pg_get_functiondef(p.oid) AS sql
         FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
        WHERE n.nspname IN ('platform','north_star_internal') AND p.prokind='f'
          AND p.prosrc ~ 'ledger_business_day\\(\\s*\\w+\\s*,\\s*(statement|clock)_timestamp'`);
        for (const { sql } of rows)
            await pool.query(sql.replace(reads, '(SELECT instant FROM public.tasks_clock)'));
        // And the day a record says it was issued or voided on. Not of a contact:
        // an import counts only what its own transaction wrote, by the real time.
        await pool.query(`CREATE FUNCTION public.tasks_day() RETURNS trigger LANGUAGE plpgsql AS $$
         BEGIN SELECT instant INTO NEW.recorded_at FROM public.tasks_clock; RETURN NEW; END $$;
       CREATE TRIGGER aaa_tasks_day BEFORE INSERT ON platform.trust_business_change_documents
         FOR EACH ROW WHEN (NEW.record_type NOT LIKE 'northstar.app:entity.party%') EXECUTE FUNCTION public.tasks_day()`);
    };
    /** It is now this time of that day, in the company's zone (-07:00). */
    const clock = async (date, time = '18:00') => {
        const instant = `${date}T${time}:00-07:00`;
        behind = RealDate.now() - RealDate.parse(instant);
        await pool.query('UPDATE public.tasks_clock SET instant=$1', [instant]);
    };
    const press = async (operation, input, actor = exports.OWNER) => {
        const done = await world.invoke(operation, input, { actor });
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return done;
    };
    /** A press that may be refused: its code and sentence, or 'succeeded'. */
    const tried = (operation, input, actor = exports.OWNER) => (0, billing_drafts_world_js_1.outcome)(world.invoke(operation, input, { actor }));
    const named = (type, kind, given) => Object.fromEntries(Object.entries(given).map(([k, v]) => [kind(`${type}_${k}`), v]));
    const create = async (type, values, links = {}, actor = exports.OWNER) => {
        const recordId = (0, node_crypto_1.randomUUID)();
        await press(`${type}_create`, {
            recordId,
            ...(!SHARED.includes(type) && { legalEntityId: agent_world_js_1.COMPANY }),
            values: named(type, proof_names_js_1.field, values),
            relations: named(type, proof_names_js_1.relation, links),
        }, actor);
        return recordId;
    };
    const values = async (type, id) => (await world.read(type, id)).values;
    const value = async (type, id, name) => (await values(type, id))[(0, proof_names_js_1.field)(`${type}_${name}`)] ?? null;
    const onRecord = async (type, recordId, args) => ({
        recordId,
        expectedRevision: (await world.read(type, recordId)).revision,
        ...(args && { arguments: args }),
    });
    const edit = async (type, recordId, changed, actor = exports.OWNER) => press(`${type}_update`, {
        ...(await onRecord(type, recordId)),
        patch: named(type, proof_names_js_1.field, changed),
    }, actor);
    const move = async (type, recordId, action, actor = exports.OWNER) => press(`${type}_action_${action}`, await onRecord(type, recordId), actor);
    /** Reviewed, then confirmed as it was shown; what the review said. */
    const post = async (operation, recordId, actor = exports.OWNER, 
    /** Money given back names the payment or credit it comes out of. */
    source, 
    /** The company page's own press, opened by a tick of the role. */
    tick) => {
        const operationId = `${proof_names_js_1.N}operation.${operation}`;
        return runtime.entry.run(as(actor), async (view) => {
            const { review, grant } = await runtime.operationGateway.prepareIssueConfirmation(view, operationId, recordId, agent_world_js_1.COMPANY, source ? { applicationId: (0, node_crypto_1.randomUUID)(), source } : undefined);
            const done = await runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId,
                input: review.input,
                confirmationGrant: grant,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
            }, tick
                ? runtime.operationMediation.issueTickPress(view, agent_world_js_1.COMPANY)
                : runtime.operationMediation.issueInvocation(view, 'UI'));
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return review;
        });
    };
    const voided = async (type, recordId, actor = exports.OWNER) => tried(`${type}_action_void`, await onRecord(type, recordId, {}), actor);
    const linesOf = (type, parent) => world.list(`${proof_names_js_1.N}query.${type}_lines_list`, {
        parentScope: {
            recordId: parent,
            relationId: (0, proof_names_js_1.relation)(`${type}_lines_parent`),
        },
    });
    /** So much of a payment or credit used on a bill or an invoice. */
    const use = async (uses, type, source, target, amount, actor = exports.OWNER) => {
        const applicationId = (0, node_crypto_1.randomUUID)();
        await press(`${uses}_create`, await onRecord(type, source, {
            lines: [{ applicationId, target, amount: String(Number(amount)) }],
        }), actor);
        return applicationId;
    };
    const release = async (uses, type, source, applicationId, actor = exports.OWNER) => press(`${uses}_archive`, await onRecord(type, source, { applicationIds: [applicationId] }), actor);
    /** One page as this person reads it. */
    const visit = async (at, actor = exports.OWNER, body) => {
        const url = new URL(at, app.baseUrl);
        const answer = await fetch(url, {
            headers: {
                ...as(actor).headers,
                ...(body && { origin: url.origin }),
            },
            ...(body && {
                method: 'POST',
                redirect: 'manual',
                body: new URLSearchParams(body),
            }),
        });
        const next = answer.headers.get('location');
        if (answer.status === 303 && next)
            return visit(new URL(next, url), actor);
        const html = await answer.text();
        const main = /<main[\s\S]*<\/main>/u.exec(html)?.[0] ?? html;
        return { status: answer.status, html: main, text: (0, visible_text_js_1.pageText)(main) };
    };
    const urlOf = (type, recordId) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${proof_names_js_1.N}surface.${type}_detail`);
        url.searchParams.set('record', recordId);
        if (type !== 'legal_entity')
            url.searchParams.set(`${proof_names_js_1.N}parameter.${type}_get_legal_entity_scope`, agent_world_js_1.COMPANY);
        return url;
    };
    const listUrl = (type) => {
        const url = new URL('/', app.baseUrl);
        url.searchParams.set('surface', `${proof_names_js_1.N}surface.${type}_list`);
        url.searchParams.set(`${proof_names_js_1.N}parameter.${type}_list_legal_entity_scope`, agent_world_js_1.COMPANY);
        return url;
    };
    /**
     * A Task of the company's own page, typed and confirmed by its forms: what
     * stood before the yes, and what stood after it.
     */
    const task = async (name, inputs, actor = exports.OWNER) => {
        const url = urlOf('legal_entity', agent_world_js_1.COMPANY);
        const action = `${proof_names_js_1.N}action.bookkeeping_${name}`;
        const opened = await visit(url, actor);
        const started = await visit(url, actor, formWith(opened.html, `name="compositionAction" value="${action}"`));
        const typed = formWith(started.html, 'name="taskToken"');
        for (const [key, given] of Object.entries(inputs)) {
            const id = `${proof_names_js_1.N}input.bookkeeping_${key}`;
            strict_1.default.ok(started.html.includes(`name="${id}"`), `${name} has no ${key}`);
            typed[id] = given;
        }
        const review = await visit(url, actor, { ...typed, taskStage: 'prepare' });
        if (!review.html.includes('name="preparedId"'))
            return { review: review.text, done: '' };
        const done = await visit(url, actor, {
            ...formWith(review.html, 'name="preparedId"'),
            taskStage: 'confirm',
        });
        return { review: review.text, done: done.text };
    };
    /** The same, and it went through. */
    const did = async (...asked) => {
        const { review, done } = await task(...asked);
        strict_1.default.match(done, /COMPOSITION_COMPLETE/u, done || review);
        return review;
    };
    /** A step that shows what it books before the yes: read, then confirmed with
     * exactly what was shown. */
    const shownStep = async (operation, recordId, type, actor = exports.OWNER) => {
        const { expectedRevision } = await onRecord(type, recordId);
        const shown = await runtime.entry.run(as(actor), (view) => runtime.operationGateway.previewTaskStep(view, `${proof_names_js_1.N}operation.${operation}`, { recordId, expectedRevision, company: agent_world_js_1.COMPANY }));
        strict_1.default.ok(shown?.kind === 'preview', JSON.stringify(shown));
        await press(operation, { recordId, expectedRevision, ...shown.carries }, actor);
        return shown;
    };
    /** The entries a record booked, by the number the journal shows. */
    const entriesOf = async (recordId) => (await pool.query('SELECT entry_number::text AS n FROM platform.ledger_entries WHERE company_id=$1 AND record_id=$2 ORDER BY entry_number', [agent_world_js_1.COMPANY, recordId])).rows.map(({ n }) => n);
    /** The month on the bank account by its entries, without the pairs that were
     * undone in the books. */
    const bankLines = async () => {
        const { rows } = await pool.query(`SELECT x.entry_number::text AS entry, x.accounting_date::text AS date,
              (CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS minor,
              coalesce(x.reason_code,'openItem.void')='openItem.void' AS undoes
         FROM platform.ledger_lines l
         JOIN platform.ledger_entries x USING (tenant_id,environment_id,company_id,entry_id)
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 AND a.account_code='1010'
        ORDER BY x.accounting_date, x.entry_number`, [agent_world_js_1.COMPANY]);
        const left = [];
        for (const row of rows) {
            const undone = row.undoes
                ? left.findIndex(({ minor }) => Number(minor) === -Number(row.minor))
                : -1;
            if (undone < 0)
                left.push(row);
            else
                left.splice(undone, 1);
        }
        return left.map(({ entry, date, minor }) => ({
            entry,
            date,
            amount: (0, exports.money)(minor),
        }));
    };
    /** Live records that every company shares: a list of no company. */
    const shared = (type, parentScope) => runtime.entry.run(as(exports.OWNER), async (view) => {
        const { records } = await runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${proof_names_js_1.N}query.${type}_list`,
            arguments: {
                includeArchived: false,
                list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 100,
                    relationLabels: [],
                    schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                    search: '',
                    sort: [],
                    ...(parentScope && { parentScope }),
                },
            },
        });
        return records;
    });
    /** One of the company's statements for the month, as its page reads it. */
    const statement = (local, actor = exports.OWNER) => runtime.entry.run(as(actor), async (view) => {
        const name = `bookkeeping_${local}`;
        const result = await runtime.queryGateway.invoke(view, {
            schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: `${proof_names_js_1.N}query.${name}`,
            arguments: {
                recordId: agent_world_js_1.COMPANY,
                [`${proof_names_js_1.N}parameter.${name}_legal_entity_scope`]: agent_world_js_1.COMPANY,
                inquiry: {
                    ...(local === 'income_statement' && { from: (0, exports.day)(1) }),
                    asOf: exports.LAST,
                },
            },
        });
        strict_1.default.equal(result.outcome, 'exact', JSON.stringify(result));
        return record_inquiry_js_1.RecordInquirySchema.parse(result.records[0].values[`${proof_names_js_1.N}metric.${name}`]);
    });
    /** IMPORT-FILE-1: a file checked on the page of a list, and its good rows
     * saved by the button the check offers. */
    const fromFile = async (list, file, more = {}) => {
        const at = `/?${new URLSearchParams({
            importFile: `${proof_names_js_1.N}surface.${list}_list`,
            importCompany: agent_world_js_1.COMPANY,
        }).toString()}`;
        const sent = {
            artifact: Buffer.from(file.text).toString('base64'),
            fileName: file.name,
        };
        const read = await visit(at, exports.OWNER, { ...sent, importAction: 'match' });
        const columns = Object.fromEntries([
            ...read.html.matchAll(/<select id="(column-\d+)"[^>]*>([\s\S]*?)<\/select>/gu),
        ].map(([, name, options]) => [
            name,
            /value="([^"]+)" selected/u.exec(options)?.[1] ?? 'ignore',
        ]));
        const form = { ...sent, ...columns, ...more };
        const check = await visit(at, exports.OWNER, { ...form, importAction: 'check' });
        const token = /name="confirmToken" value="([^"]*)"/u.exec(check.html)?.[1];
        strict_1.default.ok(token, check.text);
        const done = await visit(at, exports.OWNER, {
            ...form,
            confirmToken: token,
            importAction: 'confirm',
        });
        const importId = /name="importId" value="([^"]*)"/u.exec(done.html)?.[1];
        strict_1.default.ok(importId, done.text);
        return {
            check: check.text,
            done: done.text,
            takeBack: async () => (await visit(at, exports.OWNER, { importAction: 'takeBack', importId })).text,
        };
    };
    /** Whether a page of the live design takes a file of records. */
    const takesFiles = () => runtime.entry.run(as(exports.OWNER), (view) => Promise.resolve(/"fileImports"/u.test(JSON.stringify(Object.values(view.projections).map(({ payload }) => payload)))));
    /** What each account holds, debit less credit; an account at 0.00 is left out. */
    const books = async () => {
        const { rows } = await pool.query(`SELECT a.account_code AS code, sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END)::text AS net
         FROM platform.ledger_lines l
         JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id)
        WHERE l.company_id=$1 GROUP BY 1 ORDER BY 1`, [agent_world_js_1.COMPANY]);
        return Object.fromEntries(rows
            .filter(({ net }) => Number(net) !== 0)
            .map(({ code, net }) => [code, (0, exports.money)(net)]));
    };
    const entries = async () => Number((await pool.query('SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1', [agent_world_js_1.COMPANY])).rows[0].n);
    /** Pieces of an item and what they are worth. */
    const shelf = async (item) => {
        const { rows } = await pool.query(`SELECT trim_scale(coalesce(sum(m.quantity_delta),0))::text AS units,
              (coalesce(sum(k.minor_delta),0)
               + coalesce((SELECT sum(s.stocked_minor) FROM platform.stock_cost_shares s
                            WHERE s.company_id=$1 AND s.item_id=$2),0))::text AS value
         FROM platform.inventory_movement_facts m
         LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
        WHERE m.company_id=$1 AND m.item_id=$2 AND m.disposition='complete'`, [agent_world_js_1.COMPANY, item]);
        return `${rows[0].units} / ${(0, exports.money)(rows[0].value)}`;
    };
    /** An account as a review names it before the yes. */
    const account = async (code) => {
        const { rows } = await pool.query('SELECT account_id::text AS id, label AS name FROM platform.ledger_accounts WHERE company_id=$1 AND account_code=$2', [agent_world_js_1.COMPANY, code]);
        strict_1.default.ok(rows[0], code);
        return JSON.stringify({ accountId: rows[0].id, code, name: rows[0].name });
    };
    const principal = (actor) => runtime.entry.run(as(actor), (view) => Promise.resolve(view.principalId));
    /** An owner's seat holds what the demo's manager is not given by itself. */
    const ownerSeat = async () => {
        const seat = await principal(exports.OWNER);
        await (0, stock_setup_fixture_js_1.nameStockSetupForDemoManager)(pool, { tenantId, environmentId }, seat);
        await grant(exports.OWNER, {
            permissions: ['configure', 'depreciate', 'dispose'].map((one) => `${proof_names_js_1.N}permission.bookkeeping_fixed_asset_${one}`),
        }, 'keeps');
    };
    /** The rights a published role with these permissions gives in this company,
     * by the platform's own functions, with the box for the names of customers,
     * items and places ticked. */
    const grant = async (actor, { permissions, ticks, }, keeps) => {
        const who = await principal(actor);
        const at = [tenantId, environmentId];
        if (!keeps)
            await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [...at, who]);
        const role = (0, node_crypto_1.randomUUID)();
        await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [...at, role, `tasks-books-${role}`]);
        const { rowCount } = await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT $1::uuid,$2::uuid,$3::uuid,g->>0,g->>1
         FROM north_star_internal.staff_verified_app($1,$2) app,
              jsonb_array_elements(
                CASE WHEN $4::jsonb ? 'choices'
                  THEN north_star_internal.staff_selected_grants(app.definition,$4::jsonb->'applicationPermissions',false)
                    || north_star_internal.staff_choice_grants(app.definition,$4::jsonb)
                  ELSE north_star_internal.staff_shared_names_grants(
                    north_star_internal.staff_selected_grants(app.definition,$4::jsonb->'applicationPermissions',false)) END) g`, [
            ...at,
            role,
            JSON.stringify({
                applicationPermissions: permissions,
                ...(ticks && { choices: ticks }),
            }),
        ]);
        strict_1.default.ok(rowCount >= permissions.length, 'a right of the role is unknown');
        await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,$5)`, [...at, who, role, keeps ? null : agent_world_js_1.COMPANY]);
    };
    return {
        app,
        pool,
        world,
        shared,
        live,
        startClock,
        clock,
        press,
        tried,
        create,
        values,
        value,
        onRecord,
        edit,
        move,
        post,
        voided,
        linesOf,
        use,
        release,
        visit,
        urlOf,
        listUrl,
        task,
        did,
        shownStep,
        entriesOf,
        bankLines,
        statement,
        takesFiles,
        fromFile,
        books,
        entries,
        shelf,
        account,
        ownerSeat,
        grant,
        close: async () => {
            await customize.close();
            await app.close();
        },
    };
}
