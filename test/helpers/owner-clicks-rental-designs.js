"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RENTAL_DESIGNS = exports.FEE_RULE_DESIGN = exports.TIME_RATES_DESIGN = exports.DAILY_RULE_DESIGN = exports.BOOKED_RECORD_DESIGN = void 0;
exports.BOOKED_RECORD_DESIGN = {
    kind: 'form',
    entry: 'Rental orders',
    name: 'Machines',
    title: 'Machines and Rental orders: new record types and 5 more changes',
    section: 'New record with a booked period',
    button: 'Preview booking record',
    fields: [
        ['Booking record name', 'Rental orders'],
        ['Customer record type', 'Party'],
        ['Customer link name', 'Customer'],
        ['Name of what is booked', 'Machines'],
    ],
    says: [
        'Create Rental orders. Each one needs a Name, a Currency, a Customer (Party), and when it Starts at and Ends at.',
        'One of them cannot be booked twice for the same time.',
    ],
};
exports.DAILY_RULE_DESIGN = {
    kind: 'form',
    entry: 'Rental invoice',
    name: 'Rental invoice',
    title: 'Rental invoice: new record type and 7 more changes',
    section: 'Price rule for Rental orders',
    button: 'Preview price rule',
    fields: [
        ['Price rule name', 'Daily rate'],
        ['The price is', 'per day'],
        ['Price currency', 'CAD'],
        ['Which time counts', 'The actual time, hand-over to return of Machines'],
        [
            'If it comes back early (actual time only)',
            'Charge only until it is returned',
        ],
        [
            'When it goes out earlier than agreed (actual time only)',
            'Charge from the agreed start',
        ],
        ['Time zone', 'America/Edmonton'],
        ['New invoice name', 'Rental invoice'],
        ['New invoice number prefix', 'RI'],
    ],
    says: [
        'Daily rate charges one CAD price per day on each of the Rental orders.',
        'It bills the actual time: each hand-over to its return of Machines.',
        'If it comes back early: charge only until it is returned.',
        'If it goes out earlier than agreed, it is charged from the agreed start: the time before is not charged.',
        'This sets no price.',
    ],
};
/** RATE-CARD-1: the same rule with four time prices instead of one. */
exports.TIME_RATES_DESIGN = {
    ...exports.DAILY_RULE_DESIGN,
    fields: exports.DAILY_RULE_DESIGN.fields.map(([label, value]) => label === 'Price rule name'
        ? [label, 'Time rates']
        : label === 'The price is'
            ? [label, 'per hour']
            : [label, value]),
    ticks: ['Also per day', 'Also per week', 'Also per month'],
    says: [
        'Time rates holds 4 CAD prices for the time of each of the Rental orders: per hour, per day, per week and per month.',
        'The cheapest combination of them is charged',
        'The whole time is priced as one stretch from the first moment that is charged',
        '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
        'This sets no price. After it is live, publish all its prices together',
    ],
};
exports.FEE_RULE_DESIGN = {
    kind: 'form',
    entry: 'Rental orders',
    name: 'Delivery fee',
    title: 'Delivery fee: new price rule and 1 more change',
    section: 'Price rule for Rental orders',
    button: 'Preview price rule',
    fields: [
        ['Price rule name', 'Delivery fee'],
        ['The price is', 'once, at the start'],
        ['Price currency', 'CAD'],
        ['Which time counts', 'The actual time, hand-over to return of Machines'],
        ['Time zone', 'America/Edmonton'],
        ['Invoice to use', 'Rental invoice'],
    ],
    says: [
        'Delivery fee charges one CAD price once, at the start on each of the Rental orders.',
        'Its charges go onto a draft Rental invoice.',
    ],
};
exports.RENTAL_DESIGNS = [
    exports.BOOKED_RECORD_DESIGN,
    exports.DAILY_RULE_DESIGN,
    exports.FEE_RULE_DESIGN,
    {
        kind: 'settlement',
        entry: 'Customer receipt',
        section: 'New customer receipt',
        button: 'Preview receipt',
        nameLabel: 'Receipt record name',
        name: 'Customer receipt',
        title: 'Customer receipt and Payment allocation: new record types and 7 more changes',
        targetLabel: 'Invoice type',
        target: 'Rental invoice · Party',
        prefixLabel: 'Receipt number prefix',
        prefix: 'RC',
        application: 'Payment allocation',
    },
];
