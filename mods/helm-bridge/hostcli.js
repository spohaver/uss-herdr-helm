import { exec, setShared } from "herdr";

// gh and glab for the Issues and PRs/MRs briefs: every read and write goes through the
// CLI's own sign-in, so the helm never holds a token. `repo` is originRepo's
// { kind, host, path }; `where` is { cwd, on } (the CLI runs on the space's machine);
// `kind` is the list: "reviews" (pull/merge requests) or "issues". A failure throws the
// CLI's own reason (errorLine), which the brief shows as it is.

export const ghRepo = (repo) => `${repo.host}/${repo.path}`;
export const glRepo = (repo) => `https://${repo.host}/${repo.path}`;
const glProject = (repo) => `projects/${encodeURIComponent(repo.path)}`;

// The reason in a failed gh or glab run: its first line. glab's subcommands instead print
// "ERROR" and then a message wrapped over several lines, which is put back together. A
// refused `glab mr merge` words it "All attempts fail:" and a "#n:" line per try (the
// request's URL, then the host's answer), so only the last try's answer is kept.
export function errorLine(r, cmd) {
  const lines = `${r.stderr}\n${r.stdout}`.split("\n").map((l) => l.trim());
  const box = lines.indexOf("ERROR");
  if (box < 0) return lines.find((l) => l && !/^error$/i.test(l)) ?? `${cmd} failed`;
  const rest = lines.slice(box + 1).join("\n").trim().split("\n\n")[0].replaceAll("\n", " ");
  const tried = /^All attempts fail:.*#\d+: (.*)$/.exec(rest)?.[1];
  if (!tried) return rest || `${cmd} failed`;
  const answer = tried.replace(/^[A-Z]+ https?:\/\/.*?: (?=\d{3} )/, "");   // wrapping can split the URL
  const m = /^(\d{3}) \{message: (.*)\}\.?$/.exec(answer);
  return !m ? answer : m[2].startsWith(m[1]) ? m[2] : `${m[2]} (HTTP ${m[1]})`;
}

// Herdr rejects an exec both when the program can't start and when its time is up:
// "… took longer than 30 s and was stopped" (with "on <machine>" before "and" for a remote one).
export const timedOut = (e) => /took longer than .+ and was stopped/.test(String(e?.message ?? e));

// `glab api --hostname` refuses a port (glab 1.99), so a GitLab on one is named in
// GITLAB_HOST instead. Its other commands take the port in -R.
function withPort(cmd, args) {
  if (cmd !== "glab" || args[0] !== "api" || args[1] !== "--hostname" || !args[2].includes(":")) return [cmd, args];
  return ["env", [`GITLAB_HOST=${args[2]}`, "glab", "api", ...args.slice(3)]];
}

export async function cli(cmd, args, where, { json = true, timeout = 30000, both = false } = {}) {
  let r, thrown = null;
  const [bin, argv] = withPort(cmd, args);
  try { r = await exec(bin, argv, { cwd: where.cwd, on: where.on, timeout }); } catch (e) { thrown = e; }
  if (thrown && timedOut(thrown)) throw new Error(`${cmd} didn't answer in ${timeout / 1000} s and was stopped`);
  // Native Windows has no env to start glab through.
  if (thrown && bin !== cmd) throw new Error(`Couldn't run ${cmd} through env, which a GitLab on a port needs (${thrown.message ?? thrown}). `
    + `Where there's no env (native Windows), sign ${cmd} in by the host's name alone, with api_host set to host:port.`);
  if (!r || r.code === 127) throw new Error(`${cmd} not found`);
  if (r.code !== 0) throw new Error(errorLine(r, cmd));
  const out = r.stdout.trim();
  if (both) return `${out}\n${r.stderr.trim()}`;   // where a CLI prints what it made varies by version
  if (!json) return out;
  return out ? JSON.parse(out) : null;
}

