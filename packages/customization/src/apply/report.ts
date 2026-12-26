/**
 * Customize patch application, report (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import { applyReportRevision, reportProblemWords } from '../report-revision.js';
import { applyMeasureRevision } from '../measure-revision.js';
import type { ReportCatalogSource } from '../../../canonical-model/src/declared-report.js';
import { catalogDefinition } from '../catalog-definition.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, refusal } from './shared.js';

/** The refusal as a sentence; `subject` keeps the ID an upgrade looks up. */
function inWords(authored: Json, problem: string): Outcome {
  let catalog = authored as unknown as ReportCatalogSource;
  try {
    catalog = catalogDefinition(authored);
  } catch {
    // The names of the written design are enough.
  }
  const words = reportProblemWords(catalog, problem);
  return {
    ...refusal('CUSTOMIZE_REPORT_CONFLICT', words),
    ...(words !== problem && { subject: problem }),
  };
}

export function addReportRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addReportRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  identityOnly: boolean,
): Outcome | null {
  if (
    previous.some(
      (p) =>
        p.kind === 'addReportRevision' && p.revisionId === patch.revisionId,
    )
  )
    return refusal(
      'CUSTOMIZE_REPORT_CONFLICT',
      'This report revision ID has already been used.',
    );
  const problem = applyReportRevision(
    authored as unknown as ReportCatalogSource & { surfaces: Json[] },
    patch,
    identityOnly,
    () => catalogDefinition(authored),
  );
  return problem ? inWords(authored, problem) : null;
}

export function addMeasureRevision(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'addMeasureRevision' }>,
  previous: readonly SingleCustomizationPatch[],
  identityOnly: boolean,
): Outcome | null {
  if (
    previous.some(
      (p) =>
        p.kind === 'addMeasureRevision' && p.revisionId === patch.revisionId,
    )
  )
    return refusal(
      'CUSTOMIZE_REPORT_CONFLICT',
      'This measure revision ID has already been used.',
    );
  const problem = applyMeasureRevision(
    authored as unknown as ReportCatalogSource & { surfaces: Json[] },
    patch,
    identityOnly,
    () => catalogDefinition(authored),
  );
  return problem ? inWords(authored, problem) : null;
}
