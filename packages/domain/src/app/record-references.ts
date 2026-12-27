/** Text fields used as record references by the shipped modules. Typed relations
 * use the target declared in the pinned operation contract instead. */
const fieldsByTarget: Readonly<Record<string, readonly string[]>> = {
  party: [
    'item_preferred_supplier_id',
    'party_default_salesperson_party_id',
    'price_list_assignment_party_id',
  ],
  party_address: [
    'party_default_ship_to_address_id',
  ],
  item: [
    'inventory_transaction_line_item_id',
    'price_list_entry_item_id',
    'reservation_item_id',
    'stock_count_line_item_id',
  ],
  location: [
    'inventory_transaction_line_from_location_id',
    'inventory_transaction_line_to_location_id',
    'item_preferred_location_id',
    'reservation_location_id',
    'stock_count_location_id',
  ],
  tax_code: [
    'party_default_tax_code_id',
  ],
  inventory_movement: [
    'stock_count_line_reversal_of_movement_id',
  ],
};

export const referenceTargets = new Map<string, string>(
  Object.entries(fieldsByTarget).flatMap(([entity, fields]) =>
    fields.map(
      (field) =>
        [
          `northstar.app:field.${field}`,
          `northstar.app:entity.${entity}`,
        ] as const,
    ),
  ),
);
