#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

for (const name of ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD']) {
  if (!process.env[name]) {
    console.error('Missing required CI secret: ' + name);
    process.exit(1);
  }
}

const gradlePath = path.join('android', 'app', 'build.gradle');
const keystorePath = path.join('android', 'app', 'shopmore-upload-key.jks');

if (!fs.existsSync(keystorePath) || fs.statSync(keystorePath).size === 0) {
  console.error('Android upload keystore is missing or empty at android/app/shopmore-upload-key.jks.');
  process.exit(1);
}
if (!fs.existsSync(gradlePath)) {
  console.error('Generated Android app/build.gradle was not found.');
  process.exit(1);
}

let source = fs.readFileSync(gradlePath, 'utf8');

function matchingBrace(text, openIndex) {
  let depth = 0;
  let quote = null;
  let escaped = false;

  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (quote) {
      if (escaped) escaped = false;
      else if (ch.charCodeAt(0) === 92) escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === '{') depth++;
    if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  throw new Error('Unbalanced braces in generated Gradle file.');
}

function findBlock(text, name, from = 0) {
  let index = text.indexOf(name, from);
  while (index !== -1) {
    const open = text.indexOf('{', index + name.length);
    const newline = text.indexOf('\n', index);
    if (open !== -1 && (newline === -1 || open < newline)
        && text.slice(index + name.length, open).trim() === '') {
      return { start: index, open, close: matchingBrace(text, open) };
    }
    index = text.indexOf(name, index + name.length);
  }
  return null;
}

if (!source.includes('signingConfigs {')) {
  const buildTypes = findBlock(source, 'buildTypes');
  if (!buildTypes) {
    throw new Error('Could not locate buildTypes block in generated Gradle file.');
  }

  const signing = [
    '    signingConfigs {',
    '        release {',
    '            storeFile file("shopmore-upload-key.jks")',
    '            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")',
    '            keyAlias System.getenv("ANDROID_KEY_ALIAS")',
    '            keyPassword System.getenv("ANDROID_KEY_PASSWORD")',
    '        }',
    '    }',
    '',
    ''
  ].join('\n');

  source = source.slice(0, buildTypes.start) + signing + source.slice(buildTypes.start);
}

const buildTypes = findBlock(source, 'buildTypes');
if (!buildTypes) {
  throw new Error('Could not locate buildTypes block after adding signing config.');
}

const release = findBlock(source, 'release', buildTypes.open);
if (!release || release.close > buildTypes.close) {
  throw new Error('Could not locate release build type in generated Gradle file.');
}

const releaseBody = source.slice(release.open + 1, release.close);
if (!releaseBody.includes('signingConfig signingConfigs.release')) {
  source = source.slice(0, release.open + 1)
    + '\n            signingConfig signingConfigs.release'
    + source.slice(release.open + 1);
}

fs.writeFileSync(gradlePath, source);
console.log('Configured Android release signing using secure CI environment variables.');
