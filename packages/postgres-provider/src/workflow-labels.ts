/** What everything a workflow names is called, for whoever reads what it does. */
import type { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';

import { readName } from '../../canonical-model/src/company-query.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';

export function workflowLabels(
  definition: ReturnType<typeof parseNormalizedApplicationPackageJson>,
  workflows: readonly {
    readonly grants: {
      readonly queries: readonly string[];
      readonly reads?: readonly string[] | undefined;
    };
  }[],
  operations: readonly {
    readonly operationId: string;
    readonly label?: string;
  }[] = definition.operations as never,
): ReadonlyMap<string, string> {
  const labels = new Map<string, string>(
    definition.fields.map((f) => [f.fieldId, f.label]),
  );
  for (const { operationId, label } of operations)
    if (label) labels.set(operationId, label);
  for (const { entityId, label } of definition.entities)
    labels.set(entityId, label);
  // A link is called as the type it points to, where it has no name of its own.
  for (const { relationId, targetEntity } of definition.relations)
    labels.set(
      relationId,
      `the link to ${labels.get(targetEntity.targetId) ?? targetEntity.targetId}`,
    );
  const reads = workflows.flatMap(({ grants }) => grants.reads ?? []);
  const catalogue = reads.length ? engineCatalogue(definition) : null;
  for (const id of reads)
    labels.set(
      id,
      readName(
        definition,
        id,
        (catalogue!.sources.get(id) ?? catalogue!.figures.get(id))?.label ?? id,
      ),
    );
  for (const query of definition.queries) {
    const entity = definition.entities.find(
      (e) => e.entityId === query.sourceEntity.targetId,
    );
    if (entity)
      labels.set(query.queryId, entity.label + ' (' + query.queryType + ')');
  }
  return labels;
}
