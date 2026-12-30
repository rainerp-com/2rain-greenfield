"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RECORD_CLAIM_CONTROLS = void 0;
exports.buildSyntheticWorld = buildSyntheticWorld;
exports.greenInput = greenInput;
exports.runRecordClaimControls = runRecordClaimControls;
// The committed negative controls for `record-claim-fidelity`.
//
// One control per diagnostic code, and each control varies EXACTLY ONE property
// of an otherwise-green synthetic world. Deleting an assertion from the checker
// therefore reds exactly one control, which is the rule that does not relax at
// any band. `scripts/check-records.sh --self-test` and the architecture suite
// run the same functions, so the controls cannot drift apart from the gate.
//
// The controls are SYNTHETIC by construction. The tree they measure is built
// from git objects written directly into the object database — never from the
// working tree, never from a checkout, and never by repairing anything. A
// verifier must not share a code path with the thing that heals what it
// verifies, so nothing here writes a file, moves a ref, or touches the index
// that `git status` reads.
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const record_claim_fidelity_js_1 = require("./record-claim-fidelity.js");
const ABSENT_SHA = '0'.repeat(40);
const PROBE_BASE_SOURCE = 'export const untouched = 1;\n';
const PROBE_HEAD_SOURCE = `${PROBE_BASE_SOURCE}export function probeSymbol(): number {\n  return untouched;\n}\n`;
// A file the WORKING TREE really has. The unchanged-path control claims it, so
// a checker that read the working tree instead of the frozen commits would find
// a difference and pass — which is exactly the ux-picker r3 failure.
const HEALED_PATH = 'test/architecture/record-claim-fidelity.ts';
const RENAMED_SOURCE = 'export const renamed = 1;\n';
function buildSyntheticWorld(root) {
    const base = commitTree(root, { 'probe/impl.ts': PROBE_BASE_SOURCE });
    const head = commitTree(root, { 'probe/impl.ts': PROBE_HEAD_SOURCE }, base);
    const undeclaredHead = commitTree(root, {
        'probe/impl.ts': PROBE_HEAD_SOURCE,
        'scripts/probe.sh': '#!/usr/bin/env bash\nexit 0\n',
    }, base);
    const healedBase = commitTree(root, {
        [HEALED_PATH]: '// frozen placeholder\n',
        'docs/probe.md': 'before\n',
    });
    const healedHead = commitTree(root, {
        [HEALED_PATH]: '// frozen placeholder\n',
        'docs/probe.md': 'after\n',
    }, healedBase);
    return {
        base,
        head,
        healedBase,
        healedHead,
        root,
        undeclaredHead,
        unrelated: commitTree(root, {
            'probe/impl.ts': 'export const other = 2;\n',
        }),
    };
}
/**
 * A world in which every assertion holds. Every control below is this input
 * with exactly one property changed.
 */
