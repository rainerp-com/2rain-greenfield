import { dueAgainProblem } from '../../../canonical-model/src/due-again.js';
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  localOf,
  refusal,
  slug,
} from './shared.js';

/**
 * SERVICE-DUE-1: one `meterReadings` entry. Nothing else is written: no
 * permission, no action and no stored value. The canonical binder, which the
 * compiler calls too, decides whether it holds and says why not.
 */
export function applyMeterReading(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addMeterReading' }>,
): Outcome | null {
  const fail = (sentence: string) =>
    refusal('CUSTOMIZE_METER_READING_INVALID', sentence);
  const entity = list(authored, 'entities').find(
    (row) => row.entityId === patch.entity && row.lifecycle !== 'retired',
  );
  if (!entity || !isTenantId(patch.entity))
    return fail('Choose a record type you built.');
  const readings = (authored.meterReadings ??= []) as Json[];
  readings.push({
    id: `${patch.entity.split(':')[0]!}:reading.${localOf(patch.entity)}_${slug(patch.meter)}`.slice(
      0,
      180,
    ),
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
