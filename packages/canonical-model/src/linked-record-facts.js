/**
 * SMALL-GAPS-275: two facts about what a record links to.
 *
 * - `linkedActive`: the record this one links to is still there: not archived
 *   and not merged into another one. Where the owner names a line of it and the
 *   answers that line must have (a customer whose Customer role is Active), it
 *   has such a line too;
 * - `linksAgree`: over two links the record comes to the same record: what the
 *   Machine of this Job names as its Customer is the Customer of this Job.
 *   `saves`: also asked whenever a record is saved with one of the two links
 *   new or changed, by whichever writer.
 *
 * Which links are compared is the owner's own choice; nothing is taken from a
 * link's name or from the type it leads to. A record without the first or the
 * second link of its own has nothing to compare and passes.
 */
import { sourceTitleFieldId } from './due-again-title.js';
import { active, lineAnswersOf, recordGetOf, rows, target, } from './record-fact.js';
/** A lower runtime would refuse the catalog as unknown, or let a save through.
 * Provisional: renumbered at merge. */
export const LINKED_RECORD_OPERATION_READER = 243;
const owned = (revision, entityId) => rows(revision, 'entities').find((e) => e.entityId === entityId)
    ?.companyOwnership === 'entityOwned';
export function oneLinksOf(revision, entityId) {
    return rows(revision, 'relations').flatMap((relation) => {
        const targetEntityId = target(relation.targetEntity);
        if (!active(relation) ||
            relation.cardinality !== 'manyToOne' ||
            relation.ownership === 'parentScopedChild' ||
            target(relation.sourceEntity) !== entityId ||
            // A shared record cannot name one that belongs to a company.
            (owned(revision, targetEntityId) && !owned(revision, entityId)))
            return [];
        const entity = rows(revision, 'entities').find((e) => e.entityId === targetEntityId);
        const get = recordGetOf(revision, targetEntityId);
        if (!active(entity) || !get)
            return [];
        const relationId = String(relation.relationId);
        const own = `${entityId.split(':entity.')[1] ?? ''}_`;
        const local = (relationId.split(':relation.')[1] ?? relationId)
            .replace(own, '')
            .replaceAll('_', ' ');
        const words = local.charAt(0).toUpperCase() + local.slice(1);
        const name = sourceTitleFieldId(rows(revision, 'fields'), targetEntityId);
        return [
            {
                relationId,
                targetEntityId,
                words,
                ...(name ? { nameFieldId: name } : {}),
                lines: lineAnswersOf(revision, targetEntityId),
                label: words.toLowerCase() === String(entity.label).toLowerCase()
                    ? words
                    : `${words} (${String(entity.label)})`,
                readQueryId: String(get.queryId),
            },
        ];
    });
}
export const agreeKey = (one) => [one.through.relationId, one.theirs.relationId, one.own.relationId].join('|');
export function agreeingLinksOf(revision, entityId) {
    const links = oneLinksOf(revision, entityId);
    return links.flatMap((through) => oneLinksOf(revision, through.targetEntityId).flatMap((theirs) => links.flatMap((own) => own.relationId !== through.relationId &&
        own.targetEntityId === theirs.targetEntityId
        ? [{ through, theirs, own }]
        : [])));
}
/** Presence is decided from the declaration, never from a floor. */
export const declaresLinkedRecordFacts = (revision) => rows(revision, 'stateMachines').some((machine) => active(machine) &&
    rows(machine, 'transitions').some((t) => rows(t, 'conditions').some((c) => ['linkedActive', 'linksAgree'].includes(String(c.kind)))));
