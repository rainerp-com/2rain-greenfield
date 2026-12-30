"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.closeInOrder = closeInOrder;
/** Longer than any single close takes on a slow machine: a process is killed
 * after 10 s, and a pool ends once its clients are back. */
const CLOSE_LIMIT_MS = 60_000;
/**
 * OWNER-JOURNEYS-4 (OWNER-JOURNEYS-2 review M4; OWNER-JOURNEYS-4 ruling 6).
 * Run every close step of a fixture in order. A step that fails, whether it
 * throws at once or its promise rejects, is collected and never thrown, so
 * a failing close cannot replace the error of the journey it follows, and
 * cannot leave the remaining steps unrun. BOOKED-STAGES-1: a step that never
 * ends is collected too, after `limitMs`, under the name of what it waited
 * for, and the next step runs.
 */
async function closeInOrder(steps, limitMs = CLOSE_LIMIT_MS) {
    const failures = [];
    for (const [index, step] of steps.entries()) {
        const { closing, close } = typeof step === 'function'
            ? { closing: `step ${String(index + 1)}`, close: step }
            : step;
        let timer;
        const late = new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(`The fixture waited ${String(limitMs / 1000)} s to close ${closing} and went on.`)), limitMs);
        });
        await Promise.race([Promise.resolve().then(close), late])
            .catch((error) => {
            failures.push(error);
        })
            .finally(() => clearTimeout(timer));
    }
    return failures;
}
