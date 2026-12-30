"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUILD_MODE_SWITCHES = exports.BUILD_MODE_FILE = void 0;
exports.buildModeSwitch = buildModeSwitch;
// BUILD-MODE-1: the dev-tooling reader of `build-mode.json`. It mirrors
// scripts/build-mode.mjs exactly (test/architecture/build-mode.test.ts pins the
// two to the same answers); it exists so the name guard does not import a
// script from outside its package. Missing file means strict; the environment
// (NORTH_STAR_BUILD_MODE=off) can only force strict.
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
exports.BUILD_MODE_FILE = 'build-mode.json';
exports.BUILD_MODE_SWITCHES = [
    'migrationListByGlob',
    'recordChecksReportOnly',
    'languageCoverageDigestRegeneration',
    'nameGuardReportOnly',
    'trainCapLifted',
    'mergeTimeRenumbering',
];
function buildModeSwitch(name, options = {}) {
    if (!exports.BUILD_MODE_SWITCHES.includes(name)) {
        throw new Error(`unknown build-mode switch ${String(name)}`);
    }
    const env = options.env ?? process.env;
    if (env.NORTH_STAR_BUILD_MODE === 'off')
        return false;
    const path = (0, node_path_1.join)(options.root ?? process.cwd(), exports.BUILD_MODE_FILE);
    if (!(0, node_fs_1.existsSync)(path))
        return false;
    const config = JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
    if (typeof config !== 'object' ||
        config === null ||
        config.version !== 1 ||
        typeof config.enabled !== 'boolean' ||
        typeof config.switches !== 'object' ||
        config.switches === null) {
        throw new Error(`${exports.BUILD_MODE_FILE} is malformed`);
    }
    const { enabled, switches } = config;
    for (const [key, value] of Object.entries(switches)) {
        if (!exports.BUILD_MODE_SWITCHES.includes(key) ||
            typeof value !== 'boolean') {
            throw new Error(`${exports.BUILD_MODE_FILE}: unknown or non-boolean switch ${key}`);
        }
    }
    return enabled && switches[name] === true;
}
