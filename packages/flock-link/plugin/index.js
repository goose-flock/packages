'use strict';
// SPDX-License-Identifier: Apache-2.0

/**
 * @goose/flock-link config plugin.
 *
 *   Receiving app (Repr):
 *   ["@goose/flock-link", { "receive": true, "acceptFrom": ["eu.gooseapps.flock.runr"], "knownCerts": [], "queries": ["eu.gooseapps.flock.runr"] }]
 *   Sending app (Runr):
 *   ["@goose/flock-link", { "sendTo": ["com.repr.app"] }]
 *   or, to also trust a target signed by another key (its Play app-signing certificate):
 *   ["@goose/flock-link", { "sendTo": [{ "package": "com.repr.app", "knownCerts": ["<sha256>"] }] }]
 *
 * Receiving (`receive: true`) writes, into the app manifest:
 *   <permission android:name="<applicationId>.permission.FLOCK_LINK" android:protectionLevel="signature|knownSigner"
 *               android:knownCerts="@array/flock_link_known_certs"/>      (plain "signature", no knownCerts, while `knownCerts` is empty)
 *   <provider android:name="eu.gooseapps.flocklink.FlockLinkProvider" android:authorities="<applicationId>.flocklink"
 *             android:exported="true" android:permission="<the permission>">
 *     <meta-data android:name="eu.gooseapps.flocklink.acceptFrom" android:value="pkg1,pkg2"/>
 *   </provider>
 * and res/values/flock_link_known_certs.xml (the certificates). One permission name per app: two apps that define the same
 * permission name with different signing keys cannot both be installed.
 *
 * Sending (`sendTo`) writes <uses-permission> for each target's permission. Every package named in `sendTo`, `acceptFrom` or
 * `queries` goes into <queries> (Android 11+ hides other packages otherwise). A `sendTo` entry is a package name or
 * { package, knownCerts }. The sender only sends to a target signed with the sender's own key (PackageManager.checkSignatures)
 * or whose single signing certificate is in that target's `knownCerts`; the certificates are written as <application> meta-data
 * `eu.gooseapps.flocklink.sendCerts` = "pkg=cert,cert;pkg2=cert" (omitted when no target lists any).
 *
 * The public React Native debug certificate (the same on every app signed with the committed android/app/debug.keystore) can
 * never be in `knownCerts` or in a `sendTo` entry's `knownCerts`: the prebuild throws. Re-running is idempotent.
 */
const fs = require('node:fs');
const path = require('node:path');

const PROVIDER_CLASS = 'eu.gooseapps.flocklink.FlockLinkProvider';
const META_ACCEPT_FROM = 'eu.gooseapps.flocklink.acceptFrom';
const META_SEND_CERTS = 'eu.gooseapps.flocklink.sendCerts';
const KNOWN_CERTS_ARRAY = 'flock_link_known_certs';
const KNOWN_CERTS_FILE = `android/app/src/main/res/values/${KNOWN_CERTS_ARRAY}.xml`;

/**
 * SHA-256 of the public React Native debug certificate (android/app/debug.keystore, alias androiddebugkey, password android;
 * the same file is in all five flock apps). Computed with `keytool -list -v` and checked with `keytool -exportcert | openssl dgst`.
 */
const PUBLIC_DEBUG_CERT_SHA256 = 'fac61745dc0903786fb9ede62a962b399f7348f0bb6f899b8332667591033b9c';

const PACKAGE_RE = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z][A-Za-z0-9_]*)+$/;
const HEX64_RE = /^[0-9a-f]{64}$/;

const permissionName = (applicationId) => `${applicationId}.permission.FLOCK_LINK`;
const authorityOf = (applicationId) => `${applicationId}.flocklink`;

function packageList(options, key) {
  const raw = options[key];
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`@goose/flock-link: "${key}" must be an array of package names`);
  const out = [];
  for (const p of raw) {
    if (typeof p !== 'string' || !PACKAGE_RE.test(p)) throw new Error(`@goose/flock-link: "${key}" has an invalid package name: ${JSON.stringify(p)}`);
    if (!out.includes(p)) out.push(p);
  }
  return out;
}

/** A SHA-256 as the plugin keeps it: 64 lowercase hex digits. Accepts the `AA:BB:...` form keytool prints. Throws on anything else. */
function normalizeCert(value, label) {
  if (typeof value !== 'string') throw new Error(`@goose/flock-link: ${label} entries must be SHA-256 strings`);
  const hex = value.replace(/[:\s]/g, '').toLowerCase();
  if (!HEX64_RE.test(hex)) throw new Error(`@goose/flock-link: ${label} entry is not a SHA-256 (64 hex digits): ${value}`);
  return hex;
}

