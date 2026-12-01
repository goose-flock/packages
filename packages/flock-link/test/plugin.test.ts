import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const plugin = require('../plugin/index.js');
const { normalizeOptions, applyManifest, knownCertsXml, writeKnownCerts, constants } = plugin;
const { PUBLIC_DEBUG_CERT_SHA256, PROVIDER_CLASS, META_ACCEPT_FROM, META_SEND_CERTS, permissionName, authorityOf } = constants;

type Obj = Record<string, any>;

const RUNR = 'eu.gooseapps.flock.runr';
const REPR = 'com.repr.app';
const PLAY = 'ab'.repeat(32);
const PLAY2 = 'cd'.repeat(32);

/** What Expo prebuild writes: an app with a deep-link MainActivity and an existing <queries>, in xml2js shape. */
function manifest(): Obj {
  return {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      'uses-permission': [{ $: { 'android:name': 'android.permission.INTERNET' } }],
      queries: [{ intent: [{ action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }] }] }],
      application: [{ $: { 'android:name': '.MainApplication' }, activity: [{ $: { 'android:name': '.MainActivity' } }] }],
    },
  };
}

const receive = (o: Obj = {}) => normalizeOptions({ receive: true, acceptFrom: [RUNR], knownCerts: [], queries: [RUNR], ...o });
const provider = (m: Obj) => m.manifest.application[0].provider.find((p: Obj) => p.$['android:name'] === PROVIDER_CLASS);
const permissions = (m: Obj) => m.manifest.permission ?? [];
const packagesIn = (m: Obj) => (m.manifest.queries[0].package ?? []).map((p: Obj) => p.$['android:name']);

describe('names', () => {
  it('one permission and one authority per app, named after its application id', () => {
    expect(permissionName(REPR)).toBe('com.repr.app.permission.FLOCK_LINK');
    expect(authorityOf(REPR)).toBe('com.repr.app.flocklink');
    expect(permissionName(RUNR)).toBe('eu.gooseapps.flock.runr.permission.FLOCK_LINK');
    expect(permissionName(RUNR)).not.toBe(permissionName(REPR));
  });
});

describe('normalizeOptions', () => {
  it('Repr\'s options', () => {
    expect(receive()).toEqual({ receive: true, acceptFrom: [RUNR], knownCerts: [], sendTo: [], sendToCerts: {}, queries: [RUNR] });
  });
  it('Runr\'s options', () => {
    expect(normalizeOptions({ sendTo: [REPR] })).toEqual({ receive: false, acceptFrom: [], knownCerts: [], sendTo: [REPR], sendToCerts: {}, queries: [] });
  });
  it('lowercases certificates, accepts keytool colons, drops duplicates', () => {
    const colons = PLAY.toUpperCase().replace(/(..)(?!$)/g, '$1:');
    expect(receive({ knownCerts: [colons, PLAY, PLAY2] }).knownCerts).toEqual([PLAY, PLAY2]);
  });
  it('rejects a bad package name, a bad certificate, an empty acceptFrom and receiver-only options on a sender', () => {
    expect(() => normalizeOptions({ sendTo: ['not a package'] })).toThrow(/package name/);
    expect(() => normalizeOptions({ sendTo: 'com.repr.app' })).toThrow(/array/);
    expect(() => receive({ knownCerts: ['abc'] })).toThrow(/SHA-256/);
    expect(() => normalizeOptions({ receive: true })).toThrow(/acceptFrom/);
    expect(() => normalizeOptions({ receive: true, acceptFrom: [] })).toThrow(/acceptFrom/);
    expect(() => normalizeOptions({ acceptFrom: [RUNR] })).toThrow(/receive/);
  });
});

