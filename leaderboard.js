/* Public, aggregate-only Google Sheets leaderboard. */
(() => {
  "use strict";
  const CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTCdTTrdmMjKM-QNIti9xEZWUU4XN951hfPgle2wOILDdy_SiZq7qq5zgy5O2w0PkbyZhuH3gPSnQ4j/pub?gid=1920261220&single=true&output=csv";
  const CAMPAIGNS = new Map([
    ["The Secrets of Xeímor", "xeimor"], ["Against the Crown", "crown"],
    ["Beyond the Shores", "shores"], ["The Price of Debt", "debt"],
    ["The Offerings of Brassleaf", "brassleaf"], ["Ascension of the Sinners", "sinners"],
    ["Glory of the Void Empire", "void-empire"]
  ]);
  const list = document.getElementById("results-list");
  const status = document.getElementById("results-status");
  const count = document.getElementById("ballot-count");
  const refresh = document.getElementById("refresh-results");
  const fallback = document.getElementById("results-fallback");
  const frame = document.getElementById("results-frame");
  const details = document.getElementById("leaderboard-details");
  // The homepage stays compact; direct links and the Results navigation open the panel.
  function revealResults() { if (location.hash === "#results") details.open = true; }
  window.addEventListener("hashchange", revealResults);
  document.querySelectorAll('a[href="#results"]').forEach(link => link.addEventListener("click", () => { details.open = true; }));
  revealResults();
  let inFlight = false, lastSuccess = null;

  // RFC4180-style CSV parsing, including quoted commas, escaped quotes and CRLF.
  function parseCSV(raw) {
    const rows = [];
    let row = [], field = "", quoted = false;
    const source = raw.replace(/^\uFEFF/, "");
    for (let i = 0; i < source.length; i++) {
      const ch = source[i];
      if (ch === '"') {
        if (quoted && source[i + 1] === '"') { field += '"'; i++; }
        else quoted = !quoted;
      } else if (ch === "," && !quoted) {
        row.push(field); field = "";
      } else if ((ch === "\n" || ch === "\r") && !quoted) {
        if (ch === "\r" && source[i + 1] === "\n") i++;
        row.push(field); rows.push(row); row = []; field = "";
      } else field += ch;
    }
    if (quoted) throw new Error("Malformed CSV");
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows;
  }
  function integer(value) {
    const str = String(value ?? "").trim().replace(/[\s\u00a0\u202f]/g, "");
    if (!/^\d+$/.test(str)) throw new Error("Unexpected result value");
    const number = Number(str);
    if (!Number.isSafeInteger(number) || number < 0) throw new Error("Unexpected result value");
    return number;
  }
  function readResults(csv) {
    const rows = parseCSV(csv), normalized = v => String(v ?? "").trim().toLowerCase();
    const headerIndex = rows.findIndex(row => row.some(c => normalized(c) === "campaign") && row.some(c => normalized(c) === "points"));
    if (headerIndex < 0) throw new Error("Leaderboard headers missing");
    const headers = rows[headerIndex].map(normalized);
    const indices = ["campaign","1st choices","2nd choices","3rd choices","points"].map(h => headers.indexOf(h));
    if (indices.some(i => i < 0)) throw new Error("Leaderboard columns missing");
    const results = [];
    const seen = new Set();
    for (const row of rows.slice(headerIndex + 1)) {
      const title = String(row[indices[0]] ?? "").trim();
      if (!CAMPAIGNS.has(title)) continue;
      if (seen.has(title)) throw new Error("Duplicate campaign");
      const [first, second, third, points] = indices.slice(1).map(i => integer(row[i]));
      if (first * 3 + second * 2 + third !== points) throw new Error("Points do not match votes");
      seen.add(title);
      results.push({title, first, second, third, points});
    }
    if (results.length !== CAMPAIGNS.size) throw new Error("Incomplete campaign data");
    const ballotRow = rows.find(row => row.some(c => normalized(c) === "ballots received"));
    if (!ballotRow) throw new Error("Ballot count missing");
    const ballots = integer(ballotRow[ballotRow.findIndex(c => normalized(c) === "ballots received") + 1]);
    return {results, ballots};
  }
  function node(tag, className, value) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (value !== undefined) el.textContent = value;
    return el;
  }
  function render(data) {
    const {results, ballots} = data;
    const ranked = results.slice().sort((a,b) => b.points - a.points || Array.from(CAMPAIGNS.keys()).indexOf(a.title) - Array.from(CAMPAIGNS.keys()).indexOf(b.title));
    const max = ranked[0]?.points || 0;
    count.textContent = String(ballots);
    const fragment = document.createDocumentFragment();
    let rank = 0, priorPoints = -1;
    ranked.forEach((result, index) => {
      if (result.points !== priorPoints) rank = index + 1;
      priorPoints = result.points;
      const item = node("li", "result-row" + (max > 0 && result.points === max ? " is-leading" : ""));
      const rankEl = node("span", "result-rank", ballots ? String(rank) : "—");
      rankEl.setAttribute("aria-label", ballots ? "Rank " + rank : "Not ranked");
      const name = node("a", "result-name", result.title);
      name.href = "#" + CAMPAIGNS.get(result.title);
      const breakdown = node("div", "result-breakdown");
      ["1st " + result.first, "2nd " + result.second, "3rd " + result.third].forEach(t => breakdown.appendChild(node("span","",t)));
      const points = node("div","result-points",String(result.points));
      points.appendChild(node("small","","points"));
      const bar = node("div","result-bar");
      bar.setAttribute("aria-hidden","true");
      const fill = node("span"); fill.style.width = (max ? result.points/max*100 : 0) + "%";
      bar.appendChild(fill); item.append(rankEl, name, breakdown, points, bar); fragment.appendChild(item);
    });
    list.replaceChildren(fragment);
    lastSuccess = new Date();
    fallback.hidden = true;
    const updated = lastSuccess.toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"});
    const consistent = ["first","second","third"].every(key => results.reduce((sum,c) => sum+c[key],0) === ballots);
    status.textContent = (!ballots ? "No votes yet. " : "") + "Last refreshed at " + updated + "." + (consistent ? "" : " Some ballots may still be updating.");
  }
  async function load() {
    if (inFlight) return;
    inFlight = true;
    refresh.disabled = true;
    refresh.textContent = "Refreshing…";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch(CSV_URL, {cache:"no-store", credentials:"omit", signal:controller.signal});
      if (!response.ok) throw new Error("Results feed unavailable");
      render(readResults(await response.text()));
    } catch (error) {
      if (lastSuccess) status.textContent = "Unable to refresh right now. Showing totals last refreshed at " + lastSuccess.toLocaleTimeString([], {hour:"2-digit",minute:"2-digit"}) + ".";
      else {
        status.textContent = "Live results could not be loaded directly. The published results are available below.";
        fallback.hidden = false;
        if (!frame.hasAttribute("src")) frame.src = frame.dataset.src;
      }
    } finally { clearTimeout(timeout); refresh.disabled = false; refresh.textContent = "Refresh results"; inFlight = false; }
  }
  refresh.addEventListener("click", () => { if (!fallback.hidden && frame.hasAttribute("src")) frame.src = frame.dataset.src + "&refresh=" + Date.now(); load(); });
  document.addEventListener("visibilitychange", () => {if (!document.hidden) load();});
  load();
  setInterval(() => { if (!document.hidden) { if (!fallback.hidden && frame.hasAttribute("src")) frame.src = frame.dataset.src + "&refresh=" + Date.now(); load(); } }, 60000);
})();