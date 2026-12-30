import { RecordTemplateContentSchema, } from '../../canonical-model/src/record-template-content.js';
import { trustedContextForRequestRuntimeView, } from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from './request-context.js';
export function templatePermissionBindings(surfaces) {
    return surfaces.flatMap((s) => {
        const binding = s.recordTemplateBinding;
        if (!binding)
            return [];
        return [
            ...['publish', 'assign', 'read', 'apply'].map((action) => ({
                action,
                permissionId: s.surfaceId.replace(':surface.', ':permission.template_' + action + '_'),
                resourceId: s.surfaceId,
            })),
            ...binding.body.columns
                .filter((c) => c.copyEligible)
                .map((c) => ({
                action: 'seed',
                permissionId: c.fieldId.replace(':field.', ':permission.template_seed_'),
                resourceId: c.fieldId,
            })),
            ...binding.body.columns
                .filter((c) => c.copyEligible)
                .map((c) => ({
                action: 'disclose',
                permissionId: c.fieldId.replace(':field.', ':permission.template_disclose_'),
                resourceId: c.fieldId,
            })),
        ];
    });
}
export class PostgresRecordTemplateLibrary {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    call(view, sql, params) {
        return withTrustedRequestTransaction(this.pool, trustedContextForRequestRuntimeView(view), async (client) => (await client.query(sql, params)).rows.map((r) => r.result));
    }
    async prepareCreate(view, form, requestKey, input) {
        return (await this.call(view, 'SELECT platform.review_record_template_create($1,$2,$3,$4,$5) AS result', [view.release.releaseId, view.pointer.fence, form, requestKey, input]))[0];
    }
    async application(view, target, parentId) {
        return ((await this.call(view, 'SELECT platform.record_template_application($1,$2,$3,$4,$5) AS result', [
            target.company,
            view.release.releaseId,
            view.pointer.fence,
            target.form,
            parentId,
        ]))[0] ?? null);
    }
    async requireAuthor(view, target) {
        await this.call(view, 'SELECT platform.record_template_author($1,$2,$3,$4) AS result', [target.company, view.release.releaseId, view.pointer.fence, target.form]);
    }
    async history(view, target, revisionId) {
        return this.call(view, 'SELECT platform.record_template_history($1,$2,$3,$4,$5) AS result', [
            target.company,
            view.release.releaseId,
            view.pointer.fence,
            target.form,
            revisionId ?? null,
        ]);
    }
    async review(view, target, templateId, predecessor, content) {
        return (await this.call(view, 'SELECT platform.review_record_template($1,$2,$3,$4,$5,$6,$7) AS result', [
            target.company,
            view.release.releaseId,
            view.pointer.fence,
            target.form,
            templateId,
            predecessor,
            RecordTemplateContentSchema.parse(content),
        ]))[0];
    }
    async publish(view, reviewId, digest) {
        return (await this.call(view, 'SELECT platform.publish_record_template($1,$2) AS result', [
            reviewId,
            digest,
        ]))[0];
    }
    async assignmentVersion(view, target, context) {
        return (await this.call(view, 'SELECT platform.record_template_assignment_version($1,$2,$3,$4,$5) AS result', [
            target.company,
            view.release.releaseId,
            view.pointer.fence,
            target.form,
            context,
        ]))[0];
    }
    async assign(view, target, ctx, version, revisionId) {
        return (await this.call(view, 'SELECT platform.assign_record_template($1,$2,$3,$4,$5,$6,$7) AS result', [
            target.company,
            view.release.releaseId,
            view.pointer.fence,
            target.form,
            ctx,
            version,
            revisionId,
        ]))[0];
    }
    async retire(view, templateId, number) {
        await this.call(view, 'SELECT platform.retire_record_template($1,$2,$3,$4) AS result', [view.release.releaseId, view.pointer.fence, templateId, number]);
    }
}
