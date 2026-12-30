"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordTables = recordTables;
const proof_names_js_1 = require("./proof-names.js");
async function recordTables(pool) {
    const { rows } = await pool.query('SELECT platform.document_storage(tenant_id, environment_id) AS storage FROM platform.active_release_pointers LIMIT 1');
    const { entities, relations } = rows[0].storage;
    return (type) => {
        const found = entities.find((e) => e.entityId === (0, proof_names_js_1.entity)(type));
        return {
            name: `north_star_module."${found.physicalTableName}"`,
            field: (local) => `"${found.columns.find((c) => c.canonicalFieldId === (0, proof_names_js_1.field)(`${type}_${local}`)).physicalName}"`,
            link: (local) => `"${relations.find((r) => r.relationId === (0, proof_names_js_1.relation)(`${type}_${local}`)).relationColumn.physicalName}"`,
        };
    };
}
