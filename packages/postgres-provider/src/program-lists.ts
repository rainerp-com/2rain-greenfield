/**
 * DOOR-1: which lists a company's program may ask, and what of each it is not
 * given. The process that answers and the page that tells a programmer about it
 * (`program-kit-read.ts`) ask this same file, so the page says what the door does.
 */
import { hiddenWith } from '../../canonical-model/src/role-reads.js';
import { workedOut } from '../../runtime/src/agreed-prices.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

export interface Design {
  readonly fields: readonly {
    readonly fieldId: string;
    readonly classification: string;
    readonly entity: { readonly targetId: string };
  }[];
}
/** What the last yes says of the fields: any that it did not tell waits. */
export interface FieldsSigned {
  readonly told: readonly string[];
  readonly named: readonly string[];
  readonly hidden: readonly string[];
  readonly shown: readonly string[];
  /** An act and one field or link of it, for each. */
  readonly does: readonly string[];
}
/** The fields of the design that the last yes does not cover, with everything
 * that would tell them. */
export function fieldsClosed(
  design: Design,
  signed: FieldsSigned,
  entityId: string,
  view: RequestRuntimeView,
): ReadonlySet<string> {
  const told = new Set(signed.told);
  const named = new Set(signed.named);
  const waits = design.fields.filter(
    ({ fieldId, classification }) =>
      !told.has(fieldId) ||
      ((classification === 'confidential' || classification === 'restricted') &&
        !named.has(fieldId)),
  );
  // The role may have widened after the yes. What the owner withheld
  // then still follows old lookups and copies, including through today's
  // figures. Withhold any possible target until its history has been read.
  const unread = (view.formerUnread ?? []).map(({ fieldId }) => fieldId);
  const earlier = view.formerStarts || view.formerCopies || unread.length;
  const waitingHere = waits.flatMap(({ fieldId, entity }) =>
    entity.targetId === entityId ? [fieldId] : [],
  );
  return new Set([
    ...waits.map(({ fieldId }) => fieldId),
    ...hiddenWith(
      design,
      [
        // The signed list spans every record type it covers.
        ...signed.hidden,
        ...unread,
        ...waitingHere,
      ],
      signed.shown,
      earlier && (signed.hidden.length || unread.length || waitingHere.length)
        ? workedOut(view, new Set(signed.shown))
        : [],
    ),
  ]);
}

/** The registered list, and the parameter that says of which company. */
export function listOf(
  view: Pick<RequestRuntimeView, 'projections'>,
  queryId: string,
) {
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly queryType: string;
      readonly lifecycle: string;
      readonly maximumResultCount: number;
      readonly sourceEntityId: string;
      readonly legalEntityScope?: {
        readonly operand: { readonly parameterId: string };
      };
    }[];
  };
  const found = queries.find((query) => query.queryId === queryId);
  return found?.queryType === 'list' && found.lifecycle === 'active'
    ? {
        entityId: found.sourceEntityId,
        maximumResultCount: found.maximumResultCount,
        companyParameter: found.legalEntityScope?.operand.parameterId ?? null,
      }
    : null;
}

/**
 * What the company's own lists over this query show and the door does not give:
 * what an engine works out (on hand, open amount, days booked), a total, a link,
 * the name of a record of another list.
 * By the words the company reads above the column. A list that no page shows
 * says the last word of the value's ID.
 */
export function columnsNotGiven(
  view: Pick<RequestRuntimeView, 'projections'>,
  queryId: string,
  records: readonly { readonly values: object }[],
  closed: ReadonlySet<string> = new Set(),
): string[] {
  const { queries } = view.projections.query.payload as unknown as {
    readonly queries: readonly {
      readonly queryId: string;
      readonly selections: readonly { readonly fieldId: string }[];
      readonly readModel?: {
        readonly resultFields: Readonly<Record<string, string>>;
      };
    }[];
  };
  const { surfaces } = view.projections.surface.payload as unknown as {
    readonly surfaces: readonly {
      readonly dataSourceQueryId?: string;
      readonly list?: {
        readonly columns: readonly {
          readonly field: string;
          readonly label: string;
          readonly relation?: boolean;
          readonly reference?: unknown;
        }[];
      };
    }[];
  };
  const query = queries.find((one) => one.queryId === queryId);
  const selected = query?.selections.map(({ fieldId }) => fieldId) ?? [];
  const given = new Set(
    [
      ...selected,
      ...records.flatMap(({ values }) => Object.keys(values)),
    ].filter((field) => !closed.has(field)),
  );
  const columns = surfaces.flatMap((surface) =>
    surface.dataSourceQueryId === queryId ? (surface.list?.columns ?? []) : [],
  );
  const shown = new Set(columns.map(({ field }) => field));
  return [
    ...new Set([
      ...columns
        .filter(({ field, relation }) => relation === true || !given.has(field))
        .map(({ label }) => label),
      // The page looks up the name in the other list; here it is an ID.
      ...columns
        .filter(
          ({ field, relation, reference }) =>
            reference !== undefined && relation !== true && given.has(field),
        )
        .map(({ label }) => `${label}: the name (the ID is given)`),
      ...[
        ...Object.values(query?.readModel?.resultFields ?? {}),
        ...selected.filter((field) => closed.has(field)),
      ]
        .filter((field) => !shown.has(field))
        .map((field) => field.slice(field.lastIndexOf('.') + 1)),
    ]),
  ].sort();
}
