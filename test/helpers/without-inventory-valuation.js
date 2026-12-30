"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.withoutInventoryValuation = withoutInventoryValuation;
/** A fixture that removes Inventory must also remove the composed Catalog cost reads. */
function withoutInventoryValuation(application) {
    const queries = application.queries;
    const removed = new Set(queries
        .filter((query) => query.readModel?.capability?.targetId ===
        'northstar.inventory:capability.valuation')
        .map((query) => String(query.queryId)));
    return {
        ...application,
        queries: queries.filter((query) => !removed.has(String(query.queryId))),
        surfaces: application.surfaces.flatMap((surface) => {
            if (surface.surfaceId === 'northstar.app:surface.inventory_value_list')
                return [];
            if (surface.surfaceId !== 'northstar.app:surface.item_detail')
                return [surface];
            const plain = { ...surface };
            delete plain.composition;
            const membership = {
                ...surface.workspace,
            };
            delete membership.entry;
            return [
                {
                    ...plain,
                    dataSource: {
                        kind: 'queryReference',
                        schemaVersion: 'v6',
                        targetId: 'northstar.app:query.item_get',
                    },
                    workspace: membership,
                    slots: surface.slots.filter((slot) => slot.slot !== 'childTables'),
                },
            ];
        }),
    };
}
