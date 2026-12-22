/**
 * @name PluginPlus.AutoStatus
 * @author Plugin Plus
 * @version 1.0.0
 * @description Change your Discord status and/or custom status sentence now or after a delay.
 * @changelog 0.4.19 Status line beside the toggle; emoji eye. 0.4.18 Removed the unreachable "<1 min" red line. 0.4.17 Inactivity status line (Watching / Idle since). 0.4.16 Countdown beside current status; no spinner/dropdown arrows in inputs. 0.4.15 Countdown line "Changing to X in mm:ss" while a change is scheduled. 0.4.14 INACTIVITY heading bigger. 0.4.13 CHANGE TO bigger, Custom Status label smaller. 0.4.12 Bigger heading. 0.4.11 Removed "your" from heading. 0.4.10 Input columns exactly aligned. 0.4.9 All rows aligned to same left edge and columns. 0.4.8 Inactivity card with toggle. 0.4.7 Visible input borders. 0.4.6 Layout polish. 0.4.5 Inactivity inputs under option. 0.4.4 Current heading. 0.4.3 Custom Status wording. 0.4.2 Inactivity wording. 0.4.1 Away section wording. 0.4.0 Auto Idle section: online + no activity for X (user-set) -> Idle, back to Online on activity.
 * @changelog 0.4.32 Emoji picker, Apply/Applied/Cancel button, idle-when-away, inline note beside Apply.
 * @changelog 0.3.1 Time = Hours + Minutes boxes (seconds removed).
 * @changelog 0.3.0 Redesign: shows current status/sentence, "Change to X after N", default = opposite status; Repeat removed.
 * @changelog 0.2.0 Repeat mode (removed in 0.3.0).
 * @changelog 0.1.0 first simple version: one dialog, Apply now / after N sec-min-hours.
 */
