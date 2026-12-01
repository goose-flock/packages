'use strict';
// SPDX-License-Identifier: Apache-2.0

/**
 * @goose/app-icons config plugin.
 *
 *   ["@goose/app-icons", {
 *     "sets": [
 *       { "id": "clay", "label": "Clay", "foreground": "./a/fg.png", "background": "./a/bg.png",
 *         "monochrome": "./a/mono.png", "full": "./a/full.png", "default": true },
 *       { "id": "cutout", ... }
 *     ],
 *     "notificationIcon": "./a/cutout-mono.png"      // optional; default: the monochrome of the set called "cutout", else of the default set
 *   }]
 *
 * At prebuild it writes, under android/app/src/main/res:
 *   mipmap-<dpi>/goose_icon_<id>_foreground.png | _background.png | _monochrome.png   (the 108 dp adaptive layers)
 *   mipmap-<dpi>/goose_icon_<id>.png                                                    (legacy square icon, 48 dp)
 *   mipmap-anydpi-v26/goose_icon_<id>.xml                                               (adaptive icon with <monochrome>)
 *   drawable-<dpi>/ic_stat_flock.png                                                    (notification small icon, 24 dp, white)
 * and edits AndroidManifest.xml: MainActivity stops being a launcher (its other filters stay), one <activity-alias> per
 * set takes the LAUNCHER filter (the default set enabled, the others android:enabled="false"), the application icon is
 * the default set's, and the default notification icon meta-data points at ic_stat_flock. Re-running is idempotent.
 */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const MAIN_ACTIVITY = '.MainActivity';
const META_KEY = 'eu.gooseapps.app_icon';
const ALIAS_PREFIX = '.MainActivityIcon_';
const NOTIFICATION_RESOURCE = 'ic_stat_flock';
const NOTIFICATION_META = ['expo.modules.notifications.default_notification_icon', 'com.google.firebase.messaging.default_notification_icon'];
const RES = 'android/app/src/main/res';
const ID_RE = /^[a-z][a-z0-9]*$/;

// 108 dp adaptive canvas, 48 dp legacy icon, 24 dp notification icon.
const DENSITIES = [
  { name: 'mdpi', scale: 1 },
  { name: 'hdpi', scale: 1.5 },
  { name: 'xhdpi', scale: 2 },
  { name: 'xxhdpi', scale: 3 },
  { name: 'xxxhdpi', scale: 4 },
];
const ADAPTIVE_DP = 108;
const LEGACY_DP = 48;
const NOTIFICATION_DP = 24;
/** The glyph of a notification icon fills 20 of the 24 dp. */
const NOTIFICATION_GLYPH_DP = 20;

const aliasName = (id) => ALIAS_PREFIX + id;
const resName = (id) => `goose_icon_${id}`;

/** Validates the options and returns { sets, defaultId, notificationIcon }. Throws with a message that names the problem. */
function normalizeOptions(options) {
  const raw = options && options.sets;
  if (!Array.isArray(raw) || raw.length === 0) throw new Error('@goose/app-icons: "sets" must be a non-empty array');
  const seen = new Set();
  const sets = raw.map((s, i) => {
    if (!s || typeof s.id !== 'string' || !ID_RE.test(s.id)) throw new Error(`@goose/app-icons: sets[${i}].id must match ${ID_RE}`);
    if (seen.has(s.id)) throw new Error(`@goose/app-icons: duplicate set id "${s.id}"`);
    seen.add(s.id);
    for (const key of ['foreground', 'background']) {
      if (typeof s[key] !== 'string') throw new Error(`@goose/app-icons: set "${s.id}" needs a "${key}" image`);
    }
    return {
      id: s.id,
      label: typeof s.label === 'string' ? s.label : s.id,
      foreground: s.foreground,
      background: s.background,
      monochrome: typeof s.monochrome === 'string' ? s.monochrome : null,
      full: typeof s.full === 'string' ? s.full : null,
      default: s.default === true,
    };
  });
  const defaults = sets.filter((s) => s.default);
  if (defaults.length > 1) throw new Error('@goose/app-icons: only one set can be the default');
  const def = defaults[0] ?? sets[0];
  const forNotification = sets.find((s) => s.id === 'cutout' && s.monochrome) ?? (def.monochrome ? def : sets.find((s) => s.monochrome));
  const notificationIcon = typeof options.notificationIcon === 'string' ? options.notificationIcon : (forNotification && forNotification.monochrome) || null;
  return { sets, defaultId: def.id, notificationIcon };
}

