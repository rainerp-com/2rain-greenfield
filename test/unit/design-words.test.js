"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUTTON-ACTS-2 with SMALL-CURES-1: the lines a fill will add read as the pages
 * write them, whatever type of record they are of.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const design_words_js_1 = require("../../packages/postgres-provider/src/design-words.js");
(0, node_test_1.default)('a value reads as on every page: an amount with its cents, a quantity without empty decimals, a choice by its name', () => {
    const field = (name, more) => ({
        fieldId: `made.up:field.${name}`,
        ...more,
    });
    const view = {
        projections: {
            surface: {
                payload: {
                    surfaces: [
                        { label: 'Kettles' },
                        {
                            label: 'Kettle lines',
                            fields: [
                                field('price', { logical: { logicalType: 'money' } }),
                                field('count', { logical: { logicalType: 'quantity' } }),
                                field('glaze', {
                                    options: [{ optionId: 'made.up:option.blue', label: 'Blue' }],
                                }),
                                field('words', {}),
                            ],
                        },
                    ],
                },
            },
            query: { payload: { queries: [] } },
        },
    };
    const { value } = (0, design_words_js_1.designWords)(view, 'made.up:entity.kettle');
    const said = (name, stored) => value(`made.up:field.${name}`, stored);
    strict_1.default.equal(said('price', '1042.5000'), '1,042.50');
    strict_1.default.equal(said('count', '3.500000'), '3.5');
    strict_1.default.equal(said('count', '40.000'), '40');
    strict_1.default.equal(said('glaze', 'made.up:option.blue'), 'Blue');
    strict_1.default.equal(said('words', '7.000'), '7.000');
    strict_1.default.equal(said('words', null), '');
    strict_1.default.equal(said('words', false), 'No');
    strict_1.default.equal(said('not_there', 'as it is'), 'as it is');
});
