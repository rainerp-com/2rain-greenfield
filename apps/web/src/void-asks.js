/** The posted fields of the question. */
export const VOID_REASON_FIELD = 'voidReason';
export const VOID_AGAIN_FIELD = 'voidAgain';
export const amountText = (amount) => {
    const [whole, fraction] = amount.split('.');
    return `${whole.replace(/\B(?=(\d{3})+$)/gu, ',')}${fraction ? `.${fraction}` : ''}`;
};
export const totalOf = (due) => {
    const scale = Math.max(0, ...due.lines.map((line) => line.amount.split('.')[1]?.length ?? 0));
    const units = due.lines.reduce((sum, { amount }) => {
        const negative = amount.startsWith('-');
        const [whole, fraction = ''] = amount.replace('-', '').split('.');
        const one = BigInt(whole + fraction.padEnd(scale, '0'));
        return negative ? sum - one : sum + one;
    }, 0n);
    const digits = String(units < 0n ? -units : units).padStart(scale + 1, '0');
    return `${units < 0n ? '-' : ''}${digits.slice(0, digits.length - scale)}${scale ? `.${digits.slice(-scale)}` : ''}`;
};
/** What was answered, as the person reads it before the yes. */
export function voidAnswerWords(due, reason, again) {
    const what = due.status === 'none'
        ? ''
        : due.status === 'notShown'
            ? again === 'bill'
                ? ' Work on it becomes due to be billed again.'
                : ' The work on it is not billed again.'
            : again === 'bill'
                ? ` ${due.currency} ${amountText(totalOf(due))} becomes due to be billed again.`
                : ` ${due.currency} ${amountText(totalOf(due))} is not billed again. That can be taken back on this document’s page.`;
    return `This document is voided and nothing is owed on it. Reason: ${reason}.${what}`;
}
export const byWhom = (name) => name || 'a person without a staff name';
export const voidSaidWords = (said) => `Voided by ${byWhom(said.by)} on ${said.on}: ${said.reason}`;
