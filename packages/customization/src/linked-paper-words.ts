/**
 * PAPERS-LINKED-1: a role that sees only its own records of a type does not
 * see a figure added up from all of them, on the page or on a paper. A printed
 * table of such a type is refused; a printed figure is not, so the approver of
 * the paper, or of the restriction, reads who will not be able to open it.
 */
import {
  paperPathsOf,
  workedFiguresOf,
  type PaperDefinition,
} from '../../canonical-model/src/linked-paper.js';
import {
  lineTypesOf,
  restrictableRoles,
  roleReadsOf,
} from '../../canonical-model/src/role-reads.js';
import { keptToOwn } from '../../canonical-model/src/role-reads-schema.js';

const lines = (source: unknown): ReadonlyMap<string, string> => {
  const definition = source as PaperDefinition;
  const own = roleReadsOf(definition).filter(keptToOwn);
  const active = new Set(
    (definition.documentTemplatePointers ?? []).map(
      ({ activeRevisionId }) => activeRevisionId,
    ),
  );
  const said = new Map<string, string>();
  if (!own.length) return said;
  const roles = new Map(
    restrictableRoles(definition).map(({ roleKey, label }) => [roleKey, label]),
  );
  const typeName = (id: string) =>
    String(
      definition.entities.find(({ entityId }) => entityId === id)?.label ?? id,
    );
  for (const paper of definition.documentTemplateRevisions ?? []) {
    const printed = paper.layout.filter((block) => block.kind === 'worked');
    if (!printed.length || !active.has(paper.revisionId)) continue;
    const header = definition.queries.find(
      ({ queryId }) => queryId === paper.headerQueryId,
    );
    const figures = header && workedFiguresOf(definition, header);
    if (!figures || typeof figures === 'string') continue;
    for (const { fieldId, label } of printed) {
      const types = new Set(
        paperPathsOf(figures, fieldId).map(({ total }) => total.lineEntityId),
      );
      for (const { roleKey, entityId } of own)
        if (
          types.has(entityId) ||
          lineTypesOf(definition, entityId).some((line) =>
            types.has(line.entityId),
          )
        )
          said.set(
            [paper.revisionId, fieldId, roleKey, entityId].join(' '),
            `“${roles.get(roleKey) ?? roleKey}” sees only its own records of ${typeName(entityId)}, so “${label}” is not shown to it, and “${paper.label}”, made by somebody else, does not open for it.`,
          );
    }
  }
  return said;
};

/** What this change makes true of papers and partly seen records. */
export function partlySeenFigures(from: unknown, to: unknown): string[] {
  const now = lines(to);
  if (!now.size) return [];
  const before = lines(from);
  return [...now].flatMap(([key, words]) => (before.has(key) ? [] : [words]));
}
