"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.balanceSurface = void 0;
exports.accountFixture = accountFixture;
const open_item_fixture_js_1 = require("./open-item-fixture.js");
exports.balanceSurface = open_item_fixture_js_1.NS + ':surface.custom_account_list';
function accountFixture(companyDirectory = false) {
    const party = companyDirectory ? 'legal_entity' : 'custom_account';
    const counterparty = companyDirectory ? open_item_fixture_js_1.NS + ':entity.legal_entity' : open_item_fixture_js_1.ACCOUNT;
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)({
        counterparty,
        extraPatches: [
            {
                kind: 'addField',
                entity: open_item_fixture_js_1.NOTE,
                field: { label: 'Due date', type: 'date' },
            },
        ],
    });
    const def = fixture.authored;
    const charge = def.openItems.find((i) => i.entityId === open_item_fixture_js_1.NOTE);
    charge.documentDateFieldId = (0, open_item_fixture_js_1.note)('document_date');
    charge.dueDateFieldId = def.fields.find((f) => f.entity.targetId === open_item_fixture_js_1.NOTE && f.label === 'Due date').fieldId;
    def.openItems.find((i) => i.entityId === open_item_fixture_js_1.RECEIPT).documentDateFieldId = (0, open_item_fixture_js_1.receipt)('document_date');
    const surface = def.surfaces.find((s) => s.surfaceId === open_item_fixture_js_1.NS + ':surface.' + party + '_list');
    surface.label = 'All balances';
    surface.openItemAccount = {
        version: 'open-item-account/v1',
        direction: 'receivable',
        counterpartyEntityId: counterparty,
        titleFieldId: open_item_fixture_js_1.NS + ':field.' + party + '_name',
        partyQueryId: surface.dataSource.targetId,
        sourceQueryIds: ['fee_note_list', 'receipt_list', 'credit_note_list'].map(open_item_fixture_js_1.query),
    };
    return fixture;
}
