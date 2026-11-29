/**
 * Customize patch application, record-template (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import {
  RecordTemplateBindingSchema,
  templateBindingDigest,
  templateBindingConflict,
  recordTemplateOffers,
  type TemplateSource,
  type RecordTemplateBinding,
} from '@north-star/canonical-model';
import type { BoardApplyProblem, BoardCheck } from '../board-revision.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { type Json, type Outcome, list, refusal } from './shared.js';

export function addRecordTemplateBindingRevision(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addRecordTemplateBindingRevision' }
  >,
  previous: readonly SingleCustomizationPatch[],
  board: { check: BoardCheck; problem?: BoardApplyProblem | undefined },
): Outcome | null {
  const source = authored as unknown as TemplateSource;
  const form = list(authored, 'surfaces').find(
    (s) => s.surfaceId === patch.body.formId,
  );
  const prior = form?.recordTemplateBinding as
    RecordTemplateBinding | undefined;
  const { kind, schemaVersion, ...definition } = patch;
  if (
    !form ||
    (prior?.revisionId ?? null) !== patch.predecessor ||
    patch.revisionId === patch.predecessor ||
    previous.some(
      (p) => p.kind === kind && p.revisionId === patch.revisionId,
    ) ||
    templateBindingDigest(patch.body) !== patch.resultDigest ||
    (patch.status === 'retired' &&
      (prior?.status !== 'active' ||
        prior.resultDigest !== patch.resultDigest)) ||
    new Set(patch.body.columns.map((c) => c.fieldId)).size !==
      patch.body.columns.length
  )
    return refusal(
      'CUSTOMIZE_RECORD_TEMPLATE_CONFLICT',
      'The record template predecessor, identity or choices changed.',
    );
  if (patch.status === 'active' && board.check !== 'identity') {
    const offer = recordTemplateOffers(source).find(
      (o) => o.frame.formId === patch.body.formId,
    );
    const conflict = templateBindingConflict(patch, offer);
    if (conflict) {
      const message =
        'The record template contract changed for ' + conflict.subject + '.';
      board.problem = { message, conflicts: [conflict] };
      return refusal('CUSTOMIZE_RECORD_TEMPLATE_CONFLICT', message);
    }
  }
  void schemaVersion;
  form.recordTemplateBinding = RecordTemplateBindingSchema.parse(definition);
  return null;
}
