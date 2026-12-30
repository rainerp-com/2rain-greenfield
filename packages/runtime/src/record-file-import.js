/**
 * AI-IMPORT-S1, IMPORT-FILE-1: one CSV into one record type through its
 * ordinary create, in the person's own name and rights. Stateless: every
 * request carries the file again, nothing is stored before Confirm, and Confirm
 * repeats the whole check. The good rows can be saved while the wrong ones are
 * given back as a file, and an import can be taken back.
 */
export const FILE_IMPORT_LIMITS = Object.freeze({
    bytes: 256 * 1024,
    /** What one whole-or-nothing write fits with room to spare (measured). */
    records: 100,
    /** IMPORT-BOOKS-1: where the rows have a key, as those of a budget do: 25
     * accounts for twelve months. */
    keyedRecords: 300,
    /** Where a step follows: each row is tried twice and then written, each time
     * with its entry, in a transaction of its own. */
    stepRecords: 50,
    columns: 64,
    /** The longest text a field holds is 4,000 characters. */
    cellBytes: 8 * 1024,
});
/** This person, company or record type offers no import. Says nothing more. */
export class FileImportUnavailable extends Error {
}
