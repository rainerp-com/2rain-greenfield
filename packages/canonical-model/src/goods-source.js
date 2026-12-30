const postingOf = (design, operationId) => design.operations.find((one) => one.operationId === operationId)
    ?.documentPosting;
/** Which record type a link of a design starts from. */
export const linkSource = (relations) => (relationId) => relations.find((one) => one.relationId === relationId)?.sourceEntity
    .targetId;
export function goodsSourceOf(design, steps, moving) {
    const block = postingOf(design, moving.operationId);
    const lines = block?.lines;
    if (!block || !lines)
        return null;
    let linesRelationId = lines.relation;
    const partOf = (relationId) => relationId === undefined
        ? null
        : {
            relationId,
            on: design.sourceOf(relationId) === design.sourceOf(linesRelationId)
                ? 'line'
                : 'header',
        };
    // Goods that go back name the line they came in on, and nothing else.
    let original = lines.originalLine;
    let item = original ? null : partOf(block.roles?.item);
    let place = original ? null : partOf(block.roles?.location);
    let quantity = lines.quantity ?? block.roles?.quantity;
    let at = steps.find(({ stepId }) => stepId === moving.madeBy);
    for (let hops = 0; at && hops <= steps.length; hops += 1) {
        const maker = at;
        const target = design.documentGenerations?.find(({ operationId }) => operationId === maker.operationId)?.target;
        const copied = target?.lines;
        if (target?.kind !== 'create' ||
            !copied?.fromRelationId ||
            copied.toRelationId !== linesRelationId)
            return null;
        linesRelationId = copied.fromRelationId;
        const back = (part) => part &&
            partOf((part.on === 'line' ? copied.map : target.header)?.find(({ to }) => to === part.relationId)?.from);
        if (original !== undefined) {
            if (copied.backLinkRelationId === original) {
                // Its source is the very line the goods came in on.
                const sent = block.sendBackOperation
                    ? postingOf(design, block.sendBackOperation)
                    : block;
                const arrival = postingOf(design, sent?.receiveOperation);
                if (arrival?.lines?.relation !== linesRelationId)
                    return null;
                item = partOf(arrival.roles?.item);
                place = partOf(arrival.roles?.location);
                original = undefined;
            }
            else
                original = copied.map?.find(({ to }) => to === original)?.from;
            if (original === undefined && !item)
                return null;
        }
        else {
            item = back(item);
            place = back(place);
        }
        quantity = copied.map?.find(({ to }) => to === quantity)?.from;
        if (maker.madeBy === undefined)
            return item && place
                ? {
                    makerStepId: maker.stepId,
                    linesRelationId,
                    item,
                    place,
                    ...(quantity ? { quantityFieldId: quantity } : {}),
                }
                : null;
        at = steps.find(({ stepId }) => stepId === maker.madeBy);
    }
    return null;
}
