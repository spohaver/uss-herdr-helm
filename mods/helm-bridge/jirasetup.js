import { div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { theme, props, closeOverlay, setShared, checking } from "herdr";
import { LABEL_FONT, MONO, GLYPH, label } from "./common.js";
import { scopeFor, updateSettings, bindingRoot, bindingKey, normalizeSite, hasVar, validVarName, probe, projects, usable, defaultConnection, MY_WORK_JQL } from "./jira.js";

// Jira setup, a dialog from the Jira panel: site, how to sign in (Atlassian's twg program,
// which has its own sign-in and needs no variables; or an API token, with two variables
// each checked for whether Herdr can see it), a check that signs in (finding the cloud ID
// a scoped token needs), then a project from the site's list or a JQL query. Profile id,
// bearer auth, a cloud ID override and the saved connections (each removable) wait under
// Advanced. A new site for the connection being edited is asked about: keep both, or move it.
// props: { view: "jirasetup", cwd, on, overlay }.

const DEFAULT_EMAIL = "JIRA_EMAIL";
const DEFAULT_TOKEN = "JIRA_TOKEN";
const MY_WORK = "@mywork";   // the list's first row: issues assigned to you, any project

const idFromSite = (site) => (site?.replace(/^https:\/\//, "").split(".")[0].toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/^[^a-z]+/, "") || "jira").slice(0, 60);

// The id to save a connection under. An id another site holds is never taken over, as that
// site's bindings would then read this one: one typed into Profile id is refused; the id
// being edited, or one made from the site, moves to the site's name, then -2, -3…
function idToSave(connections, site, typed, editing) {
  const taken = (id) => Boolean(connections[id]?.site) && normalizeSite(connections[id].site) !== site;
  if (typed && typed !== editing) {
    if (taken(typed)) throw new Error(`Profile id "${typed}" is already ${connections[typed].site}. Use another, or leave it empty.`);
    return typed;
  }
  if (editing && !taken(editing)) return editing;
  const base = idFromSite(site);
  let id = base;
  for (let n = 2; taken(id); n++) id = `${base}-${n}`;
  return id;
}

const siteName = (c) => (normalizeSite(c.site) ?? c.site).replace(/^https:\/\//, "");

// Said wherever Save would write the dialog's sign-in over another saved connection's.
const overwrites = (c) => `${siteName(c)} is already saved as ${c.id}: it takes the sign-in set here, also for what reads it now.`;

// Who reads a connection: how many repos are bound to it (`skip` is left out), and whether
// folders with no binding do.
function readers(s, id, skip) {
  const repos = Object.entries(s.bindings ?? {}).filter(([key, b]) => key !== skip && b?.jira?.connectionId === id).length;
  return { repos, unbound: defaultConnection(s)?.id === id };
}
const repoCount = (n, other = "") => `${n} ${other}repo${n === 1 ? "" : "s"}`;

// A saved connection that already has a site, `except` aside.
const holder = (s, site, except) => Object.values(s.connections ?? {}).find((x) => x.id !== except && usable(x) && normalizeSite(x.site) === site);

// Another connection already has the site `from` moves to: what read `from` reads it instead.
function mergeInto(s, from, to) {
  for (const b of Object.values(s.bindings)) if (b?.jira?.connectionId === from) b.jira.connectionId = to;
  if (s.preferences.jiraDefault?.connectionId === from) s.preferences.jiraDefault.connectionId = to;
  delete s.connections[from];
}

// A connection goes with what was picked on it: the bindings to it, and the default for
// every space when that was its own. Those folders then show what's left.
function removeConnection(s, id) {
  const only = Object.values(s.connections).filter(usable).length === 1;
  delete s.connections[id];
  for (const [key, b] of Object.entries(s.bindings)) if (b?.jira?.connectionId === id) delete s.bindings[key];
  const d = s.preferences.jiraDefault;
  if (d && (d.connectionId === id || (!d.connectionId && only))) delete s.preferences.jiraDefault;
}

export class JiraSetup {
  constructor(view) {
    this.view = view;
    this.mode = "twg";     // "twg" (its own sign-in) or "api" (email and token variables)
    this.vars = { email: null, token: null };  // true / false / null (unknown or not a name)
    this.check = null;     // { state: "checking" | "ok" | "error", who?, cloudId?, otherId?, message?, detail? }
    this.list = null;      // the site's projects once checked
    this.more = false;     // the site has more projects than were read: Find asks Jira
    this.found = null;     // { text, list?, error? }: Jira's answer to Find, when `more`
    this.finding = 0;      // counts what makes a search old: its answer is dropped and its paging stops
    this.project = null;   // picked key, or MY_WORK
    this.every = false;    // true: the default for every space without its own; false: this repo
    this.advanced = false;
    this.bearer = false;
    this.saving = false;
    this.error = null;
    this.existing = null;  // the connection being edited, if any
    this.settings = null;  // the settings as last read or written here
    this.key = null;       // this repo's binding key
    this.moveTo = null;    // the new site `existing` is to move to; null, or another site, keeps both
    this.removing = null;  // the id of a connection whose Remove waits for a second click
    this.dropping = false; // a removal is being written
    this.removals = 0;     // counts removals of the entered site, so a check from before one is dropped
    this.checks = 0;       // counts checks, so only the newest is kept
    this.cloudOf = { site: null, id: "" };  // the Cloud ID field's text, and the site it's for
    this.gone = false;     // the dialog has closed: nothing is searched any more
  }

  init(cx) {
    this.site = InputState.new({ placeholder: "yourteam.atlassian.net" });
    this.email = InputState.new({ placeholder: DEFAULT_EMAIL, value: DEFAULT_EMAIL });
    this.token = InputState.new({ placeholder: DEFAULT_TOKEN, value: DEFAULT_TOKEN });
    this.jql = InputState.new({ placeholder: "Or a JQL query, e.g. project = ABC AND sprint in openSprints()" });
    this.find = InputState.new({ placeholder: "Find a project" });
    this.id = InputState.new({ placeholder: "jira" });
    this.cloud = InputState.new({ placeholder: "Found when needed" });
    const changed = (what) => (_e, cx) => {
      if (what === "vars") this.checkVars(cx);
      if (what !== "find" && what !== "jql") this.forget();
      if (what === "find") this.search(cx);
      cx.notify();
    };
    this.site.on("change", (e, cx) => { this.followSite(); changed("site")(e, cx); });
    this.email.on("change", changed("vars"));
    this.token.on("change", changed("vars"));
    this.cloud.on("change", (e, cx) => { this.keepCloud(this.cloud.value()); changed("cloud")(e, cx); });
    this.find.on("change", changed("find"));
    this.jql.on("change", changed("jql"));
    this.id.on("change", (_e, cx) => cx.notify()); // the note under Site depends on it
    this.site.on("submit", (_e, cx) => this.runCheck(cx));
    if (checking()) return;
    cx.spawn(async (cx) => this.prefill(cx));
  }

  // A cloud ID names one site. The field holds it only while that site is entered, so it
  // isn't used or saved for another, and typing the first site again brings it back.
  keepCloud(id, site = normalizeSite(this.site.value())) { this.cloudOf = { site, id }; }

  followSite() {
    const { site, id } = this.cloudOf;
    if (site && id) this.cloud.set_value(normalizeSite(this.site.value()) === site ? id : "");
  }

  // Edit what this folder already uses, if anything; then check it at once.
  async prefill(cx) {
    const p = props(), loc = { cwd: p.cwd, on: p.on ?? null };
    const got = await scopeFor(loc).catch(() => null);
    const value = got?.value ?? null, scope = loc.cwd ? got?.scope ?? null : null;
    this.key = loc.cwd ? bindingKey(loc.on, await bindingRoot(loc)) : null;
    this.settings = value;
    const c = scope?.connection ?? Object.values(value?.connections ?? {}).find(usable);
    if (c) {
      this.existing = c;
      this.mode = c.kind === "twg" ? "twg" : "api";
      this.site.set_value(c.site.replace(/^https:\/\//, ""));
      this.bearer = c.auth?.kind === "bearer";
      if (c.auth?.usernameEnv) this.email.set_value(c.auth.usernameEnv);
      if (c.auth?.tokenEnv) this.token.set_value(c.auth.tokenEnv);
      this.id.set_value(c.id);
      if (c.cloudId) { this.cloud.set_value(c.cloudId); this.keepCloud(c.cloudId, normalizeSite(c.site)); }
      const chosen = scope?.source === "repo" ? scope.binding.jira : scope?.source === "default" ? value.preferences?.jiraDefault ?? {} : null;
      this.every = scope?.source === "default";
      if (chosen) {
        const jql = chosen.jql?.trim();
        if (jql === MY_WORK_JQL || (!jql && !chosen.project)) this.project = MY_WORK;
        else if (jql) this.jql.set_value(jql);
        else this.project = chosen.project;
      }
    }
    if (this.mode === "api") await this.checkVars(cx);
    if (c) this.runCheck(cx);
    cx.notify();
  }

  // Another way to sign in: what was checked no longer applies.
  setMode(mode, cx) {
    this.mode = mode; this.forget();
    if (mode === "api") this.checkVars(cx);
    cx.notify();
  }

  // The same for an API token sent the other way.
  setBearer(bearer, cx) {
    this.bearer = bearer; this.forget();
    this.checkVars(cx);
    cx.notify();
  }

  // What was checked, and any search of it, no longer applies.
  forget() {
    this.check = null; this.list = null; this.more = false; this.found = null; this.finding++;
  }

  async checkVars(cx) {
    const email = this.email.value().trim(), token = this.token.value().trim();
    const [e, t] = await Promise.all([this.bearer ? true : hasVar(email), hasVar(token)]);
    if (email === this.email.value().trim() && token === this.token.value().trim()) {
      this.vars = { email: e, token: t };
      cx.notify();
    }
  }

  connection() {
    const site = normalizeSite(this.site.value());
    if (!site) return null;
    const id = this.id.value().trim() || this.existing?.id || idFromSite(site);
    if (this.mode === "twg") return { id, kind: "twg", site };
    const cloudId = this.cloud.value().trim().toLowerCase();
    return {
      id, kind: "api", site,
      auth: this.bearer ? { kind: "bearer", tokenEnv: this.token.value().trim() }
        : { kind: "basic", usernameEnv: this.email.value().trim(), tokenEnv: this.token.value().trim() },
      ...(cloudId ? { cloudId } : {}),
    };
  }

  // The connection being edited, when another site is entered for it. (A Profile id of its
  // own makes a new connection anyway.)
  changedFrom() {
    const old = this.existing, site = normalizeSite(this.site.value()), typed = this.id.value().trim();
    return old && site && normalizeSite(old.site) !== site && (!typed || typed === old.id) ? old : null;
  }

  // The other saved connection that a save keeping both writes over: it has the entered site
  // and the id the save resolves to, so it takes the dialog's sign-in.
  overwritten() {
    const all = this.settings?.connections ?? {}, c = this.connection();
    if (!c) return null;
    let id;
    try { id = idToSave(all, c.site, this.id.value().trim(), this.existing?.id); } catch { return null; }
    return id !== this.existing?.id && usable(all[id]) ? all[id] : null;
  }

  // Whether MOVE IT is picked for the site now entered.
  moving() { return this.moveTo !== null && this.moveTo === normalizeSite(this.site.value()); }

  // Removes a saved connection at once, not on Save.
  remove(id, cx) {
    const site = this.settings?.connections?.[id]?.site;
    this.removing = null; this.dropping = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        this.settings = await updateSettings((s) => removeConnection(s, id));
        setShared("helm.jira.changed", Date.now());
        if (this.existing?.id === id) {
          this.existing = null;
          if (this.id.value().trim() === id) this.id.set_value("");
        }
        if (site && normalizeSite(site) === normalizeSite(this.site.value())) {
          // Save would bring it straight back: it takes another Check first.
          this.forget(); this.removals++;
        }
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      this.dropping = false; cx.notify();
    });
  }

  // What a check reads. The profile id only names what's saved, so editing it keeps the
  // answer of a check on its way.
  signIn() { return JSON.stringify({ ...this.connection(), id: undefined }); }

  runCheck(cx) {
    const c = this.connection();
    if (!c) { this.check = { state: "error", message: "That doesn't look like a Jira site." }; cx.notify(); return; }
    // One typed before there was a site is for the site it's first checked against.
    if (!this.cloudOf.site) this.keepCloud(this.cloudOf.id, c.site);
    const sent = this.signIn(), removals = this.removals, n = ++this.checks;
    // True once this check is superseded, and from then on: a listing it stopped is cut
    // short, so it isn't kept even when the site is edited back. (`gone` comes first: a
    // closed dialog's fields are released.)
    let dropped = false;
    const stale = () => dropped ||= this.gone || n !== this.checks || removals !== this.removals || this.signIn() !== sent;
    this.forget(); this.check = { state: "checking" }; cx.notify();
    cx.spawn(async (cx) => {
      let result;
      try {
        const signed = await probe(c);
        if (stale()) return;
        const withId = { ...c, cloudId: signed.cloudId ?? undefined };
        const { list, more } = await projects(withId, "", stale);
        result = { state: "ok", who: signed.who, cloudId: signed.cloudId, otherId: signed.otherId, list, more };
      } catch (e) {
        result = { state: "error", message: e?.message ?? String(e), detail: e?.detail, vars: e?.vars };
      }
      if (stale()) return;
      this.check = result;
      this.list = result.list ?? null;
      this.more = Boolean(result.more);
      // A project picked while the ID read another site goes, unless this one has it too.
      if (result.otherId && !result.more && this.project !== MY_WORK && !result.list.some((x) => x.key === this.project)) this.project = null;
      // The field takes the ID found, and loses one that was another site's, so Save does too.
      if (result.otherId || result.cloudId && !this.cloud.value().trim()) {
        this.cloud.set_value(result.cloudId ?? "");
        this.keepCloud(result.cloudId ?? "", c.site);
      }
      this.search(cx);
      cx.notify();
    });
  }

  // On a site with more projects than the list holds, Find asks Jira for matches to the text
  // (after a short pause for typing), so a project outside the list is still found.
  search(cx) {
    const text = this.find.value().trim(), c = this.connection(), n = ++this.finding;
    if (this.gone || !this.more || !text || !c || this.check?.state !== "ok") { this.found = null; return; }
    if (this.found?.error) this.found = null; // a failure isn't shown while asking again
    if (this.check.cloudId) c.cloudId = this.check.cloudId;
    cx.spawn(async (cx) => {
      await cx.sleep(300);
      if (n !== this.finding) return;
      let found;
      // On a failure the list on hand stays.
      try { found = { text, list: (await projects(c, text, () => n !== this.finding)).list }; }
      // Nothing asks a search again by itself, as the rate-limit message says of a panel.
      catch (e) { found = { text, error: e?.code === "ratelimit" ? "Jira is limiting requests. Edit the text to try again." : e?.message ?? String(e) }; }
      if (n !== this.finding) return;
      this.found = found;
      cx.notify();
    });
  }

  save(cx) {
    const c = this.connection(), p = props();
    const jql = this.jql.value().trim(), project = this.project;
    if (!c || this.check?.state !== "ok") return;
    if (!project && !jql) { this.error = "Pick a project, or write a JQL query."; cx.notify(); return; }
    if (!/^[a-z][a-z0-9-]{0,95}$/.test(c.id)) { this.error = "The profile id takes lowercase letters, digits and dashes."; cx.notify(); return; }
    if (this.check.cloudId) c.cloudId = this.check.cloudId;
    const moving = this.moving() ? this.changedFrom()?.id : null;
    this.saving = true; this.error = null; cx.notify();
    cx.spawn(async (cx) => {
      try {
        const loc = { cwd: p.cwd, on: p.on ?? null };
        const root = await bindingRoot(loc);
        const pick = jql ? { jql } : project === MY_WORK ? {} : { project };
        await updateSettings((s) => {
          if (moving && s.connections[moving]) {
            // The connection keeps its id, so what reads it follows to the new site.
            const held = holder(s, c.site, moving);
            c.id = held?.id ?? moving;
            if (held) mergeInto(s, moving, held.id);
          } else c.id = idToSave(s.connections, c.site, this.id.value().trim(), this.existing?.id);
          // A second connection for one repo, with none marked as the default, would leave
          // every unbound folder asking which: mark the one they have been showing.
          const only = Object.values(s.connections).filter(usable);
          if (!this.every && !s.connections[c.id] && only.length === 1 && !usable(s.connections[s.preferences.jiraDefault?.connectionId]))
            s.preferences.jiraDefault = { ...s.preferences.jiraDefault, connectionId: only[0].id };
          s.connections[c.id] = c;
          const key = bindingKey(loc.on, root);
          if (this.every) {
            // The default for every space without its own; this repo follows it too.
            s.preferences.jiraDefault = { connectionId: c.id, ...pick };
            delete s.bindings[key];
          } else {
            s.bindings[key] = { machine: loc.on, repoRoot: root, jira: { connectionId: c.id, ...(project === MY_WORK && !jql ? { jql: MY_WORK_JQL } : pick) } };
          }
        });
        setShared("helm.jira.changed", Date.now());
        this.close();
      } catch (e) {
        this.saving = false; this.error = String(e?.message ?? e); cx.notify();
      }
    });
  }

  // The dialog is going, by its own buttons or by Herdr (Escape): a check or a search
  // still paging stops.
  dispose() { this.gone = true; this.finding++; }

  close() {
    this.dispose();
    for (const s of [this.site, this.email, this.token, this.jql, this.find, this.id, this.cloud]) s.release();
    closeOverlay(props().overlay);
  }

  // --- drawing ----------------------------------------------------------------

  field(t, state, mono = false) {
    return Input.new(state).h(30).px(9).rounded(4).border_1().border_color(t.border).bg(t.background)
      .text_size(12.5).text_color(t.foreground).font_family(mono ? MONO : "Geist");
  }

  step(t, n, title, body) {
    return v_flex().gap(6)
      .child(h_flex().gap(8).items_center()
        .child(div().font_family(MONO).text_size(11).text_color(t.accent).child(String(n)))
        .child(label(title, t.muted, 10.5)))
      .child(body);
  }

  varRow(t, name, state, have) {
    const text = state.value().trim();
    const bad = text && !validVarName(text);
    const mark = bad || have === false ? { g: GLYPH.close, c: t.blocked } : have ? { g: GLYPH.check, c: t.done } : { g: "·", c: t.dim };
    return v_flex().gap(3)
      .child(h_flex().gap(8).items_center()
        .child(div().w(92).flex_none().text_size(11.5).text_color(t.muted).child(name))
        .child(div().flex_1().child(this.field(t, state, true)))
        .child(div().w(16).flex_none().font_family(MONO).text_size(13).text_color(mark.c).child(mark.g)))
      .when(Boolean(bad), (el) => el.child(div().pl(100).text_size(11).text_color(t.blocked).child("Letters, digits and _ only, not starting with a digit.")))
      .when(!bad && have === false, (el) => el.child(div().pl(100).text_size(11).text_color(t.blocked)
        .child(`Herdr can't see ${text}. Export it in ~/.profile, then log out and back in.`)));
  }

  // Under Site, when it was changed: what happens to the connection, and to who reads it.
  siteChange(t, old) {
    const was = siteName(old), now = siteName({ site: this.site.value() }), move = this.moving();
    const r = readers(this.settings ?? {}, old.id, this.key);
    // "Every space" gives those spaces what's picked here, so neither choice speaks for them.
    const unbound = r.unbound && !this.every;
    // Saving writes this dialog's sign-in over the one a connection with that site has:
    // moving, over the one that has it; keeping both, only over the one saved under.
    const held = move ? holder(this.settings ?? {}, normalizeSite(this.site.value()), old.id) : this.overwritten();
    const who = [r.repos ? repoCount(r.repos, "other ") : null, unbound ? "spaces without their own project" : null].filter(Boolean).join(" and ");
    const one = r.repos === 1 && !unbound;
    const says = move
      ? `For a renamed site. ${was} is dropped${who ? `, and ${who} ${one ? "reads" : "read"} ${now} instead, with the same projects and queries` : ""}.`
      : who ? `${who[0].toUpperCase()}${who.slice(1)} ${one ? "keeps" : "keep"} reading ${was}.`
      : `Nothing else reads ${was}. It stays saved until removed under Advanced.`;
    const choice = (id, text, to) => this.button(t, id, text, (_e, cx) => { this.moveTo = to ? normalizeSite(this.site.value()) : null; cx.notify(); }, { primary: move === to });
    return v_flex().gap(6).p(8).rounded(4).border_1().border_color(t.border)
      .child(div().text_size(11.5).text_color(t.foreground).child(`This was set up for ${was}.`))
      .child(h_flex().gap(6).child(choice("js-both", "Keep both", false)).child(choice("js-move", "Move it", true)))
      .child(div().text_size(11).text_color(t.muted).child(held ? `${says} ${overwrites(held)}` : says));
  }

  // What removing a connection does, said before it's done.
  removal(c) {
    const s = this.settings, r = readers(s, c.id);
    const after = JSON.parse(JSON.stringify(s));
    removeConnection(after, c.id);
    const next = defaultConnection(after);
    return [
      r.repos ? `${repoCount(r.repos)} ${r.repos === 1 ? "loses its" : "lose their"} project.` : null,
      !Object.values(after.connections).some(usable) ? "Jira is then no longer set up."
        : next ? `Spaces without their own project then show ${siteName(next)}.`
        : "Spaces without their own project then ask which connection to use.",
    ].filter(Boolean).join(" ");
  }

  saved(t) {
    const all = Object.values(this.settings?.connections ?? {}).filter(usable);
    if (!all.length) return null;
    return v_flex().gap(6)
      .child(label("Saved connections", t.muted, 10))
      .children(all.map((c) => {
        const r = readers(this.settings, c.id), asking = this.removing === c.id;
        const who = [r.repos ? repoCount(r.repos) : null, r.unbound ? "default" : null].filter(Boolean).join(" · ") || "not used";
        const ask = (to) => (_e, cx) => { this.removing = to; cx.notify(); };
        return v_flex().gap(4)
          .child(h_flex().gap(8).items_center()
            .child(div().w(92).flex_none().truncate().font_family(MONO).text_size(11.5).text_color(t.accent).child(c.id))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(siteName(c)))
            .child(div().flex_none().text_size(11).text_color(t.dim).child(who))
            .when(!asking, (el) => el.child(this.button(t, `jr-${c.id}`, "Remove", ask(c.id), { disabled: this.saving || this.dropping }))))
          .when(asking, (el) => el
            .child(div().text_size(11).text_color(t.blocked).child(this.removal(c)))
            .child(h_flex().gap(6).justify_end()
              .child(this.button(t, `jr-keep-${c.id}`, "Keep it", ask(null)))
              .child(this.button(t, `jr-yes-${c.id}`, "Remove it", (_e, cx) => this.remove(c.id, cx), { disabled: this.saving || this.dropping }))));
      }));
  }

  button(t, id, text, onClick, { primary = false, disabled = false } = {}) {
    return div().id(id).px(12).h(28).rounded(4).flex().items_center().flex_none()
      .border_1().border_color(primary && !disabled ? t.accent : t.border)
      .bg(primary && !disabled ? t.accent : "#00000000")
      .font_family(LABEL_FONT()).font_weight(600).text_size(10.5)
      .text_color(disabled ? t.dim : primary ? t.accent_foreground : t.foreground)
      .when(!disabled, (el) => el.hover((s) => s.opacity(0.85)).on_click(onClick))
      .child(text.toUpperCase());
  }

  render() {
    const t = theme();
    const site = normalizeSite(this.site.value());
    const ck = this.check;
    const find = this.find.value().trim().toLowerCase();
    const mine = { key: MY_WORK, name: "Issues assigned to you, in any project" };
    const match = (x) => !find || x.key.toLowerCase().includes(find) || x.name.toLowerCase().includes(find);
    // Jira's answer to the text, once it has come; the list read so far meanwhile.
    const answer = this.found && this.found.text.toLowerCase() === find ? this.found : null;
    const list = this.list ? [mine, ...(answer?.list ?? this.list)].filter(match) : [];
    const none = !this.list ? "Projects appear after the check."
      : this.more && find && !answer ? "Searching Jira…"
      : answer?.error ? `Couldn't search Jira: ${answer.error}` : "No project matches.";
    const jql = this.jql.value().trim();
    const old = this.changedFrom(), saved = this.saved(t);
    // With no site change to ask about (a Profile id, or nothing being edited) it's said alone.
    const over = old ? null : this.overwritten();
    const ready = ck?.state === "ok" && (this.project || jql);

    const checkLine = !ck ? div().text_size(11.5).text_color(t.dim).child(site ? (this.mode === "twg" ? `Reads ${site} through twg.` : `Signs in to ${site} with the variables above.`) : "Enter the site first.")
      : ck.state === "checking" ? div().text_size(11.5).text_color(t.accent).child("Checking…")
      : ck.state === "ok" ? v_flex().gap(2).child(div().text_size(11.5).text_color(t.done).child(`${GLYPH.check} Signed in as ${ck.who}${ck.cloudId ? " · through Atlassian's gateway (scoped token)" : ""}`))
        .when(Boolean(ck.otherId), (el) => el.child(div().text_size(11).text_color(t.muted)
          .child(`The Cloud ID wasn't this site's. Save ${ck.cloudId ? "stores the right one" : "removes it"}.`)))
      : v_flex().gap(2).child(div().text_size(11.5).text_color(t.blocked).child(ck.message))
        .when(Boolean(ck.detail), (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(ck.detail)));

    const scopeButton = (id, text, every) => this.button(t, id, text, (_e, cx) => { this.every = every; cx.notify(); }, { primary: this.every === every });
    const projectBox = v_flex().gap(6)
      .child(h_flex().gap(6).items_center()
        .child(scopeButton("js-repo", "This repo", false))
        .child(scopeButton("js-every", "Every space", true))
        .child(div().flex_1().min_w(0).text_size(11).text_color(t.dim)
          .child(this.every ? "Spaces without their own project; this repo follows it too." : "Only this repo and its worktrees.")))
      .child(this.field(t, this.find))
      .child(v_flex().id("js-projects").h(132).rounded(4).border_1().border_color(t.border).overflow_y_scrollbar()
        .children(list.map((x) => {
          const on = this.project === x.key && !jql;
          return h_flex().id(`jp-${x.key}`).px(9).py(4).gap(8).items_center().cursor_pointer()
            .bg(on ? t.raised : "#00000000").hover((s) => s.bg(t.hover))
            .on_click((_e, cx) => { this.project = x.key; this.jql.set_value(""); cx.notify(); })
            .child(div().w(14).font_family(MONO).text_size(11).text_color(t.accent).child(on ? GLYPH.check : ""))
            .child(div().w(84).flex_none().font_family(MONO).text_size(11.5).text_color(t.accent).child(x.key === MY_WORK ? "MY WORK" : x.key))
            .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.foreground).child(x.name));
        }))
        // MY WORK's description matches words like "you": it isn't a project that was found.
        .when(!this.list || Boolean(find) && list.every((x) => x === mine), (el) => el.child(div().p(9).text_size(11.5).text_color(t.dim).child(none))))
      .when(Boolean(this.list) && !find, (el) => el.child(div().text_size(10.5).text_color(t.dim)
        .child(`${this.list.length}${this.more ? "+" : ""} projects${this.more ? "; type to search the rest" : ""}`)))
      .child(this.field(t, this.jql, true));

    const advanced = v_flex().gap(6)
      .child(h_flex().gap(8).items_center()
        .child(div().w(92).flex_none().text_size(11.5).text_color(t.muted).child("Profile id"))
        .child(div().flex_1().child(this.field(t, this.id, true))))
      .when(this.mode === "api", (el) => el
        .child(h_flex().gap(8).items_center()
          .child(div().w(92).flex_none().text_size(11.5).text_color(t.muted).child("Cloud ID"))
          .child(div().flex_1().child(this.field(t, this.cloud, true))))
        .child(h_flex().gap(8).items_center()
          .child(div().w(92).flex_none().text_size(11.5).text_color(t.muted).child("Sign-in"))
          .child(this.button(t, "ja-basic", "Email + token", (_e, cx) => this.setBearer(false, cx), { primary: !this.bearer }))
          .child(this.button(t, "ja-bearer", "Bearer token", (_e, cx) => this.setBearer(true, cx), { primary: this.bearer }))))
      .when(Boolean(saved), (el) => el.child(saved));

    return v_flex().size_full().min_h(0).bg(t.chrome).font_family(LABEL_FONT())
      .child(h_flex().h(40).px(16).gap(8).items_center().flex_none().border_b_1().border_color(t.border)
        .child(label("Set up Jira", t.foreground, 12))
        .child(div().flex_1())
        .child(div().id("js-x").size(24).rounded(4).flex().items_center().justify_center()
          .font_family(MONO).text_size(13).text_color(t.dim).hover((s) => s.bg(t.hover)).on_click(() => this.close()).child(GLYPH.close)))
      .child(v_flex().id("js-body").flex_1().min_h(0).overflow_y_scrollbar().px(16).py(12).gap(14)
        .child(this.step(t, 1, "Site", v_flex().gap(3).child(this.field(t, this.site))
          .when(Boolean(site), (el) => el.child(div().font_family(MONO).text_size(10.5).text_color(t.dim).child(site)))
          .when(Boolean(old), (el) => el.child(this.siteChange(t, old)))
          .when(Boolean(over), (el) => el.child(div().text_size(11).text_color(t.muted).child(overwrites(over))))))
        .child(this.step(t, 2, "Sign in with", v_flex().gap(8)
          .child(h_flex().gap(6)
            .child(this.button(t, "jm-twg", "twg", (_e, cx) => this.setMode("twg", cx), { primary: this.mode === "twg" }))
            .child(this.button(t, "jm-api", "API token", (_e, cx) => this.setMode("api", cx), { primary: this.mode === "api" })))
          .when(this.mode === "twg", (el) => el.child(div().text_size(11).text_color(t.dim)
            .child("Atlassian's twg program keeps your sign-in itself, so no variables are needed. Install it from developer.atlassian.com/cloud/twg-cli and run twg login once.")))
          .when(this.mode === "api", (el) => el
            .when(!this.bearer, (el2) => el2.child(this.varRow(t, "Email in", this.email, this.vars.email)))
            .child(this.varRow(t, this.bearer ? "Token in" : "API token in", this.token, this.vars.token))
            .child(div().text_size(11).text_color(t.dim).child("The helm reads these when it asks Jira and never stores or shows their values.")))))
        .child(this.step(t, 3, "Check", h_flex().gap(10).items_center()
          .child(this.button(t, "js-check", ck?.state === "ok" ? "Check again" : "Check", (_e, cx) => this.runCheck(cx), { primary: ck?.state !== "ok", disabled: !site || ck?.state === "checking" }))
          .child(div().flex_1().min_w(0).child(checkLine))))
        .child(this.step(t, 4, "What to show", projectBox))
        .child(v_flex().gap(6)
          .child(h_flex().id("js-adv").gap(6).items_center().cursor_pointer().on_click((_e, cx) => { this.advanced = !this.advanced; cx.notify(); })
            .child(div().font_family(MONO).text_size(11).text_color(t.dim).child(this.advanced ? GLYPH.chevronDown : GLYPH.chevronRight))
            .child(label("Advanced", t.dim, 10)))
          .when(this.advanced, (el) => el.child(advanced))))
      .child(h_flex().h(52).px(16).gap(8).items_center().flex_none().border_t_1().border_color(t.border)
        .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(this.error ? t.blocked : t.dim)
          .child(this.error ?? (ready ? `Shows ${jql ? "the query" : this.project === MY_WORK ? "your issues" : this.project} ${this.every ? "in every space without its own" : "here"}.` : "")))
        .child(this.button(t, "js-cancel", "Cancel", () => this.close()))
        .child(this.button(t, "js-save", this.saving ? "Saving…" : "Save", (_e, cx) => this.save(cx), { primary: true, disabled: !ready || this.saving || this.dropping })));
  }
}
