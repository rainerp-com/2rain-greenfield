import { slug } from './apply.js';
function split(entityId) {
    const [namespace, local] = entityId.split(':entity.');
    if (!namespace || !local)
        throw new Error('Choose a record type.');
    return [namespace, local];
}
export function addressFieldId(entityId, label) {
    const [namespace, local] = split(entityId);
    return `${namespace}:field.custom_${local}_${slug(label)}`;
}
export function addressFieldMember(entityId, label, required = false) {
    return {
        kind: 'addAddressField',
        schemaVersion: 'v6',
        entity: entityId,
        fieldId: addressFieldId(entityId, label.trim()),
        label: label.trim(),
        required,
    };
}
export function mapPlacementMember(fieldId, surfaceId, sectionId) {
    return {
        kind: 'addMapPlacement',
        schemaVersion: 'v6',
        placementId: fieldId.replace(':field.', ':placement.') + '_map',
        surfaceId,
        sectionId,
        fieldId,
    };
}
export function acceptedContentTypes(accepted) {
    return accepted === 'images'
        ? ['image/jpeg', 'image/png']
        : ['application/pdf', 'image/jpeg', 'image/png'];
}
export function uploadCategoryMember(entityId, fieldId, fieldLabel, name, maxCount, accepted) {
    const [namespace, entity] = split(entityId);
    return {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: `${namespace}:category.custom_${entity}_${slug(fieldLabel)}_${slug(name)}`,
        fieldId,
        entityId,
        label: name.trim(),
        maxCount,
        required: false,
        visibility: 'internal',
        retentionClass: 'northstar.documents:retention.manual',
        documentExpiryDate: null,
        maxBytes: 20 * 1024 * 1024,
        contentTypes: acceptedContentTypes(accepted),
    };
}
/** A files field and its categories: the field first, then each category. */
export function documentFieldMembers(entityId, label, options = {}) {
    const [namespace, entity] = split(entityId);
    const fieldLabel = label.trim();
    const maxCount = options.maxCount ?? 1;
    const fieldId = `${namespace}:field.custom_${entity}_${slug(fieldLabel)}`;
    const names = (options.categories ?? [])
        .map((name) => name.trim())
        .filter(Boolean);
    // A pictures-only field needs a category to say so: with none, the server
    // takes its default of PDF, JPG and PNG.
    const categories = (names.length === 0 && options.accepted === 'images' ? [fieldLabel] : names).map((name) => uploadCategoryMember(entityId, fieldId, fieldLabel, name, maxCount, options.accepted));
    return [
        {
            kind: 'addDocumentField',
            schemaVersion: 'northstar.document-field/v1',
            type: 'files',
            fieldId,
            entityId,
            label: fieldLabel,
            required: options.required ?? false,
            maxCount,
            allowedCategoryIds: categories.map(({ categoryId }) => categoryId),
        },
        ...categories,
    ];
}
