/**
 * ASK-PERSON-1: the list of what is asked of the person looking, with "Answer"
 * beside its rows, as Customize offers it ready made: a company adds it, names
 * it, changes it and takes it off like any other list.
 */
import assert from 'node:assert/strict';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { WORKFLOW_OPEN_SOURCE } from '../../packages/canonical-model/src/workflow-sources.js';
import { catalogDefinition } from '../../packages/customization/src/catalog-definition.js';
import { sourceListTargets } from '../../packages/customization/src/source-list-targets.js';
import { booksAuthored, type Json } from './monthly-books-designs.js';

export function questionList(
  authored: Json,
  /** The design with these changes on it, where it is not that of the books. */
  withThem: (patches: readonly Json[]) => Json = booksAuthored,
) {
  const definition = catalogDefinition(authored as never);
  const ready = sourceListTargets(
    definition as never,
    engineCatalogue(definition),
  ).find(({ surfaceId }) => surfaceId === WORKFLOW_OPEN_SOURCE)?.ofSource
    ?.ready?.[0];
  assert.ok(ready, 'Customize offers no list of what is asked');
  const patches = ready.patches as unknown as readonly Json[];
  const answer = patches.find(
    (one) => (one.target as Json | undefined)?.action === 'answerAsk',
  );
  assert.ok(answer, 'the list has no button to answer');
  const page = String(answer.surface);
  const made = withThem(patches);
  const query = (made.surfaces as Json[]).find(
    ({ surfaceId }) => surfaceId === page,
  )!.dataSource as Json;
  const scope = (made.queries as Json[]).find(
    ({ queryId }) => queryId === query.targetId,
  )!.legalEntityScope as { operand: { parameterId: string } };
  return {
    patches,
    button: String(answer.actionId),
    page,
    /** The address of the list in one company. */
    path: (company: string) =>
      `/?${new URLSearchParams({
        surface: page,
        [scope.operand.parameterId]: company,
      }).toString()}`,
  };
}