describe('sendTo with certificates', () => {
  const send = (sendTo: unknown) => normalizeOptions({ sendTo });
  it('a plain string and { package } without certificates are the same: no certificates', () => {
    expect(send([REPR])).toEqual(send([{ package: REPR }]));
    expect(send([{ package: REPR, knownCerts: [] }]).sendToCerts).toEqual({});
  });
  it('an object entry adds the package to sendTo and keeps its certificates, mixed with plain strings', () => {
    const o = send([RUNR, { package: REPR, knownCerts: [PLAY, PLAY2] }]);
    expect(o.sendTo).toEqual([RUNR, REPR]);
    expect(o.sendToCerts).toEqual({ [REPR]: [PLAY, PLAY2] });
  });
  it('lowercases certificates, accepts keytool colons, drops duplicates and merges repeated packages', () => {
    const colons = PLAY.toUpperCase().replace(/(..)(?!$)/g, '$1:');
    const o = send([{ package: REPR, knownCerts: [colons, PLAY] }, REPR, { package: REPR, knownCerts: [PLAY2, PLAY] }]);
    expect(o.sendTo).toEqual([REPR]);
    expect(o.sendToCerts).toEqual({ [REPR]: [PLAY, PLAY2] });
  });
  it('rejects the public debug certificate in every spelling, alone or among Play certificates', () => {
    const upper = PUBLIC_DEBUG_CERT_SHA256.toUpperCase();
    const colons = upper.replace(/(..)(?!$)/g, '$1:');
    for (const c of [PUBLIC_DEBUG_CERT_SHA256, upper, colons, ` ${PUBLIC_DEBUG_CERT_SHA256} `]) {
      expect(() => send([{ package: REPR, knownCerts: [c] }])).toThrow(/debug certificate/);
      expect(() => send([{ package: REPR, knownCerts: [PLAY, c] }])).toThrow(/debug certificate/);
    }
    const config = { name: 'x', slug: 'x', android: { package: RUNR } };
    expect(() => plugin(config, { sendTo: [{ package: REPR, knownCerts: [PUBLIC_DEBUG_CERT_SHA256] }] })).toThrow(/debug certificate/);
  });
  it('rejects bad entries', () => {
    expect(() => send([{ package: 'not a package' }])).toThrow(/package name/);
    expect(() => send([{ knownCerts: [PLAY] }])).toThrow(/package name/);
    expect(() => send([42])).toThrow(/package name/);
    expect(() => send([null])).toThrow(/package name/);
    expect(() => send([{ package: REPR, knownCerts: ['abc'] }])).toThrow(/SHA-256/);
    expect(() => send([{ package: REPR, knownCerts: PLAY }])).toThrow(/array/);
    expect(() => send([{ package: REPR, certs: [PLAY] }])).toThrow(/unknown key/);
  });
  it('writes the certificates as application meta-data, next to the permission and <queries>', () => {
    const m = applyManifest(manifest(), send([{ package: REPR, knownCerts: [PLAY, PLAY2] }, 'eu.gooseapps.flock.nibbl']), RUNR);
    expect(m.manifest['uses-permission'].map((u: Obj) => u.$['android:name'])).toContain('com.repr.app.permission.FLOCK_LINK');
    expect(packagesIn(m)).toEqual([REPR, 'eu.gooseapps.flock.nibbl']);
    expect(m.manifest.application[0]['meta-data']).toEqual([{ $: { 'android:name': META_SEND_CERTS, 'android:value': `${REPR}=${PLAY},${PLAY2}` } }]);
  });
  it('several certified targets share one value', () => {
    const m = applyManifest(manifest(), send([{ package: REPR, knownCerts: [PLAY] }, { package: RUNR, knownCerts: [PLAY2] }]), 'x.y.z');
    expect(m.manifest.application[0]['meta-data'][0].$['android:value']).toBe(`${REPR}=${PLAY};${RUNR}=${PLAY2}`);
  });
  it('no certificates: no meta-data, and one left by an earlier prebuild is removed (other meta-data stays)', () => {
    const plain = applyManifest(manifest(), send([REPR]), RUNR);
    expect(plain.manifest.application[0]['meta-data']).toBeUndefined();
    const m = manifest();
    m.manifest.application[0]['meta-data'] = [{ $: { 'android:name': 'other', 'android:value': '1' } }];
    applyManifest(m, send([{ package: REPR, knownCerts: [PLAY] }]), RUNR);
    expect(m.manifest.application[0]['meta-data']).toHaveLength(2);
    applyManifest(m, send([REPR]), RUNR);
    expect(m.manifest.application[0]['meta-data']).toEqual([{ $: { 'android:name': 'other', 'android:value': '1' } }]);
  });
  it('is idempotent and a changed list replaces the value', () => {
    const once = applyManifest(manifest(), send([{ package: REPR, knownCerts: [PLAY] }]), RUNR);
    const snapshot = JSON.stringify(once);
    applyManifest(once, send([{ package: REPR, knownCerts: [PLAY] }]), RUNR);
    expect(JSON.stringify(once)).toBe(snapshot);
    applyManifest(once, send([{ package: REPR, knownCerts: [PLAY2] }]), RUNR);
    expect(once.manifest.application[0]['meta-data']).toHaveLength(1);
    expect(once.manifest.application[0]['meta-data'][0].$['android:value']).toBe(`${REPR}=${PLAY2}`);
  });
});

