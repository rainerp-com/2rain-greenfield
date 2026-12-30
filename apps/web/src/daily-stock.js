/**
 * SHOP-STOCK-1: two pages where the stock engine asks a company for its own
 * choices: which records take goods from stock, and which items have lots with
 * a last good day, the day of each lot and the yes to an expired one. What is
 * to be taken and what ends soon are reports a company makes. Both pages exist
 * only where they were opened here; the database and the reader's own rights
 * decide everything shown and written. The markup is the composition
 * interpreter's (`renderDailyStockPage`).
 */
export const LOT_EXPIRY_PARAMETER = 'lotExpiry';
export const PICK_LIST_PARAMETER = 'pickList';
export const LOT_EXPIRY_TITLE = 'Expiry dates of lots';
export const TO_TAKE_TITLE = 'What is to be taken from stock';
const UUID = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/u;
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
const realDay = (value) => DAY.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
export const lotExpiryHref = (company, itemId) => `/?${new URLSearchParams({ [LOT_EXPIRY_PARAMETER]: '', ...(company && { company }), ...(itemId && { item: itemId }) }).toString()}`;
export const PICK_STAGE = 'stage:';
/** Where a type of booked unit is kept, or `off`. */
export const PICK_UNIT = 'unit:';
export const pickChoiceHref = (company) => `/?${new URLSearchParams({ [PICK_LIST_PARAMETER]: '', ...(company && { company }) }).toString()}`;
/** Whether a menu may name the page: it leads somewhere for this reader. */
export const leadsToExpiry = (shown) => shown.lotExpiry &&
    (shown.owner || shown.added.some((one) => one.part === 'lotExpiry'));
/** PICK-LIST-1: where the owner says in Customize which records take from
 * stock; null for everybody else. */
export const pickChoiceFor = (shown) => shown?.owner && shown.pickList
    ? pickChoiceHref(shown.added.find((one) => one.part === 'pickList')?.company)
    : null;
/** The page a request asks for, or that there is none here. */
export async function dailyStockPage(view, url, context, form) {
    const expiry = url.searchParams.has(LOT_EXPIRY_PARAMETER);
    const shown = await context.gateway.shown(view);
    if (!(expiry ? shown.lotExpiry : shown.pickList))
        return { kind: 'absent' };
    // Who is not the owner sees only the companies that added it, whichever
    // comes first; the owner sees them all, to add it.
    const part = expiry ? 'lotExpiry' : 'pickList';
    const adds = (id) => shown.added.some((one) => one.company === id && one.part === part);
    const companies = context.companies.filter(({ id }) => shown.owner || adds(id));
    const asked = url.searchParams.get('company');
    const company = asked
        ? companies.find(({ id }) => id === asked)?.id
        : (companies.find(({ id }) => adds(id)) ?? companies[0])?.id;
    if (!company)
        return { kind: 'absent' };
    context = { ...context, companies };
    return expiry
        ? expiryPage(view, url, context, form, shown, company)
        : choicePage(view, context, form, shown, company);
}
/** Most rows of one paste. */
const MAXIMUM_PASTED = 500;
/**
 * LOT-EXPIRY-1: rows "item, lot, day" from a spreadsheet, between tabs, or
 * else semicolons, or else commas. Nothing is guessed: a heading, a missing
 * cell or a day written another way is named by its row.
 */
export function readLotDays(text) {
    const lines = text
        .split(/\r\n|\r|\n/u)
        .map((line, index) => ({ line, row: index + 1 }))
        .filter(({ line }) => line.trim());
    if (!lines.length)
        return { problem: 'Paste at least one row. Nothing was changed.' };
    if (lines.length > MAXIMUM_PASTED)
        return {
            problem: `Paste at most ${String(MAXIMUM_PASTED)} rows at a time. Nothing was changed.`,
        };
    const rows = [];
    for (const { line, row } of lines) {
        const between = ['\t', ';', ','].find((mark) => line.includes(mark));
        const cells = between
            ? line.split(between).map((cell) => cell.trim())
            : [line.trim()];
        const [item, lot, expires] = cells;
        if (cells.length !== 3 || !item || !lot || !expires)
            return {
                problem: `Row ${String(row)} is not three cells: item, lot, day. Nothing was changed.`,
            };
        if (!realDay(expires))
            return {
                problem: `Row ${String(row)}: “${expires}” is not a day such as 2027-01-31. Leave out a heading. Nothing was changed.`,
            };
        rows.push({ row, item, lot, expires });
    }
    return { rows };
}
/** The box beside an arriving lot, named by the lot itself. */
export const arrivalDayName = (lot) => `${ARRIVAL_DAY}${lot.itemId}~${lot.lot}`;
export const ARRIVAL_DAY = 'lotDay~';
/**
 * The days typed beside arriving lots. A lot that got a day since the page was
 * shown is sent along all the same: the database says when the two differ.
 */
