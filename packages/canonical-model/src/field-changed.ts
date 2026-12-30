/**
 * PAY-FILE-1: "this field was changed in the last ... days", for any typed field
 * or link of any record type: of the record itself, or of the one record a link
 * of it leads to. The answer says who and when, never the value; so it is told
 * also to a person who may not read the field.
 *
 * It rests on the change documents alone and takes no lock, so it may stand on
 * the Issue of a document the books post as well (`STANDS_ON_ISSUE` of `move-condition.ts`).
 */
import { oneLinksOf } from './linked-record-facts.js';
import { active, recordGetOf, rows, target, type Json } from './record-fact.js';
import { isStartingValue } from './starting-value-schema.js';

/** A lower runtime would let the action go without a word. Provisional:
 * renumbered at merge. */
export const FIELD_CHANGED_OPERATION_READER = 316;

export interface ChangeableField {
  readonly fieldId: string;
  readonly label: string;
}
/** Where a field can be asked about: the record itself, or one behind a link. */
export interface ChangeablePlace {
  /** Absent: the record itself. */
  readonly relationId?: string;
  readonly entityId: string;
  /** What the link is called, "Supplier (Party)", or the type itself. */
  readonly label: string;
  readonly words: string;
  readonly nameFieldId?: string;
  readonly readQueryId: string;
  readonly permissionId: string;
  readonly fields: readonly ChangeableField[];
}

/** What a person types or chooses: what is worked out leaves no change. */
function typedOf(revision: unknown, entityId: string): ChangeableField[] {
  const workedOut = new Set([
    ...['derivedDecimals', 'derivedTotals', 'rollups'].flatMap((section) =>
      rows(revision, section).map((one) => String(one.fieldId)),
    ),
    // LOOKUP-KEEP-1: what was looked up is written by the server alone.
    ...rows(revision, 'resolvedValues')
      .filter(isStartingValue)
      .map((one) => String((one as Json).referenceValueFieldId)),
    // The figures of a document that its engine works out.
    ...rows(revision, 'openItems').flatMap((one) =>
      ['subtotalFieldId', 'totalFieldId', 'appliedFieldId', 'balanceFieldId']
        .filter((key) => one[key] !== one.amountFieldId)
        .map((key) => String(one[key])),
    ),
  ]);
  return [
    ...rows(revision, 'fields').flatMap((field) =>
      active(field) &&
      target(field.entity) === entityId &&
      !field.numbering &&
      !workedOut.has(String(field.fieldId))
        ? [{ fieldId: String(field.fieldId), label: String(field.label) }]
        : [],
    ),
    ...oneLinksOf(revision, entityId).map((link) => ({
      fieldId: link.relationId,
      label: link.words,
    })),
  ];
}

export function changeablePlacesOf(
  revision: unknown,
  entityId: string,
): ChangeablePlace[] {
  const place = (
    of: string,
    named: Pick<
      ChangeablePlace,
      'relationId' | 'label' | 'words' | 'nameFieldId'
    >,
  ): ChangeablePlace[] => {
    const get = recordGetOf(revision, of);
    const fields = typedOf(revision, of);
    return get && fields.length
      ? [
          {
            ...named,
            entityId: of,
            readQueryId: String(get.queryId),
            permissionId: target(get.permission),
            fields,
          },
        ]
      : [];
  };
  const own = rows(revision, 'entities').find(
    (one) => one.entityId === entityId,
  );
  if (!active(own)) return [];
  const label = String(own.label);
  return [
    ...place(entityId, { label, words: label }),
    ...oneLinksOf(revision, entityId).flatMap((link) =>
      place(link.targetEntityId, {
        relationId: link.relationId,
        label: link.label,
        words: link.words,
        ...(link.nameFieldId ? { nameFieldId: link.nameFieldId } : {}),
      }),
    ),
  ];
}

export const changeablePlace = (
  revision: unknown,
  entityId: string,
  relationId: string | undefined,
): ChangeablePlace | undefined =>
  changeablePlacesOf(revision, entityId).find(
    (one) => one.relationId === relationId,
  );

const conditionsOf = (transition: Json) =>
  rows(transition, 'conditions') as (Json & { readonly kind?: unknown })[];

/** Presence is decided from the declaration, never from a floor. */
export const declaresFieldChanged = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((one) =>
        conditionsOf(one).some(({ kind }) => kind === 'unchangedFor'),
      ),
  );

/** The act by which the books issue a document, by its transition: what
 * `issueOperations` of `move-approval.ts` says, read here without that module,
 * which the catalogue of facts is part of. */
export const issuesOf = (revision: unknown): ReadonlyMap<string, string> =>
  new Map(
    rows(revision, 'openItems').flatMap(({ issue }) => {
      const act = issue as
        { transitionId?: unknown; operationId?: unknown } | undefined;
      return act?.transitionId && act.operationId
        ? [[String(act.transitionId), String(act.operationId)] as const]
        : [];
    }),
  );

/** Why nothing can stand on the Issue of this type, or null: card payments
 * issue it in the database, where no condition is asked. */
export const issueWaitProblem = (
  revision: unknown,
  entityId: string,
): string | null =>
  rows(revision, 'cardCollections').some(
    (one) => one.receiptEntityId === entityId,
  )
    ? 'Card payments issue this document by themselves, so no rule can be asked first.'
    : null;
