"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOTHING_TO_CREDIT = exports.billAgain = exports.voided = exports.letGo = void 0;
/**
 * MONEY-ASKS-1: the two answers about the work on an invoice, given to the
 * operations a person's page confirms: a void that leaves its lines as not to
 * be billed, and "Bill it again" after it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const VOID = (type) => `${type}_action_void`;
const pressed = async (world, operation, type, recordId, args) => {
    const done = await world.invoke(operation, {
        recordId,
        expectedRevision: (await world.read(type, recordId)).revision,
        arguments: args,
    });
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
};
const letGo = (world, type, recordId) => pressed(world, VOID(type), type, recordId, {
    reason: 'Settled with them',
    again: 'notBilled',
});
exports.letGo = letGo;
/** Voided with a reason, and its lines are due again. */
const voided = (world, type, recordId) => pressed(world, VOID(type), type, recordId, {
    reason: 'Wrong day',
    again: 'bill',
});
exports.voided = voided;
const billAgain = (world, type, recordId) => pressed(world, `${VOID(type)}.bill_again`, type, recordId, {
    reason: 'They pay after all',
});
exports.billAgain = billAgain;
/** What a page says of such a line whose amount went down since. */
exports.NOTHING_TO_CREDIT = /let go on \d{4}-\d{2}-\d{2}( \(UTC\))? by .+: nothing to credit/u;
