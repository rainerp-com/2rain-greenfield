"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DENSE = exports.EVERYDAY = void 0;
exports.largeCompany = largeCompany;
/**
 * APP-SIZE-1: one company grown by script, with the functions of Customize's
 * own changes. Every word is a test case only.
 */
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const NAME = { label: 'Name', type: 'text', required: true };
/** The mix of the largest company tried by hand: about 38 KB a type. */
exports.EVERYDAY = {
    fields: [
        { label: 'Currency', type: 'currency', required: true },
        { label: 'Notes', type: 'text' },
        { label: 'Hours', type: 'decimal', scale: 2 },
        { label: 'Due on', type: 'date' },
        { label: 'Urgent', type: 'yesNo' },
        {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'stored', fieldLabel: 'Currency' },
        },
    ],
    stages: ['New', 'Working', 'Waiting', 'Done'],
    linesEvery: 3,
};
/** What compiles to the most for its size: as many small fields as one new
 * record type takes. */
exports.DENSE = {
    fields: Array.from({ length: 23 }, (_, n) => ({
        label: `Check ${String(n)}`,
        type: 'yesNo',
    })),
    stages: ['New', 'Done'],
};
/** The company with this many record types of its own, and what made it. */
function largeCompany(types, shape) {
    const members = [];
    let made = 0;
    for (let n = 0; made < types; n += 1) {
        const own = (0, three_in_one_setup_js_1.entity)(`custom_kind_${String(n)}`);
        const lines = shape.linesEvery && n % shape.linesEvery === 0 && made + 2 <= types;
        made += lines ? 2 : 1;
        members.push([
            (0, three_in_one_setup_js_1.recordType)(`Kind ${String(n)}`, [NAME, ...shape.fields]),
            (0, three_in_one_setup_js_1.link)(own, 'Customer', (0, three_in_one_setup_js_1.entity)('party')),
            {
                kind: 'declareLifecycle',
                entity: own,
                initial: shape.stages[0],
                states: shape.stages.map((label) => ({ label })),
                transitions: shape.stages.slice(1).map((to, at) => ({
                    label: `Set ${to}`,
                    from: shape.stages[at],
                    to,
                })),
            },
            ...(lines
                ? [
                    {
                        kind: 'addLineTable',
                        entity: own,
                        label: 'Lines',
                        fields: [
                            { label: 'What', type: 'text', required: true },
                            { label: 'Quantity', type: 'decimal', scale: 2 },
                        ],
                    },
                ]
                : []),
        ]);
    }
    // A change takes at most 100 members.
    const changes = [];
    for (const one of members) {
        const last = changes.at(-1);
        if (last && last.length + one.length <= 100)
            last.push(...one);
        else
            changes.push([...one]);
    }
    return (0, three_in_one_setup_js_1.composeSteps)(changes.map((patches, n) => ({
        name: `Change ${String(n)}`,
        draft: () => (0, three_in_one_setup_js_1.set)(patches),
    })));
}
