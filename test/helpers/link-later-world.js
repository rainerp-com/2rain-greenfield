"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.reasonOf = exports.readIn = exports.effects = void 0;
exports.linkLaterPages = linkLaterPages;
/**
 * LINK-SET-LATER S3: what the tests press on the page "Change …" of a saved
 * record: look, and say yes to what was read. Test words only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const agent_world_js_1 = require("../agent/agent-world.js");
function linkLaterPages({ run, gateway }) {
    const ask = (type, link, recordId, to, company = agent_world_js_1.COMPANY) => ({
        entityId: `${agent_world_js_1.NS}:entity.${type}`,
        recordId,
        relationId: `${agent_world_js_1.NS}:relation.${type}_${link}`,
        company,
        ...(to !== undefined && { to }),
    });
    const look = (at, actor = 'manager') => run(actor, (view) => gateway.preview(view, at));
    /** The yes to what `seen` showed. */
    const yes = (at, seen, actor = 'manager', requestKey = (0, node_crypto_1.randomUUID)()) => run(actor, (view) => gateway.confirm(view, {
        ...at,
        ...seen.confirmation,
        requestKey,
    }));
    /** Looked at and confirmed; the answer of whichever refused. */
    const change = async (at, actor = 'manager') => {
        const seen = await look(at, actor);
        return seen.kind === 'preview' ? yes(at, seen, actor) : seen;
    };
    return { ask, look, yes, change };
}
/** What a person reads of it: "Lines no. 1: Amount" from and to. */
const effects = (seen) => {
    strict_1.default.equal(seen.kind, 'preview', JSON.stringify(seen));
    return Object.fromEntries((seen.changes?.changes ?? []).flatMap(({ line, what }) => what.kind === 'value'
        ? [
            [
                `${line ? `${line.name}: ` : ''}${what.label}`,
                [what.from, what.to].map((one) => one === null ? null : 'text' in one ? one.text : one.value),
            ],
        ]
        : []));
};
exports.effects = effects;
/** All of an answer that a person could read, without IDs and the seal. */
const readIn = (answer) => JSON.stringify({ ...answer, confirmation: null }).replaceAll(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu, 'ID');
exports.readIn = readIn;
const reasonOf = (answer) => answer.kind !== 'refused'
    ? answer.kind
    : answer.reason === 'rests'
        ? answer.rests.map(({ how }) => how).join(' ')
        : answer.reason;
exports.reasonOf = reasonOf;
