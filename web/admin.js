// Admin dashboard: live grid of hand cams, session detail with live view, timeline and recordings.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const preview = location.pathname.startsWith('/checks/');
  if(preview){
    $('start-cam').hidden=true;
    $('checks').open=true;
    document.body.classList.add('checks-view');
    $('tabs').hidden=true;
    $('counts').hidden=true;
    document.querySelector('.monitor').style.display='none';
    document.querySelector('.search').style.display='none';
    $('page-title').textContent='Automatic Checks';
    $('page-sub').textContent='22 screens · End Hand Cam first. Results expire after 24 hours or a restart.';
    const login=document.querySelector('a[href="/auth/login"]');
    login.target='_blank';
    login.rel='noopener';
    document.querySelector('.login-card .fine').textContent='Sign in in the new tab, then return here and reload.';
  }
  const { Room, RoomEvent, Track } = LivekitClient;

  const RULE_TEXT = {
    SCREEN_CUT_OFF: 'Screen partly out of frame',
    SCREEN_TOO_SMALL: 'Screen too small',
    SCREEN_NOT_FOUND: 'Screen not visible',
    SCREEN_DARK: 'Screen off or too dark',
    GLARE: 'Glare hides the screen',
    FEED_FROZEN: 'Camera feed frozen',
    STREAM_DROPPED: 'Hand cam disconnected',
    STREAM_RECONNECTED: 'Hand cam reconnected',
    FEED_LOOPED: 'Feed looped / replayed',
    SCENE_CHANGED: 'Camera scene changed',
    mod_menu: 'Mod menu on screen',
    esp_overlay: 'ESP overlay on screen',
    unknown_overlay: 'Unknown overlay on screen',
    normal_gameplay: 'Normal gameplay',
    codm_menu_ui: 'CODM menu',
    cheat_text: 'Cheat text on screen',
    sideload_app: 'Sideloading / modding app on screen',
    shortcuts_app: 'iOS Shortcuts in use (possible config cheat)',
    duplicate_codm: 'Two CODM apps on screen',
  };
  const ACTION_TEXT = { confirmed: 'Confirmed', false_positive: 'False positive', ignored: 'Ignored 10 min' };
  const icon = (name) => `<svg><use href="#i-${name}"/></svg>`;
  const ti = (name) => `<svg class="i"><use href="/art/icons.svg#ti-${name}"/></svg>`;
  const PAGES = {
    all: ['Overview', 'All hand cams in this server.'],
    live: ['Live', 'Cams streaming right now.'],
    flagged: ['Flagged', 'Players with open warnings or violations. Review these first.'],
    pending: ['Waiting', 'Cam links sent but not opened yet.'],
    ended: ['Ended', 'Sessions from the last 24 hours.'],
  };

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };

  let me = null;
  let guild = null;
  let sessions = [];
  let openId = null;
  let room = null;
  let filter = 'all';
  let query = '';

  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const media = (rel) => `/admin/media/${rel}`;
  const fmtTime = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const fmtDur = (sec) => {
    sec = Math.max(0, Math.floor(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    return h ? `${h}h ${m}m` : `${m}m ${sec % 60}s`;
  };
  const playerName = (s) => s.playerName || `User ${s.discordUserId}`;

  async function api(path, init = {}) {
    if(preview && path==='/admin/api/checks') path='./admin/api/checks';
    const r = await fetch(path, {
      ...init,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-handcam': '1', ...init.headers },
    });
    if (r.status === 401) return showLogin();
    const body = await r.json().catch(() => ({}));
    if (!r.ok && r.status !== 409) throw new Error(body.error || `HTTP ${r.status}`);
    return body;
  }

  function showLogin() {
    for (const id of ['app', 'top', 'grid-wrap', 'detail', 'scrim']) $(id).hidden = true;
    $('login').hidden = false;
    return null;
  }

  const plural = (n, word) => `${n} ${word}${n == 1 ? '' : 's'}`;

  // Status chip + card outline for a session.
  function badge(s) {
    if (s.status === 'ended') return { cls: '', text: 'Ended', card: '' };
    if (s.status === 'pending') return { cls: '', text: 'Waiting', card: '' };
    if (Number(s.openViolations)) return { cls: 'chip-bad', text: plural(s.openViolations, 'violation'), card: 'violation' };
    if (s.status === 'stale') return { cls: 'chip-warn', text: 'Not checked', card: 'warning' };
    if (Number(s.openWarnings)) return { cls: 'chip-warn', text: plural(s.openWarnings, 'warning'), card: 'warning' };
    return { cls: 'chip-ok', text: 'Clean', card: '' };
  }

  const FILTERS = {
    all: () => true,
    live: (s) => s.status === 'live' || s.status === 'stale',
    flagged: (s) => s.status !== 'ended' && (Number(s.openViolations) || Number(s.openWarnings)),
    pending: (s) => s.status === 'pending',
    ended: (s) => s.status === 'ended',
  };

  // --- grid ---------------------------------------------------------------------------------

  async function loadSessions() {
    if(preview)return;
    if (!guild) return;
    const body = await api(`/admin/api/sessions?guild=${guild}`);
    if (!body) return;
    sessions = body.sessions;
    renderGrid();
  }

  function renderGrid() {
    const count = (f) => sessions.filter(FILTERS[f]).length;
    const live = sessions.filter((s) => s.status === 'live').length;
    const pendingReview = sessions.filter(FILTERS.flagged)
      .sort((a, b) => Number(b.openViolations) - Number(a.openViolations));
    const flagged = pendingReview.length;
    $('queue').innerHTML = pendingReview.map((s) => {
      const counts = [Number(s.openViolations) && plural(s.openViolations, 'violation'),
        Number(s.openWarnings) && plural(s.openWarnings, 'warning')].filter(Boolean);
      return `<button type="button" data-id="${Number(s.id)}">
        <strong>${esc(playerName(s))}</strong>
        <span>${counts.join(' · ')}</span><b>Review session →</b></button>`;
    }).join('') || '<p class="muted">No open alerts in active sessions.</p>';
    const waiting = count('pending');
    const alerts = sessions.reduce((n, s) => n + Number(s.alerts || 0), 0);
    const kpi = (cls, iconName, label, value, note) =>
      `<div class="kpi ${cls}"><div class="kpi-top"><span class="label">${label}</span>${ti(iconName)}</div>` +
      `<b class="num">${value}</b><span class="kpi-note">${note}</span></div>`;
    $('counts').innerHTML =
      kpi('live', 'broadcast', 'Live now', live, live ? 'Streaming to the AI' : 'No cams streaming') +
      kpi(flagged ? 'bad' : '', 'alert-triangle', 'Flagged', flagged, flagged ? 'Sessions to review' : 'Nothing to review') +
      kpi('', 'hourglass', 'Waiting', waiting, 'Links not opened yet') +
      kpi('', 'flag', 'Alerts', alerts, 'Across listed sessions');
    $('page-title').textContent = PAGES[filter][0];
    $('page-sub').textContent = PAGES[filter][1];
    for (const tab of document.querySelectorAll('.tab')) {
      tab.classList.toggle('active', tab.dataset.filter === filter);
      tab.querySelector('span').textContent = count(tab.dataset.filter);
    }

    // Problems first, then live, waiting, ended.
    const rank = (s) => (s.status === 'ended' ? 4 : s.status === 'pending' ? 3 : Number(s.openViolations) ? 0 : Number(s.openWarnings) || s.status === 'stale' ? 1 : 2);
    const q = query.trim().toLowerCase();
    const matches = (s) => !q || `${playerName(s)} ${s.matchLabel ?? ''} ${s.discordUserId}`.toLowerCase().includes(q);
    const shown = sessions.filter((s) => FILTERS[filter](s) && matches(s)).sort((a, b) => rank(a) - rank(b) || b.id - a.id);
    $('empty').hidden = shown.length > 0;
    $('grid').innerHTML = shown.map((s) => {
      const b = badge(s);
      const since = s.startedAt ? fmtDur((Date.now() - new Date(s.startedAt)) / 1000) : '—';
      const watching = s.status === 'live' || s.status === 'stale';
      const thumb = watching
        ? `<img data-thumb="${s.id}" alt="" src="/admin/api/sessions/${s.id}/thumb.jpg?t=${Date.now()}">`
        : `<span class="placeholder">${icon(s.status === 'pending' ? 'clock' : 'flag')}${s.status === 'pending' ? 'Link not opened yet' : 'Session ended'}</span>`;
      const when = { ended: 'Ended', pending: 'Waiting' }[s.status] ?? since;
      return `<button class="card ${b.card}${watching ? '' : ' compact'}" data-id="${s.id}">
        <div class="thumb">${thumb}${watching ? '<div class="brackets"><i></i><i></i><i></i><i></i></div>' : ''}
          ${s.status === 'live' ? '<span class="chip chip-live"><span class="dot"></span>Live</span>' : ''}</div>
        <div class="card-body">
          <div class="card-title"><span>${esc(playerName(s))}</span><span class="chip ${b.cls}">${b.text}</span></div>
          <div class="card-meta">
            <span>${esc(s.matchLabel || 'No match label')}</span>
            <span>${icon('clock')}${when}</span>
            <span>${icon('flag')}${plural(s.alerts, 'alert')}</span>
          </div>
        </div>
      </button>`;
    }).join('');
  }

  // Thumbnails refresh once a second; a new image only replaces the old one once it has loaded.
  setInterval(() => {
    if (document.hidden) return;
    for (const img of document.querySelectorAll('img[data-thumb]')) {
      const next = new Image();
      next.onload = () => { img.src = next.src; };
      next.src = `/admin/api/sessions/${img.dataset.thumb}/thumb.jpg?t=${Date.now()}`;
    }
  }, 1000);

  // --- detail -------------------------------------------------------------------------------

  async function openDetail(id) {
    openId = id;
    $('detail').hidden = false;
    $('scrim').hidden = false;
    $('live').hidden = true;
    await loadDetail();
  }

  function closeDetail() {
    openId = null;
    $('detail').hidden = true;
    $('scrim').hidden = true;
    stopWatching();
  }

  async function loadDetail() {
    if (!openId) return;
    const body = await api(`/admin/api/sessions/${openId}`);
    if (!body) return;
    const { session: s, events, recordings } = body;
    const b = badge({ ...s, openViolations: events.filter((e) => e.severity === 'violation' && !e.adminAction).length,
      openWarnings: events.filter((e) => e.severity === 'warning' && !e.adminAction).length });
    $('d-name').textContent = playerName(s);
    const up = s.startedAt ? fmtDur(((s.endedAt ? new Date(s.endedAt) : Date.now()) - new Date(s.startedAt)) / 1000) : '—';
    $('d-meta').innerHTML = [
      s.status === 'live' ? '<span class="chip chip-live"><span class="dot"></span>Live</span>' : '',
      `<span class="chip ${b.cls}">${b.text}</span>`,
      s.matchLabel ? `<span>${esc(s.matchLabel)}</span>` : '',
      `<span>${icon('clock')}${up}</span>`,
      `<span>${icon('signal')}${(Number(s.dataBytes) / 1e6).toFixed(0)} MB</span>`,
      `<span class="num">ID ${esc(s.discordUserId)}</span>`,
    ].join('');
    const active = s.status !== 'ended';
    $('d-watch').hidden = !active;
    $('d-stop').hidden = !active;

    const showInfo = $('show-info').checked;
    const shown = events.filter((e) => showInfo || e.severity !== 'info');
    $('timeline').innerHTML = shown.length ? shown.map(eventRow).join('') : '<li class="none">No alerts. Clean so far.</li>';
    $('recordings').innerHTML = recordings.length
      ? recordings.map((r) => `<li>${icon('film')}<a href="${media(r.path)}" target="_blank" rel="noopener">${fmtTime(r.startedAt)} – ${r.endedAt ? fmtTime(r.endedAt) : 'recording now'}</a>
          ${r.keep ? '<span class="chip chip-warn">Kept · unresolved</span>' : ''}<span class="size">${(Number(r.sizeBytes) / 1e6).toFixed(1)} MB</span></li>`).join('')
      : '<li class="none">No recordings yet.</li>';
  }

  function eventRow(e) {
    const sev = e.severity === 'violation' ? ['chip-bad', 'Violation'] : e.severity === 'warning' ? ['chip-warn', 'Warning'] : ['', 'Info'];
    const shadow = e.severity === 'info' && ['mod_menu', 'esp_overlay', 'unknown_overlay', 'cheat_text'].includes(e.type);
    const score = e.score != null ? `<span class="score">score ${Number(e.score).toFixed(2)}</span>` : '';
    // One media slot: the clip with the snapshot as its cover, or just the snapshot until the clip is cut.
    const poster = e.framePath ? ` poster="${media(e.framePath)}"` : '';
    const mediaHtml = e.clipPath
      ? `<video controls preload="none"${poster} src="${media(e.clipPath)}"></video>`
      : e.framePath
        ? `<a href="${media(e.framePath)}" target="_blank" rel="noopener"><img loading="lazy" src="${media(e.framePath)}" alt="Snapshot"></a>`
        : '';
    let actions = '';
    const byAi = e.adminId === 'ai'; // resolved by the AI check: admins can still overrule it
    if (e.adminAction) {
      actions = `<span class="resolved-by">${icon('check')}${ACTION_TEXT[e.adminAction]}${byAi ? ' · 🤖 AI check' : ''}${e.resolvedAt ? ` · ${fmtTime(e.resolvedAt)}` : ''}</span>`;
      if (byAi && e.severity !== 'info') {
        actions += `<button data-resolve="confirm" data-event="${e.id}" class="btn btn-danger">Overrule: confirm</button>
          <button data-resolve="fp" data-event="${e.id}" class="btn btn-ok">Agree: false positive</button>`;
      }
    } else if (e.severity !== 'info') {
      actions = `<button data-resolve="confirm" data-event="${e.id}" class="btn btn-danger">Confirm</button>
        <button data-resolve="fp" data-event="${e.id}" class="btn btn-ok">False positive</button>
        <button data-resolve="ignore" data-event="${e.id}" class="btn btn-ghost">Ignore 10m</button>`;
    }
    return `<li class="ev ${e.severity}${e.adminAction ? ' resolved' : ''}">
      <div class="ev-head"><span class="chip ${sev[0]}">${sev[1]}</span>${shadow ? '<span class="chip">Shadow</span>' : ''}
        <strong>${esc(RULE_TEXT[e.type] || e.type)}</strong>${score}<span class="time">${fmtTime(e.ts)}</span></div>
      ${mediaHtml ? `<div class="ev-media">${mediaHtml}</div>` : ''}
      ${e.detail ? `<div class="ev-verdict">${icon('flag')}<span>${esc(e.detail)}</span></div>` : ''}
      ${e.llmVerdict ? `<div class="ev-verdict">${icon('bot')}<span>AI second opinion: ${esc(e.llmVerdict)}</span></div>` : ''}
      ${actions ? `<div class="ev-actions">${actions}</div>` : ''}
    </li>`;
  }

  async function watch() {
    if (room) return stopWatching();
    $('live').hidden = false;
    $('d-live-state').textContent = 'Connecting…';
    $('d-live-state').className = 'chip';
    $('d-watch').querySelector('span').textContent = 'Stop watching';
    const { url, token } = await api(`/admin/api/sessions/${openId}/watch`, { method: 'POST' });
    room = new Room({ adaptiveStream: false });
    room
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (track.source !== Track.Source.Camera) return;
        track.attach($('d-video'));
        $('d-live-state').textContent = 'LIVE';
        $('d-live-state').className = 'chip chip-live';
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach();
        $('d-live-state').textContent = 'Camera off';
        $('d-live-state').className = 'chip chip-warn';
      })
      .on(RoomEvent.Disconnected, () => { $('d-live-state').textContent = 'Disconnected'; });
    await room.connect(url, token);
    if (!room.remoteParticipants.size) $('d-live-state').textContent = 'Waiting for player';
  }

  function stopWatching() {
    room?.disconnect();
    room = null;
    $('live').hidden = true;
    $('d-watch').querySelector('span').textContent = 'Watch live';
  }

  // --- wiring -------------------------------------------------------------------------------

  $('queue').addEventListener('click', (e) => {
    const row = e.target.closest('button[data-id]');
    if (row) openDetail(Number(row.dataset.id));
  });
  $('grid').addEventListener('click', (e) => {
    const card = e.target.closest('.card');
    if (card) openDetail(Number(card.dataset.id));
  });
  $('close').addEventListener('click', closeDetail);
  $('scrim').addEventListener('click', closeDetail);
  $('search').addEventListener('input', (e) => {
    query = e.target.value;
    renderGrid();
  });
  $('tabs').addEventListener('click', (e) => {
    const tab = e.target.closest('.tab');
    if (!tab) return;
    filter = tab.dataset.filter;
    renderGrid();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && !$('detail').hidden && closeDetail());
  $('d-watch').addEventListener('click', () => watch().catch((err) => { $('d-live-state').textContent = err.message; }));
  $('d-stop').addEventListener('click', async () => {
    if (!confirm(`End ${$('d-name').textContent}'s hand cam session? Their cam disconnects.`)) return;
    await api(`/admin/api/sessions/${openId}/stop`, { method: 'POST' });
    stopWatching();
    await Promise.all([loadDetail(), loadSessions()]);
  });
  $('show-info').addEventListener('change', loadDetail);
  $('timeline').addEventListener('click', async (e) => {
    const btn = e.target.closest('button[data-resolve]');
    if (!btn) return;
    for (const b of btn.parentElement.querySelectorAll('button')) b.disabled = true;
    await api(`/admin/api/events/${btn.dataset.event}/resolve`, { method: 'POST', body: JSON.stringify({ action: btn.dataset.resolve }) });
    await Promise.all([loadDetail(), loadSessions()]);
  });
  $('guild').addEventListener('change', (e) => {
    guild = e.target.value;
    refreshChecks();
    store.set('hc_guild', guild);
    closeDetail();
    loadSessions();
  });

  const dialog = $('invite');
  const send = $('send-link');
  const note = $('invite-note');
  let selected, cursor, generation = 0, sending = false;
  const request = (action, data) => api('/admin/api/' + action, {
    method: 'POST', body: JSON.stringify({ guildId: guild, ...data }),
  });

  async function findPlayers(after) {
    if (sending) return;
    const version = ++generation;
    cursor = null;
    $('more').hidden = send.disabled = true;
    selected = null;
    $('players').replaceChildren();
    note.textContent = 'Loading players…';
    try {
      const result = await request('players', { query: after ? '' : $('player-query').value.trim(), after });
      if (version !== generation) return;
      if (!result) return dialog.close();
      cursor = result.after;
      $('more').hidden = !cursor;
      note.textContent = result.players.length ? 'Choose a player to send a private Discord link.' : 'No players found on this page.';
      for (const player of result.players) {
        const button = document.createElement('button');
        button.textContent = player.name + ' · @' + player.username;
        button.setAttribute('aria-pressed', 'false');
        button.onclick = () => {
          if (sending) return;
          selected = player;
          for (const item of $('players').children) item.setAttribute('aria-pressed', String(item === button));
          send.disabled = false;
          const existing = sessions.find(s => s.discordUserId === player.id && s.status !== 'ended');
          note.textContent = checking ? 'Invite @'+player.username+' for a private check?' : existing?.status === 'pending'
            ? 'A new DM will replace the previous link for @' + player.username + '.'
            : 'Send a private hand cam link to @' + player.username + '?';
        };
        $('players').append(button);
      }
      $('players').scrollTop = 0;
    } catch (err) {
      if (version === generation) note.textContent = err.message;
    }
  }
  let checking = false;
  async function refreshChecks(){
    const server = guild;
    const target = $('findings');
    if(target.dataset.guild!==server){target.replaceChildren();target.dataset.guild=server;}
    try {
      const result = await request('checks',{action:'list'});
      if(server !== guild || !result?.items) return;
      $('checks').hidden = false;
      const names={screen:'Screen Time',detail:'App usage',activity:'Battery activity',hidden:'Hidden Apps',search:'Store search',lobby:'CODM lobby',flightStore:'TestFlight listing',fileSearch:'Files search',home:'Home Screen',settings:'Settings',general:'General',about:'About',usage:'Screen Time activity',battery:'Battery',profiles:'VPN & Device Management',apps:'Apps',store:'App Store',basic:'Player profile',history:'Match history',flight:'TestFlight',shortcuts:'Shortcuts',files:'Files'};
      const states={reviewed:'Reviewed',needs_followup:'Follow-up requested',summary_pending_review:'Ready for review',invited:'Invitation sent',consent:'Started',step_active:'In progress'};
      function add(parent,tag,text,cls=''){
        const el=document.createElement(tag);
        el.className=cls;el.textContent=text;parent.append(el);return el;
      }
      target.replaceChildren();
      if(!result.items.length)add(target,'p','No checks yet. Invite a player to begin.','muted');
      for(const item of [...result.items].sort((a,b)=>Number(a.status==='reviewed')-Number(b.status==='reviewed'))){
        const row=add(target,'article','','check-card');
        const head=add(row,'header','','check-row');
        add(head,'strong','Player · '+item.player);
        add(head,'span',states[item.status]||'In progress','check-state');
        if(item.steps.length){
          const missing=item.steps.filter(step=>step.status==='incomplete');
          const seen=item.steps.length-missing.length;
          add(row,'h3',item.summary?.assessment||(missing.length?'Incomplete evidence':'Review findings'));
          add(row,'p',seen+' of '+item.steps.length+' attempted screens recognized'+(missing.length?' · Unclear: '+missing.map(s=>names[s.key]).join(', '):''),'muted');
          for(const f of item.summary?.findings||[])add(row,'p',f);
          const details=add(row,'details','');
          add(details,'summary','View timeline');
          for(const step of item.steps){
            const line=add(details,'div','','check-row');
            add(line,'time',new Date(step.ended).toLocaleTimeString());
            add(line,'b',names[step.key]||step.key);
            add(line,'span',step.status==='incomplete'?'Unclear':'Recognized',step.status==='incomplete'?'unclear':'check-state');
            const tags=Object.entries(step.observation).filter(([,v])=>v===true).map(([key])=>({br:'Battle Royale',mp:'Multiplayer',config:'Config / ESP',game:'Game label',survival:'Time survived'}[key]||key));
            const o=step.observation;
            if(o.comparison)add(details,'p',(step.key==='about'?'Device registration':'Registered UID')+' · '+o.comparison);
            if(o.seconds)add(details,'p','Duration · '+Math.floor(o.seconds/60)+' min '+o.seconds%60+' s');
            if(o.unverified?.length)add(details,'p','Unverified · '+o.unverified.join(', '),'unclear');
            if(step.observation.cloudLabel)add(details,'p','Groq label · '+step.observation.cloudLabel);
            if(step.observation.tab)add(details,'p',[step.observation.tab,step.observation.date,step.observation.device].join(' · '));
            if(tags.length)add(details,'p','Visible labels · '+tags.join(', '),'muted');
          }
        }else if(item.progress)add(row,'p',item.progress+' screens processed');
        const playback=add(row,'section','','playback');
        const launch=add(playback,'button',item.steps.length?'Replay check':'Watch live progress','btn btn-primary');
        launch.onclick=async()=>{
          launch.disabled=true;
          const panel=add(playback,'div','','check-player');
          const heading=add(panel,'h3','Connecting…');
          const image=add(panel,'canvas','');
          image.width=192;image.height=48;image.hidden=true;
          const caption=add(panel,'p','','muted');
          const slider=add(panel,'input','');
          slider.type='range';slider.min=0;slider.value=0;slider.hidden=true;
          slider.setAttribute('aria-label','Replay position');
          const pause=add(panel,'button','Pause','btn btn-ghost');
          pause.hidden=true;
          let timer,closed=false,steps=[],position=0;
          add(panel,'button','Close','btn btn-ghost').onclick=()=>{
            closed=true;clearTimeout(timer);panel.remove();launch.disabled=false;
          };
          function show(i){
            const step=steps[i];
            if(!step)return;
            position=i;slider.value=i;
            heading.textContent=names[step.key]+' · '+(step.status==='incomplete'?'Unclear':'Recognized');
            caption.textContent=new Date(step.ended).toLocaleTimeString()+(step.crop?' · Menu detail':' · Step only');
            image.hidden=!step.crop;
            if(step.crop){
              const ctx=image.getContext('2d'),pixel=ctx.createImageData(192,48),raw=atob(step.crop);
              for(let j=0;j<raw.length;j++){
                pixel.data.fill(raw.charCodeAt(j),j*4,j*4+3);
                pixel.data[j*4+3]=255;
              }
              ctx.putImageData(pixel,0,0);
            }
          }
          function play(){
            if(closed||!panel.isConnected)return;
            show(position);
            if(position>=steps.length-1){pause.textContent='Replay';return;}
            timer=setTimeout(()=>{position++;play();},1600);
          }
          slider.oninput=()=>{clearTimeout(timer);show(Number(slider.value));pause.textContent='Play';};
          pause.onclick=()=>{
            clearTimeout(timer);
            if(pause.textContent==='Pause'){pause.textContent='Play';return;}
            if(position===steps.length-1)position=0;
            pause.textContent='Pause';play();
          };
          async function load(){
            if(closed||!panel.isConnected||server!==guild)return;
            try{
              const data=!item.playable?{steps:item.steps,done:true}:await request('checks',{action:'playback',id:item.id});
              if(closed||!panel.isConnected||server!==guild)return;
              steps=data.steps;
              if(data.done){
                if(!steps.length){heading.textContent='No steps recorded';return;}
                slider.max=steps.length-1;
                slider.hidden=pause.hidden=false;
                play();return;
              }
              show(steps.length-1);
              heading.textContent='Live · '+(names[data.current]||'Waiting for player');
              caption.textContent=steps.length?'Latest result · '+names[steps.at(-1).key]+' · '+(steps.at(-1).status==='incomplete'?'Unclear':'Recognized'):'Waiting for first result';
              timer=setTimeout(load,1500);
            }catch{heading.textContent='Session unavailable';}
          }
          await load();
        };
        const actions=item.status==='summary_pending_review'?['reviewed','needs_followup']:item.steps.length?[]:['cancel'];
        for(const action of actions){
          const b=add(row,'button',({reviewed:'Mark reviewed',needs_followup:'Request follow-up',cancel:'Cancel check'})[action],'btn btn-ghost');
          b.onclick=async()=>{try{await request('checks',{id:item.id,action});}finally{refreshChecks();}};
        }
      }
    } catch { if(server===guild) target.textContent='Checks unavailable.'; }
  }
  $('refresh-checks').onclick=refreshChecks;
  $('new-check').onclick=()=>openPicker(true);
  $('start-cam').onclick=()=>openPicker(false);
  function openPicker(mode){
    checking=mode;
    $('match-label').hidden=mode;
    $('invite-title').textContent=mode?'Automatic Checks':'Start hand cam';
    send.textContent=mode?'Send private check':'Send hand cam link';
    $('server-name').textContent = $('guild').selectedOptions[0].textContent;
    $('player-query').value = $('match-label').value = '';
    dialog.showModal();
    findPlayers();
  };
  $('find-player').onsubmit = e => { e.preventDefault(); findPlayers(); };
  $('more').onclick = () => findPlayers(cursor);
  $('dismiss').onclick = () => dialog.close();
  dialog.oncancel = e => { if (sending) e.preventDefault(); };
  send.onclick = async () => {
    if (!selected || sending) return;
    sending = send.disabled = $('dismiss').disabled = true;
    note.textContent = 'Sending…';
    try {
      if(checking){
        const response=await request('checks',{action:'invite',playerId:selected.id});
        note.textContent=response?.dmOk?'Private check sent.':response?.error||'Delivery unconfirmed.';
        refreshChecks();
        return;
      }
      const result = await request('start', { playerId: selected.id, matchLabel: $('match-label').value.trim() });
      if (!result) return dialog.close();
      note.textContent = result.state === 'live' ? 'Player already has an active session.'
        : !result.dmOk ? 'Session waiting. DM failed. Ask the player to allow server DMs, then resend.'
        : 'Private link sent to @' + selected.username + '. Waiting for them to go live.';
    } catch (err) {
      note.textContent = err.message;
    } finally {
      sending = $('dismiss').disabled = false;
      loadSessions().catch(() => { note.textContent += ' Refresh the dashboard for status.'; });
    }
  };
  async function start() {
    me = await api('/admin/api/me');
    if (!me) return;
    $('login').hidden = true;
    $('app').hidden = false;
    $('top').hidden = false;
    $('grid-wrap').hidden = false;
    $('me').textContent = me.name;
    $('avatar').textContent = (me.name || '?').trim().charAt(0).toUpperCase();
    const saved = store.get('hc_guild');
    guild = me.guilds.some((g) => g.id === saved) ? saved : me.guilds[0].id;
    $('guild').innerHTML = me.guilds.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join('');
    $('guild').value = guild;
    refreshChecks();
    $('guild').disabled = me.guilds.length < 2;
    await loadSessions();

    if(preview){
      setInterval(()=>{
        if(!document.hidden&&!dialog.open&&!document.querySelector('.check-player, #findings details[open]'))refreshChecks();
      },10000);
      return;
    }
    // Live updates; the 15 s poll covers a dropped socket.
    const socket = io({ path: '/admin/socket' });
    socket.on('session', () => loadSessions());
    socket.on('event', (m) => {
      loadSessions();
      if (m.sessionId === openId) loadDetail();
    });
    setInterval(loadSessions, 15_000);
  }

  // The server answers 404 here until the Discord login is configured: show the login page with a setup note.
  function showSetupNeeded() {
    showLogin();
    const btn = document.querySelector('.login-card .btn-discord');
    btn.removeAttribute('href');
    btn.setAttribute('aria-disabled', 'true');
    btn.classList.add('is-disabled');
    document.querySelector('.login-card .fine').textContent =
      'Dashboard not set up yet: add DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET and DISCORD_TOKEN to the server settings, then restart.';
  }

  start().catch((err) => {
    console.error(err);
    if (/HTTP 404/.test(err.message)) showSetupNeeded();
    else showLogin();
  });
})();
