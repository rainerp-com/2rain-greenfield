const counts = {
    operationCatalog: 0,
    surfaceManifest: 0,
    surfaceBinding: 0,
    queryCatalog: 0,
};
/** The parses so far, as a snapshot. */
export function catalogParseCount() {
    return Object.freeze({ ...counts });
}
/** Called by a parse as it runs; never by a cache hit. */
export function recordCatalogParse(kind) {
    counts[kind] += 1;
}
