/**
 * BANK-MATCH-1: what a record of a company knows of the bank, for any type whose records book on
 * an account with statements: a payment, a journal, or a type a company made with a posting rule
 * of its own. It is KNOWN (an action can wait until the bank showed its money, `record-fact.ts`)
 * and it HAPPENED (a workflow can start when it did, `engine-facts.ts`). No type is named here:
 * it is read from what the design lets its records post. Migration 0429 is the ledger's half.
 */
import {
  registerEngineFactProvider,
  type EngineFactDeclaration,
} from './engine-facts.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import {
  active,
  recordGetOf,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

const BANK_MATCH = 'northstar.ledger:capability.bank_match';
/** Money in an account with statements, or on its way there by a deposit. */
const MONEY = new Set([
  'northstar.ledger:role.cash',
  'northstar.ledger:role.undeposited_funds',
]);

/** The types whose records can stand on an account with statements, where the design matches at
 * all: each belongs to one company, because every engine that posts asks for that. */
export function bankedTypes(revision: unknown): ReadonlySet<string> {
  const operations = rows(revision, 'operations').filter(active);
  const effectOf = (op: Json) => op.effect as Json | undefined;
  if (!operations.some((op) => target(effectOf(op)?.capability) === BANK_MATCH))
    return new Set();
  const found = new Set<string>();
  for (const op of operations) {
    const posting = op.documentPosting as Json | undefined;
    if (posting?.engine === JOURNAL_ENGINE)
      found.add(String((posting.header as Json | undefined)?.entity));
  }
  // A payment, or any other paper that says it is booked on such an account.
  for (const posting of rows(revision, 'openItemPostings')) {
    const roles = (posting.counterRole as Json | undefined)?.allowedRoleIds;
    if (Array.isArray(roles) && roles.some((one) => MONEY.has(String(one))))
      found.add(String(posting.openItemEntityId));
  }
  for (const rule of rows(revision, 'postingRules'))
    if (
      rule.retired !== true &&
      rows(rule, 'legs').some((leg) => MONEY.has(String(leg.roleId)))
    )
      found.add(String(rule.sourceTypeId));
  const live = new Set(
    rows(revision, 'entities')
      .filter(active)
      .map((one) => String(one.entityId)),
  );
  return new Set([...found].filter((one) => live.has(one)));
}

/** A link between a record and what books its money: from the one to the other, or back. */
export interface BankedLink {
  readonly relationId: string;
  /** The type that books. */
  readonly entityId: string;
  readonly label: string;
  /** Records of that type link here, and every one of them counts. */
  readonly here: boolean;
  /** The get of that type: who may read it is told of it. */
  readonly readQueryId: string;
}
/** What an action of this type can wait for. A record that posted takes no other action of its
 * own, so it is always another one that waits: the trip whose takings were banked. */
export function bankedLinksOf(
  revision: unknown,
  entityId: string,
): readonly BankedLink[] {
  const banked = bankedTypes(revision);
  // A record that all companies share would count the money of every one of them.
  const own = rows(revision, 'entities').find(
    (one) => one.entityId === entityId,
  );
  if (!banked.size || own?.companyOwnership !== 'entityOwned') return [];
  return rows(revision, 'relations').flatMap((relation) => {
    const [from, to] = [
      target(relation.sourceEntity),
      target(relation.targetEntity),
    ];
    const here = to === entityId;
    const of = here ? from : to;
    if (
      !active(relation) ||
      relation.cardinality !== 'manyToOne' ||
      from === to ||
      (!here && from !== entityId) ||
      !banked.has(of)
    )
      return [];
    const get = recordGetOf(revision, of);
    return get
      ? [
          {
            relationId: String(relation.relationId),
            entityId: of,
            label: String(
              rows(revision, 'entities').find((one) => one.entityId === of)
                ?.label ?? of,
            ),
            here,
            readQueryId: String(get.queryId),
          },
        ]
      : [];
  });
}

/** The stages of a type from which no action leads to a step that posts, of a type that books by
 * its own rules alone. A record cancelled for good after its rule turned it back stands in one:
 * nothing of it is in the books, and nothing ever will be. Null where nothing can be said. */
export function neverBooks(
  revision: unknown,
  entityId: string,
): { stateFieldId: string; stateIds: string[] } | null {
  // A payment or a journal has more ways into the books than the steps of a rule.
  if (
    rows(revision, 'openItemPostings').some(
      (one) => String(one.openItemEntityId) === entityId,
    ) ||
    rows(revision, 'operations').some(
      (op) =>
        String(
          ((op.documentPosting as Json | undefined)?.header as Json | undefined)
            ?.entity,
        ) === entityId,
    )
  )
    return null;
  const posts = rows(revision, 'postingRules')
    .filter((rule) => rule.retired !== true && rule.sourceTypeId === entityId)
    .map((rule) => rule.postStepId);
  const machine = rows(revision, 'stateMachines').find(
    (one) => active(one) && target(one.entity) === entityId,
  );
  const moves = rows(machine, 'transitions');
  const ways = new Set(
    moves
      .filter((one) => posts.includes(one.transitionId))
      .map((one) => target(one.fromState)),
  );
  if (!machine || !ways.size) return null;
  for (const stage of ways)
    for (const one of moves)
      if (target(one.toState) === stage) ways.add(target(one.fromState));
  const stateIds = rows(machine, 'states')
    .map((one) => String(one.stateId))
    .filter((one) => !ways.has(one));
  return stateIds.length
    ? { stateFieldId: stateFieldIdOf(machine), stateIds }
    : null;
}

// ---- That it happened ----

export const BANK_MATCHED_FACT = 'northstar.bank:fact.matched';
export const BANK_MATCHED_SUBJECT = 'northstar.bank:entity.entry';
export const BANK_MATCHED_VALUES = Object.freeze({
  not: 'northstar.bank:value.not_matched',
  matched: 'northstar.bank:value.matched',
});
/** One for each such type: its entry was shown by the bank whole, or is not any more. */
export const bankMatchedFacts = (
  revision: unknown,
): readonly EngineFactDeclaration[] =>
  [...bankedTypes(revision)].sort().map((ownerTypeId) => ({
    factId: BANK_MATCHED_FACT,
    subjectId: BANK_MATCHED_SUBJECT,
    ownerTypeId,
    values: [
      { valueId: BANK_MATCHED_VALUES.not, label: 'Not matched with the bank' },
      { valueId: BANK_MATCHED_VALUES.matched, label: 'Matched with the bank' },
    ],
    moves: [
      {
        from: BANK_MATCHED_VALUES.not,
        to: BANK_MATCHED_VALUES.matched,
        via: 'command' as const,
      },
      {
        from: BANK_MATCHED_VALUES.matched,
        to: BANK_MATCHED_VALUES.not,
        via: 'command' as const,
      },
    ],
  }));

registerEngineFactProvider({
  provider: 'northstar.bank',
  declarations: bankMatchedFacts,
});
