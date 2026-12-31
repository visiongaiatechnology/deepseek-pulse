import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const README_FILES = ['README.md', 'README.de.md', 'README.ru.md', 'README.zh.md'];
const README_SWITCHERS = {
  'README.md': '**English** · [Deutsch](README.de.md) · [Русский](README.ru.md) · [中文](README.zh.md)',
  'README.de.md': '[English](README.md) · **Deutsch** · [Русский](README.ru.md) · [中文](README.zh.md)',
  'README.ru.md': '[English](README.md) · [Deutsch](README.de.md) · **Русский** · [中文](README.zh.md)',
  'README.zh.md': '[English](README.md) · [Deutsch](README.de.md) · [Русский](README.ru.md) · **中文**',
};
const README_LANGS = {
  'README.md': 'en',
  'README.de.md': 'de',
  'README.ru.md': 'ru',
  'README.zh.md': 'zh',
};

async function readme(name) {
  return readFile(path.join(root, name), 'utf8');
}

function fencedBlocks(text) {
  const blocks = [];
  let open = null;
  let buffer = [];
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith('```')) {
      if (open === null) {
        open = line.slice(3).trim();
        buffer = [];
      } else {
        blocks.push({ lang: open, text: buffer.join('\n') });
        open = null;
        buffer = [];
      }
    } else if (open !== null) {
      buffer.push(line);
    }
  }
  assert.equal(open, null, 'unclosed code fence');
  return blocks;
}

function linkTargets(text) {
  return [...new Set([...text.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1]))].sort();
}

function structure(text) {
  const lines = text.split(/\r?\n/);
  return {
    h1: lines.filter((line) => /^# /.test(line)).length,
    h2: lines.filter((line) => /^## /.test(line)).length,
    h3: lines.filter((line) => /^### /.test(line)).length,
    tableRows: lines.filter((line) => line.trimStart().startsWith('|')).length,
  };
}

test('the built client bundles the official emblem for every UI brand mark', async () => {
  const emblem = await readFile(path.join(root, 'assets', 'deepseek-pulse-mark.png'));
  assert.deepEqual([...emblem.subarray(0, 8)], PNG_SIGNATURE);
  assert.equal(emblem.readUInt32BE(16), emblem.readUInt32BE(20), 'emblem must be square');
  assert.ok(emblem.length <= 256 * 1024, 'plugin icon must stay within 256 KiB');

  const manifest = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
  assert.equal(manifest.exports['./icon'], './assets/deepseek-pulse-mark.png');
  assert.ok(manifest.files.includes('assets'), 'assets directory must be packaged');

  const component = await readFile(path.join(root, 'src/client/PulseMark.jsx'), 'utf8');
  assert.match(component, /from '\.\.\/\.\.\/assets\/deepseek-pulse-mark\.png'/);
  assert.match(component, /<img\b/);
  assert.doesNotMatch(component, /<svg\b/);

  const bundle = await readFile(path.join(root, 'client.js'), 'utf8');
  assert.ok(
    bundle.includes(`data:image/png;base64,${emblem.toString('base64')}`),
    'built client.js must inline the current official emblem; rebuild the client',
  );
});

test('all four READMEs show the official logo and the language switcher', async () => {
  const logo = await readFile(path.join(root, 'assets', 'deepseek-pulse-logo.png'));
  assert.deepEqual([...logo.subarray(0, 8)], PNG_SIGNATURE);
  assert.ok(logo.length > 0 && logo.length <= 512 * 1024);

  for (const file of README_FILES) {
    const text = await readme(file);
    const lang = README_LANGS[file];
    const lines = text.split(/\r?\n/);
    assert.match(
      lines[0] ?? '',
      /^!\[[^\]]+\]\(assets\/deepseek-pulse-logo\.png\)$/,
      `${file} must start with the official logo`,
    );
    assert.ok(text.includes(README_SWITCHERS[file]), `${file} is missing its language switcher`);
    for (const other of README_FILES) {
      if (other !== file) assert.ok(text.includes(`](${other})`), `${file} must link to ${other}`);
    }
    for (const shot of ['overview', 'report']) {
      const target = `assets/screenshots/${shot}-${lang}.webp`;
      assert.ok(text.includes(`](${target})`), `${file} must show ${target}`);
      const bytes = await readFile(path.join(root, target));
      assert.equal(bytes.subarray(0, 4).toString('ascii'), 'RIFF', `${target} must be a WebP image`);
      assert.equal(bytes.subarray(8, 12).toString('ascii'), 'WEBP', `${target} must be a WebP image`);
      assert.ok(bytes.length > 20 * 1024 && bytes.length <= 2 * 1024 * 1024, `${target} has an unexpected size`);
    }
  }
});

test('translated READMEs keep the code blocks, links and structure of the English source', async () => {
  const english = await readme('README.md');
  const expectedBlocks = fencedBlocks(english);
  // Language switchers and localized screenshot files differ per language; both
  // are checked separately above. Every other link target must match.
  const comparable = (target) => !/^README\./.test(target) && !target.startsWith('assets/screenshots/');
  const expectedLinks = linkTargets(english).filter(comparable);
  const expectedStructure = structure(english);

  for (const file of README_FILES.slice(1)) {
    const text = await readme(file);
    assert.deepEqual(fencedBlocks(text), expectedBlocks, `${file}: code blocks drifted from README.md`);
    assert.deepEqual(
      linkTargets(text).filter(comparable),
      expectedLinks,
      `${file}: link targets drifted from README.md`,
    );
    assert.deepEqual(structure(text), expectedStructure, `${file}: Markdown structure drifted from README.md`);
  }
});
