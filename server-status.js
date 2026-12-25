/* Public, unauthenticated status of the latest completed HTTP reachability check. */
(() => {
  "use strict";
  const api = "https://api.github.com/repos/Bluechamele0n/bluechamele0n.github.io/actions";
  const endpoint = api + "/workflows/server-status.yml/runs?status=completed&per_page=5";
  const badges = [...document.querySelectorAll("[data-server-status]")];
  const checked = document.querySelector("[data-server-checked]");
  const refresh = document.getElementById("server-refresh");
  const maxAge = 45 * 60 * 1000;
  let busy = false;
  function show(state, label, detail) {
    for (const badge of badges) {
      badge.dataset.state = state;
      badge.querySelector(".server-status-label").textContent = label;
    }
    if (checked) checked.textContent = detail;
  }
  async function getJSON(url, signal) {
    const response = await fetch(url, {credentials:"omit", cache:"no-store", signal});
    if (!response.ok) throw new Error("Status feed unavailable");
    return response.json();
  }
  function reachability(run, job) {
    const steps = job?.steps ?? [];
    const result = name => steps.find(step => step.name === name && step.status === "completed")?.conclusion;
    const online = result("Server online") === "success";
    const offline = result("Server offline") === "success";
    if (run.conclusion === "success" && job?.conclusion === "success" && online !== offline) {
      return online ? "online" : "offline";
    }
    // Older workflow runs used the check step's conclusion directly.
    const legacy = result("Check HTTP reachability");
    if (run.conclusion === "success" && legacy === "success") return "online";
    if (run.conclusion === "failure" && legacy === "failure") return "offline";
    return "unknown";
  }
  async function update() {
    if (busy) return;
    busy = true;
    if (refresh) refresh.disabled = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const data = await getJSON(endpoint, controller.signal);
      const run = data.workflow_runs?.find(r => r.status === "completed" && ["success","failure"].includes(r.conclusion));
      if (!run) { show("unknown","Awaiting first check","A reachability check has not completed yet."); return; }
      const when = new Date(run.updated_at);
      const age = Date.now() - when.getTime();
      if (!Number.isFinite(age) || age < -300000 || !Number.isSafeInteger(run.id)) {
        show("unknown","Status unavailable","The latest check could not be verified."); return;
      }
      const jobs = await getJSON(api + "/runs/" + run.id + "/jobs?filter=latest", controller.signal);
      const job = jobs.jobs?.find(j => j.name === "check-http");
      const state = reachability(run, job);
      const stamp = when.toLocaleString([], {dateStyle:"medium",timeStyle:"short"});
      const stale = age > maxAge;
      const suffix = stale ? " (last known)" : "";
      const note = stale ? " The latest check is older than 45 minutes." : "";
      if (state === "online") show("online","Online" + suffix,"Last HTTP check: " + stamp + "." + note);
      else if (state === "offline") show("offline","Offline" + suffix,"The server did not respond to the HTTP check at " + stamp + "." + note);
      else show("unknown","Status unavailable","The monitoring workflow did not report a valid reachability result.");
    } catch (error) {
      show("unknown","Status unavailable","The monitoring feed could not be reached. Please try again later.");
    } finally { clearTimeout(timeout); busy = false; if (refresh) refresh.disabled = false; }
  }
  refresh?.addEventListener("click",update);
  document.addEventListener("visibilitychange",() => {if (!document.hidden) update();});
  update();
  setInterval(() => {if (!document.hidden) update();}, 300000);
})();
