/**
 * An exact decimal shown as money: grouped digits and at least two decimals.
 * Never rounded -- a stored price of 12.345 reads 12.345 -- and anything that
 * is not a plain decimal string is shown as it is.
 */
export function moneyText(value) {
    const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
    if (!match)
        return value;
    const [, sign, whole, fraction = ''] = match;
    const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/gu, ',');
    return `${sign}${grouped}.${fraction.replace(/0+$/u, '').padEnd(2, '0')}`;
}
