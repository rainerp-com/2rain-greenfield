"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dayOfCompany = exports.utcDay = void 0;
/**
 * SMALL-FIXES-269: the day a test file began, taken once. A test that asks for
 * the day at each step reads two different days when its run crosses midnight,
 * in UTC or in the company's zone. What the product itself dates at a press is
 * compared with the moment of that press, never with this.
 */
const DAY = 86_400_000;
const BEGAN = Date.now();
const plus = (day, days) => new Date(Date.parse(`${day}T00:00Z`) + days * DAY).toISOString().slice(0, 10);
const UTC_DAY = new Date(BEGAN).toISOString().slice(0, 10);
const COMPANY_DAY = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Edmonton',
}).format(BEGAN);
/** The UTC day `days` from the one this file began on. */
const utcDay = (days = 0) => plus(UTC_DAY, days);
exports.utcDay = utcDay;
/** The company's day `days` from the one this file began on. */
const dayOfCompany = (days = 0) => plus(COMPANY_DAY, days);
exports.dayOfCompany = dayOfCompany;
