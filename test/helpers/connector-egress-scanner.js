"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EGRESS_GLOBALS = exports.EGRESS_MODULES = void 0;
exports.egressSites = egressSites;
/**
 * INT-1b egress scanner, used by `test/architecture/connector-egress-sites.test.ts`.
 * It finds every reference in one source text that can open an outbound
 * connection: a global `fetch`/`WebSocket`/`EventSource`/`XMLHttpRequest`
 * (bare, on any receiver but a `const` declared once in the file as an object
 * literal with no spread, or by element access), a declaration that takes one
 * of those names (shadowing is not resolved: the declaring file is listed),
 * and an import, re-export, `import x = require()`, dynamic `import()`,
 * `require()`, `module.require()` or `getBuiltinModule()` of an egress module
 * or one of its subpaths, with a string or a no-substitution template
 * specifier. A `default` binding of an egress module is the whole module.
 * Computed specifiers, `Reflect.get` and child processes are outside the
 * claim.
 */
const typescript_1 = __importDefault(require("typescript"));
/** Modules whose named imports can open an outbound connection. */
exports.EGRESS_MODULES = {
    'node:http': new Set([
        'request',
        'get',
        'Agent',
        'globalAgent',
        'ClientRequest',
    ]),
    'node:https': new Set(['request', 'get', 'Agent', 'globalAgent']),
    http: new Set(['request', 'get', 'Agent', 'globalAgent', 'ClientRequest']),
    https: new Set(['request', 'get', 'Agent', 'globalAgent']),
    'node:net': new Set(['connect', 'createConnection', 'Socket']),
    net: new Set(['connect', 'createConnection', 'Socket']),
    'node:tls': new Set(['connect', 'TLSSocket']),
    tls: new Set(['connect', 'TLSSocket']),
    'node:dgram': 'all',
    dgram: 'all',
    'node:http2': new Set(['connect']),
    http2: new Set(['connect']),
    undici: 'all',
    ws: 'all',
    '@anthropic-ai/sdk': 'all',
    openai: 'all',
};
exports.EGRESS_GLOBALS = new Set([
    'fetch',
    'WebSocket',
    'EventSource',
    'XMLHttpRequest',
]);
/** Egress references in one source text. */
function egressSites(path, text) {
    const file = typescript_1.default.createSourceFile(path, text, typescript_1.default.ScriptTarget.Latest, true);
    const found = [];
    // A receiver is exempt (`const o = { fetch: 1 }; o.fetch`) only when its ONE
    // declaration in the whole file is a `const` object literal with no spread:
    // a name declared twice, in any scope, is never exempt (shadowing).
    const declarations = new Map();
    const objectLiterals = new Set();
    const collect = (node) => {
        const name = node.name;
        if (name &&
            typescript_1.default.isIdentifier(name) &&
            (typescript_1.default.isVariableDeclaration(node) ||
                typescript_1.default.isParameter(node) ||
                typescript_1.default.isBindingElement(node) ||
                typescript_1.default.isFunctionDeclaration(node) ||
                typescript_1.default.isFunctionExpression(node) ||
                typescript_1.default.isClassDeclaration(node) ||
                typescript_1.default.isClassExpression(node) ||
                typescript_1.default.isEnumDeclaration(node) ||
                typescript_1.default.isModuleDeclaration(node) ||
                typescript_1.default.isImportClause(node) ||
                typescript_1.default.isImportSpecifier(node) ||
                typescript_1.default.isNamespaceImport(node) ||
                typescript_1.default.isImportEqualsDeclaration(node))) {
            declarations.set(name.text, (declarations.get(name.text) ?? 0) + 1);
            if (typescript_1.default.isVariableDeclaration(node) &&
                typescript_1.default.isVariableDeclarationList(node.parent) &&
                (node.parent.flags & typescript_1.default.NodeFlags.Const) !== 0 &&
                node.initializer &&
                typescript_1.default.isObjectLiteralExpression(node.initializer) &&
                !node.initializer.properties.some(typescript_1.default.isSpreadAssignment))
                objectLiterals.add(name.text);
        }
        typescript_1.default.forEachChild(node, collect);
    };
    collect(file);
    const exemptReceiver = (name) => objectLiterals.has(name) && declarations.get(name) === 1;
    /** The module's rule; a subpath (`undici/x`) takes its package's. */
    const moduleRule = (specifier) => {
        if (!specifier || !typescript_1.default.isStringLiteralLike(specifier))
            return undefined;
        const name = specifier.text;
        if (Object.hasOwn(exports.EGRESS_MODULES, name))
            return { name, rule: exports.EGRESS_MODULES[name] };
        const parent = Object.keys(exports.EGRESS_MODULES).find((module) => name.startsWith(`${module}/`));
        return parent ? { name, rule: 'all' } : undefined;
    };
    /** `default` of an egress module is the whole module. */
    const matches = (rule, binding) => rule === 'all' || binding === 'default' || rule.has(binding);
    const visit = (node) => {
        if (typescript_1.default.isImportDeclaration(node)) {
            const target = moduleRule(node.moduleSpecifier);
            const clause = node.importClause;
            if (target?.rule && clause && !clause.isTypeOnly) {
                const { name, rule } = target;
                if (clause.name)
                    found.push(`${name}:default`);
                const bindings = clause.namedBindings;
                if (bindings && typescript_1.default.isNamespaceImport(bindings))
                    found.push(`${name}:*`);
                if (bindings && typescript_1.default.isNamedImports(bindings))
                    for (const element of bindings.elements) {
                        const imported = (element.propertyName ?? element.name).text;
                        if (!element.isTypeOnly && matches(rule, imported))
                            found.push(`${name}:${imported}`);
                    }
            }
        }
        if (typescript_1.default.isExportDeclaration(node) && !node.isTypeOnly) {
            const target = moduleRule(node.moduleSpecifier);
            if (target?.rule) {
                const { name, rule } = target;
                const clause = node.exportClause;
                if (!clause || typescript_1.default.isNamespaceExport(clause))
                    found.push(`export ${name}:*`);
                else
                    for (const element of clause.elements) {
                        const exported = (element.propertyName ?? element.name).text;
                        if (!element.isTypeOnly && matches(rule, exported))
                            found.push(`export ${name}:${exported}`);
                    }
            }
        }
        if (typescript_1.default.isImportEqualsDeclaration(node) &&
            !node.isTypeOnly &&
            typescript_1.default.isExternalModuleReference(node.moduleReference)) {
            const target = moduleRule(node.moduleReference.expression);
            if (target?.rule)
                found.push(`import=${target.name}`);
        }
        if (typescript_1.default.isCallExpression(node) &&
            node.expression.kind === typescript_1.default.SyntaxKind.ImportKeyword) {
            const target = moduleRule(node.arguments[0]);
            if (target?.rule)
                found.push(`import(${target.name})`);
        }
        if (typescript_1.default.isCallExpression(node) &&
            ((typescript_1.default.isIdentifier(node.expression) &&
                node.expression.text === 'require') ||
                (typescript_1.default.isPropertyAccessExpression(node.expression) &&
                    (node.expression.name.text === 'getBuiltinModule' ||
                        node.expression.name.text === 'require')))) {
            const target = moduleRule(node.arguments[0]);
            if (target?.rule)
                found.push(`require(${target.name})`);
        }
        if (typescript_1.default.isIdentifier(node) && exports.EGRESS_GLOBALS.has(node.text)) {
            const parent = node.parent;
            const isPropertyName = (typescript_1.default.isPropertyAccessExpression(parent) && parent.name === node) ||
                (typescript_1.default.isPropertyAssignment(parent) && parent.name === node) ||
                (typescript_1.default.isMethodDeclaration(parent) && parent.name === node) ||
                (typescript_1.default.isPropertySignature(parent) && parent.name === node) ||
                (typescript_1.default.isPropertyDeclaration(parent) && parent.name === node);
            const isTypeOnly = typescript_1.default.isTypeQueryNode(parent) ||
                typescript_1.default.isTypeReferenceNode(parent) ||
                typescript_1.default.isQualifiedName(parent);
            // A declaration named `fetch` counts as a site of its own: the file that
            // shadows the global is listed, so shadowing never hides a real call.
            if (!isPropertyName && !isTypeOnly)
                found.push(`global:${node.text}`);
        }
        if (typescript_1.default.isPropertyAccessExpression(node) &&
            exports.EGRESS_GLOBALS.has(node.name.text) &&
            !(typescript_1.default.isIdentifier(node.expression) && exemptReceiver(node.expression.text)))
            found.push(`${node.expression.getText(file)}.${node.name.text}`);
        if (typescript_1.default.isElementAccessExpression(node) &&
            typescript_1.default.isStringLiteralLike(node.argumentExpression) &&
            exports.EGRESS_GLOBALS.has(node.argumentExpression.text))
            found.push(`[${node.argumentExpression.text}]`);
        typescript_1.default.forEachChild(node, visit);
    };
    visit(file);
    return found;
}
