# Goose Flock packages

The `@goose/*` shared packages of the Goose Flock apps: `tokens`, `ui-native`, `data-core`, `flock-events`, `flock-calendar`, `flock-link` and `app-icons`. `flock-core` (the shared core, so far the synthetic persona generator) is in the repository but not released yet.

Start with [docs/PACKAGES.md](docs/PACKAGES.md): what is in each package, versioning, how an app vendors and upgrades a tarball.

```
npm install                          # install dependencies
npm run build                        # tsc -b + dist/tokens.json
npm run typecheck
npm test                             # vitest, every package
npm run release -- all               # dist-tarballs/*.tgz (bump a package version first)
```

## Licence

The code in this repository is licensed under the [Apache License 2.0](LICENSE) (`Apache-2.0`). Copyright 2026 Goose Data SRL. Each package folder under `packages/` carries its own copy of `LICENSE` and `NOTICE`. Documentation in this repository is licensed under Apache-2.0 together with the code, except the Goose Flock logo (see packages/ui-native/NOTICE).

The Archivo fonts in `packages/ui-native/assets/fonts` are licensed under the SIL Open Font License 1.1, not under Apache-2.0; the licence text is in `OFL.txt` next to them.

The Goose Flock name and logo and the app names (Repr, Runr, Nibbl, Recpy, Pantri, Goosie) belong to Goose Data SRL and are not covered by the Apache License ([TRADEMARKS.md](https://github.com/goose-flock/.github/blob/main/TRADEMARKS.md)).
