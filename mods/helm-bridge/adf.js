// Atlassian Document Format (what Jira stores a description or a comment as) as Markdown,
// for markdown.js to draw. Pure data in, text out (no herdr imports), so node can test it.
//
// Both ways of connecting answer with ADF: REST api/3 does, and so does `twg jira workitem
// get`. A plain string is shown as it was written, never read as markup.
//
// Everything Jira holds as text is escaped, so a `*` or a `#` typed in Jira stays one. No
// image syntax is ever written (a ticket must not load remote images), and only web and
// mail addresses become links.

const BLANK = "​";   // zero width: see `wrap`

const SAFE = /^(https?:|mailto:)/i;
const URL = /https?:\/\/[^\s<>"'`]+/g;

const escapeText = (s) => String(s).replace(/[\\`*_[\]<>~&|$]/g, "\\$&");

// Text with its bare web addresses as <autolinks>, which need no escaping.
function withUrls(text) {
  let out = "", from = 0;
  for (const m of text.matchAll(URL)) {
    let url = m[0].replace(/[.,;:!?]+$/, "");
    while (url.endsWith(")") && url.split("(").length < url.split(")").length) url = url.slice(0, -1);
    out += `${escapeText(text.slice(from, m.index))}<${url}>`;
    from = m.index + url.length;
  }
  return out + escapeText(text.slice(from));
}

// A line of prose must not turn into a heading, list, quote, rule, task box or radio button
// (markdown.js's `- (x)`) by how it starts. `*`, `_`, `[`, `>` and `~` are already escaped.
const escapeStart = (line) => line
  .replace(/^[ \t]+/, "")
  .replace(/^\((?=[ xX*]\))/, "\\(")
  .replace(/^([#+=-])/, "\\$1")
  .replace(/^(\d{1,9})([.)])(?=\s|$)/, "$1\\$2");

function codeSpan(text) {
  const runs = text.match(/`+/g) ?? [];
  let fence = "`";
  while (runs.includes(fence)) fence += "`";
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

const linkTo = (text, href) => `[${text}](<${href.replace(/[<>\n]/g, encodeURIComponent)}>)`;

// One inline node as a piece: its Markdown and the marks around it.
function piece(n) {
  const marks = n.marks ?? [];
  const has = (type) => marks.some((m) => m.type === type);
  const href = marks.find((m) => m.type === "link")?.attrs?.href ?? null;
  const p = { md: "", strong: has("strong"), em: has("em"), strike: has("strike"), link: null };
  switch (n.type) {
    case "text": {
      const text = String(n.text ?? "");
      if (href && SAFE.test(href)) {
        p.link = href;
        p.md = has("code") ? codeSpan(text) : escapeText(text);
      } else {
        p.md = has("code") ? codeSpan(text) : withUrls(text);
        // An address this computer shouldn't open is shown, not linked.
        if (href && href !== text) p.md += ` (${escapeText(href)})`;
      }
      return p;
    }
    case "hardBreak": p.md = "\\\n"; return p;
    case "mention": p.md = escapeText(n.attrs?.text ?? "@someone"); return p;
    case "emoji": p.md = escapeText(n.attrs?.text ?? n.attrs?.shortName ?? ""); return p;
    case "status": p.md = n.attrs?.text ? codeSpan(String(n.attrs.text).toUpperCase()) : ""; return p;
    case "date": {
      const ms = Number(n.attrs?.timestamp);
      p.md = Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : "";
      return p;
    }
    case "inlineCard": case "blockCard": case "embedCard": {
      const url = String(n.attrs?.url ?? "");
      p.md = SAFE.test(url) ? withUrls(url) : escapeText(url);
      return p;
    }
    case "media": case "mediaInline": p.md = attachment(n); return p;
    default: p.md = inline(n.content); return p;
  }
}

function attachment(n) {
  const url = String(n.attrs?.url ?? "");
  return SAFE.test(url) ? linkTo("attachment", url) : "\\[attachment\\]";
}

const PUNCT = /[\p{P}\p{S}]/u;
const WORD = /[^\s\p{P}\p{S}]/u;

// Puts `mark` around `body`. Markdown only reads emphasis when the marker touches the text:
// spaces move outside, and where punctuation meets a marker beside a letter ("**Note:**x")
// a zero-width space keeps the marker readable.
function wrap(body, mark, before, after) {
  const [, lead, core, trail] = /^((?:\s|\\\n)*)([\s\S]*?)((?:\s|\\\n)*)$/.exec(body);
  if (!core) return body;
  const open = !lead && WORD.test(before) && PUNCT.test(core[0]) ? BLANK : "";
  const close = !trail && WORD.test(after) && PUNCT.test(core[core.length - 1]) ? BLANK : "";
  return `${lead}${mark}${open}${core}${close}${mark}${trail}`;
}

const MARKS = [["link"], ["strong", "**"], ["em", "*"], ["strike", "~~"]];

// Neighbours that share a mark are wrapped once, outermost mark first.
function join(pieces, depth = 0, before = "", after = "") {
  if (depth === MARKS.length) return pieces.map((p) => p.md).join("");
  const [key, mark] = MARKS[depth];
  const groups = [];
  for (const p of pieces) {
    const last = groups[groups.length - 1];
    if (last && last.value === p[key]) last.list.push(p); else groups.push({ value: p[key], list: [p] });
  }
  let out = "";
  groups.forEach((g, i) => {
    const prev = out ? out[out.length - 1] : before;
    const next = groups[i + 1] ? groups[i + 1].list[0].md[0] ?? "" : after;
    const inner = join(g.list, depth + 1, g.value ? "" : prev, g.value ? "" : next);
    if (!g.value) out += inner;
    else if (key === "link") out += linkTo(inner, g.value);
    else out += wrap(inner, mark, prev, next);
  });
  return out;
}

function inline(nodes) {
  return join((nodes ?? []).filter((n) => n && typeof n === "object").map(piece));
}

const lines = (text) => text.split("\\\n").map(escapeStart).join("\\\n").replace(/(\\\n)+$/, "");

const quote = (text) => text.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n");

// A list item: the marker on its first line, the rest indented under its text.
function item(marker, body) {
  const pad = " ".repeat(marker.length);
  return body.split("\n").map((l, i) => (i ? (l ? pad + l : "") : marker + l)).join("\n");
}

const LISTS = new Set(["bulletList", "orderedList", "taskList", "decisionList"]);

// An item's blocks: a nested list sits right under its paragraph, others after a blank line.
function itemBody(nodes) {
  let out = "";
  for (const n of nodes ?? []) {
    const md = block(n);
    if (!md) continue;
    const tight = LISTS.has(n.type) && !(n.type === "orderedList" && (n.attrs?.order ?? 1) !== 1);
    out += out ? `${tight ? "\n" : "\n\n"}${md}` : md;
  }
  return out;
}

// A table cell is one line: blocks joined, lists as bullets, code as a code span.
function cell(nodes) {
  const flat = (n) => {
    if (!n || typeof n !== "object") return "";
    if (n.type === "paragraph" || n.type === "heading") return inline(n.content).replace(/\\\n/g, " ");
    if (n.type === "codeBlock") {
      const code = plain(n).replace(/\s*\n\s*/g, " ");
      return code ? codeSpan(code).replace(/\|/g, "\\|") : "";
    }
    if (n.type === "listItem") return `• ${(n.content ?? []).map(flat).filter(Boolean).join(" ")}`;
    if (!n.content) return piece(n).md;
    return n.content.map(flat).filter(Boolean).join(" ");
  };
  return (nodes ?? []).map(flat).filter(Boolean).join(" ").replace(/\n/g, " ");
}

function table(n) {
  const rows = (n.content ?? []).map((row) => ({
    head: (row.content ?? []).some((c) => c.type === "tableHeader"),
    cells: (row.content ?? []).flatMap((c) => [cell(c.content), ...Array((c.attrs?.colspan ?? 1) - 1).fill("")]),
  }));
  const width = Math.max(0, ...rows.map((r) => r.cells.length));
  if (!width) return "";
  const line = (cells) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  // Markdown needs a header row: Jira's when it has one, else an empty one.
  const head = rows[0].head ? rows.shift().cells : [];
  return [line(head), line(Array(width).fill("---")), ...rows.map((r) => line(r.cells))].join("\n");
}

const plain = (n) => (n.type === "text" ? n.text ?? "" : n.type === "hardBreak" ? "\n" : (n.content ?? []).map(plain).join(""));

function fenced(n) {
  const code = plain(n);
  let fence = "```";
  while (code.includes(fence)) fence += "`";
  const lang = String(n.attrs?.language ?? "").replace(/[^\w+#.-]/g, "");
  return `${fence}${lang}\n${code}\n${fence}`;
}

const blocks = (nodes) => (nodes ?? []).map(block).filter(Boolean).join("\n\n");

function block(n) {
  if (!n || typeof n !== "object") return "";
  const kids = n.content ?? [];
  switch (n.type) {
    case "paragraph": return lines(inline(kids));
    case "heading": {
      const text = inline(kids).replace(/\\\n/g, " ").trim().replace(/#+$/, (m) => `\\${m}`);
      return text ? `${"#".repeat(Math.min(6, Math.max(1, n.attrs?.level ?? 1)))} ${text}` : "";
    }
    case "bulletList": return kids.map((k) => item("- ", itemBody(k.content))).join("\n");
    case "orderedList": return kids.map((k, i) => item(`${(n.attrs?.order ?? 1) + i}. `, itemBody(k.content))).join("\n");
    case "taskList": return kids.map((k) => (k.type === "taskList"
      ? block(k).replace(/^(?=.)/gm, "  ")
      : `- [${k.attrs?.state === "DONE" ? "x" : " "}] ${inline(k.content).replace(/\\\n/g, " ")}`)).join("\n");
    case "decisionList": return kids.map((k) => item("- ", inline(k.content))).join("\n");
    case "codeBlock": return fenced(n);
    case "blockquote": return quote(blocks(kids));
    case "panel": {
      const type = String(n.attrs?.panelType ?? "");
      const name = ["info", "note", "warning", "error", "success", "tip"].includes(type) ? `**${type[0].toUpperCase()}${type.slice(1)}**\n\n` : "";
      return quote(`${name}${blocks(kids)}`);
    }
    case "expand": case "nestedExpand": {
      const title = escapeText(n.attrs?.title ?? "").trim();
      return [title && `**${title}**`, blocks(kids)].filter(Boolean).join("\n\n");
    }
    case "rule": return "---";
    case "table": return table(n);
    case "mediaSingle": case "mediaGroup":
      return kids.map((k) => (k.type === "caption" ? inline(k.content) : attachment(k))).filter(Boolean).join(" ");
    case "text": case "hardBreak": case "mention": case "emoji": case "status": case "date": case "inlineCard":
    case "blockCard": case "embedCard": case "media": case "mediaInline": return lines(piece(n).md);
    default: return blocks(kids);
  }
}

export function adfMarkdown(doc) {
  if (typeof doc === "string") {
    return doc.replace(/\r\n?/g, "\n").trim().split(/\n{2,}/)
      .map((p) => p.split("\n").map((l) => escapeStart(withUrls(l))).join("\\\n")).join("\n\n");
  }
  return block(doc).trim();
}

// At most `max` characters, cut between blocks where one ends near enough, with any code
// fence the cut left open closed again.
export function clip(md, max) {
  if (md.length <= max) return md;
  let cut = md.slice(0, max);
  const at = cut.lastIndexOf("\n\n");
  if (at > max / 2) cut = cut.slice(0, at);
  let open = null;
  for (const line of cut.split("\n")) {
    const f = /^[\s>]*(`{3,})/.exec(line);
    if (!f) continue;
    if (!open) open = f[0];
    else if (f[1].length >= open.trim().replace(/^[\s>]*/, "").length) open = null;
  }
  if (open) cut = `${cut}\n${open}`;
  return `${cut}\n\n…`;
}
