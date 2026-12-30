"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.done = exports.says = void 0;
exports.put = put;
/**
 * HIRE-CORRECT-1: the three buttons that put a hand-over or a return right, on
 * a hire of rate-hires.ts, pressed and read as a person does it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const rate_hires_js_1 = require("./rate-hires.js");
const NS = 'northstar.app:';
const TASK = {
    handOver: 'correct_hand_over',
    back: 'correct_return',
    never: 'never_happened',
};
/** One of the three buttons. */
async function put(on, task, when, 
/** The record type and its role; the hires of the correction tests. */
role = 'custom_hires_tools') {
    const action = {
        compositionAction: `${NS}action.${role}_${TASK[task]}`,
    };
    const form = await on.post(action);
    const taskToken = /name="taskToken" value="([^"]+)"/u.exec(form.html)?.[1];
    strict_1.default.ok(taskToken, (0, rate_hires_js_1.words)(form.html).slice(-900));
    const review = await on.post({
        ...action,
        taskToken,
        taskStage: 'prepare',
        [`${NS}input.${role}_${TASK[task]}_reason`]: 'Recorded wrongly',
        ...(when && { bookingWhen: when }),
    });
    const preparedId = /name="preparedId" value="([^"]+)"/u.exec(review.html)?.[1];
    return {
        shown: (0, rate_hires_js_1.words)(review.html),
        press: async () => {
            strict_1.default.ok(preparedId, (0, rate_hires_js_1.words)(review.html).slice(-1500));
            return (0, rate_hires_js_1.words)((await on.post({
                ...action,
                taskToken,
                preparedId,
                taskStage: 'confirm',
            })).html);
        },
    };
}
const says = (text, ...all) => {
    for (const one of all)
        strict_1.default.ok(text.includes(one), `${one}\n${text}`);
};
exports.says = says;
const done = async (press) => strict_1.default.match(await press, /: done|Recorded|is done/u);
exports.done = done;
