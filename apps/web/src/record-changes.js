import { displayInstant } from './date-time-field.js';
/** HISTORY-1: `?changes=all` on a record's page lists more than the newest. */
export const CHANGES_PARAMETER = 'changes';
function whoWords(who) {
    switch (who.kind) {
        case 'person':
            return ((who.name ??
                (who.worksFor === undefined
                    ? 'Name not known'
                    : `Somebody at ${who.worksFor}`)) +
                (who.assistant ? ' (with the assistant)' : ''));
        case 'automatic':
            return 'Automatic';
        case 'assistant':
            return 'The assistant';
        case 'unrecorded':
            return 'Not recorded';
    }
}
const NOTHING = 'empty';
/** A value by the display its own page uses, with what it was read with then. */
function valueWords(show, view, change, fieldId, value, values, header) {
    if (value === null)
        return NOTHING;
    if ('text' in value)
        return value.text;
    const as = (then) => ({
        entityId: change.entityId,
        recordId: '',
        revision: 0,
        archived: false,
        values: then,
    });
    const shown = show(view, as(values), fieldId, value.value, header && as(header));
    // A stored shape no page has words for is never printed as code.
    return typeof value.value === 'object' && /^\[object |^$/u.test(shown)
        ? 'changed'
        : shown;
}
export function changeWords(view, found, show, typeLabel = () => '') {
    const when = (at) => displayInstant(at, found.zone) + (found.zone === 'UTC' ? ' UTC' : '');
    const rows = found.changes.map((change) => {
        const { what, line } = change;
        const on = line ? `${line.type} ${line.name}` : '';
        const at = change.unrecorded === 'since'
            ? `After ${when(change.at)}`
            : change.unrecorded === 'before'
                ? `Before ${when(change.at)}`
                : when(change.at);
        const who = whoWords(change.who);
        if (what.kind === 'value') {
            const say = (value, values) => valueWords(show, view, change, what.fieldId, value, values, what.headerValues);
            return {
                at: change.at,
                cells: [
                    at,
                    who,
                    on ? `${on}: ${what.label}` : what.label,
                    say(what.from, what.fromValues),
                    say(what.to, what.toValues),
                ],
            };
        }
        // LOST-UNIT-2: a loss, or that it is taken back: what was said with it,
        // and each record it made or moved, by the name this person may read.
        if (what.kind === 'press') {
            const told = what.told.map(({ fieldId, label, value }) => ` ${label}: ${valueWords(show, view, change, fieldId, value, what.values, undefined)}.`);
            const made = what.made.map(({ entityId, name }) => [typeLabel(entityId), name].filter(Boolean).join(': '));
            return {
                at: change.at,
                cells: [
                    at,
                    who,
                    `${what.label}.${told.join('')}${made.length ? ` Done with it: ${made.join('; ')}.` : ''}`,
                    '',
                    '',
                ],
            };
        }
        const said = what.kind === 'action'
            ? what.label
            : what.kind === 'created'
                ? line
                    ? 'added'
                    : 'Created'
                : what.kind === 'archived'
                    ? line
                        ? 'removed'
                        : 'Archived'
                    : line
                        ? 'put back'
                        : 'Restored';
        return {
            at: change.at,
            cells: [at, who, on ? `${on}: ${said}` : said, '', ''],
        };
    });
    return {
        rows,
        notes: [
            ...(rows.length || found.leftOut || found.workedOut
                ? []
                : ['No change is recorded.']),
            ...(found.leftOut
                ? [
                    'Something is left out: a change of a field or a line that you may not see, or that this app no longer has.',
                ]
                : []),
            ...(found.workedOut
                ? [
                    'Values worked out from others changed with them and are not listed.',
                ]
                : []),
            ...(found.complete.kind === 'from'
                ? [
                    `What happened before ${when(found.complete.at)} is not recorded here.`,
                ]
                : found.complete.kind === 'nothing' && rows.length
                    ? ['What happened to the record itself is not recorded here.']
                    : []),
        ],
    };
}
