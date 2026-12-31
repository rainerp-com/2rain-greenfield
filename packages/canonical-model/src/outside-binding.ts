import {
  linesNaming,
  linksNaming,
  outsideLinesPart,
  outsideRecordParts,
  outsideTypes,
  outsideViewsOf,
  placeOf,
  totalsCountingAll,
  type OutsideLinesPart,
  type OutsideLinkedChoice,
  type OutsideRecordPart,
  type OutsideView,
} from './outside-view.js';
import {
  bindOutsideSeek,
  outsideComparing,
  type BoundOutsideSeek,
} from './outside-seek.js';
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
  /** Of a view for the customer, by link: whose the record it names must be.
   * `itself`: it is a customer, so it must be this one. Else by which links it
   * names a customer, each with the list that says whom. None for a type that
   * names no customer, as an item or a place. */
  readonly whose?: Readonly<
    Record<string, 'itself' | Readonly<Record<string, string | null>>>
  >;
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
    /** On a page for customers, of a kind that can name one: by which links, each
     * with the list that says whom, null where none can; `itself` where a line
     * is a customer. A line goes out if each is empty or names this one. */
    readonly whose?: Readonly<Record<string, string | null>>;
    /** Fields of this view that total the lines, those left out included. */
    readonly totals?: readonly string[];
    readonly links?: BoundOutsideLinks;
  };
  /** Only for a view that shows a field of a linked record. */
  readonly links?: BoundOutsideLinks;
  /** Only for a view that says how people look further in it. */
  readonly seek?: BoundOutsideSeek;
  /** What each part is called, by its place (`placeOf`). */
  readonly labels: Readonly<Record<string, string>>;
}

const linksOf = (
  parts: readonly OutsideRecordPart[],
  linked: readonly OutsideLinkedChoice[],
  queryId: string | undefined,
  whoseOf: (
    relationId: string,
  ) => NonNullable<BoundOutsideLinks['whose']>[string] | null,
): { readonly links?: BoundOutsideLinks } => {
  const shown = linked.filter(({ id }) =>
    parts.some((part) => placeOf(part) === id),
  );
  const whose = Object.fromEntries(
    shown.flatMap(({ relationId }) => {
      const one = whoseOf(relationId);
      return one ? [[relationId, one] as const] : [];
    }),
  );
  return queryId && shown.length > 0
    ? {
        links: {
          queryId,
          lists: Object.fromEntries(
            shown.map((one) => [one.relationId, one.queryId]),
          ),
          ...(Object.keys(whose).length > 0 && { whose }),
        },
      }
    : {};
};

/** Only for a design `outsideViewProblem` has nothing against. */
export function bindOutsideViews(def: unknown): readonly BoundOutsideView[] {
  const types = new Map(outsideTypes(def).map((t) => [t.entityId, t]));
  const comparing = outsideComparing(def);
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
    const whoseOf: Parameters<typeof linksOf>[3] = (relationId) => {
      if (!owner) return null;
      const to = ref(
        rows(def, 'relations').find((r) => r.relationId === relationId)
          ?.targetEntity,
      );
      if (to === owner.typeId) return 'itself';
      const by = linksNaming(def, to, owner.typeId);
      return Object.keys(by).length > 0 ? by : null;
    };
    const who =
      owner && (recordReadQuery(def as object, owner.typeId) as Row | null);
    const part = outsideLinesPart(one);
    const lines =
      part && type.lines.find((l) => l.relationId === part.relationId)!;
    const whose =
      lines && owner && linesNaming(def, lines.relationId, owner.typeId);
    const totals = lines
      ? totalsCountingAll(
          def,
          lines.relationId,
          whose,
          outsideRecordParts(one).flatMap((part) =>
            part.kind === 'field' ? [part.fieldId] : [],
          ),
        )
      : [];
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
          ...(whose && { whose }),
          ...(totals.length > 0 && { totals }),
          ...linksOf(part.parts, lines.linked, lines.queryId, whoseOf),
        },
      }),
      ...linksOf(
        outsideRecordParts(one),
        type.linked,
        type.linkQueryId,
        whoseOf,
      ),
      ...bindOutsideSeek(
        comparing,
        one,
        (id) => type.fields.find((f) => f.id === id)?.label ?? id,
      ),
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
