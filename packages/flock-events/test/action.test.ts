import { describe, expect, it } from 'vitest';
import {
  EVENT_ACTION_APPLY,
  EVENT_TYPES,
  MAX_EVENT_BYTES,
  buildActionApply,
  contentId,
  eventBytes,
  validateActionApply,
  validateFlockEvent,
  type ActionApplyEvent,
  type PantriAddItemsInput,
} from '../src/index.js';
import { clone } from './helpers.js';

const input = (): PantriAddItemsInput => ({
  listId: null,
  title: 'Week of 16 Nov',
  sourceRef: 'recpy:plan:p1',
  subtractStock: false,
  items: [
    { name: 'Tomatoes', qty: 6, unit: null },
    { name: 'Flour', qty: 500, unit: 'g' },
  ],
});
const apply = (): ActionApplyEvent<PantriAddItemsInput> => buildActionApply({ action: 'pantri.add_items', input: input(), source: 'recpy', issuedAt: 1_793_000_000_000 });
const reasonOf = (r: ReturnType<typeof validateActionApply>) => (r.ok ? 'ok' : r.reason);
const errs = (r: ReturnType<typeof validateActionApply>) => (r.ok ? '' : r.errors.join(' | '));
const edit = (over: Record<string, unknown>) => ({ ...clone(apply()), ...over });

describe('buildActionApply', () => {
  it('builds the wire format of the architecture sketch', () => {
    const e = apply();
    expect(e).toMatchObject({
      v: 1,
      type: 'flock.action.apply',
      source: 'recpy',
      issuedAt: 1_793_000_000_000,
      action: 'pantri.add_items',
      av: 1,
      askedBy: { kind: 'app', app: 'recpy' },
      input: input(),
    });
    expect(e.id).toMatch(/^[0-9a-f]{16}$/);
    expect('groupId' in e).toBe(false);
  });
  it('the id is stable across issuedAt and changes with the input', () => {
    const a = apply();
    const b = buildActionApply({ action: 'pantri.add_items', input: input(), source: 'recpy', issuedAt: 2_000_000_000_000 });
    expect(b.id).toBe(a.id);
    const changed = input();
    changed.items[1].qty = 600;
    const c = buildActionApply({ action: 'pantri.add_items', input: changed, source: 'recpy', issuedAt: 1_793_000_000_000 });
    expect(c.id).not.toBe(a.id);
    expect(a.id).toBe(contentId(JSON.stringify({ action: 'pantri.add_items', av: 1, input: input() })));
  });
  it('takes an explicit id and a groupId', () => {
    const e = buildActionApply({ action: 'pantri.add_items', input: input(), source: 'recpy', issuedAt: 5, id: 'mine', groupId: 'week-1' });
    expect(e.id).toBe('mine');
    expect(e.groupId).toBe('week-1');
    expect(validateActionApply(e).ok).toBe(true);
  });
  it('throws on an unknown action and on a notify name', () => {
    expect(() => buildActionApply({ action: 'pantri.nope', input: {}, source: 'recpy', issuedAt: 1 })).toThrow(/not an apply action/);
    expect(() => buildActionApply({ action: 'runr.run.completed', input: {}, source: 'runr', issuedAt: 1 })).toThrow(/not an apply action/);
  });
});

