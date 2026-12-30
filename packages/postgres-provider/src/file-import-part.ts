/**
 * IMPORT-BOOKS-1: a page of rows as this release says it, with what the step
 * catalogue says today of the step it names. The release holds neither a word
 * nor an ask of the catalogue, so either may change under a published page: a
 * page that no longer says all its step needs is idle, and is not there.
 */
import {
  stepStands,
  type BoundFileImport,
} from '../../canonical-model/src/file-import.js';
import {
  pinnedRowStep,
  type RowStep,
} from '../../canonical-model/src/row-step.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';

export interface ServedFileImport extends Omit<
  BoundFileImport,
  'columns' | 'step'
> {
  readonly columns?: readonly {
    readonly column: string;
    readonly label: string;
    readonly month?: true;
  }[];
  readonly step?: RowStep;
}

/** The step of a type as this release and the catalogue have it now. */
export function rowStepNow(
  view: RequestRuntimeView,
  entityId: string,
  operationId: string,
  /** Which one, where the operation has several. */
  kind?: string,
): RowStep | undefined {
  const operations = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  return pinnedRowStep(
    operations as Parameters<typeof pinnedRowStep>[0],
    entityId,
    operationId,
    (fieldId) =>
      operations.some(
        ({ effect, lifecycle, inputContract }) =>
          effect.kind === 'createRecordEffect' &&
          lifecycle === 'active' &&
          effect.entity.targetId === entityId &&
          inputContract?.fields.some(
            (field) =>
              field.fieldId === fieldId && field.fieldKind === 'textFieldType',
          ),
      ),
    kind,
  );
}

export function servedFileImport(
  view: RequestRuntimeView,
  page: BoundFileImport | undefined,
): ServedFileImport | null {
  if (!page) return null;
  const { columns, step: chosen, ...rest } = page;
  const step =
    chosen && rowStepNow(view, page.entityId, chosen.operationId, chosen.kind);
  if (chosen && (!step || !stepStands(page, step))) return null;
  return {
    ...rest,
    ...(columns && {
      columns: columns.map(({ column, label, month }) => ({
        column,
        label:
          label ??
          step?.asks.find((ask) => ask.column === column)?.label ??
          column,
        ...(month && { month }),
      })),
    }),
    ...(step && { step }),
  };
}
