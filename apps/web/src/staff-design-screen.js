import { pricedByKey, pricedByOf, } from '../../../packages/customization/src/priced-by-words.js';
import { isEarlyStart } from '../../../packages/customization/src/early-start-words.js';
import { CanonicalIdSchema } from '@north-star/canonical-model';
import { BOOKED_STAGES, isEarlyReturn, isPriceCurrency, isPriceSchedule, usualPriceSchedule, isPriceUnit, MOST_PERCENTAGES, TIME_PRICE_UNITS, } from '../../../packages/customization/src/booked-record-draft.js';
import { CONTRACT_CONTROLS, staffContractChoice, staffContractControls, } from './staff-contract-fields.js';
const COMMON = [
    'previewBase',
    'previewLabel',
    'previewSave',
    'previewReview',
    'designKind',
];
const CONTROLS = {
    bookedRecord: [
        'designParty',
        'designPartyLabel',
        'designBooked',
        'designBookedLabel',
    ],
    priceRule: [
        'designRecord',
        'designUnit',
        'designSchedule',
        'designCurrency',
        'designCustomer',
        'designCurrencyField',
        'designStart',
        'designEnd',
        'designZone',
        'designSource',
        'designEarly',
        'designInvoice',
        'designInvoiceLabel',
        'designInvoicePrefix',
    ],
};
/** BOOKED-STAGES-1: what a booked record may also carry. A form drawn before
 * these boxes existed posts none of them, which means none is chosen. */
const BOOKED_EXTRAS = [
    'designStock',
    'designStockItem',
    'designStockHome',
    'designStockOut',
    'designStages',
    'designApprover',
    'designAsker',
    'designAmount1',
    'designAmount2',
    'designAmount3',
    ...CONTRACT_CONTROLS,
];
/** RATE-CARD-1: a tick for each further time price; a browser posts only the
 * ticked ones. */
export const alsoControl = (unit) => `designAlso_${unit}`;
/** RATE-START-1: a tick for the other pricing window. */
export const EACH_PERIOD_CONTROL = 'designEachPeriod';
/** EARLY-OUT-1: a form drawn before the choice existed posts without it, and
 * then keeps what it said: the start is asked for. */
export const EARLY_START_CONTROL = 'designEarlyStart';
/** PRICE-KIND-1: what the prices go by; a form without it, or an empty one,
 * says one set for everything. And a tick: gaps come from the list. */
export const PRICED_BY_CONTROL = 'designPricedBy';
export const FILL_GAPS_CONTROL = 'designFillGaps';
const TICKS = [
    ...TIME_PRICE_UNITS.map(alsoControl),
    EACH_PERIOD_CONTROL,
    FILL_GAPS_CONTROL,
];
/** FEE-28-1: names of percentages of the time; a form drawn before them posts
 * none, which means none is chosen. */
export const PERCENTAGE_CONTROLS = Array.from({ length: MOST_PERCENTAGES }, (_, at) => `designPercentage${String(at + 1)}`);
/** UNIT-EXCHANGE-1: a tick, posted only when it is on. */
const EXCHANGE = 'designExchange';
export const DESIGN_CONTROLS = [
    'designKind',
    EXCHANGE,
    ...TICKS,
    EARLY_START_CONTROL,
    PRICED_BY_CONTROL,
    ...PERCENTAGE_CONTROLS,
    ...CONTROLS.bookedRecord,
    ...BOOKED_EXTRAS,
    ...CONTROLS.priceRule,
];
const id = (value, kind) => !!value &&
    value.includes(`:${kind}.`) &&
    CanonicalIdSchema.safeParse(value).success;
/** The posted choice, or null when the form is not one the Builder drew. The
 * provider checks every choice again. */
