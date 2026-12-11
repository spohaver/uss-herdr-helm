import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { theme, shared, setShared, run, window, checking, layout, exec } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, bd, queue, openLink, location, parseOrigin } from "./common.js";
import { beadPrefix } from "./alerts.js";
import { loadReview, beadCandidates } from "./review.js";
import { find } from "./hosted.js";

// The PR/MR brief, under the PRs/MRs list: the pull or merge request picked there (shared
// helm.review = { kind, host, path, n, cwd, on, at }), read through gh or glab. Read-only
// for now: state, review, checks, merge readiness, description, comments, files, and the
// bead it's for. Reloads on a new pick, on refresh, and every POLL_MS while shown.

const POLL_MS = 60000;
const BODY_MAX = 6000;
const FILES_SHOWN = 40;

const ago = (iso) => {
  const t = Date.parse(iso ?? "");
  if (!Number.isFinite(t)) return "";
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

const CHECK = {
  pass: { glyph: GLYPH.check, tone: "done" }, fail: { glyph: GLYPH.alert, tone: "blocked" },
  running: { glyph: GLYPH.refresh, tone: "working" }, pending: { glyph: "\u{f0766}", tone: "dim" },
  manual: { glyph: "\u{f040a}", tone: "dim" }, skipped: { glyph: "\u{f0374}", tone: "dim" }, canceled: { glyph: "\u{f0156}", tone: "dim" },
};
const REVIEWER = { approved: ["Approved", "done"], changes: ["Changes requested", "blocked"], requested: ["Requested", "dim"],
  commented: ["Commented", "muted"], dismissed: ["Dismissed", "dim"] };

export class ReviewBrief {
  constructor(view) { this.view = view; this.key = null; this.token = 0; this.data = null; this.error = null; this.loading = false; this.bead = null; this.open = {}; }

  init(cx) {
    if (checking()) return;
    cx.timer.every(POLL_MS, (cx) => {
      if (window()?.visible === false || find(layout(), "helm-work")?.active !== "reviews") return;
      this.load(cx);
    });
  }

  load(cx) {
    const sel = shared("helm.review");
    if (checking() || !sel?.n) return;
    const token = ++this.token;
    this.loading = true;
    cx.spawn(async (cx) => {
      // Called from render too: redraw only once that draw is over.
      await Promise.resolve();
      cx.notify();
      const repo = { kind: sel.kind, host: sel.host, path: sel.path }, where = { cwd: sel.cwd, on: sel.on ?? null };
      let data = null, error = null;
      try { data = await loadReview(repo, sel.n, where); } catch (e) { error = String(e?.message ?? e); }
      if (token !== this.token) return;
      this.loading = false;
      this.data = data; this.error = error;
      cx.notify();
      // Then the bead it's for, in this same task (a task started from here can't redraw).
      const bead = data ? await this.findBead(data, where) : null;
      if (token !== this.token) return;
      this.bead = bead;
      cx.notify();
    });
  }

  // The bead it's for, if an id in its branch or title is one bd knows here.
  async findBead(data, where) {
    const prefix = beadPrefix(Object.keys(queue()?.titles ?? {}));
    for (const id of beadCandidates(data, prefix)) {
      const b = await bd(["show", id], where).catch(() => null);
      const bead = Array.isArray(b) ? b[0] : b;
      if (bead?.id) return { id: bead.id, title: bead.title, status: bead.status };
    }
    return null;
  }

  showBead() {
    const sel = shared("helm.review");
    setShared("helm.bead", { id: this.bead.id, cwd: sel?.cwd, on: sel?.on ?? null, at: Date.now() });
    run("layout.select", { stack: "helm-work", child: "beads" });
  }

  chip(t, text, color, id) {
    return div().id(id).px(6).py(1).rounded(3).border(1).border_color(color).flex_none()
      .font_family(MONO).text_size(10.5).text_color(color).child(text);
  }

  // A section is open unless folded; `fold` is its default (the checks fold when all is well).
  isOpen(id, fold = false) { return this.open[id] ?? !fold; }

  heading(t, name, extra, id, fold = false) {
    const folded = id && !this.isOpen(id, fold);
    return h_flex().id(id ?? `hd-${name}`).gap(8).items_center()
      .when(Boolean(id), (el) => el.cursor_pointer().on_click((_e, cx) => { this.open[id] = folded; cx.notify(); }))
      .child(label(name, t.dim, 9.5))
      .when(Boolean(extra), (el) => el.child(div().font_family(MONO).text_size(10).text_color(t.dim).child(extra)))
      .child(div().flex_1().h(1).bg(t.border))
      .when(Boolean(id), (el) => el.child(div().font_family(MONO).text_size(11).text_color(t.dim).child(folded ? GLYPH.chevronRight : GLYPH.chevronDown)));
  }

  body(t, r) {
    const stateColor = r.state === "merged" ? t.done : r.state === "closed" ? t.dim : r.draft ? t.dim : t.accent;
    const reviewChip = r.review === "approved" ? ["APPROVED", t.done] : r.review === "changes" ? ["CHANGES REQUESTED", t.blocked]
      : r.review === "required" ? ["REVIEW REQUIRED", t.dim] : null;
    const failing = r.checks.filter((c) => c.state === "fail").length, passing = r.checks.filter((c) => c.state === "pass").length;
    const when = r.state === "merged" ? `merged ${ago(r.mergedAt)}` : r.state === "closed" ? `closed ${ago(r.closedAt)}` : `opened ${ago(r.created)}`;
    const text = r.body.trim().length > BODY_MAX ? `${r.body.trim().slice(0, BODY_MAX)}…` : r.body.trim();
    const groups = [];
    for (const c of r.checks) { const g = groups.find((x) => x.name === c.group); if (g) g.items.push(c); else groups.push({ name: c.group, items: [c] }); }

    // All checks done and none failed: the list starts folded.
    const quiet = r.checks.length > 0 && !r.checks.some((c) => c.state === "fail" || c.state === "running");
    const merge = r.merge && r.draft ? { ok: false, text: "Draft: mark it ready before merging" } : r.merge;
    return v_flex().p(14).gap(14)
      // State, review, draft, then who and when
      .child(h_flex().gap(6).items_center().flex_wrap().flex_none()
        .child(this.chip(t, (r.state === "open" && r.draft ? "DRAFT" : r.state).toUpperCase(), stateColor, "rb-state"))
        .when(Boolean(reviewChip), (el) => el.child(this.chip(t, reviewChip[0], reviewChip[1], "rb-review")))
        .when(Boolean(merge && merge.ok === false && !r.draft), (el) => el.child(this.chip(t, /onflict/.test(merge.text) ? "CONFLICTS" : "BLOCKED", t.blocked, "rb-merge")))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(`@${r.author} · ${when}`)))
      .child(div().text_size(15).line_height("21px").font_weight(500).text_color(t.foreground).child(r.title))
      // Branches and size
      .child(v_flex().gap(4)
        .child(div().min_w(0).truncate().font_family(MONO).text_size(11).text_color(t.muted).child(`${GLYPH.branch} ${r.head} → ${r.base}`))
        .child(h_flex().gap(10).items_center()
          .child(div().font_family(MONO).text_size(11).text_color(r.size.additions ? t.done : t.dim).child(`+${r.size.additions}`))
          .child(div().font_family(MONO).text_size(11).text_color(r.size.deletions ? t.blocked : t.dim).child(`−${r.size.deletions}`))
          .child(div().font_family(MONO).text_size(11).text_color(t.dim).child(`${r.size.files} file${r.size.files === 1 ? "" : "s"}`))
          .when(r.labels.length > 0, (el) => el.children(r.labels.slice(0, 4).map((l, i) => div().id(`rb-l-${i}`).px(5).rounded(3).border(1).border_color(t.border)
            .font_family(MONO).text_size(9.5).text_color(t.muted).child(l))))))
      // The bead it's for
      .when(Boolean(this.bead), (el) => el.child(h_flex().id("rb-bead").gap(8).items_center().px(8).py(5).rounded(4).border(1).border_color(t.border)
        .cursor_pointer().hover((s) => s.bg(t.hover)).tooltip("Show the bead in Beads").on_click(() => this.showBead())
        .child(label("Bead", t.dim, 9))
        .child(div().flex_none().font_family(MONO).text_size(11).text_color(t.accent).child(this.bead.id))
        .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(this.bead.status === "closed" ? t.muted : t.foreground).child(this.bead.title ?? ""))
        .when(this.bead.status === "closed", (el) => el.child(div().font_family(MONO).text_size(10).text_color(t.done).child("CLOSED")))))
      // Merge readiness (open only)
      .when(Boolean(merge?.text), (el) => el.child(h_flex().gap(8).items_center()
        .child(div().font_family(MONO).text_size(12).text_color(merge.ok === true ? t.done : merge.ok === false && !r.draft ? t.blocked : t.dim)
          .child(merge.ok === true ? GLYPH.merge : merge.ok === false ? GLYPH.blocked : CHECK.pending.glyph))
        .child(div().text_size(12).text_color(t.muted).child(merge.text))))
      // Checks: GitHub's check runs, or the GitLab pipeline's jobs by stage
      .child(v_flex().gap(5)
        .child(this.heading(t, "Checks", r.checks.length ? `${passing}/${r.checks.length} passed${failing ? ` · ${failing} failed` : ""}` : null, "rb-h-checks", quiet))
        .when(this.isOpen("rb-h-checks", quiet), (el) => el
          .when(!r.checks.length, (e2) => e2.child(div().text_size(12).text_color(t.dim).child(r.pipeline ? "No jobs" : "No checks ran")))
          .children(groups.map((g, gi) => v_flex().gap(2)
            .when(Boolean(g.name), (e2) => e2.child(div().font_family(MONO).text_size(9.5).text_color(t.dim).child(g.name)))
            .children(g.items.map((c, i) => h_flex().id(`rb-c-${gi}-${i}`).gap(8).items_center().px(4).rounded(3)
              .when(Boolean(c.url), (e3) => e3.cursor_pointer().hover((s) => s.bg(t.hover)).on_click(() => openLink(c.url)))
              .child(div().w(14).flex_none().font_family(MONO).text_size(11.5).text_color(t[CHECK[c.state]?.tone ?? "dim"]).child(CHECK[c.state]?.glyph ?? ""))
              .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(c.state === "fail" ? t.foreground : t.muted).child(c.name))))))))
      // Reviewers
      .when(r.reviewers.length > 0, (el) => el.child(v_flex().gap(4)
        .child(this.heading(t, "Reviews", null))
        .children(r.reviewers.map((x, i) => h_flex().id(`rb-r-${i}`).gap(8).items_center()
          .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(11.5).text_color(t.muted).child(`@${x.name}`))
          .child(div().font_family(MONO).text_size(10.5).text_color(t[REVIEWER[x.state]?.[1] ?? "dim"]).child((REVIEWER[x.state]?.[0] ?? x.state).toUpperCase()))))))
      // Description
      .when(Boolean(text), (el) => el.child(v_flex().gap(5)
        .child(this.heading(t, "Description", null, "rb-h-desc"))
        .when(this.isOpen("rb-h-desc"), (e2) => e2.child(div().text_size(12.5).line_height("18px").text_color(t.muted).font_family("Geist").child(text)))))
      // Comments
      .child(v_flex().gap(8)
        .child(this.heading(t, "Comments", String(r.comments.length), "rb-h-comments"))
        .when(this.isOpen("rb-h-comments"), (el) => el
          .when(!r.comments.length, (e2) => e2.child(div().text_size(12).text_color(t.dim).child("No comments")))
          .children(r.comments.map((c, i) => v_flex().id(`rb-cm-${i}`).gap(3)
            .child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(`@${c.author} · ${ago(c.at)}`))
            .child(div().text_size(12.5).line_height("18px").text_color(t.muted).font_family("Geist")
              .child(c.body.length > 2000 ? `${c.body.slice(0, 2000)}…` : c.body))))))
      // Files
      .child(v_flex().gap(3)
        .child(this.heading(t, "Files", String(r.size.files), "rb-h-files"))
        .when(this.isOpen("rb-h-files"), (el) => el
          .children(r.files.slice(0, FILES_SHOWN).map((f, i) => h_flex().id(`rb-f-${i}`).gap(8).items_center()
            .child(div().flex_1().min_w(0).truncate().font_family(MONO).text_size(11).text_color(t.muted).child(f.path))
            .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(f.additions ? t.done : t.dim).child(`+${f.additions}`))
            .child(div().flex_none().font_family(MONO).text_size(10.5).text_color(f.deletions ? t.blocked : t.dim).child(`−${f.deletions}`))))
          .when(r.files.length > FILES_SHOWN, (e2) => e2.child(div().font_family(MONO).text_size(10.5).text_color(t.dim)
            .child(`+${r.files.length - FILES_SHOWN} more: open it in the browser`)))));
  }

  // The folder's host, so the header says PR or MR before anything is picked.
  followHost(cx) {
    const loc = location(), key = JSON.stringify(loc);
    if (key === this.hostKey || checking()) return;
    this.hostKey = key;
    cx.spawn(async (cx) => {
      const r = loc.cwd ? await exec("git", ["remote", "get-url", "origin"], { cwd: loc.cwd, on: loc.on, timeout: 5000 }).catch(() => null) : null;
      const kind = r?.code === 0 ? parseOrigin(r.stdout).kind ?? null : null;
      if (key !== this.hostKey || kind === this.hostKind) return;
      this.hostKind = kind;
      cx.notify();
    });
  }

  render(cx) {
    const t = theme();
    this.followHost(cx);
    const sel = shared("helm.review");
    const key = sel?.n ? JSON.stringify([sel.host, sel.path, sel.n]) : null;
    if (key !== this.key) {
      this.key = key; this.data = null; this.error = null; this.bead = null; this.open = {};
      if (key) this.load(cx);
    }
    const word = (sel?.kind ?? this.hostKind) === "gitlab" ? "MR" : "PR";
    const r = this.data;

    const head = v_flex().flex_none()
      .child(h_flex().h(38).px(12).gap(8).items_center().border_b(1).border_color(t.border)
        .child(label(`${word} brief`, t.muted, 11))
        .child(div().flex_1())
        .when(Boolean(sel?.n), (el) => el
          .child(div().font_family(MONO).text_size(12).text_color(t.accent).child(sel.kind === "gitlab" ? `!${sel.n}` : `#${sel.n}`))
          .child(div().id("rb-refresh").size(22).rounded(4).flex().items_center().justify_center()
            .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Reload").on_click((_e, cx) => this.load(cx)).child(GLYPH.refresh))
          .when(Boolean(r?.url), (e2) => e2.child(div().id("rb-open").h(22).px(7).rounded(4).flex().items_center().border(1).border_color(t.border)
            .font_family(LABEL_FONT()).font_weight(600).text_size(9.5).text_color(t.muted).hover((s) => s.bg(t.hover).text_color(t.foreground))
            .tooltip("Open in the browser").on_click(() => openLink(r.url)).child("OPEN")))))
      .child(div().relative().h(2).w_full().flex_none().overflow_hidden()
        .when(this.loading, (el) => el.child(div().absolute().top(0).h(2).w(48).rounded(1).bg(t.accent)
          .loop("left", { from: -48, to: 320, period: 1400 }))));

    let body;
    if (!sel?.n) body = v_flex().p(16).gap(6)
      .child(label("Nothing selected", t.dim, 11))
      .child(div().text_size(12).text_color(t.muted).font_family("Geist").child(`Pick a ${word === "MR" ? "merge" : "pull"} request in the list above.`));
    else if (this.error) body = v_flex().p(16).gap(6)
      .child(label(`Couldn't read ${word === "MR" ? "!" : "#"}${sel.n}`, t.blocked, 11))
      .child(div().font_family(MONO).text_size(11).text_color(t.dim).child(this.error));
    else if (!r) body = v_flex();
    else body = this.body(t, r);

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(head)
      .child(v_flex().id("rb-scroll").flex_1().min_h(0).overflow_y_scrollbar().child(body));
  }
}
