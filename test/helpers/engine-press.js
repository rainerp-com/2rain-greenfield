"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.engineForm = exports.placedButton = exports.N = void 0;
exports.engineHttp = engineHttp;
exports.pressOnPage = pressOnPage;
exports.listPress = listPress;
exports.engineGateway = engineGateway;
exports.partOf = partOf;
exports.numbersOf = numbersOf;
/**
 * BUTTON-ACTS-1: presses a company's own button of an engine's act, as a
 * person does: the button on its page, the form, the review, the yes. By HTTP
 * (`engineHttp`), or through the gateway the pages use (`engineGateway`).
 * Nothing here knows an engine; `numbersOf` only reads its words back.
 */
const node_crypto_1 = require("node:crypto");
exports.N = 'northstar.app:';
/** The ID of a button the change that turns an engine on writes. */
const placedButton = (action, type, page) => `${exports.N}action.custom_${action.replace(/[A-Z]/gu, (c) => `_${c.toLowerCase()}`)}_${type}_${page}`;
exports.placedButton = placedButton;
const decoded = (value) => value
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&');
/** What the form of that mark would send; empty where there is none. */
const engineForm = (html, mark) => {
    const form = new RegExp(`<form method="post" data-step-${mark}[^>]*>.*?</form>`, 'su').exec(html)?.[0];
    return Object.fromEntries([
        ...(form ?? '').matchAll(/<input [^>]*?name="([^"]+)"[^>]*? value="([^"]*)"/gu),
    ].map(([, name, value]) => [name, decoded(value)]));
};
exports.engineForm = engineForm;
function engineHttp(baseUrl, headers) {
    const post = async (path, body, origin = new URL(baseUrl).origin) => {
        const answer = await fetch(new URL(path, baseUrl), {
            method: 'POST',
            redirect: 'manual',
            headers: {
                ...headers,
                origin,
                'content-type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams(body).toString(),
        });
        return { status: answer.status, html: await answer.text() };
    };
    return {
        post,
        /** Presses the button; `on` is the time entry it stands beside. */
        open: (path, actionId, on) => post(path, { stepButton: actionId, ...(on && { stepRow: on }) }),
        /** The review of what was filled in. */
        review: (path, actionId, typed, on) => post(path, {
            stepButton: actionId,
            ...(on && { stepRow: on }),
            stepStage: 'review',
            ...Object.fromEntries(Object.entries(typed).map(([id, value]) => [`ask:${id}`, value])),
        }),
    };
}
/** A button of a record's page, whoever sends its forms: filled in, read, and
 * given its yes. Without a review the answer is that of the form. */
async function pressOnPage(send, actionId, answers) {
    const asked = await send({
        stepButton: actionId,
        stepStage: 'review',
        ...Object.fromEntries(Object.entries(answers).map(([id, value]) => [`ask:${id}`, value])),
    });
    const form = (0, exports.engineForm)(asked.html, 'review');
    return { asked, done: form.stepDigest ? await send(form) : asked };
}
/** A list's own button, pressed over HTTP: what it says and what it does. */
function listPress(baseUrl, headers, type, company, action = 'giveNumbers') {
    const http = engineHttp(baseUrl, headers);
    const path = `/?${new URLSearchParams({
        surface: `${exports.N}surface.${type}_list`,
        ...(company && {
            [`${exports.N}parameter.${type}_list_legal_entity_scope`]: company,
        }),
    }).toString()}`;
    const actionId = (0, exports.placedButton)(action, type, 'list');
    let form = {};
    const open = () => http.open(path, actionId);
    return {
        path,
        actionId,
        open,
        /** The page as the design draws it. */
        page: async () => (await fetch(new URL(path, baseUrl), { headers })).text(),
        /** The form of the review, kept for a press from an older page. */
        form: async () => {
            const shown = (0, exports.engineForm)((await open()).html, 'review');
            if (shown.stepDigest)
                form = shown;
            return form;
        },
        /** The yes. A page with nothing to do has no form: then the last one is
         * sent again, as from a second tab. */
        async yes(more = {}, origin) {
            const shown = (0, exports.engineForm)((await open()).html, 'review');
            if (shown.stepDigest)
                form = shown;
            return http.post(path, { ...form, stepKey: (0, node_crypto_1.randomUUID)(), ...more }, origin);
        },
        post: (body, origin) => http.post(path, body, origin),
    };
}
/** The same through the gateway, for what no page shows. */
function engineGateway(runtime) {
    const { stepButtons } = runtime;
    return {
        read: (view, press, values) => stepButtons.read(view, press, values && { answers: values, search: {} }),
        /** The yes to a review, and to nothing else. */
        agree: (view, press, values, seen, requestKey = (0, node_crypto_1.randomUUID)()) => stepButtons.confirm(view, press, values, {
            digest: seen.digest,
            proof: seen.proof,
            requestKey,
            carry: null,
        }),
        /** One more part of a yes that goes on. */
        goOn: (view, press, next) => stepButtons.confirm(view, press, {}, {
            ...next,
            proof: null,
            requestKey: (0, node_crypto_1.randomUUID)(),
        }),
    };
}
/** The first part of a kind that stands on what was read. */
function partOf(answer, kind) {
    const found = answer.parts.find((part) => part.kind === kind);
    if (!found)
        throw new Error(`nothing of the kind ${kind} was read`);
    return found;
}
const LEFT = [
    ['stage', /their stage cannot be changed/u],
    ['approval', /somebody’s approval/u],
    ['changed', /at the same moment/u],
    ['refused', /cannot be saved as they are/u],
];
const count = (said) => Number(/^(\d+) record/u.exec(said)?.[1] ?? 0);
/** "Give numbers" of a type, its words read back as figures. */
function numbersOf(runtime, type, company) {
    const gateway = engineGateway(runtime);
    const press = {
        surfaceId: `${exports.N}surface.${type}_list`,
        actionId: (0, exports.placedButton)('giveNumbers', type, 'list'),
        company,
        recordId: null,
        rowId: null,
    };
    const done = (answer) => {
        if (answer?.kind === 'refused')
            return answer.reason;
        if (answer?.kind !== 'done')
            return null;
        const said = answer.says[0];
        const [, first, last] = /: (\S+?)(?: to (\S+?))?\.$/u.exec(said) ?? [];
        return {
            given: count(said),
            first: first ?? null,
            last: last ?? first ?? null,
            leftOut: Object.fromEntries((answer.left ?? []).map((one) => [
                LEFT.find(([, words]) => words.test(one))[0],
                count(one),
            ])),
            stopped: answer.stopped ? true : undefined,
            next: answer.goesOn
                ? { carry: answer.goesOn, digest: answer.digest }
                : null,
        };
    };
    return {
        press,
        async offer(view) {
            const seen = await gateway.read(view, press, null);
            if (seen?.kind === 'refused')
                return seen.reason;
            if (seen?.kind !== 'review')
                return null;
            const becomes = String(partOf(seen, 'changes').rows[0].becomes);
            const [, first, last] = /^([A-Z][A-Z0-9]*-\d+)(?: to ([A-Z][A-Z0-9]*-\d+),.*)?$/u.exec(becomes) ?? [];
            return {
                count: count(String(partOf(seen, 'facts').rows[0].value)),
                first: first ?? null,
                last: last ?? first ?? null,
            };
        },
        /** What stands on the review, and the yes to it. */
        async give(view) {
            const seen = await gateway.read(view, press, null);
            return seen?.kind === 'review'
                ? done(await gateway.agree(view, press, {}, seen))
                : seen?.kind === 'refused'
                    ? seen.reason
                    : null;
        },
        goOn: async (view, next) => done(await gateway.goOn(view, press, next)),
    };
}
