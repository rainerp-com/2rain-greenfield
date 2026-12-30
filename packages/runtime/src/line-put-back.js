/** What was read is no longer so: the page reads it again and asks again. */
export const LINE_PUT_BACK_CHANGED = 'LINE_PUT_BACK_CHANGED';
/** The two operations that such a press runs beside the save, by the lines it
 * can be about; empty in a release where no company chose it. */
export function putBackOperations(catalog, definition) {
    if (definition.effect.kind !== 'updateRecordEffect' &&
        definition.effect.kind !== 'archiveRecordEffect')
        return null;
    const operations = (catalog.operations ?? []).filter((o) => o.lifecycle !== 'retired');
    for (const take of operations) {
        const stock = take.lineStock;
        if (stock?.host.lineEntity !== definition.effect.entity?.targetId ||
            stock?.host.linesFollow?.putBack !== true)
            continue;
        const post = operations.find((o) => o.operationId === stock.return.returnOperation);
        const block = post?.documentPosting;
        const prepare = operations.find((o) => {
            const effect = o.effect;
            const moves = effect?.moves;
            return (o.permissionId === take.permissionId &&
                effect?.kind === 'registeredCapabilityEffect' &&
                moves?.length === 1 &&
                moves[0].entityId === block?.header.entity);
        });
        if (post && prepare)
            return {
                prepare: String(prepare.operationId),
                post: String(post.operationId),
            };
    }
    return null;
}
