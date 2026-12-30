import { TENANT_LOCAL_PREFIX, list, namespaceOf, push, version, } from './shared.js';
/**
 * The one menu group everything a company adds is listed under (LOOK-1 round
 * 2): declared here, never guessed from ids. Its local id has a hyphen, which
 * no record type's slug can produce.
 */
export const ownRecordsGroupId = (authored) => `${namespaceOf(authored)}:module.${TENANT_LOCAL_PREFIX}record-types`;
/** The group, made when it is not there yet. */
export function ownRecordsGroup(authored) {
    const moduleId = ownRecordsGroupId(authored);
    const modules = list(authored, 'modules');
    if (!modules.some((module) => module.moduleId === moduleId))
        push(authored, 'modules', {
            composition: {
                kind: 'compositionSeam',
                schemaVersion: version,
                status: 'unsupported',
            },
            kind: 'moduleDefinition',
            label: 'Custom',
            moduleId,
            orderKey: Math.max(0, ...modules.map((module) => Number(module.orderKey))) + 10,
            ownerPackageId: String(authored.package.packageId),
            schemaVersion: version,
        });
    return moduleId;
}
