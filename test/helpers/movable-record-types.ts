import {
  normalizeApplicationPackage,
  parseAuthoredApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { locationModuleDefinition } from '../../packages/domain/src/location/definition.js';

export const movableRecordTypes = [
  ['assembly', 'component_of', 'serial'],
  ['department', 'reports_to', 'designation'],
] as const;

export function movableRecordModel(
  name: string,
  edge: string,
  display: string,
) {
  const authored = JSON.stringify(
    locationModuleDefinition('tenant.demo', { hierarchy: true, movable: true }),
  )
    .replaceAll('location_parent', edge)
    .replaceAll('location_name', display)
    .replaceAll('location', name);
  return normalizeApplicationPackage(
    parseAuthoredApplicationPackageJson(authored),
  );
}
