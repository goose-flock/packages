// The package root is CommonJS (the Expo config plugin has to be: Expo require()s app.plugin.js), but dist/ is the
// ES-module output of tsc, like the other @goose packages. A package.json inside dist/ says so.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

writeFileSync(fileURLToPath(new URL('../dist/package.json', import.meta.url)), '{ "type": "module" }\n');
