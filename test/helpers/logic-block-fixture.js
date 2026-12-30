"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RENTAL_CHARGE = void 0;
/** SANDBOXED-LOGIC-1: a calculation an owner of a rental business needs. */
const index_js_1 = require("../../packages/canonical-model/src/index.js");
/** Weekend rates, a minimum rental length and a customer discount. */
exports.RENTAL_CHARGE = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'rental-charge',
    label: 'Rental charge',
    description: 'Charges each rented day at the day rate, Saturdays and Sundays at the weekend rate, never fewer than the minimum days, then takes off the customer discount (rounded half up to the cent).',
    inputs: [
        { key: 'start', label: 'First day', type: 'date' },
        { key: 'days', label: 'Days rented', type: 'integer' },
        { key: 'dayRate', label: 'Day rate (cents)', type: 'integer' },
        { key: 'weekendRate', label: 'Weekend rate (cents)', type: 'integer' },
        { key: 'minimumDays', label: 'Minimum days', type: 'integer' },
        { key: 'discountPercent', label: 'Customer discount %', type: 'integer' },
    ],
    outputs: [
        { key: 'charge', label: 'Charge (cents)', type: 'integer' },
        { key: 'billedDays', label: 'Days billed', type: 'integer' },
        {
            key: 'lines',
            label: 'Proposed lines',
            type: 'rows',
            columns: [
                { key: 'day', label: 'Day', type: 'date' },
                { key: 'amount', label: 'Amount (cents)', type: 'integer' },
            ],
        },
    ],
    body: [
        "const [y0, m0, d0] = input.start.split('-').map(Number) as [number, number, number];",
        'const monthDays = (y: number, m: number) => [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1] ?? 0;',
        '// Sakamoto: 0 is Sunday, 6 is Saturday.',
        'const weekday = (y: number, m: number, d: number) => { const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4]; const yy = m < 3 ? y - 1 : y; return (yy + Math.floor(yy / 4) - Math.floor(yy / 100) + Math.floor(yy / 400) + (t[m - 1] ?? 0) + d) % 7; };',
        'const billedDays = Math.max(input.days, input.minimumDays);',
        'const lines: { day: string; amount: number }[] = [];',
        'let [y, m, d] = [y0, m0, d0];',
        'let subtotal = 0;',
        'for (let i = 0; i < billedDays; i++) {',
        '  const w = weekday(y, m, d);',
        '  const amount = w === 0 || w === 6 ? input.weekendRate : input.dayRate;',
        "  lines.push({ day: `${String(y)}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, amount });",
        '  subtotal += amount;',
        '  d += 1;',
        '  if (d > monthDays(y, m)) { d = 1; m += 1; if (m > 12) { m = 1; y += 1; } }',
        '}',
        'const discount = Math.floor((subtotal * input.discountPercent + 50) / 100);',
        'return { charge: subtotal - discount, billedDays, lines };',
    ].join('\n'),
    examples: [
        {
            label: 'Friday to Sunday, no discount',
            input: {
                start: '2027-01-01',
                days: 3,
                dayRate: 10000,
                weekendRate: 15000,
                minimumDays: 1,
                discountPercent: 0,
            },
            output: {
                charge: 40000,
                billedDays: 3,
                lines: [
                    { day: '2027-01-01', amount: 10000 },
                    { day: '2027-01-02', amount: 15000 },
                    { day: '2027-01-03', amount: 15000 },
                ],
            },
        },
        {
            label: 'One day billed as the two-day minimum with 15% off',
            input: {
                start: '2027-02-28',
                days: 1,
                dayRate: 3333,
                weekendRate: 5000,
                minimumDays: 2,
                discountPercent: 15,
            },
            output: {
                charge: 7083,
                billedDays: 2,
                lines: [
                    { day: '2027-02-28', amount: 5000 },
                    { day: '2027-03-01', amount: 3333 },
                ],
            },
        },
    ],
});