export function typedLotDays(lots, form) {
    const days = [];
    for (const { itemId, lot } of lots) {
        const typed = (form[arrivalDayName({ itemId, lot })] ?? '').trim();
        if (!typed)
            continue;
        if (!realDay(typed))
            return {
                problem: `“${typed}” is not a day lot ${lot} can be good to. Nothing was done.`,
            };
        days.push({ itemId, lot, expires: typed });
    }
    return { days };
}
async function expiryPage(view, url, context, form, shown, company) {
    const { gateway } = context;
    const askedItem = url.searchParams.get('item');
    const itemId = askedItem && UUID.test(askedItem) ? askedItem : null;
    let problem = null;
    if (form && !itemId) {
        if (form.act === 'rule')
            problem =
                form.expired !== 'ask' && form.expired !== 'refuse'
                    ? 'Choose what happens with an expired lot. Nothing was changed.'
                    : await gateway.setRule(view, company, {
                        refuse: form.expired === 'refuse',
                    });
        else if (form.act === 'file') {
            const read = readLotDays(form.rows ?? '');
            problem =
                'problem' in read
                    ? read.problem
                    : await gateway.fromFile(view, company, read.rows);
        }
        else
            return { kind: 'absent' };
        if (problem === null)
            return { kind: 'go', to: lotExpiryHref(company) };
    }
    else if (form && itemId) {
        const { act } = form;
        if (act === 'on' || act === 'off')
            problem = await gateway.setPart(view, {
                company,
                part: 'lotExpiry',
                itemId,
                on: act === 'on',
            });
        else
            return { kind: 'absent' };
        if (problem === null)
            return { kind: 'go', to: lotExpiryHref(company, itemId) };
    }
    const read = await gateway.page(view, company, { itemId });
    return {
        kind: 'expiry',
        title: LOT_EXPIRY_TITLE,
        status: problem === null ? 200 : 422,
        companies: context.companies,
        company,
        zone: (await context.zoneOf?.(company)) ?? null,
        owner: shown.owner,
        problem,
        pasted: problem !== null && form?.act === 'file' ? (form.rows ?? '') : '',
        read,
    };
}
/** What the list is made of. The owner alone opens and changes it. */
async function choicePage(view, { gateway, companies, stageLabel, zoneOf }, form, shown, company) {
    if (!shown.owner)
        return { kind: 'absent' };
    let problem = null;
    if (form) {
        if (form.act !== 'source' && form.act !== 'sourceOff')
            return { kind: 'absent' };
        // Kept for this company from the first choice on.
        if (form.act === 'source' && !(await gateway.parts(view, company)).pickList)
            problem = await gateway.setPart(view, {
                company,
                part: 'pickList',
                itemId: null,
                on: true,
            });
        problem ??= await gateway.sheet.setSource(view, company, {
            entityId: form.type ?? '',
            stages: Object.keys(form)
                .filter((name) => name.startsWith(PICK_STAGE))
                .map((name) => name.slice(PICK_STAGE.length)),
            dayField: form.by || null,
            unitPlaces: Object.fromEntries(Object.entries(form).flatMap(([name, link]) => name.startsWith(PICK_UNIT) && link
                ? [[name.slice(PICK_UNIT.length), link]]
                : [])),
        }, form.act === 'source');
        if (problem === null)
            return { kind: 'go', to: pickChoiceHref(company) };
    }
    const on = new Map((await gateway.sheet.sources(view, company)).map((source) => [
        source.entityId,
        source,
    ]));
    const offers = await gateway.sheet.offers(view, company);
    return {
        kind: 'choice',
        title: TO_TAKE_TITLE,
        status: problem === null ? 200 : 422,
        companies,
        company,
        zone: (await zoneOf?.(company)) ?? null,
        owner: true,
        problem,
        gone: [...on.keys()].filter((id) => !offers.some(({ entityId }) => entityId === id)),
        types: offers.map(({ entityId, label, stages, days, units }) => {
            const chosen = on.get(entityId);
            return {
                entityId,
                label,
                picked: chosen !== undefined,
                units: units.map((unit) => ({
                    ...unit,
                    chosen: chosen?.unitPlaces[unit.entityId] ??
                        (unit.links.length === 1 ? unit.links[0].id : ''),
                })),
                stages: stages.map(({ id, takes }) => ({
                    id,
                    takes,
                    label: stageLabel(id, entityId),
                    on: chosen?.stages.includes(id) === true,
                })),
                days: days.map((day) => ({
                    ...day,
                    on: chosen?.dayField === day.fieldId,
                })),
            };
        }),
    };
}
