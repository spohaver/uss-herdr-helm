import { div } from "gpui-kit";
import { h_flex } from "gpui-base";
import { theme, run, layout, layoutOptions, exec, checking, appHome, readTextFile } from "herdr";
import { LABEL_FONT, MONO, location, queue } from "./common.js";

// The right column's work stack ("helm-work"). Issues and Reviews are stacks
// themselves, with a GitHub and a GitLab child; the strip shows the one that
// matches the focused repo's origin remote.
const SOURCES = [
  { id: "beads", name: "Beads" },
  { id: "jira", name: "Jira", option: "source_jira", needs: "jira" },
  { id: "issues", name: "Issues", hosted: true },
  { id: "reviews", name: "Reviews", hosted: true },
  { id: "sessions", name: "Sessions", option: "source_sessions", needs: "sessions" },
  { id: "changes", name: "Changes" },
];
const HOST_GLYPH = { github: "\u{f09b}", gitlab: "\u{f296}" };

// The tracker panels are Mission Control's mods; a tab shows only when its mod is installed.
const TRACKER_MODS = {
  jira: "mission-control-jira",
  github: "mission-control-github",
  gitlab: "mission-control-gitlab",
  sessions: "mission-control-sessions",
};
// Their blocks are hidden in the layout file, so a missing mod can't take the whole
// column down; the strip shows each one once its mod turns out to be installed.
const TRACKER_BLOCKS = {
  jira: ["jira"],
  github: ["issues-github", "reviews-github"],
  gitlab: ["issues-gitlab", "reviews-gitlab"],
  sessions: ["sessions"],
};

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// github.com (or GitHub Enterprise hosts with "github" in the name) is GitHub;
// any host with "gitlab" in it, self-hosted included, is GitLab.
function hostOf(url) {
  const host = (url.match(/^[a-z+]+:\/\/(?:[^@/]+@)?([^/:]+)/i) ?? url.match(/^(?:[^@]+@)?([^:/]+):/))?.[1]?.toLowerCase() ?? "";
  if (host.includes("github")) return "github";
  if (host.includes("gitlab")) return "gitlab";
  return null;
}

export class Sources {
  constructor(view) {
    this.view = view;
    this.hosts = new Map(); // cwd key -> "github" | "gitlab" | null
    this.key = null;
    this.installed = null; // { jira, github, gitlab, sessions } once checked
  }

  init(cx) {
    if (checking()) return;
    this.checkMods(cx);
    cx.timer.every(60000, (cx) => this.checkMods(cx)); // picks up a Mission Control install
  }

  checkMods(cx) {
    cx.spawn(async (cx) => {
      const home = appHome();
      const found = await Promise.all(Object.entries(TRACKER_MODS).map(async ([key, mod]) => {
        try { return [key, (await readTextFile(`${home}/mods/${mod}/mod.json`)) !== null]; } catch { return [key, false]; }
      }));
      const next = Object.fromEntries(found);
      if (JSON.stringify(next) === JSON.stringify(this.installed)) return;
      this.installed = next;
      this.showInstalled();
      cx.notify();
    });
  }

  showInstalled() {
    const tree = layout();
    for (const [key, ids] of Object.entries(TRACKER_BLOCKS)) {
      if (!this.installed?.[key]) continue;
      for (const id of ids) if (find(tree, id)?.hidden) run("layout.show", { id });
    }
  }

  // Until the first check finishes, assume a tracker is there (so the strip doesn't jump).
  has(key) { return this.installed ? this.installed[key] : true; }

  detect(loc, key, cx) {
    if (checking() || this.hosts.has(key) || !loc.cwd) return;
    this.hosts.set(key, null);
    cx.spawn(async (cx) => {
      try {
        const r = await exec("git", ["remote", "get-url", "origin"], { cwd: loc.cwd, on: loc.on, timeout: 5000 });
        this.hosts.set(key, r.code === 0 ? hostOf(r.stdout.trim()) : null);
      } catch { this.hosts.set(key, null); }
      cx.notify();
    });
  }

  render(cx) {
    const t = theme(), opts = layoutOptions(), tree = layout();
    const useGithub = opts.source_github !== false && this.has("github");
    const useGitlab = opts.source_gitlab !== false && this.has("gitlab");

    // Which tracker this repo uses; unknown hosts fall back to the one that's on.
    const loc = location(), key = JSON.stringify(loc);
    this.detect(loc, key, cx);
    let host = this.hosts.get(key) ?? null;
    if (host === "github" && !useGithub) host = null;
    if (host === "gitlab" && !useGitlab) host = null;
    host ??= useGithub ? "github" : useGitlab ? "gitlab" : null;

    // Point both hosted stacks at it.
    if (host) for (const stack of ["issues", "reviews"]) {
      const want = `${stack}-${host}`;
      if (find(tree, stack)?.active !== want && this.selected?.[stack] !== want) {
        this.selected = { ...this.selected, [stack]: want };
        run("layout.select", { stack, child: want });
      }
    }

    const shown = SOURCES.filter((s) => (s.hosted ? host !== null : (!s.option || opts[s.option] !== false) && (!s.needs || this.has(s.needs))));
    const active = find(tree, "helm-work")?.active ?? "beads";
    if (!shown.some((s) => s.id === active) && this.fellBackFrom !== active) {
      this.fellBackFrom = active;
      run("layout.select", { stack: "helm-work", child: "beads" });
    }
    const ready = queue()?.ready ?? 0;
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
