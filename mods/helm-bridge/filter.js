// The ready queue's filter: search text, epics, labels grouped by their "key:" prefix,
// types and priorities. Any of the picks within a group, all of the groups together:
// (m2 or m3) and role:gameplay-programmer. Runs on the lists the queue already has.

export const emptyFilter = () => ({ text: "", epics: [], labels: [], types: [], prios: [] });

export const isActive = (f) => Boolean(f && (f.text.trim() || f.epics.length || f.labels.length || f.types.length || f.prios.length));

// The group a label belongs to: the part before ":" ("milestone:m3" -> "milestone"), else "other".
export const groupOf = (l) => (l.includes(":") ? l.slice(0, l.indexOf(":")) : "other");

// The id prefix the beads share ("adventurers-guild" for adventurers-guild-apy). A label
// with that name is on nearly every bead, so it narrows nothing and isn't offered.
export function idPrefix(beads) {
  const counts = new Map();
  for (const b of beads) {
    const p = String(b.id ?? "").replace(/-[^-]+$/, "").replace(/\.[^.]*$/, "");
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  let best = null, n = 0;
  for (const [p, c] of counts) if (c > n) { best = p; n = c; }
  return best;
}

// Label groups with each label's count among the given beads, sorted for display.
export function labelGroups(beads, hide) {
  const counts = new Map();
  for (const b of beads) for (const l of b.labels ?? []) if (l !== hide) counts.set(l, (counts.get(l) ?? 0) + 1);
  const groups = new Map();
  for (const [l, count] of counts) {
    const key = groupOf(l);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ label: l, value: key === "other" ? l : l.slice(key.length + 1), count });
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === "other") - (b === "other") || a.localeCompare(b))
    .map(([key, values]) => ({ key, values: values.sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true })) }));
}

// A test for one bead. `members` maps an epic id to the ids of its children.
export function matcher(f, members) {
  if (!isActive(f)) return () => true;
  const text = f.text.trim().toLowerCase();
  const byGroup = new Map();
  for (const l of f.labels) {
    const key = groupOf(l);
    if (!byGroup.has(key)) byGroup.set(key, new Set());
    byGroup.get(key).add(l);
  }
  return (b) => {
    if (text && !`${b.id} ${b.title ?? ""}`.toLowerCase().includes(text)) return false;
    if (f.epics.length && !f.epics.some((e) => e === b.id || members.get(e)?.has(b.id))) return false;
    for (const wanted of byGroup.values()) if (!(b.labels ?? []).some((l) => wanted.has(l))) return false;
    if (f.types.length && !f.types.includes(b.issue_type)) return false;
    if (f.prios.length && !f.prios.includes(b.priority)) return false;
    return true;
  };
}

// The queue's lists with the filter applied. Epics follow it too, but a type filter
// without "epic" in it hides them.
export function applyFilter(data, f, members) {
  if (!isActive(f) || !data || data.error) return data;
  const ok = matcher(f, members);
  const keepEpics = !f.types.length || f.types.includes("epic");
  const epicOk = matcher({ ...f, epics: [], types: [] }, members);
  return {
    ...data,
    human: (data.human ?? []).filter(ok),
    active: (data.active ?? []).filter(ok),
    ready: (data.ready ?? []).filter(ok),
    blocked: (data.blocked ?? []).filter(ok),
    closed: (data.closed ?? []).filter(ok),
    epics: keepEpics ? (data.epics ?? []).filter((e) => (f.epics.length ? f.epics.includes(e.id) : true) && epicOk(e)) : [],
  };
}

// Toggles one value in one of the filter's lists, returning a new filter.
export function toggle(f, list, value) {
  const has = f[list].includes(value);
  return { ...f, [list]: has ? f[list].filter((v) => v !== value) : [...f[list], value] };
}

// Epic titles without what they all start with ("Adventurers' Guild: Dungeons" ->
// "Dungeons" when every epic starts "Adventurers' Guild: "), so short chips still differ.
export function shortTitles(epics) {
  const titles = epics.map((e) => e.title ?? "");
  if (titles.length < 2) return titles;
  let lead = titles[0];
  for (const tt of titles) while (lead && !tt.startsWith(lead)) lead = lead.slice(0, -1);
  // Cut only after a separator inside the shared start; none means nothing is cut.
  const colon = lead.lastIndexOf(": "), dash = lead.lastIndexOf(" - ");
  const cut = Math.max(colon < 0 ? 0 : colon + 2, dash < 0 ? 0 : dash + 3);
  return titles.map((tt) => tt.slice(cut) || tt);
}
