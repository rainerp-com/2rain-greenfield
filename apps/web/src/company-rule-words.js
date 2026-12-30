import { COMPANY_RULE_SENTENCES } from '../../../packages/runtime/src/company-rules.js';
/**
 * COMPANY-RULES-1: what a person reads of a company rule before the yes: its
 * name, the values it read, what it asks for (or that it adds nothing), and
 * what an earlier press made for it that still stands.
 */
const list = (words) => words.length < 2
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
export function raisedSentence({ button, asked, record, figures }, failed) {
    const lead = asked || failed ? '' : `The rule does not ask for “${button}” now, but `;
    if (!record)
        return `${lead}${lead ? 'a' : 'A'} record that “${button}” made at an earlier press still stands. You may not open it, so its figures are not shown.${asked ? ' No other one is made.' : ''}`;
    const told = figures.map(({ label, there }) => `${label} ${there}`);
    const moved = figures.filter(({ there, now }) => there !== now);
    const said = `${lead}${record}${told.length ? ` (${told.join(', ')})` : ''} from an earlier press still stands.`;
    const differs = moved.length
        ? ` ${moved.map(({ label, there, now }) => `${label} is ${there} there and would be ${now} now`).join('; ')}.`
        : '';
    return asked
        ? `${said}${differs} No other one is made${moved.length ? ', and it is not changed: open it to correct it' : ''}.`
        : `${said}${failed ? '' : ' Open it to remove it.'}`;
}
/** The sentences of all rules of a press, before the steps themselves. */
export function ruleSentences(review, steps, raised) {
    const { asked } = review;
    if (!asked)
        return '';
    const said = asked.rules.map(({ logicBlockId, label, read }) => {
        const wants = steps
            .filter(({ stepId, rule }) => rule?.logicBlockId === logicBlockId && asked.answers[stepId])
            .map((step) => `“${step.label}”`);
        const values = read.map((one) => `${one.label} ${one.value}`).join(', ');
        return `${label}${values ? ` (${values})` : ''}: ${asked.failed
            ? 'not worked out.'
            : wants.length
                ? `asks for ${list(wants)}.`
                : 'nothing to add.'}`;
    });
    return [
        ...said,
        ...(asked.failed ? [COMPANY_RULE_SENTENCES.failed] : []),
        ...raised.map((one) => raisedSentence(one, asked.failed === true)),
    ].join(' ');
}
