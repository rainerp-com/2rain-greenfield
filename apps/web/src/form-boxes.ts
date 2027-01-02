/**
 * STAR-1: the boxes of one record form, as what its save asks is held against
 * them (`form-musts.ts`): what each control is called, what stands in it, and
 * what cannot be met here at all. By the kind of the box alone.
 */
import { MENU_MOST } from '../../../packages/canonical-model/src/ask-list.js';
import {
  askSomebody,
  boxMarks,
  formAsksOf,
  formNeeds,
  type BoxMarks,
  type FormBoxes,
  type FormNeed,
} from './form-musts.js';
import type { SurfaceComponentContext } from './component-registry.js';
import {
  formFieldIds,
  type CompiledSurfaceDefinition,
  type CompiledSurfaceOperationBinding,
} from './surface-contract.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';

const textOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : // A moment, an address: of such a one a check asks only whether it is there.
        value
        ? 'filled in'
        : '';

export interface RecordFormAsks {
  readonly marks: (id: string) => BoxMarks;
  /** One of its boxes may become a must, and none has to be one now. */
  readonly legend: (marked: boolean) => string;
  /** What is missing outside the form, said above it. */
  readonly needs: (
    labelOf: (id: string) => string,
    pageOf: (entityId: string) => FormNeed['link'],
  ) => string;
}

export function recordFormAsks(
  context: SurfaceComponentContext,
  operation: CompiledSurfaceOperationBinding,
  record: SemanticRecordDto | null,
): RecordFormAsks {
  const { surface, view } = context;
  const contract = formAsksOf(view, operation.operationId);
  const validation =
    context.feedback && 'validation' in context.feedback
      ? context.feedback.validation
      : null;
  const { beside, tickPress } = surface;
  const layout = surface.layouts?.find(
    ({ body }) => body.mode === (record ? 'edit' : 'create'),
  )?.body;
  const placed = layout?.sections.flatMap((one) =>
    one.fields.map(({ id }) => id),
  );
  const shown = new Set<string>(placed ?? formFieldIds(surface).map(String));
  const inputs = new Map(
    (operation.inputFields ?? []).map((one) => [one.fieldId, one]),
  );
  const pickers = new Map(
    context.relationPickers?.status === 'ready' && !record
      ? context.relationPickers.pickers
          .filter(
            ({ relationId }) =>
              (!placed || shown.has(relationId)) &&
              (!beside || beside.relationIds.has(relationId)),
          )
          .map((one) => [one.relationId, one])
      : [],
  );
  const fields = new Map(
    (surface.fields ?? []).map((one) => [one.fieldId, one]),
  );
  const withheld = new Set(surface.withheldFieldIds ?? []);
  const boxes: FormBoxes = {
    // An address is several boxes: nobody reads one answer there.
    nameOf: (id) =>
      pickers.has(id)
        ? `relation:${id}`
        : inputs.has(id) &&
            shown.has(id) &&
            !withheld.has(id) &&
            inputs.get(id)!.kind !== 'addressFieldType' &&
            (!beside || beside.fieldIds.has(id))
          ? `value:${id}`
          : undefined,
    valueOf: (id) =>
      textOf(
        pickers.has(id)
          ? (validation?.proposedRelations?.[id] ?? pickers.get(id)!.startsAs)
          : validation && Object.hasOwn(validation.proposedValues, id)
            ? validation.proposedValues[id]
            : (record?.values[id] ?? beside?.starts[id]),
      ),
    wordsOf: (id, answer) => {
      const field = fields.get(id);
      return field?.kind === 'enumFieldType' && field.options.length > MENU_MOST
        ? field.options
            .filter(({ optionId }) => optionId === answer)
            .map(({ label }) => label)
        : [];
    },
    // What came back was sent: the one who checks it has spoken already.
    kept: record !== null && !validation,
  };
  let may = false;
  return {
    marks: (id) => {
      const marks = boxMarks(contract, id, boxes);
      may ||= marks.may;
      return marks;
    },
    legend: (marked) =>
      marked || !may
        ? ''
        : '<p class="form-legend" data-form-required-legend="asks" hidden>* Required</p>',
    needs: (labelOf, pageOf) =>
      tickPress
        ? ''
        : formNeeds([
            ...(contract?.elsewhere ?? []).map(({ says, cure, page }) => ({
              says: `${says} ${cure}`,
              ...(page?.startsWith('/') && {
                link: { href: page, label: 'Open that page' },
              }),
            })),
            ...[...pickers.values()].flatMap((one) => {
              const says = contract?.choices.get(one.relationId);
              const link = one.takes ? pageOf(one.takes) : undefined;
              return says && one.required && !one.options.length
                ? [{ says, ...(link && { link }) }]
                : [];
            }),
            // Only for a new record: a saved one keeps what nobody shows.
            ...(record
              ? []
              : [...withheld]
                  .filter(
                    (id) =>
                      inputs.get(id)?.required === true ||
                      contract?.boxes
                        .get(id)
                        ?.must.some(({ when }) =>
                          when.some((all) => !all.length),
                        ) === true,
                  )
                  .map((id) => ({ says: askSomebody(labelOf(id)) }))),
          ]),
  };
}

/** The form on which a record of a type is made, to link to. */
export const createFormOf = (
  surfaces: readonly CompiledSurfaceDefinition[],
  entityOf: (surface: CompiledSurfaceDefinition) => string | null | undefined,
  entityId: string,
): CompiledSurfaceDefinition | undefined =>
  surfaces.find(
    (one) => one.surfaceRole === 'form' && entityOf(one) === entityId,
  );
