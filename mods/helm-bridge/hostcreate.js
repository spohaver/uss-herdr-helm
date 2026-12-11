import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, TextareaState, Textarea } from "gpui-base";
import { theme, props, closeOverlay, setShared, notify, run, exec, checking } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label, bd, queue } from "./common.js";
import { beadPrefix } from "./alerts.js";
import { beadCandidates } from "./review.js";
import { cli, ghRepo, glRepo, repoLabels, defaultBranch, hostChanged } from "./hostcli.js";

// A dialog: a new pull/merge request for the checked-out branch, or a new issue.
// props: { view: "hostcreate", kind: "reviews" | "issues", repo: { kind, host, path }, cwd, on, overlay }.
// A PR/MR is prefilled from the branch's bead (its title with the id, its description, and
// "Closes #n" when the bead came from one of this repo's issues); a branch that isn't on
// origin yet, or has commits that aren't, is pushed first, and the button says so.

const BODY_MAX = 60000;

// The issue number a bead's external ref points at in this repo, if any.
export function closesRef(repo, ref) {
  if (!ref) return null;
  let m = /^gh-(\d+)$/.exec(ref);
  if (m && repo.host === "github.com" && repo.kind === "github") return m[1];
  m = /^gl-(\d+)$/.exec(ref);
  if (m && repo.host === "gitlab.com" && repo.kind === "gitlab") return m[1];
  const url = String(ref).replace(/\/+$/, "");
  const base = `https://${repo.host}/${repo.path}`;
  m = new RegExp(`^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/(?:-/)?(?:issues|work_items)/(\\d+)$`).exec(url);
  return m ? m[1] : null;
}

const git = (args, where) => exec("git", args, { cwd: where.cwd, on: where.on, timeout: 15000 }).catch(() => null);
const out = (r) => (r?.code === 0 ? r.stdout.trim() : null);

export class HostCreate {
  constructor(view) { this.view = view; }

  init(cx) {
    const p = props();
    this.kind = p.kind; this.repo = p.repo; this.where = { cwd: p.cwd, on: p.on ?? null };
    this.busy = false; this.error = null; this.draft = false;
    this.info = null;      // reviews: { branch, upstream, unpushed, ahead, bead, closes }
    this.labels = [];      // issues: picked labels
    this.offer = null;     // issues: the repo's labels
    this.title = InputState.new({ placeholder: this.kind === "issues" ? "What's wrong or wanted" : "What it changes" });
    this.body = TextareaState.new({ placeholder: this.kind === "issues" ? "Details, steps, what you expected" : "Why, and what to look at", rows: 8 });
    this.body.set_auto_grow(6, 16);
    this.base = InputState.new({ placeholder: "Base branch" });
    this.labelBox = InputState.new({ placeholder: "Add a label" });
    this.labelBox.on("submit", (_e, cx) => this.addLabel(this.labelBox.value(), cx));
    this.labelBox.on("change", (_e, cx) => cx.notify());
    this.title.on("submit", (_e, cx) => this.submit(cx));
    this.title.focus();
    cx.timer.after(300, () => this.title.focus());
    this.handle = cx.focus_handle();
    if (checking()) return;
    cx.spawn(async (cx) => {
      try { if (this.kind === "reviews") await this.prepare(); else this.offer = await repoLabels(this.repo, this.where); }
      catch (e) { this.error = String(e?.message ?? e); }
      cx.notify();
    });
  }

