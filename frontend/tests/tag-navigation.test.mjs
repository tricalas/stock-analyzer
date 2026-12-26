import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../src/lib/tag-navigation.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { navigationTags } = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

test('card tags match the menu order without error and preserve user tags', () => {
  const tags = Object.freeze(['favorite','custom2','owned','recommended','watching','error','custom1','dislike'].map(name => ({ name })));
  const buttons = navigationTags(tags.filter(tag => tag.name !== 'error'));
  assert.deepEqual(buttons.map(tag => tag.name), ['favorite','watching','owned','recommended','dislike','custom2','custom1']);
  assert.equal(navigationTags(tags)[4].name, 'error');
});
