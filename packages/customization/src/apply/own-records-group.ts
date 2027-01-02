import {
  type Json,
  TENANT_LOCAL_PREFIX,
  list,
  namespaceOf,
  push,
  version,
} from './shared.js';

/**
 * The one menu group everything a company adds is listed under (LOOK-1 round
 * 2): declared here, never guessed from ids. Its local id has a hyphen, which
 * no record type's slug can produce.
 */
export const ownRecordsGroupId = (authored: Json): string =>
  `${namespaceOf(authored)}:module.${TENANT_LOCAL_PREFIX}record-types`;

/** The group, made when it is not there yet. */
export function ownRecordsGroup(authored: Json): string {
  const moduleId = ownRecordsGroupId(authored);
  const modules = list(authored, 'modules');
  const group = modules.find((module) => module.moduleId === moduleId);
  // CHANGE-1: it was put away with the last record type in it.
  if (group?.lifecycle === 'retired') group.lifecycle = 'active';
  if (!group)
    push(authored, 'modules', {
      composition: {
        kind: 'compositionSeam',
        schemaVersion: version,
        status: 'unsupported',
      },
      kind: 'moduleDefinition',
      label: 'Custom',
      moduleId,
      orderKey:
        Math.max(0, ...modules.map((module) => Number(module.orderKey))) + 10,
      ownerPackageId: String((authored.package as Json).packageId),
      schemaVersion: version,
    });
  return moduleId;
}
