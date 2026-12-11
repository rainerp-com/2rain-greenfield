/**
 * RB-3a: every report source a release offers, and every field it offers,
 * computed once per release content hash. An offer names what MAY be reported
 * (reportable, selected by the list, internal or public; never confidential)
 * and carries no grant: the viewer's own grants filter it on every run.
 */
import { reportOfferV2, type ReportOfferV2 } from './declared-report-v2.js';
import type { ReportCatalogSource } from './declared-report.js';

export interface ReleaseReportOffers {
  readonly offers: readonly ReportOfferV2[];
  /** Every offered field ID, at the grain or through a link, sorted. */
  readonly fieldIds: readonly string[];
}

const MEMO_LIMIT = 16;
const memo = new Map<string, ReleaseReportOffers>();

export function releaseReportOffers(
  definition: ReportCatalogSource,
  contentHash: string,
): ReleaseReportOffers {
  const held = memo.get(contentHash);
  if (held) return held;
  const offers = definition.surfaces.flatMap((s) => {
    const offer = reportOfferV2(definition, String(s.surfaceId));
    return offer ? [offer] : [];
  });
  const fieldIds = [
    ...new Set(
      offers.flatMap((o) => [
        ...o.fields.map((f) => String(f.operand.fieldId)),
        ...o.links.flatMap((l) =>
          l.fields.map((f) => String(f.operand.fieldId)),
        ),
      ]),
    ),
  ].sort();
  const result = Object.freeze({
    offers: Object.freeze(offers),
    fieldIds: Object.freeze(fieldIds),
  });
  if (memo.size >= MEMO_LIMIT) memo.delete(memo.keys().next().value!);
  memo.set(contentHash, result);
  return result;
}
