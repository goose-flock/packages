// Builds dist/tokens.json from the compiled tokens, for the site and the web kit.
// Functions are left out; everything else is plain data.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export function buildTokensJson(t) {
  return {
    $schema: 'goose-tokens/1',
    slab: t.slab,
    accents: t.accents,
    onAccent: t.onAccent,
    accentOnPaper: t.accentOnPaper,
    flockOrange: t.flockOrange,
    flockOrangeOnPaper: t.flockOrangeOnPaper,
    red: t.red,
    redOnPaper: t.redOnPaper,
    paper: t.paper,
    palettes: t.palettes,
    fontFamily: t.fontFamily,
    typeScale: t.typeScale,
    fitSteps: [...t.fitSteps],
    figureStyles: t.figureStyles,
    labelStyle: t.labelStyle,
    space: t.space,
    gutter: t.gutter,
    target: t.target,
    slabMetrics: t.slabMetrics,
    duration: t.duration,
    curve: [...t.curve],
    undoMs: t.undoMs,
    hapticFor: t.hapticFor,
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tokens = await import('../dist/index.js');
  const out = fileURLToPath(new URL('../dist/tokens.json', import.meta.url));
  writeFileSync(out, JSON.stringify(buildTokensJson(tokens), null, 2) + '\n');
  console.log(`wrote ${out}`);
}