describe('the public debug certificate', () => {
  it('is the SHA-256 of the committed React Native debug keystore (64 lowercase hex)', () => {
    expect(PUBLIC_DEBUG_CERT_SHA256).toBe('fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c');
  });
  it('makes the plugin throw, in every spelling', () => {
    const upper = PUBLIC_DEBUG_CERT_SHA256.toUpperCase();
    const colons = upper.replace(/(..)(?!$)/g, '$1:');
    for (const c of [PUBLIC_DEBUG_CERT_SHA256, upper, colons, ` ${PUBLIC_DEBUG_CERT_SHA256} `]) {
      expect(() => receive({ knownCerts: [c] })).toThrow(/debug certificate/);
      expect(() => receive({ knownCerts: [PLAY, c] })).toThrow(/debug certificate/);
    }
  });
  it('the config plugin itself throws before touching the project', () => {
    const config = { name: 'x', slug: 'x', android: { package: REPR } };
    expect(() => plugin(config, { receive: true, acceptFrom: [RUNR], knownCerts: [PUBLIC_DEBUG_CERT_SHA256] })).toThrow(/debug certificate/);
  });
});

describe('receiving app (Repr)', () => {
  it('defines the per-app permission as plain signature while knownCerts is empty, with no knownCerts attribute', () => {
    const m = applyManifest(manifest(), receive(), REPR);
    const perms = permissions(m);
    expect(perms).toHaveLength(1);
    expect(perms[0].$).toEqual({ 'android:name': 'com.repr.app.permission.FLOCK_LINK', 'android:protectionLevel': 'signature' });
  });

  it('is signature|knownSigner with the certificate array once knownCerts has Play certificates', () => {
    const m = applyManifest(manifest(), receive({ knownCerts: [PLAY] }), REPR);
    expect(permissions(m)[0].$).toEqual({
      'android:name': 'com.repr.app.permission.FLOCK_LINK',
      'android:protectionLevel': 'signature|knownSigner',
      'android:knownCerts': '@array/flock_link_known_certs',
    });
  });

  it('writes an exported provider on <applicationId>.flocklink guarded by that permission, listing only acceptFrom', () => {
    const m = applyManifest(manifest(), receive(), REPR);
    const p = provider(m);
    expect(p.$['android:authorities']).toBe('com.repr.app.flocklink');
    expect(p.$['android:exported']).toBe('true');
    expect(p.$['android:permission']).toBe('com.repr.app.permission.FLOCK_LINK');
    expect(p.$['android:grantUriPermissions']).toBe('false');
    expect(p['meta-data']).toEqual([{ $: { 'android:name': META_ACCEPT_FROM, 'android:value': RUNR } }]);
    expect(m.manifest.application[0].activity).toHaveLength(1); // MainActivity untouched: no IMPORT_EVENT filter, no launcher change
    expect(m.manifest.application[0].activity[0]['intent-filter']).toBeUndefined();
  });

  it('several senders are listed comma separated', () => {
    const p = provider(applyManifest(manifest(), receive({ acceptFrom: [RUNR, 'eu.gooseapps.flock.nibbl'] }), REPR));
    expect(p['meta-data'][0].$['android:value']).toBe(`${RUNR},eu.gooseapps.flock.nibbl`);
  });

  it('puts Runr in <queries> next to the existing entries, and sends nothing: no uses-permission is added', () => {
    const m = applyManifest(manifest(), receive(), REPR);
    expect(packagesIn(m)).toEqual([RUNR]);
    expect(m.manifest.queries[0].intent).toHaveLength(1);
    expect(m.manifest['uses-permission'].map((u: Obj) => u.$['android:name'])).toEqual(['android.permission.INTERNET']);
  });

  it('needs android.package', () => {
    expect(() => applyManifest(manifest(), receive(), undefined)).toThrow(/android\.package/);
  });

  it('is idempotent, and a changed certificate list replaces the permission instead of adding one', () => {
    const once = applyManifest(manifest(), receive(), REPR);
    const snapshot = JSON.stringify(once);
    applyManifest(once, receive(), REPR);
    expect(JSON.stringify(once)).toBe(snapshot);
    applyManifest(once, receive({ knownCerts: [PLAY] }), REPR);
    expect(permissions(once)).toHaveLength(1);
    expect(permissions(once)[0].$['android:protectionLevel']).toBe('signature|knownSigner');
    applyManifest(once, receive(), REPR);
    expect(permissions(once)[0].$['android:protectionLevel']).toBe('signature');
    expect(permissions(once)[0].$['android:knownCerts']).toBeUndefined();
    expect(once.manifest.application[0].provider).toHaveLength(1);
  });
});

