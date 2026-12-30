export class CanonicalModelError extends Error {
    diagnostics;
    constructor(diagnostics) {
        const ordered = [...diagnostics].sort(compareDiagnostics);
        super(ordered.map((diagnostic) => diagnostic.code).join(', '));
        this.name = 'CanonicalModelError';
        this.diagnostics = Object.freeze(ordered);
    }
}
export function diagnostic(code, path, rule, acceptedAlternative, objectId = null, phase = 'canonicalModel', occurrenceIndex = 0) {
    return {
        acceptedAlternative,
        code,
        objectId,
        occurrenceIndex,
        path,
        phase,
        rule,
    };
}
function compareDiagnostics(left, right) {
    return (compareCodeUnits(left.objectId ?? '', right.objectId ?? '') ||
        compareCodeUnits(left.path, right.path) ||
        compareCodeUnits(left.phase, right.phase) ||
        compareCodeUnits(left.code, right.code) ||
        left.occurrenceIndex - right.occurrenceIndex);
}
export function compareCodeUnits(left, right) {
    return left < right ? -1 : left > right ? 1 : 0;
}
