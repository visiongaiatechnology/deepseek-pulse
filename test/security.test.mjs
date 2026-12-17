import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function collect(directory, relative = '') {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const rel = path.join(relative, entry.name);
    if (entry.isDirectory()) {
      files.push(...await collect(path.join(directory, entry.name), rel));
    } else if (/\.(js|jsx|mjs)$/.test(entry.name)) {
      files.push(rel);
    }
  }
  return files;
}

test('runtime code has no direct browser network primitive, storage, dynamic evaluation or HTML sink', async () => {
  const runtimeEntries = [
    'index.js',
    'client.js',
    ...await collect(path.join(root, 'src'), 'src'),
  ];
  const forbidden = [
    ['network fetch', /\bfetch\s*\(/],
    ['XMLHttpRequest', /\bXMLHttpRequest\b/],
    ['WebSocket', /\bWebSocket\b/],
    ['EventSource', /\bEventSource\b/],
    ['dynamic evaluation', /\beval\s*\(|\bnew Function\b/],
    ['HTML injection sink', /\binnerHTML\b|\bouterHTML\b|document\.write|dangerouslySetInnerHTML/],
    ['browser storage', /\b(localStorage|sessionStorage)\b/],
    ['network or process import', /from ['"]node:(child_process|http|https|net|tls|dgram|dns)['"]/],
  ];
  for (const entry of runtimeEntries) {
    const text = await readFile(path.join(root, entry), 'utf8');
    for (const [label, pattern] of forbidden) {
      assert.doesNotMatch(text, pattern, `${label} found in ${entry}`);
    }
  }
});

test('balance uses only the official DSH account Remote with accountUi client metadata', async () => {
  const source = await readFile(path.join(root, 'src/client/index.jsx'), 'utf8');
  assert.match(source, /accountUi\.clientMetadata\(ctx\.locale\.getSnapshot\(\)\.active\)/);
  assert.match(source, /account\.getBalance\(metadata\)/);
  assert.match(source, /if \(!result\.ok\)|return result\.ok \? result\.value : \{ status: 'failed' \}/);
  assert.doesNotMatch(source, /deepseekAuth|x-dsh-auth-token|x-api-key|Authorization|\bfetch\s*\(/i);
  assert.doesNotMatch(source, /getProfile|getNotifications|signOut|startSignIn/);
});

test('built browser module requires only React and its JSX runtime from the host module table', async () => {
  const bundle = await readFile(path.join(root, 'client.js'), 'utf8');
  const requested = new Set(
    [...bundle.matchAll(/require\(([^)]+)\)/g)].map((match) => JSON.parse(match[1])),
  );
  assert.deepEqual([...requested].sort(), ['react', 'react/jsx-runtime']);
  const withoutBrandCredit = bundle.replaceAll('https://visiongaiatechnology.de', '');
  assert.doesNotMatch(withoutBrandCredit, /https?:\/\/(?!www\.w3\.org)/);
});

test('branding credit links only to VisionGaiaTechnology and opens as a safe external link', async () => {
  const source = await readFile(path.join(root, 'src/client/PulseSection.jsx'), 'utf8');
  assert.match(source, /Designed by VisionGaiaTechnology/);
  assert.match(source, /href="https:\/\/visiongaiatechnology\.de"/);
  assert.match(source, /target="_blank"/);
  assert.match(source, /rel="noopener noreferrer"/);

  const bundle = await readFile(path.join(root, 'client.js'), 'utf8');
  assert.equal((bundle.match(/https:\/\/visiongaiatechnology\.de/g) ?? []).length, 1);
});