describe('sending app (Runr)', () => {
  it('holds the receiver\'s permission and can see it, and defines nothing', () => {
    const m = applyManifest(manifest(), normalizeOptions({ sendTo: [REPR] }), RUNR);
    expect(m.manifest['uses-permission'].map((u: Obj) => u.$['android:name'])).toEqual(['android.permission.INTERNET', 'com.repr.app.permission.FLOCK_LINK']);
    expect(packagesIn(m)).toEqual([REPR]);
    expect(m.manifest.permission).toBeUndefined();
    expect(m.manifest.application[0].provider).toBeUndefined();
  });
  it('is idempotent and takes several targets', () => {
    const o = normalizeOptions({ sendTo: [REPR, 'eu.gooseapps.flock.nibbl'] });
    const once = applyManifest(manifest(), o, RUNR);
    const snapshot = JSON.stringify(once);
    applyManifest(once, o, RUNR);
    expect(JSON.stringify(once)).toBe(snapshot);
    expect(packagesIn(once)).toEqual([REPR, 'eu.gooseapps.flock.nibbl']);
  });
  it('creates <queries> when the manifest has none', () => {
    const m = manifest();
    delete m.manifest.queries;
    expect(packagesIn(applyManifest(m, normalizeOptions({ sendTo: [REPR] }), RUNR))).toEqual([REPR]);
  });
});

