"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.changeKindCases = exports.changeKindBase = void 0;
/**
 * WRITTEN-AT-APPLY-1: one worked case for every kind of change. They stand in
 * the upgrade tests, where a kind without one is red ("its named cases cover
 * the independently parsed vocabulary"), so no list is kept here.
 */
require("./change-kind-cases-only.js");
var customization_upgrade_test_js_1 = require("../unit/customization-upgrade.test.js");
Object.defineProperty(exports, "changeKindBase", { enumerable: true, get: function () { return customization_upgrade_test_js_1.changeKindBase; } });
Object.defineProperty(exports, "changeKindCases", { enumerable: true, get: function () { return customization_upgrade_test_js_1.changeKindCases; } });