const hasLauncherFilter = (f) =>
  (f.category ?? []).some((c) => c.$['android:name'] === 'android.intent.category.LAUNCHER');

/** Edits an xml2js manifest object (the shape Expo gives `withAndroidManifest`) in place and returns it. */
function applyManifest(manifest, { sets, defaultId, notificationIcon }) {
  const application = manifest.manifest.application && manifest.manifest.application[0];
  if (!application) throw new Error('@goose/app-icons: no <application> in the manifest');
  const main = (application.activity ?? []).find((a) => a.$['android:name'] === MAIN_ACTIVITY);
  if (!main) throw new Error('@goose/app-icons: MainActivity not found in the manifest');

  // MainActivity keeps every filter except the launcher one (deep links, the flock hand-off, ...).
  if (main['intent-filter']) {
    main['intent-filter'] = main['intent-filter'].filter((f) => !hasLauncherFilter(f));
    if (main['intent-filter'].length === 0) delete main['intent-filter'];
  }

  // Idempotent: our own aliases from an earlier run go first.
  const own = (a) => (a['meta-data'] ?? []).some((m) => m.$['android:name'] === META_KEY);
  const others = (application['activity-alias'] ?? []).filter((a) => !own(a));
  application['activity-alias'] = [
    ...others,
    ...sets.map((s) => ({
      $: {
        'android:name': aliasName(s.id),
        'android:enabled': s.id === defaultId ? 'true' : 'false',
        'android:exported': 'true',
        'android:icon': `@mipmap/${resName(s.id)}`,
        'android:label': '@string/app_name',
        'android:targetActivity': MAIN_ACTIVITY,
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
          category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
        },
      ],
      'meta-data': [{ $: { 'android:name': META_KEY, 'android:value': s.id } }],
    })),
  ];

  application.$['android:icon'] = `@mipmap/${resName(defaultId)}`;
  delete application.$['android:roundIcon'];

  if (notificationIcon) {
    const meta = (application['meta-data'] = application['meta-data'] ?? []);
    for (const name of NOTIFICATION_META) {
      const existing = meta.find((m) => m.$['android:name'] === name);
      if (existing) {
        delete existing.$['android:value'];
        existing.$['android:resource'] = `@drawable/${NOTIFICATION_RESOURCE}`;
      } else {
        meta.push({ $: { 'android:name': name, 'android:resource': `@drawable/${NOTIFICATION_RESOURCE}` } });
      }
    }
  }
  return manifest;
}

const px = (dp, scale) => Math.round(dp * scale);

/**
 * Every file the plugin writes, relative to the project root, with how to make it:
 * { file, src, size, kind: 'layer' | 'legacy' | 'notification' } or { file, xml } for the adaptive xml.
 */
function plannedResources({ sets, notificationIcon }) {
  const out = [];
  for (const s of sets) {
    const name = resName(s.id);
    for (const d of DENSITIES) {
      const dir = `${RES}/mipmap-${d.name}`;
      out.push({ file: `${dir}/${name}_foreground.png`, src: s.foreground, size: px(ADAPTIVE_DP, d.scale), kind: 'layer' });
      out.push({ file: `${dir}/${name}_background.png`, src: s.background, size: px(ADAPTIVE_DP, d.scale), kind: 'layer' });
      if (s.monochrome) out.push({ file: `${dir}/${name}_monochrome.png`, src: s.monochrome, size: px(ADAPTIVE_DP, d.scale), kind: 'layer' });
      out.push({ file: `${dir}/${name}.png`, src: s.full, fallback: [s.background, s.foreground], size: px(LEGACY_DP, d.scale), kind: 'legacy' });
    }
    out.push({ file: `${RES}/mipmap-anydpi-v26/${name}.xml`, xml: adaptiveXml(s) });
  }
  if (notificationIcon) {
    for (const d of DENSITIES) {
      out.push({ file: `${RES}/drawable-${d.name}/${NOTIFICATION_RESOURCE}.png`, src: notificationIcon, size: px(NOTIFICATION_DP, d.scale), kind: 'notification' });
    }
  }
  return out;
}