describe('the certificate resource', () => {
  const dirs: string[] = [];
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'flock-link-'));
    dirs.push(d);
    return d;
  };
  afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

  it('is a string-array of the certificates', () => {
    expect(knownCertsXml([PLAY, PLAY2])).toBe(
      `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string-array name="flock_link_known_certs">\n    <item>${PLAY}</item>\n    <item>${PLAY2}</item>\n    </string-array>\n</resources>\n`,
    );
  });
  it('is written for certificates and removed again when the list is empty', () => {
    const root = tmp();
    const file = writeKnownCerts(root, [PLAY]);
    expect(file).not.toBeNull();
    expect(readFileSync(file as string, 'utf8')).toContain(`<item>${PLAY}</item>`);
    expect(writeKnownCerts(root, [])).toBeNull();
    expect(existsSync(join(root, constants.KNOWN_CERTS_FILE))).toBe(false);
  });
});

describe('the Kotlin sources agree with the plugin', () => {
  const kt = (name: string) => readFileSync(join(here, '..', 'android/src/main/java/eu/gooseapps/flocklink', `${name}.kt`), 'utf8');
  it('the provider class, the meta-data key and the permission suffix are the same strings', () => {
    expect(PROVIDER_CLASS).toBe('eu.gooseapps.flocklink.FlockLinkProvider');
    expect(kt('FlockLinkProvider')).toContain(`"${META_ACCEPT_FROM}"`);
    expect(kt('FlockLinkProvider')).toContain('"${context.packageName}.permission.FLOCK_LINK"');
    expect(kt('FlockLinkModule')).toContain('"$packageName.flocklink"');
    expect(permissionName('x.y')).toBe('x.y.permission.FLOCK_LINK');
    expect(authorityOf('x.y')).toBe('x.y.flocklink');
  });
  it('the module config names the module class', () => {
    const cfg = JSON.parse(readFileSync(join(here, '..', 'expo-module.config.json'), 'utf8'));
    expect(cfg.android.modules).toEqual(['eu.gooseapps.flocklink.FlockLinkModule']);
    expect(kt('FlockLinkModule')).toContain('Name("FlockLink")');
  });
  it('the sender verifies the target before sending: its permission, a single signing certificate, the same signer or a listed cert', () => {
    const src = kt('FlockLinkModule');
    expect(src).toContain(`"${META_SEND_CERTS}"`);
    for (const needle of ['getPermissionInfo("$target.permission.FLOCK_LINK"', 'PackageManager.SIGNATURE_MATCH', 'checkSignatures(context.packageName, target)', 'Certs.sha256(pm, target)', 'knownCertsFor(target)']) {
      expect(src).toContain(needle);
    }
    // the checks run before the call, and a failure answers "rejected"
    const body = src.slice(src.indexOf('private fun deliver'));
    expect(body.indexOf('trustedTarget(packageName)')).toBeGreaterThan(0);
    expect(body.indexOf('trustedTarget(packageName)')).toBeLessThan(body.indexOf('contentResolver.call'));
    expect(body).toContain('if (!trustedTarget(packageName)) return REJECTED');
  });
  it('the provider reads the extras only after the uid, the permission and the certificate', () => {
    const src = kt('FlockLinkProvider');
    const handle = src.slice(src.indexOf('private fun handle'));
    const order = ['Binder.getCallingUid()', 'acceptFrom(ctx)', 'checkCallingPermission', 'Certs.sha256(pm, sender)', 'extras.containsKey(Intent.EXTRA_REFERRER)', 'extras.getString(EXTRA_EVENT)'].map((n) => handle.indexOf(n));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });
  it('the provider checks permission, uid package, acceptFrom, size and room, and refuses a named referrer', () => {
    const src = kt('FlockLinkProvider');
    for (const needle of ['checkCallingPermission', 'Binder.getCallingUid()', 'packagesForUid', 'acceptFrom(ctx)', 'MAX_EVENT_BYTES', 'EXTRA_REFERRER', 'EXTRA_REFERRER_NAME']) {
      expect(src).toContain(needle);
    }
    expect(kt('FlockLinkStore')).toContain('MAX_ENTRIES = 100');
    expect(kt('FlockLinkStore')).toContain('MAX_EVENT_BYTES = 64 * 1024');
  });
});
