// payload.mjs — decode a PreToolUse payload for the bash safety hooks.
// Hooks PARSE, they do not grep (docs/decisions.md): pattern-matching raw JSON misses every
// encoding (escaped key names, decoy keys, escaped whitespace inside a command).
//
// Usage: node payload.mjs file_path|command   (the hook payload on stdin)
//   file_path  prints tool_input.file_path, decoded. Requires a non-empty string with no
//              control characters.
//   command    prints the decoded tool_input.command, lower-cased with whitespace runs collapsed
//              to one space (the fixed-string layer), then one NORMALISED line per simple command
//              (see normalise below). The hook applies its block rules to all of it.
// Exit 3 with a one-line reason on stdout when the payload is unusable; the hook blocks on it.
//
// No literal backslash appears in this file: characters are built from their codes so no tool
// or editor can decode an escape on the way into it.
import { readFileSync } from 'node:fs';

const ch = (n) => String.fromCharCode(n);
const BS = ch(92), NL = ch(10), SQ = ch(39), DQ = ch(34), BT = ch(96);
const isSpace = (c) => c === ' ' || c === ch(9) || c === ch(11) || c === ch(12) || c === ch(13);

function fail(m) { process.stdout.write(m); process.exit(3); }
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// --- Tokeniser: shell words and control operators, quotes removed, escapes resolved ---------
// Not a full shell parser. It covers what changes how a command READS: quoting, backslash
// escapes, any whitespace, and the operators that separate commands (; & && || | |& newline,
// ( ) and command substitution $( ... ) or backticks).
// Index of the ')' closing a '$(' whose body starts at k (nesting counted), or s.length.
function closeParen(s, k) {
  let depth = 1;
  for (let i = k; i < s.length; i++) {
    if (s[i] === '(') depth++;
    else if (s[i] === ')' && --depth === 0) return i;
  }
  return s.length;
}

function tokenise(s) {
  const toks = []; let w = null; let i = 0;
  const flush = () => { if (w !== null) { toks.push({ w }); w = null; } };
  const op = (o) => { flush(); toks.push({ op: o }); };
  const sub = (body) => { flush(); toks.push({ op: '(' }, ...tokenise(body), { op: ')' }); w = ''; };
  while (i < s.length) {
    const c = s[i];
    if (c === BS) { if (s[i + 1] === NL) { i += 2; continue; } w = (w ?? '') + (s[i + 1] ?? ''); i += 2; continue; }
    if (c === SQ) { const j = s.indexOf(SQ, i + 1); const e = j < 0 ? s.length : j; w = (w ?? '') + s.slice(i + 1, e); i = e + 1; continue; }
    if (c === DQ) {
      i++; w = w ?? '';
      while (i < s.length && s[i] !== DQ) {
        if (s[i] === BS && i + 1 < s.length && [DQ, BS, '$', BT, NL].includes(s[i + 1])) { if (s[i + 1] !== NL) w += s[i + 1]; i += 2; continue; }
        // A substitution inside double quotes is still a command: tokenise its body on its own
        // (Codex review 20261125-115908 #1: echo "$(git -C . push)" read as one quoted word).
        if (s[i] === '$' && s[i + 1] === '(') { const e = closeParen(s, i + 2); sub(s.slice(i + 2, e)); i = e + 1; continue; }
        if (s[i] === BT) { const j = s.indexOf(BT, i + 1); const e = j < 0 ? s.length : j; sub(s.slice(i + 1, e)); i = e + 1; continue; }
        w += s[i]; i++;
      }
      i++; continue;
    }
    if (isSpace(c)) { flush(); i++; continue; }
    if (c === NL) { op(';'); i++; continue; }
    if (c === '#' && w === null) { while (i < s.length && s[i] !== NL) i++; continue; }
    if (c === '$' && s[i + 1] === '(') { op('('); i += 2; continue; }
    if (c === BT) { op('('); i++; continue; }
    if (c === '|') { if (s[i + 1] === '|') { op('||'); i += 2; } else { op('|'); i += s[i + 1] === '&' ? 2 : 1; } continue; }
    if (c === '&') { if (s[i + 1] === '&') { op('&&'); i += 2; } else { op('&'); i++; } continue; }
    if (c === ';' || c === '(' || c === ')') { op(c); i++; continue; }
    w = (w ?? '') + c; i++;
  }
  flush();
  return toks;
}