/** A list of Play certificates (`knownCerts`, or a `sendTo` entry's): normalized, de-duplicated, never the public debug certificate. */
function certList(raw, label) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw)) throw new Error(`@goose/flock-link: ${label} must be an array`);
  const out = [];
  for (const c of raw) {
    const hex = normalizeCert(c, label);
    if (hex === PUBLIC_DEBUG_CERT_SHA256) {
      throw new Error(
        `@goose/flock-link: ${label} contains the public React Native debug certificate. Every flock app (and any stranger's app) ` +
          "can be signed with it, so it can never be a known signer. List only the flock's Play app-signing certificates.",
      );
    }
    if (!out.includes(hex)) out.push(hex);
  }
  return out;
}

/**
 * `sendTo`: package names, or { package, knownCerts } for a target that may be signed by another key. Returns
 * { sendTo: [package], sendToCerts: { package: [cert] } } (only targets with certificates appear in sendToCerts).
 */
function sendToList(raw) {
  if (raw === undefined) return { sendTo: [], sendToCerts: {} };
  if (!Array.isArray(raw)) throw new Error('@goose/flock-link: "sendTo" must be an array of package names or { package, knownCerts } objects');
  const sendTo = [];
  const sendToCerts = {};
  for (const entry of raw) {
    let pkg = entry;
    let certs = [];
    if (entry !== null && typeof entry === 'object' && !Array.isArray(entry)) {
      for (const key of Object.keys(entry)) {
        if (key !== 'package' && key !== 'knownCerts') throw new Error(`@goose/flock-link: "sendTo" entry has an unknown key: ${JSON.stringify(key)}`);
      }
      pkg = entry.package;
      certs = certList(entry.knownCerts, '"sendTo" knownCerts');
    }
    if (typeof pkg !== 'string' || !PACKAGE_RE.test(pkg)) throw new Error(`@goose/flock-link: "sendTo" has an invalid package name: ${JSON.stringify(pkg)}`);
    if (!sendTo.includes(pkg)) sendTo.push(pkg);
    if (certs.length) {
      const have = (sendToCerts[pkg] = sendToCerts[pkg] ?? []);
      for (const c of certs) if (!have.includes(c)) have.push(c);
    }
  }
  return { sendTo, sendToCerts };
}

/** Validates the options and returns { receive, acceptFrom, knownCerts, sendTo, sendToCerts, queries }. Throws with a message that names the problem. */
function normalizeOptions(options) {
  const o = options ?? {};
  const receive = o.receive === true;
  const acceptFrom = packageList(o, 'acceptFrom');
  const { sendTo, sendToCerts } = sendToList(o.sendTo);
  const queries = packageList(o, 'queries');
  const knownCerts = certList(o.knownCerts, '"knownCerts"');
  if (receive && acceptFrom.length === 0) {
    throw new Error('@goose/flock-link: "receive" needs a non-empty "acceptFrom" (the provider stores events only from the packages listed there)');
  }
  if (!receive && (acceptFrom.length > 0 || knownCerts.length > 0)) {
    throw new Error('@goose/flock-link: "acceptFrom" and "knownCerts" only apply with "receive": true');
  }
  return { receive, acceptFrom, knownCerts, sendTo, sendToCerts, queries };
}

const nameOf = (x) => x.$ && x.$['android:name'];

/** Adds `item` to `list[key]` unless one with the same android:name exists; replaces it when `replace`. Returns the list. */
function upsert(parent, key, item, replace) {
  const list = (parent[key] = parent[key] ?? []);
  const i = list.findIndex((x) => nameOf(x) === nameOf(item));
  if (i === -1) list.push(item);
  else if (replace) list[i] = item;
  return list;
}

/** The `sendCerts` meta-data value: "pkg=cert,cert;pkg2=cert". Package names and hex digits never contain `=`, `,` or `;`. */
function sendCertsValue(sendToCerts) {
  return Object.keys(sendToCerts)
    .map((pkg) => `${pkg}=${sendToCerts[pkg].join(',')}`)
    .join(';');
}