export function staffDesignChoice(form) {
    const kind = form.designKind;
    if (kind !== 'bookedRecord' && kind !== 'priceRule')
        return null;
    const controls = CONTROLS[kind];
    const extras = kind === 'bookedRecord' ? BOOKED_EXTRAS : PERCENTAGE_CONTROLS;
    const label = form.previewLabel?.trim();
    if (!label ||
        label.length > 80 ||
        controls.some((key) => form[key] === undefined || form[key].length > 200) ||
        extras.some((key) => 
        // The contract's own reader holds each of its controls to its limit.
        !CONTRACT_CONTROLS.includes(key) &&
            (form[key]?.length ?? 0) > 200) ||
        Object.keys(form).some((key) => !controls.includes(key) &&
            !extras.includes(key) &&
            !COMMON.includes(key) &&
            !(kind === 'priceRule' && key === EARLY_START_CONTROL) &&
            !(kind === 'priceRule' && key === PRICED_BY_CONTROL) &&
            !(kind === 'priceRule' && TICKS.includes(key) && form[key] === '1') &&
            !(kind === 'bookedRecord' && key === EXCHANGE && form[key] === '1')))
        return null;
    const value = (key) => (form[key] ?? '').trim();
    if (kind === 'bookedRecord') {
        const booked = value('designBooked');
        if (!id(form.designParty, 'entity') || (booked && !id(booked, 'entity')))
            return null;
        const [stock, stages] = [value('designStock'), value('designStages')];
        const [roleKey, asker] = [value('designApprover'), value('designAsker')];
        if ([stock, stages, asker].some((v) => !['', 'yes'].includes(v)))
            return null;
        if (roleKey.length > 64)
            return null;
        const contract = staffContractChoice(form, BOOKED_STAGES.contract);
        if (contract === 'invalid')
            return null;
        const amounts = ['designAmount1', 'designAmount2', 'designAmount3']
            .map(value)
            .filter((name) => name !== '');
        return {
            kind,
            label,
            customer: {
                target: value('designParty'),
                label: value('designPartyLabel'),
            },
            booked: booked
                ? { target: booked }
                : { newLabel: value('designBookedLabel') },
            ...(stock && {
                stock: {
                    itemLink: value('designStockItem'),
                    homeLink: value('designStockHome'),
                    outLink: value('designStockOut'),
                },
            }),
            ...(stages && { stages: true }),
            ...((roleKey || asker) && {
                approval: {
                    ...(roleKey && { roleKey }),
                    ...(asker && { requesterMayDecide: true }),
                },
            }),
            ...(amounts.length && { amounts }),
            ...(contract && { contract }),
            ...(form[EXCHANGE] && { exchange: true }),
        };
    }
    const unit = value('designUnit');
    const also = TIME_PRICE_UNITS.filter((time) => form[alsoControl(time)] !== undefined && time !== unit);
    const eachPeriod = also.length > 0 && form[EACH_PERIOD_CONTROL] !== undefined;
    // Left open: what is usual for these prices.
    const schedule = value('designSchedule') ||
        (isPriceUnit(unit) ? usualPriceSchedule({ unit, also, eachPeriod }) : '');
    const currency = value('designCurrency');
    const percentages = PERCENTAGE_CONTROLS.map(value).filter((name) => name !== '');
    const slot = value('designSource');
    const early = value('designEarly');
    const earlyStart = form[EARLY_START_CONTROL] ?? 'ask';
    const pricedKey = value(PRICED_BY_CONTROL);
    const pricedBy = pricedKey ? pricedByOf(pricedKey) : undefined;
    const [invoice = '', roleId, extra] = value('designInvoice').split(' ');
    if (!id(form.designRecord, 'entity') ||
        !isPriceUnit(unit) ||
        !isPriceSchedule(schedule) ||
        !isPriceCurrency(currency) ||
        !id(form.designCustomer, 'relation') ||
        (slot && !id(slot, 'slot')) ||
        !isEarlyReturn(early) ||
        !isEarlyStart(earlyStart) ||
        pricedBy === null ||
        pricedKey.length > 400 ||
        (invoice && !id(invoice, 'entity')) ||
        (roleId !== undefined && !id(roleId, 'role')) ||
        extra !== undefined)
        return null;
    return {
        kind,
        record: value('designRecord'),
        name: label,
        unit,
        ...(also.length && { also }),
        ...(eachPeriod && { eachPeriod }),
        ...(percentages.length && { percentages }),
        schedule,
        currency,
        customer: value('designCustomer'),
        currencyField: value('designCurrencyField'),
        start: value('designStart'),
        end: value('designEnd'),
        zone: value('designZone'),
        ...(slot && {
            slot,
            early,
            ...(earlyStart !== 'ask' && { earlyStart }),
        }),
        ...(pricedBy && {
            pricedBy,
            ...(form[FILL_GAPS_CONTROL] && { fillGaps: true }),
        }),
        invoice: invoice
            ? { target: invoice, ...(roleId && { roleId }) }
            : {
                newLabel: value('designInvoiceLabel'),
                prefix: value('designInvoicePrefix'),
            },
    };
}
/** The controls that post `choice` again, for Save draft and Send for review. */
export function staffDesignControls(choice) {
    if (choice.kind === 'bookedRecord')
        return [
            ['designKind', choice.kind],
            ['previewLabel', choice.label],
            ['designParty', choice.customer.target],
            ['designPartyLabel', choice.customer.label],
            ['designBooked', 'target' in choice.booked ? choice.booked.target : ''],
            [
                'designBookedLabel',
                'newLabel' in choice.booked ? choice.booked.newLabel : '',
            ],
            ...(choice.stock
                ? [
                    ['designStock', 'yes'],
                    ['designStockItem', choice.stock.itemLink],
                    ['designStockHome', choice.stock.homeLink],
                    ['designStockOut', choice.stock.outLink],
                ]
                : []),
            ...(choice.stages ? [['designStages', 'yes']] : []),
            ...(choice.approval?.roleKey === undefined
                ? []
                : [['designApprover', choice.approval.roleKey]]),
            ...(choice.approval?.requesterMayDecide
                ? [['designAsker', 'yes']]
                : []),
            ...(choice.amounts ?? []).map((name, at) => [`designAmount${String(at + 1)}`, name]),
            ...(choice.contract ? staffContractControls(choice.contract) : []),
            ...(choice.exchange ? [[EXCHANGE, '1']] : []),
        ];
    const { invoice } = choice;
    return [
        ['designKind', choice.kind],
        ['previewLabel', choice.name],
        ['designRecord', choice.record],
        ['designUnit', choice.unit],
        ...(choice.also ?? []).map((unit) => [alsoControl(unit), '1']),
        ...(choice.eachPeriod ? [[EACH_PERIOD_CONTROL, '1']] : []),
        ...(choice.percentages ?? []).map((name, at) => [PERCENTAGE_CONTROLS[at], name]),
        ['designSchedule', choice.schedule],
        ['designCurrency', choice.currency],
        ['designCustomer', choice.customer],
        ['designCurrencyField', choice.currencyField],
        ['designStart', choice.start],
        ['designEnd', choice.end],
        ['designZone', choice.zone],
        ['designSource', choice.slot ?? ''],
        ['designEarly', choice.early ?? 'actualEnd'],
        ...(choice.slot
            ? [[EARLY_START_CONTROL, choice.earlyStart ?? 'ask']]
            : []),
        ...(choice.pricedBy
            ? [[PRICED_BY_CONTROL, pricedByKey(choice.pricedBy)]]
            : []),
        ...(choice.fillGaps ? [[FILL_GAPS_CONTROL, '1']] : []),
        ['designInvoice', 'target' in invoice ? invoiceKey(invoice) : ''],
        ['designInvoiceLabel', 'newLabel' in invoice ? invoice.newLabel : ''],
        ['designInvoicePrefix', 'newLabel' in invoice ? invoice.prefix : ''],
    ];
}
export const invoiceKey = (invoice) => invoice.target + (invoice.roleId ? ' ' + invoice.roleId : '');
