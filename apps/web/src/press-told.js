import { displayInstant } from './date-time-field.js';
/** The record moved on under this press: nothing was refused for a right. */
export const recordMovedOn = (error) => [
    'MODULE_REVISION_CONFLICT',
    'MODULE_OPERATION_PRECONDITION_REFUSED',
].includes(String(error?.code));
export const MOVED_ON = 'This record changed after you opened it, or it is already past this step, so nothing was done here. Open it again to see how it stands.';
/** Within these minutes it was a moment ago: the two pressed together. */
const JUST_NOW = 5 * 60_000;
const whoAndWhen = (since, now) => ({
    who: since.you ? 'You' : (since.who ?? 'Somebody else'),
    when: `on ${displayInstant(since.at, since.zone ?? 'UTC')}${since.zone ? '' : ' UTC'}${Math.abs(now - Date.parse(since.at)) < JUST_NOW ? ', a moment ago' : ''}`,
});
/** LOST-SAYS-1: somebody else was faster on a record that a list acts on: what
 * they did there, for who may read that record. */
export function linkedMeanwhileWords(since, 
/** "Fleet unit Loader 2". */
record, now = Date.now()) {
    const { who, when } = whoAndWhen(since, now);
    return `${who} ${since.action === null ? `changed ${record}` : `did “${since.action}” on ${record}`} ${when}, after you read this, so nothing was done.`;
}
export function meanwhileWords(since, 
/** The records it moved that this reader may open: "Loader 2", “Lost”. */
moved = [], now = Date.now()) {
    const { who, when } = whoAndWhen(since, now);
    if (since.undid) {
        const { undid, zone } = since;
        const first = whoAndWhen({ ...undid, zone }, now);
        const action = `“${undid.action ?? 'this'}”`;
        return `${first.who} did ${action} here ${first.when}, and ${who === 'You' ? 'you' : who === 'Somebody else' ? 'somebody' : who} took it back since with “${since.action ?? 'an undo'}”, ${when}. Your own press did nothing. Open the record again to see how it stands: ${action} can be done there again.`;
    }
    const became = moved
        .map(({ name, stage }) => ` ${name} is ${stage} since then.`)
        .join('');
    return since.same
        ? `${who} did “${since.action ?? 'this'}” here already, ${when}.${became} It was done once; your own press did nothing. Open the record to see how it stands.`
        : `${who} ${since.action === null ? 'changed this record' : `did “${since.action}” on this record`} ${when}, after you opened it. Your own press did nothing. Open the record again to see how it stands.`;
}
/** "staff-owner" is Owner, "stock_keeper" is Stock Keeper. */
const roleName = (key) => key
    .replace(/^staff-/u, '')
    .split(/[-_]/u)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
/** Who can do the whole of it. It names roles, never what they may see. */
export function rolesWords(roles, action) {
    const names = roles.map((role) => `“${roleName(role)}”`);
    return names.length
        ? `Somebody with the role ${names.length > 1 ? `${names.slice(0, -1).join(', ')} or ${names.at(-1)}` : names[0]} can do “${action}”.`
        : `No role of this company may do every step of “${action}”: ask whoever gives out the roles.`;
}
