export function hostedCaptureAmount(currency, minor, scale) {
    if (scale === null)
        return currency + ' ' + minor + ' minor units';
    if (scale === 0)
        return currency + ' ' + minor;
    const digits = minor.padStart(scale + 1, '0');
    return currency + ' ' + digits.slice(0, -scale) + '.' + digits.slice(-scale);
}
