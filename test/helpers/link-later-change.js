"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mayChange = void 0;
/**
 * LINK-SET-LATER S3: the Customize change the tests make. Apart from the world
 * they run in, so a unit test that reads it starts no database.
 */
const part_pairs_company_js_1 = require("./part-pairs-company.js");
/** "May be changed later", as the Customize form saves it. */
const mayChange = (type, links, more = {}) => ({
    kind: 'declareLinkLater',
    entity: `${part_pairs_company_js_1.NS}:entity.${type}`,
    links: links.map((link) => `${part_pairs_company_js_1.NS}:relation.${type}_${link}`),
    change: 'yes',
    ...more,
});
exports.mayChange = mayChange;
