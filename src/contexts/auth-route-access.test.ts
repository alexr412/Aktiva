import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

// Exercise the provider's actual route expressions, without booting Firebase.
const source = ts.createSourceFile(
  'auth-context.tsx',
  readFileSync(new URL('./auth-context.tsx', import.meta.url), 'utf8'),
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const routeNames = ['publicRoutes', 'isPublicInviteRoute', 'isPublicRoute'];
const initializers = new Map<string, ts.Expression>();
function collect(node: ts.Node) {
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)
    && routeNames.includes(node.name.text) && node.initializer) {
    assert.ok(!initializers.has(node.name.text), `Ambiguous route expression: ${node.name.text}`);
    initializers.set(node.name.text, node.initializer);
  }
  ts.forEachChild(node, collect);
}
collect(source);
const printer = ts.createPrinter();
const expressions = routeNames.map(name => {
  const expression = initializers.get(name);
  assert.ok(expression, `Missing provider route expression: ${name}`);
  return `const ${name} = ${printer.printNode(ts.EmitHint.Expression, expression, source)};`;
}).join('\n');
const classify = new Function('pathname', `${expressions}\nreturn isPublicRoute;`) as (pathname: string) => boolean;

test('password recovery and account action pages work before sign-in', () => {
  for (const pathname of ['/reset-password', '/auth/action', '/login', '/signup']) {
    assert.equal(classify(pathname), true, pathname);
  }
});

test('account data, chats, discovery and admin routes still require sign-in', () => {
  for (const pathname of ['/', '/profile', '/profile/edit', '/users/alex', '/settings', '/chat', '/chat/room', '/map', '/explore', '/favorites', '/admin', '/admin/users', '/api/admin/usage']) {
    assert.equal(classify(pathname), false, pathname);
  }
});

test('public access is limited to the exact action pages', () => {
  for (const pathname of ['/auth', '/auth/action/private', '/reset-password/private', '/auth/action-other', '/reset-password-other']) {
    assert.equal(classify(pathname), false, pathname);
  }
});

test('legal pages and existing public invitation links remain available', () => {
  for (const pathname of ['/terms', '/privacy', '/imprint', '/licenses', '/accessibility', '/cancellation', '/activity/example/invite', '/activities/example/invite']) {
    assert.equal(classify(pathname), true, pathname);
  }
  assert.equal(classify('/activities/example'), false);
});
