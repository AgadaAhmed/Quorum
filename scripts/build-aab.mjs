// Local Play Store build — for when EAS's free build quota is used up.
// Signs with the upload key in credentials.json, passed to Gradle as env vars
// (never printed or written into android/).
//
// Usage:
//   npx expo prebuild -p android --clean
//   JAVA_HOME=<JDK 17> ANDROID_HOME=<Android SDK> node scripts/build-aab.mjs <versionCode> [--apk]
// Output: android/app/build/outputs/bundle/release/app-release.aab
//         (+ apk/release/app-release.apk with --apk, for direct download from the website)
// versionCode must be higher than the last upload (EAS tracks it remotely too —
// keep them in step with `eas build:version:set` when EAS builds resume).
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const versionCode = Number(process.argv[2]);
const withApk = process.argv.includes('--apk');
if (!Number.isInteger(versionCode) || versionCode < 1) {
  console.error('usage: node scripts/build-aab.mjs <versionCode> [--apk]');
  process.exit(1);
}

// prebuild regenerates android/ with debug signing and versionCode 1; patch both (idempotent).
const gradleFile = resolve(root, 'android', 'app', 'build.gradle');
const raw = readFileSync(gradleFile, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n'; // prebuild on Windows writes CRLF
let gradle = raw.replace(/\r\n/g, '\n').replace(/versionCode \d+/, `versionCode ${versionCode}`);
if (!gradle.includes('QUORUM_STORE_FILE')) {
  gradle = gradle
    .replace(/(signingConfigs \{\n)/, `$1        release {
            storeFile file(System.getenv('QUORUM_STORE_FILE') ?: 'missing.keystore')
            storePassword System.getenv('QUORUM_STORE_PASSWORD')
            keyAlias System.getenv('QUORUM_KEY_ALIAS')
            keyPassword System.getenv('QUORUM_KEY_PASSWORD')
        }
`)
    .replace(/(release \{\n(?:\s*\/\/.*\n)*)\s*signingConfig signingConfigs\.debug/, '$1            signingConfig signingConfigs.release');
  if (!gradle.includes('signingConfig signingConfigs.release')) throw new Error('could not patch release signing in build.gradle');
}
writeFileSync(gradleFile, gradle.replace(/\n/g, eol));

const { keystore } = JSON.parse(readFileSync(resolve(root, 'credentials.json'), 'utf8')).android;
const env = {
  ...process.env,
  QUORUM_STORE_FILE: resolve(root, keystore.keystorePath),
  QUORUM_STORE_PASSWORD: keystore.keystorePassword,
  QUORUM_KEY_ALIAS: keystore.keyAlias,
  QUORUM_KEY_PASSWORD: keystore.keyPassword,
  NODE_ENV: 'production',
};
const gradlew = resolve(root, 'android', process.platform === 'win32' ? 'gradlew.bat' : 'gradlew');
const tasks = withApk ? ['bundleRelease', 'assembleRelease'] : ['bundleRelease'];
const r = spawnSync(process.platform === 'win32' ? `"${gradlew}"` : gradlew, tasks, {
  cwd: resolve(root, 'android'), env, stdio: 'inherit', shell: process.platform === 'win32',
});
if (r.status === 0) {
  console.log(`\nAAB (versionCode ${versionCode}): android/app/build/outputs/bundle/release/app-release.aab`);
  if (withApk) console.log(`APK (versionCode ${versionCode}): android/app/build/outputs/apk/release/app-release.apk`);
}
process.exit(r.status ?? 1);