function greenInput(world) {
    return {
        git: (0, record_claim_fidelity_js_1.createGitReader)(world.root),
        ledger: ledgerDocument([['probe-packet', 'accepted']]),
        records: [recordDocument(declaration(world.base, world.head))],
    };
}
exports.RECORD_CLAIM_CONTROLS = [
    {
        code: 'RECORD_CLAIM_PATH_UNCHANGED',
        run: (world) => [
            {
                ...greenInput(world),
                // The claimed path is byte-identical between base and head, while the
                // WORKING TREE holds a different version of that same file.
                records: [
                    recordDocument(declaration(world.healedBase, world.healedHead, {
                        changedPaths: [HEALED_PATH],
                        symbols: [],
                    })),
                ],
            },
        ],
        title: 'a claimed path byte-identical at base and head reds even when the working tree would satisfy it',
        vacuity: 'a checker reading the working tree instead of the frozen commits passes the ux-picker r3 commit',
    },
    {
        code: 'RECORD_CLAIM_SYMBOL_ABSENT',
        run: (world) => {
            const base = commitTree(world.root, {
                'probe/impl.ts': PROBE_BASE_SOURCE,
            });
            const head = commitTree(world.root, {
                // `probeSymbol` occurs twice and is declared neither time.
                'probe/impl.ts': `${PROBE_BASE_SOURCE}// probeSymbol lives here one day.\nexport const note = 'probeSymbol';\n`,
            }, base);
            return [
                {
                    ...greenInput(world),
                    records: [recordDocument(declaration(base, head))],
                },
            ];
        },
        title: 'a claimed symbol present only in a comment and a string literal reds',
        vacuity: 'a checker matching the name as a string counts a mention as a declaration',
    },
    {
        code: 'RECORD_CLAIM_PATH_UNDECLARED',
        run: (world) => {
            const renameBase = commitTree(world.root, {
                'probe/old.ts': RENAMED_SOURCE,
            });
            const renameHead = commitTree(world.root, { 'probe/new.ts': RENAMED_SOURCE }, renameBase);
            return [
                {
                    ...greenInput(world),
                    // `scripts/probe.sh` also changed and the block declares nothing over it.
                    records: [
                        recordDocument(declaration(world.base, world.undeclaredHead)),
                    ],
                },
                {
                    ...greenInput(world),
                    // A pure rename. The destination is declared; the VACATED path is not,
                    // and git's default rename detection reports only the destination, so
                    // without `--no-renames` this whole class is invisible.
                    records: [
                        recordDocument(declaration(renameBase, renameHead, {
                            changedPaths: ['probe/new.ts'],
                            symbols: [{ name: 'renamed', path: 'probe/new.ts' }],
                        })),
                    ],
                },
            ];
        },
        title: 'an executable path changed but undeclared reds — under scripts/, and on the vacated side of a rename',
        vacuity: 'an exclusion list that swallows scripts/, or default rename detection reporting only the destination, lets a lease violation land silently',
    },
    {
        code: 'RECORD_CLAIM_SYMBOL_FILE_ABSENT',
        run: (world) => {
            const base = commitTree(world.root, {
                'probe/impl.ts': PROBE_HEAD_SOURCE,
            });
            // Head DELETES the claimed file. Deletion is a real change, so the path
            // assertion passes and the undeclared-path assertion passes; only the
            // missing-blob branch catches it. Review measured that deleting that
            // branch alone reded nothing, because the comment-and-string control
            // exercises the other branch entirely.
            const head = commitTree(world.root, { 'probe/other.ts': 'export const other = 1;\n' }, base);
            return [
                {
                    ...greenInput(world),
                    records: [
                        recordDocument(declaration(base, head, {
                            changedPaths: ['probe/impl.ts', 'probe/other.ts'],
                            symbols: [{ name: 'probeSymbol', path: 'probe/impl.ts' }],
                        })),
                    ],
                },
            ];
        },
        title: 'a symbol claimed in a file the head DELETED reds',
        vacuity: 'deletion is a real change, so every other Family A assertion passes and the claim survives',
    },
    {
        code: 'RECORD_CLAIM_PACKET_MISMATCH',
        run: (world) => [
            {
                ...greenInput(world),
                // The block is valid and its claims all hold — against ANOTHER packet's
                // commits. Copied verbatim into a different record, it certified work
                // this record did not do.
                records: [
                    recordDocument(declaration(world.base, world.head), 'docs/execution/packets/some-other-packet.md'),
                ],
            },
        ],
        title: 'a valid block copied into a different packet record reds',
        vacuity: 'the packet field is decorative, so a copy/paste certifies the original packet twice',
    },
    {
        code: 'RECORD_CLAIM_PACKET_DUPLICATED',
        run: (world) => [
            {
                ...greenInput(world),
                records: [
                    recordDocument(declaration(world.base, world.head)),
                    recordDocument(declaration(world.base, world.head)),
                ],
            },
        ],
        title: 'one packet declared by two records reds',
        vacuity: 'two records certify one packet and each reads as the authority',
    },
    {
        code: 'RECORD_CLAIM_RANGE_UNOWNED',
        run: (world) => {
            const base = commitTree(world.root, { 'probe/impl.ts': PROBE_BASE_SOURCE }, undefined, 'another-packet');
            const head = commitTree(world.root, { 'probe/impl.ts': PROBE_HEAD_SOURCE }, base, 'another-packet');
            return [
                {
                    ...greenInput(world),
                    // COPY AND EDIT, which is the ordinary failure rather than the exotic
                    // one. The block is another packet's, the label was changed to match
                    // this record's filename, and every claim resolves — against commits
                    // this packet never made.
                    records: [recordDocument(declaration(base, head))],
                },
                {
                    ...greenInput(world),
                    // TWO CONTRADICTORY trailers. First-match extraction accepted this;
                    // a commit attesting two packets is an authority for neither.
                    records: [
                        recordDocument(declaration(world.base, commitTree(world.root, { 'probe/impl.ts': PROBE_HEAD_SOURCE }, world.base, 'probe-packet\n\nPacket: another-packet'))),
                    ],
                },
            ];
        },
        title: "a block whose declared head does not attest exactly one owner reds — another packet's name, or two contradictory names",
        vacuity: 'filename equality proves only that a record agrees with itself, and one edit moves both halves',
    },
    {
        code: 'RECORD_CLAIM_BLOCK_UNPARSABLE',
        run: (world) => [
            {
                ...greenInput(world),
                records: [recordDocument('{ "packet": not json }')],
            },
            {
                ...greenInput(world),
                // A FOUR-BACKTICK fence. Valid GFM, and invisible to an exact ``` match.
                records: [
                    {
                        path: 'docs/execution/packets/probe-packet.md',
                        text: '# probe-packet\n\n````record-claim\n{ "packet": not json }\n````\n',
                    },
                ],
            },
            {
                ...greenInput(world),
                // An INDENTED fence. GFM allows up to three spaces.
                records: [
                    {
                        path: 'docs/execution/packets/probe-packet.md',
                        text: '# probe-packet\n\n   ```record-claim\n{ "packet": not json }\n   ```\n',
                    },
                ],
            },
        ],
        title: 'a declaration block that is not JSON reds rather than being skipped',
        vacuity: 'an unreadable block silently exempts its packet from every claim assertion',
    },
    {
        code: 'RECORD_CLAIM_BLOCK_INVALID',
        run: (world) => {
            const valid = JSON.parse(declaration(world.base, world.head));
            const mutations = [
                { ...valid, unreviewedDefault: true },
                { ...valid, schemaVersion: 'northstar.record-claim/v0' },
                { ...valid, base: valid.base?.toString().slice(0, 7) },
                { ...valid, changedPaths: [] },
                { ...valid, changedPaths: ['probe/impl.ts', 'probe/impl.ts'] },
                { ...valid, changedPaths: ['../outside/impl.ts'] },
                { ...valid, packet: '' },
                { ...valid, symbols: [{ name: 'probeSymbol' }] },
                {
                    ...valid,
                    symbols: [{ name: 'probe symbol', path: 'probe/impl.ts' }],
                },
                // Shell functions are not resolvable by the TypeScript reader, so a
                // symbol claim over a shell script must be refused, not guessed at.
                {
                    ...valid,
                    symbols: [{ name: 'probeSymbol', path: 'scripts/probe.sh' }],
                },
            ];
            return mutations.map((mutation) => ({
                ...greenInput(world),
                records: [recordDocument(JSON.stringify(mutation, undefined, 2))],
            }));
        },
        title: 'every malformed declaration shape reds, one shape at a time',
        vacuity: 'a shape the parser does not recognise passes as though it declared nothing',
    },
    {
        code: 'RECORD_CLAIM_BLOCK_DUPLICATED',
        run: (world) => [
            {
                ...greenInput(world),
                records: [
                    document('docs/execution/packets/probe-packet.md', `${fence(declaration(world.base, world.head))}\n\n${fence(declaration(world.base, world.head))}\n`),
                ],
            },
            {
                ...greenInput(world),
                // The SECOND block uses a four-backtick fence. A parser counting only
                // exact ``` fences sees one block and validates it happily.
                records: [
                    {
                        path: 'docs/execution/packets/probe-packet.md',
                        text: `# probe-packet\n\n${fence(declaration(world.base, world.head))}\n\n\`\`\`\`record-claim\n${declaration(world.base, world.head)}\n\`\`\`\`\n`,
                    },
                ],
            },
        ],
        title: 'two declaration blocks in one record red, including when the second uses a wider fence',
        vacuity: 'a second block silently overrides or shadows the first',
    },
    {
        code: 'RECORD_CLAIM_COMMIT_UNRESOLVABLE',
        run: (world) => [
            {
                ...greenInput(world),
                records: [recordDocument(declaration(ABSENT_SHA, world.head))],
            },
            {
                ...greenInput(world),
                // A head that does not descend from the declared base is not this
                // packet's range, so the claims are measured against the wrong tree.
                records: [recordDocument(declaration(world.unrelated, world.head))],
            },
        ],
        title: 'an unresolvable base and a head outside the declared range both red',
        vacuity: 'a rotten or wrong range measures nothing and reports success',
    },
    {
        code: 'RECORD_CLAIM_NO_RECORDS',
        run: (world) => [{ ...greenInput(world), records: [] }],
        title: 'discovering zero packet records reds',
        vacuity: 'a discovery glob that matches nothing reports every claim upheld',
    },
    {
        code: 'RECORD_CLAIM_NO_DECLARATIONS',
        run: (world) => [
            {
                ...greenInput(world),
                records: [
                    document('docs/execution/packets/probe-packet.md', '# probe-packet\n\nNo block here.\n'),
                ],
            },
        ],
        title: 'records that all declare nothing red',
        vacuity: 'deleting the last declaration block disables the whole family in silence',
    },
    {
        code: 'RECORD_LEDGER_ID_DUPLICATE',
        run: (world) => [
            {
                ...greenInput(world),
                ledger: ledgerDocument([
                    ['probe-packet', 'accepted'],
                    ['probe-packet', 'planned'],
                ]),
            },
            {
                ...greenInput(world),
                // A SECOND packet table, headed `**ID**`. It normalizes to the same
                // signature, so it is the same table structurally; a literal source
                // match saw `| ID |` and not `| **ID** |`, and the repeated id was
                // invisible to the only reader that could have caught it.
                ledger: document('docs/execution/ledger.md', '# Execution ledger\n\n| ID | Packet | Stage | Tier | Status | SHA | Evidence |\n|---|---|---|---|---|---|---|\n| probe-packet | canonical | — | — | accepted | — | — |\n\n| **ID** | Packet | Stage | Tier | Status | SHA | Evidence |\n|---|---|---|---|---|---|---|\n| probe-packet | copied row | — | — | planned | — | — |\n'),
            },
        ],
        title: 'a ledger id appearing twice reds, including across a second table headed `**ID**`',
        vacuity: 'two rows disagree about one packet and each reader picks a different one',
    },
    {
        code: 'RECORD_LEDGER_TABLE_ABSENT',
        run: (world) => [
            {
                ...greenInput(world),
                ledger: document('docs/execution/ledger.md', '# Execution ledger\n\nNo table.\n'),
            },
        ],
        title: 'a ledger with no packet table reds',
        vacuity: 'a renamed or reshaped table makes uniqueness and ratification read zero rows',
    },
];
function runRecordClaimControls(root) {
    const world = buildSyntheticWorld(root);
    return exports.RECORD_CLAIM_CONTROLS.map((control) => {
        const observed = new Set();
        let passed = true;
        for (const input of control.run(world)) {
            const codes = (0, record_claim_fidelity_js_1.verifyRecordClaims)(input).findings.map(({ code }) => code);
            for (const code of codes) {
                observed.add(code);
            }
            // The control must red on its own assertion and on nothing else, or a
            // deletion elsewhere would also red it and attribution is lost.
            if (codes.length === 0 || codes.some((code) => code !== control.code)) {
                passed = false;
            }
        }
        return {
            code: control.code,
            observed: [...observed].sort(),
            passed,
            title: control.title,
        };
    });
}
// ---------------------------------------------------------------------------
// Synthetic document and git-object builders
// ---------------------------------------------------------------------------
function document(path, text) {
    return { path, text };
}
function recordDocument(body, path = 'docs/execution/packets/probe-packet.md') {
    return document(path, `# probe-packet\n\n${fence(body)}\n`);
}
function fence(body) {
    return `\`\`\`record-claim\n${body}\n\`\`\``;
}
function declaration(base, head, overrides = {}) {
    return JSON.stringify({
        base,
        changedPaths: overrides.changedPaths ?? ['probe/impl.ts'],
        head,
        packet: 'probe-packet',
        schemaVersion: 'northstar.record-claim/v1',
        symbols: overrides.symbols ?? [
            { name: 'probeSymbol', path: 'probe/impl.ts' },
        ],
    }, undefined, 2);
}
function ledgerDocument(rows) {
    const body = rows
        .map(([id, status]) => `| ${id} | probe | — | Mechanical | ${status} | — | — |`)
        .join('\n');
    return document('docs/execution/ledger.md', `# Execution ledger\n\n| ID | Packet | Stage | Tier | Status | SHA | Evidence |\n|---|---|---|---|---|---|---|\n${body}\n`);
}
function git(root, args, env = {}) {
    const result = (0, node_child_process_1.spawnSync)('git', args, {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, ...env },
    });
    if (result.status !== 0) {
        throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    }
    return result.stdout;
}
/**
 * Writes a dangling commit straight into the object database. It touches no ref,
 * no branch and no index that `git status` reads, so the controls cannot disturb
 * a working tree — including one another lane is holding.
 */