module.exports = class AutoStatus {
  constructor() { this.timer = null; this.prev = null; this.last = 0; }
  start() { this.U = BdApi.Webpack.getModule(m => m && m.updateAsync && m.ProtoClass && /PreloadedUserSettings/.test(m.ProtoClass.typeName), { searchExports: true }); this.S = BdApi.Webpack.getStore("UserSettingsProtoStore"); }
  stop() { this.cancel(); this.autoOff(); }
  autoOn(ms) {
    this.autoOff(); this.aMs = ms; this.act = Date.now(); this.byUs = false;
    this.onAct = () => { this.act = Date.now(); if (this.byUs) { this.byUs = false; this.apply({ mode: "status", status: "online" }); } };
    this.evs = ["mousemove", "mousedown", "keydown", "wheel", "touchstart"]; this.evs.forEach(e => window.addEventListener(e, this.onAct, true));
    this.poll = setInterval(() => {
      if (this.byUs) return;
      const c = this.S && this.S.settings && this.S.settings.status, st = c && c.status && c.status.value;
      if (st === "online" && Date.now() - this.act >= this.aMs) { this.byUs = true; this.apply({ mode: "status", status: "idle" }); }
    }, 5000);
  }
  autoOff() { if (this.poll) clearInterval(this.poll); this.poll = null; if (this.onAct) this.evs.forEach(e => window.removeEventListener(e, this.onAct, true)); this.onAct = null; this.byUs = false; }
  cancel() { if (this.timer) clearTimeout(this.timer); this.timer = null; this.due = null; }
  toast(m, t) { if (this.note && this.note.isConnected && t !== "error") { this.note.textContent = m; clearTimeout(this.noteT); this.noteT = setTimeout(() => { if (this.note) this.note.textContent = ""; }, 4000); return; } BdApi.UI.showToast("AutoStatus: " + m, { type: t || "info" }); }
  async apply(o) {
    if (!this.U || !this.S) return this.toast("Discord status function not found. Stopped.", "error");
    if (Date.now() - this.last < 2000) return this.toast("Too fast, wait 2 seconds.", "warning");
    const cur = this.S.settings && this.S.settings.status;
    const curSt = cur && cur.status && cur.status.value, curTx = cur && cur.customStatus && cur.customStatus.text || "", curEm = cur && cur.customStatus && cur.customStatus.emojiName || "";
    const useSt = o.mode !== "text", useTx = o.mode !== "status";
    const wantSt = useSt ? o.status : curSt;
    if (wantSt === curSt && (!useTx || o.text === curTx && (o.emoji || "") === curEm)) return this.toast("Already set, nothing to change.");
    this.last = Date.now();
    try {
      await this.U.updateAsync("status", s => {
        if (useSt) { s.status = s.status || {}; s.status.value = o.status; }
        if (useTx) s.customStatus = o.text ? { text: o.text, emojiName: o.emoji || "", emojiId: "0", expiresAtMs: "0" } : undefined;
      }, 0);
      this.toast("Done.", "success");
    } catch (e) { this.cancel(); this.toast("Discord refused the change. Stopped.", "error"); }
  }
  schedule(o, ms) {
    this.cancel();
    if (ms <= 0) return this.apply(o);
    this.due = { t: Date.now() + ms, o };
    this.timer = setTimeout(() => { this.timer = null; this.due = null; this.apply(o); }, ms);
    this.toast("Will change in " + Math.round(ms / 1000) + "s.");
  }
  getSettingsPanel() {
    const d = document.createElement("div");
    d.style.cssText = "display:flex;flex-direction:column;gap:8px;color:var(--header-primary);font-size:14px;padding:2px 6px";
    const row = (label, el) => { const r = document.createElement("label"); r.style.cssText = "display:flex;align-items:center;gap:10px"; const s = document.createElement("span"); s.textContent = label; s.style.cssText = "width:110px;flex-shrink:0;white-space:nowrap;color:var(--header-secondary);font-weight:600"; r.append(s, el); d.append(r); return r; };
    const sty = document.createElement("style"); sty.textContent = "input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}input[type=number]{-moz-appearance:textfield}"; d.append(sty);
    const css = "-webkit-appearance:none;appearance:none;background:rgba(255,255,255,.07);color:var(--text-normal);border:1px solid rgba(255,255,255,.28);outline:none;border-radius:4px;padding:6px 8px;";
    const sel = (opts) => { const s = document.createElement("select"); s.style.cssText = css; opts.forEach(([v, t]) => { const o = document.createElement("option"); o.value = v; o.textContent = t; s.append(o); }); return s; };
    const status = sel([["online", "Online"], ["idle", "Idle"], ["dnd", "Do Not Disturb"], ["invisible", "Invisible"]]);
    const text = document.createElement("input"); text.placeholder = "Custom Status"; text.maxLength = 128; text.style.cssText = css + "width:100%;box-sizing:border-box;padding-right:40px";
    let emo = "";
    const tw = document.createElement("span"); tw.style.cssText = "position:relative;flex:1;display:block";
    const eb = document.createElement("button"); eb.type = "button"; eb.textContent = "\uD83D\uDE42"; eb.style.cssText = "position:absolute;right:-4px;top:50%;transform:translateY(-50%);background:none;border:none;cursor:pointer;font-size:18px;padding:2px 6px;color:var(--text-normal)";
    const pk = document.createElement("div"); pk.style.cssText = "display:none;position:absolute;right:0;top:100%;margin-top:4px;z-index:5;background:var(--background-floating,#111214);border:1px solid rgba(255,255,255,.2);border-radius:6px;padding:6px;grid-template-columns:repeat(6,1fr);gap:0;max-height:120px;overflow-y:auto;width:216px;scrollbar-width:none";
    (() => { const cv = document.createElement("canvas").getContext("2d"), bad = cv.measureText("\u{10FFFF}").width, out = ["\u2716"]; [[0x1F600,0x1F64F],[0x1F900,0x1F9FF],[0x1F300,0x1F5FF],[0x1F680,0x1F6FF],[0x1FA70,0x1FAFF],[0x2600,0x27BF]].forEach(r => { for (let c = r[0]; c <= r[1]; c++) { const ch = String.fromCodePoint(c); if (cv.measureText(ch).width !== bad && cv.measureText(ch).width > 0) out.push(ch); } }); return out; })().forEach(e => { const b = document.createElement("button"); b.type = "button"; b.textContent = e; b.style.cssText = "background:none;border:none;cursor:pointer;font-size:16px;padding:2px;border-radius:4px;color:var(--text-normal)"; b.onclick = (ev) => { ev.preventDefault(); emo = e === "\u2716" ? "" : e; eb.textContent = emo || "\uD83D\uDE42"; pk.style.display = "none"; }; pk.append(b); });
    eb.onclick = (ev) => { ev.preventDefault(); pk.style.display = pk.style.display === "none" ? "grid" : "none"; };
    tw.append(text, eb, pk); document.addEventListener("mousedown", (ev) => { if (pk.style.display !== "none" && !pk.contains(ev.target) && ev.target !== eb) pk.style.display = "none"; }, true);
    const nin = (v, mx) => { const n = document.createElement("input"); n.type = "number"; n.min = 0; n.max = mx; n.value = v; n.style.cssText = css + "width:56px;box-sizing:border-box;text-align:center;font-size:14px"; return n; };
    const hrs = nin(0, 99), mins = nin(10, 59);
    const lb = (t) => { const s = document.createElement("span"); s.textContent = t; s.style.cssText = "color:var(--header-secondary);margin:0 10px 0 6px"; return s; };
    const wrap = document.createElement("span"); wrap.style.cssText = "display:flex;align-items:center"; wrap.append(hrs, lb("hours"), mins, lb("min"));
    const warn = document.createElement("div"); warn.style.cssText = "font-size:12px;min-height:14px";
    const NM = { online: "Online", idle: "Idle", dnd: "Do Not Disturb", invisible: "Invisible" }, CL = { online: "#23a55a", idle: "#f0b232", dnd: "#f23f43", invisible: "#80848e" };
    const st = this.S && this.S.settings && this.S.settings.status, curSt = st && st.status && st.status.value || "online", curTx = st && st.customStatus && st.customStatus.text || "", curEm0 = st && st.customStatus && st.customStatus.emojiName || "";
    const cur = document.createElement("div"); cur.style.cssText = "padding:0;display:flex;flex-direction:column;gap:4px";
    const c1 = document.createElement("div"); c1.innerHTML = '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:8px;background:' + CL[curSt] + '"></span><b>' + (NM[curSt] || curSt) + "</b>";
    const c2 = document.createElement("div"); c2.style.cssText = "color:var(--text-muted);font-size:13px"; c2.textContent = curTx ? "\u201C" + curTx + "\u201D" : "No Custom Status";
    const h = document.createElement("div"); h.textContent = "Current status now"; h.style.cssText = "font-size:16px;font-weight:700;color:var(--header-secondary)";
    const c3 = document.createElement("div"); c3.style.cssText = "color:#f0b232;font-size:13px;font-weight:600;display:none";
    const tick = () => {
      if (!d.isConnected && d.__seen) { clearInterval(iv); return; }
      if (d.isConnected) d.__seen = true;
      const u = this.due;
      if (!u) { c3.style.display = "none"; return; }
      const s = Math.max(0, Math.round((u.t - Date.now()) / 1000)), p = (n) => String(n).padStart(2, "0");
      const tm = s >= 3600 ? Math.floor(s / 3600) + ":" + p(Math.floor(s % 3600 / 60)) + ":" + p(s % 60) : p(Math.floor(s / 60)) + ":" + p(s % 60);
      const o = u.o, parts = [];
      if (o.status) parts.push(NM[o.status] || o.status);
      if (o.mode === "both" && o.text) parts.push("\u201C" + o.text + "\u201D");
      c3.textContent = "\u23F3 Changing to " + (parts.join(" \u00B7 ") || "status") + " in " + tm;
      c3.style.display = "";
    };
    const iv = setInterval(tick, 1000); tick();
    c1.style.cssText = "display:flex;align-items:center"; c3.style.marginLeft = "28px"; c1.append(c3);
    cur.append(h, c1, c2); d.append(cur);
    status.value = curSt === "online" ? "idle" : "online"; text.value = curTx; emo = curEm0; eb.textContent = emo || "\uD83D\uDE42";
    const hh = document.createElement("div"); hh.textContent = "CHANGE TO"; hh.style.cssText = "font-size:16px;font-weight:700;color:var(--header-secondary);margin-top:8px"; d.append(hh);
    row("Status", status); row("Custom Status", tw).firstChild.style.fontSize = "13px"; row("After", wrap); d.append(warn);
    const ms = () => ((+hrs.value || 0) * 60 + (+mins.value || 0)) * 60000;
    const upd = () => {
      const m = ms() === 0 ? 99999999 : ms();
      if (m < 60000) { warn.textContent = "Warning: under 1 minute may look like automated behavior or hit rate limits."; warn.style.color = "#ed4245"; }
      else if (m < 300000) { warn.textContent = "Caution: very frequent changes (1-5 min)."; warn.style.color = "#faa61a"; }
      else warn.textContent = "";
    };
    [hrs, mins].forEach(e => e.addEventListener("input", upd)); upd();
    const ah = document.createElement("div"); ah.textContent = "INACTIVITY"; ah.style.cssText = "font-size:16px;font-weight:700;color:var(--header-secondary);margin-top:2px"; d.append(ah);
    const aOn = { checked: !!this.poll };
    const aH = nin(0, 99), aM = nin(30, 59); if (this.aMs) { aH.value = Math.floor(this.aMs / 3600000); aM.value = Math.floor(this.aMs / 60000) % 60; }
    const aw = document.createElement("div"); aw.style.cssText = "padding:0;display:flex;flex-direction:column;gap:10px;white-space:nowrap";
    const aTop = document.createElement("div"); aTop.style.cssText = "display:flex;align-items:center;justify-content:space-between";
    const aT = document.createElement("span"); aT.textContent = "Set Idle when I\u2019m away"; aT.style.cssText = "flex:none;white-space:nowrap;font-weight:600";
    const sw = document.createElement("div"), kn = document.createElement("div"); sw.style.cssText = "width:40px;height:22px;border-radius:11px;position:relative;cursor:pointer;transition:background .15s"; kn.style.cssText = "position:absolute;top:3px;width:16px;height:16px;border-radius:50%;background:#fff;transition:left .15s"; sw.append(kn);
    const aRow = document.createElement("div"); aRow.style.cssText = "display:flex;align-items:center;transition:opacity .15s"; const af = document.createElement("span"); af.textContent = "After"; af.style.cssText = "color:var(--header-secondary);width:120px;flex-shrink:0"; aRow.append(af, aH, lb("hours"), aM, lb("min"));
    const aPaint = () => { sw.style.background = aOn.checked ? "#23a55a" : "#80848e"; kn.style.left = aOn.checked ? "21px" : "3px"; aRow.style.opacity = aOn.checked ? "1" : ".45"; };
    const aL = document.createElement("div"); aL.style.cssText = "font-size:13px;font-weight:600;margin-left:120px;text-align:left;white-space:normal;min-height:36px;color:#faa61a";
    aTop.append(aT, sw); aw.append(aTop, aRow, aL); aPaint();
    d.append(aw);    const aMs = () => Math.max(60000, ((+aH.value || 0) * 60 + (+aM.value || 0)) * 60000);
    const aLine = () => {
      if (!aOn.checked) { aL.textContent = ""; return; }
      if (this.byUs) { const t = new Date(this.act + this.aMs); aL.textContent = "\uD83D\uDCA4 Idle since " + String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0") + ", back to Online when you return"; return; }
      const m = aMs(), mn = Math.round(m / 60000), tx = mn >= 60 ? Math.floor(mn / 60) + " h" + (mn % 60 ? " " + mn % 60 + " min" : "") : mn + " min";
      if (m <= 300000) { aL.style.color = "#faa61a"; aL.textContent = "\uD83D\uDFE1 Watching: Idle after " + tx + ". Very short, may trigger often"; }
      else { aL.textContent = "\uD83D\uDC41\uFE0F Watching: Idle after "; const sp = document.createElement("span"); sp.textContent = tx; aL.append(sp); }
    };
    const aIv = setInterval(() => { if (d.isConnected) d.__seen = 1; else if (d.__seen) return clearInterval(aIv); aLine(); }, 2000); aLine();
    const aUpd = () => { if (aOn.checked) this.autoOn(aMs()); else this.autoOff(); aLine(); };
    sw.onclick = () => { aOn.checked = !aOn.checked; aPaint(); aUpd(); this.toast(aOn.checked ? "Away mode on." : "Away mode off."); };
    [aH, aM].forEach(e => e.addEventListener("input", () => { if (aOn.checked) aUpd(); }));
    const bar = document.createElement("div"); bar.style.cssText = "display:flex;align-items:center;gap:28px;margin-top:2px";
    const btn = (t, bg, f) => { const b = document.createElement("button"); b.textContent = t; b.style.cssText = "border:0;border-radius:4px;padding:8px 16px;color:#fff;cursor:pointer;background:" + bg; b.onclick = f; return b; };
    const BLUE = "var(--brand-experiment,#5865f2)", GREEN = "#3ba55d", GREY = "#faa61a";
    let running = false, apBtn;
    const setBtn = (t, c) => { apBtn.textContent = t; apBtn.style.background = c; };
    apBtn = btn("Apply", BLUE, () => {
      if (running) { this.cancel(); running = false; setBtn("Apply", BLUE); this.toast("Stopped."); return; }
      const t = text.value.trim(); const o = { mode: t === curTx && emo === curEm0 ? "status" : "both", status: status.value, text: t, emoji: emo };
      this.schedule(o, ms()); running = true; setBtn("Applied", GREEN);
      setTimeout(() => { if (running) setBtn("Cancel", GREY); }, 1500);
      const chk = setInterval(() => { if (!running || !d.isConnected) return clearInterval(chk); if (!this.timer) { running = false; setBtn("Apply", BLUE); clearInterval(chk); } }, 1000);
    });
    this.note = document.createElement("span"); this.note.style.cssText = "font-size:13px;font-weight:600;color:#faa61a"; bar.append(apBtn, this.note);
    d.append(bar);
    return d;
  }
};
