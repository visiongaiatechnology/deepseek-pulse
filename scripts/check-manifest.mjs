/** Structural checks that do not need a running Harness. */

import assert from 'node:assert/strict';
import { access, readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { dictionaries, en } from '../src/client/dictionary.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
// The built-in DSH client locale catalog in @deepseek-ai/dsh-client-locale.
const DSH_LOCALES = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];

assert.equal(manifest.name, '@local/deepseek-pulse');
assert.equal(manifest.type, 'module');
assert.equal(manifest.engines.dsh, '^0.3.0-rc.3');
assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml');
assert.equal(manifest.dsh.client.platform, 'web');
assert.equal(manifest.exports['.'], './index.js');
assert.equal(manifest.exports['./client'], './client.js');
assert.equal(manifest.exports['./icon'], './icon.svg');
assert.equal(manifest.exports['./locale/*.json'], './locale/*.json');

for (const file of [
  'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg',
  ...DSH_LOCALES.map((lang) => `locale/${lang}.json`),
  'src/client/index.jsx',
]) {
  await access(path.join(root, file));
}

const patch = await readFile(path.join(root, 'cordis.patch.yml'), 'utf8');
assert.match(patch, /id:\s*deepseek-pulse/);
assert.match(patch, /name:\s*'@local\/deepseek-pulse'/);

assert.deepEqual(Object.keys(dictionaries).sort(), [...DSH_LOCALES].sort());
for (const lang of DSH_LOCALES) {
  const locale = JSON.parse(await readFile(path.join(root, 'locale', `${lang}.json`), 'utf8'));
  assert.match(locale.meta.title, /\S/);
  assert.match(locale.meta.description, /\S/);
  assert.equal(locale.meta.detail, undefined);
}

const englishKeys = Object.keys(en).sort();
for (const [lang, dictionary] of Object.entries(dictionaries)) {
  assert.deepEqual(Object.keys(dictionary).sort(), englishKeys, `key mismatch in ${lang}`);
  for (const [key, value] of Object.entries(dictionary)) {
    assert.ok(value.trim().length > 0, `empty ${lang} string: ${key}`);
    const placeholders = [...en[key].matchAll(/\{(\w+)\}/g)]
      .map((match) => match[1])
      .sort();
    const translatedPlaceholders = [...value.matchAll(/\{(\w+)\}/g)]
      .map((match) => match[1])
      .sort();
    assert.deepEqual(
      translatedPlaceholders,
      placeholders,
      `placeholder mismatch in ${lang}: ${key}`,
    );
  }
}

const icon = await readFile(path.join(root, 'icon.svg'), 'utf8');
assert.match(icon, /<svg[^>]+viewBox="0 0 36 36"/);
assert.match(icon, /width="36"[^>]+height="36"|height="36"[^>]+width="36"/);
assert.doesNotMatch(icon, /<script|<style|<foreignObject|<image\b/i);
assert.ok((await stat(path.join(root, 'icon.svg'))).size <= 256 * 1024);

console.log(`Manifest, ${DSH_LOCALES.length} locales, dictionary placeholders and icon contract: OK`);
