"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FROZEN_MIGRATION_OWNER = exports.ENGINES_MANIFEST_PATH = exports.NAME_LAW_BASELINE_PATH = exports.NAME_LAW_POLICY_PATH = void 0;
exports.isNameLawObservationRule = isNameLawObservationRule;
exports.checkModulePressLaw = checkModulePressLaw;
exports.formatModulePressLaw = formatModulePressLaw;
exports.fileSha256 = fileSha256;
exports.isNameLawRule = isNameLawRule;
exports.documentNameCounter = documentNameCounter;
exports.parseNameLawBaseline = parseNameLawBaseline;
exports.lowerNameLawBaseline = lowerNameLawBaseline;
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const typescript_1 = __importDefault(require("typescript"));
const build_mode_js_1 = require("./build-mode.js");
/** The name-law rules build mode reports instead of failing. */
function isNameLawObservationRule(ruleId) {
    return (isNameLawRule(ruleId) &&
        ruleId !== 'PRESS010_NAME_LAW_INPUT' &&
        ruleId !== 'PRESS013_DOMAIN_IMPORT');
}
const scannedExtensions = new Set([
    '.cjs',
    '.cts',
    '.js',
    '.jsx',
    '.mjs',
    '.mts',
    '.sh',
    '.sql',
    '.ts',
    '.tsx',
]);
const staticStringSourceExtensions = new Set([
    '.cjs',
    '.cts',
    '.js',
    '.jsx',
    '.mjs',
    '.mts',
    '.ts',
    '.tsx',
]);
const ignoredDirectories = new Set([
    '.git',
    'build',
    'coverage',
    'dist',
    'node_modules',
    'playwright-report',
    'release',
    'test-results',
]);
const domainRuntimeImport = /from\s+['"](?:pg|postgres|@north-star\/runtime|@north-star\/postgres-provider)/u;
const domainSql = /\b(?:SELECT|INSERT\s+INTO|UPDATE\s+.+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|TRUNCATE)\b/iu;
const domainGlue = /(?:class|function)\s+\w*(?:Handler|Executor|Gateway|Repository|Service)\b|React|route\s*\(/u;
const copiedGuardProse = /generic production press has no .+ branch|production press sources are absent|contains module glue/u;
const glueRoles = [
    'Handler',
    'Executor',
    'Gateway',
    'Repository',
    'Service',
];
function checkModulePressLaw(rootDirectory, options = {}) {
    const root = (0, node_path_1.resolve)(rootDirectory);
    const nameLawMode = options.nameLawMode ??
        ((0, build_mode_js_1.buildModeSwitch)('nameGuardReportOnly', { root }) ? 'report' : 'enforce');
    const violations = [];
    const scanned = new Set();
    const modules = discoverModules(root, violations, scanned);
    if (modules.length === 0) {
        add(violations, 'packages/domain/src', 1, 'PRESS001_NO_MODULES', null, 'no definition-backed product modules were discovered');
    }
    for (const module of modules) {
        checkDomainSources(root, module, violations, scanned);
    }
    const productionFiles = productionPressFiles(root);
    if (productionFiles.length === 0) {
        add(violations, '.', 1, 'PRESS009_NO_PRODUCTION_PRESS', null, 'no generic production press files were discovered');
    }
    for (const file of productionFiles) {
        scanned.add(file);
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        const repoPath = normalizePath((0, node_path_1.relative)(root, file));
        const constructedStrings = staticallyConstructedStrings(source, repoPath);
        for (const module of modules) {
            // Literal tokens owned by a static string construction are source syntax,
            // not value adjacency. Route runtime constructions and literal-only
            // template types through the construction observer; the raw observer owns
            // only matches outside those ranges.
            const directMatches = moduleIdentityMatches(source, module).filter((directMatch) => !constructedStrings.some((construction) => matchFallsWithinRanges(directMatch, construction.literalRanges)));
            const constructedMatches = constructedModuleIdentityMatches(constructedStrings, module);
            for (const identityMatch of [...directMatches, ...constructedMatches]) {
                add(violations, repoPath, lineNumber(source, identityMatch.index), 'PRESS006_MODULE_ID_IN_PRESS', module.directory, `generic press references ${module.directory} identity ${identityMatch.value}`);
            }
            const glueMatch = moduleGlueMatch(source, repoPath, module);
            if (glueMatch) {
                add(violations, repoPath, lineNumber(source, glueMatch.index), 'PRESS007_MODULE_GLUE_IN_PRESS', module.directory, `generic press contains ${module.directory}-specific ${glueMatch.value}`);
            }
        }
    }
    const nameLaw = checkNameLaw(root, violations, scanned);
    for (const file of testSourceFiles(root)) {
        scanned.add(file);
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        const match = copiedModuleGuardMatch(source, modules);
        if (!match)
            continue;
        add(violations, normalizePath((0, node_path_1.relative)(root, file)), lineNumber(source, match.index), 'PRESS008_COPIED_MODULE_GUARD', null, 'module press law is reimplemented outside the consolidated guard');
    }
    const ordered = violations.toSorted((left, right) => `${left.file}:${String(left.line).padStart(8, '0')}:${left.ruleId}:${left.moduleDirectory ?? ''}`.localeCompare(`${right.file}:${String(right.line).padStart(8, '0')}:${right.ruleId}:${right.moduleDirectory ?? ''}`));
    const reported = (violation) => nameLawMode === 'report' && isNameLawObservationRule(violation.ruleId);
    return Object.freeze({
        moduleDirectories: Object.freeze(modules.map((module) => module.directory).toSorted()),
        modulesRead: modules.length,
        nameLaw,
        productionFilesRead: productionFiles.length,
        scannedFiles: scanned.size,
        violations: Object.freeze(ordered.filter((v) => !reported(v))),
        warnings: Object.freeze(ordered.filter(reported)),
    });
}
function formatModulePressLaw(result) {
    const nameLaw = [
        ...formatNameLaw(result.nameLaw),
        ...(result.warnings.length === 0
            ? []
            : [
                `name-law (build mode, report only): ${String(result.warnings.length)} warning(s); convert before the hardening pass`,
                ...result.warnings.map((warning) => `  WARNING ${warning.file}:${String(warning.line)} [${warning.ruleId}] ${warning.message}`),
            ]),
    ];
    if (result.violations.length === 0) {
        return [
            `module-press-law: PASS (${String(result.modulesRead)} modules, ${String(result.scannedFiles)} files)`,
            ...nameLaw,
        ].join('\n');
    }
    return [
        `module-press-law: ${String(result.violations.length)} observed violation(s) across ${String(result.modulesRead)} modules and ${String(result.scannedFiles)} files`,
        ...result.violations.map((violation) => `${violation.file}:${String(violation.line)} [${violation.ruleId}] ${violation.message}`),
        ...nameLaw,
    ].join('\n');
}
function discoverModules(root, violations, scanned) {
    const domainRoot = (0, node_path_1.join)(root, 'packages/domain/src');
    if (!(0, node_fs_1.existsSync)(domainRoot))
        return [];
    const modules = [];
    for (const entry of (0, node_fs_1.readdirSync)(domainRoot, { withFileTypes: true }).toSorted((left, right) => left.name.localeCompare(right.name))) {
        if (!entry.isDirectory())
            continue;
        const definition = (0, node_path_1.join)(domainRoot, entry.name, 'definition.ts');
        if (!(0, node_fs_1.existsSync)(definition))
            continue;
        scanned.add(definition);
        const source = (0, node_fs_1.readFileSync)(definition, 'utf8');
        const namespaceMatch = /export const ([A-Z][A-Z0-9_]*)_NAMESPACE\s*=\s*['"]([^'"]+)['"]/u.exec(source);
        if (!namespaceMatch?.[1] || !namespaceMatch[2]) {
            add(violations, normalizePath((0, node_path_1.relative)(root, definition)), 1, 'PRESS002_MODULE_DESCRIPTOR', entry.name, 'definition-backed module does not declare an exported namespace');
            continue;
        }
        const canonicalNames = [
            ...source.matchAll(/:(?:entity|module)\.([a-z][a-z0-9_]*)/gu),
        ]
            .map((match) => match[1])
            .filter((value) => value !== undefined);
        const localIds = [
            ...source.matchAll(/:(?:operation|query)\.([a-z][a-z0-9_]+)/gu),
        ]
            .map((match) => match[1])
            .filter((value) => value !== undefined);
        for (const canonicalName of canonicalNames) {
            for (const suffix of [
                'get',
                'list',
                'search',
                'resolve',
                'create',
                'update',
                'archive',
                'restore',
            ]) {
                localIds.push(`${canonicalName}_${suffix}`);
            }
        }
        modules.push({
            directory: entry.name,
            glueNames: unique([
                pascalCase(entry.name),
                ...canonicalNames.map(pascalCase),
            ]),
            localIds: unique(localIds),
            namespace: namespaceMatch[2],
            symbolPrefix: namespaceMatch[1],
        });
    }
    return modules;
}
function checkDomainSources(root, module, violations, scanned) {
    const directory = (0, node_path_1.join)(root, 'packages/domain/src', module.directory);
    for (const file of filesBelow(directory)) {
        scanned.add(file);
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        const repoPath = normalizePath((0, node_path_1.relative)(root, file));
        for (const [ruleId, pattern, message] of [
            [
                'PRESS003_DOMAIN_RUNTIME_IMPORT',
                domainRuntimeImport,
                'definition source imports a runtime or provider',
            ],
            ['PRESS004_DOMAIN_SQL', domainSql, 'definition source contains SQL'],
            [
                'PRESS005_DOMAIN_GLUE',
                domainGlue,
                'definition source contains runtime glue',
            ],
        ]) {
            const match = pattern.exec(source);
            if (!match)
                continue;
            add(violations, repoPath, lineNumber(source, match.index), ruleId, module.directory, message);
        }
    }
}
function productionPressFiles(root) {
    return ['apps', 'db', 'packages', 'scripts']
        .flatMap((directory) => {
        const path = (0, node_path_1.join)(root, directory);
        return (0, node_fs_1.existsSync)(path) ? filesBelow(path) : [];
    })
        .filter((file) => {
        const repoPath = normalizePath((0, node_path_1.relative)(root, file));
        if (repoPath.startsWith('packages/domain/'))
            return false;
        return !repoPath.split('/').some((segment) => segment === 'test');
    })
        .sort();
}
function testSourceFiles(root) {
    const roots = [(0, node_path_1.join)(root, 'test')];
    const apps = (0, node_path_1.join)(root, 'apps');
    if ((0, node_fs_1.existsSync)(apps)) {
        for (const entry of (0, node_fs_1.readdirSync)(apps, { withFileTypes: true })) {
            if (!entry.isDirectory())
                continue;
            roots.push((0, node_path_1.join)(apps, entry.name, 'test'));
        }
    }
    return roots.filter(node_fs_1.existsSync).flatMap(filesBelow).sort();
}
function filesBelow(directory) {
    const files = [];
    for (const entry of (0, node_fs_1.readdirSync)(directory, { withFileTypes: true })) {
        const path = (0, node_path_1.join)(directory, entry.name);
        if (entry.isDirectory()) {
            if (!ignoredDirectories.has(entry.name))
                files.push(...filesBelow(path));
        }
        else if (scannedExtensions.has((0, node_path_1.extname)(entry.name))) {
            files.push(path);
        }
    }
    return files.sort();
}
function moduleIdentityMatches(source, module) {
    const patterns = [
        `${escapeRegExp(module.namespace)}(?![A-Za-z0-9_./-])`,
        `\\b${escapeRegExp(module.symbolPrefix)}_(?:IDS|NAMESPACE)\\b`,
        ...module.localIds.map((localId) => `\\b${escapeRegExp(localId)}\\b`),
    ];
    return [...source.matchAll(new RegExp(patterns.join('|'), 'gu'))].map((match) => ({ index: match.index, value: match[0] }));
}
function matchFallsWithinRanges(match, ranges) {
    return ranges.some((range) => match.index >= range.start &&
        match.index + match.value.length <= range.end);
}
function staticallyConstructedStrings(source, repoPath) {
    if (!staticStringSourceExtensions.has((0, node_path_1.extname)(repoPath)))
        return [];
    if (!source.includes('${') && !source.includes('+'))
        return [];
    const sourceFile = typescript_1.default.createSourceFile(repoPath, source, typescript_1.default.ScriptTarget.Latest, false, scriptKind(repoPath));
    const constructions = [];
    const visit = (node) => {
        if (typescript_1.default.isTemplateLiteralTypeNode(node)) {
            // Type constructions have an independent population pass below. Runtime
            // completion must not decide whether a type child is reachable.
            return;
        }
        if (typescript_1.default.isTaggedTemplateExpression(node)) {
            // The tag controls the aggregate result, so do not infer a value for the
            // tagged template. Substitution expressions are completed before the tag
            // receives them and remain independently observable.
            visit(node.tag);
            if (typescript_1.default.isTemplateExpression(node.template)) {
                for (const span of node.template.templateSpans) {
                    visit(span.expression);
                }
            }
            return;
        }
        if (typescript_1.default.isTemplateExpression(node) || isStringConcatenation(node)) {
            const value = evaluateStaticString(node);
            if (value !== undefined) {
                constructions.push({
                    index: node.getStart(sourceFile),
                    leftBoundaryKnown: true,
                    literalRanges: runtimeStringLiteralRanges(node, sourceFile),
                    rightBoundaryKnown: true,
                    value,
                });
                // A complete construction is one value. Its direct construction
                // fragments are not independently completed values.
                return;
            }
            constructions.push(...staticallyKnownStringRuns(node, sourceFile));
            // The direct operands of an incomplete construction are not completed
            // values. Statically known runs above are observable only where the
            // shared matcher can establish the relevant boundaries from static text
            // or the construction edges. Continue through semantic boundaries within
            // the operands, where an independently completed construction can exist.
            if (typescript_1.default.isTemplateExpression(node)) {
                for (const span of node.templateSpans) {
                    visitIncompleteConstructionOperand(span.expression);
                }
            }
            else {
                visitIncompleteConstructionOperand(node.left);
                visitIncompleteConstructionOperand(node.right);
            }
            return;
        }
        typescript_1.default.forEachChild(node, visit);
    };
    const visitIncompleteConstructionOperand = (node) => {
        const expression = unwrapStaticStringExpression(node);
        if (isStringConcatenation(expression)) {
            visitIncompleteConstructionOperand(expression.left);
            visitIncompleteConstructionOperand(expression.right);
            return;
        }
        if (typescript_1.default.isTemplateExpression(expression)) {
            for (const span of expression.templateSpans) {
                visitIncompleteConstructionOperand(span.expression);
            }
            return;
        }
        visit(expression);
    };
    visit(sourceFile);
    constructions.push(...staticallyConstructedTemplateTypes(sourceFile));
    return constructions;
}
function staticallyConstructedTemplateTypes(sourceFile) {
    const constructions = [];
    const visit = (node) => {
        if (!typescript_1.default.isTemplateLiteralTypeNode(node)) {
            typescript_1.default.forEachChild(node, visit);
            return;
        }
        const construction = exactTemplateTypeConstruction(node, sourceFile);
        if (construction) {
            constructions.push(construction);
            // The complete template type is one exact static value. Its nested
            // fragments are not independent observations of that same value.
            return;
        }
        constructions.push(...staticallyKnownTemplateTypeRuns(node, sourceFile));
        // An unresolved span remains outside this bounded evaluator, but may
        // contain an independently complete nested template type.
        for (const span of node.templateSpans) {
            if (exactStaticTypeString(span.type, sourceFile) === undefined) {
                visit(span.type);
            }
        }
    };
    visit(sourceFile);
    return constructions;
}
function exactTemplateTypeConstruction(node, sourceFile) {
    let value = node.head.text;
    const literalRanges = [sourceRange(node.head, sourceFile)];
    for (const span of node.templateSpans) {
        const exact = exactStaticTypeString(span.type, sourceFile);
        if (!exact)
            return undefined;
        value += exact.value + span.literal.text;
        literalRanges.push(...exact.literalRanges, sourceRange(span.literal, sourceFile));
    }
    return {
        index: node.getStart(sourceFile),
        leftBoundaryKnown: true,
        literalRanges,
        rightBoundaryKnown: true,
        value,
    };
}
function exactStaticTypeString(node, sourceFile) {
    if (typescript_1.default.isParenthesizedTypeNode(node)) {
        return exactStaticTypeString(node.type, sourceFile);
    }
    if (typescript_1.default.isTemplateLiteralTypeNode(node)) {
        const construction = exactTemplateTypeConstruction(node, sourceFile);
        return construction
            ? {
                literalRanges: construction.literalRanges,
                value: construction.value,
            }
            : undefined;
    }
    if (node.kind === typescript_1.default.SyntaxKind.UndefinedKeyword) {
        return {
            literalRanges: [sourceRange(node, sourceFile)],
            value: 'undefined',
        };
    }
    if (!typescript_1.default.isLiteralTypeNode(node))
        return undefined;
    const literal = node.literal;
    let value;
    if (typescript_1.default.isStringLiteralLike(literal)) {
        value = literal.text;
    }
    else if (typescript_1.default.isNumericLiteral(literal)) {
        value = String(Number(literal.text));
    }
    else if (typescript_1.default.isBigIntLiteral(literal)) {
        value = BigInt(literal.text.replace(/n$/u, '')).toString();
    }
    else if (literal.kind === typescript_1.default.SyntaxKind.TrueKeyword) {
        value = 'true';
    }
    else if (literal.kind === typescript_1.default.SyntaxKind.FalseKeyword) {
        value = 'false';
    }
    else if (literal.kind === typescript_1.default.SyntaxKind.NullKeyword) {
        value = 'null';
    }
    else if (typescript_1.default.isPrefixUnaryExpression(literal) &&
        literal.operator === typescript_1.default.SyntaxKind.MinusToken &&
        (typescript_1.default.isNumericLiteral(literal.operand) ||
            typescript_1.default.isBigIntLiteral(literal.operand))) {
        value = typescript_1.default.isBigIntLiteral(literal.operand)
            ? (-BigInt(literal.operand.text.replace(/n$/u, ''))).toString()
            : String(-Number(literal.operand.text));
    }
    return value === undefined
        ? undefined
        : {
            literalRanges: [sourceRange(literal, sourceFile)],
            value,
        };
}
function staticallyKnownTemplateTypeRuns(node, sourceFile) {
    const constructionIndex = node.getStart(sourceFile);
    return collectStaticStringRuns((appendStatic, appendDynamic) => {
        appendStatic(node.head.text, [sourceRange(node.head, sourceFile)], constructionIndex);
        for (const span of node.templateSpans) {
            const exact = exactStaticTypeString(span.type, sourceFile);
            if (exact) {
                appendStatic(exact.value, exact.literalRanges, constructionIndex);
            }
            else {
                appendDynamic();
            }
            appendStatic(span.literal.text, [sourceRange(span.literal, sourceFile)], constructionIndex);
        }
    });
}
function collectStaticStringRuns(populate) {
    const runs = [];
    let current;
    let nextLeftBoundaryKnown = true;
    const appendStatic = (value, literalRanges, index) => {
        current ??= {
            index,
            leftBoundaryKnown: nextLeftBoundaryKnown,
            literalRanges: [],
            value: '',
        };
        current.value += value;
        current.literalRanges.push(...literalRanges);
    };
    const finish = (rightBoundaryKnown) => {
        if (current && current.value.length > 0) {
            runs.push({ ...current, rightBoundaryKnown });
        }
        current = undefined;
    };
    const appendDynamic = () => {
        finish(false);
        nextLeftBoundaryKnown = false;
    };
    populate(appendStatic, appendDynamic);
    finish(true);
    return runs;
}
function staticallyKnownStringRuns(node, sourceFile) {
    return collectStaticStringRuns((appendStatic, appendDynamic) => {
        const flatten = (expression) => {
            const unwrapped = unwrapStaticStringExpression(expression);
            if (typescript_1.default.isStringLiteralLike(unwrapped)) {
                appendStatic(unwrapped.text, runtimeStringLiteralRanges(unwrapped, sourceFile), unwrapped.getStart(sourceFile));
                return;
            }
            if (typescript_1.default.isTemplateExpression(unwrapped)) {
                appendStatic(unwrapped.head.text, [sourceRange(unwrapped.head, sourceFile)], unwrapped.getStart(sourceFile));
                for (const span of unwrapped.templateSpans) {
                    flatten(span.expression);
                    appendStatic(span.literal.text, [sourceRange(span.literal, sourceFile)], span.literal.getStart(sourceFile));
                }
                return;
            }
            if (isStringConcatenation(unwrapped)) {
                flatten(unwrapped.left);
                flatten(unwrapped.right);
                return;
            }
            appendDynamic();
        };
        flatten(node);
    });
}
// A word character is also a namespace-continuation character. Padding an
// unknown adjacent runtime value with one lets the shared identity matcher
// make the conservative boundary decision without duplicating its patterns.
const unknownIdentityNeighbor = '_';
function constructedModuleIdentityMatches(constructions, module) {
    const matches = [];
    for (const construction of constructions) {
        const leftPadding = construction.leftBoundaryKnown
            ? ''
            : unknownIdentityNeighbor;
        const rightPadding = construction.rightBoundaryKnown
            ? ''
            : unknownIdentityNeighbor;
        const observedValue = `${leftPadding}${construction.value}${rightPadding}`;
        const constructionStart = leftPadding.length;
        const constructionEnd = constructionStart + construction.value.length;
        const constructionMatches = moduleIdentityMatches(observedValue, module).filter((identityMatch) => identityMatch.index >= constructionStart &&
            identityMatch.index + identityMatch.value.length <= constructionEnd);
        for (const match of constructionMatches) {
            matches.push({
                index: construction.index,
                value: match.value,
            });
        }
    }
    return matches;
}
function evaluateStaticString(node) {
    if (typescript_1.default.isStringLiteralLike(node))
        return node.text;
    const expression = unwrapStaticStringExpression(node);
    if (expression !== node)
        return evaluateStaticString(expression);
    if (typescript_1.default.isTemplateExpression(node)) {
        let value = node.head.text;
        for (const span of node.templateSpans) {
            const expression = evaluateStaticString(span.expression);
            if (expression === undefined)
                return undefined;
            value += expression + span.literal.text;
        }
        return value;
    }
    if (isStringConcatenation(node)) {
        const left = evaluateStaticString(node.left);
        const right = evaluateStaticString(node.right);
        return left === undefined || right === undefined ? undefined : left + right;
    }
    return undefined;
}
function unwrapStaticStringExpression(node) {
    let expression = node;
    while (typescript_1.default.isParenthesizedExpression(expression) ||
        typescript_1.default.isAsExpression(expression) ||
        typescript_1.default.isTypeAssertionExpression(expression) ||
        typescript_1.default.isSatisfiesExpression(expression) ||
        typescript_1.default.isNonNullExpression(expression)) {
        expression = expression.expression;
    }
    return expression;
}
function runtimeStringLiteralRanges(node, sourceFile) {
    const ranges = [];
    // Mirror evaluateStaticString's runtime-expression grammar. Type children of
    // wrappers are source occurrences, not tokens owned by the runtime value.
    const append = (current) => {
        ranges.push(sourceRange(current, sourceFile));
    };
    const visit = (current) => {
        if (typescript_1.default.isStringLiteralLike(current)) {
            append(current);
            return;
        }
        const expression = unwrapStaticStringExpression(current);
        if (expression !== current) {
            visit(expression);
            return;
        }
        if (typescript_1.default.isTemplateExpression(expression)) {
            append(expression.head);
            for (const span of expression.templateSpans) {
                visit(span.expression);
                append(span.literal);
            }
            return;
        }
        if (isStringConcatenation(expression)) {
            visit(expression.left);
            visit(expression.right);
        }
    };
    visit(node);
    return ranges;
}
function sourceRange(node, sourceFile) {
    return {
        end: node.getEnd(),
        start: node.getStart(sourceFile),
    };
}
function isStringConcatenation(node) {
    return (typescript_1.default.isBinaryExpression(node) &&
        node.operatorToken.kind === typescript_1.default.SyntaxKind.PlusToken);
}
function scriptKind(repoPath) {
    switch ((0, node_path_1.extname)(repoPath)) {
        case '.js':
        case '.cjs':
        case '.mjs':
            return typescript_1.default.ScriptKind.JS;
        case '.jsx':
            return typescript_1.default.ScriptKind.JSX;
        case '.tsx':
            return typescript_1.default.ScriptKind.TSX;
        default:
            return typescript_1.default.ScriptKind.TS;
    }
}
function moduleGlueMatch(source, repoPath, module) {
    const names = module.glueNames.filter(Boolean).map(escapeRegExp);
    if (names.length === 0)
        return undefined;
    const role = `(?:${glueRoles.join('|')})`;
    const pattern = new RegExp(`\\b(?:\\w*(?:${names.join('|')})[-_]?${role}|\\w*${role}[-_]?(?:${names.join('|')}))\\b`, 'iu');
    const sourceMatch = pattern.exec(source);
    if (sourceMatch)
        return { index: sourceMatch.index, value: sourceMatch[0] };
    const normalizedPath = repoPath.replaceAll('-', '').replaceAll('_', '');
    for (const name of module.glueNames) {
        for (const glueRole of glueRoles) {
            if (normalizedPath
                .toLocaleLowerCase('en-US')
                .includes(`${name.toLocaleLowerCase('en-US')}${glueRole.toLocaleLowerCase('en-US')}`) ||
                normalizedPath
                    .toLocaleLowerCase('en-US')
                    .includes(`${glueRole.toLocaleLowerCase('en-US')}${name.toLocaleLowerCase('en-US')}`)) {
                return { index: 0, value: repoPath };
            }
        }
    }
    return undefined;
}
function copiedModuleGuardMatch(source, modules) {
    const proseMatch = copiedGuardProse.exec(source);
    if (proseMatch)
        return { index: proseMatch.index };
    for (const assertion of source.matchAll(/\b(?:assert\.)?doesNotMatch\s*\(/gu)) {
        const index = assertion.index;
        const callEnd = source.indexOf(');', index);
        const call = source
            .slice(index, callEnd === -1 ? index + 2_000 : callEnd + 2)
            .replaceAll('\\', '');
        if (!/doesNotMatch\s*\(\s*(?:source|genericPress)\s*,/u.test(call)) {
            continue;
        }
        for (const module of modules) {
            if (moduleIdentityMatches(call, module).length > 0)
                return { index };
            if (module.glueNames.some((name) => new RegExp(`\\b${escapeRegExp(name)}_`, 'iu').test(call))) {
                return { index };
            }
        }
    }
    return undefined;
}
function pascalCase(value) {
    return value
        .split(/[^a-zA-Z0-9]+/u)
        .filter(Boolean)
        .map((part) => `${part[0]?.toUpperCase() ?? ''}${part.slice(1)}`)
        .join('');
}
function unique(values) {
    return [...new Set(values.filter(Boolean))].toSorted();
}
function add(violations, file, line, ruleId, moduleDirectory, message) {
    violations.push({ file, line, message, moduleDirectory, ruleId });
}
function lineNumber(source, index) {
    return source.slice(0, index).split('\n').length;
}
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
function normalizePath(value) {
    return value.replaceAll('\\', '/');
}
// ---------------------------------------------------------------------------
// First-party name law (GUARD-WIDEN). Generic code never names a declared
// application's vocabulary.
//
// PRESS006 learns a module's names by pattern from its definition.ts, so it
// misses every template-built ID (purchase_order, shipment, vendor_bill...).
// This layer reads the vocabulary from the compiled first-party release
// instead, and also observes field names, file names, imports from
// packages/domain, and one engine naming another. Today's occurrences are
// frozen per file and per name in a baseline that may only shrink.
// ---------------------------------------------------------------------------
exports.NAME_LAW_POLICY_PATH = 'test/architecture/first-party-names.policy.json';
exports.NAME_LAW_BASELINE_PATH = 'test/architecture/first-party-names.baseline.json';
exports.ENGINES_MANIFEST_PATH = 'test/architecture/engines.manifest.json';
/**
 * An applied migration can never change, so its row is frozen rather than
 * owned by a conversion packet: owner HISTORY, no expiry, pinned to the
 * file's checksum. A frozen row admits only those exact bytes; a NEW
 * migration has no row, so a first-party name in it is still refused.
 */
exports.FROZEN_MIGRATION_OWNER = 'HISTORY';
const migrationDirectory = 'db/migrations/';
function fileSha256(path) {
    return (0, node_crypto_1.createHash)('sha256').update((0, node_fs_1.readFileSync)(path)).digest('hex');
}
const inactiveNameLaw = Object.freeze({
    active: false,
    expired: Object.freeze([]),
    filesRead: 0,
    observations: Object.freeze({}),
    slack: Object.freeze([]),
    vocabulary: Object.freeze([]),
});
const nameLawExtensions = new Set([
    '.cjs',
    '.cts',
    '.js',
    '.jsx',
    '.mjs',
    '.mts',
    '.sql',
    '.ts',
    '.tsx',
]);
function isNameLawRule(ruleId) {
    return ruleId >= 'PRESS010';
}
/**
 * Every exact occurrence of a ratified engine ID becomes spaces of the same
 * length, so offsets (and line numbers) are unchanged and no name inside the
 * ID is observed. Only the whole ID is exempt: the same name anywhere else in
 * the file is still counted.
 */
function blankRatified(text, ids) {
    let result = text;
    for (const id of ids) {
        // Whole IDs only: a longer ID that merely starts with a ratified one is
        // not exempt.
        const whole = new RegExp(`(?<![A-Za-z0-9_.:-])${id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}(?![A-Za-z0-9_.-])`, 'gu');
        result = result.replace(whole, (found) => ' '.repeat(found.length));
    }
    return result;
}
/** Every name one file's code (comments aside) and path spell. */
function observeNames(source, repoPath, { engines, external, owners, policy, vocabulary }) {
    const sourceFile = parseScriptSource(source, repoPath);
    const text = blankRatified(withoutComments(source, sourceFile), policy.ratifiedEngineIds);
    const owner = owners.get(repoPath);
    const keys = new Map();
    const observe = (key, index, ruleId, message) => {
        const prior = keys.get(key);
        if (prior) {
            prior.count += 1;
            return;
        }
        keys.set(key, {
            count: 1,
            line: index < 0 ? 1 : lineNumber(source, index),
            message,
            ruleId,
        });
    };
    const scopeRoot = policy.scope.find((directory) => repoPath.startsWith(`${directory}/`));
    const pathText = repoPath
        .slice(scopeRoot === undefined ? 0 : scopeRoot.length + 1)
        .replace(/\.[a-z]+$/u, '')
        .replaceAll(/[/.]/gu, ' ')
        .replaceAll('-', '_');
    // A static string construction owns its literal tokens: its completed
    // value (or each statically known run) is matched instead, so
    // 'purchase' + '_order' is one purchase_order and nothing is counted twice.
    const constructions = staticallyConstructedStrings(source, repoPath);
    const hits = [
        ...nameHits(text, vocabulary, true).filter((hit) => !constructions.some((construction) => construction.literalRanges.some((range) => hit.index >= range.start && hit.index < range.end))),
        ...constructions.flatMap((construction) => nameHits(blankRatified(construction.value, policy.ratifiedEngineIds), vocabulary, true).map((hit) => ({
            ...hit,
            index: construction.index,
        }))),
        ...nameHits(pathText, vocabulary, false).map((hit) => ({
            ...hit,
            index: -1,
        })),
    ];
    for (const hit of hits) {
        if (external.has(`${repoPath}\u0000${hit.entry.name}`))
            continue;
        const observation = observationFor(hit.entry, owner, engines);
        if (observation === undefined)
            continue;
        observe(`${observation.layer}:${hit.entry.engine ?? hit.entry.name}`, hit.index, observation.ruleId, observation.message);
    }
    for (const imported of domainImports(sourceFile, repoPath)) {
        observe(`import:${imported.target}#${imported.binding}`, imported.index, 'PRESS013_DOMAIN_IMPORT', `generic code imports ${imported.binding} from ${imported.target}`);
    }
    return keys;
}
/**
 * GENERAL-BLOCK-1: counts the document and field names one file spells, with
 * the vocabulary of the release at `root`. Engines and imports are not counted.
 */
function documentNameCounter(root) {
    const policy = parsePolicy(readJson(root, exports.NAME_LAW_POLICY_PATH));
    const engines = parseEngines(readJson(root, exports.ENGINES_MANIFEST_PATH));
    const context = {
        engines,
        external: new Set(policy.externalNames.map((entry) => `${entry.file}\u0000${entry.name}`)),
        owners: new Map(),
        policy,
        vocabulary: buildVocabulary(policy.vocabularySources.map((source) => readJson(root, source)), policy, engines),
    };
    return (repoPath, source) => new Map(policy.scope.some((directory) => repoPath.startsWith(`${directory}/`))
        ? [...observeNames(source, repoPath, context)].flatMap(([key, { count }]) => /^(?:name|field):/u.test(key) ? [[key, count]] : [])
        : []);
}
function checkNameLaw(root, violations, scanned) {
    const inputs = [
        exports.NAME_LAW_POLICY_PATH,
        exports.NAME_LAW_BASELINE_PATH,
        exports.ENGINES_MANIFEST_PATH,
    ];
    const present = inputs.filter((path) => (0, node_fs_1.existsSync)((0, node_path_1.join)(root, path)));
    if (present.length === 0)
        return inactiveNameLaw;
    const refuse = (file, message) => {
        add(violations, file, 1, 'PRESS010_NAME_LAW_INPUT', null, message);
        return { ...inactiveNameLaw, active: true };
    };
    for (const path of inputs) {
        if (!present.includes(path)) {
            return refuse(path, `name law input ${path} is missing`);
        }
    }
    let policy;
    let engines;
    let baseline;
    try {
        policy = parsePolicy(readJson(root, exports.NAME_LAW_POLICY_PATH));
        engines = parseEngines(readJson(root, exports.ENGINES_MANIFEST_PATH));
        baseline = parseNameLawBaseline(readJson(root, exports.NAME_LAW_BASELINE_PATH));
    }
    catch (error) {
        return refuse(exports.NAME_LAW_POLICY_PATH, `name law input is malformed: ${error instanceof Error ? error.message : String(error)}`);
    }
    const owners = new Map();
    for (const engine of engines) {
        for (const file of engine.files) {
            if (!(0, node_fs_1.existsSync)((0, node_path_1.join)(root, file))) {
                return refuse(exports.ENGINES_MANIFEST_PATH, `engine ${engine.id} owns ${file}, which does not exist`);
            }
            const prior = owners.get(file);
            if (prior !== undefined) {
                return refuse(exports.ENGINES_MANIFEST_PATH, `${file} is owned by both engine ${prior} and engine ${engine.id}`);
            }
            owners.set(file, engine.id);
        }
    }
    const sources = [];
    for (const source of policy.vocabularySources) {
        if (!(0, node_fs_1.existsSync)((0, node_path_1.join)(root, source))) {
            return refuse(source, `vocabulary source ${source} is missing`);
        }
        scanned.add((0, node_path_1.join)(root, source));
        sources.push(readJson(root, source));
    }
    const vocabulary = buildVocabulary(sources, policy, engines);
    const names = new Set([...vocabulary.byWords.values()].map((entry) => entry.name));
    const missing = policy.requiredNames.filter((name) => !names.has(name));
    if (missing.length > 0) {
        return refuse(policy.vocabularySources[0] ?? exports.NAME_LAW_POLICY_PATH, `vocabulary does not declare required first-party name(s) ${missing.join(', ')}`);
    }
    const external = new Set(policy.externalNames.map((entry) => `${entry.file}\u0000${entry.name}`));
    const observed = new Map();
    if (policy.scope.length === 0) {
        return refuse(exports.NAME_LAW_POLICY_PATH, 'the name-law scope is empty');
    }
    for (const directory of policy.scope) {
        if (!(0, node_fs_1.existsSync)((0, node_path_1.join)(root, directory))) {
            return refuse(exports.NAME_LAW_POLICY_PATH, `name-law scope root ${directory} does not exist`);
        }
    }
    const unclassified = unclassifiedSourceRoots(root, policy);
    if (unclassified.length > 0) {
        return refuse(exports.NAME_LAW_POLICY_PATH, `${unclassified.join(', ')} is neither in the name-law scope nor excluded; classify it in the policy`);
    }
    const files = policy.scope
        .flatMap((directory) => nameLawFilesBelow((0, node_path_1.join)(root, directory)))
        .sort();
    const context = { engines, external, owners, policy, vocabulary };
    for (const file of files) {
        scanned.add(file);
        const repoPath = normalizePath((0, node_path_1.relative)(root, file));
        const keys = observeNames((0, node_fs_1.readFileSync)(file, 'utf8'), repoPath, context);
        if (keys.size > 0)
            observed.set(repoPath, keys);
    }
    for (const [file, row] of Object.entries(baseline.files)) {
        const path = (0, node_path_1.join)(root, file);
        if (row.sha256 === undefined || !(0, node_fs_1.existsSync)(path))
            continue;
        if (fileSha256(path) !== row.sha256) {
            add(violations, file, 1, 'PRESS010_NAME_LAW_INPUT', null, `frozen migration row ${file} no longer matches its checksum; an applied migration never changes`);
        }
    }
    const slack = [];
    for (const [file, keys] of observed) {
        const allowed = baseline.files[file]?.names ?? {};
        for (const [key, observation] of keys) {
            const allowance = allowed[key];
            if (allowance === undefined) {
                add(violations, file, observation.line, observation.ruleId, null, `${observation.message} (${key} x${String(observation.count)}, not in the baseline)`);
            }
            else if (observation.count > allowance) {
                add(violations, file, observation.line, 
                // A rise on an import key stays refused in build mode, like a new
                // import (PRESS013 is never report-only).
                key.startsWith('import:')
                    ? 'PRESS013_DOMAIN_IMPORT'
                    : 'PRESS015_BASELINE_RISE', null, `${key} rose from ${String(allowance)} to ${String(observation.count)}; the baseline only shrinks`);
            }
            else if (observation.count < allowance) {
                slack.push({
                    baseline: allowance,
                    file,
                    key,
                    observed: observation.count,
                });
            }
        }
    }
    const today = new Date().toISOString().slice(0, 10);
    const expired = [];
    for (const [file, row] of Object.entries(baseline.files)) {
        if (row.expires !== null && row.expires < today) {
            expired.push({ expires: row.expires, file, owner: row.owner });
        }
        const keys = observed.get(file);
        for (const [key, allowance] of Object.entries(row.names)) {
            if (keys?.has(key) !== true) {
                slack.push({ baseline: allowance, file, key, observed: 0 });
            }
        }
    }
    return Object.freeze({
        active: true,
        expired: Object.freeze(expired),
        filesRead: files.length,
        observations: Object.freeze(Object.fromEntries([...observed].map(([file, keys]) => [
            file,
            Object.freeze(Object.fromEntries([...keys]
                .toSorted(([left], [right]) => left.localeCompare(right))
                .map(([key, observation]) => [key, observation.count]))),
        ]))),
        slack: Object.freeze(slack.toSorted((left, right) => `${left.file}\u0000${left.key}`.localeCompare(`${right.file}\u0000${right.key}`))),
        vocabulary: Object.freeze([...names].toSorted()),
    });
}
function observationFor(entry, owner, engines) {
    if (entry.engine !== undefined) {
        if (engineNameAllowed(entry.engine, owner, engines))
            return undefined;
        return {
            layer: 'engine',
            message: owner === undefined
                ? `generic code names engine ${entry.engine} outside its own files`
                : `engine ${owner} names engine ${entry.engine}`,
            ruleId: 'PRESS014_ENGINE_NAME',
        };
    }
    const layer = layerOfKind(entry.kind);
    if (layer === undefined)
        return undefined;
    return layer === 'field'
        ? {
            layer,
            message: `generic code names first-party field ${entry.name}`,
            ruleId: 'PRESS012_FIRST_PARTY_FIELD',
        }
        : {
            layer,
            message: `generic code names first-party ${entry.kind} ${entry.name}`,
            ruleId: 'PRESS011_FIRST_PARTY_NAME',
        };
}
function layerOfKind(kind) {
    switch (kind) {
        case 'field':
            return 'field';
        case 'engine':
            return undefined;
        case 'capability':
        case 'entity':
        case 'module':
        case 'module-word':
        case 'operation':
        case 'query':
            return 'name';
    }
}
/**
 * An engine's name is always allowed in its own files. Inside another engine's
 * files it never is. In other generic code an `exclusive` engine (booking,
 * billing) may not be named; an `engines-only` engine's name is platform
 * vocabulary there and only the cross-engine rule applies to it.
 */
function engineNameAllowed(named, owner, engines) {
    if (owner === named)
        return true;
    if (owner !== undefined)
        return false;
    return (engines.find((engine) => engine.id === named)?.nameScope === 'engines-only');
}
function buildVocabulary(sources, policy, engines) {
    const entries = new Map();
    const platformOwned = policy.platformOwned.map((entry) => entry.name);
    const idPrefixes = new Set();
    const addName = (name, kind, engine) => {
        if (engine === undefined &&
            platformOwned.some((owned) => name === owned || name.startsWith(`${owned}_`))) {
            return;
        }
        const words = name.split('_').filter(Boolean);
        const key = words.join(' ');
        if (words.length === 0 || entries.has(key))
            return;
        entries.set(key, { engine, kind, name, words });
    };
    for (const engine of engines) {
        for (const name of engine.names)
            addName(name, 'engine', engine.id);
    }
    const collections = [
        ['fields', 'fieldId', 'field'],
        ['operations', 'operationId', 'operation'],
        ['queries', 'queryId', 'query'],
        ['entities', 'entityId', 'entity'],
        ['capabilityRequirements', 'capabilityId', 'capability'],
        ['modules', 'moduleId', 'module'],
    ];
    for (const source of sources) {
        const release = asRecord(source, 'vocabulary source');
        const namespace = asRecord(release.package, 'vocabulary package').namespace;
        if (typeof namespace === 'string') {
            const rootSegment = namespace.split('.')[0];
            if (rootSegment)
                idPrefixes.add(rootSegment);
        }
        for (const [collection, idKey, kind] of collections) {
            const rows = release[collection];
            if (!Array.isArray(rows)) {
                throw new Error(`vocabulary source has no ${collection} array`);
            }
            for (const row of rows) {
                const id = asRecord(row, collection)[idKey];
                const local = typeof id === 'string'
                    ? /^[^:]+:[a-z_]+\.([a-z][a-z0-9_]*)$/u.exec(id)?.[1]
                    : undefined;
                if (local === undefined) {
                    throw new Error(`${collection} row has no canonical ${idKey}`);
                }
                addName(local, kind);
            }
        }
    }
    for (const word of policy.moduleWords)
        addName(word, 'module-word');
    return {
        byWords: entries,
        idPrefixes: [...idPrefixes],
        maxWords: Math.max(1, ...[...entries.values()].map((entry) => entry.words.length)),
        ordinary: new Set(policy.ordinaryWords),
    };
}
/**
 * Longest known name first, across snake, camel, Pascal and kebab spellings,
 * with a plural last word. A single word that is also ordinary English is a
 * name only in ID position: right after `<namespace root>.` or `:<kind>.`.
 */
function nameHits(text, vocabulary, allowIdPosition) {
    const hits = [];
    const idPosition = new RegExp(`(?::[a-z_]+\\.|\\b(?:${vocabulary.idPrefixes.map(escapeRegExp).join('|') || '(?!)'})\\.)$`, 'u');
    // A token continues across '-' so kebab spellings (purchase-order) are one
    // name, as in file names and CSS-style strings.
    for (const token of text.matchAll(/[A-Za-z0-9_]+(?:-[A-Za-z0-9_]+)*/gu)) {
        const words = identifierWords(token[0]);
        const tokenInIdPosition = allowIdPosition &&
            idPosition.test(text.slice(Math.max(0, token.index - 64), token.index));
        let position = 0;
        while (position < words.length) {
            let matched = 0;
            for (let length = Math.min(vocabulary.maxWords, words.length - position); length >= 1; length -= 1) {
                const entry = lookupWords(vocabulary, words.slice(position, position + length));
                if (entry === undefined)
                    continue;
                if (entry.words.length === 1 &&
                    vocabulary.ordinary.has(entry.name) &&
                    !(tokenInIdPosition && position === 0)) {
                    continue;
                }
                hits.push({ entry, index: token.index });
                matched = length;
                break;
            }
            position += matched === 0 ? 1 : matched;
        }
    }
    return hits;
}
function lookupWords(vocabulary, words) {
    const exact = vocabulary.byWords.get(words.join(' '));
    if (exact)
        return exact;
    const last = words.at(-1) ?? '';
    const stem = words.slice(0, -1);
    for (const singular of [
        last.endsWith('es') ? last.slice(0, -2) : undefined,
        last.endsWith('s') ? last.slice(0, -1) : undefined,
    ]) {
        if (singular === undefined || singular.length < 3)
            continue;
        const entry = vocabulary.byWords.get([...stem, singular].join(' '));
        if (entry)
            return entry;
    }
    return undefined;
}
function identifierWords(token) {
    return token
        .replaceAll(/([a-z0-9])([A-Z])/gu, '$1 $2')
        .replaceAll(/([A-Z]+)([A-Z][a-z])/gu, '$1 $2')
        .split(/[\s_-]+/u)
        .filter(Boolean)
        .map((word) => word.toLowerCase());
}
/**
 * One observation per imported binding, so widening a baselined import
 * (`{ a }` to `{ a, b }`) is a new row. A namespace or `export *` is `*`, a
 * default import `default`, a side-effect import `side-effect`, and a dynamic
 * `import()` or `require()` (quoted or backtick) `import()` / `require()`.
 */
function domainImports(sourceFile, repoPath) {
    if (sourceFile === undefined)
        return [];
    const imports = [];
    const targetOf = (specifier) => {
        if (specifier === '@north-star/domain' ||
            specifier.startsWith('@north-star/domain/')) {
            return specifier;
        }
        if (!specifier.startsWith('.'))
            return undefined;
        const resolved = normalizePath((0, node_path_1.join)(repoPath.split('/').slice(0, -1).join('/'), specifier));
        return resolved.startsWith('packages/domain/')
            ? resolved.replace(/\.[a-z]+$/u, '')
            : undefined;
    };
    const record = (node, specifier, bindings) => {
        if (specifier === undefined ||
            !(typescript_1.default.isStringLiteral(specifier) ||
                typescript_1.default.isNoSubstitutionTemplateLiteral(specifier))) {
            return;
        }
        const target = targetOf(specifier.text);
        if (target === undefined)
            return;
        const index = node.getStart(sourceFile);
        for (const binding of bindings)
            imports.push({ binding, index, target });
    };
    const visit = (node) => {
        if (typescript_1.default.isImportDeclaration(node)) {
            const clause = node.importClause;
            const bindings = [];
            if (clause === undefined)
                bindings.push('side-effect');
            if (clause?.name)
                bindings.push('default');
            const named = clause?.namedBindings;
            if (named && typescript_1.default.isNamespaceImport(named))
                bindings.push('*');
            if (named && typescript_1.default.isNamedImports(named)) {
                for (const element of named.elements) {
                    bindings.push((element.propertyName ?? element.name).text);
                }
            }
            record(node, node.moduleSpecifier, bindings);
        }
        else if (typescript_1.default.isExportDeclaration(node)) {
            const clause = node.exportClause;
            record(node, node.moduleSpecifier, clause && typescript_1.default.isNamedExports(clause)
                ? clause.elements.map((element) => (element.propertyName ?? element.name).text)
                : ['*']);
        }
        else if (typescript_1.default.isImportEqualsDeclaration(node) &&
            typescript_1.default.isExternalModuleReference(node.moduleReference)) {
            record(node, node.moduleReference.expression, ['require()']);
        }
        else if (typescript_1.default.isCallExpression(node)) {
            if (node.expression.kind === typescript_1.default.SyntaxKind.ImportKeyword) {
                record(node, node.arguments[0], ['import()']);
            }
            else if (typescript_1.default.isIdentifier(node.expression) &&
                node.expression.text === 'require') {
                record(node, node.arguments[0], ['require()']);
            }
        }
        else if (typescript_1.default.isImportTypeNode(node) &&
            typescript_1.default.isLiteralTypeNode(node.argument)) {
            record(node, node.argument.literal, ['import()']);
        }
        typescript_1.default.forEachChild(node, visit);
    };
    visit(sourceFile);
    return imports;
}
function parseScriptSource(source, repoPath) {
    if (!staticStringSourceExtensions.has((0, node_path_1.extname)(repoPath)))
        return undefined;
    return typescript_1.default.createSourceFile(repoPath, source, typescript_1.default.ScriptTarget.Latest, true, scriptKind(repoPath));
}
/**
 * Every `packages/<name>/src` and `apps/<name>/src` is classified: in the
 * scope, or excluded with a reason. A new package is refused until it is.
 */
function unclassifiedSourceRoots(root, policy) {
    const classified = new Set([...policy.scope, ...policy.excluded]);
    const unclassified = [];
    for (const parent of ['apps', 'packages']) {
        const directory = (0, node_path_1.join)(root, parent);
        if (!(0, node_fs_1.existsSync)(directory))
            continue;
        for (const entry of (0, node_fs_1.readdirSync)(directory, { withFileTypes: true })) {
            const candidate = `${parent}/${entry.name}/src`;
            if (entry.isDirectory() &&
                (0, node_fs_1.existsSync)((0, node_path_1.join)(root, candidate)) &&
                !classified.has(candidate)) {
                unclassified.push(candidate);
            }
        }
    }
    return unclassified.toSorted();
}
function withoutComments(source, sourceFile) {
    if (sourceFile === undefined) {
        return source
            .replaceAll(/\/\*[\s\S]*?\*\//gu, blank)
            .replaceAll(/--[^\n]*/gu, blank);
    }
    const ranges = new Map();
    const collect = (position) => {
        for (const range of [
            ...(typescript_1.default.getLeadingCommentRanges(source, position) ?? []),
            ...(typescript_1.default.getTrailingCommentRanges(source, position) ?? []),
        ]) {
            ranges.set(range.pos, range.end);
        }
    };
    const visit = (node) => {
        collect(node.getFullStart());
        collect(node.getEnd());
        for (const child of node.getChildren(sourceFile))
            visit(child);
    };
    visit(sourceFile);
    const parts = [];
    let cursor = 0;
    for (const [start, end] of [...ranges].toSorted(([left], [right]) => left - right)) {
        if (start < cursor)
            continue;
        parts.push(source.slice(cursor, start), blank(source.slice(start, end)));
        cursor = end;
    }
    parts.push(source.slice(cursor));
    return parts.join('');
}
function blank(text) {
    return text.replaceAll(/[^\n]/gu, ' ');
}
function nameLawFilesBelow(directory) {
    const files = [];
    for (const entry of (0, node_fs_1.readdirSync)(directory, { withFileTypes: true })) {
        const path = (0, node_path_1.join)(directory, entry.name);
        if (entry.isDirectory()) {
            if (!ignoredDirectories.has(entry.name) && entry.name !== 'test') {
                files.push(...nameLawFilesBelow(path));
            }
        }
        else if (nameLawExtensions.has((0, node_path_1.extname)(entry.name)) &&
            !/\.test\.[a-z]+$/u.test(entry.name)) {
            files.push(path);
        }
    }
    return files;
}
function readJson(root, path) {
    return JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(root, path), 'utf8'));
}
function asRecord(value, label) {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new Error(`${label} is not an object`);
    }
    return value;
}
function stringList(value, label) {
    if (!Array.isArray(value) ||
        value.some((item) => typeof item !== 'string' || item.length === 0)) {
        throw new Error(`${label} is not a list of non-empty strings`);
    }
    return value;
}
function parsePolicy(value) {
    const policy = asRecord(value, 'policy');
    if (policy.version !== 1)
        throw new Error('policy version must be 1');
    const named = (key, fields) => {
        const rows = policy[key];
        if (!Array.isArray(rows))
            throw new Error(`policy ${key} is not a list`);
        return rows.map((row) => {
            const record = asRecord(row, `policy ${key} row`);
            for (const field of fields) {
                if (typeof record[field] !== 'string' || record[field] === '') {
                    throw new Error(`policy ${key} row lacks ${field}`);
                }
            }
            return record;
        });
    };
    return {
        excluded: named('excluded', ['path', 'reason']).map((row) => row.path ?? ''),
        externalNames: named('externalNames', ['file', 'name', 'reason']).map((row) => ({ file: row.file ?? '', name: row.name ?? '' })),
        moduleWords: stringList(policy.moduleWords, 'policy moduleWords'),
        ordinaryWords: stringList(policy.ordinaryWords, 'policy ordinaryWords'),
        platformOwned: named('platformOwned', ['name', 'reason']).map((row) => ({
            name: row.name ?? '',
        })),
        ratifiedEngineIds: policy.ratifiedEngineIds === undefined
            ? []
            : named('ratifiedEngineIds', ['id', 'reason']).map((row) => {
                const id = row.id ?? '';
                if (!/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+:[a-z][a-z0-9_.]*$/u.test(id)) {
                    throw new Error(`policy ratifiedEngineIds ${id} is not a namespaced engine ID`);
                }
                return id;
            }),
        requiredNames: stringList(policy.requiredNames, 'policy requiredNames'),
        scope: stringList(policy.scope, 'policy scope'),
        vocabularySources: stringList(policy.vocabularySources, 'policy vocabularySources'),
    };
}
function parseEngines(value) {
    const manifest = asRecord(value, 'engines manifest');
    if (manifest.version !== 1) {
        throw new Error('engines manifest version must be 1');
    }
    if (!Array.isArray(manifest.engines) || manifest.engines.length === 0) {
        throw new Error('engines manifest lists no engines');
    }
    const seen = new Set();
    return manifest.engines.map((row) => {
        const engine = asRecord(row, 'engine row');
        const id = engine.id;
        if (typeof id !== 'string' || !/^[a-z][a-z-]*$/u.test(id) || seen.has(id)) {
            throw new Error(`engine row has a missing or repeated id ${String(id)}`);
        }
        seen.add(id);
        if (engine.nameScope !== 'exclusive' &&
            engine.nameScope !== 'engines-only') {
            throw new Error(`engine ${id} nameScope must be exclusive or engines-only`);
        }
        if (stringList(engine.businesses, `engine ${id} businesses`).length < 3) {
            throw new Error(`engine ${id} names fewer than three businesses (rule 16)`);
        }
        if (engine.adr !== null && typeof engine.adr !== 'string') {
            throw new Error(`engine ${id} adr must be a path or null`);
        }
        const names = stringList(engine.names, `engine ${id} names`);
        if (names.length === 0)
            throw new Error(`engine ${id} declares no names`);
        if (!Array.isArray(engine.files)) {
            throw new Error(`engine ${id} files is not a list`);
        }
        return {
            files: stringList(engine.files, `engine ${id} files`),
            id,
            names,
            nameScope: engine.nameScope,
        };
    });
}
function parseNameLawBaseline(value) {
    const baseline = asRecord(value, 'baseline');
    if (baseline.version !== 1)
        throw new Error('baseline version must be 1');
    if (typeof baseline.measuredOn !== 'string') {
        throw new Error('baseline measuredOn must be a string');
    }
    const files = {};
    for (const [file, row] of Object.entries(asRecord(baseline.files, 'baseline files'))) {
        const entry = asRecord(row, `baseline ${file}`);
        if (typeof entry.owner !== 'string' || entry.owner === '') {
            throw new Error(`baseline ${file} has no owner packet`);
        }
        if (typeof entry.cluster !== 'string' || entry.cluster === '') {
            throw new Error(`baseline ${file} has no cluster`);
        }
        if (entry.expires !== null &&
            (typeof entry.expires !== 'string' ||
                !/^\d{4}-\d{2}-\d{2}$/u.test(entry.expires))) {
            throw new Error(`baseline ${file} expires must be YYYY-MM-DD or null`);
        }
        const names = {};
        for (const [key, count] of Object.entries(asRecord(entry.names, `baseline ${file} names`))) {
            if (!Number.isInteger(count) || count < 1) {
                throw new Error(`baseline ${file} ${key} must be a positive integer`);
            }
            names[key] = count;
        }
        const migration = file.startsWith(migrationDirectory);
        const frozen = entry.owner === exports.FROZEN_MIGRATION_OWNER;
        if (migration !== frozen) {
            throw new Error(`baseline ${file}: a migration row, and only a migration row, is owned by ${exports.FROZEN_MIGRATION_OWNER}`);
        }
        if (frozen &&
            (entry.expires !== null ||
                typeof entry.sha256 !== 'string' ||
                !/^[0-9a-f]{64}$/u.test(entry.sha256))) {
            throw new Error(`baseline ${file}: a frozen migration row has no expiry and carries the file's sha256`);
        }
        if (!frozen && entry.sha256 !== undefined) {
            throw new Error(`baseline ${file}: only a frozen migration row has a sha256`);
        }
        files[file] = {
            cluster: entry.cluster,
            expires: entry.expires,
            names,
            owner: entry.owner,
            ...(frozen ? { sha256: entry.sha256 } : {}),
        };
    }
    return { files, measuredOn: baseline.measuredOn, version: 1 };
}
/**
 * The only way the baseline is rewritten: every count drops to what is
 * observed, and a row observed zero times disappears. Refuses when any
 * observation exceeds its allowance or has none, so it can never raise one.
 */
function lowerNameLawBaseline(baseline, observations, mode = 'enforce') {
    const files = {};
    // BUILD-MODE-1: in report mode a rise or a new name keeps its allowance (or
    // stays absent) instead of refusing, so names that fell are still lowered.
    // Nothing is ever raised in either mode.
    for (const [file, keys] of mode === 'report'
        ? []
        : Object.entries(observations)) {
        for (const [key, count] of Object.entries(keys)) {
            const allowance = baseline.files[file]?.names[key];
            if (allowance === undefined || count > allowance) {
                throw new Error(`${file} ${key} is ${String(count)} against an allowance of ${String(allowance ?? 0)}; the baseline is never raised`);
            }
        }
    }
    for (const [file, row] of Object.entries(baseline.files).toSorted(([left], [right]) => left.localeCompare(right))) {
        const keys = observations[file] ?? {};
        const names = Object.fromEntries(Object.entries(row.names)
            .map(([key, allowance]) => [key, Math.min(allowance, keys[key] ?? 0)])
            .filter(([, count]) => count > 0)
            .toSorted(([left], [right]) => left.localeCompare(right)));
        if (Object.keys(names).length > 0) {
            // The committed key order, so a lowering diff shows only counts.
            files[file] = {
                owner: row.owner,
                cluster: row.cluster,
                expires: row.expires,
                ...(row.sha256 === undefined ? {} : { sha256: row.sha256 }),
                names,
            };
        }
    }
    return { version: 1, measuredOn: baseline.measuredOn, files };
}
function formatNameLaw(result) {
    if (!result.active)
        return [];
    let total = 0;
    for (const keys of Object.values(result.observations)) {
        for (const count of Object.values(keys))
            total += count;
    }
    const lines = [
        `name-law: ${String(total)} first-party name use(s) in ${String(Object.keys(result.observations).length)} of ${String(result.filesRead)} generic files, vocabulary of ${String(result.vocabulary.length)} names`,
    ];
    if (result.slack.length > 0) {
        lines.push(`name-law: ${String(result.slack.length)} baseline row(s) are above what is observed; lower them with \`corepack pnpm guard:lower-baseline\``, ...result.slack
            .slice(0, 20)
            .map((row) => `  ${row.file} ${row.key}: baseline ${String(row.baseline)}, observed ${String(row.observed)}`));
    }
    for (const row of result.expired) {
        lines.push(`name-law: ${row.file} (owner ${row.owner}) passed its expiry ${row.expires}`);
    }
    return lines;
}