// GitLab's REST API through glab, for the parts its subcommands change between versions.
export function glApi(repo, path, where, { method = null, fields = {} } = {}) {
  const f = Object.entries(fields).flatMap(([k, v]) => ["-f", `${k}=${v}`]);
  return cli("glab", ["api", "--hostname", repo.host, ...(method ? ["-X", method] : []), ...f, path ? `${glProject(repo)}/${path}` : glProject(repo)], where);
}

// A long GitLab list, read 100 at a time (the host's most) for up to `pages` pages:
// { items, cut }, `cut` when the host has more than was read. Only the first page's
// failure throws; a later one keeps what was read, as cut.
export async function glPages(repo, path, where, pages = 5) {
  const items = [], seen = new Set(), join = path.includes("?") ? "&" : "?";
  for (let page = 1; ; page++) {
    let got;
    try { got = (await glApi(repo, `${path}${join}per_page=100&page=${page}`, where)) ?? []; }
    catch (e) { if (page === 1) throw e; return { items, cut: true }; }
    if (page > pages) return { items, cut: got.length > 0 };   // the look past the last page
    // A note or job added meanwhile shifts the pages, so one can come round twice.
    for (const x of got) if (x.id == null || !seen.has(x.id)) { seen.add(x.id); items.push(x); }
    if (got.length < 100) return { items, cut: false };
  }
}

// Tells the lists to reload: something was written.
export const hostChanged = (kind) => setShared("helm.hosted.changed", { kind, at: Date.now() });

// --- small cached reads ------------------------------------------------------------

const cache = new Map();
function cached(key, ms, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ms) return hit.value;
  const value = fn().catch((e) => { cache.delete(key); throw e; });
  cache.set(key, { at: Date.now(), value });
  return value;
}

// The signed-in user's login on the host.
export function whoami(repo, where) {
  return cached(`me:${repo.kind}:${repo.host}`, 3600000, async () => {
    const u = await cli(repo.kind === "github" ? "gh" : "glab", ["api", "--hostname", repo.host, "user"], where);
    return u?.login ?? u?.username ?? null;
  }).catch(() => null);
}

// The repo's labels, for the label picker.
export function repoLabels(repo, where) {
  return cached(`labels:${repo.host}/${repo.path}`, 300000, async () => {
    if (repo.kind === "github") return ((await cli("gh", ["label", "list", "-R", ghRepo(repo), "--json", "name", "--limit", "200"], where)) ?? []).map((l) => l.name);
    return ((await glApi(repo, "labels?per_page=100", where)) ?? []).map((l) => l.name);
  }).catch(() => []);
}

// How the repo lets a PR/MR merge: the methods (first is the default) and whether the
// branch goes afterwards by default.
export function mergeOptions(repo, where) {
  return cached(`merge:${repo.host}/${repo.path}`, 600000, async () => {
    if (repo.kind === "github") {
      const x = await cli("gh", ["repo", "view", ghRepo(repo), "--json", "squashMergeAllowed,mergeCommitAllowed,rebaseMergeAllowed,deleteBranchOnMerge"], where);
      const methods = [["squash", "Squash", x.squashMergeAllowed], ["merge", "Merge commit", x.mergeCommitAllowed], ["rebase", "Rebase", x.rebaseMergeAllowed]]
        .filter((m) => m[2]).map(([id, name]) => ({ id, name }));
      return { methods, deleteBranch: x.deleteBranchOnMerge === true };
    }
    const x = await glApi(repo, "", where);
    const plain = { id: "merge", name: { ff: "Fast-forward", rebase_merge: "Merge (semi-linear)" }[x.merge_method] ?? "Merge commit" };
    const squash = { id: "squash", name: "Squash" };
    const methods = { always: [squash], never: [plain], default_on: [squash, plain] }[x.squash_option] ?? [plain, squash];
    return { methods, deleteBranch: x.remove_source_branch_after_merge === true };
  });
}

// The repo's default branch: the base a new PR/MR goes into.
export function defaultBranch(repo, where) {
  return cached(`default:${repo.host}/${repo.path}`, 3600000, async () => (repo.kind === "github"
    ? (await cli("gh", ["repo", "view", ghRepo(repo), "--json", "defaultBranchRef"], where))?.defaultBranchRef?.name
    : (await glApi(repo, "", where))?.default_branch) ?? null).catch(() => null);
}