function adaptiveXml(s) {
  const name = resName(s.id);
  const lines = [`<background android:drawable="@mipmap/${name}_background"/>`, `<foreground android:drawable="@mipmap/${name}_foreground"/>`];
  if (s.monochrome) lines.push(`<monochrome android:drawable="@mipmap/${name}_monochrome"/>`);
  return `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    ${lines.join('\n    ')}\n</adaptive-icon>\n`;
}

/**
 * Jimp (jimp-compact) as Expo's own image tooling finds it: from the project, through expo, through @expo/image-utils.
 * Falls back to resolving from this package (a hoisted install, a monorepo checkout).
 */
function loadJimp(projectRoot) {
  const bases = [path.join(projectRoot, 'package.json'), __filename];
  let lastError;
  for (const base of bases) {
    try {
      const fromExpo = createRequire(createRequire(base).resolve('expo/package.json'));
      return createRequire(fromExpo.resolve('@expo/image-utils/package.json'))('jimp-compact');
    } catch (e) {
      lastError = e;
    }
  }
  throw new Error(`@goose/app-icons: cannot load jimp-compact through expo and @expo/image-utils (${lastError && lastError.message})`);
}

/** Premultiplied alpha, so transparent pixels never bleed their (black) colour into the edge when scaling down. */
function resizePremultiplied(Jimp, image, w, h) {
  const img = image.clone();
  img.scan(0, 0, img.bitmap.width, img.bitmap.height, function (x, y, i) {
    const a = this.bitmap.data[i + 3] / 255;
    this.bitmap.data[i] = Math.round(this.bitmap.data[i] * a);
    this.bitmap.data[i + 1] = Math.round(this.bitmap.data[i + 1] * a);
    this.bitmap.data[i + 2] = Math.round(this.bitmap.data[i + 2] * a);
  });
  img.resize(w, h, Jimp.RESIZE_HERMITE);
  img.scan(0, 0, w, h, function (x, y, i) {
    const a = this.bitmap.data[i + 3] / 255;
    if (a > 0) {
      this.bitmap.data[i] = Math.min(255, Math.round(this.bitmap.data[i] / a));
      this.bitmap.data[i + 1] = Math.min(255, Math.round(this.bitmap.data[i + 1] / a));
      this.bitmap.data[i + 2] = Math.min(255, Math.round(this.bitmap.data[i + 2] / a));
    }
  });
  return img;
}

