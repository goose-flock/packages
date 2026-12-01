import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const p = (rel: string) => fileURLToPath(new URL(rel, import.meta.url));

// Tests run on the sources (aliased below), so `npm test` does not need a build first.
export default defineConfig({
  resolve: {
    alias: [
      { find: /^@goose\/tokens$/, replacement: p('./packages/tokens/src/index.ts') },
      { find: /^@goose\/ui-native\/logic$/, replacement: p('./packages/ui-native/src/logic/index.ts') },
      { find: /^@goose\/data-core$/, replacement: p('./packages/data-core/src/index.ts') },
      { find: /^@goose\/app-icons\/logic$/, replacement: p('./packages/app-icons/src/logic.ts') },
      { find: /^@goose\/flock-core\/personas$/, replacement: p('./packages/flock-core/src/personas/index.ts') },
      { find: /^@goose\/flock-core$/, replacement: p('./packages/flock-core/src/index.ts') },
      { find: /^@goose\/flock-events$/, replacement: p('./packages/flock-events/src/index.ts') },
      { find: /^@goose\/flock-calendar$/, replacement: p('./packages/flock-calendar/src/index.ts') },
      { find: /^@goose\/flock-link\/inbox$/, replacement: p('./packages/flock-link/src/inbox.ts') },
    ],
  },
  test: { include: ['packages/*/test/**/*.test.ts'], environment: 'node' },
});
