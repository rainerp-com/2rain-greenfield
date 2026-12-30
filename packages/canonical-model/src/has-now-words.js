const times = ({ since, until, clock }) => since === null
    ? ''
    : ` since ${since}${clock ? '' : `, until it is given back${until ? ` (agreed until ${until})` : ''}`}`;
const CORRECT = ' The clock was left running: the hours of this entry need correcting.';
/** The words after the holder's name, which the page may link. */
export function whoHasWords(line) {
    return {
        name: line.other ? line.other.name : 'A record that is not shown to you',
        rest: line.clock
            ? ` has this person clocked in${times(line)}.${line.forgotten ? CORRECT : ''}`
            : ` has it${times(line)}.`,
    };
}
export function hasWords(line) {
    return {
        name: line.other
            ? line.other.name
            : line.clock
                ? 'A person who is not shown to you'
                : 'Something that is not shown to you',
        rest: line.clock
            ? ` is clocked in${line.line ? ` on line ${line.line}` : ''}${times(line)}.${line.forgotten ? CORRECT : ''}`
            : `${times(line)}.`,
    };
}
/** Where the clocks run that a record waits for: on itself, on lines of it.
 * `line` is null for the record, the number for a line, empty where a line has
 * none. */
export function clockedOn(subject, clocks) {
    const numbers = [
        ...new Set(clocks.flatMap(({ line }) => (line ? [line] : []))),
    ].sort((a, b) => Number(a) - Number(b));
    const lines = numbers.length
        ? `line${numbers.length === 1 ? '' : 's'} ${numbers.length === 1 ? numbers[0] : `${numbers.slice(0, -1).join(', ')} and ${numbers.at(-1)}`} of `
        : clocks.some(({ line }) => line === '')
            ? 'a line of '
            : '';
    return clocks.some(({ line }) => line === null)
        ? `${subject}${lines && ` and on ${lines}it`}`
        : `${lines}${subject}`;
}
export const waitingWords = (waiting) => waiting === 0
    ? null
    : waiting === 1
        ? 'One other record has booked it and waits.'
        : `${String(waiting)} other records have booked it and wait.`;
