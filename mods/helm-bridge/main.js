import { View, div } from "gpui-kit";
import { props, theme } from "herdr";
import { Top } from "./top.js";
import { Tabs } from "./tabs.js";
import { Queue } from "./queue.js";
import { Brief } from "./brief.js";
import { Sources } from "./sources.js";
import { Create } from "./create.js";
import { Sweep } from "./sweepview.js";
import { Hosted } from "./hosted.js";
import { Needs } from "./needs.js";
import { Captains } from "./captains.js";
import { JiraView } from "./jiraview.js";
import { JiraSetup } from "./jirasetup.js";
import { JiraBrief } from "./jirabrief.js";
import { JiraDelete } from "./jiradelete.js";
import { Overview } from "./overview.js";
import { HostBrief } from "./hostbrief.js";
import { HostCreate } from "./hostcreate.js";
import { JiraCreate } from "./jiracreate.js";

// One mod, several instruments; the layout picks one per block with props.view.
class Issues extends Hosted { constructor(view) { super(view, "issues"); } }
class Reviews extends Hosted { constructor(view) { super(view, "reviews"); } }
class ReviewBrief extends HostBrief { constructor(view) { super(view, "reviews"); } }
class IssueBrief extends HostBrief { constructor(view) { super(view, "issues"); } }
const VIEWS = { topbar: Top, tabs: Tabs, queue: Queue, brief: Brief, sources: Sources, create: Create, sweep: Sweep, issues: Issues, reviews: Reviews, needs: Needs, captains: Captains, jira: JiraView, jirabrief: JiraBrief, jiradelete: JiraDelete, jirasetup: JiraSetup, overview: Overview, reviewbrief: ReviewBrief, issuebrief: IssueBrief, hostcreate: HostCreate, jiracreate: JiraCreate };

export default class Helm extends View {
  init(p, cx) {
    const Impl = VIEWS[p?.view ?? props()?.view];
    this.impl = Impl ? new Impl(this) : null;
    this.impl?.init(cx);
  }

  // Herdr's last call to a view, however its overlay went (Escape doesn't ask the view).
  close() { this.impl?.dispose?.(); }

  render(cx) {
    if (!this.impl) return div().size_full().bg(theme().chrome).p(8).text_color(theme().blocked)
      .child(`helm-bridge: unknown view "${props()?.view}"`);
    return this.impl.render(cx);
  }
}