// --- writes ------------------------------------------------------------------------

// Pushes a branch to origin, setting it as its upstream. A failure throws git's last line.
export async function pushBranch(branch, where) {
  const r = await exec("git", ["push", "-u", "origin", `refs/heads/${branch}`], { cwd: where.cwd, on: where.on, timeout: 120000 }).catch(() => null);
  if (r?.code !== 0) throw new Error(`git push: ${(r?.stderr ?? "").split("\n").map((l) => l.trim()).filter((l) => l && !/^remote:\s*$/.test(l)).pop() ?? "failed"}`);
}

// A new PR/MR from `branch` (already on origin) into `base`, or a new issue with `labels`:
// { n, url }, either null when the CLI didn't print it.
export async function create(kind, repo, { title, body, branch, base, labels = [], draft = false }, where) {
  let made;
  if (kind === "reviews") {
    const into = base || await defaultBranch(repo, where);
    if (!into) throw new Error("Couldn't tell which branch to merge into; name one.");
    made = repo.kind === "github"
      ? await cli("gh", ["pr", "create", "-R", ghRepo(repo), "--head", branch, "--base", into, "--title", title, "--body", body, ...(draft ? ["--draft"] : [])], where, { both: true })
      : await cli("glab", ["mr", "create", "-R", glRepo(repo), "--source-branch", branch, "--target-branch", into, "--title", title, "--description", body, ...(draft ? ["--draft"] : []), "--yes"], where, { both: true });
  } else {
    made = repo.kind === "github"
      ? await cli("gh", ["issue", "create", "-R", ghRepo(repo), "--title", title, "--body", body, ...labels.flatMap((l) => ["--label", l])], where, { both: true })
      : await cli("glab", ["issue", "create", "-R", glRepo(repo), "--title", title, "--description", body, ...(labels.length ? ["--label", labels.join(",")] : []), "--yes"], where, { both: true });
  }
  // GitLab now links issues as /-/work_items/<n>.
  const m = /https?:\/\/\S+\/(?:pull|merge_requests|issues|work_items)\/(\d+)/.exec(made ?? "");
  return { n: m ? Number(m[1]) : null, url: m ? m[0] : null };
}

const GH_NOUN = { reviews: "pr", issues: "issue" };
const GL_NOUN = { reviews: "mr", issues: "issue" };
const GL_PATH = { reviews: "merge_requests", issues: "issues" };

// The title and body as the host has them now, to catch someone else's edit.
export async function current(kind, repo, n, where) {
  if (repo.kind === "github") {
    const x = await cli("gh", [GH_NOUN[kind], "view", String(n), "-R", ghRepo(repo), "--json", "title,body"], where);
    return { title: x?.title ?? "", body: x?.body ?? "" };
  }
  const x = await glApi(repo, `${GL_PATH[kind]}/${n}`, where);
  return { title: x?.title ?? "", body: x?.description ?? "" };
}

