"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.previousReader = exports.value = exports.due = exports.appointment = exports.equipment = void 0;
const agent_world_js_1 = require("../agent/agent-world.js");
exports.equipment = `${agent_world_js_1.NS}:entity.custom_equipment`;
exports.appointment = {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: exports.equipment },
    fieldId: `${agent_world_js_1.NS}:field.custom_equipment_service_at`,
    label: 'Service appointment',
    required: false,
    zoneSource: { kind: 'perRecordIana', version: 'v1' },
};
exports.due = {
    ...exports.appointment,
    fieldId: `${agent_world_js_1.NS}:field.custom_equipment_due_at`,
    label: 'Due',
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
};
const value = (civil, extra = {}) => ({
    schemaVersion: 'northstar.date-time-value/v1',
    civil,
    ...extra,
});
exports.value = value;
exports.previousReader = '8e811d817c0b1d23044e53b832d683eb4bf8b45a';
