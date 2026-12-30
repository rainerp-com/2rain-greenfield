"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-283: the whole tree in one program needs more memory than the type
 * check has (5,120 MB), so `typecheck` runs two programs. Together they hold
 * every file `tsconfig.json` names, with the same options, and no other.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const typescript_1 = __importDefault(require("typescript"));
const read = (path) => {
    const { config, error } = typescript_1.default.readConfigFile(path, (file) => typescript_1.default.sys.readFile(file));
    strict_1.default.equal(error, undefined, path);
    const parsed = typescript_1.default.parseJsonConfigFileContent(config, typescript_1.default.sys, (0, node_path_1.resolve)('.'), undefined, path);
    strict_1.default.deepEqual(parsed.errors, [], path);
    const { configFilePath: _path, ...options } = parsed.options;
    void _path;
    return { files: parsed.fileNames, options };
};
(0, node_test_1.default)('the parts of the type check hold every file, with the same options', () => {
    const { scripts } = JSON.parse((0, node_fs_1.readFileSync)('package.json', 'utf8'));
    const commands = scripts.typecheck.split(' && ');
    const parts = commands.map((command) => {
        const [, project] = /^tsc --project (tsconfig\.[\w.-]+\.json) --noEmit$/u.exec(command) ?? [];
        strict_1.default.ok(project, `${command} is no whole type check of one part`);
        return read(project);
    });
    const whole = read('tsconfig.json');
    strict_1.default.deepEqual([...new Set(parts.flatMap(({ files }) => files))].toSorted(), whole.files.toSorted(), 'a file is type-checked by no part');
    for (const { options } of parts)
        strict_1.default.deepEqual(options, whole.options);
});
