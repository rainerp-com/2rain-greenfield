"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.typed = void 0;
exports.startingWorld = startingWorld;
const starting_values_fixture_js_1 = require("./starting-values-fixture.js");
const cents = (value) => value === null || value === undefined ? null : Number(value).toFixed(2);
/** An amount as a form sends it: 80.00 is written 80. */
const typed = (values) => Object.fromEntries(Object.entries(values).map(([key, value]) => [
    key,
    typeof value === 'string' && /^\d+\.\d+$/u.test(value)
        ? String(Number(value))
        : value,
]));
exports.typed = typed;
/** What the tests of starting values press and read, on one world. */
function startingWorld(w) {
    let lines = 0;
    const customer = async (name, price) => {
        const id = await w.party(name);
        if (price !== undefined)
            await priceOf(id, price);
        return id;
    };
    const priceOf = async (id, price) => w.press('party_update', {
        ...(await w.onRecord('party', id)),
        patch: (0, exports.typed)({ [starting_values_fixture_js_1.OWN_PRICE]: price }),
    });
    const job = (values = {}, of) => w.create(starting_values_fixture_js_1.JOBS, { name: 'Job', ...(0, exports.typed)(values) }, of ? { customer: of } : {});
    const part = (parent, material, values = {}) => {
        lines += 1;
        return w.create(starting_values_fixture_js_1.PARTS, {
            line_number: String(lines),
            task: 'Fit',
            quantity: '1',
            ...(0, exports.typed)(values),
        }, { parent, ...(material ? { material } : {}) });
    };
    const material = (cost, list) => w.create(starting_values_fixture_js_1.MATERIALS, (0, exports.typed)({
        name: 'Bearing',
        ...(cost === null ? {} : { cost }),
        ...(list === undefined ? {} : { list_price: list }),
    }));
    const band = (percent, upTo) => w.create(starting_values_fixture_js_1.BANDS, (0, exports.typed)({
        name: 'Band',
        percent,
        ...(upTo === undefined ? {} : { cost_up_to: upTo }),
    }));
    const edit = (type, id, values) => w.edit(type, id, (0, exports.typed)(values));
    /** The amount, what was looked up, and where it came from. */
    const shown = async (type, id, label) => {
        const { values } = await w.world.read(type, id);
        const at = (suffix) => values[`northstar.app:field.${type}_${label}${suffix}`];
        return [
            cents(at('')),
            cents(at('_looked_up')),
            (at('_comes_from') ?? null),
        ];
    };
    const hourly = (id) => shown(starting_values_fixture_js_1.JOBS, id, 'hourly_price');
    const selling = (id) => shown(starting_values_fixture_js_1.PARTS, id, 'selling_price');
    return {
        edit,
        customer,
        priceOf,
        job,
        part,
        material,
        band,
        shown,
        hourly,
        selling,
    };
}
