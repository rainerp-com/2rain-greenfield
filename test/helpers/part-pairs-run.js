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
Object.defineProperty(exports, "__esModule", { value: true });
exports.normalized = exports.partOf = void 0;
exports.orderOf = orderOf;
exports.applyOn = applyOn;
exports.tryParts = tryParts;
exports.compiles = compiles;
exports.differences = differences;
exports.seededNumbers = seededNumbers;
/**
 * PAIRS-1: adds two parts to the company in one order and says what happened.
 * No database: the product's drafting function, its apply path with the
 * checks Save makes, and the real compiler, in process.
 */
const node_crypto_1 = __importStar(require("node:crypto"));
const node_module_1 = require("node:module");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const part_pairs_company_js_1 = require("./part-pairs-company.js");
const part_pairs_parts_js_1 = require("./part-pairs-parts.js");
const rental_discovery_steps_js_1 = require("./rental-discovery-steps.js");
const IN_PROCESS = {
    kind: 'processIsolatedCompile',
    heapLimitBytes: 2 * 1024 * 1024 * 1024,
    wallClockLimitMilliseconds: 120_000,
};
/** View drafts mint random IDs: here they follow from the part alone. */
function seeded(seed, run) {
    const real = node_crypto_1.default.randomUUID;
    let n = 0;
    node_crypto_1.default.randomUUID = (() => {
        const h = (0, node_crypto_1.createHash)('sha256')
            .update(`${seed}/${String((n += 1))}`)
            .digest('hex');
        return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
    });
    (0, node_module_1.syncBuiltinESMExports)();
    try {
        return run();
    }
    finally {
        node_crypto_1.default.randomUUID = real;
        (0, node_module_1.syncBuiltinESMExports)();
    }
}
const partOf = (id) => {
    const found = part_pairs_parts_js_1.PARTS.find((one) => one.id === id);
    if (!found)
        throw new Error(`no part ${id}`);
    return found;
};
exports.partOf = partOf;
const fills = (slot) => {
    const found = part_pairs_parts_js_1.PARTS.find((one) => one.slot === slot);
    if (!found)
        throw new Error(`no part fills ${slot}`);
    return found;
};
/**
 * The parts in the order an owner adds them: what `first` needs, `first`, what
 * `second` still needs, `second`. A need the other part of the pair fills is
 * filled by it. `backwards`: `first` stands on `second`, so only the other
 * order exists. `choice`: one of them needs a choice the other one excludes.
 */
