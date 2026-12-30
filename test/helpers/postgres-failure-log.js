"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.printablePostgresLog = printablePostgresLog;
/**
 * STORAGE-DEADLOCK-1: what a failed PostgreSQL test prints of its database's
 * own log. The server names both parties of a deadlock there and nowhere else.
 *
 * The log also quotes statements and row values, so nothing is printed unless
 * it is known to be safe: a message only when it has one of the shapes below
 * (they carry schema names, never a value), a deadlock's two parties with
 * every literal cut off, and no STATEMENT, HINT or other DETAIL at all. An
 * error of any other shape is counted by severity, with its text withheld.
 */
const SEVERITY = /^\S+ \S+ \S+ \[(?<pid>\d+)\] (?<severity>[A-Z]+\d?): {2}(?<text>.*)$/u;
const NAME = '"[\\w$]{1,63}"';
const SAFE_MESSAGES = [
    'deadlock detected',
    'canceling statement due to (?:lock timeout|statement timeout|user request)',
    'canceling autovacuum task',
    'terminating connection due to (?:administrator command|idle-session timeout|idle-in-transaction timeout|unexpected postmaster exit)',
    `could not obtain lock on (?:row in )?relation ${NAME}`,
    'could not serialize access due to (?:concurrent (?:update|delete)|read/write dependencies among transactions)',
    `(?:relation|column|schema) ${NAME} does not exist`,
    `permission denied for (?:table|schema|function|sequence|database) [\\w$]{1,63}`,
    `duplicate key value violates unique constraint ${NAME}`,
    `new row for relation ${NAME} violates check constraint ${NAME}`,
    `new row violates row-level security policy for table ${NAME}`,
    `insert or update on table ${NAME} violates foreign key constraint ${NAME}`,
    'sorry, too many clients already',
    'out of (?:shared )?memory',
    'server process \\(PID \\d+\\) was terminated by signal \\d+: [A-Za-z ]+',
].map((shape) => new RegExp(`^${shape}$`, 'u'));
const NO_SPACE = /: No space left on device$/u;
const WAITS = /^Process \d+ waits for \w+ on (?:transaction|relation|tuple|extension|page|advisory lock|object|virtual transaction)[\w ()[\],/]*; blocked by process \d+\.$/u;
const PARTY = /^(?<party>Process \d+): (?<statement>.*)$/u;
const FAILURES = new Set(['ERROR', 'FATAL', 'PANIC', 'WARNING']);
const MAXIMUM_ENTRIES = 40;
/** A statement up to its first literal or comment, its bare numbers hidden. */
function withoutValues(statement) {
    const end = statement.search(/'|\$(?!\d)|--|\/\*/u);
    const kept = (end < 0 ? statement : statement.slice(0, end))
        .replaceAll(/(?<![\w$])\d[\d.]*/gu, '?')
        .replaceAll(/\s+/gu, ' ')
        .trim();
    return end < 0 && kept.length <= 300 ? kept : `${kept.slice(0, 300)} ...`;
}
function entriesOf(log) {
    const entries = [];
    for (const line of log.split('\n')) {
        const head = SEVERITY.exec(line)?.groups;
        if (head)
            entries.push({
                pid: head.pid,
                severity: head.severity,
                lines: [head.text],
            });
        // PostgreSQL starts every continuation line with a tab.
        else if (line.startsWith('\t'))
            entries.at(-1)?.lines.push(line.slice(1));
    }
    return entries;
}
/** The two parties of a deadlock: who waits for whom, and each statement. */
function deadlockParties(lines) {
    const parties = [];
    const waiting = new Set();
    let open;
    const close = () => {
        if (open)
            parties.push(`  ${open.party}: ${withoutValues(open.statement)}`);
        open = undefined;
    };
    for (const line of lines) {
        const party = PARTY.exec(line)?.groups;
        if (WAITS.test(line)) {
            parties.push(`  ${line}`);
            waiting.add(line.slice(0, line.indexOf(' waits')));
            // A party named above, once: any other such line is statement text.
        }
        else if (party && waiting.delete(party.party)) {
            close();
            open = { party: party.party, statement: party.statement };
        }
        else if (open)
            open.statement += `\n${line}`;
    }
    close();
    return parties;
}
/** The part of a server log that is safe to print, newest entries last. */
function printablePostgresLog(log) {
    const printed = [];
    let deadlocked;
    for (const { pid, severity, lines } of entriesOf(log)) {
        const text = lines.join(' ').trim();
        if (severity === 'DETAIL') {
            if (deadlocked === pid)
                printed.at(-1).push(...deadlockParties(lines));
            deadlocked = undefined;
            continue;
        }
        if (!FAILURES.has(severity))
            continue;
        deadlocked = text === 'deadlock detected' ? pid : undefined;
        printed.push([
            `${severity} [${pid}]: ${SAFE_MESSAGES.some((shape) => shape.test(text))
                ? text
                : NO_SPACE.test(text)
                    ? 'No space left on device'
                    : '(text withheld: it may hold row values)'}`,
        ]);
    }
    const dropped = printed.length - MAXIMUM_ENTRIES;
    return [
        ...(dropped > 0 ? [`(${String(dropped)} earlier entries)`] : []),
        ...printed.slice(-MAXIMUM_ENTRIES).flat(),
    ];
}
