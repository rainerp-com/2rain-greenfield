export const WORK_LOG_HEADING = 'Work log';
export const WORK_LOG_DISCUSSION_HINT = 'What was found and done. Entries are never changed. To ask a colleague something, use Discussion.';
export const WORK_LOG_FOLD_LINES = 8;
export const WORK_LOG_PAGE_SIZE = 20;
export function emptyStateSentence(labels = []) {
    return labels.length
        ? `No entries yet. Add the first one: ${labels.map((l) => l.toLowerCase()).join(', ')}.`
        : "No entries yet. Add the first one: what you found, what you did, what's next.";
}
/** Rows newest first by entry number, never by time (§4.4, W14). */
export function newestFirst(rows) {
    return [...rows].sort((a, b) => b.entryNo - a.entryNo);
}
/** The text of a card header, in the order of §6.3. */
export function cardHeaderText(row) {
    return [
        row.categoryLabel,
        row.authorName,
        row.workerName,
        row.channel === 'assistant' ? 'via assistant' : null,
        row.whenText,
        `#${String(row.entryNo)}`,
    ]
        .filter((part) => !!part)
        .join(' · ');
}
/** Lines of a body, newlines kept; CRLF was normalised by the writer. */
export function foldedBody(body) {
    const lines = body.split('\n');
    if (lines.length <= WORK_LOG_FOLD_LINES)
        return { shown: body, rest: '' };
    return {
        shown: lines.slice(0, WORK_LOG_FOLD_LINES).join('\n'),
        rest: lines.slice(WORK_LOG_FOLD_LINES).join('\n'),
    };
}
export function workLogSentence(code, context = {}) {
    const type = context.typeLabel ?? 'record';
    switch (code) {
        case 'worker.notLinked':
            return `${context.name ? `${context.name}'s` : 'Your'} sign-in is not linked to a worker. Ask an owner to link it on the Staff page.`;
        case 'workLog.humanOnly':
            return 'Only a person can add to the work log.';
        case 'workLog.recordArchived':
            return `This ${type} is archived. Its work log can be read, not added to.`;
        case 'workLog.categoryRequired':
            return 'Choose a kind for this entry.';
        case 'workLog.categoryUnknown':
            return 'That kind is no longer used. Choose a kind.';
        case 'workLog.textInvalid':
            return 'Remove special characters and try again.';
        case 'workLog.textTooLong':
            return 'Keep an entry under 4,000 characters, or add a second entry.';
        case 'workLog.calendarMissing':
            return 'This company has no business calendar. An owner sets one in Settings before entries can be recorded.';
        case 'workLog.notPermitted':
            return `${context.name ?? 'You'} cannot add to this ${type}'s work log.`;
        case 'workLog.rulesUndeclared':
            return 'Work log rules are missing. Add them in Customize.';
        case 'workLog.inputRefused':
        case 'workLog.requestKeyConflict':
        case 'workLog.staleRelease':
        case 'workLog.stalePolicy':
            return 'This page is out of date. Reload it and try again.';
        default:
            return 'The entry could not be saved. Try again.';
    }
}
/**
 * Generic refusal kinds (WORK-LOG design §6.2, amendment 15): a code that
 * returns the person to "1 · Enter details" with the inputs kept. A second
 * capability registers its codes the same way; the booking table in
 * booking-task.ts keeps its own rows.
 */
export const ENTRY_STEP_REFUSALS = new Set([
    'workLog.categoryRequired',
    'workLog.categoryUnknown',
    'workLog.textInvalid',
    'workLog.textTooLong',
]);
export function returnsToEntry(code) {
    return ENTRY_STEP_REFUSALS.has(code);
}
/** The code of a work-log or worker refusal in an error chain, else null. */
export function workLogCode(error) {
    for (let e = error, depth = 0; e && depth < 4; depth++) {
        const message = e.message;
        if (typeof message === 'string' &&
            /^(?:workLog\.[A-Za-z]+|worker\.notLinked)$/u.test(message))
            return message;
        e = e.cause;
    }
    return null;
}
/** The result sentence, from the writer's result ("Ana Ruiz added an entry …"). */
export function workLogResultSentence(result, recordTitle) {
    const who = result.authorName ?? 'Someone';
    return `${who} added an entry${recordTitle ? ` to ${recordTitle}` : ''}${result.whenText ? ` at ${result.whenText}` : ''}.`;
}
/** Customize sentences for slice 1 only (§5.1). */
export function workLogBlockSentences(label, rules) {
    const lines = [
        `Adds to the ${label} page: Add log entry and a Work log, newest first.`,
        'Each entry records the name of the person who adds it and the time it was saved. Entries are never edited or deleted.',
        "Mistakes can't be fixed yet. A wrong entry stays, and a new entry says what was wrong.",
        `New permissions: Add to ${label} work logs; See ${label} work logs. Roles with every permission receive them; no other role does.`,
    ];
    if (rules.categories) {
        const list = rules.categories.labels.join(', ');
        lines.push(rules.categories.required
            ? `Every entry is one of: ${list}.`
            : `An entry may be marked ${list}.`);
    }
    else
        lines.push('Entries have no category.');
    lines.push(rules.writers === 'permittedLinkedWorkers'
        ? 'Only people whose sign-in is linked to a worker can add entries. Link sign-ins on the Staff page.'
        : 'Anyone with the permission can add entries; the worker is shown when their sign-in is linked.');
    lines.push('Customers never see the work log.');
    return lines;
}
