// The control lines of a Markdown source, and the change a click on one makes. Pure text
// in, text out (no herdr imports), so markdown.js draws them and node can test them.

const TASK = /^(\s*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](\s+|$)/;
const RADIO = /^(\s*(?:[-*+]|\d+[.)])\s+)\(([ xX*])\)(\s+|$)/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;

// Where controls are in the source: [{ line, kind: "task" | "radio", checked, text, group }].
// Lines in fenced code are left alone. `group` numbers the run of consecutive radio items
// (separated only by their own continuation lines) that a click chooses within.
export function controls(source) {
  const lines = String(source ?? "").split("\n");
  const out = [];
  let fence = null, group = -1, prevRadio = false, gap = 0;
  lines.forEach((ln, i) => {
    const f = ln.match(FENCE);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; return; }
    if (f) { fence = f[1]; prevRadio = false; return; }
    const m = ln.match(TASK), r = !m && ln.match(RADIO);
    if (m) { out.push({ line: i, kind: "task", checked: m[2] !== " ", text: ln.slice(m[0].length), group: -1 }); prevRadio = false; return; }
    if (r) {
      if (!prevRadio || gap > 0) group++;
      out.push({ line: i, kind: "radio", checked: r[2] !== " ", text: ln.slice(r[0].length), group });
      prevRadio = true; gap = 0;
      return;
    }
    // A blank or unrelated line ends a radio run.
    if (ln.trim()) { prevRadio = false; }
    else if (prevRadio) gap++;
  });
  return out;
}

// The source after a click on `line`: a task flips; a radio becomes the chosen one of its
// group (clicking the chosen one clears it). Returns the source unchanged if the line has
// no control.
export function toggleLine(source, line) {
  const text = String(source ?? "");
  const all = controls(text);
  const c = all.find((x) => x.line === line);
  if (!c) return text;
  const lines = text.split("\n");
  const set = (i, on) => {
    lines[i] = lines[i].replace(c.kind === "task" ? TASK : RADIO, (_m, pre, _mark, post) =>
      c.kind === "task" ? `${pre}[${on ? "x" : " "}]${post}` : `${pre}(${on ? "x" : " "})${post}`);
  };
  if (c.kind === "task") set(line, !c.checked);
  else {
    for (const o of all) if (o.kind === "radio" && o.group === c.group) lines[o.line] = lines[o.line].replace(RADIO, (_m, pre, _mark, post) => `${pre}( )${post}`);
    if (!c.checked) set(line, true);
  }
  return lines.join("\n");
}
