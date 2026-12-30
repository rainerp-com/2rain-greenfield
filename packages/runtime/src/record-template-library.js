/**
 * Whether this release declares a template binding of any status for the
 * create operation. Creates the release never bound skip the template
 * receipt lookup; retired bindings keep it, so a retry of an applied create
 * re-checks current authority.
 */
export function declaresTemplateCreate(view, operationId) {
    const manifest = view.projections.surface.payload;
    return (manifest.surfaces?.some((s) => s.recordTemplateBinding?.body?.createOperationId === operationId) ?? false);
}
export function templateCreateSurface(view, operationId) {
    const manifest = view.projections.surface.payload;
    const matched = manifest.surfaces?.filter((s) => s.recordTemplateBinding?.status === 'active' &&
        s.recordTemplateBinding.body.createOperationId === operationId) ?? [];
    if (matched.length > 1)
        throw new Error('Ambiguous template binding on create.');
    const surface = matched[0];
    if (!surface)
        return undefined;
    if (!surface.documentEditor || !surface.recordTemplateBinding)
        throw new Error('Template editor is unavailable.');
    return {
        ...surface,
        documentEditor: surface.documentEditor,
        recordTemplateBinding: surface.recordTemplateBinding,
    };
}
