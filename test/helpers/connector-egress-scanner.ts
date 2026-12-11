/**
 * INT-1b egress scanner, used by `test/architecture/connector-egress-sites.test.ts`.
 * It finds every reference in one source text that can open an outbound
 * connection: a global `fetch`/`WebSocket`/`EventSource`/`XMLHttpRequest`
 * (bare, on any receiver that is not a local object literal, or by element
 * access), a declaration that takes one of those names (shadowing is not
 * resolved: the declaring file is listed), and an import, re-export,
 * `import x = require()`, dynamic `import()`, `require()` or
 * `getBuiltinModule()` of an egress module, with a string or a
 * no-substitution template specifier. Computed specifiers, `Reflect.get` and
 * child processes are outside the claim.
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
  // Receivers that are a local object literal (`const o = { fetch }`): their
  // `fetch` is a property, not the global.
  const objectLiterals = new Set<string>();
  const collect = (node: ts.Node): void => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    )
      objectLiterals.add(node.name.text);
    ts.forEachChild(node, collect);
  };
  collect(file);
  const moduleRule = (specifier: ts.Node | undefined) =>
    specifier && ts.isStringLiteralLike(specifier)
      ? { name: specifier.text, rule: EGRESS_MODULES[specifier.text] }
      : undefined;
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
            if (!element.isTypeOnly && (rule === 'all' || rule.has(imported)))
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
            if (!element.isTypeOnly && (rule === 'all' || rule.has(exported)))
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
          node.expression.name.text === 'getBuiltinModule'))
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
        ts.isIdentifier(node.expression) &&
        objectLiterals.has(node.expression.text)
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
