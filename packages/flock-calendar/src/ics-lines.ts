// SPDX-License-Identifier: Apache-2.0

import { IcsError, type IcsComponent, type IcsProperty } from './types.js';

/** Lines of the file with folding undone. Accepts CRLF and LF, and a leading byte order mark. */
export function unfold(text: string): string[] {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const out: string[] = [];
  for (const raw of source.split(/\r\n|\n|\r/)) {
    if ((raw.startsWith(' ') || raw.startsWith('\t')) && out.length > 0) out[out.length - 1] += raw.slice(1);
    else out.push(raw);
  }
  return out.filter((line) => line.length > 0);
}

function decodeParam(value: string): string {
  return value.replace(/\^(n|\^|')/g, (_, c: string) => (c === 'n' ? '\n' : c === '^' ? '^' : '"'));
}

function encodeParam(value: string): string {
  return value.replace(/\^/g, '^^').replace(/\r?\n/g, '^n').replace(/"/g, "^'");
}

/** Reads one content line: `NAME;PARAM=a,b:value`. Null for a line with no colon. */
export function parseLine(line: string): IcsProperty | null {
  let i = 0;
  const n = line.length;
  while (i < n && line[i] !== ':' && line[i] !== ';') i++;
  if (i >= n || i === 0) return null;
  const name = line.slice(0, i).toUpperCase();
  const params: Record<string, string[]> = {};
  while (i < n && line[i] === ';') {
    i++;
    let j = i;
    while (j < n && line[j] !== '=' && line[j] !== ':' && line[j] !== ';') j++;
    const key = line.slice(i, j).toUpperCase();
    if (line[j] !== '=') {
      // A parameter with no value: skip it.
      i = j;
      continue;
    }
    i = j + 1;
    const values: string[] = [];
    for (;;) {
      let value = '';
      if (line[i] === '"') {
        i++;
        const close = line.indexOf('"', i);
        const stop = close < 0 ? n : close;
        value = line.slice(i, stop);
        i = Math.min(n, stop + 1);
      } else {
        let k = i;
        while (k < n && line[k] !== ',' && line[k] !== ';' && line[k] !== ':') k++;
        value = line.slice(i, k);
        i = k;
      }
      values.push(decodeParam(value));
      if (line[i] === ',') {
        i++;
        continue;
      }
      break;
    }
    if (key) (params[key] ??= []).push(...values);
  }
  if (line[i] !== ':') return null;
  return { name, params, value: line.slice(i + 1) };
}

/** Parses a file into its top-level components. Throws `IcsError` when BEGIN and END do not match. */
export function parseComponents(text: string): IcsComponent[] {
  const roots: IcsComponent[] = [];
  const stack: IcsComponent[] = [];
  for (const line of unfold(text)) {
    const prop = parseLine(line);
    if (!prop) continue;
    if (prop.name === 'BEGIN') {
      const component: IcsComponent = { name: prop.value.trim().toUpperCase(), props: [], children: [] };
      if (stack.length) stack[stack.length - 1]!.children.push(component);
      else roots.push(component);
      stack.push(component);
    } else if (prop.name === 'END') {
      const top = stack.pop();
      if (!top || top.name !== prop.value.trim().toUpperCase()) throw new IcsError('The calendar file is damaged: an END line does not match its BEGIN');
    } else if (stack.length) {
      stack[stack.length - 1]!.props.push(prop);
    }
  }
  if (stack.length) throw new IcsError('The calendar file is damaged: it stops before a component ends');
  return roots;
}

export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));
}

export function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n|\r|\n/g, '\\n');
}

/** Splits a value on commas that are not escaped. */
export function splitList(value: string): string[] {
  const out: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    const c = value[i]!;
    if (c === '\\' && i + 1 < value.length) {
      current += c + value[++i];
    } else if (c === ',') {
      out.push(current);
      current = '';
    } else current += c;
  }
  out.push(current);
  return out;
}

const NEEDS_QUOTES = /[;:,]/;

function formatLine(prop: IcsProperty): string {
  let line = prop.name;
  for (const [key, values] of Object.entries(prop.params)) {
    if (!values.length) continue;
    line += ';' + key + '=' + values.map((v) => (NEEDS_QUOTES.test(v) ? `"${encodeParam(v)}"` : encodeParam(v))).join(',');
  }
  return line + ':' + prop.value;
}

/** UTF-8 length of one code point. */
function octets(code: number): number {
  return code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
}

export function utf8Length(text: string): number {
  let total = 0;
  for (const ch of text) total += octets(ch.codePointAt(0)!);
  return total;
}

/** Folds a line at 75 octets, never inside a character. Returns the lines to join with CRLF. */
export function fold(line: string): string[] {
  const out: string[] = [];
  let current = '';
  let used = 0;
  let limit = 75;
  for (const ch of line) {
    const size = octets(ch.codePointAt(0)!);
    if (used + size > limit) {
      out.push(current);
      current = ' ';
      used = 1;
      limit = 75;
    }
    current += ch;
    used += size;
  }
  out.push(current);
  return out;
}

export function serializeProperty(prop: IcsProperty): string[] {
  return fold(formatLine(prop));
}

function emit(component: IcsComponent, out: string[]): void {
  out.push(`BEGIN:${component.name}`);
  for (const prop of component.props) out.push(...serializeProperty(prop));
  for (const child of component.children) emit(child, out);
  out.push(`END:${component.name}`);
}

/** The text of a component, with CRLF line ends and a CRLF after the last line. */
export function serializeComponent(component: IcsComponent): string {
  const out: string[] = [];
  emit(component, out);
  return out.join('\r\n') + '\r\n';
}

export function prop(name: string, value: string, params: Record<string, string[]> = {}): IcsProperty {
  return { name, params, value };
}

export function firstProp(component: IcsComponent, name: string): IcsProperty | undefined {
  return component.props.find((p) => p.name === name);
}

export function allProps(component: IcsComponent, name: string): IcsProperty[] {
  return component.props.filter((p) => p.name === name);
}
