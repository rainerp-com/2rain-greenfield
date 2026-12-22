// P2P-2: a chained progress cap and a reduce link, built with the same
// authoring blocks a customer uses. Generic on purpose (design read amendment
// 2): the same shape is a sales chain (order -> shipment / return / invoice /
// credit) and a fabricator's (request -> intake / return / mill bill / credit).
import { progressFixture } from './progress-quantity.js';
import type { Authored } from '../helpers/line-totals-fixture.js';

export type ChainNames = {
  source: string;
  receive: string;
  giveBack: string;
  bill: string;
  credit: string;
  reverse: string;
};

export const SALES_CHAIN: ChainNames = {
  source: 'Customer order',
  receive: 'Shipment',
  giveBack: 'Customer return',
  bill: 'Customer invoice',
  credit: 'Credit note',
  reverse: 'Shipment reversal',
};
export const FABRICATOR_CHAIN: ChainNames = {
  source: 'Material request',
  receive: 'Yard intake',
  giveBack: 'Yard return',
  bill: 'Mill bill',
  credit: 'Mill credit',
  reverse: 'Intake reversal',
};

const ns = 'northstar.app';
export const local = (label: string) =>
  'custom_' + label.toLowerCase().replaceAll(' ', '_');
const entity = (label: string) => ns + ':entity.' + local(label);

/**
 * Measures on the source line:
 *   received: cap = the line's stored quantity; the receive link consumes it
 *             and the reverse link (kind reduce) gives it back.
 *   returned: cap = net received (linkIds); the give-back link consumes it.
 *   billed:   cap = net received - net returned; the bill link consumes it and
 *             the credit link (kind reduce) gives it back.
 * A return is declared both ways: as a consuming link of its own measure
 * (give-back, netted through reduceLinkIds) and in design note 3.4's shape, a
 * reduce link on the received measure (reverse, netted with the receipts).
 */
export function progressChainFixture(names: ChainNames = SALES_CHAIN) {
  const authored = progressFixture(names.source, [
    names.receive,
    names.giveBack,
    names.bill,
    names.credit,
    names.reverse,
  ]);
  const sourceLine = entity(names.source) + '_lines';
  const linkId = (label: string) => ns + ':link.' + local(label);
  const measureId = (name: string) => ns + ':measure.' + name;
  const stored = authored.progressMeasures[0];
  const measures = {
    received: { ...stored, id: measureId('received') },
    returned: {
      ...stored,
      id: measureId('returned'),
      cap: { kind: 'link', linkIds: [linkId(names.receive)] },
    },
    billed: {
      ...stored,
      id: measureId('billed'),
      cap: {
        kind: 'link',
        linkIds: [linkId(names.receive)],
        reduceLinkIds: [linkId(names.giveBack)],
      },
    },
  };
  authored.progressMeasures = Object.values(measures);
  const target: Record<string, { measureId: string; kind?: 'reduce' }> = {
    [linkId(names.receive)]: { measureId: measures.received.id },
    [linkId(names.giveBack)]: { measureId: measures.returned.id },
    [linkId(names.bill)]: { measureId: measures.billed.id },
    [linkId(names.credit)]: { measureId: measures.billed.id, kind: 'reduce' },
    [linkId(names.reverse)]: {
      measureId: measures.received.id,
      kind: 'reduce',
    },
  };
  authored.progressLinks = authored.progressLinks.map((link: Authored) => ({
    ...link,
    ...target[link.id],
  }));
  // One staging reader per measure, each naming exactly its contributors.
  const template = authored.queries.find(
    (q: Authored) =>
      q.readModel?.capability.targetId ===
      'northstar.progress:capability.remaining',
  );
  authored.queries = authored.queries.filter((q: Authored) => q !== template);
  const contributors = {
    received: [names.receive, names.reverse],
    billed: [
      names.receive,
      names.reverse,
      names.giveBack,
      names.bill,
      names.credit,
    ],
  };
  for (const [name, labels] of Object.entries(contributors)) {
    const key = local(names.source) + '_' + name + '_remaining';
    const scopeId = ns + ':parameter.' + key + '_legal_entity_scope';
    const types = [
      entity(names.source),
      sourceLine,
      ...labels.flatMap((l) => [entity(l), entity(l) + '_lines']),
    ];
    authored.queries.push({
      ...structuredClone(template),
      queryId: ns + ':query.' + key,
      parameters: template.parameters.map((p: Authored) => ({
        ...p,
        parameterId: scopeId,
      })),
      legalEntityScope: {
        ...template.legalEntityScope,
        operand: { ...template.legalEntityScope.operand, parameterId: scopeId },
      },
      selections: template.selections.map((s: Authored, i: number) => ({
        ...s,
        selectionId: ns + ':selection.' + key + '_' + String(i),
      })),
      readModel: {
        ...structuredClone(template.readModel),
        binding: measureId(name),
        queries: Object.fromEntries(
          types.map((type) => [type, template.readModel.queries[type]]),
        ),
        resultFields: { progress: ns + ':field.' + key },
      },
    });
  }
  return authored;
}
