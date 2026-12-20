/* Public, unauthenticated status of the latest completed HTTP reachability check. */
(() => {
  "use strict";
  const endpoint = "https://api.github.com/repos/Bluechamele0n/bluechamele0n.github.io/actions/workflows/server-status.yml/runs?status=completed&per_page=5";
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
  async function update() {
    if (busy) return;
    busy = true;
    if (refresh) refresh.disabled = true;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(endpoint, {credentials:"omit", cache:"no-store", signal:controller.signal});
      if (!response.ok) throw new Error("Status feed unavailable");
      const data = await response.json();
      const run = data.workflow_runs?.find(r => r.status === "completed" && ["success","failure"].includes(r.conclusion));
      if (!run) { show("unknown","Awaiting first check","A reachability check has not completed yet."); return; }
      const when = new Date(run.updated_at);
      const age = Date.now() - when.getTime();
      if (!Number.isFinite(age) || age < -300000 || age > maxAge) {
        show("unknown","Status unavailable","The latest check is too old to report a current status."); return;
      }
      const stamp = when.toLocaleString([], {dateStyle:"medium",timeStyle:"short"});
      if (run.conclusion === "success") show("online","Online","Last HTTP check: " + stamp);
      else show("offline","Unreachable","No successful HTTP check at " + stamp + ". The server may be down or blocked.");
    } catch (error) {
      show("unknown","Status unavailable","The monitoring feed could not be reached. Please try again later.");
    } finally { clearTimeout(timeout); busy = false; if (refresh) refresh.disabled = false; }
  }
  refresh?.addEventListener("click",update);
  document.addEventListener("visibilitychange",() => {if (!document.hidden) update();});
  update();
  setInterval(() => {if (!document.hidden) update();}, 300000);
})();