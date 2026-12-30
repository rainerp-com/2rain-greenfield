"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.asSelection = asSelection;
exports.selectionModel = selectionModel;
const index_js_1 = require("../../packages/customization/src/index.js");
/** The typed choices in the words of the drafting tool. */
function asSelection({ label, fieldType, document }) {
    const { stock, ...rest } = document;
    return {
        kind: 'linkedDocument',
        label,
        valueType: fieldType,
        ...rest,
        ...(stock !== undefined && {
            stock: stock === true ? 'take' : stock === 'withCost' ? 'valued' : stock,
        }),
    };
}
/** Answers each turn with the next selection; `turns` holds what it was told. */
function selectionModel(answers, turns = []) {
    let index = 0;
    return {
        modelId: 'new-record-scripted',
        next(turn) {
            turns.push(structuredClone(turn));
            const selection = answers[Math.min(index, answers.length - 1)];
            index += 1;
            return Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: `c${String(index)}`,
                        name: index_js_1.DRAFT_CUSTOMIZATION_TOOL,
                        input: { kind: 'changeSet', selection },
                    },
                ],
            });
        },
    };
}
