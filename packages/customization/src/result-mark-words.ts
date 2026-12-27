import { laterLinks } from '../../canonical-model/src/link-later.js';
import { resultMarkSources } from './apply/declare-result-mark.js';
import { relationLabels } from './relation-labels.js';

type Row = Readonly<Record<string, unknown>>;
const rows = (definition: object, key: string) =>
  ((definition as Row)[key] ?? []) as readonly Row[];

/** What gives each kind, as “paper: link”, in the order of the design. */
function givers(definition: object, dimensionId: string): string[] {
  const papers = resultMarkSources(definition as Record<string, unknown>)
    .filter((source) => source.given === dimensionId)
    .map((source) => source.label);
  const journals = rows(definition, 'operations').flatMap((operation) => {
    const binding = operation.documentPosting as Row | undefined;
    const own = ((binding?.dimensions ?? []) as readonly Row[]).find(
      (one) => one.dimensionId === dimensionId,
    );
    if (operation.lifecycle === 'retired' || !own) return [];
    const type = rows(definition, 'entities').find(
      (e) => e.entityId === (binding!.header as Row).entity,
    );
    return [
      `${String(type?.label)}: ${own.otherwise === undefined ? 'its own choice' : 'a choice on each line, else the one for all its lines'}`,
    ];
  });
  return [...papers, ...journals];
}

/**
 * SHOP-RESULT-1A: what the approver reads of “Result by...”: the kind, its
 * list, and everything new that gives it. Kinds from before it had a name keep
 * the words they had, which are none.
 */
export function resultMarkSentences(from: object, to: object): string[] {
  return rows(to, 'ledgerDimensions').flatMap((kind) => {
    if (kind.label === undefined) return [];
    const id = String(kind.dimensionId);
    const known = new Set(givers(from, id));
    const added = givers(to, id).filter((one) => !known.has(one));
    const person = personSentences(from, to, kind);
    if (added.length === 0) return person;
    const goods = resultMarkSources(to as Record<string, unknown>).some(
      (s) => s.scope === 'goods' && s.given === id && added.includes(s.label),
    );
    const list = rows(to, 'entities').find((e) => e.entityId === kind.entityId);
    return [
      `Income and costs are kept apart by “${String(kind.label)}”, one of ${String(list?.label)}. What says which one: ${added.join('; ')}. A line decides before its paper, and an amount without either stays not marked. Only income and cost carry it, never goods, machines, money or what is owed. Nothing booked already changes.`,
      `Who issues such a paper books it for the ${String(kind.label)} it names, also one this person may not see or that is archived; the review then says only that there is one. In a journal a person can choose only one they may read and that is in use.`,
      ...(goods
        ? [
            `Goods get their ${String(kind.label)} when they are sold, used, counted or scrapped: the line says it first, then its document, then the record they are taken for, then the place they lay at. It stays as it was that day: goods that come back, that waited for the books, a later cost and a job finished into stock keep it, also when the place belongs to another ${String(kind.label)} by then.`,
          ]
        : []),
      ...person,
    ];
  });
}

/** ONE-SHOP-ROLE-1: whose it is, and who thereby decides who reads what. */
function personSentences(from: object, to: object, kind: Row): string[] {
  const before = rows(from, 'ledgerDimensions').find(
    (one) => one.dimensionId === kind.dimensionId,
  )?.personLink;
  if (kind.personLink === undefined || kind.personLink === before) return [];
  const list = rows(to, 'entities').find((e) => e.entityId === kind.entityId);
  const label = String(kind.label);
  const link = relationLabels(to as Record<string, unknown>);
  return [
    `Access change: a ${label} belongs to the person its link “${link(String(kind.personLink))}” names${before === undefined ? '' : `, no longer to the one “${link(String(before))}” names`}. Somebody whose role may read the result of their own one only reads the income, the costs and the entries of the ${label} that names them, from the moment it does, and of no other. So whoever may change ${String(list?.label)} decides who reads which one. A person who may change that list themselves is shown none as their own, nor is a person whom two of them name. The link alone gives nobody a right.${laterLinks(to).some(({ relationId }) => relationId === kind.personLink) ? '' : ` Somebody can be named when a ${label} is made. To name or replace them on one that is saved already, choose “May be changed later” for this link too.`}`,
  ];
}