const base = (w) => { const p = w.split('/').pop().split(BS).pop(); return p.toLowerCase().replace(/[.]exe$/, ''); };
const isAssign = (w) => /^[A-Za-z_][A-Za-z0-9_]*=/.test(w);
const home = (w) => w.replace(/^[$][{]?HOME[}]?(?=$|[/])/, '~');
const WRAPPERS = new Set(['command', 'builtin', 'exec', 'nohup', 'time', 'nice', 'env', 'doas', 'stdbuf', 'timeout']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const FETCHERS = new Set(['curl', 'wget', 'iwr', 'invoke-webrequest']);
const RUNNERS = new Set([...SHELLS, 'iex', 'invoke-expression']);
const KEYWORDS = new Set(['if', 'then', 'else', 'elif', 'do', 'while', 'until', '!', '{', 'time']);

// Short flags, combined or not, plus long flags mapped to their short letter.
function flagSet(args, longMap = {}) {
  const f = new Set(); const rest = []; let endOpts = false;
  for (const a of args) {
    if (!endOpts && a === '--') { endOpts = true; continue; }
    if (!endOpts && a.startsWith('--')) { const k = a.slice(2).split('=')[0]; f.add(longMap[k] ?? '--' + k); continue; }
    if (!endOpts && a.startsWith('-') && a.length > 1) { for (const l of a.slice(1)) f.add(l); continue; }
    rest.push(a);
  }
  return { f, rest };
}

// Strip what stands in front of the real command: env assignments, shell keywords (if, then,
// do, while, ! ...: Codex review 20261125-115908 #3), wrappers with their options, and sudo
// (recorded, since sudo is itself blocked). Used for normalisation AND pipeline endpoints, so a
// wrapper cannot hide a pipe into a shell either (same review, #2).
function strip(words) {
  const ws = words.slice(); const sudo = [];
  for (;;) {
    while (ws.length && (isAssign(ws[0]) || KEYWORDS.has(ws[0]))) ws.shift();
    if (!ws.length) return { ws, sudo };
    const n = base(ws[0]);
    if (n === 'sudo') {
      sudo.push('sudo ' + ws.slice(1).join(' '));
      ws.shift();
      while (ws.length && ws[0].startsWith('-')) { const o = ws.shift(); if (['-u', '-g', '-U', '-C', '-h', '-p'].includes(o)) ws.shift(); }
      continue;
    }
    if (WRAPPERS.has(n)) {
      ws.shift();
      while (ws.length && (ws[0].startsWith('-') || isAssign(ws[0]) || /^[0-9]+[a-z]?$/.test(ws[0]))) ws.shift();
      continue;
    }
    return { ws, sudo };
  }
}

// One simple command (array of words) -> normalised lines.
function canon(words, depth) {
  const { ws, sudo } = strip(words);
  const out = [...sudo];
  if (!ws.length) return out;
  const n = base(ws[0]); const args = ws.slice(1);
  if (SHELLS.has(n)) {
    const ci = args.findIndex((a) => /^-[a-z]*c[a-z]*$/.test(a));
    if (ci >= 0 && args[ci + 1] !== undefined && depth < 4) out.push(...normaliseLines(args[ci + 1], depth + 1));
  }
  if (n === 'eval' && depth < 4) out.push(...normaliseLines(args.join(' '), depth + 1));
  if (n === 'rm') {
    const { f, rest } = flagSet(args, { recursive: 'r', force: 'f' });
    const flags = (f.has('r') || f.has('R') ? 'r' : '') + (f.has('f') ? 'f' : '');
    const lead = 'rm' + (flags ? ' -' + flags : '');
    if (!rest.length) out.push(lead);
    for (const t of rest) out.push(lead + ' ' + home(t));
    return out;
  }
  if (n === 'git') {
    let i = 0;
    while (i < args.length && args[i].startsWith('-')) { const o = args[i]; i += ['-C', '-c'].includes(o) ? 2 : 1; }
    const sub = (args[i] ?? '').toLowerCase(); const sa = args.slice(i + 1);
    if (sub === 'push') {
      const { f, rest } = flagSet(sa);
      const force = f.has('f') || f.has('--force') || f.has('--force-with-lease') || f.has('--force-if-includes') || rest.some((r) => r.startsWith('+'));
      out.push('git push' + (force ? ' --force' : '') + (rest.length ? ' ' + rest.join(' ') : ''));
      return out;
    }
    if (sub === 'reset') {
      const hard = sa.includes('--hard'); const rest = sa.filter((a) => a !== '--hard');
      out.push('git reset' + (hard ? ' --hard' : '') + (rest.length ? ' ' + rest.join(' ') : ''));
      return out;
    }
    if (sub === 'clean') {
      const { f } = flagSet(sa, { force: 'f' });
      out.push('git clean ' + (f.has('f') && f.has('d') && f.has('x') ? '-fdx' : '-' + [...f].join('')));
      return out;
    }
    if (sub === 'branch') {
      const { f, rest } = flagSet(sa, { delete: 'd', force: 'f' });
      if (f.has('d') || f.has('D')) { for (const b of rest) out.push('git branch -d ' + b); return out; }
    }
    out.push(['git', sub, ...sa].join(' '));
    return out;
  }
  if (n === 'chmod') {
    const { f, rest } = flagSet(args, { recursive: 'R' });
    out.push('chmod' + (f.has('R') || f.has('r') ? ' -r' : '') + ' ' + rest.map(home).join(' '));
    return out;
  }
  out.push([n, ...args.map(home)].join(' '));
  return out;
}

function normaliseLines(s, depth = 0) {
  const toks = tokenise(s); const lines = []; let cur = []; let prevName = null; let pipedFrom = null;
  const end = (o) => {
    if (cur.length) {
      const { ws } = strip(cur);
      const name = ws.length ? base(ws[0]) : '';
      if (pipedFrom && RUNNERS.has(name)) lines.push(pipedFrom + ' x | ' + name);
      lines.push(...canon(cur, depth));
      prevName = name;
    }
    pipedFrom = o === '|' && FETCHERS.has(prevName) ? prevName : null;
    cur = [];
  };
  for (const t of toks) { if (t.op) end(t.op); else cur.push(t.w); }
  end(null);
  return lines;
}

let payload;
try { payload = JSON.parse(readFileSync(0, 'utf8')); } catch { fail('payload is not valid JSON'); }
if (!isObj(payload)) fail('payload is not a JSON object');
if (!isObj(payload.tool_input)) fail('payload has no tool_input object');

const mode = process.argv[2];
if (mode === 'file_path') {
  const p = payload.tool_input.file_path;
  if (typeof p !== 'string' || p === '') fail('no file_path string in tool_input — cannot verify the target is in the repo');
  if ([...p].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127)) fail('control character in write path');
  process.stdout.write(p);
} else if (mode === 'command') {
  const c = payload.tool_input.command;
  if (typeof c !== 'string') fail('no command string in tool_input');
  const collapsed = c.toLowerCase().split('').map((x) => (isSpace(x) || x === NL ? ' ' : x)).join('').replace(/ +/g, ' ');
  const lines = normaliseLines(c).map((l) => ' ' + l.toLowerCase() + ' ');
  process.stdout.write([' ' + collapsed + ' ', ...lines].join(NL));
} else {
  fail('payload.mjs: unknown mode ' + String(mode));
}
