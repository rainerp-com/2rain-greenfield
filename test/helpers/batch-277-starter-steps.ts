/**
 * BATCH-277: the ready-made company with every step taken (STARTER-2), and the
 * new choices of the other pieces beside it: a bill at another price, prices of
 * the lists, a link that starts by itself, the name behind a link on a paper,
 * and things asked for by kind. Drafts only, as the forms of Customize make them.
 */
import assert from 'node:assert/strict';

import { draftDocumentTemplate } from '../../packages/customization/src/document-template-draft.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import { JIG_STEPS } from './kind-count-steps.js';
import { CUSTOMER_FIELD } from './link-start-fixture.js';
import { paperTargets, via } from './paper-names-design.js';
import { company } from './starter-rounds.js';
import {
  entity,
  field,
  link,
  relation,
  set,
  type Step,
} from './three-in-one-setup.js';

export const SALES = 'custom_sales_orders';
export const BUYING = 'custom_purchase_orders';
export const SITES = 'custom_sites';
const price = (
  order: string,
  from: 'priceLists' | 'supplierPrices',
  whose: string,
) => ({
  kind: 'declareStartingValue',
  entity: entity(`${order}_lines`),
  fieldId: field(`${order}_lines_unit_price`),
  from: `${from} ${relation(`${order}_lines_product`)}`,
  quantityField: field(`${order}_lines_ordered`),
  whose: relation(`${order}_${whose}`),
  day: 'today',
});

/** Every round of the starter, as its page drafts it. */
export const wholeStarter = (): readonly Step[] => {
  const shop = company(DISTRIBUTION_STARTER);
  const rounds: Step[] = [];
  for (let open = shop.ticked(); open.length; open = shop.ticked()) {
    const drafted = shop.draft(
      open.map((step) => ({ step: step.id, ...step.names })),
    );
    assert.ok(!('refusal' in drafted), JSON.stringify(drafted));
    shop.put(drafted.change);
    rounds.push({
      name: `The ready-made company: ${open.map(({ id }) => id).join(', ')}`,
      draft: () => drafted.change,
    });
  }
  // Customers take a link once a field of the company's own is live on them.
  return [
    ...rounds,
    { name: 'A field of a customer', draft: () => CUSTOMER_FIELD },
  ];
};
export const NEW_CHOICES: readonly Step[] = [
  {
    name: 'A bill may say another price than the goods came in at',
    draft: () => ({
      kind: 'declareStockCosts',
      entity: entity('custom_supplier_bills'),
      billPrice: true,
    }),
  },
  {
    name: 'What is sold and bought starts from its own price',
    draft: () =>
      set([
        price(SALES, 'priceLists', 'customer'),
        price(BUYING, 'supplierPrices', 'supplier'),
      ]),
  },
  {
    name: 'Sites, and the usual one of a customer',
    draft: () =>
      set([
        // Customers are shared by every company, so their sites are too.
        {
          kind: 'addRecordType',
          label: 'Sites',
          companyOwnership: 'tenantShared',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        link(entity('party'), 'Usual site', entity(SITES), false),
        link(entity(SALES), 'Site', entity(SITES), false),
      ]),
  },
  {
    name: 'An order starts from the usual site of its customer',
    draft: () => ({
      kind: 'declareStartingValue',
      entity: entity(SALES),
      fieldId: relation(`${SALES}_site`),
      from: `${relation(`${SALES}_customer`)} ${relation('custom_party_usual_site')}`,
    }),
  },
  ...JIG_STEPS,
  {
    name: 'A paper that names the customer and the site',
    draft: (authored) =>
      draftDocumentTemplate(paperTargets(authored), {
        kind: 'addDocumentTemplateRevision',
        entity: entity(SALES),
        templateEdit: {
          label: 'Way bill',
          documentKind: 'workOrder',
          identityField: field(`${SALES}_name`),
          fields: [
            field(`${SALES}_name`),
            via(relation(`${SALES}_customer`), field('party_name')),
            via(relation(`${SALES}_site`), field(`${SITES}_name`)),
          ],
          format: { currency: 'CAD' },
        },
      }),
  },
];