function commitTree(root, files, parent, 
// The declared head must be OWNED by the packet declaring it, so the
// synthetic commits carry the same `Packet:` trailer real ones do.
owner = 'probe-packet') {
    const indexFile = (0, node_path_1.join)((0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'record-claim-')), 'index');
    for (const [path, content] of Object.entries(files)) {
        const blob = (0, node_child_process_1.spawnSync)('git', ['hash-object', '-w', '--stdin'], {
            cwd: root,
            encoding: 'utf8',
            input: content,
        });
        if (blob.status !== 0) {
            throw new Error(`git hash-object failed: ${blob.stderr}`);
        }
        git(root, [
            'update-index',
            '--add',
            '--cacheinfo',
            `100644,${blob.stdout.trim()},${path}`,
        ], { GIT_INDEX_FILE: indexFile });
    }
    const tree = git(root, ['write-tree'], { GIT_INDEX_FILE: indexFile }).trim();
    // A fixed clock, per AGENTS.md section 7: this machine steps its wall clock
    // backward under load, and a synthetic commit has no reason to sample it.
    const stamp = '1750000000 +0000';
    return git(root, [
        'commit-tree',
        tree,
        ...(parent ? ['-p', parent] : []),
        '-m',
        `record-claim control\n\nPacket: ${owner}`,
    ], {
        GIT_AUTHOR_DATE: stamp,
        GIT_AUTHOR_EMAIL: 'controls@north-star.invalid',
        GIT_AUTHOR_NAME: 'record-claim controls',
        GIT_COMMITTER_DATE: stamp,
        GIT_COMMITTER_EMAIL: 'controls@north-star.invalid',
        GIT_COMMITTER_NAME: 'record-claim controls',
    }).trim();
}
