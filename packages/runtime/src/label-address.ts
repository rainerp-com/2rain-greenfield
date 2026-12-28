import type { LabelledThing, LabelPaper } from './document-gateway.js';

/** SCAN-1: where a paper with labels opens. A batch or a unit stands behind the
 * ID of its record: `<record>~<number>`. */
export function labelAddress(
  { surfaceId, templateId }: Pick<LabelPaper, 'surfaceId' | 'templateId'>,
  company: string | null,
  of: readonly LabelledThing[],
): string {
  const query = new URLSearchParams({ surface: surfaceId });
  for (const { recordId, trackingNumber } of of)
    query.append(
      'record',
      trackingNumber === null ? recordId : `${recordId}~${trackingNumber}`,
    );
  if (company) query.set('company', company);
  query.set('mode', 'labels');
  query.set('template', templateId);
  return `/documents?${query.toString()}`;
}
export function labelledThing(text: string): LabelledThing {
  const at = text.indexOf('~');
  return at < 0
    ? { recordId: text, trackingNumber: null }
    : { recordId: text.slice(0, at), trackingNumber: text.slice(at + 1) };
}
