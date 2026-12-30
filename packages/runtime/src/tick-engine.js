/** What a row of this record type runs, or undefined where the action has
 * nothing for it. */
export const operationOf = ({ on }, entityId) => on.find((one) => one.entityId === entityId)?.operationId;
/** Rows that are no longer as they were read. Nothing was done. */
export class TickRowsLeft extends Error {
    recordIds;
    name = 'TickRowsLeft';
    constructor(recordIds) {
        super('a ticked row is no longer as it was read');
        this.recordIds = recordIds;
    }
}
/** What an engine worked out before its transaction no longer holds under its
 * locks: it is read again, and nothing was done. */
export class TickFiguresChanged extends Error {
    name = 'TickFiguresChanged';
}
/** Refused, and at which row or for which linked record. */
export class TickStopped extends Error {
    at;
    cause;
    name = 'TickStopped';
    constructor(at, cause) {
        super('a ticked row was refused');
        this.at = at;
        this.cause = cause;
    }
}
/** Refused, in the words a person reads. */
export class TickRefusal extends Error {
    sentence;
    name = 'TickRefusal';
    constructor(sentence) {
        super(sentence);
        this.sentence = sentence;
    }
}
