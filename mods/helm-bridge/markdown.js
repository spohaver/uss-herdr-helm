import { div } from "gpui-kit";
import { fonts } from "herdr";
import { v_flex, h_flex, TextView } from "gpui-base";
import { MONO, GLYPH, openLink } from "./common.js";
import { controls, toggleLine } from "./mdcontrols.js";

export { toggleLine };

// Markdown as it is meant to be shown, for every panel that holds markdown text: bead
// fields and comments, PR/MR and issue descriptions and comments. Herdr's own TextView
// draws the Markdown (headings, emphasis, lists, quotes, tables, code, links). This module
// adds what TextView can't do alone:
//
//   - links open in this computer's browser through the helm's openLink;
//   - embedded HTML is shown as text (an untrusted body must not load remote images);
//   - task-list items (`- [ ]`, `- [x]`) and radio items (`- ( )`, `- (x)`) can be clicked.
//     A click doesn't touch the pixels: it hands the caller the line to flip, and the
//     caller saves the changed source, so what's drawn always comes from what's stored.
//
// `renderMarkdown(id, source, t, opts)` draws; `toggleLine(source, line)` is the change a
// click makes (mdcontrols.js holds that pure part).

// Cuts the source into plain runs and control lines: [{ md } | { control }].
function split(source) {
  const lines = String(source ?? "").split("\n");
  const at = new Map(controls(source).map((c) => [c.line, c]));
  const parts = [];
  let run = [];
  const flush = () => { const md = run.join("\n"); if (md.trim()) parts.push({ md }); run = []; };
  lines.forEach((ln, i) => {
    const c = at.get(i);
    if (c) { flush(); parts.push({ control: c }); } else run.push(ln);
  });
  flush();
  return parts;
}

// Geist, the panels' text font, has no bold or italic face everywhere. A caller that must
// show emphasis passes `opts.font` with this: an installed font that has both, else the
// bundled label font (bold only).
const EMPHASIS_FONTS = ["Noto Sans", "Segoe UI", "Helvetica Neue", "Ubuntu", "Liberation Sans"];
export const emphasisFont = () => {
  const have = new Set(fonts());
  return EMPHASIS_FONTS.find((f) => have.has(f)) ?? "Chakra Petch";
};

function view(id, md, t, size, font) {
  const v = TextView.markdown(id, md).raw_html(false).on_link_click((url) => { openLink(url); });
  return div().text_size(size).line_height(`${Math.round(size * 1.45)}px`).text_color(t.muted).font_family(font).child(v);
}

function box(t, c, id, onToggle) {
  const radio = c.kind === "radio";
  return div().id(`${id}-box`).size(15).mt(1).flex_none().flex().items_center().justify_center()
    .rounded(radio ? 8 : 3).border_1().border_color(c.checked ? t.accent : t.dim)
    .bg(c.checked && !radio ? t.accent : "#00000000")
    .when(Boolean(onToggle), (el) => el.cursor_pointer().hover((s) => s.border_color(t.accent)))
    .tooltip(onToggle ? (radio ? "Choose this" : c.checked ? "Uncheck" : "Check") : "")
    .when(c.checked && !radio, (el) => el.font_family(MONO).text_size(11).text_color(t.accent_foreground).child(GLYPH.check))
    .when(c.checked && radio, (el) => el.child(div().size(7).rounded(4).bg(t.accent)))
    .when(Boolean(onToggle), (el) => el.on_click((_e, cx) => onToggle(c.line, cx)));
}

// Draws `source` as a column. `opts.onToggle(line, cx)` makes task and radio items
// clickable (it should save `toggleLine(full, line)`); without it they are drawn but not
// clickable. `opts.size` is the text size (12.5), `opts.font` the text font (Geist).
export function renderMarkdown(id, source, t, { onToggle = null, size = 12.5, font = "Geist" } = {}) {
  const parts = split(source);
  const col = v_flex().gap(6).min_w(0);
  if (!parts.length) return col;
  if (parts.length === 1 && parts[0].md !== undefined) return col.child(view(id, parts[0].md, t, size, font));
  return col.children(parts.map((p, i) => {
    if (p.md !== undefined) return view(`${id}-${i}`, p.md, t, size, font);
    const c = p.control, key = `${id}-c${c.line}`;
    return h_flex().gap(8).items_start().min_w(0)
      .child(box(t, c, key, onToggle))
      .child(div().flex_1().min_w(0).child(view(`${key}-t`, c.text || " ", t, size, font)));
  }));
}
