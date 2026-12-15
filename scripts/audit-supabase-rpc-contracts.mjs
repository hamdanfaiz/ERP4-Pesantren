import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

// Compare statically visible RPC calls with an exported read-only catalog.
// Dynamic names, argument variables and spreads need separate review.
const catalogPath = process.argv[2];
if (!catalogPath) {
  console.error('Usage: node scripts/audit-supabase-rpc-contracts.mjs <contracts.json>');
  process.exit(2);
}
const parsed = JSON.parse(readFileSync(catalogPath, 'utf8'));
const contracts = Array.isArray(parsed) ? parsed : parsed.contracts;
if (!Array.isArray(contracts)) throw new Error('Expected an array of RPC contracts.');
const byName = new Map();
for (const contract of contracts) {
  const list = byName.get(contract.name) || [];
  list.push(contract);
  byName.set(contract.name, list);
}

function sourceFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(file);
    return entry.isFile() && /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [file] : [];
  });
}
function literal(node) {
  return node && ts.isStringLiteralLike(node) ? node.text : null;
}
function argumentKeys(node) {
  if (!node) return [];
  if (!ts.isObjectLiteralExpression(node)) return null;
  const keys = [];
  for (const property of node.properties) {
    if (!ts.isPropertyAssignment(property) && !ts.isShorthandPropertyAssignment(property)) return null;
    const name = property.name;
    if (!ts.isIdentifier(name) && !ts.isStringLiteralLike(name)) return null;
    keys.push(name.text);
  }
  return keys;
}
function restArgumentKeys(options) {
  if (!options || !ts.isObjectLiteralExpression(options)) return null;
  const body = options.properties.find((property) => ts.isPropertyAssignment(property)
    && (ts.isIdentifier(property.name) || ts.isStringLiteralLike(property.name))
    && property.name.text === 'body');
  if (!body || !ts.isCallExpression(body.initializer)) return null;
  const call = body.initializer;
  if (!ts.isPropertyAccessExpression(call.expression) || call.expression.name.text !== 'stringify'
    || !ts.isIdentifier(call.expression.expression) || call.expression.expression.text !== 'JSON') return null;
  return argumentKeys(call.arguments[0]);
}
function matches(contract, keys) {
  if (!Array.isArray(contract.arguments) || contract.arguments.some((arg) => !arg.name)) return false;
  const supplied = new Set(keys);
  const allowed = new Set(contract.arguments.map((arg) => arg.name));
  return keys.every((key) => allowed.has(key))
    && contract.arguments.every((arg) => !arg.required || supplied.has(arg.name));
}

const findings = [];
const unresolved = [];
const names = new Set();
let checkedArguments = 0;
for (const file of ['server.ts', ...sourceFiles('src/server')]) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const declarations = new Map();
  function collect(node) {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const values = declarations.get(node.name.text) || [];
      values.push(node.initializer);
      declarations.set(node.name.text, values);
    }
    ts.forEachChild(node, collect);
  }
  collect(source);
  function possibleNames(node, depth = 0) {
    if (!node || depth > 4) return [];
    const value = literal(node);
    if (value) return [value];
    if (ts.isConditionalExpression(node)) {
      return [...possibleNames(node.whenTrue, depth + 1), ...possibleNames(node.whenFalse, depth + 1)];
    }
    if (ts.isIdentifier(node)) {
      const values = declarations.get(node.text) || [];
      if (values.length === 1) return possibleNames(values[0], depth + 1);
    }
    return [];
  }
  function visit(node) {
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const isRpc = (ts.isPropertyAccessExpression(callee) && callee.name.text === 'rpc')
        || (ts.isIdentifier(callee) && ['rpc', 'callRpc'].includes(callee.text));
      const first = literal(node.arguments[0]);
      const restName = first?.match(/\/rest\/v1\/rpc\/([a-z][a-z0-9_]+)/)?.[1];
      const firstArg = node.arguments[0];
      const restDynamic = firstArg && ts.isBinaryExpression(firstArg)
        && firstArg.operatorToken.kind === ts.SyntaxKind.PlusToken
        && literal(firstArg.left)?.endsWith('/rest/v1/rpc/');
      const resolved = restDynamic ? possibleNames(firstArg.right) : [];
      const callNames = isRpc ? (first ? [first] : []) : restName ? [restName] : resolved;
      const location = file.replaceAll('\\', '/') + ':' + (source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1);
      if ((isRpc || restDynamic) && !callNames.length) unresolved.push({ location, reason: 'dynamic RPC name or forwarding helper' });
      for (const name of new Set(callNames)) {
        names.add(name);
        const options = byName.get(name) || [];
        const executable = options.filter((item) => item.serviceExecute);
        if (!options.length) findings.push({ location, name, reason: 'missing function' });
        else if (!executable.length) findings.push({ location, name, reason: 'service_role cannot execute' });
        const keys = isRpc ? argumentKeys(node.arguments[1]) : restArgumentKeys(node.arguments[1]);
        if (keys === null) unresolved.push({ location, name, reason: 'arguments require review' });
        else {
          checkedArguments++;
          if (executable.length && !executable.some((item) => matches(item, keys))) {
            findings.push({ location, name, reason: 'no matching named arguments', keys });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }
  visit(source);
}
console.log(JSON.stringify({ rpcNames: names.size, checkedArguments, findings, unresolved }, null, 2));
if (findings.length) process.exitCode = 1;
