"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LINE_CREATE = exports.NAME = exports.MAKES = exports.QTY = exports.MAKES_ITEM = exports.ITEM = exports.CHILD = exports.PARENT = exports.LINES = exports.LIST = exports.op = exports.rel = exports.fld = exports.ent = exports.NS = void 0;
exports.listChange = listChange;
exports.structureMember = structureMember;
/**
 * BOM-3a: a parts list built through Customize, as an owner builds it, and
 * "Lines can contain another list" on its lines. A parts list is a test case
 * only (rule 17); a recipe or a job template is the same shape.
 */
exports.NS = 'northstar.app';
const ent = (local) => `${exports.NS}:entity.custom_${local}`;
exports.ent = ent;
const fld = (local) => `${exports.NS}:field.custom_${local}`;
exports.fld = fld;
const rel = (local) => `${exports.NS}:relation.custom_${local}`;
exports.rel = rel;
const op = (local) => `${exports.NS}:operation.custom_${local}`;
exports.op = op;
exports.LIST = (0, exports.ent)('parts_list');
exports.LINES = (0, exports.ent)('parts_list_lines');
exports.PARENT = (0, exports.rel)('parts_list_lines_parent');
exports.CHILD = (0, exports.rel)('parts_list_lines_sub_list');
exports.ITEM = (0, exports.rel)('parts_list_lines_item');
exports.MAKES_ITEM = (0, exports.rel)('parts_list_makes_item');
exports.QTY = (0, exports.fld)('parts_list_lines_qty');
exports.MAKES = (0, exports.fld)('parts_list_makes');
exports.NAME = (0, exports.fld)('parts_list_name');
exports.LINE_CREATE = (0, exports.op)('parts_list_lines_create');
/** The record type with lines, an Item link and the Sub-list link (one change). */
function listChange(options = {}) {
    const label = options.label ?? 'Parts list';
    const local = label.toLowerCase().replaceAll(' ', '_');
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Makes', type: 'decimal', scale: 3 },
                ],
            },
            {
                kind: 'addLineTable',
                entity: (0, exports.ent)(local),
                label: 'Lines',
                fields: [
                    { label: 'Description', type: 'text' },
                    { label: 'Qty', type: 'decimal', scale: 3 },
                ],
            },
            {
                kind: 'addLink',
                entity: (0, exports.ent)(`${local}_lines`),
                label: 'Item',
                target: `${exports.NS}:entity.item`,
            },
            {
                kind: 'addLink',
                entity: (0, exports.ent)(`${local}_lines`),
                label: 'Sub list',
                target: (0, exports.ent)(local),
            },
            {
                kind: 'addLink',
                entity: (0, exports.ent)(local),
                label: 'Makes item',
                target: `${exports.NS}:entity.item`,
            },
        ],
    };
}
/** "Lines can contain another list" on that record type's lines. */
function structureMember(overrides = {}, options = {}) {
    const local = (options.label ?? 'Parts list')
        .toLowerCase()
        .replaceAll(' ', '_');
    return {
        kind: 'declareStructure',
        schemaVersion: 'v6',
        recordType: (0, exports.ent)(local),
        lines: (0, exports.rel)(`${local}_lines_parent`),
        child: (0, exports.rel)(`${local}_lines_sub_list`),
        quantity: (0, exports.fld)(`${local}_lines_qty`),
        batch: (0, exports.fld)(`${local}_makes`),
        item: (0, exports.rel)(`${local}_lines_item`),
        makes: (0, exports.rel)(`${local}_makes_item`),
        ...overrides,
    };
}
