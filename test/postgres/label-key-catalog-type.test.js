"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-179 (estimate 25 s)
// FIELD-ID-CHOICE-1 (review F1). The label-key rule compares the compiled
// plan's column types with PostgreSQL's catalog (`format_type`). The plan
// spells a text column varchar(240); the catalog spells it character
// varying(240). The rule normalises with the materializer's own
// `catalogType`, never a second table. This holds every type the compiler
// gives a column (each field type of the compiler's own table, with its
// bounds, every date-time component, and every column of a compiled fixture)
// against what PostgreSQL's format_type returns for it, through the very
// function the rule uses, so no type can differ by spelling again.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const label_key_choice_js_1 = require("../../packages/postgres-provider/src/label-key-choice.js");
const module_storage_retire_harness_js_1 = require("../helpers/module-storage-retire-harness.js");
/** Each row of the compiler's own field type table, with real bounds. */
function fieldTableTypes() {
    const types = new Set();
    for (const row of index_js_1.POSTGRESQL_FIELD_TYPE_TABLE) {
        const template = row.postgresqlType;
        if (template.includes('precision,scale'))
            for (const bounds of ['18,2', '29,9', '38,0', '12,4'])
                types.add(template.replace('precision,scale', bounds));
        else if (template.includes('maximumLength'))
            for (const length of ['1', '16', '20', '32', '36', '64', '240', '4000'])
                types.add(template.replace('maximumLength', length));
        else
            types.add(template);
    }
    return [...types];
}
(0, node_test_1.default)('every compiled column type reads back from the catalog in the spelling the label-key rule compares', async () => {
    await (0, module_storage_retire_harness_js_1.withHarness)('label-key-catalog-type', async (harness) => {
        const live = await (0, module_storage_retire_harness_js_1.liveV1)(harness);
        const compiledColumns = (0, module_storage_retire_harness_js_1.projectionPayload)(live.compiled, index_js_1.PROJECTION_FAMILY_IDS.storageTarget).entities.flatMap((entity) => entity.columns.map((column) => column.postgresqlType));
        const types = [
            ...new Set([
                ...fieldTableTypes(),
                ...index_js_1.DATE_TIME_COMPONENT_POSTGRESQL_TYPES,
                ...compiledColumns,
            ]),
        ].sort();
        strict_1.default.ok(types.some((type) => type.startsWith('varchar(')), 'the spelling that once differed is in the table');
        // One table, one column per compiled type, as the materializer creates
        // them; the catalog's spelling read back with format_type.
        const columns = types.map((type, index) => ({
            name: `c${index}`,
            type,
        }));
        await harness.admin.query(`CREATE TABLE public.label_key_catalog_type (${columns
            .map((column) => `"${column.name}" ${column.type}`)
            .join(', ')})`);
        const { rows } = await harness.admin.query(`SELECT attribute.attname AS name,
              format_type(attribute.atttypid, attribute.atttypmod) AS type
         FROM pg_catalog.pg_attribute AS attribute
        WHERE attribute.attrelid = 'public.label_key_catalog_type'::regclass
          AND attribute.attnum > 0 AND NOT attribute.attisdropped`);
        const catalog = new Map(rows.map((row) => [row.name, row.type]));
        // Through the rule's own normalisation (catalogEntities).
        const entity = {
            entityId: 'probe',
            physicalTableName: 'label_key_catalog_type',
            columns: columns.map((column) => ({
                canonicalFieldId: column.name,
                physicalName: column.name,
                postgresqlType: column.type,
            })),
        };
        const [normalised] = (0, label_key_choice_js_1.catalogEntities)([entity]);
        const differing = normalised.columns
            .filter((column) => catalog.get(column.physicalName) !== column.postgresqlType)
            .map((column) => `${column.postgresqlType} (catalog: ${catalog.get(column.physicalName)})`);
        strict_1.default.deepEqual(differing, [], 'a compiled type the rule would read as another type');
        strict_1.default.equal(normalised.columns.length, types.length);
    });
});
