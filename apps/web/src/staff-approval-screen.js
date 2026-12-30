import { CanonicalIdSchema } from '@north-star/canonical-model';
/** One answer for each stage of a lifecycle (at most twelve). */
export const STAFF_APPROVAL_STAGES = [
    'previewApprovalTake1',
    'previewApprovalTake2',
    'previewApprovalTake3',
    'previewApprovalTake4',
    'previewApprovalTake5',
    'previewApprovalTake6',
    'previewApprovalTake7',
    'previewApprovalTake8',
    'previewApprovalTake9',
    'previewApprovalTake10',
    'previewApprovalTake11',
    'previewApprovalTake12',
];
/** APPROVE-BY-AMOUNT-1: the amount, its currency and three limits. */
export const STAFF_APPROVAL_LIMITS = [
    ['previewApprovalAbove1', 'previewApprovalBy1'],
    ['previewApprovalAbove2', 'previewApprovalBy2'],
    ['previewApprovalAbove3', 'previewApprovalBy3'],
];
/** BILL-CONTROL-1: the comparisons of the lines, and who lets one through. */
export const STAFF_APPROVAL_LINES = [1, 2, 3, 4].map((at) => ({
    figure: `previewApprovalFigure${String(at)}`,
    against: `previewApprovalAgainst${String(at)}`,
    percent: `previewApprovalPercent${String(at)}`,
    amount: `previewApprovalMore${String(at)}`,
    together: `previewApprovalTogether${String(at)}`,
    none: `previewApprovalNone${String(at)}`,
    unit: `previewApprovalUnit${String(at)}`,
    unitThere: `previewApprovalUnitThere${String(at)}`,
}));
/** The owner's seat in "who approves"; no staff role has this key. */
export const STAFF_APPROVAL_OWNER = '@owner';
export const STAFF_APPROVAL_CURRENCIES = ['CAD', 'USD'];
/** The form's own controls, beside previewBase and previewLabel. */
export const STAFF_APPROVAL_CONTROLS = [
    'previewApprovalMove',
    'previewApprovalNeed',
    'previewApprovalRole',
    'previewApprovalAsker',
    'previewApprovalAmount',
    'previewApprovalCurrency',
    ...STAFF_APPROVAL_LIMITS.flat(),
    'previewApprovalThrough',
    ...STAFF_APPROVAL_LINES.flatMap((names) => Object.values(names)),
    ...STAFF_APPROVAL_STAGES,
];
/** `no|Draft`, `yes|Agreed`, `early|Draft`: undefined when none is posted. */
function stageAnswers(form) {
    const posted = STAFF_APPROVAL_STAGES.flatMap((name) => form[name] ?? []);
    if (!posted.length)
        return undefined;
    const answers = posted.map((value) => {
        const at = value.indexOf('|');
        return { how: value.slice(0, at), stage: value.slice(at + 1) };
    });
    if (answers.some(({ how, stage }) => !['no', 'yes', 'early'].includes(how) ||
        !stage.trim() ||
        stage.length > 200))
        return null;
    const of = (...hows) => answers.flatMap(({ how, stage }) => (hows.includes(how) ? [stage] : []));
    return { takeIn: of('yes', 'early'), early: of('early') };
}
/** `1,000`, `1000.5` and `1,000.00` are one spelling; anything else stays as
 * it was typed and is refused in words. */
export function typedLimit(typed) {
    const match = /^(\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.(\d{1,2}))?$/u.exec(typed.trim());
    if (!match)
        return typed.trim();
    const whole = match[1].replaceAll(',', '').replace(/^0+(?=\d)/u, '');
    return `${whole}.${(match[2] ?? '').padEnd(2, '0')}`;
}
/** Undefined: one approver for every amount. Null: not this page's form. */
function amountAnswers(form) {
    const amount = form.previewApprovalAmount ?? '';
    const currency = form.previewApprovalCurrency ?? '';
    const rows = STAFF_APPROVAL_LIMITS.map(([above, by]) => ({
        above: form[above] ?? '',
        by: form[by] ?? '',
    }));
    if (amount.length > 400 ||
        (currency !== '' &&
            !STAFF_APPROVAL_CURRENCIES.includes(currency)) ||
        rows.some(({ above, by }) => above.length > 30 || by.length > 64))
        return null;
    if (amount === '')
        return undefined;
    const at = amount.indexOf('|');
    const of = amount.slice(0, at);
    const fieldId = amount.slice(at + 1);
    if (at < 1 ||
        !CanonicalIdSchema.safeParse(of).success ||
        (fieldId !== '' && !CanonicalIdSchema.safeParse(fieldId).success))
        return null;
    return {
        of,
        ...(fieldId && { fieldId }),
        ...(currency && { currencyCode: currency }),
        steps: rows
            .filter(({ above, by }) => above.trim() !== '' || by !== '')
            .map(({ above, by }) => ({
            above: typedLimit(above),
            approver: by === STAFF_APPROVAL_OWNER
                ? { kind: 'owner' }
                : { kind: 'role', roleKey: by },
        })),
    };
}
const approverOf = (by) => by === STAFF_APPROVAL_OWNER
    ? { kind: 'owner' }
    : { kind: 'role', roleKey: by };