/** A white silhouette (the alpha of the source, colour forced to white), cropped to its content, centred in a square. */
function notificationImage(Jimp, source, size) {
  const img = source.clone();
  let minX = img.bitmap.width, minY = img.bitmap.height, maxX = -1, maxY = -1;
  img.scan(0, 0, img.bitmap.width, img.bitmap.height, function (x, y, i) {
    const d = this.bitmap.data;
    d[i] = d[i + 1] = d[i + 2] = 255;
    if (d[i + 3] > 16) {
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  });
  if (maxX < 0) throw new Error('@goose/app-icons: the notification icon is fully transparent');
  const cw = maxX - minX + 1, ch = maxY - minY + 1;
  img.crop(minX, minY, cw, ch);
  const glyph = Math.round((size * NOTIFICATION_GLYPH_DP) / NOTIFICATION_DP);
  const k = glyph / Math.max(cw, ch);
  const w = Math.max(1, Math.round(cw * k)), h = Math.max(1, Math.round(ch * k));
  const small = resizePremultiplied(Jimp, img, w, h);
  const canvas = new Jimp(size, size, 0x00000000);
  canvas.composite(small, Math.round((size - w) / 2), Math.round((size - h) / 2));
  return canvas;
}

/** Writes every planned file under `projectRoot`; first removes what an earlier run (or an earlier set list) left behind. */
async function writeResources(projectRoot, options) {
  const plan = plannedResources(options);
  const Jimp = loadJimp(projectRoot);
  const res = path.join(projectRoot, RES);
  for (const dir of safeReaddir(res)) {
    for (const file of safeReaddir(path.join(res, dir))) {
      if (file.startsWith('goose_icon_') || file.startsWith(`${NOTIFICATION_RESOURCE}.`)) fs.rmSync(path.join(res, dir, file), { force: true });
    }
  }
  const cache = new Map();
  const read = async (rel) => {
    const abs = path.resolve(projectRoot, rel);
    if (!fs.existsSync(abs)) throw new Error(`@goose/app-icons: image not found: ${rel}`);
    if (!cache.has(abs)) cache.set(abs, await Jimp.read(abs));
    return cache.get(abs);
  };
  for (const item of plan) {
    const target = path.join(projectRoot, item.file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (item.xml !== undefined) {
      fs.writeFileSync(target, item.xml, 'utf8');
      continue;
    }
    let image;
    if (item.kind === 'notification') {
      image = notificationImage(Jimp, await read(item.src), item.size);
    } else if (item.kind === 'legacy') {
      if (item.src) {
        image = resizePremultiplied(Jimp, await read(item.src), item.size, item.size);
      } else {
        const [bg, fg] = item.fallback;
        const canvas = new Jimp(item.size, item.size, 0xffffffff);
        canvas.composite(resizePremultiplied(Jimp, await read(bg), item.size, item.size), 0, 0);
        canvas.composite(resizePremultiplied(Jimp, await read(fg), item.size, item.size), 0, 0);
        image = canvas;
      }
    } else {
      image = resizePremultiplied(Jimp, await read(item.src), item.size, item.size);
    }
    fs.writeFileSync(target, await image.getBufferAsync(Jimp.MIME_PNG));
  }
  return plan.map((p) => p.file);
}

function safeReaddir(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

/**
 * After everything else has written the manifest: the notification meta-data must still point at ic_stat_flock.
 * expo-notifications removes that meta-data when it has no `icon` of its own, and the mod of the plugin listed LATER in
 * app.json runs first, so @goose/app-icons has to be listed BEFORE expo-notifications. A wrong order is an error here,
 * not a status-bar icon that silently falls back to the launcher icon.
 */
function checkNotificationMeta(manifestFile) {
  const text = fs.readFileSync(manifestFile, 'utf8');
  for (const name of NOTIFICATION_META) {
    const re = new RegExp(`android:name="${name.replace(/\./g, '\\.')}"[^>]*android:resource="@drawable/${NOTIFICATION_RESOURCE}"`);
    if (!re.test(text)) {
      throw new Error(
        `@goose/app-icons: ${name} does not point at @drawable/${NOTIFICATION_RESOURCE} in the final manifest. ` +
          'List "@goose/app-icons" BEFORE "expo-notifications" in the plugins of app.json (expo-notifications removes the entry when it has no icon, and the plugin listed later runs first).',
      );
    }
  }
}

function withAppIcons(config, options) {
  const { withAndroidManifest, withDangerousMod, withFinalizedMod } = require('expo/config-plugins');
  const opts = normalizeOptions(options);
  config = withAndroidManifest(config, (c) => {
    applyManifest(c.modResults, opts);
    return c;
  });
  config = withDangerousMod(config, [
    'android',
    async (c) => {
      await writeResources(c.modRequest.projectRoot, opts);
      return c;
    },
  ]);
  if (opts.notificationIcon) {
    config = withFinalizedMod(config, [
      'android',
      async (c) => {
        checkNotificationMeta(path.join(c.modRequest.platformProjectRoot, 'app/src/main/AndroidManifest.xml'));
        return c;
      },
    ]);
  }
  return config;
}

module.exports = withAppIcons;
module.exports.default = withAppIcons;
module.exports.normalizeOptions = normalizeOptions;
module.exports.applyManifest = applyManifest;
module.exports.plannedResources = plannedResources;
module.exports.writeResources = writeResources;
module.exports.checkNotificationMeta = checkNotificationMeta;
module.exports.constants = { MAIN_ACTIVITY, META_KEY, NOTIFICATION_RESOURCE, aliasName, resName, DENSITIES };