describe('validateActionApply', () => {
  it('accepts a built apply and returns its entry', () => {
    const r = validateActionApply(apply());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.event).toEqual(apply());
      expect(r.entry.name).toBe('pantri.add_items');
      expect(r.entry.kind).toBe('apply');
    }
  });
  it('accepts it after a JSON round trip and with a matching expect', () => {
    expect(validateActionApply(JSON.parse(JSON.stringify(apply())), 'pantri.add_items').ok).toBe(true);
  });
  it('envelope problems are invalid', () => {
    for (const bad of [null, 5, 'x', [], {}, edit({ v: 2 }), edit({ id: '' })]) expect(reasonOf(validateActionApply(bad))).toBe('invalid');
  });
  it('another event type is invalid', () => {
    const r = validateActionApply(edit({ type: 'runr.run.completed' }));
    expect(reasonOf(r)).toBe('invalid');
    expect(errs(r)).toMatch(/type must be flock\.action\.apply/);
  });
  it('an unknown action is unknown-action', () => {
    expect(reasonOf(validateActionApply(edit({ action: 'pantri.delete_all' })))).toBe('unknown-action');
    expect(reasonOf(validateActionApply(edit({ action: 5 })))).toBe('invalid');
  });
  it('a notify name in an apply is unknown-action', () => {
    expect(reasonOf(validateActionApply(edit({ action: 'repr.session.finished' })))).toBe('unknown-action');
  });
  it('expect that differs from action is refused', () => {
    const r = validateActionApply(apply(), 'pantri.other');
    expect(reasonOf(r)).toBe('invalid');
    expect(errs(r)).toMatch(/expected pantri\.other/);
  });
  it('av above the entry version is newer; av below 1 or fractional is invalid', () => {
    const r = validateActionApply(edit({ av: 2 }));
    expect(reasonOf(r)).toBe('newer');
    expect(errs(r)).toMatch(/newer/);
    for (const av of [0, -1, 1.5, '1', undefined]) expect(reasonOf(validateActionApply(edit({ av })))).toBe('invalid');
  });
  it('source must be a flock app and equal askedBy.app', () => {
    expect(errs(validateActionApply(edit({ source: 'repr' })))).toMatch(/source must equal askedBy\.app/);
    expect(reasonOf(validateActionApply(edit({ source: 'repr' })))).toBe('invalid');
    expect(errs(validateActionApply(edit({ source: 'evil', askedBy: { kind: 'app', app: 'evil' } })))).toMatch(/source must be a flock app/);
    expect(reasonOf(validateActionApply(edit({ askedBy: { kind: 'voice' } })))).toBe('invalid');
    expect(reasonOf(validateActionApply(edit({ askedBy: 'recpy' })))).toBe('invalid');
  });
  it('an oversize event is too-large', () => {
    const big = clone(apply());
    big.input.items = Array.from({ length: 200 }, (_, i) => ({ name: `Item ${i}`, qty: 1, unit: null, note: 'n'.repeat(300) }));
    expect(eventBytes(big)).toBeGreaterThan(MAX_EVENT_BYTES);
    expect(reasonOf(validateActionApply(big))).toBe('too-large');
  });
  it('the size check comes before the input check', () => {
    const big = clone(apply()) as unknown as { input: { pad: string; items: unknown[] } };
    big.input.items = []; // also invalid, but the size is reported first
    big.input.pad = 'x'.repeat(MAX_EVENT_BYTES);
    expect(reasonOf(validateActionApply(big))).toBe('too-large');
  });
  it('groupId is 1 to 100 characters when present', () => {
    expect(validateActionApply(edit({ groupId: 'g'.repeat(100) })).ok).toBe(true);
    expect(reasonOf(validateActionApply(edit({ groupId: 'g'.repeat(101) })))).toBe('invalid');
    expect(reasonOf(validateActionApply(edit({ groupId: '' })))).toBe('invalid');
    expect(reasonOf(validateActionApply(edit({ groupId: 5 })))).toBe('invalid');
  });
  it('input errors are prefixed input.', () => {
    const bad = clone(apply());
    bad.input.items[0].qty = -1;
    (bad.input as { subtractStock: unknown }).subtractStock = 'x';
    const r = validateActionApply(bad);
    expect(reasonOf(r)).toBe('invalid');
    expect(errs(r)).toMatch(/input\.items\[0\]\.qty/);
    expect(errs(r)).toMatch(/input\.subtractStock/);
    if (!r.ok) for (const m of r.errors) expect(m.startsWith('input.')).toBe(true);
  });
  it('an input that is not an object is invalid, never a throw', () => {
    for (const input of [null, 5, 'x', [], undefined]) expect(reasonOf(validateActionApply(edit({ input })))).toBe('invalid');
  });
  it('ignores unknown fields on the event', () => {
    expect(validateActionApply({ ...apply(), future: 1 }).ok).toBe(true);
  });
});

describe('validateFlockEvent and apply', () => {
  it('routes flock.action.apply and lists it among the event types', () => {
    expect(EVENT_TYPES).toContain(EVENT_ACTION_APPLY);
    expect(validateFlockEvent(apply())).toEqual({ ok: true, event: apply() });
  });
  it('maps a failure to errors that start with the reason', () => {
    const newer = validateFlockEvent(edit({ av: 9 }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.errors[0]).toMatch(/^newer: /);
    const unknown = validateFlockEvent(edit({ action: 'pantri.zzz' }));
    expect(unknown.ok).toBe(false);
    if (!unknown.ok) {
      expect(unknown.errors[0]).toMatch(/^unknown-action: /);
      expect('unknownType' in unknown).toBe(false);
    }
    const bad = clone(apply());
    bad.input.items = [];
    const r = validateFlockEvent(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(' ')).toMatch(/^invalid: input\.items/);
  });
});
