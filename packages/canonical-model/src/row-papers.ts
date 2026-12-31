/**
 * YEAR-SLIPS-1: a paper for each row of a report, as design. The report says it
 * makes them and by which layout (`source-report.ts`, `papers`); the layout is
 * a paper like any other (`document-template-schema.ts`) that also says where the
 * figures of a row stand. Nothing here knows what the papers are for.
 */
import type { DocumentTemplateRevision } from './document-template-schema.js';
import type { EngineSourceDeclaration } from './engine-sources.js';
import {
  isLinkedPlace,
  linkedFieldRefusal,
  linkedList,
} from './linked-names.js';
import type { PaperDefinition } from './linked-paper.js';
import type { SourceReportChoices } from './source-report.js';

// It stands beside the other papers, where the buttons of a page read it too.
export { ROW_PAPER_SURFACE_READER } from './label-paper.js';

/** The company a paper is of, and what one of its fields is read by. */
export const PAPER_COMPANY_ENTITY = 'northstar.app:entity.legal_entity';
export const PAPER_COMPANY_QUERY = 'northstar.app:query.legal_entity_get';

type Paper = Pick<DocumentTemplateRevision, 'documentKind' | 'layout'>;
export const isRowPaper = ({
  documentKind,
}: Pick<Paper, 'documentKind'>): boolean => documentKind === 'reportRow';
/** Whether a stored report body makes a paper for each row. */
export const makesRowPapers = (body: unknown): boolean =>
  (body as { engine?: { papers?: unknown } } | undefined)?.engine?.papers !==
  undefined;

/** Said wherever one record alone is asked for such a paper. */
export const ROW_PAPER_ALONE =
  'This layout is for the rows of a report, so it is not made from one record. Open the report and make its papers there.';

const shows = (
  definition: PaperDefinition,
  queryId: string,
): ReadonlySet<string> => {
  const query = definition.queries.find((one) => one.queryId === queryId);
  return new Set(
    query && 'selections' in query
      ? query.selections.map(({ field }) => String(field.targetId))
      : [],
  );
};

/** The fields of the record itself that such a paper reads: the printed ones,
 * and its currency where an amount is written in words. */
export const ownPlaces = ({
  layout,
  currencyFieldId,
}: Pick<DocumentTemplateRevision, 'layout' | 'currencyFieldId'>): string[] => [
  ...layout.flatMap((block) =>
    block.kind === 'field' && !isLinkedPlace(block) ? [block.fieldId] : [],
  ),
  ...(currencyFieldId &&
  layout.some((block) => block.kind === 'field' && block.words !== undefined)
    ? [currencyFieldId]
    : []),
];

/**
 * The list the printed fields of the records are read by, many in one read. A
 * type every company shares may also have lists about one company; those answer
 * something else, so its own come first.
 */
export function rowPaperList(
  definition: PaperDefinition,
  revision: Pick<
    DocumentTemplateRevision,
    'entityId' | 'layout' | 'currencyFieldId'
  >,
): string | null {
  const { entityId } = revision;
  const wanted = ownPlaces(revision);
  const lists = definition.queries.flatMap(({ queryId, sourceEntity }) => {
    const list =
      sourceEntity.targetId === entityId
        ? linkedList(definition, queryId)
        : undefined;
    return list
      ? [
          {
            queryId: String(queryId),
            company: list.legalEntityScope !== undefined,
          },
        ]
      : [];
  });
  const shared = lists.filter(({ company }) => !company);
  const own = `${entityId.replace(':entity.', ':query.')}_list`;
  return (
    [...(shared.length ? shared : lists)]
      .sort((a, b) =>
        a.queryId === own || b.queryId === own
          ? Number(b.queryId === own) - Number(a.queryId === own)
          : a.queryId < b.queryId
            ? -1
            : 1,
      )
      .find(({ queryId }) => {
        const all = shows(definition, queryId);
        return wanted.every((fieldId) => all.has(fieldId));
      })?.queryId ?? null
  );
}

