import { dueAgainProblem, nameLocal, } from '../../../canonical-model/src/due-again.js';
import { isTenantId, list, localOf, refusal, } from './shared.js';
/**
 * SERVICE-DUE-1: one `meterReadings` entry. Nothing else is written: no
 * permission, no action and no stored value. The canonical binder, which the
 * compiler calls too, decides whether it holds and says why not.
 */
export function applyMeterReading(authored, patch) {
    const fail = (sentence) => refusal('CUSTOMIZE_METER_READING_INVALID', sentence);
    const entity = list(authored, 'entities').find((row) => row.entityId === patch.entity && row.lifecycle !== 'retired');
    if (!entity || !isTenantId(patch.entity))
        return fail('Choose a record type you built.');
    const readings = (authored.meterReadings ??= []);
    readings.push({
        id: `${patch.entity.split(':')[0]}:reading.${localOf(patch.entity)}_${nameLocal(patch.meter)}`,
        meter: patch.meter,
        entityId: patch.entity,
        relationId: patch.link,
        dayFieldId: patch.dayField,
        readingFieldId: patch.readingField,
        reasonFieldId: patch.reasonField,
        ...(patch.newMeterField === undefined
            ? {}
            : { newMeterFieldId: patch.newMeterField }),
    });
    const problem = dueAgainProblem(authored);
    return problem && fail(problem.message);
}