  // The branch, what of it is on origin, its base and its bead; then the prefill.
  async prepare() {
    const w = this.where;
    const branch = out(await git(["rev-parse", "--abbrev-ref", "HEAD"], w));
    if (!branch || branch === "HEAD") throw new Error("No branch is checked out here.");
    const upstream = out(await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], w));
    const unpushed = upstream ? Number(out(await git(["rev-list", "--count", "@{u}..HEAD"], w)) ?? 0) : null;
    const base = (await defaultBranch(this.repo, w)) ?? "main";
    this.base.set_value(base);
    const ahead = Number(out(await git(["rev-list", "--count", `origin/${base}..HEAD`], w)) ?? NaN);
    let bead = null;
    const prefix = beadPrefix(Object.keys(queue()?.titles ?? {}));
    for (const id of beadCandidates({ head: branch, title: "" }, prefix)) {
      const b = await bd(["show", id], w).catch(() => null);
      bead = (Array.isArray(b) ? b[0] : b) ?? null;
      if (bead?.id) break;
    }
    const closes = bead ? closesRef(this.repo, bead.external_ref) : null;
    this.info = { branch, upstream, unpushed, ahead: Number.isFinite(ahead) ? ahead : null, bead, closes };
    if (bead?.id) {
      this.title.set_value(`${bead.title} (${bead.id})`);
      const text = [bead.description?.trim(), closes ? `Closes #${closes}` : null].filter(Boolean).join("\n\n");
      this.body.set_value(text.slice(0, BODY_MAX));
    } else {
      this.title.set_value(out(await git(["log", "-1", "--format=%s"], w)) ?? "");
    }
  }

  close() {
    for (const s of [this.title, this.body, this.base, this.labelBox]) s.release();
    closeOverlay(props().overlay);
  }

  addLabel(text, cx) {
    for (const l of String(text).split(",").map((x) => x.trim()).filter(Boolean)) if (!this.labels.includes(l)) this.labels.push(l);
    this.labelBox.set_value("");
    cx.notify();
  }

  needsPush() { const i = this.info; return Boolean(i && (!i.upstream || i.unpushed > 0)); }

  submit(cx) {
    const title = this.title.value().trim();
    if (!title) { this.error = "It needs a title."; cx.notify(); return; }
    if (this.busy || (this.kind === "reviews" && !this.info)) return;
    const body = this.body.value(), base = this.base.value().trim(), repo = this.repo, w = this.where;
    this.busy = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        let made;
        if (this.kind === "reviews") {
          const { branch } = this.info;
          if (this.needsPush()) {
            this.busy = "push"; cx.notify();
            const r = await exec("git", ["push", "-u", "origin", branch], { cwd: w.cwd, on: w.on, timeout: 120000 }).catch(() => null);
            if (r?.code !== 0) throw new Error(`git push: ${(r?.stderr ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !/^remote:\s*$/.test(l)).pop() ?? "failed"}`);
            this.busy = true; cx.notify();
          }
          made = repo.kind === "github"
            ? await cli("gh", ["pr", "create", "-R", ghRepo(repo), "--head", branch, "--base", base, "--title", title, "--body", body, ...(this.draft ? ["--draft"] : [])], w, { both: true })
            : await cli("glab", ["mr", "create", "-R", glRepo(repo), "--source-branch", branch, "--target-branch", base, "--title", title, "--description", body, ...(this.draft ? ["--draft"] : []), "--yes"], w, { both: true });
        } else {
          made = repo.kind === "github"
            ? await cli("gh", ["issue", "create", "-R", ghRepo(repo), "--title", title, "--body", body, ...this.labels.flatMap((l) => ["--label", l])], w, { both: true })
            : await cli("glab", ["issue", "create", "-R", glRepo(repo), "--title", title, "--description", body, ...(this.labels.length ? ["--label", this.labels.join(",")] : []), "--yes"], w, { both: true });
        }
        // GitLab now links issues as /-/work_items/<n>.
        const m = /\/(?:pull|merge_requests|issues|work_items)\/(\d+)/.exec(made ?? "");
        const n = m ? Number(m[1]) : null;
        hostChanged(this.kind);
        if (n) setShared(this.kind === "reviews" ? "helm.review" : "helm.issue", { ...repo, n, cwd: w.cwd, on: w.on, at: Date.now() });
        run("layout.select", { stack: "helm-work", child: this.kind });
        const word = this.kind === "issues" ? "Issue" : repo.kind === "gitlab" ? "Merge request" : "Pull request";
        notify({ title: n ? `${word} ${repo.kind === "gitlab" && this.kind === "reviews" ? "!" : "#"}${n} opened` : `${word} opened`, body: title, level: "success", timeout: 4000 });
        this.close();
      } catch (e) {
        this.busy = false; this.error = String(e?.message ?? e); cx.notify();
      }
    });
  }

  render(cx) {
    const t = theme();
    const reviews = this.kind === "reviews", gl = this.repo?.kind === "gitlab", i = this.info;
    const field = (name, el, extra) => v_flex().gap(6).child(h_flex().gap(8).items_center().child(label(name, t.dim, 9.5))
      .when(Boolean(extra), (e) => e.child(div().font_family(MONO).text_size(10).text_color(t.dim).child(extra)))).child(el);
    const box = (el) => el.px(9).py(6).rounded(4).border_1().border_color(t.input).bg(t.background).text_size(12.5).text_color(t.foreground);
    const button = (id, text, primary, action) => h_flex().id(id).h(32).px(14).items_center().rounded(4)
      .border_1().border_color(primary ? t.accent : t.input).bg(primary ? t.accent : t.raised)
      .font_family(LABEL_FONT()).font_weight(600).text_size(11.5).text_color(primary ? t.accent_foreground : t.foreground)
      .hover((s) => s.opacity(0.88)).on_click(action).child(text.toUpperCase());
    const note = (text, warn) => h_flex().gap(7).items_start()
      .child(div().font_family(MONO).text_size(11.5).text_color(warn ? t.blocked : t.accent).child(warn ? GLYPH.alert : GLYPH.branch))
      .child(div().flex_1().min_w(0).text_size(12).line_height("17px").text_color(t.muted).font_family("Geist").child(text));
    const heading = reviews ? (gl ? "New merge request" : "New pull request") : "New issue";
    const go = this.busy === "push" ? "Pushing…" : this.busy ? "Opening…" : reviews && this.needsPush() ? "Push and open" : "Open";

    let top = v_flex().gap(8);
    if (reviews) {
      if (!i && !this.error) top = top.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child("Reading the branch…"));
      if (i) top = top
        .child(h_flex().gap(8).items_center()
          .child(div().min_w(0).truncate().font_family(MONO).text_size(12).text_color(t.foreground).child(`${GLYPH.branch} ${i.branch}`))
          .child(div().font_family(MONO).text_size(12).text_color(t.dim).child("→"))
          .child(box(Input.new(this.base).h(28)).w(180).font_family(MONO)))
        .when(!i.upstream, (el) => el.child(note(`${i.branch} isn't on origin yet: opening pushes it first (git push -u origin ${i.branch}).`)))
        .when(Boolean(i.upstream) && i.unpushed > 0, (el) => el.child(note(`${i.unpushed} commit${i.unpushed === 1 ? "" : "s"} not pushed yet: opening pushes ${i.unpushed === 1 ? "it" : "them"} first.`)))
        .when(i.ahead === 0, (el) => el.child(note(`No commits on ${i.branch} that ${this.base.value() || "the base"} doesn't have: there's nothing to review yet.`, true)))
        .when(Boolean(i.bead), (el) => el.child(note(`From ${i.bead.id}${i.closes ? `; closes #${i.closes} on merge` : ""}.`)));
    }

    const typed = this.labelBox.value().trim().toLowerCase();
    const offer = (this.offer ?? []).filter((l) => !this.labels.includes(l) && (!typed || l.toLowerCase().includes(typed))).slice(0, 14);

    return v_flex().id("helm-hostcreate").track_focus(this.handle)
      .on_key_down((e, cx) => { if (e.key === "escape") { cx.stop_propagation(); this.close(); } })
      .size_full().min_h(0).p(18).gap(14).bg(t.popover).text_color(t.foreground).font_family("Geist")
      .child(h_flex().items_center().gap(10)
        .child(div().flex_1().font_family(LABEL_FONT()).font_weight(600).text_size(15).child(heading.toUpperCase()))
        .child(div().min_w(0).truncate().font_family(MONO).text_size(10.5).text_color(t.dim).child(this.repo?.path ?? "")))
      .when(reviews, (el) => el.child(top))
      .child(field("Title", box(Input.new(this.title).h(34))))
      .child(field("Description", box(Textarea.new(this.body))))
      .when(!reviews, (el) => el.child(field("Labels", v_flex().gap(6)
        .child(h_flex().gap(4).flex_wrap().items_center()
          .children(this.labels.map((l, k) => h_flex().id(`hc-l-${k}`).gap(3).pl(5).pr(2).rounded(3).border(1).border_color(t.accent).items_center()
            .child(div().font_family(MONO).text_size(10.5).text_color(t.foreground).child(l))
            .child(div().id(`hc-l-${k}-x`).size(14).rounded(2).flex().items_center().justify_center().font_family(MONO).text_size(10).text_color(t.dim)
              .hover((s) => s.bg(t.hover).text_color(t.blocked)).on_click((_e, cx) => { this.labels = this.labels.filter((x) => x !== l); cx.notify(); }).child(GLYPH.close))))
          .child(box(Input.new(this.labelBox).h(26)).w(160)))
        .when(offer.length > 0, (e2) => e2.child(h_flex().gap(4).flex_wrap().children(offer.map((l, k) =>
          h_flex().id(`hc-o-${k}`).px(5).rounded(3).border(1).border_color(t.border).font_family(MONO).text_size(10).text_color(t.muted)
            .hover((s) => s.bg(t.hover).text_color(t.accent)).on_click((_e, cx) => this.addLabel(l, cx)).child(l))))))))
      .when(reviews, (el) => el.child(h_flex().id("hc-draft").gap(7).items_center().cursor_pointer()
        .on_click((_e, cx) => { this.draft = !this.draft; cx.notify(); })
        .child(div().size(14).rounded(3).border_1().border_color(this.draft ? t.accent : t.input).bg(this.draft ? t.accent : "#00000000")
          .flex().items_center().justify_center().font_family(MONO).text_size(10).text_color(t.accent_foreground).child(this.draft ? GLYPH.check : ""))
        .child(div().text_size(12.5).text_color(t.muted).child("Open as a draft"))))
      .child(div().flex_1())
      .when(Boolean(this.error), (el) => el.child(div().font_family(MONO).text_size(11.5).text_color(t.blocked).child(this.error)))
      .child(h_flex().gap(8).justify_end()
        .child(button("hc-cancel", "Cancel", false, () => this.close()))
        .child(button("hc-go", go, true, (_e, cx) => this.submit(cx))));
  }
}
