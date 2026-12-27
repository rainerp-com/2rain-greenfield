/**
 * RB-3a: what a report body depends on, as permissions the viewer must hold.
 *
 * One pure function, read by the gateway's one authorization function
 * (`SemanticQueryGateway.authorizeReportBody`) for every caller: a released
 * report today; a saved, ad hoc (AI), card or scheduled run later. Nothing here
 * grants anything: it names what must be granted, live, per request.
 *
 * The field set is derived from the body's choices (rows, pivot columns, filters,
 * measures) AND its stored operand list AND the registered columns, so a body
 * whose operand list omits a field used only by a pivot, filter or measure needs that
 * field's permission. For a compiled release the three sets are equal (the
 * resolver derives operands from the choices); a stored body is data and is not
 * trusted to be complete.
 */
import {
  REPORT_EXPORT_PERMISSION,
  effectiveMeasures,
  reportColumnPermission,
  reportQueryId,
  type RegisteredReport,
} from '../../canonical-model/src/declared-report.js';
import { reportColumnAxes } from '../../canonical-model/src/report-pivot.js';
import type { ReportDimension } from '@north-star/canonical-model';

type LinkDimension = Extract<ReportDimension, { kind: 'link' }>;
type FieldPath = { fieldId: string; via?: readonly string[] | undefined };

const VERSION = /^grouped-report\/v([1-9][0-9]{0,3})$/u;

/** Restricted link groups (a group-only link the viewer cannot read becomes
 * one Restricted group) arrived with v3 and hold for every later version. A
 * version this binary cannot read is not a report at all. */
export function restrictedLinksSupported(version: string): boolean {
  const n = VERSION.exec(version)?.[1];
  return n !== undefined && Number(n) >= 3;
}

const pathKey = (f: FieldPath) => (f.via?.join('>') ?? '') + '|' + f.fieldId;

function operatorFields(operator: unknown): FieldPath[] {
  if (!operator || typeof operator !== 'object') return [];
  const o = operator as { kind?: string; fieldId?: unknown; via?: unknown };
  if (o.kind === 'count' || typeof o.fieldId !== 'string') return [];
  return [
    {
      fieldId: o.fieldId,
      via: Array.isArray(o.via) ? (o.via as string[]) : undefined,
    },
  ];
}

/** Every field the body reads, by path: dimensions, filters, measures
 * (approved ones as resolved at compilation), stored operands and columns. */
export function reportBodyFields(report: RegisteredReport): FieldPath[] {
  const body = report.revision.body as {
    dimensions: readonly FieldPath[];
    filters: readonly FieldPath[];
    operands: readonly FieldPath[];
  };
  const all: FieldPath[] = [
    ...body.dimensions,
    ...reportColumnAxes(report.revision.body),
    ...body.filters,
    ...effectiveMeasures(report).flatMap((m) => operatorFields(m.operator)),
    ...body.operands,
    ...report.columns,
  ];
  const seen = new Map<string, FieldPath>();
  for (const f of all)
    if (!seen.has(pathKey(f)))
      seen.set(pathKey(f), {
        fieldId: f.fieldId,
        ...(f.via && { via: [...f.via] }),
      });
  return [...seen.values()].sort((a, b) => (pathKey(a) < pathKey(b) ? -1 : 1));
}

/** The list a report reads: its query, record type and read grant. */
export function reportCollection(report: RegisteredReport) {
  return report.revision.body.source;
}

/** REPORT-OPENS-1: the record type a figure opens: a line opens its paper. */
export function reportOpensEntity(report: RegisteredReport): string {
  return (
    (report.links ?? []).find((link) => link.required)?.entityId ??
    reportCollection(report).entityId
  );
}

/** A report run was asked for without its own grant (RB-3a fix round). */
export class ReportGrantMissingError extends Error {
  constructor(readonly queryId: string) {
    super(
      `RB-3a: report ${queryId} was authorized without its own grant; every caller passes one`,
    );
    this.name = 'ReportGrantMissingError';
  }
}

export interface ReportDependencies {
  /** Each must be ALLOWed, live, or the whole report is withheld. */
  readonly required: readonly string[];
  /** Per registered link, in order: the dimension it alone supplies when it
   * may be withheld as Restricted; undefined when the link is required. */
  readonly groupOnly: readonly (LinkDimension | undefined)[];
}

/**
 * The permissions one run of `report` needs. `queryPermission` is the
 * report's own grant and is REQUIRED: the released caller passes its report's
 * query grant; a later caller (saved, ad hoc, card, scheduled) passes its own.
 * There is no "no grant" entry: a missing or empty one is refused by name.
 * `listPermission` is the source list's read grant as registered in the pinned
 * query catalog.
 */
export function reportDependencies(
  report: RegisteredReport,
  options: {
    boundaryPermission: string;
    listPermission: string;
    queryPermission: string;
    exporting: boolean;
  },
): ReportDependencies {
  if (
    typeof options.queryPermission !== 'string' ||
    options.queryPermission.length === 0
  )
    throw new ReportGrantMissingError(report.queryId);
  const body = report.revision.body;
  const restricted = restrictedLinksSupported(body.version);
  const dimensions = body.dimensions as readonly (ReportDimension & {
    via?: readonly string[];
  })[];
  // A link that supplies anything but its own link dimension stays required.
  const otherPaths: readonly (readonly string[])[] = restricted
    ? [
        ...dimensions.filter((d) => d.kind !== 'link'),
        ...reportColumnAxes(body),
        ...(body.filters as readonly FieldPath[]),
        ...effectiveMeasures(report).map(
          (m) => m.operator as { via?: readonly string[] },
        ),
      ].flatMap((o) => ('via' in o && o.via ? [o.via] : []))
    : [];
  const linkDimensions = dimensions.filter(
    (d): d is LinkDimension & { via: readonly string[] } => d.kind === 'link',
  );
  const groupOnly = (report.links ?? []).map((link) =>
    restricted &&
    link.via.length === 1 &&
    !link.required &&
    !otherPaths.some((path) => path[0] === link.via[0])
      ? linkDimensions.find(
          (d) => d.via.length === 1 && d.via[0] === link.via[0],
        )
      : undefined,
  );
  const restrictedField = (f: FieldPath) =>
    groupOnly.some(
      (dimension) =>
        dimension &&
        f.via?.length === 1 &&
        f.via[0] === dimension.via?.[0] &&
        f.fieldId === dimension.fieldId,
    );
  const required = [
    options.boundaryPermission,
    options.listPermission,
    options.queryPermission,
    ...(report.links ?? []).flatMap((link, i) =>
      groupOnly[i]
        ? []
        : [
            link.readPermissionId,
            ...(link.booked ? [link.booked.permissionId] : []),
          ],
    ),
    // A narrowed approved measure withholds every report that binds it.
    ...(report.measures ?? []).flatMap((m) =>
      m.approved ? [reportQueryId(m.measureId)] : [],
    ),
    ...reportBodyFields(report).flatMap((f) =>
      restrictedField(f) ? [] : [reportColumnPermission(f.fieldId)],
    ),
    ...(options.exporting ? [REPORT_EXPORT_PERMISSION] : []),
  ];
  return Object.freeze({
    required: Object.freeze([...new Set(required)]),
    groupOnly: Object.freeze(groupOnly),
  });
}