/** The fields of the company itself that a layout may print. */
export const companyPlaces = (
  definition: PaperDefinition,
): readonly {
  readonly fieldId: string;
  readonly label: string;
  readonly kind: string;
}[] => {
  const all = shows(definition, PAPER_COMPANY_QUERY);
  return definition.fields.flatMap((field) =>
    field.entity.targetId === PAPER_COMPANY_ENTITY &&
    all.has(field.fieldId) &&
    linkedFieldRefusal(definition, field) === null
      ? [
          {
            fieldId: String(field.fieldId),
            label: String(field.label),
            kind: String(field.fieldType.kind),
          },
        ]
      : [],
  );
};

/** Why this layout cannot stand, as far as rows of a report go, or null. */
export function rowPaperRefusal(
  definition: PaperDefinition,
  revision: DocumentTemplateRevision,
): string | null {
  const { layout } = revision;
  const rows = layout.filter(({ kind }) => kind === 'row');
  const company = layout.filter((block) => block.kind === 'company');
  if (!isRowPaper(revision))
    return rows.length || company.length
      ? 'The figures of a report and fields of the company stand only on a layout for a row of a report.'
      : null;
  if (rows.length !== 1)
    return `“${revision.label}” is for a row of a report, so it says once where the figures of the row stand.`;
  if (revision.identityFieldId !== null)
    return `“${revision.label}” is for a row of a report, which has no number at the top. Print the number as one of its fields.`;
  if (
    layout.some(({ kind }) =>
      ['table', 'linkedTable', 'worked', 'code'].includes(kind),
    )
  )
    return `“${revision.label}” is for a row of a report: its lines come from the report. Take the other tables, figures and codes off it.`;
  if (
    layout.some(
      (block) =>
        block.kind === 'field' &&
        block.via?.some(({ partner }) => partner !== undefined),
    )
  )
    return `“${revision.label}” prints a code of a partner. The rows of a report name no partner to take it from: leave that field out.`;
  if (rowPaperList(definition, revision) === null)
    return `“${revision.label}” prints a field that no list of these records shows, so many of them cannot be read at once. Leave that field out, or show it on the list.`;
  const offered = new Set(
    companyPlaces(definition).map(({ fieldId }) => fieldId),
  );
  const gone = company.find(({ fieldId }) => !offered.has(fieldId));
  return gone
    ? `“${gone.label}”: choose a field that the page of your company shows.`
    : null;
}

export interface RowPaperLayout {
  readonly templateId: string;
  readonly label: string;
  readonly entityId: string;
}
/** The layouts in use that are for a row of a report. */
export const rowPaperLayouts = (
  definition: unknown,
): readonly RowPaperLayout[] => {
  const { documentTemplateRevisions = [], documentTemplatePointers = [] } =
    definition as {
      readonly documentTemplateRevisions?: readonly DocumentTemplateRevision[];
      readonly documentTemplatePointers?: readonly {
        readonly activeRevisionId: string | null;
      }[];
    };
  const live = new Set(
    documentTemplatePointers.map((one) => one.activeRevisionId),
  );
  return documentTemplateRevisions
    .filter((one) => isRowPaper(one) && live.has(one.revisionId))
    .map(({ templateId, label, entityId }) => ({
      templateId,
      label,
      entityId,
    }));
};

/** The column whose records get a paper: the first of the list. */
export const paperColumn = (
  source: Pick<EngineSourceDeclaration, 'columns'>,
  { rows }: Pick<SourceReportChoices, 'rows'>,
) => {
  const first = rows.kind === 'by' ? rows.columns[0] : undefined;
  const column = source.columns.find((one) => one.columnId === first?.columnId);
  return column?.value.kind === 'record'
    ? { ...column, value: column.value }
    : undefined;
};

/** Why the chosen layout does not go with the report, or null. Asked of the
 * company's own design: what an engine offers is asked apart. */
export function rowPaperLayoutProblem(
  layouts: readonly RowPaperLayout[],
  { papers }: Pick<SourceReportChoices, 'papers'>,
  typeIds: readonly string[] | undefined,
): string | null {
  if (!papers) return null;
  const layout = layouts.find(({ templateId }) => templateId === papers.layout);
  if (!layout)
    return 'The layout this report makes papers by is not in use. Choose another one, or take “A paper for each row” off.';
  return typeIds && !typeIds.includes(layout.entityId)
    ? `“${layout.label}” is a layout for other records than the first column of this report names.`
    : null;
}
