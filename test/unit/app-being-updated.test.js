"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
// GO-LIVE-WAIT-1 (3): "This app is being updated" is shown only when the
// composed probe says a go-live caused the failure. Every other failure keeps
// its own page, and a real refusal is never even offered to the probe.
const identity = Object.freeze({
    environmentId: '20000000-0000-4000-8000-000000000002',
    principalId: '40000000-0000-4000-8000-000000000004',
    tenantId: '10000000-0000-4000-8000-000000000001',
});
async function open(
/** A function: what each reading of the page meets, in turn. */
failure, pageFailed, path = '/?surface=x&task=1', 
/** Sent as the signed-in person's form; absent, the page is read. */
form, patience = 0) {
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => failure === 'signed out' ? null : identity), {
        load: async () => {
            throw typeof failure === 'function' ? failure() : failure;
        },
    }, {
        authorize: async () => {
            throw new Error('unreachable: no view is issued');
        },
        readCurrentVersion: async () => ({ policyVersion: '1' }),
    }), {
        activationSettings: async () => {
            throw new Error('unreachable: no view is issued');
        },
        fieldPreview: {},
        designDraft: {},
        withdrawReview: async () => {
            throw new Error('unreachable: no view is issued');
        },
    }, undefined, undefined, {
        ...(pageFailed && { pageFailed }),
        goLivePatienceMs: patience,
        readSnapshot: (work) => work(async () => { }),
        ...(form && {
            staffTransport: async () => ({
                csrf: 'token',
                identityOrigin: 'https://sign-in.invalid',
            }),
        }),
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    try {
        const response = await fetch(`http://127.0.0.1:${String(server.address().port)}${path}`, form && {
            method: 'POST',
            headers: { 'sec-fetch-site': 'same-origin' },
            body: new URLSearchParams({ ...form, _csrf: 'token' }),
        });
        return {
            status: response.status,
            retryAfter: response.headers.get('retry-after'),
            html: await response.text(),
        };
    }
    finally {
        server.closeAllConnections();
        server.close();
    }
}
(0, node_test_1.default)('a page a go-live interrupted says the app is being updated, with a way to try again', async () => {
    const told = [];
    const page = await open(new request_runtime_view_js_1.RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD'), async (failed) => {
        told.push(failed);
        return true;
    });
    strict_1.default.equal(page.status, 503);
    strict_1.default.equal(page.retryAfter, '5');
    strict_1.default.match(page.html, /<h1 data-message-sentence>This app is being updated, try again in a moment<\/h1>/u);
    strict_1.default.match(page.html, /<a class="secondary-action" data-try-again href="\/\?surface=x&amp;task=1">Try again<\/a>/u);
    strict_1.default.equal(told.length, 1);
    strict_1.default.deepEqual({ ...told[0], error: null }, { error: null, where: 'page', fence: null });
});
(0, node_test_1.default)('a failure no go-live caused keeps its own words, and a refusal is never explained away', async () => {
    const broken = await open(new Error('the loader broke'), async () => false);
    strict_1.default.equal(broken.status, 500);
    strict_1.default.match(broken.html, /Your app is not available/u);
    strict_1.default.doesNotMatch(broken.html, /being updated/u);
    // A probe that itself fails explains nothing.
    const unsure = await open(new Error('the loader broke'), async () => {
        throw new Error('the probe broke');
    });
    strict_1.default.equal(unsure.status, 500);
    strict_1.default.match(unsure.html, /Your app is not available/u);
    // Signed out: the probe is not asked, whatever it would say.
    let asked = 0;
    const signedOut = await open('signed out', async () => {
        asked++;
        return true;
    });
    strict_1.default.equal(signedOut.status, 401);
    strict_1.default.doesNotMatch(signedOut.html, /being updated/u);
    strict_1.default.equal(asked, 0);
});
// BATCH-254: around a go-live a page was interrupted on both of the snapshot's
// two attempts (customize-release-switch): the person was told to try again
// although nothing was wrong a moment later.
(0, node_test_1.default)('opening a page is read again while a go-live is the cause, and only then', async () => {
    const moved = () => new request_runtime_view_js_1.RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD');
    // A failure no go-live caused is shown at once.
    let readings = 0;
    await open(() => (readings++, new Error('the loader broke')), async () => false, undefined, undefined, 5_000);
    strict_1.default.equal(readings, 1, 'a page no go-live interrupted was read again');
    // Interrupted three times; what the fourth reading meets is what is shown.
    readings = 0;
    const settled = await open(() => (++readings <= 3 ? moved() : new Error('the loader broke')), async ({ error }) => error instanceof request_runtime_view_js_1.RequestRuntimeViewRefusalError, undefined, undefined, 5_000);
    strict_1.default.equal(readings, 4, 'the page was not read again through the go-live');
    strict_1.default.equal(settled.status, 500);
    strict_1.default.doesNotMatch(settled.html, /being updated/u);
    // A go-live that does not end: the page says so when the time is up.
    readings = 0;
    const asked = [];
    const endless = await open(() => (readings++, moved()), async ({ error }) => asked.push(error) > 0, undefined, undefined, 600);
    strict_1.default.ok(readings >= 2 && readings <= 5, String(readings));
    strict_1.default.equal(endless.status, 503);
    strict_1.default.match(endless.html, /This app is being updated/u);
    strict_1.default.equal(new Set(asked).size, asked.length, 'one failure is asked once');
});
// A form that was sent is never sent again by the server.
(0, node_test_1.default)('a sent form is not repeated through a go-live', async () => {
    let readings = 0;
    const page = await open(() => (readings++,
        new request_runtime_view_js_1.RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD')), async () => true, '/?surface=x&task=1', {
        previewBase: 'a'.repeat(64),
        previewLabel: 'Shelf note',
        previewType: 'text',
    }, 5_000);
    strict_1.default.equal(readings, 1);
    strict_1.default.equal(page.status, 503);
});
// SCREENS-JOIN-1: the address of an edit form names no record; trying again
// opens the edit of that record, not an empty form for a new one.
(0, node_test_1.default)('an edit that met a go-live is tried again on its own record', async () => {
    const id = '50000000-0000-4000-8000-000000000006';
    const again = async (form) => /data-try-again href="([^"]*)"/u.exec((await open(new request_runtime_view_js_1.RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD'), async () => true, '/?surface=x', form)).html)?.[1];
    strict_1.default.equal(await again({
        recordId: id,
        expectedRevision: '3',
        'value:a:field.b': 'c',
    }), `/?surface=x&amp;record=${id}`);
    // Any other press stays on the page it was sent from.
    strict_1.default.equal(await again({ recordId: id, expectedRevision: '3' }), '/?surface=x');
});
(0, node_test_1.default)('a refused release keeps its own page when no go-live caused it', async () => {
    const refused = await open(new request_runtime_view_js_1.RequestRuntimeViewRefusalError('UNSUPPORTED_RUNTIME_CAPABILITY'), async () => false);
    strict_1.default.equal(refused.status, 500);
    strict_1.default.match(refused.html, /Your app could not be opened/u);
});
(0, node_test_1.default)('the go-live settings, Withdraw and Customize say the same, and keep their refusal otherwise', async () => {
    const id = '50000000-0000-4000-8000-000000000005';
    for (const [where, path, form, back] of [
        ['go-live settings', '/?customize=activation', undefined, null],
        [
            'withdraw a review',
            '/?customize=withdraw-review',
            { withdrawReview: id },
            '/?customize=withdraw-review',
        ],
        [
            'customize',
            '/?surface=x&task=1',
            {
                previewBase: 'a'.repeat(64),
                previewLabel: 'Shelf note',
                previewType: 'text',
            },
            '/?surface=x',
        ],
        // BATCH-252: the booked record and price rule forms (RENTAL-FORMS-1)
        // answer on their own branch; joined, they use the probe too.
        [
            'customize',
            '/?surface=x&task=1',
            {
                previewBase: 'a'.repeat(64),
                designKind: 'bookedRecord',
                previewLabel: 'Visit',
                designParty: 'northstar.app:entity.party',
                designPartyLabel: 'Customer',
                designBooked: '',
                designBookedLabel: 'Tool',
            },
            '/?surface=x',
        ],
        // BATCH-253: so does "Describe a new record with lines" (AI-NEW-RECORD-1).
        [
            'customize',
            '/?surface=x&task=1',
            { previewBase: 'a'.repeat(64), previewAsk: 'Jobs with lines' },
            '/?surface=x',
        ],
    ]) {
        for (const updating of [true, false]) {
            const told = [];
            const page = await open(new request_runtime_view_js_1.RequestRuntimeViewRefusalError('POINTER_CHANGED_DURING_LOAD'), async (failed) => {
                told.push(failed.where);
                return updating;
            }, path, form);
            strict_1.default.deepEqual(told, [where]);
            strict_1.default.equal(page.status, updating ? 503 : 403, where);
            strict_1.default.equal(/being updated/u.test(page.html), updating, where);
            if (updating)
                strict_1.default.ok(page.html.includes(`data-try-again href="${back ?? path}"`), where);
        }
    }
});
