import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';

import { dictionaries } from '../src/client/dictionary.js';
import { formatLocalDateTime, formatUsd, resolveClientLanguage } from '../src/client/format.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DSH_LOCALES = ['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'];

test('all eight built-in DSH locales have complete dictionaries with matching placeholders', () => {
  assert.deepEqual(Object.keys(dictionaries).sort(), [...DSH_LOCALES].sort());
  const keys = Object.keys(dictionaries.en).sort();
  assert.ok(keys.length > 70);
  for (const [locale, dictionary] of Object.entries(dictionaries)) {
    assert.deepEqual(Object.keys(dictionary).sort(), keys, `keys differ for ${locale}`);
    for (const key of keys) {
      assert.ok(dictionary[key].trim().length > 0, `${locale}: empty ${key}`);
      const expected = [...dictionaries.en[key].matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1]).sort();
      const actual = [...dictionary[key].matchAll(/\{(\w+)\}/g)]
        .map((match) => match[1]).sort();
      assert.deepEqual(actual, expected, `${locale}: placeholders in ${key}`);
    }
  }
});

test('the client registers the complete dictionary table with DSH locale', async () => {
  const index = await readFile(path.join(root, 'src/client/index.jsx'), 'utf8');
  assert.match(index, /ctx\.locale\.register\(NS, dictionaries\)/);
  assert.doesNotMatch(index, /locale\.register\(NS, \{/);
});

test('all locales format dates, times and USD values through Intl', () => {
  for (const locale of DSH_LOCALES) {
    const dateText = formatLocalDateTime(Date.parse('2026-12-18T01:00:00Z'), locale);
    const usdText = formatUsd(1_506_000_000, locale);
    assert.ok(dateText.length > 0, `empty date for ${locale}`);
    assert.ok(usdText.length > 0, `empty USD for ${locale}`);
    assert.match(usdText, /1[.,]51/, `unexpected USD for ${locale}: ${usdText}`);
  }
});

test('the formatter follows the document language that the DSH locale runtime sets', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const setLanguage = (lang) => {
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: { documentElement: { lang } },
    });
  };
  try {
    for (const lang of ['de', 'zh-CN', 'ja', 'es', 'fr', 'ru', 'pt-BR', 'en']) {
      setLanguage(lang);
      assert.equal(resolveClientLanguage(), lang);
    }
  } finally {
    if (previous === undefined) delete globalThis.document;
    else Object.defineProperty(globalThis, 'document', previous);
  }
});
