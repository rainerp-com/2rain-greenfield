import {
  outsideLinesPart,
  outsideRecordParts,
  outsideTypes,
  outsideViewsOf,
  placeOf,
  type OutsideLinesPart,
  type OutsideLinkedChoice,
  type OutsideRecordPart,
  type OutsideView,
} from './outside-view.js';
import { recordReadQuery } from './record-read-query.js';
import { companyListOf } from './step-deadline.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';

/** How the records that links name are read: whom each names by `queryId`, the
 * list of the records the links stand on, and those by the list beside each. */
export interface BoundOutsideLinks {
  readonly queryId: string;
  readonly lists: Readonly<Record<string, string>>;
}

/** A view with what a reader needs to answer it, resolved once. */
export interface BoundOutsideView extends OutsideView {
  readonly typeLabel: string;
  /** The read of one record: every value shown comes through it. */
  readonly queryId: string;
  /** The company's own list of the type; none for a type of all companies. */
  readonly listQueryId?: string;
  readonly stateFieldId?: string;
  /** Of `customer`: the kind of record they are, and what the link is called. */
  readonly customer?: {
    readonly typeId: string;
    readonly label: string;
    /** Their own read, which says whether they may be named. */
    readonly queryId?: string;
  };
  /** Its lines: what they are called, the list that gives them by their
   * record, and the number they are ordered by. */
  readonly lines?: {
    readonly label: string;
    readonly relationId: string;
    readonly queryId: string;
    readonly numberFieldId?: string;
    readonly parts: OutsideLinesPart['parts'];
    readonly links?: BoundOutsideLinks;
  };
  /** Only for a view that shows a field of a linked record. */
  readonly links?: BoundOutsideLinks;
  /** What each part is called, by its place (`placeOf`). */
  readonly labels: Readonly<Record<string, string>>;
}

const linksOf = (
  parts: readonly OutsideRecordPart[],
  linked: readonly OutsideLinkedChoice[],
  queryId: string | undefined,
): { readonly links?: BoundOutsideLinks } => {
  const shown = linked.filter(({ id }) =>
    parts.some((part) => placeOf(part) === id),
  );
  return queryId && shown.length > 0
    ? {
        links: {
          queryId,
          lists: Object.fromEntries(
            shown.map((one) => [one.relationId, one.queryId]),
          ),
        },
      }
    : {};
};

/** Only for a design `outsideViewProblem` has nothing against. */
export function bindOutsideViews(def: unknown): readonly BoundOutsideView[] {
  const types = new Map(outsideTypes(def).map((t) => [t.entityId, t]));
  return outsideViewsOf(def).map((one) => {
    const type = types.get(one.entityId)!;
    const get = recordReadQuery(def as object, one.entityId) as Row;
    const listQueryId = companyListOf(def, one.entityId);
    const machine = rows(def, 'stateMachines').find(
      (m) => active(m) && ref(m.entity) === one.entityId,
    );
    const { audience } = one;
    const owner =
      audience.kind === 'customer'
        ? type.owners.find((o) => o.id === audience.relationId)
        : undefined;
    const who =
      owner && (recordReadQuery(def as object, owner.typeId) as Row | null);
    const part = outsideLinesPart(one);
    const lines =
      part && type.lines.find((l) => l.relationId === part.relationId)!;
    return {
      ...one,
      typeLabel: type.label,
      queryId: String(get.queryId),
      ...(listQueryId && { listQueryId }),
      ...(one.stateIds && {
        stateFieldId: String(
          (machine?.stateField as Row | undefined)?.fieldId ??
            String(machine?.machineId).replace(':', ':derived_state_field.'),
        ),
      }),
      ...(owner && {
        customer: {
          typeId: owner.typeId,
          label: owner.label,
          ...(who && { queryId: String(who.queryId) }),
        },
      }),
      ...(lines && {
        lines: {
          label: lines.label,
          relationId: lines.relationId,
          queryId: lines.queryId,
          ...(lines.numberFieldId && { numberFieldId: lines.numberFieldId }),
          parts: part.parts,
          ...linksOf(part.parts, lines.linked, lines.queryId),
        },
      }),
      ...linksOf(outsideRecordParts(one), type.linked, type.linkQueryId),
      labels: Object.fromEntries(
        [...outsideRecordParts(one), ...(part?.parts ?? [])]
          .map(placeOf)
          .map((place) => [
            place,
            [
              ...type.fields,
              ...type.pictures,
              ...type.linked,
              ...(lines ? [...lines.fields, ...lines.linked] : []),
            ].find((f) => f.id === place)?.label ?? place,
          ]),
      ),
    };
  });
}
export const boundOutsideViews = (surfacePayload: unknown) =>
  outsideViewsOf(surfacePayload) as readonly BoundOutsideView[];
