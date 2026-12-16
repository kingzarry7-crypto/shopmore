#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const required = ['ANDROID_KEYSTORE_PASSWORD', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASSWORD'];
for (const name of required) {
  if (!process.env[name]) {
    console.error(`Missing required CircleCI environment variable: ${name}`);
    process.exit(1);
  }
}

const gradlePath = path.join('android', 'app', 'build.gradle');
const keystorePath = path.join('android', 'app', 'shopmore-upload-key.jks');
if (!fs.existsSync(keystorePath) || fs.statSync(keystorePath).size === 0) {
  console.error('Android upload keystore was not created at android/app/shopmore-upload-key.jks.');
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
      else if (ch === '\\\\') escaped = true;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue; }
    if (ch === '{') depth++;
    if (ch === '}' && --depth === 0) return i;
  }
  throw new Error('Unbalanced braces in generated Gradle file.');
}

function findBlock(text, name, from = 0) {
  const re = new RegExp('\\\\b' + name + '\\\\s*\\\\{', 'g');
  re.lastIndex = from;
  const match = re.exec(text);
  if (!match) return null;
  const open = text.indexOf('{', match.index);
  return { start: match.index, open, close: matchingBrace(text, open) };
}

if (!source.includes('signingConfigs {')) {
  const buildTypes = findBlock(source, 'buildTypes');
  if (!buildTypes) throw new Error('Could not locate buildTypes block in generated Gradle file.');
  const signing = `
    signingConfigs {
        release {
            storeFile file("shopmore-upload-key.jks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }

`;
  source = source.slice(0, buildTypes.start) + signing + source.slice(buildTypes.start);
}

const buildTypes = findBlock(source, 'buildTypes');
if (!buildTypes) throw new Error('Could not locate buildTypes block after adding signing config.');
const release = findBlock(source, 'release', buildTypes.open);
if (!release || release.close > buildTypes.close) {
  throw new Error('Could not locate release build type in generated Gradle file.');
}
const releaseBody = source.slice(release.open + 1, release.close);
if (!releaseBody.includes('signingConfig signingConfigs.release')) {
  source = source.slice(0, release.open + 1)
    + '\\n            signingConfig signingConfigs.release'
    + source.slice(release.open + 1);
}

fs.writeFileSync(gradlePath, source);
console.log('Configured Android release signing using CircleCI environment variables.');
