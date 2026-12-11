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
import ts from 'typescript';

/** Modules whose named imports can open an outbound connection. */
export const EGRESS_MODULES: Readonly<
  Record<string, ReadonlySet<string> | 'all'>
> = {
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
export const EGRESS_GLOBALS = new Set([
  'fetch',
  'WebSocket',
  'EventSource',
  'XMLHttpRequest',
]);

/** Egress references in one source text. */
export function egressSites(path: string, text: string): string[] {
  const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  // A receiver is exempt (`const o = { fetch: 1 }; o.fetch`) only when its ONE
  // declaration in the whole file is a `const` object literal with no spread:
  // a name declared twice, in any scope, is never exempt (shadowing).
  const declarations = new Map<string, number>();
  const objectLiterals = new Set<string>();
  const collect = (node: ts.Node): void => {
    const name = (node as { name?: ts.Node }).name;
    if (
      name &&
      ts.isIdentifier(name) &&
      (ts.isVariableDeclaration(node) ||
        ts.isParameter(node) ||
        ts.isBindingElement(node) ||
        ts.isFunctionDeclaration(node) ||
        ts.isFunctionExpression(node) ||
        ts.isClassDeclaration(node) ||
        ts.isClassExpression(node) ||
        ts.isEnumDeclaration(node) ||
        ts.isModuleDeclaration(node) ||
        ts.isImportClause(node) ||
        ts.isImportSpecifier(node) ||
        ts.isNamespaceImport(node) ||
        ts.isImportEqualsDeclaration(node))
    ) {
      declarations.set(name.text, (declarations.get(name.text) ?? 0) + 1);
      if (
        ts.isVariableDeclaration(node) &&
        ts.isVariableDeclarationList(node.parent) &&
        (node.parent.flags & ts.NodeFlags.Const) !== 0 &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer) &&
        !node.initializer.properties.some(ts.isSpreadAssignment)
      )
        objectLiterals.add(name.text);
    }
    ts.forEachChild(node, collect);
  };
  collect(file);
  const exemptReceiver = (name: string) =>
    objectLiterals.has(name) && declarations.get(name) === 1;
  /** The module's rule; a subpath (`undici/x`) takes its package's. */
  const moduleRule = (specifier: ts.Node | undefined) => {
    if (!specifier || !ts.isStringLiteralLike(specifier)) return undefined;
    const name = specifier.text;
    if (Object.hasOwn(EGRESS_MODULES, name))
      return { name, rule: EGRESS_MODULES[name] };
    const parent = Object.keys(EGRESS_MODULES).find((module) =>
      name.startsWith(`${module}/`),
    );
    return parent ? { name, rule: 'all' as const } : undefined;
  };
  /** `default` of an egress module is the whole module. */
  const matches = (rule: ReadonlySet<string> | 'all', binding: string) =>
    rule === 'all' || binding === 'default' || rule.has(binding);
  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      const target = moduleRule(node.moduleSpecifier);
      const clause = node.importClause;
      if (target?.rule && clause && !clause.isTypeOnly) {
        const { name, rule } = target;
        if (clause.name) found.push(`${name}:default`);
        const bindings = clause.namedBindings;
        if (bindings && ts.isNamespaceImport(bindings)) found.push(`${name}:*`);
        if (bindings && ts.isNamedImports(bindings))
          for (const element of bindings.elements) {
            const imported = (element.propertyName ?? element.name).text;
            if (!element.isTypeOnly && matches(rule, imported))
              found.push(`${name}:${imported}`);
          }
      }
    }
    if (ts.isExportDeclaration(node) && !node.isTypeOnly) {
      const target = moduleRule(node.moduleSpecifier);
      if (target?.rule) {
        const { name, rule } = target;
        const clause = node.exportClause;
        if (!clause || ts.isNamespaceExport(clause))
          found.push(`export ${name}:*`);
        else
          for (const element of clause.elements) {
            const exported = (element.propertyName ?? element.name).text;
            if (!element.isTypeOnly && matches(rule, exported))
              found.push(`export ${name}:${exported}`);
          }
      }
    }
    if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      const target = moduleRule(node.moduleReference.expression);
      if (target?.rule) found.push(`import=${target.name}`);
    }
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const target = moduleRule(node.arguments[0]);
      if (target?.rule) found.push(`import(${target.name})`);
    }
    if (
      ts.isCallExpression(node) &&
      ((ts.isIdentifier(node.expression) &&
        node.expression.text === 'require') ||
        (ts.isPropertyAccessExpression(node.expression) &&
          (node.expression.name.text === 'getBuiltinModule' ||
            node.expression.name.text === 'require')))
    ) {
      const target = moduleRule(node.arguments[0]);
      if (target?.rule) found.push(`require(${target.name})`);
    }
    if (ts.isIdentifier(node) && EGRESS_GLOBALS.has(node.text)) {
      const parent = node.parent;
      const isPropertyName =
        (ts.isPropertyAccessExpression(parent) && parent.name === node) ||
        (ts.isPropertyAssignment(parent) && parent.name === node) ||
        (ts.isMethodDeclaration(parent) && parent.name === node) ||
        (ts.isPropertySignature(parent) && parent.name === node) ||
        (ts.isPropertyDeclaration(parent) && parent.name === node);
      const isTypeOnly =
        ts.isTypeQueryNode(parent) ||
        ts.isTypeReferenceNode(parent) ||
        ts.isQualifiedName(parent);
      // A declaration named `fetch` counts as a site of its own: the file that
      // shadows the global is listed, so shadowing never hides a real call.
      if (!isPropertyName && !isTypeOnly) found.push(`global:${node.text}`);
    }
    if (
      ts.isPropertyAccessExpression(node) &&
      EGRESS_GLOBALS.has(node.name.text) &&
      !(
        ts.isIdentifier(node.expression) && exemptReceiver(node.expression.text)
      )
    )
      found.push(`${node.expression.getText(file)}.${node.name.text}`);
    if (
      ts.isElementAccessExpression(node) &&
      ts.isStringLiteralLike(node.argumentExpression) &&
      EGRESS_GLOBALS.has(node.argumentExpression.text)
    )
      found.push(`[${node.argumentExpression.text}]`);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}
