/**
 * SHIFTS slice 1: a compiled platform release on the first-party app plus a
 * Customize-built, company-owned Technician (Name; Person, a link to the
 * workers) carrying Shifts, a tenant-shared Crew member type carrying Shifts,
 * and two patterns: "4x10 Mon–Thu" (weekly) and "Days and nights" (14 days).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  applyCustomizationPatches,
  customPermissionBindings,
  draftShiftPattern,
  draftWorkSchedule,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from './application-before-stock-count-workflow.js';

type Row = Record<string, unknown>;
export const SHIFT_NS = 'northstar.app';
const at = (local: string) => `${SHIFT_NS}:${local}`;
export const technicianId = at('entity.custom_technician');
export const crewId = at('entity.custom_crew_member');
export const PARTY = at('entity.party');

export const fourTens = {
  label: '4x10 Mon–Thu',
  cycleDays: 7,
  shifts: [1, 2, 3, 4].map((day) => ({
    day,
    start: '06:00',
    end: '16:30',
    unpaidBreakMinutes: 30,
  })),
};
export const daysAndNights = {
  label: 'Days and nights',
  cycleDays: 14,
  shifts: [
    ...[1, 2, 3, 4, 5].map((day) => ({
      day,
      start: '07:00',
      end: '15:30',
      label: 'Day',
      unpaidBreakMinutes: 30,
    })),
    ...[8, 9, 10, 11, 12].map((day) => ({
      day,
      start: '22:00',
      end: '06:30',
      label: 'Night',
      unpaidBreakMinutes: 30,
    })),
  ],
};

export const scheduleTypes = [
  {
    kind: 'addRecordType',
    label: 'Technician',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: technicianId,
    label: 'Person',
    target: PARTY,
    required: false,
  },
  {
    kind: 'addRecordType',
    label: 'Crew member',
    companyOwnership: 'tenantShared',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLink',
    entity: crewId,
    label: 'Person',
    target: PARTY,
    required: false,
  },
] as unknown as CustomizationPatch[];

export function authoredOf(
  base: Row,
  chain: readonly CustomizationPatch[],
): Row {
  const result = applyCustomizationPatches(base, chain);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Row }).authored;
}

export function scheduleChain(base: Row): CustomizationPatch[] {
  const chain: CustomizationPatch[] = [...scheduleTypes];
  for (const pattern of [fourTens, daysAndNights])
    chain.push(
      draftShiftPattern(
        authoredOf(base, chain),
        SHIFT_NS,
        pattern,
      ) as unknown as CustomizationPatch,
    );
  for (const entityId of [technicianId, crewId])
    chain.push(
      draftWorkSchedule(
        authoredOf(base, chain) as never,
        { entityId },
        chain,
      ) as unknown as CustomizationPatch,
    );
  return chain;
}

export function scheduleAuthored(base: Row): Row {
  const authored = authoredOf(base, scheduleChain(base));
  authored.package = base.package;
  return authored;
}

export const readApp = () =>
  JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')) as Row;
const readCompiled = () =>
  JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')) as Row;

let fixture: ReturnType<typeof nextPlatformRelease> | undefined;
export function scheduleRelease() {
  if (!fixture) {
    const authored = scheduleAuthored(readApp());
    fixture = nextPlatformRelease(
      readCompiled(),
      authored,
      customPermissionBindings(authored),
    );
  }
  return fixture;
}
