export const SAVED_FILTER_ENVELOPE_VERSION = 'northstar.saved-filter-envelope/v1';
export const SAVED_FILTER_POSITION_PROFILE_VERSION = 'northstar.predicate-position.saved-filter/v1';
export const SAVED_FILTER_LIMITS = Object.freeze({
    maximumBytes: 4_000,
    maximumCollections: 64,
    maximumDepth: 24,
    maximumNodes: 60,
    maximumTermsPerCollection: 128,
});
export class SavedFilterContractError extends Error {
    code;
    path;
    name = 'SavedFilterContractError';
    constructor(code, message, path) {
        super(message);
        this.code = code;
        this.path = path;
    }
}
