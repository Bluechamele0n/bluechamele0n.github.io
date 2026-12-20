(() => {
  'use strict';
  const sections = {Ongoing:'ongoing','On pause':'paused',Completed:'completed'};
  const keys = Object.values(sections);
  const statusText = document.getElementById('feed-status');
  const refresh = document.getElementById('refresh-campaigns');
  const endpoint = String(window.FIONDELL_CAMPAIGN_FEED || '').trim();
  const validEndpoint = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(endpoint);
  let requestNo = 0, pending = false, previous = null, observer, generation = 0;
  const by = (attribute, key) => document.querySelector('[data-' + attribute + '="' + key + '"]');
  const el = (tag, cls, value) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (value !== undefined) node.textContent = value;
    return node;
  };
  function jsonp(parameters = {}) {
    return new Promise((resolve, reject) => {
      if (!validEndpoint) { reject(new Error('Feed not configured')); return; }
      const callback = 'fdCampaign_' + Date.now() + '_' + (++requestNo);
      const url = new URL(endpoint);
      for (const [key,value] of Object.entries(parameters)) url.searchParams.set(key,value);
      url.searchParams.set('callback',callback);
      url.searchParams.set('_',Date.now().toString());
      const script = document.createElement('script');
      const timer = setTimeout(() => finish(new Error('Feed timed out')), 25000);
      let done = false;
      function finish(error, data) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        script.remove();
        delete window[callback];
        if (error) reject(error); else resolve(data);
      }
      window[callback] = data => finish(null,data);
      script.src = url.toString();
      script.async = true;
      script.onerror = () => finish(new Error('Feed failed'));
      document.head.append(script);
    });
  }
  function text(value) { return typeof value === 'string' ? value.trim() : ''; }
  function safeImage(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && !parsed.username && !parsed.password ? parsed.href : '';
    } catch { return ''; }
  }
  function cover(card, row, version) {
    const frame = el('div','live-cover');
    const label = el('span','',row.imageId || row.imageURL ? 'Loading campaign cover…' : 'No campaign cover');
    const img = el('img');
    img.alt = row.name + ' campaign cover';
    img.hidden = true;
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.addEventListener('load',() => { img.hidden = false; label.hidden = true; });
    img.addEventListener('error',() => { img.hidden = true; label.hidden = false; label.textContent = 'Cover unavailable'; });
    frame.append(img,label);
    card.append(frame);
    const load = async () => {
      if (version !== generation || !frame.isConnected) return;
      try {
        if (row.imageId && /^[A-Za-z0-9_-]{10,150}$/.test(row.imageId)) {
          const answer = await jsonp({mode:'cover', id:row.imageId});
          if (version !== generation || !frame.isConnected) return;
          if (!answer?.ok || !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(answer.image || '')) throw new Error('Unavailable');
          img.src = answer.image;
        } else {
          const url = safeImage(row.imageURL);
          if (!url) throw new Error('Unavailable');
          img.src = url;
        }
      } catch {
        if (version !== generation || !frame.isConnected) return;
        label.textContent = 'Cover unavailable';
      }
    };
    if (row.imageId || row.imageURL) {
      if (observer) {
        frame._loadCover = load;
        observer.observe(frame);
      } else {
        // Defer until after the card is attached to the document.
        setTimeout(load,0);
      }
    }
  }
  function detail(list, title, value) {
    if (!text(value)) return;
    const block = el('div');
    block.append(el('dt','',title),el('dd','',text(value)));
    list.append(block);
  }
  function card(row, version, cardKey, expanded) {
    const key = sections[row.status];
    const article = el('article','campaign live-card');
    const disclosure = el('details','live-disclosure');
    disclosure.dataset.campaignKey = cardKey;
    disclosure.open = expanded;
    const summary = el('summary','live-card-summary');
    cover(summary,row,version);
    const preview = el('div','campaign-body live-preview');
    preview.append(el('span','live-badge '+key,row.status));
    if (text(row.genre)) preview.append(el('p','genre',text(row.genre)));
    preview.append(el('h3','',row.name));
    const quick = el('dl','quick');
    detail(quick,'Players',text(row.players) || '—');
    detail(quick,'Sessions played',text(row.sessions) || '—');
    preview.append(quick);
    const affordance = el('span','live-toggle');
    affordance.append(el('span','live-open-label','View campaign details'),el('span','live-close-label','Hide campaign details'));
    const chevron = el('span','live-chevron');
    chevron.setAttribute('aria-hidden','true');
    affordance.append(chevron);
    preview.append(affordance);
    summary.append(preview);
    disclosure.append(summary);
    const body = el('div','campaign-body live-expanded');
    if (text(row.premise)) {
      const premise = el('div','premise');
      premise.append(el('h4','live-detail-heading','Premise'),el('p','',text(row.premise)));
      body.append(premise);
    }
    if (text(row.description)) {
      const description = el('div','description');
      description.append(el('h4','live-detail-heading','Description'),el('p','',text(row.description)));
      body.append(description);
    }
    const info = el('dl','details');
    detail(info,'Gameplay focus',row.focus);
    detail(info,'Setting',row.setting);
    detail(info,'Started',row.startDate);
    detail(info,'Last session',row.lastSession);
    if (info.children.length) body.append(info);
    if (!body.children.length) body.append(el('p','','No additional campaign information has been added.'));
    disclosure.append(body);
    article.append(disclosure);
    return article;
  }
  function clear(showEmpty = false) {
    generation++;
    observer?.disconnect();
    for (const key of keys) {
      by('cards',key).replaceChildren();
      by('count',key).textContent = showEmpty ? '0 campaigns' : '';
      by('empty',key).hidden = !showEmpty;
    }
  }
  function render(rows) {
    const expandedKeys = new Set(Array.from(document.querySelectorAll('.live-disclosure[open]'), item => item.dataset.campaignKey));
    const occurrences = new Map();
    clear(true);
    observer = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      for (const entry of entries) if (entry.isIntersecting) {
        observer.unobserve(entry.target);
        entry.target._loadCover?.();
      }
    },{rootMargin:'200px'}) : null;
    for (const key of keys) {
      const group = rows.filter(row => sections[row.status] === key);
      const container = by('cards',key);
      const fragment = document.createDocumentFragment();
      group.forEach(row => {
        const base = JSON.stringify([row.name,row.imageId || row.imageURL || '']);
        const occurrence = (occurrences.get(base) || 0) + 1;
        occurrences.set(base,occurrence);
        const cardKey = base + ':' + occurrence;
        fragment.append(card(row,generation,cardKey,expandedKeys.has(cardKey)));
      });
      container.append(fragment);
      by('count',key).textContent = group.length + (group.length === 1 ? ' campaign' : ' campaigns');
      by('empty',key).hidden = group.length !== 0;
    }
  }
  async function load(force = false) {
    if (pending) return;
    if (!validEndpoint) {
      clear(false);
      statusText.textContent = 'Campaign listings are not connected yet.';
      return;
    }
    pending = true;
    refresh.disabled = true;
    try {
      const result = await jsonp();
      if (!result?.ok || !Array.isArray(result.campaigns)) throw new Error('Invalid feed');
      const rows = result.campaigns.filter(row => row && text(row.name) && Object.hasOwn(sections,row.status));
      const snapshot = JSON.stringify(rows);
      if (snapshot !== previous || force) render(rows);
      previous = snapshot;
      statusText.textContent = rows.length + (rows.length === 1 ? ' visible campaign' : ' visible campaigns') + ' · Updated ' + new Date().toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) + ' · Refreshes every minute';
    } catch {
      // Fail closed rather than continue showing entries that may now be Hidden.
      clear(false);
      previous = null;
      statusText.textContent = 'Campaign listings are unavailable. Try refreshing.';
    } finally {
      pending = false;
      refresh.disabled = false;
    }
  }
  refresh.addEventListener('click',() => load(true));
  document.addEventListener('visibilitychange',() => { if (!document.hidden) load(); });
  load();
  setInterval(() => { if (!document.hidden) load(); },60000);
})();
