/**
 * LINK-SET-LATER slice 3: the one change of a link a request carries. The page
 * of the record sets it around the operation gateway's own call, so the write
 * keeps its right, its confirmation and its history, and no other door reaches
 * it: the assistant, an import, an automation or a plain call finds none and
 * is refused (`docs/design-notes/LINK-SET-LATER.md`, B3).
 *
 * The same write is run twice. The first time in a rehearsal, which no commit
 * can follow, and only what it did is kept: that is what a person reads. The
 * second time, after the yes, it must do exactly that again, or it is undone.
 */
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { canonicalizeAndHash } from '@north-star/canonical-model';
/** The row a change leaves in its own document when the papers of a record
 * were made for somebody else: no customer's link shows them again (0353). */
export const PAPERS_ENDED = 'paper.ended';
const changing = new AsyncLocalStorage();
export const runLinkChange = (change, run) => changing.run(change, run);
export function activeLinkChange(write) {
    const change = changing.getStore();
    return change?.operationId === write.operationId &&
        change.recordId === write.recordId.toLowerCase() &&
        change.target === (write.target?.toLowerCase() ?? null)
        ? change
        : undefined;
}
/** Whether what is written now only follows a link that is being changed. */
export const followingLinkChange = () => changing.getStore()?.following === true;
/** A saved address gets a mark of its own at each write; it says nothing. */
const told = (value) => {
    if (typeof value === 'string' && value.startsWith('{')) {
        try {
            return told(JSON.parse(value));
        }
        catch {
            return value;
        }
    }
    if (Array.isArray(value))
        return value.map(told);
    return typeof value === 'object' && value !== null
        ? Object.fromEntries(Object.entries(value)
            .filter(([key]) => key !== 'revision')
            .map(([key, one]) => [key, told(one)]))
        : value;
};
/** Everything a yes is given to, also what this person may not see. */
const digestOf = (changes, revision) => canonicalizeAndHash({
    schema: 'northstar.link-change/v2',
    revision,
    links: changes.map(({ operationId, recordId, target, done }) => ({
        operationId,
        recordId,
        from: done.from,
        to: target,
        waits: done.waits,
        agreed: done.agreed,
        stops: done.stops,
        papers: done.papers,
        changes: done.changes
            .map((one) => [
            `${one.recordId} ${one.fieldId}`,
            told(one.oldState),
            told(one.newState),
        ])
            .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1)),
    })),
}).contentHash;
/** Of this server alone. After a restart a page that was read before it is
 * read again. */
const secret = randomBytes(32);
const SEAL_MS = 60 * 60 * 1000;
const SEAL = /^(\d{13})\.([A-Za-z0-9_-]{43})$/u;
const sealed = (person, at, digest) => createHmac('sha256', secret)
    .update(JSON.stringify(['northstar.link-change/v2', person, at, digest]))
    .digest('base64url');
/**
 * What the page carries of it: nobody can work out from it what is hidden, nor
 * see whether two looks found the same (B6). It names who looked and when.
 */
export function sealLinkChange(person, changes, revision) {
    const at = String(Date.now());
    return `${at}.${sealed(person, at, digestOf(changes, revision))}`;
}
/** Whether the write did what this person read. */
export function agreedLinkChange(person, changes, revision, seal) {
    const parts = SEAL.exec(seal);
    if (!parts || changes.some(({ done }) => !done))
        return false;
    const age = Date.now() - Number(parts[1]);
    return (age >= 0 &&
        age <= SEAL_MS &&
        timingSafeEqual(Buffer.from(parts[2]), Buffer.from(sealed(person, parts[1], digestOf(changes, revision)))));
}
