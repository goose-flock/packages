import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const plugin = require('../plugin/index.js');
/** jimp-compact, found the way Expo's own image tooling finds it (through expo and @expo/image-utils). */
const jimp = () => createRequire(createRequire(require.resolve('expo/package.json')).resolve('@expo/image-utils/package.json'))('jimp-compact');
const { normalizeOptions, applyManifest, plannedResources, writeResources } = plugin;

const sets = [
  { id: 'clay', label: 'Clay', foreground: 'a/clay-fg.png', background: 'a/clay-bg.png', monochrome: 'a/mono.png', full: 'a/clay-full.png', default: true },
  { id: 'cutout', label: 'Cutout', foreground: 'a/cut-fg.png', background: 'a/cut-bg.png', monochrome: 'a/mono.png' },
  { id: 'monogram', label: 'Monogram', foreground: 'a/mono-fg.png', background: 'a/mono-bg.png', monochrome: 'a/mono.png' },
];

/** The manifest Expo prebuild writes for a Repr-like app, in xml2js shape, with a deep link and a flock hand-off filter. */
function repoManifest() {
  return {
    manifest: {
      $: { 'xmlns:android': 'http://schemas.android.com/apk/res/android' },
      queries: [{ package: [{ $: { 'android:name': 'eu.gooseapps.flock.runr' } }] }],
      application: [
        {
          $: { 'android:name': '.MainApplication', 'android:icon': '@mipmap/ic_launcher', 'android:roundIcon': '@mipmap/ic_launcher_round' },
          'meta-data': [{ $: { 'android:name': 'expo.modules.notifications.default_notification_icon', 'android:resource': '@drawable/other' } }],
          activity: [
            {
              $: { 'android:name': '.MainActivity', 'android:exported': 'true' },
              'intent-filter': [
                {
                  action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
                  category: [{ $: { 'android:name': 'android.intent.category.LAUNCHER' } }],
                },
                {
                  action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
                  category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }, { $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
                  data: [{ $: { 'android:scheme': 'repr' } }],
                },
                {
                  action: [{ $: { 'android:name': 'eu.gooseapps.flock.action.IMPORT_EVENT' } }],
                  category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

const opts = () => normalizeOptions({ sets });
type Obj = Record<string, any>;
const app = (m: Obj) => m.manifest.application[0];

describe('normalizeOptions', () => {
  it('picks the default set and the cutout monochrome for notifications', () => {
    const o = opts();
    expect(o.defaultId).toBe('clay');
    expect(o.sets.map((s: Obj) => s.id)).toEqual(['clay', 'cutout', 'monogram']);
    expect(o.notificationIcon).toBe('a/mono.png');
  });
  it('defaults to the first set when none says default', () => {
    expect(normalizeOptions({ sets: sets.map((s) => ({ ...s, default: false })) }).defaultId).toBe('clay');
  });
  it('an explicit notificationIcon wins', () => {
    expect(normalizeOptions({ sets, notificationIcon: 'n.png' }).notificationIcon).toBe('n.png');
  });
  it('rejects empty, duplicate, badly named and two-default sets', () => {
    expect(() => normalizeOptions({})).toThrow(/non-empty/);
    expect(() => normalizeOptions({ sets: [sets[0], { ...sets[1], id: 'clay' }] })).toThrow(/duplicate/);
    expect(() => normalizeOptions({ sets: [{ ...sets[0], id: 'Bad Id' }] })).toThrow(/id/);
    expect(() => normalizeOptions({ sets: [sets[0], { ...sets[1], default: true }] })).toThrow(/only one/);
    expect(() => normalizeOptions({ sets: [{ id: 'x' }] })).toThrow(/foreground/);
  });
});

describe('applyManifest', () => {
  const launcherIn = (a: Obj) => (a['intent-filter'] ?? []).some((f: Obj) => f.category?.some((c: Obj) => c.$['android:name'] === 'android.intent.category.LAUNCHER'));

  it('writes one alias per set, only the default enabled', () => {
    const m = applyManifest(repoManifest(), opts());
    const aliases = app(m)['activity-alias'];
    expect(aliases.map((a: Obj) => [a.$['android:name'], a.$['android:enabled']])).toEqual([
      ['.MainActivityIcon_clay', 'true'],
      ['.MainActivityIcon_cutout', 'false'],
      ['.MainActivityIcon_monogram', 'false'],
    ]);
    for (const a of aliases) {
      expect(a.$['android:targetActivity']).toBe('.MainActivity');
      expect(a.$['android:exported']).toBe('true');
      expect(launcherIn(a)).toBe(true);
      expect(a['meta-data'][0].$['android:name']).toBe('eu.gooseapps.app_icon');
    }
    expect(aliases.map((a: Obj) => a['meta-data'][0].$['android:value'])).toEqual(['clay', 'cutout', 'monogram']);
    expect(aliases.map((a: Obj) => a.$['android:icon'])).toEqual(['@mipmap/goose_icon_clay', '@mipmap/goose_icon_cutout', '@mipmap/goose_icon_monogram']);
  });

  it('takes the launcher filter off MainActivity and keeps its deep links, hand-off filter and queries', () => {
    const m = applyManifest(repoManifest(), opts());
    const main = app(m).activity[0];
    expect(launcherIn(main)).toBe(false);
    const actions = main['intent-filter'].flatMap((f: Obj) => f.action.map((a: Obj) => a.$['android:name']));
    expect(actions).toEqual(['android.intent.action.VIEW', 'eu.gooseapps.flock.action.IMPORT_EVENT']);
    expect(main['intent-filter'][0].data[0].$['android:scheme']).toBe('repr');
    expect(m.manifest.queries[0].package[0].$['android:name']).toBe('eu.gooseapps.flock.runr');
  });

  it('points the application icon at the default set and drops the round icon', () => {
    const a = app(applyManifest(repoManifest(), opts()));
    expect(a.$['android:icon']).toBe('@mipmap/goose_icon_clay');
    expect(a.$['android:roundIcon']).toBeUndefined();
  });

  it('points both default-notification-icon meta-data at ic_stat_flock, replacing an existing one', () => {
    const a = app(applyManifest(repoManifest(), opts()));
    const metas = Object.fromEntries(a['meta-data'].map((m: Obj) => [m.$['android:name'], m.$]));
    expect(metas['expo.modules.notifications.default_notification_icon']).toEqual({
      'android:name': 'expo.modules.notifications.default_notification_icon',
      'android:resource': '@drawable/ic_stat_flock',
    });
    expect(metas['com.google.firebase.messaging.default_notification_icon']['android:resource']).toBe('@drawable/ic_stat_flock');
    expect(a['meta-data']).toHaveLength(2);
  });

  it('is idempotent: a second run on its own output changes nothing', () => {
    const once = applyManifest(repoManifest(), opts());
    const snapshot = JSON.stringify(once);
    applyManifest(once, opts());
    expect(JSON.stringify(once)).toBe(snapshot);
    expect(app(once)['activity-alias']).toHaveLength(3);
  });

  it('a changed default moves the enabled flag and replaces removed sets', () => {
    const once = applyManifest(repoManifest(), opts());
    applyManifest(once, normalizeOptions({ sets: [{ ...sets[0], default: false }, { ...sets[1], default: true }] }));
    const aliases = app(once)['activity-alias'];
    expect(aliases.map((a: Obj) => [a.$['android:name'], a.$['android:enabled']])).toEqual([
      ['.MainActivityIcon_clay', 'false'],
      ['.MainActivityIcon_cutout', 'true'],
    ]);
  });

  it('keeps aliases that are not ours', () => {
    const m = repoManifest();
    app(m)['activity-alias'] = [{ $: { 'android:name': '.Other', 'android:targetActivity': '.MainActivity' } }];
    applyManifest(m, opts());
    expect(app(m)['activity-alias'].map((a: Obj) => a.$['android:name'])).toEqual(['.Other', '.MainActivityIcon_clay', '.MainActivityIcon_cutout', '.MainActivityIcon_monogram']);
  });

  it('fails loudly without MainActivity', () => {
    const m = repoManifest();
    app(m).activity = [];
    expect(() => applyManifest(m, opts())).toThrow(/MainActivity/);
  });
});

describe('plannedResources', () => {
  const plan = plannedResources(opts()) as Obj[];
  const files = plan.map((p) => p.file as string);

  it('lists the adaptive layers per set and density with the right pixel sizes', () => {
    const f = plan.find((p) => p.file.endsWith('mipmap-xxxhdpi/goose_icon_clay_foreground.png'))!;
    expect(f).toMatchObject({ size: 432, src: 'a/clay-fg.png' });
    expect(plan.find((p) => p.file.endsWith('mipmap-mdpi/goose_icon_cutout_background.png'))!.size).toBe(108);
    expect(plan.find((p) => p.file.endsWith('mipmap-hdpi/goose_icon_monogram_monochrome.png'))!.size).toBe(162);
    for (const id of ['clay', 'cutout', 'monogram']) {
      for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
        for (const layer of ['foreground', 'background', 'monochrome']) expect(files).toContain(`android/app/src/main/res/mipmap-${d}/goose_icon_${id}_${layer}.png`);
        expect(files).toContain(`android/app/src/main/res/mipmap-${d}/goose_icon_${id}.png`);
      }
      expect(files).toContain(`android/app/src/main/res/mipmap-anydpi-v26/goose_icon_${id}.xml`);
    }
  });

  it('the adaptive xml has background, foreground and monochrome', () => {
    const xml = plan.find((p) => p.file.endsWith('mipmap-anydpi-v26/goose_icon_clay.xml'))!.xml as string;
    expect(xml).toContain('<background android:drawable="@mipmap/goose_icon_clay_background"/>');
    expect(xml).toContain('<foreground android:drawable="@mipmap/goose_icon_clay_foreground"/>');
    expect(xml).toContain('<monochrome android:drawable="@mipmap/goose_icon_clay_monochrome"/>');
  });

  it('has no monochrome for a set without one', () => {
    const p = plannedResources(normalizeOptions({ sets: [{ ...sets[0], monochrome: null }] })) as Obj[];
    expect(p.some((x) => x.file.includes('monochrome'))).toBe(false);
    expect((p.find((x) => x.xml) as Obj).xml).not.toContain('monochrome');
  });

  it('the notification icon is 24 dp in five densities', () => {
    const n = plan.filter((p) => p.kind === 'notification');
    expect(n.map((p) => [p.file.split('/').slice(-2).join('/'), p.size])).toEqual([
      ['drawable-mdpi/ic_stat_flock.png', 24],
      ['drawable-hdpi/ic_stat_flock.png', 36],
      ['drawable-xhdpi/ic_stat_flock.png', 48],
      ['drawable-xxhdpi/ic_stat_flock.png', 72],
      ['drawable-xxxhdpi/ic_stat_flock.png', 96],
    ]);
  });

  it('legacy icons come from the full image when given, else from the layers', () => {
    expect(plan.find((p) => p.file.endsWith('mipmap-xhdpi/goose_icon_clay.png'))).toMatchObject({ src: 'a/clay-full.png', size: 96 });
    expect(plan.find((p) => p.file.endsWith('mipmap-xhdpi/goose_icon_cutout.png'))).toMatchObject({ src: null, fallback: ['a/cut-bg.png', 'a/cut-fg.png'] });
  });

  it('no notification icon, no notification files', () => {
    const p = plannedResources({ ...opts(), notificationIcon: null }) as Obj[];
    expect(p.some((x) => x.file.includes('ic_stat_flock'))).toBe(false);
  });
});

describe('writeResources (real images)', () => {
  const root = mkdtempSync(join(tmpdir(), 'app-icons-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  beforeAll(async () => {
    const J = jimp();
    mkdirSync(join(root, 'a'), { recursive: true });
    const solid = async (name: string, color: number) => new J(256, 256, color).writeAsync(join(root, 'a', name));
    // a transparent canvas with an off-centre opaque white block: the "symbol"
    const mono = new J(256, 256, 0x00000000);
    mono.scan(60, 90, 120, 60, function (this: Obj, x: number, y: number, i: number) {
      this.bitmap.data.set([255, 255, 255, 255], i);
    });
    await mono.writeAsync(join(root, 'a', 'mono.png'));
    await solid('clay-bg.png', 0xc87a50ff);
    await solid('clay-full.png', 0xc87a50ff);
    await solid('clay-fg.png', 0x00000000);
    for (const n of ['cut-bg.png', 'mono-bg.png']) await solid(n, 0x000000ff);
    for (const n of ['cut-fg.png', 'mono-fg.png']) await solid(n, 0x00000000);
  });

  const tree = (dir: string): Record<string, string> => {
    const out: Record<string, string> = {};
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else out[p.slice(root.length)] = createHash('sha1').update(readFileSync(p)).digest('hex');
      }
    };
    walk(dir);
    return out;
  };

  it('writes every planned file, and a second run produces identical files', async () => {
    const o = opts();
    const written: string[] = await writeResources(root, o);
    expect(written.length).toBe(plannedResources(o).length);
    const first = tree(join(root, 'android'));
    expect(Object.keys(first).length).toBe(written.length);
    await writeResources(root, o);
    expect(tree(join(root, 'android'))).toEqual(first);
  });

  it('removes files of a set that is no longer configured', async () => {
    await writeResources(root, normalizeOptions({ sets: [sets[0]] }));
    const files = Object.keys(tree(join(root, 'android')));
    expect(files.some((f) => f.includes('goose_icon_cutout'))).toBe(false);
    expect(files.some((f) => f.includes('goose_icon_clay_foreground'))).toBe(true);
    await writeResources(root, opts());
  });

  it('the notification icon is a white silhouette, cropped and centred, on transparent', async () => {
    const J = jimp();
    const img = await J.read(join(root, 'android/app/src/main/res/drawable-xxxhdpi/ic_stat_flock.png'));
    expect(img.bitmap.width).toBe(96);
    let opaque = 0, nonWhite = 0, minX = 96, maxX = -1;
    img.scan(0, 0, 96, 96, function (this: Obj, x: number, _y: number, i: number) {
      const d = this.bitmap.data;
      if (d[i + 3] > 200) {
        opaque++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) nonWhite++;
      }
    });
    expect(opaque).toBeGreaterThan(0);
    expect(nonWhite).toBe(0);
    // 120 x 60 block: width fills 20 of 24 dp = 80 px of 96, centred
    expect(maxX - minX + 1).toBeGreaterThanOrEqual(78);
    expect(maxX - minX + 1).toBeLessThanOrEqual(82);
    expect(Math.abs((minX + maxX) / 2 - 47.5)).toBeLessThan(1.5);
    // the corner stays transparent
    expect(img.getPixelColor(0, 0) & 0xff).toBe(0);
  });

  it('a missing image fails with its name', async () => {
    await expect(writeResources(root, normalizeOptions({ sets: [{ ...sets[0], foreground: 'a/nope.png' }] }))).rejects.toThrow(/nope\.png/);
  });
});

describe('checkNotificationMeta', () => {
  const dir = mkdtempSync(join(tmpdir(), 'app-icons-manifest-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const meta = (name: string, res: string) => `<meta-data android:name="${name}" android:resource="${res}"/>`;
  const write = (body: string) => {
    const f = join(dir, 'AndroidManifest.xml');
    writeFileSync(f, `<manifest><application>${body}</application></manifest>`);
    return f;
  };
  const both = [
    meta('expo.modules.notifications.default_notification_icon', '@drawable/ic_stat_flock'),
    meta('com.google.firebase.messaging.default_notification_icon', '@drawable/ic_stat_flock'),
  ].join('');

  it('passes when both entries point at ic_stat_flock', () => {
    expect(() => plugin.checkNotificationMeta(write(both))).not.toThrow();
  });
  it('fails, naming the plugin order, when expo-notifications removed them', () => {
    expect(() => plugin.checkNotificationMeta(write(''))).toThrow(/BEFORE "expo-notifications"/);
  });
  it('fails when one points elsewhere', () => {
    const f = write(meta('expo.modules.notifications.default_notification_icon', '@drawable/notification_icon') + meta('com.google.firebase.messaging.default_notification_icon', '@drawable/ic_stat_flock'));
    expect(() => plugin.checkNotificationMeta(f)).toThrow(/default_notification_icon/);
  });
});

describe('package shape', () => {
  it('app.plugin.js exposes the plugin function', () => {
    expect(require('../app.plugin.js')).toBe(plugin);
    expect(typeof plugin).toBe('function');
  });
});
