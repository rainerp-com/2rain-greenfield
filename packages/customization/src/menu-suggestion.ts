import {
  arrangedMenu,
  linkedEntries,
  groupNameKey,
  settingsGroup,
  type MenuGroup,
  type MenuPlaces,
} from '../../canonical-model/src/own-menu.js';
import { unplacedThings } from '../../canonical-model/src/placed-things.js';
import { active, rows, target } from '../../canonical-model/src/record-fact.js';

import { isTenantId } from './apply/shared.js';

/**
 * ARRANGE-MENU-1: "Suggest a menu". A filled-in form and nothing more: a person
 * changes it and sends it as any other. It is worked out from what the engines
 * do with a type, never from what the type is called:
 *
 * - what books something for a time comes first, with what it books;
 * - money the company is owed with lines of its own is selling, money it owes
 *   is buying, and money without lines (a payment) is paying;
 * - a paper that only takes money back (a credit note, a refund, a deposit
 *   given back) is used now and then;
 * - goods that come in from outside, and go back there, are buying;
 * - a type that such a type needs, or that makes one, goes with it;
 * - what is used now and then stands last, with the set-up; but whom the
 *   company's own papers name, its customers, stands with the day's work;
 * - the rest of our own ready-made lists stand after the company's work;
 * - a type whose records only stand under another one has no link;
 * - everything else stays where the design has it.
 */
type Work = 'books' | 'sells' | 'buys' | 'pays';
/** The words for what an engine does, and the order they stand in. */
const WORK: Readonly<
  Record<Work, { readonly label: string; readonly icon: string }>
> = {
  books: { label: 'Bookings', icon: 'truck' },
  sells: { label: 'Sales', icon: 'invoice' },
  buys: { label: 'Buying', icon: 'cart' },
  pays: { label: 'Payments', icon: 'calculator' },
};
const SETS_UP = 'More';
const THE_REST = 'Other';
const WITH_WHOM = { label: 'Contacts', icon: 'users' } as const;
const FROM_OUTSIDE = ['receive', 'sendBack', 'takeBack'];

type Row = Readonly<Record<string, unknown>>;
type Edge = readonly [needs: string, needed: string];

function typeFacts(def: unknown, listed: ReadonlySet<string>) {
  const typeOf = new Map(
    rows(def, 'queries').map((one) => [
      one.queryId,
      String(target(one.sourceEntity)),
    ]),
  );
  const operations = rows(def, 'operations').filter(active);
  const worksOn = (operation: Row) =>
    typeOf.get(target(operation.readBack)) ?? '';
  const made = new Set(
    operations
      .filter(
        ({ effect }) =>
          (effect as Row | undefined)?.kind === 'createRecordEffect',
      )
      .map(worksOn),
  );
  const work = new Map<string, Work>();
  const seldom = new Set<string>();
  for (const operation of operations)
    if (
      FROM_OUTSIDE.includes(
        String((operation.documentPosting as Row | undefined)?.effect),
      )
    )
      work.set(worksOn(operation), 'buys');
  const whom = new Set<string>();
  for (const item of rows(def, 'openItems')) {
    const entityId = String(item.entityId);
    work.set(
      entityId,
      !item.lines ? 'pays' : item.direction === 'receivable' ? 'sells' : 'buys',
    );
    // Lines on the side of a payment, or a payment on the side of a bill: it
    // gives back.
    const settles = (item.side === 'credit') === (item.lines !== undefined);
    if (settles) seldom.add(entityId);
    const party = rows(def, 'relations').find(
      ({ relationId }) => relationId === item.counterpartyRelationId,
    )?.targetEntity;
    if (party) whom.add(String(target(party)));
  }
  const links = rows(def, 'relations').filter(active);
  const under = new Set<string>();
  const edges: Edge[] = [];
  for (const link of links) {
    const [from, to] = [link.sourceEntity, link.targetEntity].map((one) =>
      String(target(one)),
    ) as [string, string];
    if (from === to || !listed.has(to)) continue;
    const needed = link.required === true || link.presence === 'required';
    // Its records are lines of the other's, or nobody makes one by itself.
    if (link.ownership === 'parentScopedChild' || (needed && !made.has(from)))
      under.add(from);
    else if (needed) edges.push([from, to]);
  }
  for (const one of rows(def, 'documentGenerations')) {
    const into = one.target as Row | undefined;
    const makes = into?.documentEntityId ?? into?.entityId;
    if (typeof makes === 'string' && makes !== one.sourceEntityId)
      edges.push([makes, String(one.sourceEntityId)]);
  }
  for (const operation of operations) {
    const booking = operation.booking as Row | undefined;
    if (booking?.operation !== 'hold') continue;
    const { ownerEntity: owner, resourceEntity: booked } = booking;
    if (typeof owner !== 'string' || typeof booked !== 'string') continue;
    work.set(owner, 'books');
    // A kind of product is for every trade: it stays where products stand.
    if (!isTenantId(booked)) continue;
    if (!work.has(booked)) work.set(booked, 'books');
    edges.push([booked, owner]);
  }
  return { work, under, edges, seldom, whom };
}

/** What a type goes with: what needs it first, then what it needs. Where they
 * do not agree nobody guesses. */
