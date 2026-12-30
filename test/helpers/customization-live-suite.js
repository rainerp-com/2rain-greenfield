"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.tenantSlug = void 0;
exports.patchCount = patchCount;
exports.tenantSlug = 'customize-draft';
async function patchCount(pool) {
    const result = await pool.query('SELECT count(*)::integer AS count FROM platform.customization_patches');
    return result.rows[0].count;
}
