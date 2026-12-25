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
import {
  active,
  lineAnswersOf,
  recordGetOf,
  rows,
  target,
  type Json,
  type LineAnswers,
} from './record-fact.js';

/** A lower runtime would refuse the catalog as unknown, or let a save through.
 * Provisional: renumbered at merge. */
export const LINKED_RECORD_OPERATION_READER = 240;

/** One link from a record to one other record that people can read. */
export interface OneLink {
  readonly relationId: string;
  readonly targetEntityId: string;
  /** The link's own words, "Machine", and with its record type where that is
   * called otherwise: "Customer (Party)". */
  readonly words: string;
  readonly label: string;
  /** The text a record of that type is known by. */
  readonly nameFieldId?: string;
  /** Its line tables whose lines carry a choice. */
  readonly lines: readonly LineAnswers[];
  readonly readQueryId: string;
}
const owned = (revision: unknown, entityId: string) =>
  rows(revision, 'entities').find((e) => e.entityId === entityId)
    ?.companyOwnership === 'entityOwned';

export function oneLinksOf(revision: unknown, entityId: string): OneLink[] {
  return rows(revision, 'relations').flatMap((relation) => {
    const targetEntityId = target(relation.targetEntity);
    if (
      !active(relation) ||
      relation.cardinality !== 'manyToOne' ||
      relation.ownership === 'parentScopedChild' ||
      target(relation.sourceEntity) !== entityId ||
      // A shared record cannot name one that belongs to a company.
      (owned(revision, targetEntityId) && !owned(revision, entityId))
    )
      return [];
    const entity = rows(revision, 'entities').find(
      (e) => e.entityId === targetEntityId,
    );
    const get = recordGetOf(revision, targetEntityId);
    if (!active(entity) || !get) return [];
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
        label:
          words.toLowerCase() === String(entity.label).toLowerCase()
            ? words
            : `${words} (${String(entity.label)})`,
        readQueryId: String(get.queryId),
      },
    ];
  });
}

/** Two ways from a record to one record type: over a linked record, and by a
 * link of its own. */
export interface AgreeingLinks {
  readonly through: OneLink;
  readonly theirs: OneLink;
  readonly own: OneLink;
}
export const agreeKey = (one: AgreeingLinks) =>
  [one.through.relationId, one.theirs.relationId, one.own.relationId].join('|');

export function agreeingLinksOf(
  revision: unknown,
  entityId: string,
): AgreeingLinks[] {
  const links = oneLinksOf(revision, entityId);
  return links.flatMap((through) =>
    oneLinksOf(revision, through.targetEntityId).flatMap((theirs) =>
      links.flatMap((own) =>
        own.relationId !== through.relationId &&
        own.targetEntityId === theirs.targetEntityId
          ? [{ through, theirs, own }]
          : [],
      ),
    ),
  );
}

/** Presence is decided from the declaration, never from a floor. */
export const declaresLinkedRecordFacts = (revision: unknown): boolean =>
  rows(revision, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      rows(machine, 'transitions').some((t) =>
        rows(t, 'conditions').some((c: Json) =>
          ['linkedActive', 'linksAgree'].includes(String(c.kind)),
        ),
      ),
  );
