"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.patchCount = exports.tickedSteps = exports.starterForm = exports.said = void 0;
exports.shownSteps = shownSteps;
exports.takeRound = takeRound;
exports.roundsByClicking = roundsByClicking;
/**
 * STARTER-2: the starter app on the Customize page of a company nothing is
 * entered in, clicked: what is ticked is read in words, approved once and
 * activated, until no step is left.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
/**
 * A page load that compiles, records or switches a release. Not a promise of
 * speed: "Approve" of the third round took 221 s on GitHub's machine and of
 * the fourth more than 240 s, against 48 to 126 s elsewhere.
 */
const RELEASE_WAIT = 480_000;
const said = async (page) => (await page.locator('main').innerText()).replace(/\s+/gu, ' ').trim();
exports.said = said;
/** Every step with where it is, as the page shows it; without the other ways of
 * working, which nobody took here (BILL-FIRST-1). */
async function shownSteps(page, starter = 'distribution') {
    return Object.fromEntries(await page
        .locator(`[data-starter-id="${starter}"] [data-starter-step]:not([data-starter-choice])`)
        .evaluateAll((lines) => lines.map((line) => [
        line.getAttribute('data-starter-step') ?? '',
        line.getAttribute('data-starter-state') ?? '',
    ])));
}
const starterForm = (page, starter = 'distribution') => page.locator(`[data-starter-id="${starter}"] form[data-customize-form="starter"]`);
exports.starterForm = starterForm;
/** The steps ticked as the page offers them. */
const tickedSteps = (page) => (0, exports.starterForm)(page)
    .locator('input[type="checkbox"]:checked')
    .evaluateAll((boxes) => boxes.map((box) => (box.getAttribute('name') ?? '').slice(5)));
exports.tickedSteps = tickedSteps;
async function pressAndRead(page, name) {
    const button = page.getByRole('button', { name, exact: true }).first();
    if (!(await button.count()))
        strict_1.default.fail(`no ${name}: ${(await (0, exports.said)(page)).slice(0, 2500)}`);
    await Promise.all([
        page.waitForNavigation({ timeout: RELEASE_WAIT }),
        button.click({ timeout: RELEASE_WAIT, noWaitAfter: true }),
    ]);
    return (0, exports.said)(page);
}
/** One round: what is ticked, in one change with one approval. */
async function takeRound(page, baseUrl, read) {
    await page.goto(`${baseUrl}/?customize`);
    if (!(await (0, exports.starterForm)(page).count()))
        return null;
    const steps = await (0, exports.tickedSteps)(page);
    // What is left is another way of working, which nobody takes for a company.
    if (!steps.length)
        return null;
    const seconds = async (name) => {
        const from = Date.now();
        const text = await pressAndRead(page, name);
        return { text, seconds: Math.round((Date.now() - from) / 100) / 10 };
    };
    const draft = await seconds('Review these steps');
    strict_1.default.match(draft.text, steps.length === 1
        ? /This change is one step of the starter app/u
        : new RegExp(`This change carries ${String(steps.length)} steps`, 'u'), draft.text.slice(0, 2500));
    read?.(draft.text, steps);
    const approve = await seconds('Approve');
    const activate = await seconds('Activate now');
    strict_1.default.match(activate.text, /The change is live/u, activate.text);
    return {
        steps,
        draft: draft.seconds,
        approve: approve.seconds,
        activate: activate.seconds,
    };
}
/** The changes the company has, live or not. */
const patchCount = async (pool) => (await pool.query('SELECT count(*)::text AS n FROM platform.customization_patches')).rows[0].n;
exports.patchCount = patchCount;
/** Rounds until `most` are taken or no step is left; each is one change. */
async function roundsByClicking(page, baseUrl, pool, most = Infinity) {
    const rounds = [];
    const words = [];
    const before = Number(await (0, exports.patchCount)(pool));
    while (rounds.length < most) {
        const round = await takeRound(page, baseUrl, (review, steps) => {
            words.push(review);
            if (steps.length > 1)
                strict_1.default.match(review, /One approval is for all of them\./u);
        });
        if (!round)
            break;
        rounds.push(round);
        strict_1.default.equal(await (0, exports.patchCount)(pool), String(before + rounds.length));
    }
    await page.goto(`${baseUrl}/?customize`);
    return { rounds, words };
}
