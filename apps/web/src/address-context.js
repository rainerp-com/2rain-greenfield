import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { AddressProjectionSchema, } from '@north-star/canonical-model';
export const addressEditor = new AsyncLocalStorage();
export async function withAddressEditor(view, url, gateway, work) {
    if (!view.projections.connector || !gateway || addressEditor.getStore())
        return work();
    const projection = AddressProjectionSchema.parse(view.projections.connector.payload);
    const accounts = await gateway.installations(view).catch(() => []);
    const recordId = new URL(url, 'http://loopback.invalid').searchParams.get('record') ?? '';
    return addressEditor.run({ view, accounts, recordId, projection }, work);
}
const choices = new Map();
function scope(view, recordId, fieldId, company) {
    return JSON.stringify([
        view.principalId,
        view.tenantId,
        view.environmentId,
        view.release.releaseId,
        recordId,
        fieldId,
        company,
    ]);
}
export function offerPlaces(view, recordId, fieldId, account, session, rows, attribution) {
    const now = performance.now();
    const scopeKey = scope(view, recordId, fieldId, account.installationId);
    for (const [handle, entry] of choices)
        if (entry.expires <= now ||
            (entry.scope === scopeKey && entry.session === session))
            choices.delete(handle);
    return rows.map((r) => {
        while (choices.size >= 1024)
            choices.delete(choices.keys().next().value);
        const handle = randomUUID();
        choices.set(handle, {
            expires: now + 180000,
            scope: scopeKey,
            session,
            place: {
                namespace: attribution === 'Google Maps' ? 'google.places' : 'demo.places',
                id: r.placeId,
            },
        });
        return { label: r.label, handle };
    });
}
export function selectedPlace(key, session, fieldId, installationId) {
    const ctx = addressEditor.getStore(), entry = choices.get(key);
    if (!ctx ||
        !entry ||
        entry.expires <= performance.now() ||
        entry.session !== session ||
        entry.scope !== scope(ctx.view, ctx.recordId, fieldId, installationId))
        return undefined;
    return entry.place;
}
