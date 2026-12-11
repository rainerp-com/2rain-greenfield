/**
 * The item page (INVENTORY-PARITY): the item's own facts -- with its reorder
 * levels, preferred location and standard costs (REPLENISHMENT), its
 * inventory policy and reorder rule (CATALOG-EXTRAS) -- then its stock at
 * each location and its latest movements, and the other numbers it is known
 * by. An item is shared by every company; its stock and movements belong to
 * one. Each of them holds the item as plain text, with no declared relation
 * to it, so each dataset is scoped by that field (`fieldScope`) and read in
 * the company the page's entry chose. Its aliases are its own children
 * (CATALOG-EXTRAS): added and removed here through Catalog's governed alias
 * operations, never edited in place.
 */
export function itemStockWorkspace(namespace: string): Record<string, unknown> {
  const id = (kind: string, name: string) => `${namespace}:${kind}.${name}`;
  const ref = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
  });
  const q = (name: string) => ref('queryReference', id('query', name));
  const f = (name: string) => id('field', name);
  const column = (
    name: string,
    label: string,
    orderKey: number,
    field: string,
    declared: Record<string, unknown> = {},
  ) => ({
    columnId: id('column', `item_${name}`),
    label,
    orderKey,
    field,
    ...declared,
  });
  const location = {
    reference: {
      query: q('location_get'),
      labelField: ref('fieldReference', f('location_code')),
    },
  };
  const role = (kind: string, priority: number) => ({
    presentation: { role: kind, priority },
  });
  const money = { format: 'money' };
  const scopedBy = (field: string) => ({
    fieldId: f(field),
    value: { source: 'record', field: 'recordId' },
  });
  const stock = (name: string) => f(`posted_stock_balance_${name}`);
  const movement = (name: string) => f(`inventory_movement_${name}`);
  const alias = (name: string) => f(`item_alias_${name}`);
  const defaultBin = (name: string) => f(`item_default_bin_${name}`);
  const metric = (name: string) => id('metric', name);
  const binStock = id('dataset', 'item_bin_stock');
  const defaultBins = id('dataset', 'item_default_bins');
  const locationCode = {
    reference: {
      query: q('location_get'),
      labelField: ref('fieldReference', f('location_code')),
    },
  };
  const transaction = (name: string) => f(`inventory_transaction_${name}`);
  const transactionLine = (name: string) =>
    f(`inventory_transaction_line_${name}`);
  const stepValue = (name: string, field: string) => ({
    source: 'step',
    stepId: id('step', `item_${name}`),
    field,
  });
  const generated = (value: string) => ({ source: 'generated', value });
  const literal = (value: string) => ({ source: 'literal', value });
  const option = (name: string) => id('option', name);
  const aliases = id('dataset', 'item_aliases');
  const record = (field: string) => ({ source: 'record', field });
  const selected = (field: string) => ({ source: 'selected', field });
  const input = (name: string) => ({
    source: 'input',
    inputId: id('input', `item_${name}`),
  });
  const bind = (path: string[], value: unknown) => ({ path, value });
  const step = (name: string, operation: string, bindings: unknown[]) => ({
    stepId: id('step', `item_${name}`),
    operation: ref('operationReference', id('operation', operation)),
    bindings,
  });
  return {
    kind: 'surfaceComposition',
    schemaVersion: 'v6',
    presentation: {
      header: {
        title: id('column', 'item_name'),
        subtitle: [id('column', 'item_sku')],
        facts: [
          id('column', 'item_base_unit'),
          id('column', 'item_price_cad'),
          id('column', 'item_price_usd'),
          id('column', 'item_price_eur'),
          id('column', 'item_inventory_policy'),
          id('column', 'item_reorder_rule'),
        ],
      },
      context: {
        label: 'Stock',
        description:
          'Stock at each location and the latest movements, in the company chosen above, and the other numbers the item is known by.',
      },
      recordActions: 'progressive',
      technicalDetails: 'progressive',
      task: { mode: 'nativeDialog', fallback: 'page' },
    },
    fields: [
      column('name', 'Name', 10, f('item_name')),
      column('sku', 'SKU', 20, f('item_sku')),
      column('description', 'Description', 30, f('item_description')),
      column('base_unit', 'Base unit', 40, f('item_base_unit')),
      column('price_cad', 'Price (CAD)', 50, f('item_price_cad'), money),
      column('price_usd', 'Price (USD)', 60, f('item_price_usd'), money),
      column('price_eur', 'Price (EUR)', 70, f('item_price_eur'), money),
      // How much to keep and where, and what it usually costs to buy
      // (REPLENISHMENT): set on the item's form.
      column('reorder_point', 'Reorder point', 80, f('item_reorder_point')),
      column('reorder_up_to', 'Reorder up to', 90, f('item_reorder_up_to')),
      column(
        'preferred_location',
        'Preferred location',
        100,
        f('item_preferred_location_id'),
        {
          reference: {
            query: q('location_get'),
            labelField: ref('fieldReference', f('location_name')),
          },
        },
      ),
      column(
        'standard_cost_cad',
        'Standard cost (CAD)',
        110,
        f('item_standard_cost_cad'),
        money,
      ),
      column(
        'standard_cost_usd',
        'Standard cost (USD)',
        120,
        f('item_standard_cost_usd'),
        money,
      ),
      column(
        'standard_cost_eur',
        'Standard cost (EUR)',
        130,
        f('item_standard_cost_eur'),
        money,
      ),
      // Whether it is kept in stock, and whose reorder point it follows
      // (CATALOG-EXTRAS): set on the item's form. Under the company rule the
      // stock Lists work the point out in the company they are read in.
      column(
        'inventory_policy',
        'Inventory policy',
        140,
        f('item_inventory_policy'),
      ),
      column('reorder_rule', 'Reorder rule', 150, f('item_reorder_rule')),
    ],
    children: [
      {
        datasetId: id('dataset', 'item_stock'),
        presentation: {
          selection: 'none',
          description:
            'On hand is the stock posted at the location in this company and Reserved what reservations still hold there. Available is on hand less reserved at a usable location, and none elsewhere. Missing or unavailable data is not zero stock.',
        },
        label: 'Stock by location',
        orderKey: 10,
        query: q('item_stock_positions'),
        sort: [{ fieldId: stock('posted_quantity'), direction: 'descending' }],
        fieldScope: scopedBy('posted_stock_balance_item_id'),
        columns: [
          column('stock_location', 'Location', 10, stock('location_id'), {
            ...location,
            ...role('primary', 10),
          }),
          // The location's inventory status (LOCATIONS): only a usable
          // location's stock is available.
          column('stock_status', 'Status', 15, stock('location_id'), {
            reference: {
              query: q('location_get'),
              labelField: ref('fieldReference', f('location_status')),
            },
          }),
          column('stock_on_hand', 'On hand', 20, stock('posted_quantity'), {
            ...role('quantity', 20),
          }),
          column('stock_reserved', 'Reserved', 30, id('metric', 'reserved'), {
            ...role('quantity', 30),
          }),
          column(
            'stock_available',
            'Available',
            40,
            id('metric', 'available'),
            role('quantity', 40),
          ),
          column('stock_unit', 'Unit', 50, stock('unit_id')),
        ],
      },
      {
        datasetId: id('dataset', 'item_movements'),
        presentation: {
          selection: 'none',
          compact: 'scrollTable',
          description:
            "Every posted change to this item's stock in this company, newest first. A positive change adds stock and a negative one removes it.",
        },
        label: 'Recent movements',
        orderKey: 20,
        query: q('inventory_movement_list'),
        sort: [
          { fieldId: movement('effective_at'), direction: 'descending' },
          { fieldId: movement('recorded_at'), direction: 'descending' },
        ],
        fieldScope: scopedBy('inventory_movement_item_id'),
        columns: [
          column('movement_date', 'Date', 10, movement('effective_at'), {
            ...role('primary', 10),
          }),
          column('movement_role', 'Role', 20, movement('posting_role')),
          column('movement_location', 'Location', 30, movement('location_id'), {
            ...location,
          }),
          column('movement_change', 'Change', 40, movement('quantity_delta'), {
            ...role('quantity', 40),
          }),
          column('movement_unit', 'Unit', 50, movement('unit_id')),
          column('movement_source', 'Source', 60, movement('source_type')),
          column('movement_reason', 'Reason', 70, movement('reason_code')),
        ],
      },
      {
        datasetId: aliases,
        presentation: {
          selection: 'explicit',
          description:
            'Other SKUs, barcodes and supplier codes this item is known by. Each belongs to one item, so a search, a picker or a scan that names it finds this item.',
        },
        label: 'Aliases',
        orderKey: 30,
        query: q('item_alias_list'),
        sort: [{ fieldId: alias('value'), direction: 'ascending' }],
        parent: {
          relationId: id('relation', 'item_alias_item'),
          value: record('recordId'),
          ownership: 'parentScopedChild',
        },
        columns: [
          column('alias_value', 'Alias', 10, alias('value'), {
            ...role('primary', 10),
          }),
          column('alias_kind', 'Kind', 20, alias('kind'), {
            ...role('secondary', 20),
          }),
        ],
      },
      // INV-BINS-1: the same posted stock, by the warehouse each location is
      // in and the bin inside it. A warehouse with no bins reads as before:
      // its own stock, all of it in the warehouse.
      {
        datasetId: binStock,
        presentation: {
          selection: 'explicit',
          description:
            'Stock in this company by warehouse and bin. A bin is a location inside a warehouse; In warehouse adds up every bin of it. Put away moves stock to the default bin with a transfer.',
        },
        label: 'Stock by warehouse and bin',
        orderKey: 40,
        query: q('posted_stock_bin_list'),
        sort: [{ fieldId: stock('posted_quantity'), direction: 'descending' }],
        fieldScope: scopedBy('posted_stock_balance_item_id'),
        columns: [
          column('bin_warehouse', 'Warehouse', 10, metric('stock_warehouse'), {
            ...locationCode,
            ...role('primary', 10),
          }),
          column('bin_bin', 'Bin', 20, metric('stock_bin'), locationCode),
          column('bin_on_hand', 'On hand', 30, stock('posted_quantity'), {
            ...role('quantity', 30),
          }),
          column(
            'bin_warehouse_on_hand',
            'In warehouse',
            40,
            metric('warehouse_on_hand'),
            role('quantity', 40),
          ),
          column('bin_default', 'Default bin', 50, metric('default_bin'), {
            ...locationCode,
          }),
          column('bin_unit', 'Unit', 60, stock('unit_id')),
        ],
      },
      {
        datasetId: defaultBins,
        presentation: {
          selection: 'explicit',
          description:
            'Where this item is put away in each warehouse: one bin per warehouse, a location inside it. A bin that is not inside its warehouse is never used, nor are two named for one warehouse.',
        },
        label: 'Default bins',
        orderKey: 50,
        query: q('item_default_bin_list'),
        sort: [{ fieldId: defaultBin('warehouse_id'), direction: 'ascending' }],
        parent: {
          relationId: id('relation', 'item_default_bin_item'),
          value: record('recordId'),
          ownership: 'parentScopedChild',
        },
        columns: [
          column(
            'default_bin_warehouse',
            'Warehouse',
            10,
            defaultBin('warehouse_id'),
            { ...locationCode, ...role('primary', 10) },
          ),
          column(
            'default_bin_bin',
            'Bin',
            20,
            defaultBin('bin_id'),
            locationCode,
          ),
        ],
      },
    ],
    actions: [
      {
        actionId: id('action', 'item_add_alias'),
        label: 'Add alias',
        description:
          'Adds another number this item is known by. An alias names one item: one already in use, on this item or another, is refused.',
        orderKey: 10,
        conditions: [],
        inputs: [
          {
            inputId: id('input', 'item_alias_value'),
            label: 'Alias',
            orderKey: 10,
            type: 'text',
            required: true,
          },
          {
            inputId: id('input', 'item_alias_kind'),
            label: 'Kind',
            orderKey: 20,
            type: 'text',
            required: true,
            presentation: {
              kind: 'choice',
              options: [
                {
                  value: option('item_alias_kind_alternate_sku'),
                  label: 'Alternate SKU',
                },
                { value: option('item_alias_kind_barcode'), label: 'Barcode' },
                {
                  value: option('item_alias_kind_supplier_code'),
                  label: 'Supplier code',
                },
              ],
              defaultValue: option('item_alias_kind_alternate_sku'),
            },
          },
        ],
        steps: [
          step('alias_create', 'item_alias_create', [
            bind(['recordId'], { source: 'generated', value: 'uuid' }),
            bind(['values', alias('value')], input('alias_value')),
            bind(['values', alias('kind')], input('alias_kind')),
            bind(
              ['relations', id('relation', 'item_alias_item')],
              record('recordId'),
            ),
          ]),
        ],
      },
      {
        actionId: id('action', 'item_remove_alias'),
        presentation: { placement: 'selection' },
        label: 'Remove alias',
        description:
          'This item is no longer found by the chosen alias, which another item may then take. A merged SKU stays: it is how the duplicate merged into this item is still found.',
        orderKey: 20,
        datasetId: aliases,
        conditions: [
          {
            value: { source: 'selected', field: alias('kind') },
            operator: 'notEquals',
            compare: option('item_alias_kind_merged_sku'),
          },
        ],
        inputs: [],
        steps: [
          step('alias_archive', 'item_alias_archive', [
            bind(['recordId'], selected('recordId')),
            bind(['expectedRevision'], selected('revision')),
          ]),
        ],
      },
      // A duplicate is merged by retiring it: its SKU becomes an alias of
      // the item that survives, then it is archived. Nothing it posted is
      // moved -- its movements stay its own (plan §12, ruling M). An item
      // with aliases of its own is refused at the archive, since an archived
      // item keeps no active alias: remove them first.
      {
        actionId: id('action', 'item_merge'),
        label: 'Merge into another item',
        description:
          'Retires this duplicate: its SKU becomes an alias of the item you choose, and it is archived. Its posted stock and movements stay as they are. Remove its own aliases first.',
        orderKey: 30,
        conditions: [],
        inputs: [
          {
            inputId: id('input', 'item_survivor'),
            label: 'Surviving item (SKU)',
            orderKey: 10,
            type: 'reference',
            required: true,
            query: q('item_list'),
            labelField: ref('fieldReference', f('item_sku')),
            excludeRecord: true,
          },
        ],
        steps: [
          step('merge_alias', 'item_alias_create', [
            bind(['recordId'], { source: 'generated', value: 'uuid' }),
            bind(['values', alias('value')], record(f('item_sku'))),
            bind(['values', alias('kind')], {
              source: 'literal',
              value: option('item_alias_kind_merged_sku'),
            }),
            bind(
              ['relations', id('relation', 'item_alias_item')],
              input('survivor'),
            ),
          ]),
          step('merge_archive', 'item_archive', [
            bind(['recordId'], record('recordId')),
            bind(['expectedRevision'], record('revision')),
          ]),
        ],
      },
      // INV-BINS-1: an item's default bin in a warehouse, one per warehouse.
      {
        actionId: id('action', 'item_add_default_bin'),
        label: 'Add default bin',
        description:
          'Sets the bin this item is put away to in one warehouse. One per warehouse: remove the current one first, since a warehouse with two has no default bin until one is removed. Choose a bin inside the warehouse; one that is not is never used.',
        orderKey: 40,
        conditions: [],
        inputs: [
          {
            inputId: id('input', 'item_default_bin_warehouse'),
            label: 'Warehouse',
            orderKey: 10,
            type: 'reference',
            required: true,
            query: q('location_list'),
            labelField: ref('fieldReference', f('location_code')),
          },
          {
            inputId: id('input', 'item_default_bin_bin'),
            label: 'Bin',
            orderKey: 20,
            type: 'reference',
            required: true,
            query: q('location_list'),
            labelField: ref('fieldReference', f('location_code')),
          },
        ],
        steps: [
          step('default_bin_create', 'item_default_bin_create', [
            bind(['recordId'], generated('uuid')),
            bind(
              ['values', defaultBin('warehouse_id')],
              input('default_bin_warehouse'),
            ),
            bind(['values', defaultBin('bin_id')], input('default_bin_bin')),
            bind(
              ['relations', id('relation', 'item_default_bin_item')],
              record('recordId'),
            ),
          ]),
        ],
      },
      {
        actionId: id('action', 'item_remove_default_bin'),
        presentation: { placement: 'selection' },
        label: 'Remove default bin',
        description:
          'This item no longer has a default bin in that warehouse. Nothing moves.',
        orderKey: 50,
        datasetId: defaultBins,
        conditions: [],
        inputs: [],
        steps: [
          step('default_bin_archive', 'item_default_bin_archive', [
            bind(['recordId'], selected('recordId')),
            bind(['expectedRevision'], selected('revision')),
          ]),
        ],
      },
      // INV-BINS-1: put away over the existing transfer. A transfer document
      // from the chosen stock's location to the item's default bin in that
      // warehouse, posted through the transfer's own Post: the posting kernel
      // moves the stock, refuses what it always refuses, and nothing else
      // changes. Offered only where a default bin inside the warehouse exists
      // and the stock is not already in it.
      {
        actionId: id('action', 'item_put_away'),
        presentation: { placement: 'selection' },
        label: 'Put away',
        description:
          'Moves the quantity you enter from this location to the default bin of its warehouse, with a transfer that is posted now.',
        orderKey: 60,
        datasetId: binStock,
        conditions: [
          {
            value: { source: 'selected', field: metric('put_away_bin') },
            operator: 'notEquals',
            compare: null,
          },
        ],
        inputs: [
          {
            inputId: id('input', 'item_put_away_quantity'),
            label: 'Quantity',
            orderKey: 10,
            type: 'quantity',
            required: true,
          },
        ],
        steps: [
          step('put_away_draft', 'inventory_transaction_create', [
            bind(['recordId'], generated('uuid')),
            bind(['legalEntityId'], generated('scope')),
            bind(
              ['values', transaction('type')],
              literal(id('option', 'inventory_transaction_type_transfer')),
            ),
            bind(
              ['values', transaction('state')],
              literal(id('option', 'inventory_transaction_state_draft')),
            ),
            bind(['values', transaction('reason_code')], literal('RELOCATION')),
            bind(
              ['values', transaction('reason_narrative')],
              literal('Put away to its default bin'),
            ),
            bind(
              ['values', transaction('source_type')],
              literal('inventoryTransaction'),
            ),
            // A document posts only as itself: the next step names it.
            bind(['values', transaction('source_id')], generated('uuid')),
            bind(['values', transaction('effective_at')], generated('instant')),
            bind(['values', transaction('recorded_at')], generated('instant')),
            // The Task that recorded it; the posting kernel records the
            // person who posts on every movement.
            bind(['values', transaction('actor_id')], literal('put-away')),
          ]),
          step('put_away_source', 'inventory_transaction_update', [
            bind(['recordId'], stepValue('put_away_draft', 'recordId')),
            bind(['expectedRevision'], stepValue('put_away_draft', 'revision')),
            bind(
              ['patch', transaction('source_id')],
              stepValue('put_away_draft', 'recordId'),
            ),
          ]),
          step('put_away_line', 'inventory_transaction_line_create', [
            bind(['recordId'], generated('uuid')),
            bind(['legalEntityId'], generated('scope')),
            bind(['values', transactionLine('line_number')], literal('1')),
            bind(['values', transactionLine('item_id')], record('recordId')),
            bind(
              ['values', transactionLine('from_location_id')],
              selected(stock('location_id')),
            ),
            bind(
              ['values', transactionLine('to_location_id')],
              selected(metric('put_away_bin')),
            ),
            bind(
              ['values', transactionLine('quantity')],
              input('put_away_quantity'),
            ),
            bind(
              ['values', transactionLine('unit_id')],
              selected(stock('unit_id')),
            ),
            bind(
              [
                'relations',
                id('relation', 'inventory_transaction_line_transaction'),
              ],
              stepValue('put_away_draft', 'recordId'),
            ),
          ]),
          step('put_away_post', 'inventory_transaction_post', [
            bind(['recordId'], stepValue('put_away_draft', 'recordId')),
            bind(
              ['expectedRevision'],
              stepValue('put_away_source', 'revision'),
            ),
          ]),
        ],
      },
    ],
  };
}
