/**
 * @name PluginPlus.Messenger
 * @author You
 * @version 1.0.0
 * @description Messenger (friends list + DM chat) module for PluginPlus (needs the PluginPlus core plugin).
 * 1.1.3: online alert sound plays even when own status is Do Not Disturb.
 * 1.1.2: friend names in the list forced white (were black on black).
 * 1.1.1: online alert (beep + toast) only while the Messenger is open.
 */
module.exports = class PluginPlusMessenger {
  start() {
    this.reg = () => {
      const p = BdApi.Plugins.get("PluginPlus"), c = p && p.instance;
      if (!c || !c.register) return;
      for (const k in MS) c[k] = MS[k];
      c.register({ id: "messenger", title: "Messenger", button: { title: "Messenger", color: "#1e88ff", icon: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c2.6 0 4.5 1.8 4.5 4.5"/></svg>', open: core => msOpen.call(core) } });
      try { c.fwWatchStop && c.fwWatchStop(); c.fwWatchStart(); } catch (e) {}
    };
    this.reg();
    window.addEventListener("PluginPlus:ready", this.reg);
  }
  stop() {
    window.removeEventListener("PluginPlus:ready", this.reg);
    const p = BdApi.Plugins.get("PluginPlus"), c = p && p.instance;
    if (!c) return;
    try { c.fwWatchStop && c.fwWatchStop(); } catch (e) {}
    if (c._ms && !(c._ms.noFw) && c.msClose) try { c.msClose(); } catch (e) {}
    if (c.unregister) c.unregister("messenger");
    for (const k in MS) delete c[k];
  }
};

// this = PluginPlus core instance
function msOpen() {
  if (this._msMin) { this.msUnmin(); return; }
  if (this._ms && this.fwIsOpen(this.fwK().list)) { this.msClose(); return; }
  if (this._ms) { this._ms.noFw = false; this._msOpenAt = Date.now(); this.msPopOpen("fw"); this.msGlow(); return; }
  this.msBuild();
}

const MS = {
  fwStores() {
    try {
      if (this._fwSt) return this._fwSt;
      const W = this.api.Webpack, S = { rel: W.getStore("RelationshipStore"), pres: W.getStore("PresenceStore"), user: W.getStore("UserStore"), chan: W.getStore("ChannelStore") };
      return S.rel && S.pres && S.user && typeof S.rel.getFriendIDs === "function" ? (this._fwSt = S) : null;
    } catch (e) { return null; }
  },
  fwNameOf(S, id) {
    try { const u = S.user.getUser(id), nick = typeof S.rel.getNickname === "function" ? S.rel.getNickname(id) : ""; return String(nick || (u && (u.globalName || u.global_name || u.username)) || id); } catch (e) { return String(id); }
  },
  msFriends() {
    try {
      const { rel, pres, user } = this.msS();
      if (!rel || !pres || !user) return [];
      const out = [];
      for (const id of rel.getFriendIDs()) {
        const u = user.getUser(id); if (!u) continue;
        const status = pres.getStatus(id) || "offline";
        let act = "";
        try {
          const A = pres.getActivities(id) || [];
          const g = A.find(a => a && a.type === 0), c = A.find(a => a && a.type === 4 && a.state);
          act = g ? "Playing " + g.name : (c ? c.state : "");
        } catch (e) {}
        const nick = typeof rel.getNickname === "function" ? rel.getNickname(id) : "";
        out.push({ id, st: this.msSt(status), name: String(nick || u.globalName || u.username || id), act, av: this.msAv(u, 1), g: typeof gid !== "undefined" ? gid : null });
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      return out;
    } catch (e) { return []; }
  },
  msWin(w) {
    w.querySelector(".wc").addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.a === "min") { this.msMin(); return; }
      if (b.dataset.a === "pin") {
        const on = this.settings.fwTop === false; this.settings.fwTop = on; try { this.save(); } catch (er) {}
        const K = this.fwK(), PS = BdApi.Webpack.getStore("PopoutWindowStore");
        try { const f = this.fwPop(); if (f && f.aot) for (const kk of [K.list, K.chat, K.rooms]) if (this.fwIsOpen(kk)) f.aot(kk, on); } catch (er) {}
        for (const kk of [K.list, K.chat, K.rooms]) try { const w2 = PS && PS.getWindow(kk); if (w2) w2.document.querySelectorAll(".wc .pin").forEach(p => p.classList.toggle("on", on)); } catch (er) {}
        return;
      }
      if (w === this._ms.fw) this.msClose(); else { try { const f = this._fwFns; if (f && f.close) f.close(this.fwK().chat); } catch (er) {} }
    });
  },
  msSave() {},
  msLink() {
    if (this._msLk) return;
    const vis = () => { if (this._ms && !document.hidden) this.msUnmin(); };
    const foc = () => { if (Date.now() - (this._msMinAt || 0) > 900) this.msUnmin(); };
    document.addEventListener("visibilitychange", vis); window.addEventListener("focus", foc);
    this._msLk = () => { document.removeEventListener("visibilitychange", vis); window.removeEventListener("focus", foc); this._msLk = null; };
  },
  // "<name> is typing..." under the chat (Discord's TypingStore), like Discord's own chat
  msTyping() {
    try {
      const R = this._ms; if (!R || !(R.cur || R.room) || Date.now() < (R.noteUntil || 0)) return;
      const TS = this.api.Webpack.getStore("TypingStore"), u = R.cid && TS ? TS.getTypingUsers(R.cid) || {} : {};
      let t = "";
      if (R.room) {
        const S = this.msS(), me = S.user.getCurrentUser(), GM = this.api.Webpack.getStore("GuildMemberStore");
        const n = Object.keys(u).filter(id => !me || id !== me.id).map(id => { const m = GM.getMember(R.room.gid, id), x = S.user.getUser(id); return (m && m.nick) || (x && (x.globalName || x.username)) || "Someone"; });
        t = n.length ? n.slice(0, 3).join(", ") + (n.length > 3 ? " and others" : "") + (n.length > 1 ? " are typing..." : " is typing...") : "";
      } else t = u[R.cur.id] ? R.cur.name + " is typing..." : "";
      if (R.typ.textContent !== t) R.typ.textContent = t;
    } catch (e) {}
  },
  msMe() {
    try {
      const R = this._ms, s = this.msS(), me = s.user.getCurrentUser(); if (!R || !me) return;
      const st = this.msSt(s.pres.getStatus(me.id) || "offline"), T = { on: "Online", aw: "Away", dn: "Do Not Disturb", of: "Invisible" };
      R.myName.textContent = (me.globalName || me.username) + " ▾";
      const bg = this.msAv(me); if (R.myImg.dataset.u !== bg) { R.myImg.dataset.u = bg; R.myImg.src = bg; }
      R.myStT.textContent = T[st]; R.myStI.innerHTML = '<use href="#ppm-s-' + st + '"/>';
      const c = (s.pres.getActivities(me.id) || []).find(a => a && a.type === 4 && (a.state || a.emoji)), cT = c ? ((c.emoji && !c.emoji.id && c.emoji.name ? c.emoji.name + " " : "") + (c.state || "")).trim() : "";
      if (!R.myPm.querySelector("input")) { R.myPm.textContent = cT; R.myPm.title = cT; }
    } catch (e) {}
  },
  // click on my name: write the custom status text everyone sees (Enter saves, empty clears, Esc cancels)
  msEditCustom() {
    const R = this._ms; if (!R || R.myPm.querySelector("input")) return;
    const doc = R.myPm.ownerDocument, inp = doc.createElement("input");
    inp.value = this.msCsGet().text || ""; inp.maxLength = 128; inp._em = this.msCsGet().emojiName || ""; inp.placeholder = "Write a status everyone can see...";
    inp.style.cssText = "width:100%;box-sizing:border-box;background:#0a1a5acc;border:1px solid #8b3dff;border-radius:6px;color:#fff;font:inherit;font-style:normal;padding:2px 6px;outline:0";
    R.myPm.textContent = ""; R.myPm.appendChild(inp); inp.focus(); inp.select(); const ep = this.msEmoPick(inp);
    let done = false;
    const end = save => { if (done) return; done = true; const v = inp.value.trim(); ep.remove(); inp.remove(); R.myPm.textContent = (inp._em ? inp._em + " " : "") + v; if (save) this.msSetCustom(v, inp._em); else this.msMe(); };
    inp.addEventListener("keydown", e => { if (e.key === "Enter") end(true); else if (e.key === "Escape") end(false); });
    inp.addEventListener("blur", () => end(true));
  },
  // Discord's PreloadedUserSettings action creator (cached; several lookups since names are minified)
  msAC() {
    if (this._msAC && typeof this._msAC.updateAsync === "function") return this._msAC;
    const W = this.api.Webpack;
    const isAC = x => { try { if (!x || typeof x.updateAsync !== "function") return false; const P = x.ProtoClass; const n = String(P && (P.typeName || P.name) || ""); if (/PreloadedUserSettings/.test(n)) return true; if (typeof x.getCurrentValue === "function") { const v = x.getCurrentValue(); return !!(v && "status" in v && "appearance" in v); } return false; } catch (e) { return false; } };
    let r = null;
    try { const m = W.getByKeys("PreloadedUserSettingsActionCreators"); r = m && m.PreloadedUserSettingsActionCreators; } catch (e) {}
    if (!r) try { r = W.getModule(isAC, { searchExports: true }); } catch (e) {}
    if (!r) try { const m = W.getModule(x => x && typeof x === "object" && Object.values(x).some(isAC)); r = m && Object.values(m).find(isAC); } catch (e) {}
    if (!r) try { const all = typeof W.getModules === "function" ? W.getModules(x => x && typeof x === "object") : (W.getModule(x => x && typeof x === "object", { first: false }) || []); for (const m of all) { const v = isAC(m) ? m : Object.values(m).find(isAC); if (v) { r = v; break; } } } catch (e) {}
    if (r) this._msAC = r;
    return r || null;
  },
  msStatusMenu(btn) {
    const old = btn.ownerDocument.getElementById("ppm-menu"); if (old) { old.remove(); return; }
    const R = this._ms, m = document.createElement("div"); m.id = "ppm-menu"; m.className = "menu";
    const b = btn.getBoundingClientRect();
    m.style.cssText = "position:fixed;z-index:" + (R.z + 5) + ";left:" + Math.max(4, Math.min(b.left, btn.ownerDocument.defaultView.innerWidth - 190)) + "px;top:" + Math.min(b.bottom + 4, btn.ownerDocument.defaultView.innerHeight - 170) + "px";
    m.innerHTML = [["online", "on", "Online"], ["idle", "aw", "Away"], ["dnd", "dn", "Do Not Disturb"], ["invisible", "of", "Invisible"]].map(x => '<button data-s="' + x[0] + '" style="display:flex;gap:8px;align-items:center"><svg class="st"><use href="#ppm-s-' + x[1] + '"/></svg>' + x[2] + "</button>").join("");
    m.addEventListener("click", e => { const s = e.target.closest("button"); if (s) this.msSetStatus(s.dataset.s); m.remove(); });
    (btn.closest("#ppm") || R.root).appendChild(m);
    { const vw = btn.ownerDocument.defaultView, r = m.getBoundingClientRect(); let t = b.bottom + 4; if (t + r.height > vw.innerHeight - 4) t = b.top - r.height - 4; m.style.top = Math.max(4, Math.min(t, vw.innerHeight - r.height - 4)) + "px"; m.style.left = Math.max(4, Math.min(b.left, vw.innerWidth - r.width - 4)) + "px"; }
    const out = e => { if (!m.contains(e.target)) { m.remove(); btn.ownerDocument.removeEventListener("mousedown", out, true); } };
    setTimeout(() => btn.ownerDocument.addEventListener("mousedown", out, true), 0);
  },
  // members of one server that Discord has loaded, in the same shape as msFriends()
  msMembers(gid) {
    try {
      const { pres, user } = this.msS(), GM = this.api.Webpack.getStore("GuildMemberStore"), me = user.getCurrentUser();
      const out = [];
      for (const id of (GM.getMemberIds(gid) || []).slice(0, 2000)) {
        if (me && id === me.id) continue;
        const u = user.getUser(id); if (!u || u.bot) continue;
        let act = "";
        try { const A = pres.getActivities(id) || [], g = A.find(a => a && a.type === 0), c = A.find(a => a && a.type === 4 && a.state); act = g ? "Playing " + g.name : (c ? c.state : ""); } catch (e) {}
        const m = GM.getMember(gid, id);
        out.push({ id, st: this.msSt(pres.getStatus(id) || "offline"), name: String((m && m.nick) || u.globalName || u.username || id), act, av: this.msAv(u, 1), g: typeof gid !== "undefined" ? gid : null });
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      return out;
    } catch (e) { return []; }
  },
  msRenderList(force) {
    const R = this._ms; if (!R) return;
    const q = R.q.value.trim().toLowerCase();
    if (R.tab === "sv" && !R.gid) {
      const gl = this.msGuilds(), gsig = "gl|" + q + "|" + gl.map(g => g.id + g.av).join(",");
      if (!force && gsig === R.sig) return; R.sig = gsig;
      let h = "";
      for (const g of gl) if (g.name.toLowerCase().includes(q)) h += '<div class="fr svr" data-g="' + g.id + '"><div class="av" style="' + (g.av ? this.msBg(g.av) : "display:grid;place-items:center;font-weight:700") + '">' + (g.av ? "" : this.msEsc(g.name.slice(0, 1))) + '</div><div class="n"><b>' + this.msEsc(g.name) + "</b><small>Open chat room</small></div></div>";
      R.list.innerHTML = h || '<div class="date" style="margin:14px auto;width:max-content">No servers found</div>';
      R.cnt.textContent = gl.length + " Servers";
      return;
    }
    const mem = R.tab === "sv", all = mem ? this.msMembers(R.gid) : this.msFriends();
    R.rows = {}; for (const f of all) R.rows[f.id] = f;
    const sig = (mem ? "m" + R.gid : "f") + "|" + q + "|" + all.map(f => f.id + f.st + f.act).join(",") + "|" + JSON.stringify(R.col) + "|" + (R.cur ? R.cur.id : "") + "|" + R.games;
    if (!force && sig === R.sig) return; R.sig = sig;
    const N = { on: "Online", aw: "Away", dn: "Do Not Disturb", of: "Offline" }, CH = '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg>', CA = '<svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg>', MO = '<svg viewBox="0 0 24 24"><path d="M12 5h.01M12 12h.01M12 19h.01"/></svg>';
    let h = "";
    for (const k of ["on", "aw", "dn", "of"]) {
      const grp = all.filter(f => f.st === k); if (!grp.length) continue;
      const fs = grp.filter(f => f.name.toLowerCase().includes(q) && (!R.games || /^Playing /.test(f.act))); if ((q || R.games) && !fs.length) continue;
      h += '<div class="grp ' + (R.col[k] ? "c" : "") + '" data-g="' + k + '"><span class="ar">▼</span><svg class="st"><use href="#ppm-s-' + k + '"/></svg>' + N[k] + " (" + grp.length + ")</div>";
      if (!R.col[k]) for (const f of fs.slice(0, 150)) h += '<div class="fr ' + (k === "of" ? "off" : "") + (R.cur && R.cur.id === f.id ? " sel2" : "") + '" data-id="' + f.id + '"><div class="av" style="' + this.msBg(f.av) + '">' + (this.msDeco(f.id, f.g).dc || "") + '</div>' + (this.msDeco(f.id).np || "") + '<svg class="st"><use href="#ppm-s-' + k + '"/></svg><div class="n"><b style="color:#fff!important;-webkit-text-fill-color:#fff!important">' + this.msEsc(f.name) + "</b><small>" + this.msEsc(f.act || N[k]) + '</small></div><button class="ib" data-a="chat" title="Chat">' + CH + '</button><button class="ib" data-a="call" title="Open in Discord to call">' + CA + '</button><button class="ib" data-a="more" title="More">' + MO + "</button></div>";
    }
    if (mem) { const g = this.msGuilds().find(x => x.id === R.gid); h = '<div class="grp back" title="Back to servers"><span class="ar">◀</span>' + this.msEsc(g ? g.name : "Servers") + "</div>" + h; }
    const keep = R.list.scrollTop; R.list.innerHTML = h || '<div class="date" style="margin:14px auto;width:max-content">No friends found</div>'; R.list.scrollTop = keep;
    R.cnt.textContent = all.filter(f => f.st && f.st !== "of").length + " Online | " + all.length + (mem ? " Members" : " Total");
  },
  msChat(f) {
    const R = this._ms; if (!R) return;
    if (R.room) return this.msDmOpen(f);
    R.room = null; R.cw.classList.remove("room"); if (R.rinfo) R.rinfo.classList.remove("open");
    R.cur = f; R.cid = null; R.csig = "";
    R.cav.style.cssText = "width:50px;height:50px;border-radius:12px;" + (f.av ? 'background:#1d3f9a url("' + String(f.av).replace(/["\\\n]/g, "") + '") center/cover' : "");
    R.cname.textContent = f.name; R.ctitle.textContent = f.name; R.cst.innerHTML = '<use href="#ppm-s-' + f.st + '"/>';
    R.cstt.textContent = f.act || { on: "Online", aw: "Away", dn: "Do Not Disturb", of: "Offline" }[f.st];
    R.msgs.innerHTML = '<div class="date">Opening chat...</div>';
    this.msShow("cw"); this.msRenderList(true);
    const W = this.api.Webpack, S = this.msS(); let cid = null;
    try { cid = S.chan.getDMFromUserId(f.id); } catch (e) {}
    const go = c => {
      if (!c || R.cur !== f) return; R.cid = c;
      try { const F = W.getByKeys("fetchMessages"); if (F && !this.mcMsgs(c).length) F.fetchMessages({ channelId: c, limit: 40 }); } catch (e) {}
      this.msPaint(true); setTimeout(() => this.msPaint(true), 900); R.inp.focus();
    };
    if (cid) go(cid);
    else { try { Promise.resolve(W.getByKeys("ensurePrivateChannel").ensurePrivateChannel(f.id)).then(go, () => { R.msgs.innerHTML = '<div class="date">Could not open the chat</div>'; }); } catch (e) { R.msgs.innerHTML = '<div class="date">Could not open the chat</div>'; } }
  },
  // online members of the room's server (those Discord has loaded), ranked: hammer column, picture, name, status
  msMention() {
    const R = this._ms; if (!R || !R.inp) return; const inp = R.inp, pos = inp.selectionStart || 0, m = /(^|\s)@([^\s@]{0,32})$/.exec(inp.value.slice(0, pos));
    let P = R.mnp; if (!m) { if (P) P.remove(); return; }
    const W = this.api.Webpack, US = W.getStore("UserStore"), q = m[2].toLowerCase(), out = [], seen = new Set(), E = s => this.msEsc(s);
    const gid = R.room && R.room.cid === R.cid ? R.room.gid : null;
    const add = (id, nick) => { if (seen.has(id) || out.length >= 8) return; const u = US.getUser(id); if (!u) return; const n = nick || u.globalName || u.username; if (q && !(n.toLowerCase().includes(q) || u.username.toLowerCase().includes(q))) return; seen.add(id); let av = ""; try { av = u.getAvatarURL(gid, 32); } catch (x) {} out.push({ id, n, s: u.username, av }); };
    try {
      if (gid) {
        let pm = 0n; try { pm = this.msPerms(gid, R.cid); } catch (x) {}
        if (pm === -1n || (pm & 131072n)) for (const k of ["@everyone", "@here"]) if (k.slice(1).startsWith(q)) out.push({ id: k, n: k, s: "Notify everyone" });
        const GM = W.getStore("GuildMemberStore"); for (const id of (GM.getMemberIds(gid) || [])) { add(id, (GM.getMember(gid, id) || {}).nick); if (out.length >= 8) break; }
      } else if (R.cur) add(R.cur.id);
    } catch (x) {}
    if (!out.length) { if (P) P.remove(); return; }
    if (!P || !P.isConnected) {
      P = R.mnp = inp.ownerDocument.createElement("div"); P.className = "mnp"; const c = inp.closest(".comp"); c.style.position = "relative"; c.prepend(P);
      P.addEventListener("mousedown", e => { const r = e.target.closest("[data-id]"); if (!r) return; e.preventDefault(); const v = inp.value, p = inp.selectionStart || 0, id = r.dataset.id, b = v.slice(0, p).replace(/@[^\s@]*$/, id[0] === "@" ? id + " " : "<@" + id + "> "); inp.value = b + v.slice(p); inp.setSelectionRange(b.length, b.length); inp.focus(); P.remove(); });
    }
    P.innerHTML = '<style>.mnp{position:absolute;left:8px;right:8px;bottom:100%;margin-bottom:4px;background:#111522;border:1px solid #2b3550;border-radius:10px;padding:4px;z-index:9;box-shadow:0 6px 20px #0008}.mnp>div{display:flex;align-items:center;gap:8px;padding:5px 8px;border-radius:7px;cursor:pointer;color:#dfe6ff}.mnp>div.on,.mnp>div:hover{background:#26304a}.mnp img{width:22px;height:22px;border-radius:50%}.mnp small{opacity:.55;margin-left:auto}</style>' +
      out.map((o, j) => '<div data-id="' + E(o.id) + '"' + (j ? "" : ' class="on"') + ">" + (o.av ? '<img src="' + E(o.av) + '">' : "") + "<b>" + E(o.n) + "</b><small>" + E(o.s) + "</small></div>").join("");
  },
  msBar() {
    const R = this._ms; if (!R || !R.inp) return; const d = R.inp.ownerDocument; let b = d.getElementById("ppm-rbar");
    const x = R.edit || R.reply; if (!x) { if (b) b.remove(); return; }
    if (!b) { b = d.createElement("div"); b.id = "ppm-rbar"; b.className = "rbar"; R.inp.closest(".comp").before(b); b.onclick = e => { if (e.target.tagName === "I") { R.edit = R.reply = null; R.inp.value = ""; this.msBar(); } }; }
    b.innerHTML = "<b>" + (R.edit ? "✏️ Editing message" : "↪ Replying to " + this.msEsc(x.name)) + "</b><i title='Cancel (Esc)'>✕</i>";
  },
  fwCloseChat() { try { const fns = this._fwFns; if (fns && fns.close) fns.close(this.fwK().chat); } catch (er) {} },
  // ---- friend online alert: a short sound (and optionally a Windows notification) when a friend comes online ----
  fwBeep(vol) {
    // the MSN "contact online" sound (embedded at the bottom: fwSoundUri)
    try {
      const a = new Audio(this.fwSoundUri());
      a.volume = Math.min(1, Math.max(0, (vol == null ? this.settings.fwAlertVol : vol) / 100));
      const p = a.play(); if (p && p.catch) p.catch(() => {});
    } catch (er) {}
  },
  fwWatchStart() {
    clearInterval(this._fwWT);
    this._fwT0 = Date.now(); this._fwSeen = null;
    this._fwWT = setInterval(() => this.fwWatchTick(), 3000);
  },
  fwWatchStop() { clearInterval(this._fwWT); this._fwWT = 0; this._fwSeen = null; },
  fwWatchTick() {
    try {
      if (!this.settings.fwAlert || !this._ms || !this.fwIsOpen(this.fwK().list)) { this._fwSeen = null; return; }
      const S = this.fwStores(); if (!S) return;
      const now = new Set();
      for (const id of S.rel.getFriendIDs()) { const r = S.pres.getStatus(id); if (r === "online" || r === "idle" || r === "dnd") now.add(String(id)); }
      // the first seconds after start (and after turning the alert on) only learn who is online: Discord loads presences little by little
      if (!this._fwSeen || Date.now() - (this._fwT0 || 0) < 20000) { this._fwSeen = now; return; }
      const came = []; for (const id of now) if (!this._fwSeen.has(id)) came.push(id);
      this._fwSeen = now;
      if (!came.length) return;
      const meU = S.user.getCurrentUser();
      this.fwBeep();
      if (meU && S.pres.getStatus(meU.id) === "dnd") return;
      // Windows notification (bottom right, beside the taskbar clock): friend's picture, name and status; shows while Discord is minimized too
      const ST = { online: "🟢 Online", idle: "🌙 Away", dnd: "⛔ Do Not Disturb" };
      came.slice(0, 3).forEach(id => {
        try {
          const u = S.user.getUser(id), n = new Notification(this.fwNameOf(S, id), { body: (ST[S.pres.getStatus(id)] || ST.online) + "  ·  Plugin Plus", silent: true, tag: "pluginplus-friend-" + id, icon: u ? this.msAv(u) : this.fwLogoUri() });
          n.onclick = () => { try { this.frOpenDm(id); } catch (er) {} };
          setTimeout(() => { try { n.close(); } catch (er) {} }, 8000);
        } catch (er) {}
      });
    } catch (er) {}
  },
  // box beside the card's clock: picture, name and status of each friend who came online (6 s)
  fwClockToast(ids, S) {
    try {
      if (!ids.length) return;
      // beside the card clock; without the card (DMs / friends page) at the top right of Discord
      const c = document.querySelector(".mp-clockbox"), cr = c && c.getBoundingClientRect();
      const r = cr && cr.width ? cr : { left: innerWidth - 8, right: innerWidth - 8, top: 56 };
      const old = document.getElementById("ppm-ctoast"); if (old) old.remove();
      const ST = { online: ["Online", "#3ddc4b"], idle: ["Away", "#ffb21e"], dnd: ["Do Not Disturb", "#f23b3b"] };
      const t = document.createElement("div"); t.id = "ppm-ctoast";
      for (const id of ids) {
        const u = S.user.getUser(id), st = ST[S.pres.getStatus(id)] || ST.online, row = document.createElement("div");
        row.style.cssText = "display:flex;align-items:center;gap:8px;padding:3px 0";
        const im = document.createElement("img"); im.src = u ? this.msAv(u) : "https://cdn.discordapp.com/embed/avatars/0.png";
        im.style.cssText = "width:30px;height:30px;border-radius:6px;object-fit:cover;flex:none;border:2px solid " + st[1];
        const tx = document.createElement("div"); tx.style.cssText = "min-width:0;line-height:1.25";
        const nm = document.createElement("div"); nm.textContent = this.fwNameOf(S, id); nm.style.cssText = "font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
        const sl = document.createElement("div"); sl.textContent = "● " + st[0]; sl.style.cssText = "font-size:11px;color:" + st[1];
        tx.append(nm, sl); row.append(im, tx); t.appendChild(row);
      }
      const right = r.left > 230, left = right ? r.left - 8 : r.right + 8;
      t.style.cssText = "position:fixed;z-index:100003;top:" + Math.round(r.top) + "px;left:" + Math.round(left) + "px;" + (right ? "transform:translateX(-100%);" : "") + "min-width:150px;max-width:230px;padding:6px 10px;border-radius:10px;background:linear-gradient(180deg,#101c52f2,#0a1236f2);color:#fff;font:12px var(--font-primary,sans-serif);border:1px solid #5aa8ff88;box-shadow:0 0 12px #8b3dff77;pointer-events:none;transition:opacity .4s";
      document.body.appendChild(t);
      setTimeout(() => { t.style.opacity = "0"; setTimeout(() => t.remove(), 450); }, 6000);
    } catch (e) {}
  },
};
