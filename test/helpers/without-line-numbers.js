"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutLineNumbers = withoutLineNumbers;
exports.withoutNumberInputs = withoutNumberInputs;
/**
 * LOT-SERIAL-2: the same design as one made before its stock lines could name
 * a lot or serial number, for a test that measures a lower reader rung.
 */
function withoutLineNumbers(authored) {
    const copy = structuredClone(authored);
    for (const operation of copy.operations ?? [])
        delete operation.documentPosting?.roles?.trackingNumber;
    return copy;
}
/** The same pages with their number inputs as plain text ones. */
function withoutNumberInputs(authored) {
    const copy = structuredClone(authored);
    for (const surface of copy.surfaces ?? [])
        for (const action of surface.composition?.actions ?? [])
            for (const input of action.inputs ?? [])
                if (input.presentation?.kind === 'stockNumbers')
                    delete input.presentation;
    return copy;
}