// One change. `op` and its value:
//   comment text · title text · body text · addLabel [names] · removeLabel name ·
//   addPerson [logins] · removePerson login (reviewers on a PR/MR, assignees on an issue;
//   a GitHub reviewing team is "org/slug") ·
//   ready · draft · approve · unapprove (GitLab) · close · closeNotPlanned (GitHub issues) · reopen ·
//   merge { method, deleteBranch, sha }: only while the head is still `sha`, merged now
//   (never queued as auto-merge); with -R gh leaves local branches alone.
export function write(kind, repo, n, op, v, where) {
  const N = String(n);
  if (repo.kind === "github") {
    // Edits go through the REST API: `gh pr edit` and `gh issue edit` before gh 2.4x fail on
    // GitHub's retired classic Projects.
    const noun = GH_NOUN[kind], base = `repos/${repo.path}`;
    const gh = (...a) => cli("gh", [...a, "-R", ghRepo(repo)], where, { json: false });
    const api = (method, path, fields) => cli("gh", ["api", "--hostname", repo.host, "-X", method,
      ...fields.flatMap(([k, val]) => ["-f", val === undefined ? k : `${k}=${val}`]), `${base}/${path}`], where, { json: false });
    const people = kind === "reviews" ? `pulls/${N}/requested_reviewers` : `issues/${N}/assignees`;
    // A team is "org/slug" (a login has no "/"): GitHub takes it apart from the users, by slug.
    // The slug alone would pick the repo's own team of that name, so another org's is refused.
    const person = (x) => {
      if (kind !== "reviews") return ["assignees[]", x];
      const [org, slug] = x.split("/"), owner = repo.path.split("/")[0];
      if (slug === undefined) return ["reviewers[]", x];
      if (org.toLowerCase() !== owner.toLowerCase()) throw new Error(`${x} isn't a team of ${owner}, which this repo belongs to.`);
      return ["team_reviewers[]", slug];
    };
    switch (op) {
      case "comment": return gh(noun, "comment", N, "--body", v);
      case "title": return api("PATCH", `issues/${N}`, [["title", v]]);
      case "body": return api("PATCH", `issues/${N}`, [["body", v]]);
      case "addLabel": return api("POST", `issues/${N}/labels`, v.map((x) => ["labels[]", x]));
      case "removeLabel": return api("DELETE", `issues/${N}/labels/${encodeURIComponent(v)}`, []);
      case "addPerson": return api("POST", people, v.map(person));
      // GitHub requires reviewers[] here, so a team goes with an empty one.
      case "removePerson": return api("DELETE", people, [...(person(v)[0] === "team_reviewers[]" ? [["reviewers[]"]] : []), person(v)]);
      case "ready": return gh("pr", "ready", N);
      case "draft": return gh("pr", "ready", N, "--undo");
      case "approve": return gh("pr", "review", N, "--approve");
      case "close": return gh(noun, "close", N);
      case "closeNotPlanned": return gh("issue", "close", N, "--reason", "not planned");
      case "reopen": return gh(noun, "reopen", N);
      case "merge": return gh("pr", "merge", N, `--${v.method}`, ...(v.deleteBranch ? ["--delete-branch"] : []), ...(v.sha ? ["--match-head-commit", v.sha] : []));
    }
  } else {
    const noun = GL_NOUN[kind], path = `${GL_PATH[kind]}/${N}`, who = kind === "reviews" ? "--reviewer" : "--assignee";
    const gl = (...a) => cli("glab", [...a, "-R", glRepo(repo)], where, { json: false });
    const put = (fields) => glApi(repo, path, where, { method: "PUT", fields });
    switch (op) {
      case "comment": return glApi(repo, `${path}/notes`, where, { method: "POST", fields: { body: v } });
      case "title": return put({ title: v });
      case "body": return put({ description: v });
      case "addLabel": return put({ add_labels: v.join(",") });
      case "removeLabel": return put({ remove_labels: v });
      case "addPerson": return gl(noun, "update", N, ...v.flatMap((x) => [who, `+${x}`]), ...(kind === "reviews" ? ["--yes"] : []));
      case "removePerson": return gl(noun, "update", N, who, `-${v}`, ...(kind === "reviews" ? ["--yes"] : []));
      case "ready": return gl("mr", "update", N, "--ready", "--yes");
      case "draft": return gl("mr", "update", N, "--draft", "--yes");
      case "approve": return gl("mr", "approve", N);
      case "unapprove": return gl("mr", "revoke", N);
      case "close": return put({ state_event: "close" });
      case "reopen": return put({ state_event: "reopen" });
      // The MR's own remove-source-branch and squash settings win over a missing flag (glab
      // sends neither when off), so set both first.
      case "merge": return put({ remove_source_branch: String(v.deleteBranch), squash: String(v.method === "squash") }).then(() => gl("mr", "merge", N, "--yes", "--auto-merge=false",
        ...(v.method === "squash" ? ["--squash"] : []), ...(v.deleteBranch ? ["--remove-source-branch"] : []), ...(v.sha ? ["--sha", v.sha] : [])));
    }
  }
  return Promise.reject(new Error(`Unknown change ${op}`));
}
