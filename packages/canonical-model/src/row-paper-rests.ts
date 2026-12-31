/**
 * YEAR-SLIPS-1: everything a paper made for a row of a report rests on, as one:
 * the parts of the source, every column the report uses, the report's own list,
 * the printed fields with the links to them, and the fields of the company.
 */
import {
  restsTogether,
  wholeLists,
  type EngineRests,
} from './engine-sources.js';
import type { DocumentTemplateRevision } from './document-template-schema.js';
import { isLinkedPlace } from './linked-names.js';
import type { PaperDefinition } from './linked-paper.js';
import { ownPlaces, PAPER_COMPANY_QUERY, rowPaperList } from './row-papers.js';
import type { SourceReport } from './source-report-body.js';

export function rowPaperRests({
  report: { source },
  hostQueryId,
  definition,
  layout,
  companyNameFieldId,
}: {
  /** With no more columns than the report uses. */
  readonly report: SourceReport;
  /** The list the report stands beside. */
  readonly hostQueryId: string;
  readonly definition: PaperDefinition;
  readonly layout: DocumentTemplateRevision;
  /** Printed at the head of every paper. */
  readonly companyNameFieldId: string;
}): EngineRests {
  const listId = rowPaperList(definition, layout);
  if (listId === null)
    throw new Error('This layout has no list of its records');
  const fields = layout.layout.flatMap((block): EngineRests[] => {
    if (block.kind === 'company')
      return [{ queryIds: [PAPER_COMPANY_QUERY], fieldIds: [block.fieldId] }];
    if (block.kind !== 'field') return [];
    if (!isLinkedPlace(block)) return [];
    return [
      {
        ...wholeLists(block.via.map(({ queryId }) => queryId)),
        fieldIds: [block.fieldId],
        links: block.via.map(({ relationId }, i) => ({
          queryId: i === 0 ? listId : block.via[i - 1]!.queryId,
          relationId,
        })),
      },
    ];
  });
  return restsTogether([
    ...source.parts.map(({ rests }) => rests),
    ...source.columns.flatMap(({ rests }) => rests ?? []),
    wholeLists([hostQueryId]),
    wholeLists([listId]),
    { queryIds: [], fieldIds: ownPlaces(layout) },
    { queryIds: [PAPER_COMPANY_QUERY], fieldIds: [companyNameFieldId] },
    ...fields,
  ]);
}