/** Undefined: no line is looked at. Null: not this page's form. */
function lineAnswers(form) {
    const rows = STAFF_APPROVAL_LINES.map((names) => ({
        figure: form[names.figure] ?? '',
        against: form[names.against] ?? '',
        percent: (form[names.percent] ?? '').trim(),
        amount: (form[names.amount] ?? '').trim(),
        together: form[names.together] ?? '',
        none: form[names.none],
        unit: form[names.unit] ?? '',
        unitThere: form[names.unitThere] ?? '',
    }));
    const by = form.previewApprovalThrough ?? '';
    if (by.length > 64 ||
        rows.some((row) => row.figure.length > 600 ||
            row.against.length > 800 ||
            row.unit.length > 200 ||
            row.unitThere.length > 800 ||
            row.percent.length > 30 ||
            row.amount.length > 30 ||
            !['', 'each', 'together'].includes(row.together) ||
            (row.none !== undefined && row.none !== 'yes')))
        return null;
    const used = rows.filter((row) => row.figure !== '');
    if (!used.length)
        return undefined;
    const parsed = used.map((row) => {
        const [of = '', relationId = '', fieldId = ''] = row.figure.split('|');
        const ids = row.against.split('|').filter(Boolean);
        return {
            of,
            relationId,
            check: {
                fieldId,
                through: ids.slice(0, -1),
                againstFieldId: ids.at(-1) ?? '',
                // `5.0` is `5`; anything that is no number is refused in words.
                ...(row.percent && { percent: plainNumber(row.percent) }),
                ...(row.amount && { amount: plainNumber(row.amount) }),
                ...(row.together === 'together' && { together: true }),
                ...(row.none && { whenNone: 'ask' }),
                ...(row.unit && { unitFieldId: row.unit }),
                ...(row.unitThere && {
                    againstUnitFieldId: row.unitThere.split('|').at(-1),
                }),
            },
        };
    });
    const { of, relationId } = parsed[0];
    const known = (id) => CanonicalIdSchema.safeParse(id).success;
    if (!parsed.every((one) => one.of === of &&
        one.relationId === relationId &&
        known(one.check.fieldId) &&
        one.check.through.length <= 2 &&
        [
            ...one.check.through,
            one.check.againstFieldId,
            one.check.unitFieldId ?? '',
            one.check.againstUnitFieldId ?? '',
        ].every((id) => id === '' || known(id))) ||
        !known(of) ||
        !known(relationId))
        return null;
    return {
        of,
        relationId,
        checks: parsed.map(({ check }) => check),
        ...(used.some((row) => row.together === '') && {
            asUsual: used.flatMap((row, at) => (row.together === '' ? [at] : [])),
        }),
        approver: approverOf(by),
    };
}
/** `1,000.50` is `1000.5`; what is no number stays as it was typed. */
function plainNumber(typed) {
    const match = /^(\d{1,15}|\d{1,3}(?:,\d{3}){1,4})(?:\.(\d{1,6}))?$/u.exec(typed);
    if (!match)
        return typed;
    const whole = match[1].replaceAll(',', '').replace(/^0+(?=\d)/u, '');
    const part = (match[2] ?? '').replace(/0+$/u, '');
    return part ? `${whole}.${part}` : whole;
}
/** Undefined: another form. Null: not a form this page renders. */
export function previewApproval(form) {
    if (!STAFF_APPROVAL_CONTROLS.some((name) => Object.hasOwn(form, name)))
        return undefined;
    const move = form.previewApprovalMove ?? '';
    const at = move.indexOf('|');
    const entity = move.slice(0, at);
    const action = move.slice(at + 1);
    const need = form.previewApprovalNeed;
    const roleKey = form.previewApprovalRole;
    const asker = form.previewApprovalAsker;
    if (at < 1 ||
        !entity.includes(':entity.') ||
        !CanonicalIdSchema.safeParse(entity).success ||
        !action.trim() ||
        action.length > 200 ||
        (need !== 'yes' && need !== 'no') ||
        roleKey === undefined ||
        roleKey.length > 64 ||
        (asker !== undefined && asker !== 'yes'))
        return null;
    // Who approves says nothing about a move that needs no approval.
    const required = need === 'yes';
    const stock = stageAnswers(form);
    const byAmount = amountAnswers(form);
    const byLines = lineAnswers(form);
    if (stock === null || byAmount === null || byLines === null)
        return null;
    return {
        entity,
        action,
        required,
        ...(required && roleKey && { roleKey }),
        requesterMayDecide: required && asker === 'yes',
        ...(required && byAmount && { byAmount }),
        ...(required && byLines && { byLines }),
        ...(required && stock && { stock }),
    };
}
const amountKey = ({ byAmount }) => JSON.stringify(byAmount && [
    byAmount.of,
    byAmount.fieldId ?? '',
    byAmount.currencyCode ?? '',
    byAmount.steps.map(({ above, approver }) => [
        above,
        approver.kind === 'owner' ? STAFF_APPROVAL_OWNER : approver.roleKey,
    ]),
]);
/** `open`: the checks whose counting one of the two left to the provider. */
const linesKey = ({ byLines }, open) => JSON.stringify(byLines && [
    byLines.of,
    byLines.relationId,
    byLines.checks.map((check, at) => [
        check.fieldId,
        check.through,
        check.againstFieldId,
        check.percent ?? '',
        check.amount ?? '',
        open.includes(at) || check.together === true,
        check.whenNone ?? '',
        check.unitFieldId ?? '',
        check.againstUnitFieldId ?? '',
    ]),
    byLines.approver.kind === 'owner'
        ? STAFF_APPROVAL_OWNER
        : byLines.approver.roleKey,
]);
export function sameApproval(a, b) {
    const open = [...(a.byLines?.asUsual ?? []), ...(b.byLines?.asUsual ?? [])];
    return (a.entity === b.entity &&
        a.action === b.action &&
        a.required === b.required &&
        a.roleKey === b.roleKey &&
        a.requesterMayDecide === b.requesterMayDecide &&
        amountKey(a) === amountKey(b) &&
        linesKey(a, open) === linesKey(b, open) &&
        JSON.stringify([a.stock?.takeIn, a.stock?.early]) ===
            JSON.stringify([b.stock?.takeIn, b.stock?.early]));
}
