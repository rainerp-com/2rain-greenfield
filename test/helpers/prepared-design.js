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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AGREEMENTS = void 0;
exports.preparedAuthored = preparedAuthored;
/**
 * REPEAT-BILL-1 as a company sets it up in Customize: agreements billed by the
 * month, whose draft invoices are prepared on the day they are due.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const NS = 'northstar.app:';
exports.AGREEMENTS = `${NS}entity.custom_agreements`;
function preparedAuthored() {
    const applied = (authored, patch) => {
        const result = customization.applyCustomizationPatches(authored, [
            patch,
        ]);
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        return result.authored;
    };
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const field = (name) => `${NS}field.custom_agreements_${name}`;
    const booked = applied(base, customization.draftBookedRecord(base, {
        label: 'Agreements',
        customer: { target: `${NS}entity.party`, label: 'Customer' },
        booked: { newLabel: 'Places' },
    }));
    const billed = applied(booked, customization.draftPriceRule(booked, {
        record: exports.AGREEMENTS,
        name: 'Monthly amount',
        unit: 'eachMonth',
        schedule: 'month',
        currency: 'CAD',
        customer: `${NS}relation.custom_agreements_customer`,
        currencyField: field('currency'),
        start: field('starts_at'),
        end: field('ends_at'),
        zone: 'America/Edmonton',
        invoice: { newLabel: 'Agreement invoice', prefix: 'AI' },
    }));
    return applied(billed, {
        kind: 'declarePreparedBills',
        entity: exports.AGREEMENTS,
        prepare: 'whenDue',
    });
}
