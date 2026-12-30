/**
 * READ-SCOPE-1: a person who sees only their own records of a type and may
 * add one. The form starts with themselves, and says before anything is saved
 * when the record would be gone from their sight.
 */
export async function ownStart(view, gateway, queryId, companies, labelOf) {
    const start = await gateway.previewOwnStart?.(view, queryId, companies);
    if (!start)
        return null;
    const links = start.relationIds.map((id) => `“${labelOf(id)}”`).join(' and ');
    return {
        ...start,
        sentence: start.recordId
            ? `Your role shows you only the records that name you as ${links}. If you name somebody else there, or nobody, you will not see this one any more once it is saved.`
            : `Your role shows you only the records that name you as ${links}, and your sign-in is linked to no person yet. You will not see this one once it is saved. Ask the owner to link your sign-in.`,
    };
}
