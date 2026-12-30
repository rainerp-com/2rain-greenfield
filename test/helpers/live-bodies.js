"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linesGone = linesGone;
const node_fs_1 = require("node:fs");
/**
 * The functions of the migrations as they stand one after the other, for a
 * packet that states some of them again: what each says anew, against its last
 * live body. A clause lost in between is found here.
 */
const FILES = (0, node_fs_1.globSync)('db/migrations/*.sql').sort();
function bodies(text) {
    return [
        ...text.matchAll(/CREATE (OR REPLACE )?FUNCTION\s+\w+\.(\w+)\s*\([\s\S]*?AS (\$\w*\$)([\s\S]*?)\3/gu),
    ].map((m) => ({
        replaces: !!m[1],
        name: m[2],
        lines: m[4]
            .split('\n')
            .map((line) => line.replace(/\s+/gu, ' ').trim())
            .filter(Boolean),
    }));
}
/** The lines of each restated function that no longer stand, by its name. */
function linesGone(migration) {
    const end = FILES.findIndex((file) => file.endsWith(migration));
    const live = new Map();
    for (const file of FILES.slice(0, end)) {
        const text = (0, node_fs_1.readFileSync)(file, 'utf8');
        let from = 0;
        for (const { at, was, now } of [
            ...[
                ...text.matchAll(/ALTER FUNCTION \w+\.(\w+)\([^)]*\) RENAME TO (\w+)/gu),
            ].map((m) => ({ at: m.index, was: m[1], now: m[2] })),
            { at: text.length, was: '', now: '' },
        ]) {
            for (const { name, lines } of bodies(text.slice(from, at)))
                live.set(name, lines);
            // Given a new name, a function keeps its body.
            if (now)
                live.set(now, live.get(was));
            from = at;
        }
    }
    return Object.fromEntries(bodies((0, node_fs_1.readFileSync)(FILES[end], 'utf8'))
        .filter((one) => one.replaces)
        .map(({ name, lines }) => [
        name,
        live.get(name).filter((line) => !lines.includes(line)),
    ]));
}
