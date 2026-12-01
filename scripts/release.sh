#!/usr/bin/env bash
# Release the @goose packages as tarballs (no registry).
#
#   npm run release -- all            # every package
#   npm run release -- tokens         # one package (the directory name under packages/)
#   npm run release -- all --no-test  # skip the vitest run (say so in the commit)
#
# Steps: clean tree check -> build -> test -> npm pack into dist-tarballs/ -> smoke install of the
# tarballs into a scratch project (real directories, imports load) -> RELEASES.tsv -> local git tags.
# Never pushes and never publishes. Run it from the repo root.
set -euo pipefail
cd "$(dirname "$0")/.."

ALL=(tokens data-core flock-events ui-native app-icons flock-link)
target="${1:-}"
[ -n "$target" ] || { echo "usage: release.sh <tokens|data-core|flock-events|ui-native|app-icons|flock-link|all> [--no-test]" >&2; exit 2; }
shift || true
run_tests=1
for a in "$@"; do [ "$a" = "--no-test" ] && run_tests=0; done

if [ "$target" = all ]; then pkgs=("${ALL[@]}"); else pkgs=("$target"); fi
for p in "${pkgs[@]}"; do [ -f "packages/$p/package.json" ] || { echo "no such package: $p" >&2; exit 2; }; done

if [ -n "$(git status --porcelain --untracked-files=all -- . ":(exclude)RELEASES.tsv")" ]; then
  echo "refusing: the working tree has uncommitted or untracked files (a release records the commit it was built from; an untracked file under packages/ would be packed but not recorded)" >&2
  exit 1
fi
# A cut version is immutable: apps pin its sha512 in their lockfiles. Re-packing must give the same bytes, or the
# version must be bumped. (Only an unchanged re-pack is let through, and then nothing is re-recorded or re-tagged.)
for p in "${pkgs[@]}"; do
  n="$(node -p "require('./packages/$p/package.json').name")"
  v="$(node -p "require('./packages/$p/package.json').version")"
  if [ -f RELEASES.tsv ] && grep -q -P "^${n}\t${v}\t" RELEASES.tsv || git rev-parse -q --verify "refs/tags/${p}@${v}" >/dev/null; then
    echo "refusing: ${n}@${v} is already released (RELEASES.tsv or tag ${p}@${v}). Bump the version in packages/$p/package.json (and say so in its CHANGELOG.md)." >&2
    exit 1
  fi
done
commit="$(git rev-parse --short=12 HEAD)"
date_utc="$(date -u +%Y-%m-%dT%H:%MZ)"

npm run clean   # no stale files from an earlier build end up in a tarball
npm run build
if [ "$run_tests" = 1 ]; then npm test; else echo "NOTE: tests skipped (--no-test)" >&2; fi

mkdir -p dist-tarballs
tgzs=()
for p in "${pkgs[@]}"; do
  name="$(node -p "require('./packages/$p/package.json').name")"
  version="$(node -p "require('./packages/$p/package.json').version")"
  file="goose-${p}-${version}.tgz"
  rm -f "dist-tarballs/$file"
  npm pack -w "$name" --pack-destination dist-tarballs --silent >/dev/null
  [ -f "dist-tarballs/$file" ] || { echo "npm pack did not produce dist-tarballs/$file" >&2; exit 1; }
  tgzs+=("$PWD/dist-tarballs/$file")
done