function spread(
  work: Map<string, Work>,
  edges: readonly Edge[],
  open: ReadonlySet<string>,
): void {
  for (let moved = true; moved;) {
    moved = false;
    for (const way of [
      ([needs, needed]: Edge) => [needed, needs] as const,
      ([needs, needed]: Edge) => [needs, needed] as const,
    ]) {
      const found = new Map<string, Set<Work>>();
      for (const [type, beside] of edges.map(way)) {
        const does = work.get(beside);
        if (!open.has(type) || work.has(type) || !does || does === 'pays')
          continue;
        found.set(type, (found.get(type) ?? new Set()).add(does));
      }
      for (const [type, all] of found)
        // What is ready-made serves every trade: no booking takes it along.
        if (all.size === 1 && (isTenantId(type) || !all.has('books'))) {
          work.set(type, [...all][0]!);
          moved = true;
        }
      if (moved) break;
    }
  }
}

/** How many steps come before it: what is ordered or moved, then its paper of
 * money. */
function steps(
  edges: readonly Edge[],
  papers: ReadonlySet<string>,
): (type: string) => number {
  const known = new Map<string, number>();
  const count = (type: string): number => {
    const before = known.get(type);
    if (before !== undefined) return before;
    // A ring counts from where it was met.
    known.set(type, 0);
    const deep = Math.max(
      0,
      ...edges
        .filter(([needs]) => needs === type)
        .map(([, needed]) => count(needed) + 1),
    );
    known.set(type, deep);
    return deep;
  };
  return (type) => count(type) + (papers.has(type) ? edges.length + 1 : 0);
}

export function suggestedMenu(
  def: Row,
  unplaced: ReadonlySet<string> = unplacedThings(def),
): MenuPlaces {
  const { ownMenu: _own, ...design } = def;
  void _own;
  const now = arrangedMenu(design, unplaced);
  const settings = settingsGroup(design);
  const entries = [...now.entries.values()];
  const daily = entries.filter(({ occasional }) => !occasional);
  const { work, under, edges, seldom, whom } = typeFacts(
    design,
    new Set(entries.flatMap(({ entityId }) => entityId ?? [])),
  );
  const dayTypes = new Set(daily.flatMap(({ entityId }) => entityId ?? []));
  const among = edges.filter((edge) =>
    edge.every((type) => dayTypes.has(type)),
  );
  spread(work, among, dayTypes);
  const papers = rows(design, 'openItems').map(({ entityId }) =>
    String(entityId),
  );
  const depth = steps(among, new Set(papers));

  const noLink = [...now.noLink];
  const groups = new Map<string, MenuGroup & { entries: string[] }>();
  const into = (group: Omit<MenuGroup, 'entries'>, entry: string) => {
    // A group of the design with that very name is that group.
    const found =
      groups.get(group.groupId) ??
      [...groups.values()].find(
        ({ label }) => groupNameKey(label) === groupNameKey(group.label),
      );
    if (found) found.entries.push(entry);
    else groups.set(group.groupId, { ...group, entries: [entry] });
  };
  const linked = linkedEntries(now).filter((id) => !now.top.includes(id));
  const left = (id: string) => {
    const { entityId } = now.entries.get(id)!;
    return (
      entityId !== undefined &&
      under.has(entityId) &&
      now.stays.get(id) === undefined &&
      !now.toCustomize.includes(id)
    );
  };
  noLink.push(...linked.filter(left));
  const stands = linked.filter((id) => !left(id));
  const named = (id: string) => whom.has(now.entries.get(id)!.entityId ?? '');
  const later = (id: string) => {
    const { entityId, occasional } = now.entries.get(id)!;
    return (occasional && !named(id)) || seldom.has(entityId ?? '');
  };
  const doing = (id: string) =>
    later(id) ? undefined : work.get(now.entries.get(id)!.entityId ?? '');
  const namespace = settings.slice(0, settings.indexOf(':'));
  for (const does of ['books', 'sells', 'buys', 'pays'] as const)
    for (const id of stands
      .filter((one) => doing(one) === does)
      .sort(
        (a, b) =>
          depth(now.entries.get(a)!.entityId!) -
          depth(now.entries.get(b)!.entityId!),
      ))
      into({ groupId: `${namespace}:menu.${does}`, ...WORK[does] }, id);
  const rest = stands.filter((id) => doing(id) === undefined);
  for (const id of rest.filter(named))
    into({ groupId: `${namespace}:menu.whom`, ...WITH_WHOM }, id);
  // What the company made for itself stands before what came with the rest.
  const came = (id: string) =>
    isTenantId(now.entries.get(id)!.entityId ?? '') ? 0 : 1;
  for (const id of rest
    .filter((one) => !named(one) && !later(one))
    .sort((a, b) => came(a) - came(b))) {
    const { entries: _entries, ...group } = now.groups.find((one) =>
      one.entries.includes(id),
    )!;
    void _entries;
    into(came(id) ? group : { ...group, label: THE_REST }, id);
  }
  for (const id of rest.filter((one) => !named(one) && later(one)))
    into({ groupId: settings, label: SETS_UP, icon: 'settings' }, id);
  return { top: now.top, groups: [...groups.values()], noLink };
}
