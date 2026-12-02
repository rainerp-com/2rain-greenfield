/**
 * Customize patch application, document (APPLY-SPLIT: moved verbatim from
 * apply.ts; apply.ts dispatches each member here).
 */
import type { SingleCustomizationPatch } from '../patch.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  namespaceOf,
  refusal,
  version,
} from './shared.js';

export function applyDocumentTemplate(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addDocumentTemplateRevision' | 'retireDocumentTemplate' }
  >,
): Outcome | null {
  const pointers = authored.documentTemplatePointers
    ? list(authored, 'documentTemplatePointers')
    : [];
  const revisions = authored.documentTemplateRevisions
    ? list(authored, 'documentTemplateRevisions')
    : [];
  const pointer = pointers.find(
    ({ templateId }) => templateId === patch.templateId,
  );
  if (
    pointer?.activeRevisionId === null ||
    (pointer?.activeRevisionId ?? null) !== patch.previousRevisionId
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose the current active template revision.',
    );
  }

  if (patch.kind === 'retireDocumentTemplate') {
    pointer!.activeRevisionId = null;
    return null;
  }

  const { templateId, revisionId } = patch;
  if (
    ![templateId, revisionId].every(
      (id) => isTenantId(id) && id.split(':')[0] === namespaceOf(authored),
    ) ||
    revisions.some((revision) => revision.revisionId === revisionId)
  ) {
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use unique stable tenant IDs for the template and revision.',
    );
  }
  authored.documentTemplateRevisions = [
    ...revisions,
    {
      schemaVersion: version,
      templateId,
      revisionId,
      entityId: patch.entityId,
      label: patch.label,
      documentKind: patch.documentKind,
      ...(patch.statementSource && { statementSource: patch.statementSource }),
      headerQueryId: patch.headerQueryId,
      identityFieldId: patch.identityFieldId,
      currencyFieldId: patch.currencyFieldId,
      format: patch.format,
      layout: patch.layout,
      pageNumbers: patch.pageNumbers,
    },
  ];
  authored.documentTemplatePointers = [
    ...pointers.filter((pointer) => pointer.templateId !== templateId),
    {
      schemaVersion: version,
      templateId,
      activeRevisionId: revisionId,
    },
  ];
  return null;
}

export function addDocumentDeclaration(
  authored: Json,
  patch: Extract<
    SingleCustomizationPatch,
    { kind: 'addDocumentField' | 'addUploadCategory' }
  >,
): Outcome | null {
  const { kind, ...declaration } = patch;
  const collection =
    kind === 'addDocumentField' ? 'documentFields' : 'documentCategories';
  const idKey = kind === 'addDocumentField' ? 'fieldId' : 'categoryId';
  if (
    !list(authored, 'entities').some(
      (entity) => entity.entityId === declaration.entityId,
    )
  )
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Choose an existing record type.',
    );
  const id = kind === 'addDocumentField' ? patch.fieldId : patch.categoryId;
  if (!isTenantId(id) || id.split(':')[0] !== namespaceOf(authored))
    return refusal(
      'CUSTOMIZE_TARGET_NOT_FOUND',
      'Use a stable tenant ID for this declaration.',
    );
  const declarations = authored[collection] ? list(authored, collection) : [];
  if (declarations.some((item) => item[idKey] === id))
    return refusal(
      'CUSTOMIZE_DUPLICATE_LABEL',
      'This document declaration already exists.',
    );
  authored[collection] = [
    ...declarations,
    { ...declaration, schemaVersion: version },
  ];
  return null;
}
