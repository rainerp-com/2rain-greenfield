import { recordCodeRefusal, recordCodesOf, } from '../../../canonical-model/src/record-codes.js';
import { copyEngineButtons } from './engine-buttons.js';
import { list, refusal } from './shared.js';
/** SCAN-1: one entry in `recordCodes`, written, changed or taken off,
 * and the buttons that were written into the change when it was drafted. No
 * permission, action, field or stored value is written. */
export function applyRecordCodes(authored, patch) {
    const refuse = (sentence) => refusal('CUSTOMIZE_RECORD_CODES_INVALID', sentence);
    const entity = list(authored, 'entities').find((row) => row.entityId === patch.entity);
    if (!entity)
        return refuse(`Choose a record type that is in use (${patch.entity}).`);
    const type = String(entity.label);
    const all = recordCodesOf(authored);
    const now = all.find((one) => one.entityId === patch.entity);
    const makes = patch.codes === 'addAndMake';
    // Not said: it stays as it is.
    const camera = patch.camera === undefined ? now?.camera === true : patch.camera === 'on';
    if (patch.codes === 'none'
        ? !now
        : now?.makes === makes && (now.camera === true) === camera)
        return refuse(now
            ? `Records of “${type}” already have codes in this way.`
            : `Records of “${type}” have no codes.`);
    const why = patch.codes === 'none' ? null : recordCodeRefusal(authored, patch.entity);
    if (why)
        return refuse(`Records of “${type}” cannot have codes, because ${why}.`);
    const next = [
        ...all.filter((one) => one.entityId !== patch.entity),
        ...(patch.codes === 'none'
            ? []
            : [
                {
                    entityId: patch.entity,
                    makes,
                    ...(camera && { camera: true }),
                },
            ]),
    ];
    if (next.length)
        authored.recordCodes = next;
    else
        delete authored.recordCodes;
    copyEngineButtons(authored, patch.buttons);
    return null;
}
