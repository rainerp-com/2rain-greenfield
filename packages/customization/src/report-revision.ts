import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  ReportRevisionSchema,
  ReportChoicesSchema,
  SURFACE_SLOTS,
  canonicalizeAndHash,
  type MeasureRevision,
  type ReportChoices,
  type ReportRevision,
} from '@north-star/canonical-model';
import {
  resolveAnyReportChoices,
  reportDigest,
  reportBindingProblem,
  sourceReportHost,
  type ReportCatalogSource,
} from '../../canonical-model/src/declared-report.js';
import {
  reportOfferV2,
  type ReportOfferV2,
} from '../../canonical-model/src/declared-report-v2.js';
import {
  boundSourceReport,
  SOURCE_REPORT_VERSION,
  SourceReportChoicesSchema,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import {
  engineSourceIndex,
  type EngineSourceIndex,
} from '../../canonical-model/src/engine-sources.js';
import { resolveSourceReport } from '../../canonical-model/src/source-report-body.js';
import {
  rowPaperLayouts,
  type RowPaperLayout,
} from '../../canonical-model/src/row-papers.js';
import {
  isRaisedFrom,
  raisedFromEntity,
} from '../../canonical-model/src/report-papers.js';

/** R5: the member version names the body vocabulary it carries. */
export const AddReportRevisionSchema = ReportRevisionSchema.extend({
  kind: z.literal('addReportRevision'),
  schemaVersion: z.literal('v6'),
  version: z.enum([
    'report-revision/v1',
    'report-revision/v2',
    'report-revision/v3',
    'report-revision/v4',
    'report-revision/v5',
  ]),
  label: z.string().trim().min(1).max(240),
  status: z.enum(['active', 'retired']),
});
export type ReportPatch = z.infer<typeof AddReportRevisionSchema>;
export interface ReportTarget extends ReportOfferV2 {
  reports: { revision: ReportRevision; label: string; lifecycle: string }[];
  /** Named measures on this source, trial or approved, current revision. */
  namedMeasures: {
    revision: MeasureRevision;
    label: string;
    lifecycle: string;
  }[];
}
const reportsBeside = (def: ReportCatalogSource, listSurfaceId: string) =>
  def.surfaces.flatMap((row) => {
    const revision = row.report as ReportRevision | undefined;
    return revision?.body.source.listSurfaceId === listSurfaceId
      ? [
          {
            revision,
            label: String(row.label),
            lifecycle: String(row.lifecycle ?? 'active'),
          },
        ]
      : [];
  });
export function reportTargets(def: ReportCatalogSource): ReportTarget[] {
  return def.surfaces.flatMap((s) => {
    const offer = reportOfferV2(def, String(s.surfaceId));
    if (!offer) return [];
    const on = (body: { source: { listSurfaceId: string } }) =>
      body.source.listSurfaceId === s.surfaceId;
    return [
      {
        ...offer,
        reports: reportsBeside(def, String(s.surfaceId)).filter(
          (r) => r.revision.body.version !== SOURCE_REPORT_VERSION,
        ),
        namedMeasures: def.surfaces.flatMap((row) => {
          const revision = row.measure as MeasureRevision | undefined;
          return revision && on(revision.body)
            ? [
                {
                  revision,
                  label: String(row.label),
                  lifecycle: String(row.lifecycle ?? 'active'),
                },
              ]
            : [];
        }),
      },
    ];
  });
}
/** Both visual authoring and the AI tool bind a proposal to current source contracts. */
export const ReportDraftSchema = z.strictObject({
  listSurfaceId: z.string(),
  label: z.string().trim().min(1).max(240),
  status: z.enum(['active', 'retired']),
  reportId: z.string().optional(),
  choices: ReportChoicesSchema.optional(),
  /** Instead of the choices: a report over what an engine lists. */
  engine: SourceReportChoicesSchema.optional(),
});
export function draftReport(
  target: ReportTarget,
  label: string,
  choices: ReportChoices | undefined,
  reportId?: string,
  status: ReportPatch['status'] = 'active',
): ReportPatch {
  const previous = target.reports.find((r) => r.revision.reportId === reportId);
  if (
    (reportId && (!previous || previous.lifecycle === 'retired')) ||
    (!previous && status === 'retired')
  )
    throw new Error('This report revision is unavailable.');
  const body =
    status === 'retired'
      ? previous!.revision.body
      : choices
        ? resolveAnyReportChoices(target, choices)
        : previous?.revision.body;
  if (!body || typeof body === 'string')
    throw new Error(
      body ? offeredWords(target, body) : 'Choose what the report shows.',
    );
  return nextRevision(target, previous?.revision, label, status, body);
}
function nextRevision(
  { source }: Pick<ReportTarget, 'source'>,
  previous: ReportRevision | undefined,
  label: string,
  status: ReportPatch['status'],
  body: ReportRevision['body'],
): ReportPatch {
  return AddReportRevisionSchema.parse({
    kind: 'addReportRevision',
    schemaVersion: 'v6',
    version: revisionVersion(body),
    reportId:
      previous?.reportId ??
      source.entityId.split(':')[0] + ':report.custom_' + randomUUID(),
    label,
    status,
    revisionId: randomUUID(),
    predecessorDigest: previous ? predecessorOf(previous) : null,
    contractDigest: reportDigest(body),
    body,
  });
}

/** BOOKS-REPORT-1: a list a report over an engine's source can stand beside. */
export type SourceReportHost = Pick<
  ReportTarget,
  'source' | 'label' | 'reports'
>;
export interface SourceReportTargets {
  /** Every source by name; one is worked out when it is chosen. */
  readonly sources: EngineSourceIndex;
  readonly hosts: readonly SourceReportHost[];
  /** YEAR-SLIPS-1: the layouts a report can make a paper for each row by. */
  readonly layouts: readonly RowPaperLayout[];
}
/** Worked out when a form or the assistant asks, not at every change. */
export function sourceReportTargets(
  def: ReportCatalogSource,
): SourceReportTargets {
  let hosts: readonly SourceReportHost[] | undefined;
  return {
    sources: engineSourceIndex(def),
    layouts: rowPaperLayouts(def),
    get hosts() {
      return (hosts ??= def.surfaces.flatMap((s) => {
        const source = sourceReportHost(def, String(s.surfaceId));
        return source
          ? [
              {
                source,
                label: String(s.label),
                reports: reportsBeside(def, String(s.surfaceId)).filter(
                  (r) => r.revision.body.version === SOURCE_REPORT_VERSION,
                ),
              },
            ]
          : [];
      }));
    },
  };
}
export function draftSourceReport(
  { sources, hosts, layouts }: SourceReportTargets,
  listSurfaceId: string,
  label: string,
  choices: SourceReportChoices | undefined,
  reportId?: string,
  status: ReportPatch['status'] = 'active',
): ReportPatch {
  const host = hosts.find((h) => h.source.listSurfaceId === listSurfaceId);
  const previous = host?.reports.find(
    (r) => r.revision.reportId === reportId && r.lifecycle !== 'retired',
  )?.revision;
  if (!host || (reportId && !previous) || (!previous && status === 'retired'))
    throw new Error('This report revision is unavailable.');
  const source = choices && sources.of(choices.sourceId);
  const theirs = choices?.beside && sources.of(choices.beside.sourceId);
  const body =
    status === 'retired'
      ? previous!.body
      : choices
        ? resolveSourceReport(
            sources,
            host.source,
            source ? boundSourceReport(source, choices, theirs) : choices,
            layouts,
          )
        : previous?.body;
  if (!body || typeof body === 'string')
    throw new Error(body || 'Choose what the report shows.');
  return nextRevision(host, previous, label, status, body);
}
/** The resolver's answer to an author, with the names the form shows. */
export function offeredWords(
  target: Pick<ReportTarget, 'fields' | 'links' | 'measures'>,
  problem: string,
): string {
  // A path of IDs, alone or before a sentence about it, read one ID at a time.
  let end = 0;
  const parts = problem.split(' › ');
  for (const [index, part] of parts.entries()) {
    const id = /^[a-z][a-z0-9.]*:[a-z][a-z0-9._-]*(?= |$)/u.exec(part)?.[0];
    if (!id) break;
    end += id.length;
    if (id !== part || index === parts.length - 1) break;
    end += ' › '.length;
  }
  const path = problem.slice(0, end);
  const rest = problem.slice(end);
  if (!path || /[\n\r\u2028\u2029]/u.test(rest)) return problem;
  const field = [
    ...target.fields,
    ...target.links.flatMap((l) => l.fields),
  ].find(
    ({ operand: { via, fieldId } }) =>
      [...(via ?? []), fieldId].join(' › ') === path,
  );
  const name =
    field?.label ??
    target.links.find((l) => l.link.via.join(' › ') === path)?.label ??
    target.measures.find((m) => m.measureId === path)?.label;
  if (rest) return `“${name ?? 'This field'}”${rest}`;
  return name
    ? `“${name}” cannot be used here the way it was chosen. Choose another use of it, or leave it out.`
    : 'A chosen field is not offered on this list. Open the form again and choose one that is.';
}
function revisionVersion(body: ReportRevision['body']): ReportPatch['version'] {
  if (body.version === SOURCE_REPORT_VERSION) return 'report-revision/v5';
  if (body.version === 'grouped-report/v4') return 'report-revision/v4';
  if (body.version === 'grouped-report/v3') return 'report-revision/v3';
  return body.version === 'grouped-report/v2'
    ? 'report-revision/v2'
    : 'report-revision/v1';
}

export function predecessorOf(r: {
  revisionId: string;
  contractDigest: string;
  reportId?: string;
  measureId?: string;
}) {
  // A rename produces a different revision even when every operand stays the same.
  return canonicalizeAndHash(
    r.measureId
      ? {
          measureId: r.measureId,
          revisionId: r.revisionId,
          contractDigest: r.contractDigest,
        }
      : {
          reportId: r.reportId,
          revisionId: r.revisionId,
          contractDigest: r.contractDigest,
        },
  ).contentHash;
}
export function reportSurfaceId(id: string) {
  return id.replace(':report.custom_', ':surface.custom_report_');
}
type Def = ReportCatalogSource & { surfaces: Record<string, unknown>[] };

/**
 * REPORT-OPENS-1: the design as it is written lacks what the compiler adds,
 * such as the field State; the offers read the finished one. What the written
 * design refuses is asked of the finished one before the author is.
 */
export function savedBindingProblem(
  def: Def,
  finished: () => ReportCatalogSource,
  problem: (def: ReportCatalogSource) => string | null,
): string | null {
  // Still by ID: an upgrade asks what the ID names on its new base.
  const written = problem(def);
  if (!written) return null;
  let catalog: ReportCatalogSource;
  try {
    catalog = finished();
  } catch {
    return written;
  }
  return problem(catalog);
}

/** A refusal of the binder, which names fields by their IDs, as a sentence. */
export function reportProblemWords(
  def: ReportCatalogSource,
  problem: string,
): string {
  const ids = problem.split(' › ');
  if (!ids.every((id) => /^[a-z][a-z0-9.]*:[a-z][a-z0-9._-]*$/u.test(id)))
    return problem;
  const entity = (id: unknown) =>
    def.entities.find((e) => e.entityId === id)?.label;
  const target = (ref: unknown) =>
    (ref as { targetId?: string } | undefined)?.targetId;
  const names = ids.map((id) => {
    if (isRaisedFrom(id))
      return 'Raised from ' + String(entity(raisedFromEntity(id)) ?? 'record');
    const label =
      def.fields.find((f) => f.fieldId === id)?.label ??
      def.relations?.find((r) => r.relationId === id)?.label ??
      def.surfaces.find(
        (s) =>
          s.surfaceId === id ||
          (s.measure as { measureId?: string } | undefined)?.measureId === id,
      )?.label ??
      entity(id);
    return label === undefined ? null : String(label);
  });
  if (def.queries.some((q) => q.queryId === ids[0]) || names.includes(null)) {
    const list = def.surfaces.find((s) => target(s.dataSource) === ids[0]);
    return `The list this report reads${list ? `, “${String(list.label)}”,` : ''} no longer offers what the report uses. Open the report again and choose what it still offers.`;
  }
  return `“${names.join(' › ')}” cannot be used here the way it was chosen: the list no longer shows it to reports, or it is another kind of field. Choose it again, or leave it out.`;
}
/** The contextual List a report or measure page lives on, beside its source. */
export function declaredListSurface(
  def: Def,
  owner: Record<string, unknown>,
  surfaceId: string,
  label: string,
  lifecycle: string,
  listSurfaceId: string,
  member: Record<string, unknown>,
) {
  const content = (owner.slots as { content: unknown }[])[0]?.content;
  if (!content) return null;
  return {
    kind: 'surfaceDefinition',
    schemaVersion: 'v6',
    archetype: 'list',
    surfaceId,
    lifecycle,
    label,
    module: owner.module,
    dataSource: owner.dataSource,
    workspace: {
      membership: 'contextual',
      // A line collection is itself contextual: its page sits beside the
      // workspace List that owns that collection.
      ownerSurfaceId:
        (owner.workspace as { membership?: string; ownerSurfaceId?: string })
          ?.membership === 'contextual'
          ? (owner.workspace as { ownerSurfaceId: string }).ownerSurfaceId
          : listSurfaceId,
      ...((owner.workspace as { entry?: unknown })?.entry
        ? {
            entry: (owner.workspace as { entry: unknown }).entry,
          }
        : {}),
    },
    slots: SURFACE_SLOTS.list.map((slot, i) => ({
      kind: 'surfaceSlot',
      schemaVersion: 'v6',
      slot,
      orderKey: (i + 1) * 10,
      slotId:
        surfaceId.replace(':surface.', ':slot.') + '_' + slot.toLowerCase(),
      content,
    })),
    statusRoles: [],
    ...member,
  };
}
export function applyReportRevision(
  def: Def,
  patch: ReportPatch,
  identityOnly: boolean,
  finished: () => ReportCatalogSource = () => def,
): string | null {
  const namespace = patch.body.source.entityId.split(':')[0]!;
  if (!patch.reportId.startsWith(namespace + ':report.custom_'))
    return patch.reportId;
  // R5: the member version names the body vocabulary it carries.
  if (
    patch.version !== revisionVersion(patch.body) ||
    (patch.body.dimensions.length === 0 &&
      patch.body.version !== SOURCE_REPORT_VERSION)
  )
    return patch.reportId;
  const surfaceId = reportSurfaceId(patch.reportId);
  const current = def.surfaces.find((s) => s.surfaceId === surfaceId);
  const prior = current?.report as ReportRevision | undefined;
  if (current && (!prior || current.lifecycle === 'retired'))
    return patch.reportId;
  if (
    (prior ? predecessorOf(prior) : null) !== patch.predecessorDigest ||
    (prior &&
      prior.body.source.listSurfaceId !== patch.body.source.listSurfaceId)
  )
    return patch.reportId;
  if (
    patch.status === 'retired' &&
    (!prior || prior.contractDigest !== patch.contractDigest)
  )
    return patch.reportId;
  if (reportDigest(patch.body) !== patch.contractDigest) return patch.reportId;
  if (patch.status === 'active' && !identityOnly) {
    const invalid = savedBindingProblem(def, finished, (source) =>
      reportBindingProblem(source, patch.body),
    );
    if (invalid) return invalid;
  }
  const owner =
    def.surfaces.find((s) => s.surfaceId === patch.body.source.listSurfaceId) ??
    current;
  if (!owner) return patch.body.source.listSurfaceId;
  const { reportId, revisionId, contractDigest, predecessorDigest, body } =
    patch;
  const surface = declaredListSurface(
    def,
    owner,
    surfaceId,
    patch.label,
    patch.status,
    body.source.listSurfaceId,
    {
      report: { reportId, revisionId, contractDigest, predecessorDigest, body },
    },
  );
  if (!surface) return patch.body.source.listSurfaceId;
  if (current) def.surfaces[def.surfaces.indexOf(current)] = surface;
  else def.surfaces.push(surface);
  return null;
}
/** Revisions a later revision of the same report or measure supersedes. */
export function supersededReports(
  chain: readonly { kind: string; patches?: readonly unknown[] }[],
) {
  const latest = new Map<string, string>();
  const superseded = new Set<string>();
  for (const change of chain)
    for (const item of (change.kind === 'changeSet'
      ? change.patches!
      : [change]) as {
      kind: string;
      reportId?: string;
      measureId?: string;
      revisionId: string;
    }[]) {
      if (
        item.kind !== 'addReportRevision' &&
        item.kind !== 'addMeasureRevision'
      )
        continue;
      const id = item.reportId ?? item.measureId!;
      const previous = latest.get(id);
      if (previous) superseded.add(previous);
      latest.set(id, item.revisionId);
    }
  return superseded;
}
