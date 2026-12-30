import { DOCUMENT_RESPONSE_MILLISECONDS } from '../../canonical-model/src/documents.js';
export class DocumentRequestError extends Error {
    status;
    ask;
    code = 'DOCUMENT_REQUEST_REFUSED';
    constructor(status, message, 
    /** PAPERS-LINKED-1: what a second press has to name to be a yes. */
    ask) {
        super(message);
        this.status = status;
        this.ask = ask;
    }
}
export function documentDeadline(signal = new AbortController().signal, now = () => performance.now(), beginPublicationCommit, durationMilliseconds = DOCUMENT_RESPONSE_MILLISECONDS) {
    const expires = now() + durationMilliseconds;
    return {
        signal,
        beginPublicationCommit,
        remainingMilliseconds() {
            signal.throwIfAborted();
            const remaining = expires - now();
            if (remaining <= 0)
                throw new DocumentRequestError(408, 'The file response expired.');
            return Math.ceil(remaining);
        },
    };
}
export const DOCUMENT_PAGE_SIZE = 50;