function orderOf(first, second) {
    const out = [];
    let problem;
    const wanted = (need) => need.includes('.') ? (0, exports.partOf)(need) : undefined;
    const add = (part) => {
        if (out.includes(part))
            return;
        for (const need of part.needs ?? []) {
            const exact = wanted(need);
            const slot = exact ? exact.slot : need;
            const there = out.find((one) => slot !== undefined && one.slot === slot);
            if (exact ? out.includes(exact) : there)
                continue;
            if (there)
                problem ??= 'choice';
            const other = [first, second].find((one) => one && one !== part && one.slot === slot && slot !== undefined);
            if (other && exact && other !== exact)
                problem ??= 'choice';
            if (other && !out.includes(other)) {
                problem ??= 'backwards';
                continue;
            }
            if (exact === second && second) {
                problem ??= 'backwards';
                continue;
            }
            add(exact ?? fills(need));
        }
        out.push(part);
    };
    add(first);
    if (second)
        add(second);
    return problem ?? out;
}
const textOf = (error) => error instanceof Error ? error.message : String(error);
/** A program error, never a sentence for an owner. */
const crashed = (error) => error instanceof TypeError ||
    error instanceof RangeError ||
    error instanceof ReferenceError;
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
exports.normalized = normalized;
/** What the person reads of a refused application, or the error's own text. */
const ruleOf = (error, definition) => {
    const { diagnostics } = error;
    return ((0, index_js_2.refusedWords)(diagnostics ?? [], definition) ??
        `${error.constructor.name}: ${textOf(error)}`);
};
/** One recorded change after the ones before it, as Save applies it. */
function applyOn(chain, change, applier) {
    const attempt = (patch) => {
        const next = [...chain, patch];
        try {
            const result = (0, index_js_2.applyCustomizationPatches)((0, part_pairs_company_js_1.companyAuthored)(), next, undefined, true, undefined, applier);
            return result.status === 'applied'
                ? { authored: result.authored, chain: next }
                : {
                    said: result.status === 'refused'
                        ? `${result.code}: ${(0, index_js_2.plainWords)(result.message, { definition: (0, part_pairs_company_js_1.companyAuthored)() })}`
                        : (0, index_js_2.plainWords)(result.message),
                };
        }
        catch (error) {
            return {
                said: `${error.constructor.name}: ${textOf(error)}`,
                crash: true,
            };
        }
    };
    const members = change.kind === 'changeSet' ? change.patches : [change];
    const once = attempt(change);
    if ('said' in once ||
        !members.some((one) => one.kind === 'declareOpenItemPosting'))
        return once;
    // As Save does: a posting is pinned to the application it was reviewed on.
    let pinned;
    try {
        pinned = (0, index_js_2.pinCompiledPostings)(change, (0, exports.normalized)(once.authored));
    }
    catch (error) {
        // The application as a whole is refused before it is compiled.
        return { said: ruleOf(error, once.authored) };
    }
    return pinned ? attempt(pinned) : { said: 'NOT PINNED' };
}
const alone = new Map();
/** The change of a part on a company that has only what the part needs. */
function changeAlone(part) {
    if (!alone.has(part.id)) {
        alone.set(part.id, null);
        const tried = tryParts(orderOf(part));
        if (tried.stage === 'worked')
            alone.set(part.id, tried.chain.at(-1));
    }
    return alone.get(part.id);
}
/** Tries parts one after another on the company; stops at the first that fails. */
function tryParts(order, from, applier = (0, index_js_2.createChainApplier)()) {
    let authored = from?.authored ?? (0, part_pairs_company_js_1.companyAuthored)();
    let chain = from?.chain ?? [];
    for (const [index, part] of order.entries()) {
        let change;
        let form;
        try {
            const drafted = seeded(part.id, () => part.draft(structuredClone(authored), chain));
            const only = drafted;
            change = (0, part_pairs_company_js_1.recorded)(only.kind === 'changeSet' && only.patches?.length === 1
                ? only.patches[0]
                : drafted);
        }
        catch (error) {
            if (crashed(error))
                return {
                    at: part.id,
                    stage: 'crash',
                    said: `${error.constructor.name}: ${textOf(error)}`,
                    chain,
                };
            form = textOf(error);
            // What would Save say to the change this part makes on its own?
            const own = index || from ? changeAlone(part) : null;
            if (!own)
                return { at: part.id, stage: 'form', said: form, chain };
            change = own;
        }
        const applied = applyOn(chain, change, applier);
        if ('said' in applied)
            return {
                at: part.id,
                stage: applied.crash ? 'crash' : 'saved',
                said: applied.said,
                ...(form !== undefined && { form }),
                chain,
            };
        if (form !== undefined)
            return {
                at: part.id,
                stage: 'form',
                said: form,
                // Saving takes what the form does not offer.
                form: 'SAVE ACCEPTS IT',
                chain,
            };
        ({ authored, chain } = applied);
    }
    return { stage: 'worked', authored, chain };
}
/** The compiler over the company and a chain; null when it compiles. */
function compiles(chain) {
    try {
        const result = (0, index_js_2.compileCustomizationCandidate)({
            acknowledgement: rental_discovery_steps_js_1.acknowledgement,
            base: (0, part_pairs_company_js_1.companyAuthored)(),
            chain,
            parent: rental_discovery_steps_js_1.tip,
            sandbox: IN_PROCESS,
        });
        if (result.status === 'compiled')
            return null;
        // PAIRS-FIX-1: the message is what the person is shown.
        if (result.status === 'rejected')
            return { said: result.message };
        return { said: JSON.stringify(result).slice(0, 400) };
    }
    catch (error) {
        return {
            said: `${error.constructor.name}: ${textOf(error)}`,
            crash: true,
        };
    }
}
/** Where a thing is shown, and the running numbers of a query's columns. */
const PLACES = new Set(['orderKey', 'priority', 'selectionId']);
const strip = (value) => Array.isArray(value)
    ? value.map(strip)
    : typeof value !== 'object' || value === null
        ? value
        : Object.fromEntries(Object.entries(value)
            .filter(([key]) => !PLACES.has(key))
            .map(([key, one]) => [key, strip(one)]));
const bytes = (value) => (0, index_js_1.canonicalize)((value ?? null));
const nameOf = (value) => {
    if (typeof value !== 'object' || value === null)
        return bytes(value);
    const own = value;
    const id = Object.entries(own).find(([key, one]) => /(?:Id|^id|Key)$/u.test(key) && typeof one === 'string')?.[1];
    const refersTo = Object.values(own).find((one) => typeof one?.targetId === 'string');
    return String(id ?? refersTo?.targetId ?? bytes(value).slice(0, 80)).replace(/^northstar\.app:/u, '');
};
/** What differs between two applications, by meaning; none when nothing does. */
function differences(one, other, at = '') {
    if (at === '') {
        one = strip(one);
        other = strip(other);
    }
    if (bytes(one) === bytes(other))
        return [];
    if (Array.isArray(one) && Array.isArray(other)) {
        const left = new Set(one.map(bytes));
        const right = new Set(other.map(bytes));
        const onlyOne = one.filter((entry) => !right.has(bytes(entry)));
        const onlyOther = other.filter((entry) => !left.has(bytes(entry)));
        // The same entries in another order: only where a thing is shown.
        if (!onlyOne.length && !onlyOther.length)
            return [];
        const partner = (entry, among) => typeof entry === 'object'
            ? among.find((each) => nameOf(each) === nameOf(entry))
            : undefined;
        return [
            ...onlyOne.flatMap((entry) => {
                const match = partner(entry, onlyOther);
                return match === undefined
                    ? [`${at} first way only: ${nameOf(entry)}`]
                    : differences(entry, match, `${at} ${nameOf(entry)}`);
            }),
            ...onlyOther
                .filter((entry) => partner(entry, onlyOne) === undefined)
                .map((entry) => `${at} second way only: ${nameOf(entry)}`),
        ];
    }
    if (typeof one === 'object' &&
        one !== null &&
        typeof other === 'object' &&
        other !== null &&
        !Array.isArray(one) &&
        !Array.isArray(other))
        return [...new Set([...Object.keys(one), ...Object.keys(other)])].flatMap((key) => differences(one[key], other[key], `${at}.${key}`));
    return [`${at}: ${bytes(one).slice(0, 90)} / ${bytes(other).slice(0, 90)}`];
}
/** The same numbers from 0 up to 1 for the same seed (mulberry32). */
function seededNumbers(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
}
