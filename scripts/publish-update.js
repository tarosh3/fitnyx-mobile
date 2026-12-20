#!/usr/bin/env node
// Publishes an OTA update (EAS Update) built with exactly the env of the
// matching EAS build profile in eas.json — never with the local .env files.
//
//   npm run update:production -- "Fix the Roam pause button"
//   npm run update:preview -- "Try the new Home card"
//   node scripts/publish-update.js production "msg" --dry-run   (build + check only)
//   … --no-sourcemaps   (urgent fix without the Sentry token)
//
// Why: `eas update` bundles on this machine, and the local .env points the app
// at http://localhost:8080. Published as-is, every installed app would talk to
// localhost and break. This script bundles with EXPO_NO_DOTENV=1 + the profile
// env, checks the bundle really contains the production backend, then uploads
// that bundle with --skip-bundler.
//
// Crash reports need two more things from outside the repo:
// - the Sentry address (EXPO_PUBLIC_SENTRY_DSN), read from the EAS environment.
//   Without it the app never starts Sentry; every update before 2026-12-20
//   shipped like that and sent no crash reports.
// - SENTRY_AUTH_TOKEN, to upload source maps. EAS keeps its copy secret, so on a
//   Mac it comes from the Keychain (or the shell):
//   security add-generic-password -U -a fitnyx -s fitnyx-sentry-auth-token -w "$(pbpaste)"
//   (copy the token first; the prompt of a bare -w cuts it off at 128 characters)
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const noSourcemaps = args.includes('--no-sourcemaps');
const [channel, message] = args.filter((a) => !['--dry-run', '--no-sourcemaps'].includes(a));
const easJson = JSON.parse(fs.readFileSync(path.join(root, 'eas.json'), 'utf8'));
const profile = easJson.build?.[channel];

if (!['production', 'preview'].includes(channel) || !profile?.env) {
  console.error('usage: node scripts/publish-update.js production|preview "<message>"');
  process.exit(1);
}
if (!message || !message.trim()) {
  console.error('An update message is required (shown in the EAS dashboard).');
  process.exit(1);
}

const read = (cmd, args) => {
  try {
    return execFileSync(cmd, args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

const sentryDsn = read('npx', ['eas', 'env:get', channel, '--variable-name', 'EXPO_PUBLIC_SENTRY_DSN', '--non-interactive'])
  .match(/^EXPO_PUBLIC_SENTRY_DSN=(https:\/\/\S+)$/m)?.[1];
if (!sentryDsn) {
  const problem = `EXPO_PUBLIC_SENTRY_DSN could not be read from the EAS "${channel}" environment: this update would send no crash reports.`;
  if (channel === 'production') {
    console.error(`${problem} Nothing published.`);
    process.exit(1);
  }
  console.warn(problem);
}

const sentryToken = process.env.SENTRY_AUTH_TOKEN
  || read('security', ['find-generic-password', '-s', 'fitnyx-sentry-auth-token', '-w']);
if (!sentryToken && !noSourcemaps && !dryRun) {
  console.error([
    'No Sentry token: crash reports for this update would be unreadable. Nothing published.',
    'Copy an organization token from Sentry, then save it in the Keychain:',
    '  security add-generic-password -U -a fitnyx -s fitnyx-sentry-auth-token -w "$(pbpaste)"',
    'Or publish without source maps: add --no-sourcemaps',
  ].join('\n'));
  process.exit(1);
}

const outDir = path.join(root, 'dist-update');
// Only the profile's EXPO_PUBLIC_* values may reach the bundle.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('EXPO_PUBLIC_')));
delete env.SENTRY_AUTH_TOKEN;
Object.assign(env, profile.env, { EXPO_NO_DOTENV: '1', NODE_ENV: 'production' });
if (sentryDsn) env.EXPO_PUBLIC_SENTRY_DSN = sentryDsn;

const run = (cmd, args, extraEnv = {}) => execFileSync(cmd, args, { cwd: root, env: { ...env, ...extraEnv }, stdio: 'inherit' });

fs.rmSync(outDir, { recursive: true, force: true });
run('npx', ['expo', 'export', '--platform', 'android', '--platform', 'ios', '--source-maps', '--output-dir', outDir, '--clear']);

// Every native bundle must carry the profile's backend and Supabase URLs. Neither
// appears in the source, so finding them proves the profile env was inlined
// (the code's own localhost fallback is always in the bundle, so don't test for that).
const bundles = [];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
  const p = path.join(dir, e.name);
  if (e.isDirectory()) walk(p);
  else if (/\.(hbc|js)$/.test(e.name) && !e.name.endsWith('.map')) bundles.push(p);
});
walk(path.join(outDir, '_expo'));
if (bundles.length === 0) throw new Error('No bundles found in ' + outDir);
const backend = profile.env.EXPO_PUBLIC_BACKEND_URL;
for (const file of bundles) {
  const text = fs.readFileSync(file).toString('latin1');
  for (const expected of [backend, profile.env.EXPO_PUBLIC_SUPABASE_URL, ...(sentryDsn ? [sentryDsn] : [])]) {
    if (!text.includes(expected)) throw new Error(`${path.relative(root, file)} does not contain ${expected} — not publishing.`);
  }
}
console.log(`\n✓ ${bundles.length} bundles use ${backend}${sentryDsn ? ' and report crashes to Sentry' : ''}\n`);
if (dryRun) {
  console.log('Dry run: nothing published.');
  process.exit(0);
}

// Before publishing, so a refused token leaves nothing half done. Sentry matches
// the maps to a bundle by its debug ID, so early maps hurt nobody.
if (noSourcemaps) console.warn('Source maps not uploaded (--no-sourcemaps): Sentry shows minified stacks for this update.\n');
else run('npx', ['sentry-expo-upload-sourcemaps', outDir], { SENTRY_AUTH_TOKEN: sentryToken });

// eas-cli 18 requires --environment with --non-interactive; the EAS environments share the channel names.
run('npx', ['eas', 'update', '--channel', channel, '--environment', channel, '--message', message, '--skip-bundler', '--input-dir', outDir, '--non-interactive']);
