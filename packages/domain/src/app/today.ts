/**
 * Today (LOOP-1): the page an office person lands on -- the day's work in the
 * loop, each tile a List view the application already declares with that
 * view's count: items to reorder; and a box that opens a stock document by its
 * number or an item by its SKU. A company's own lists join it through
 * Customize (a saved view with a card on Today). Like the
 * Warehouse launcher it reads nothing but those Lists and resolve queries,
 * each under current policy, and posts nothing.
 */
export function todaySurface(namespace: string): Record<string, unknown> {
  const id = (kind: string, name: string) => `${namespace}:${kind}.${name}`;
  const ref = (kind: string, targetId: string) => ({
    kind,
    schemaVersion: 'v6',
    targetId,
  });
  const slot = (name: string, orderKey: number) => ({
    content: ref(
      'opaqueSurfaceContentReference',
      id('capability', 'standard_surface_content'),
    ),
    kind: 'surfaceSlot',
    orderKey,
    schemaVersion: 'v6',
    slot: name,
    slotId: id(
      'slot',
      `today_${name.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)}`,
    ),
  });
  const tile = (
    name: string,
    label: string,
    description: string,
    orderKey: number,
    list: string,
    view: string,
    icon: string,
  ) => ({
    tileId: id('launcher_tile', `today_${name}`),
    label,
    description,
    orderKey,
    surface: id('surface', list),
    view: id('list_view', `${list}_${view}`),
    // The work queue's icon in the sidebar (LOOK-1).
    icon,
  });
  const target = (local: string, page = `${local}_detail`) => ({
    query: id('query', `${local}_resolve`),
    surface: id('surface', page),
  });
  return {
    archetype: 'task',
    // A launcher's Task binds the on-hand lookup, in its module, as the
    // Warehouse launcher does; the tiles read only their Lists.
    dataSource: ref(
      'queryReference',
      id('query', 'inventory_movement_on_hand'),
    ),
    kind: 'surfaceDefinition',
    label: 'Today',
    launcher: {
      kind: 'surfaceLauncher',
      schemaVersion: 'v6',
      tiles: [
        tile(
          'reorder',
          'To reorder',
          'Items at or below their reorder point.',
          40,
          'item_stock_list',
          'reorder',
          'alert',
        ),
      ],
      scan: {
        label: 'Find a stock document or item by its number or SKU',
        actionLabel: 'Open',
        targets: [
          target('inventory_transaction'),
          target('item'),
        ],
      },
    },
    module: ref('moduleReference', id('module', 'inventory')),
    schemaVersion: 'v6',
    // Searched from the top bar (LOOK-1 round 3): no find box of its own,
    // which shows only to report a search that opened nothing.
    slots: [slot('decision', 10), slot('scanInput', 20)],
    statusRoles: [],
    surfaceId: id('surface', 'inventory_today'),
    workspace: {
      membership: 'operational',
      entry: {
        companyQueryId: id('query', 'legal_entity_list'),
        authorizationQueryId: id('query', 'posted_stock_balance_list'),
        companyNameFieldId: id('field', 'legal_entity_name'),
        companyStateFieldId: id('field', 'legal_entity_status'),
        activeStateId: id('option', 'legal_entity_status_active'),
        policy: 'authorizedSingleOrPreference',
      },
    },
  };
}
