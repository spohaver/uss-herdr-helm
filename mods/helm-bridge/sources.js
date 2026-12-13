import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, layout, layoutOptions, exec, checking } from "herdr";
import { LABEL_FONT, MONO, location, queueHere, find, originRepo } from "./common.js";

// The right column's work stack ("helm-work"). Issues and Reviews show the focused
// repo's host (helm-bridge's own gh/glab views); the strip names and marks them for it.
const SOURCES = [
  { id: "beads", name: "Beads" },
  { id: "jira", name: "Jira", option: "source_jira" },
  { id: "issues", name: "Issues", hosted: true },
  { id: "reviews", name: "Reviews", hosted: true },
  { id: "sessions", name: "Sessions", option: "source_sessions" },
  { id: "changes", name: "Changes" },
];
const HOST_GLYPH = { github: "\u{f09b}", gitlab: "\u{f296}" };


export class Sources {
  constructor(view) {
    this.view = view;
    this.hosts = new Map(); // cwd key -> { kind: "github" | "gitlab" | null, at }
    this.key = null;
  }
  init() {}

  detect(loc, key, cx) {
    // No answer is asked again after a minute: the person may have signed in since.
    const hit = this.hosts.get(key);
    if (checking() || !loc.cwd || (hit && (hit.kind || Date.now() - hit.at < 60000))) return;
    this.hosts.set(key, { kind: null, at: Date.now() });
    cx.spawn(async (cx) => {
      try {
        const r = await exec("git", ["remote", "get-url", "origin"], { cwd: loc.cwd, on: loc.on, timeout: 5000 });
        const kind = r.code === 0 ? (await originRepo(r.stdout, loc.on)).kind : null;
        this.hosts.set(key, { kind, at: Date.now() });
      } catch { /* no git here: the fallback shows */ }
      cx.notify();
    });
  }

  render(cx) {
    const t = theme(), opts = layoutOptions(), tree = layout();
    const useGithub = opts.source_github !== false, useGitlab = opts.source_gitlab !== false;

    // Which tracker this repo uses; unknown hosts fall back to the one that's on.
    const loc = location(), key = JSON.stringify(loc);
    this.detect(loc, key, cx);
    let host = this.hosts.get(key)?.kind ?? null;
    if (host === "github" && !useGithub) host = null;
    if (host === "gitlab" && !useGitlab) host = null;
    host ??= useGithub ? "github" : useGitlab ? "gitlab" : null;

    const shown = SOURCES.filter((s) => (s.hosted ? host !== null : !s.option || opts[s.option] !== false));
    const active = find(tree, "helm-work")?.active ?? "beads";
    if (!shown.some((s) => s.id === active) && this.fellBackFrom !== active) {
      this.fellBackFrom = active;
      run("layout.select", { stack: "helm-work", child: "beads" });
    }
    const ready = queueHere()?.ready ?? 0;
    return h_flex().id("src-strip").size_full().min_w(0).bg(t.chrome).border_b(1).border_color(t.border)
      .overflow_x_scrollbar()
      .children(shown.map((s) => {
        const on = s.id === active;
        const name = s.id === "reviews" ? (host === "gitlab" ? "MRs" : "PRs") : s.name;
        return h_flex().id(`src-${s.id}`).h_full().px(8).gap(5).items_center().flex_none()
          .border_b(2).border_color(on ? t.accent : "#00000000")
          .bg(on ? t.raised : "#00000000").hover((st) => st.bg(t.hover))
          .on_click(() => run("layout.select", { stack: "helm-work", child: s.id }))
          .when(Boolean(s.hosted && host), (el) => el.child(
            div().font_family(MONO).text_size(12).text_color(on ? t.foreground : t.dim).child(HOST_GLYPH[host])))
          .child(div().font_family(LABEL_FONT()).font_weight(600).text_size(10.5)
            .text_color(on ? t.foreground : t.dim).child(name.toUpperCase()))
          .when(s.id === "beads" && ready > 0, (el) => el.child(
            div().font_family(MONO).text_size(11).text_color(on ? t.accent : t.dim).child(String(ready))));
      }));
  }
}