# ---- smoke: install the tarballs into a scratch project, offline
smoke=.release-smoke
rm -rf "$smoke" && mkdir "$smoke"
(
  cd "$smoke"
  echo '{"name":"smoke","version":"0.0.0","private":true,"type":"module"}' > package.json
  # peers (react-native, ...) are the app's business; the smoke test only needs the packages themselves
  npm install --offline --legacy-peer-deps --no-audit --no-fund "${tgzs[@]}" >/dev/null
  for p in "${pkgs[@]}"; do
    if [ -L "node_modules/@goose/$p" ] || [ ! -d "node_modules/@goose/$p" ]; then
      echo "smoke failed: node_modules/@goose/$p is not a real directory" >&2; exit 1
    fi
  done
  has() { for p in "${pkgs[@]}"; do [ "$p" = "$1" ] && return 0; done; return 1; }
  if has tokens; then
    node --input-type=module -e "const t = await import('@goose/tokens'); if (t.accents.runr !== '#65cdf3') throw new Error('tokens: Air missing'); const j = await import('@goose/tokens/tokens.json', { with: { type: 'json' } }); if (j.default.accents.runr !== '#65cdf3') throw new Error('tokens.json')"
  fi
  if has data-core; then
    node --input-type=module -e "const d = await import('@goose/data-core'); const n = await import('@goose/data-core/node'); const db = await n.openNodeMemoryDb(); await d.migrate(db, [{version:1,name:'a',sql:'CREATE TABLE t(id TEXT)'}]); await import('@goose/data-core/testing').catch((e) => { if (!/vitest/.test(String(e))) throw e; })"
  fi
  if has flock-events; then
    node --input-type=module -e "const f = await import('@goose/flock-events'); const e = f.encodeFragment({v:1,type:'x',id:'a',source:'x',issuedAt:1}); if (!e.ok || !f.decodeFragment(e.fragment)) throw new Error('flock-events'); if (f.manifestEntry('pantri.add_items')?.kind !== 'apply' || f.MAX_EVENT_BYTES !== 65536) throw new Error('flock-events manifest')"
  fi
  if has ui-native; then
    node --input-type=module -e "const l = await import('@goose/ui-native/logic'); if (l.formatClock(84) !== '1:24') throw new Error('ui-native/logic')"
    n="$(ls node_modules/@goose/ui-native/assets/fonts/*.ttf | wc -l)"
    [ "$n" = 9 ] || { echo "smoke failed: ui-native should ship 9 fonts, found $n" >&2; exit 1; }
  fi
  if has app-icons; then
    node --input-type=module -e "const l = await import('@goose/app-icons/logic'); if (l.createIconApi(null).getIcon() !== 'clay') throw new Error('app-icons/logic')"
    node -e "const p = require('@goose/app-icons/app.plugin'); if (typeof p !== 'function' || p.normalizeOptions({sets:[{id:'a',foreground:'f',background:'b'}]}).defaultId !== 'a') throw new Error('app-icons plugin')"
    [ -f node_modules/@goose/app-icons/android/src/main/java/eu/gooseapps/appicons/GooseAppIconsModule.kt ] || { echo "smoke failed: app-icons ships no Kotlin module" >&2; exit 1; }
    [ -f node_modules/@goose/app-icons/expo-module.config.json ] || { echo "smoke failed: app-icons ships no expo-module.config.json" >&2; exit 1; }
  fi
  if has flock-link; then
    node -e "const p = require('@goose/flock-link/app.plugin'); if (typeof p !== 'function') throw new Error('flock-link plugin'); const o = p.normalizeOptions({receive:true,acceptFrom:['a.b'],knownCerts:[]}); if (!o.receive || o.knownCerts.length) throw new Error('flock-link plugin options'); let threw = false; try { p.normalizeOptions({receive:true,acceptFrom:['a.b'],knownCerts:[p.constants.PUBLIC_DEBUG_CERT_SHA256]}) } catch { threw = true } if (!threw) throw new Error('flock-link plugin accepts the public debug certificate')"
    # the inbox helpers load in plain Node: the subpath has no React Native import
    node --input-type=module -e "const i = await import('@goose/flock-link/inbox'); if (typeof i.drainInbox !== 'function') throw new Error('flock-link/inbox')"
    for f in FlockLinkModule FlockLinkProvider FlockLinkStore Certs; do
      [ -f "node_modules/@goose/flock-link/android/src/main/java/eu/gooseapps/flocklink/$f.kt" ] || { echo "smoke failed: flock-link ships no $f.kt" >&2; exit 1; }
    done
    [ -f node_modules/@goose/flock-link/expo-module.config.json ] || { echo "smoke failed: flock-link ships no expo-module.config.json" >&2; exit 1; }
    [ -f node_modules/@goose/flock-link/dist/index.js ] || { echo "smoke failed: flock-link ships no dist/index.js" >&2; exit 1; }
    [ -f node_modules/@goose/flock-link/dist/inbox.js ] || { echo "smoke failed: flock-link ships no dist/inbox.js" >&2; exit 1; }
  fi
)
rm -rf "$smoke"
echo "smoke ok"

# ---- record
[ -f RELEASES.tsv ] || printf 'name\tversion\tsha512\tcommit\tdate\n' > RELEASES.tsv
for p in "${pkgs[@]}"; do
  name="$(node -p "require('./packages/$p/package.json').name")"
  version="$(node -p "require('./packages/$p/package.json').version")"
  sum="$(sha512sum "dist-tarballs/goose-${p}-${version}.tgz" | cut -d' ' -f1)"
  printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$version" "$sum" "$commit" "$date_utc" >> RELEASES.tsv
  git tag "${p}@${version}" HEAD >/dev/null
  echo "$name@$version  $commit  dist-tarballs/goose-${p}-${version}.tgz"
done
echo "tags are local; RELEASES.tsv changed: commit it. A released version is never re-cut: bump it instead. Nothing was pushed or published."