/** Edits an xml2js manifest object (the shape Expo gives `withAndroidManifest`) in place and returns it. `opts` is the output of `normalizeOptions`. */
function applyManifest(manifest, opts, applicationId) {
  const m = manifest.manifest;
  const o = opts;

  // <queries>: every package we talk to or accept from must be visible (and Repr must see the caller's signing certificate).
  const visible = [...new Set([...o.queries, ...o.sendTo, ...o.acceptFrom])];
  if (visible.length) {
    const queries = (m.queries = m.queries ?? [{}]);
    const first = queries[0];
    first.package = first.package ?? [];
    for (const name of visible) {
      if (!first.package.some((p) => nameOf(p) === name)) first.package.push({ $: { 'android:name': name } });
    }
  }

  // Sender: hold each target's permission.
  for (const target of o.sendTo) {
    upsert(m, 'uses-permission', { $: { 'android:name': permissionName(target) } }, false);
  }

  // Sender: the certificates of targets that may be signed by another key (the module reads them to verify the target).
  const sendCerts = sendCertsValue(o.sendToCerts ?? {});
  const app = m.application && m.application[0];
  if (sendCerts) {
    if (!app) throw new Error('@goose/flock-link: no <application> in the manifest');
    upsert(app, 'meta-data', { $: { 'android:name': META_SEND_CERTS, 'android:value': sendCerts } }, true);
  } else if (app && app['meta-data']) {
    app['meta-data'] = app['meta-data'].filter((x) => nameOf(x) !== META_SEND_CERTS); // certificates removed from the config
    if (app['meta-data'].length === 0) delete app['meta-data'];
  }

  if (o.receive) {
    if (!applicationId) throw new Error('@goose/flock-link: "receive" needs android.package in app.json (the permission and the authority are named after it)');
    const application = m.application && m.application[0];
    if (!application) throw new Error('@goose/flock-link: no <application> in the manifest');
    const permission = permissionName(applicationId);

    const known = o.knownCerts.length > 0;
    upsert(
      m,
      'permission',
      {
        $: {
          'android:name': permission,
          'android:protectionLevel': known ? 'signature|knownSigner' : 'signature',
          ...(known ? { 'android:knownCerts': `@array/${KNOWN_CERTS_ARRAY}` } : {}),
        },
      },
      true,
    );

    upsert(
      application,
      'provider',
      {
        $: {
          'android:name': PROVIDER_CLASS,
          'android:authorities': authorityOf(applicationId),
          'android:exported': 'true',
          'android:permission': permission,
          'android:grantUriPermissions': 'false',
        },
        'meta-data': [{ $: { 'android:name': META_ACCEPT_FROM, 'android:value': o.acceptFrom.join(',') } }],
      },
      true,
    );
  }
  return manifest;
}

/** The resource file for `knownCerts`: a string-array of lowercase SHA-256 hex. */
function knownCertsXml(certs) {
  const items = certs.map((c) => `    <item>${c}</item>`).join('\n');
  return `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <string-array name="${KNOWN_CERTS_ARRAY}">\n${items}\n    </string-array>\n</resources>\n`;
}

/** Writes res/values/flock_link_known_certs.xml, or removes it when there are no certificates (the permission is then plain `signature`). */
function writeKnownCerts(projectRoot, certs) {
  const file = path.join(projectRoot, KNOWN_CERTS_FILE);
  if (certs.length === 0) {
    fs.rmSync(file, { force: true });
    return null;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, knownCertsXml(certs), 'utf8');
  return file;
}

function withFlockLink(config, options) {
  const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');
  const opts = normalizeOptions(options); // throws here, at prebuild, before any file is touched
  config = withAndroidManifest(config, (c) => {
    applyManifest(c.modResults, opts, c.android && c.android.package);
    return c;
  });
  if (opts.receive) {
    config = withDangerousMod(config, [
      'android',
      async (c) => {
        writeKnownCerts(c.modRequest.projectRoot, opts.knownCerts);
        return c;
      },
    ]);
  }
  return config;
}

module.exports = withFlockLink;
module.exports.default = withFlockLink;
module.exports.normalizeOptions = normalizeOptions;
module.exports.applyManifest = applyManifest;
module.exports.knownCertsXml = knownCertsXml;
module.exports.writeKnownCerts = writeKnownCerts;
module.exports.constants = {
  PUBLIC_DEBUG_CERT_SHA256,
  PROVIDER_CLASS,
  META_ACCEPT_FROM,
  META_SEND_CERTS,
  KNOWN_CERTS_ARRAY,
  KNOWN_CERTS_FILE,
  permissionName,
  authorityOf,
};
