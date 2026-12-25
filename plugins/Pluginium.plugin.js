/**
 * @name Pluginium
 * @author EgyCobra
 * @version 1.0.0
 * @description Live member card with clock, weather and counters. The main plugin of the suite.
 */

/*
 * CONTENTS (search for "// 1." ... "// 17." inside the class):
 *   1. LIFECYCLE (constructor, start, stop, teardown)
 *   2. SETTINGS STORAGE, MY DEFAULTS, CONFIG FOLDERS
 *   3. CONSENT NOTICE (first start)
 *   4. CSS: theme, card look, glass, shine, shapes
 *   5. CARD LOOKS (Classic / Blue HUD)
 *   6. CARD HEADER: stats, clock, weather, build and update
 *   7. BACKGROUND MEDIA: picture / video / GIF, power saving, intro
 *   8. STARTUP SOUND
 *   9. PICTURES: your own pictures as frames and counter icons (chosen with the pencil)
 *   10. MOUSE EDITING MODE (drag / resize on the card, undo / redo)
 *   11. BUTTONS BUBBLE (dock), RADIO and AZKAR
 *   12. FRIENDS LIST and MINI CHAT
 *   13. SIDE BUBBLE: alerts for messages, friends and servers
 *   14. SYSTEM MONITOR (LibreHardwareMonitor)
 *   15. THEMES TAB (downloads)
 *   16. SETTINGS WINDOW: controls and tabs
 *   17. EMBEDDED ARTWORK (base64 pictures, keep at the bottom)
 *
 * Uses internal Discord stores (ChannelMemberStore, GuildMemberCountStore): unstable API, may break after updates;
 * every part is wrapped in try/catch so a failure never breaks the UI. Everything is stored locally only.
 * Weather: the only network use (api.open-meteo.com, geocoding-api.open-meteo.com, ipwho.is when no city is set).
 * Turn it off in Clock & Weather -> Temperature if you do not want any network request.
 */

module.exports = class Pluginium {

  // ==========================================================================
  // 1. LIFECYCLE (constructor, start, stop, teardown)
  // ==========================================================================

  constructor(meta) {
    this.meta = meta;
    this.api = new BdApi("Pluginium");
    // own settings file: <user folder>/Pluginium/Config/Pluginium.config.json (falls back to BetterDiscord's storage if that folder is not writable)
    this.store = {
      _d: null, _ok: true,
      _file: () => { const path = require("path"); return path.join(this.cfgDir(), "Pluginium.config.json"); },
      _read: () => {
        if (this.store._d) return;
        const fs = require("fs");
        let file;
        try { file = this.store._file(); } catch (e) { this.store._ok = false; this.store._d = {}; return; }
        try {
          this.store._d = JSON.parse(fs.readFileSync(file, "utf8")) || {};
        } catch (e) {
          if (e && e.code !== "ENOENT") { try { fs.renameSync(file, file + ".broken"); } catch (e2) {} }
          this.store._d = {};
        }
      },
      _write: () => {
        try {
          const fs = require("fs"), file = this.store._file(), dir = require("path").dirname(file);
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(file + ".tmp", JSON.stringify(this.store._d), "utf8");
          fs.renameSync(file + ".tmp", file);
          return true;
        } catch (e) { console.error("Pluginium: cannot write the settings file", e); return false; }
      },
      load: k => {
        this.store._read();
        if (!this.store._ok) return this.api.Data.load(k);
        const v = this.store._d[k];
        return v == null ? null : JSON.parse(JSON.stringify(v));
      },
      save: (k, v) => {
        this.store._read();
        if (this.store._ok) {
          this.store._d[k] = JSON.parse(JSON.stringify(v));
          if (this.store._write()) return;
        }
        this.api.Data.save(k, v);
      }
    };

    // [key, label, default]
    this.FIELDS = [
      ["bg1", "Chat background", "#0b1224"],
      ["bg2", "Channels & members panel", "#0e172c"],
      ["bg3", "Server list & title bar", "#0a1020"],
      ["float", "Popups & menus", "#111c38"],
      ["sel", "Selected item", "#26396b"],
      ["hover", "Hover highlight", "#1a2850"],
      ["input", "Message box", "#17234a"],
      ["text", "Main text", "#e8ecf8"],
      ["muted", "Muted text", "#8b97b8"],
      ["accent", "Accent / buttons", "#3b6cf4"],
      ["uiFr", "Frame color", "#2f9bff"],
      ["hg1", "Member card - background start", "#060b17"],
      ["hg2", "Member card - background end", "#0e1a36"],
      ["border", "Member card - outer border", "#3a8dff"],
      ["frame", "Server icon frame", "#2f9bff"],
      ["nameC", "Server name text", "#8fd0ff"],
      ["chanC", "Channel name text", "#8fd0ff"],
      ["clockC", "Clock box", "#2f9bff"],
      ["memberC", "Members box", "#3a8dff"],
      ["online", "Online color", "#23d160"],
      ["offline", "Offline color", "#ff4040"],
      ["labC", "Labels", "#e8ecf8"]
    ];
    this.DEFAULT_COLORS = Object.fromEntries(this.FIELDS.map(([k, , d]) => [k, d]));
    // the settings window has its own colors, whatever the theme is: Blue (the plugin's look), Dark or White
    this.DLG_PAL = {
      blue: { float: "#111c38", bg3: "#0a1020", input: "#17234a", text: "#e8ecf8", muted: "#8b97b8", hover: "#1a2850", sel: "#26396b", accent: "#3b6cf4" },
      dark: { float: "#1e2128", bg3: "#16181d", input: "#12141a", text: "#e8eaf0", muted: "#9aa1b3", hover: "#2a2e38", sel: "#363c4c", accent: "#3b6cf4", line: "#3a4050", panel: "#181b21", track: "#0e1015", head: "#aeb8cf" },
      light: { float: "#ffffff", bg3: "#eceff4", input: "#f3f4f7", text: "#1c1f26", muted: "#5d6575", hover: "#e3e6ed", sel: "#cfd8f5", accent: "#2f62e8", line: "#c5ccd9", panel: "#f6f7fa", track: "#d9dee8", head: "#3a4760" }
    };
    this.MIN_W = 240;
    this.MAX_W = 640;
    this.DEFAULT_W = 340;
    // sizes in px (width 0 = automatic)
    this.DEFAULT_SIZES = { cardH: 144, iconW: 56, iconH: 56, nameS: 17, gearS: 18, clockW: 100, clockH: 56,
      timeS: 22, apS: 11, dateS: 11, tempS: 12,
      memW: 0, memH: 58, onW: 0, onH: 58, offW: 0, offH: 58,
      lineW: 1.5, analogS: 34, memLabS: 11, onLabS: 11, offLabS: 11, memLabX: 0, onLabX: 0, offLabX: 0, memLabY: 0, onLabY: 0, offLabY: 0,
      memIcoS: 20, onIcoS: 20, offIcoS: 20, memNumS: 19, onNumS: 19, offNumS: 19, chanS: 11, chanX: 0, chanY: 0, chanW: 0, chanH: 0, towerX: 0, towerY: 0, towerW: 14, towerH: 14, meX: 0, meY: 0, meW: 36, meH: 36, bgZ: 100, bgX: 0, bgY: 0, iconX: 0, iconY: 0, nameX: 0, nameY: 0, clockX: 0, clockY: 0, memX: 0, memY: 0, onX: 0, onY: 0, offX: 0, offY: 0,
      nameW: 0, nameH: 0, nameBX: 0, nameBY: 0, iconP: 94,
      cardCut: 14,
      memNumX: 0, memNumY: 0, onNumX: 0, onNumY: 0, offNumX: 0, offNumY: 0,
      memIcoX: 0, memIcoY: 0, onIcoX: 0, onIcoY: 0, offIcoX: 0, offIcoY: 0,
      timeX: 0, timeY: 0, dateX: 0, dateY: 0, tempX: 0, tempY: 0, anX: 0, anY: 0, iconPX: 0, iconPY: 0, chanTX: 0, chanTY: 0,
      apX: 0, apY: 0, memFree: 0, onFree: 0, offFree: 0 }; // Free 1 = this group was sized by hand: its texts are not auto-shrunk

    // Look that shows every feature of the card. Used for fresh installs.
    this.SHOWCASE = {
      showHeader: true, showClock: true, clock24: false, blinkColon: true, clockStyle: "digital", monoClock: true, showDate: true,
      showTemp: true, showMe: true, tempUnit: "c", tempAutoLoc: false,
      showChannel: true, frameChan: true, gearPos: "tr", btnDock: "br", radioShape: "tower", autoFit: false,
      fixedW: 340, fixedH: 0,
      frameName: true, fillName: true,
      frameCard: true, fillCard: true, frameIcon: true, frameClock: true, frameTotal: true, frameOnline: true, frameOffline: true,
      showIcon: true, showName: true, showTotal: true, showOnline: true, showOffline: true,
      fillIcon: true, fillClock: true, fillTotal: true, fillOnline: true, fillOffline: true, fillChan: true,
      shape: "round", cardShape: "round", sideT: true, sideR: true, sideB: true, sideL: true,
      glassCard: true, glassIconShape: "squircle", glassFill: 22, glassGlow: 60,
      icons3d: true, textShadow: true,
      fxGlow: true, fxShine: true, fxIn: true, fxSpeed: 5, fxPower: 60,
      bgBlur: 0, bgMode: "each", bgOnSrv: true, bgOnChan: true, bgOnChat: true, bgOnList: true,
      bgIntro: true, bgIntroSec: 5, bgMaxSec: 30, startSoundOn: true, startSoundVol: 60, bgMuteStart: "muted", bgVolume: 60,
      lookPreset: "none", bubShape: "square", gearOpens: "menu", bubTheme: false, sdOpacity: 100, dkOpacity: 100, dkSize: 100, dkX: 0, dkY: 0, sdX: 0, sdY: 0, bubbleLock: false, fwTop: true, fwCollOnline: false, fwCollAway: false, fwCollDnd: false, fwCollOff: false, fwAlert: true, fwAlertNote: false, fwAlertVol: 60, msAutoMs: false, msAutoIrc: false, msAutoRooms: false, msAutoMin: false, sndJoinOn: true, sndJoinSv: true, sndKick: true, sndMention: true, sndDm: true, sndIrcJoinOn: true, sndIrcJoinSv: true, sndIrcKick: true, sndIrcMention: true, sndIrcDm: true, sndRoomJoin: true, sndChatVol: 80, msBubOn: true, ircShowJoin: true, ircShowMode: true, ircShowBots: true, ircQuiet: false, bubLay: "auto", dkAutoDir: "", sdAutoLay: "", monPort: 8085, monMode: "both", bubShadow: true, bubShadowCut: 0, sdShCol: "theme", sdShHex: "#2f7bff", sdShOp: 25, sdShShape: "sun", sdShSize: 100, sdShOut: 45, sdShMove: "slow", dkShMove: "slow", dkShCol: "theme", dkShHex: "#2f7bff", dkShOp: 25, dkShShape: "sun", dkShSize: 100, dkShOut: 45
    };
    this.BOOLS = Object.keys(this.SHOWCASE).filter(k => typeof this.SHOWCASE[k] === "boolean");

    const P = (bg1, bg2, bg3, float, sel, hover, input, text, muted, accent, hg1, hg2, extra = {}) =>
      ({ ...this.DEFAULT_COLORS, bg1, bg2, bg3, float, sel, hover, input, text, muted, accent, hg1, hg2, ...extra });
    this.PRESETS = {
      "Navy": { ...this.DEFAULT_COLORS },
      "Black": P("#000000", "#050505", "#000000", "#0d0d0d", "#2a2a2a", "#1a1a1a", "#111111", "#f2f2f2", "#9a9a9a", "#ffffff", "#000000", "#141414",
        { border: "#3a3a3a", frame: "#5a5a5a", nameC: "#ffffff", clockC: "#d0d0d0", memberC: "#d0d0d0" }),
      "Midnight": P("#121b3a", "#0e1630", "#0a1024", "#19244a", "#2b3c78", "#212e5e", "#19244a", "#e8ecfa", "#8d99bf", "#5865f2", "#0a1230", "#1a2a64"),
      "Purple": P("#2a1a4d", "#221440", "#180d30", "#33205e", "#5a3a9a", "#44297a", "#2f1d58", "#f0eaff", "#aa9bd0", "#9b6bff", "#1a0d36", "#3a1c78"),
      "Forest": P("#14382b", "#102d22", "#0b2218", "#1a4333", "#2f6b55", "#245241", "#1b4636", "#e8f6ee", "#9cc2b1", "#2ecc71", "#0a2a1f", "#175a45"),
      "Pharaoh": P("#0d0b08", "#14100a", "#090704", "#1c150c", "#5a4318", "#3a2c12", "#1f180e", "#f6ecd6", "#b9a67a", "#d9a21b", "#0a0805", "#2a1e0a",
        { border: "#d9a21b", frame: "#f0b429", nameC: "#ffd35a", clockC: "#e0a82e", memberC: "#e0a82e" }),
      "Cyber Teal": P("#081b1f", "#0a2a30", "#05141a", "#0e3840", "#1b6670", "#14505a", "#0e3138", "#e6fbfc", "#8fbfc4", "#14c8d8", "#04121a", "#0a3a46",
        { border: "#19d3e6", frame: "#19d3e6", nameC: "#7df3ff", clockC: "#19d3e6", memberC: "#19b6ff" }),
      "Rose Neon": P("#1a0f1f", "#22132b", "#12081a", "#2e1a3c", "#6b2f7a", "#4c2358", "#2a1636", "#fdeefa", "#c79bc4", "#ff4fa3", "#150a1e", "#3b1458",
        { border: "#ff4fa3", frame: "#ff8a3d", nameC: "#ffb86b", clockC: "#ff4fa3", memberC: "#b05cff" }),
      "Digital": P("#030a06", "#05140b", "#020703", "#0a2214", "#145a30", "#0e4024", "#08190f", "#d8ffe6", "#6fbf8c", "#00ff66", "#010503", "#052a14",
        { border: "#00ff66", frame: "#00ff66", nameC: "#7dffb0", chanC: "#00e0ff", clockC: "#00ff66", memberC: "#00e0ff", online: "#00ff66", offline: "#ff3355" }),
      "Pluginium Theme": P("#120004", "#170005", "#000000", "#170d16", "#5a1020", "#3a0b15", "#1a0a12", "#d3d3d3", "#9a8a90", "#ff003c", "#0a0003", "#2a0710",
        { border: "#ff003c", frame: "#ff003c", nameC: "#f3e600", chanC: "#72eaf8", clockC: "#72eaf8", memberC: "#72eaf8", online: "#47d58b", offline: "#ff003c" }),
      "Crimson": P("#3a1a22", "#2f141b", "#230d13", "#45202a", "#7a2c3e", "#5a2230", "#46202a", "#f9ecef", "#c49ba4", "#e5484d", "#2a0d14", "#6a1c2c")
    };
    for (const k in this.PRESETS) this.PRESETS[k].labC = this.PRESETS[k].text;
    // slider maximums are widened to these so every size can grow much further (a number box allows any value up to 999)
    this.WIDE = { cardCut: 60, lineW: 10 };
    this.SHAPES = [["oct", "Cut corners"], ["rect", "Rectangle"], ["round", "Rounded"]];
    this.mods = new Map();
    this.TABS = [[null, "Main"], ["general", "General"], ["updates", "Updates"], ["messenger", "Chat"], [null, "Card"], ["card", "Appearance"], ["clock", "Clock & Weather"], ["bubbles", "Bubbles"], [null, "Look"], ["themes", "Themes"], ["bg", "Background"], [null, "Extras"], ["azkar", "Azkar & Radio"]];
    this.RADIO_URL = "https://stream.radiojar.com/8s5u5tpdtwzuv"; // Cairo Quran Radio, live (the same stream the website holyquranradio.com plays)
    this.UPDATES_URL = "https://raw.githubusercontent.com/EgyCobra/Pluginium/main/plugins/latest.json"; // plugin list for the Updates tab
    this._up = { list: null, busy: false, err: "", time: 0, work: "" };
    this.THEMES_URL = "https://raw.githubusercontent.com/EgyCobra/Pluginium/main/themes/themes.json"; // list of themes on the website (themes.json next to the .css files)
    // The built-in card look: fresh install and every reset come back to it (DEFAULT_SIZES stays the math baseline).
    this.MY_CARD = {
      shape: "rect", cardShape: "rect", btnDock: "bl", fixedW: 249, fixedH: 144, autoFit: true, memberWidth: 240,
      frameChan: false, frameName: false, frameIcon: false, frameClock: false, frameTotal: false, frameOnline: false, frameOffline: false,
      fxGlow: false, fxShine: false, blinkColon: false, monoClock: false, zkOn: false, monMode: "card", dkAutoDir: "u",
      dkSize: 85, dkX: -27, dkY: -113, sdX: -1, sdY: -45,
      sdShCol: "custom", sdShHex: "#ff0000", sdShShape: "rect", sdShOp: 71, sdShSize: 80, sdShOut: -85,
      dkShCol: "custom", dkShHex: "#01feed", dkShShape: "rect", dkShOp: 71, dkShSize: 80, dkShOut: -95,
      sizes: { iconW: 60, clockW: 156, clockH: 42, timeS: 32, memH: 31, onH: 38, offH: 35, memLabY: 1, onLabY: 2, offLabY: 2, chanX: 8, chanY: 37,
        towerX: -156, towerY: 108, towerW: 23, towerH: 23, meX: 2, meY: -6, bgZ: 80, bgY: 18, iconX: 181, iconY: 46, clockX: -24, clockY: 88,
        memX: 7, memY: -92, onX: 7, onY: -89, offX: 4, offY: -90, nameBX: 6, nameBY: 39, iconP: 110, memNumY: 1, onNumY: 2, offNumY: 2,
        memIcoY: 1, onIcoY: 2, offIcoY: 2, timeX: 34, timeY: 14, dateX: -46, dateY: -16, tempX: -49, tempY: -12, iconPX: 2, iconPY: -4 },
      colors: { hg1: "#000000", offline: "#453a3a" },
    };
    this._view = "card"; this._sm = null; this._smTimer = 0;
    this._media = null; this._mediaBusy = false; this._mMuted = true; this._mPlay = true; this._mAutoMuted = false;
    this._introPending = false; this._introUntil = 0; this._introT = 0; this._mediaFail = "";
    this._pics = new Map(); // your own pictures, ready to be drawn
    this._ss = null; this._ssUrl = ""; this._ssMsg = null; this._ssStatus = null; this._ssGest = null;
    this.saveTimer = null;
    this.raf = 0;
    this._tab = "general";
    this.weather = { c: null, code: null, t: 0, key: null, busy: false, lat: null, lon: null, geoKey: null };
  }

  start() {
    if (!this.hasConsent()) { this.askConsent(false); return; }
    this.begin();
  }

  // the real start (only after the user agreed to the first-start notice)
  begin() {
    try {
      this.loadSettings();
      const W = this.api.Webpack;
      this.stores = {
        guild: W.getStore("GuildStore"),
        selGuild: W.getStore("SelectedGuildStore"),
        selChannel: W.getStore("SelectedChannelStore"),
        list: W.getStore("ChannelMemberStore"),
        count: W.getStore("GuildMemberCountStore"),
        channel: W.getStore("ChannelStore")
      };
      this.refreshStyles();
      this.utApply().catch(() => {});
      this._mMuted = this.settings.bgMuteStart !== "sound"; this._mPlay = true;
      this._introPending = !!(this.settings.bgIntro && this.settings.bgMedia); this._introUntil = 0;
      if (this.settings.startSoundOn && this.settings.startSoundPath) this.ssPlay(this.settings.startSoundPath).catch(e => this.ssNote(e && e.message ? e.message : "could not play the startup sound"));
      try {
        this._artMo = new MutationObserver(() => {
          const hs = document.documentElement.style;
          if (this._artF && !(hs.getPropertyValue("--mp-art-flt") && hs.getPropertyValue("--mp-frame-flt"))) this.artTheme();
        });
        this._artMo.observe(document.documentElement, { attributes: true, attributeFilter: ["style"] });
      } catch (e) {}
      this._onVis = () => { this.mediaApply(); this.artRepaint(); };
      document.addEventListener("visibilitychange", this._onVis);
      // react quickly to member-list changes (joins, leaves, presence) + a 1s safety tick (also drives the clock)
      this.onChange = () => this.soon();
      this.stores.list?.addChangeListener?.(this.onChange);
      this.stores.count?.addChangeListener?.(this.onChange);
      this.stores.selChannel?.addChangeListener?.(this.onChange);
      this._tick = 0; this._blurred = false;
      this.timer = setInterval(() => { this.ecoPoll(); if (this.ecoOn() && (this._tick++ % 5)) return; this.updateHeader(); }, 1000);
      this._onBlur = () => this.ecoBlur();
      this._onFocus = () => { this._lastAct = Date.now(); this.ecoWake(); this.ecoFocus(); this.artRepaint(); };
      this._lastAct = Date.now(); this._idle = false; this._lx = this._ly = -1;
      this._onAct = e => {
        if (e.type === "mousemove" || e.type === "pointermove") { if (e.screenX === this._lx && e.screenY === this._ly) return; this._lx = e.screenX; this._ly = e.screenY; } // same spot = not a real move
        this._lastAct = Date.now(); if (this._idle) this.ecoWake();
      };
      for (const ev of ["mousemove", "mousedown", "keydown", "wheel", "touchstart"]) document.addEventListener(ev, this._onAct, { capture: true, passive: true });
      window.addEventListener("blur", this._onBlur);
      window.addEventListener("focus", this._onFocus);
      this._onRs = () => { cancelAnimationFrame(this._rsRaf); this._rsRaf = requestAnimationFrame(() => { try { this.areaSync(document.getElementById("mp-header")); } catch (e) {} this.sdPlace(); }); };
      window.addEventListener("resize", this._onRs);
      this._onSdMove = e => { const x = e.clientX, y = e.clientY; cancelAnimationFrame(this._sdRaf); this._sdRaf = requestAnimationFrame(() => this.sdNear({ clientX: x, clientY: y })); };
      document.addEventListener("mousemove", this._onSdMove, { passive: true });
      this.ecoPoll();
      this.zkReset();
      this.sdStart();
      this._bshT = setInterval(() => this.bubShadowSync(), 200);
      { const tok = this._bshT; let last = "", prev = null; const born = Date.now(); const watch = () => { if (this._bshT !== tok) return; try { const hd = document.getElementById("mp-header"); if (hd) { const r = hd.getBoundingClientRect(), k = [r.left, r.top, r.width, r.height].map(Math.round).join(","); if (k !== last && r.width) { last = k; hd.style.setProperty("--mp-cw", Math.round(r.width) + "px"); this.bubKeep(Date.now() - born > 5000 ? prev : null, r); prev = r; this.bubShadowSync(); } if (!(this._ed && this._ed.drag)) for (const el of hd.querySelectorAll(".mp-namebox,.mp-chan")) { const cur = parseFloat(el.style.translate) || 0, b = el.getBoundingClientRect(), a = b.left - cur, z = b.right - cur, dx = !b.width ? 0 : a < r.left + 4 ? r.left + 4 - a : z > r.right - 4 ? r.right - 4 - z : 0; if (Math.abs(dx - cur) > 0.5) el.style.translate = dx ? dx + "px" : ""; } } } catch (e) {} requestAnimationFrame(watch); }; requestAnimationFrame(watch); } // the shadow's cut-out follows the card the moment it moves or changes size (it hides the light under the card, transparent or not)
      if (this.settings.radioOn) this.radioStart();
      this.updateHeader();
      this.ppmLaunch(); this.upAuto();
      { const S0 = this.settings; if (S0.msAutoMs || S0.msAutoIrc || S0.msAutoRooms) this._autoT = setTimeout(() => { if (!this.settings) return; try { if (S0.msAutoMs) this.msToggle(); } catch (e) {} setTimeout(() => { try { const m = this.mod("irc"); if (S0.msAutoIrc && m && m.button && m.button.open) m.button.open(this); } catch (e) {} }, 1500); setTimeout(() => { try { if (S0.msAutoRooms) this.msRoomsOpen(); } catch (e) {} }, 3000); if (S0.msAutoMin) setTimeout(() => { try { this.msMin(); } catch (e) {} }, 6000); }, 5000); }
    } catch (e) { console.error("[Pluginium] start failed", e); }
    try { window.dispatchEvent(new CustomEvent("Pluginium:ready", { detail: this })); } catch (e) {}
  }

  stop() {
    try { window.dispatchEvent(new CustomEvent("Pluginium:stop", { detail: this })); } catch (e) {}
    clearTimeout(this._upT); this._upT = 0; this._upMo?.disconnect(); this._upMo = null; document.getElementById("ppm-upd")?.remove();
    clearTimeout(this._autoT); this.modPickClose(); try { this.api.DOM.removeStyle("Pluginium-ms-dock"); const l = document.getElementById("ppm-launch"); if (l) l.remove(); document.removeEventListener("keydown", this._lk); this._lk = null; } catch (e) {}
    for (const id of [...this.mods.keys()]) { try { this.unregister(id); } catch (e) {} }
    try { this.closeConsent(); } catch (e) {}
    try {
      clearInterval(this._zkTimer); clearTimeout(this._zkHide);
      const z = document.getElementById("mp-zk"); if (z) z.remove();
      this.radioStop(); this.frClose(); this.mcClose();
    } catch (e) {}
    try { if (this._ed) { this.edApply(this._ed.base); this.edClose(); } } catch (e) {}
    clearInterval(this.timer); clearInterval(this._dfTimer); this._dfTimer = 0; this._dfBtns = {};
    cancelAnimationFrame(this.raf);
    clearTimeout(this.saveTimer);
    clearTimeout(this._liveT);
    try { this.stores?.list?.removeChangeListener?.(this.onChange); } catch (e) {}
    try { this.stores?.count?.removeChangeListener?.(this.onChange); } catch (e) {}
    try { this.stores?.selChannel?.removeChangeListener?.(this.onChange); } catch (e) {}
    try { document.removeEventListener("visibilitychange", this._onVis); } catch (e) {}
    try { this.mediaStop(); } catch (e) {}
    try { this.ssStop(); } catch (e) {}
    this._pics.clear();
    clearTimeout(this._introT); clearTimeout(this._arT1); clearTimeout(this._arT2);
    this.closeDialog();
    try {
      window.removeEventListener("resize", this._onRs); cancelAnimationFrame(this._rsRaf);
      this.areaClear();
      for (const k of Object.keys(this._am || {})) this.areaMediaFree(k);
    } catch (e) {}
    document.getElementById("mp-header")?.remove();
    this.dockRemove();
    this.sdStop(); this.sdRemove();
    this.api.DOM.removeStyle("Pluginium-ui");
    this.api.DOM.removeStyle("Pluginium-theme");
    this.api.DOM.removeStyle("Pluginium-usertheme");
    this.api.DOM.removeStyle("Pluginium-uiframes");
    this.api.DOM.removeStyle("Pluginium-look");
    this._tool = null; this._toolUi = null; try { this.smStop(); this._view = "card"; this.api.DOM.removeStyle("Pluginium-mon"); } catch (e) {}
    this.utClearImgs();
    try {
      window.removeEventListener("blur", this._onBlur); window.removeEventListener("focus", this._onFocus);
      for (const ev of ["mousemove", "mousedown", "keydown", "wheel", "touchstart"]) document.removeEventListener(ev, this._onAct, true);
      clearTimeout(this._blurT); this._blurT = 0;
      document.documentElement.classList.remove("mp-eco");
      const lb = document.getElementById("mp-lightbox"); if (lb) lb.remove();
    } catch (e) {}
    this._themeCssCache = null; this._utRgb = null;
    for (const [k] of this.FIELDS) document.documentElement.style.removeProperty("--mp-" + k);
    try { if (this._artMo) this._artMo.disconnect(); this._artMo = null; } catch (e) {}
    this._artPend = null; this._artF = null;
    for (const k of ["--mp-frame-flt", "--mp-fr-card", "--mp-fr-tile", "--mp-fr-head", "--mp-art-flt", "--mp-th", "--mp-th-l", "--mp-th-xl", "--mp-th-d", "--mp-th-s", "--mp-th-g", "--mp-th-ln"]) {
      document.documentElement.style.removeProperty(k);
    }
  }

  soon() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.updateHeader(); });
  }

  // not agreed: switch Pluginium off and delete its own file (nothing else was created)
  deleteSelf() {
    this.closeConsent();
    try { BdApi.Plugins.disable("Pluginium"); } catch (e) {}
    let removed = false;
    try {
      const fs = require("fs"), path = require("path"), dir = BdApi.Plugins.folder;
      let file = "";
      const fn = this.meta && this.meta.filename;
      if (fn && fs.existsSync(path.join(dir, fn))) file = path.join(dir, fn);
      if (!file) for (const n of fs.readdirSync(dir)) {
        if (!/\.plugin\.js$/i.test(n)) continue;
        try { if (/@name\s+Pluginium\s*$/m.test(fs.readFileSync(path.join(dir, n), "utf8").slice(0, 3000))) { file = path.join(dir, n); break; } } catch (e) {}
      }
      if (file) { fs.unlinkSync(file); removed = true; }
    } catch (e) { console.error("[Pluginium] could not delete the plugin file", e); }
    try {
      this.api.UI.showToast(removed ? "Pluginium was turned off and removed" : "Pluginium was turned off. Delete its file from the plugins folder by hand.", { type: removed ? "info" : "warning" });
    } catch (e) {}
  }

  teardown() {
    document.getElementById("mp-overlay")?.remove();
    if (this._dlgPop) { this._dlgPop(); try { this.fwPop()?.close(this.fwK().set); } catch (e) {} }
    this._dlgEl = null;
    if (this._bubPin) { this._bubPin = false; try { this.dockLater(); this.sdHov("pin", false); } catch (e) {} }
    if (this.onKey) { try { document.removeEventListener("keydown", this.onKey, true); } catch (e) {} this.onKey = null; }
    if (this.onResize) { window.removeEventListener("resize", this.onResize); this.onResize = null; }
    if (this._ro) { try { this._ro.disconnect(); } catch (e) {} this._ro = null; }
    this._rebuild = null;
  }

  // ==========================================================================
  // 2. SETTINGS STORAGE, MY DEFAULTS, CONFIG FOLDERS
  // ==========================================================================

  loadSettings() {
    const saved = this.store.load("settings") || JSON.parse(JSON.stringify(this.MY_CARD));
    const S = this.SHOWCASE;
    const pick = (k, list) => (list.includes(saved[k]) ? saved[k] : S[k]);
    const num = (k, lo, hi) => { const n = Number(saved[k]); return saved[k] != null && Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : S[k]; };
    const dp = saved.dialogPos;
    this.settings = {
      msBtnSize: Math.min(200, Math.max(50, Number(saved.msBtnSize) || 100)), msBtnOp: Math.min(100, Math.max(10, Number(saved.msBtnOp) || 100)),
      msBtnMenu: Math.min(200, Math.max(50, Number(saved.msBtnMenu || saved.msBtnSize) || 100)), msBtnRun: /^#[0-9a-f]{6}$/i.test(saved.msBtnRun) ? saved.msBtnRun : "#6fdc8c", msBtnGlow: /^#[0-9a-f]{6}$/i.test(saved.msBtnGlow) ? saved.msBtnGlow : "#288cff", msBtnGlowS: saved.msBtnGlowS == null ? 100 : Math.min(200, Math.max(0, Number(saved.msBtnGlowS) || 0)),
      ircMuteDm: saved.ircMuteDm === true, ircMuteMn: saved.ircMuteMn === true,
      msCol: saved.msCol && typeof saved.msCol === "object" ? saved.msCol : {}, rmCol: saved.rmCol && typeof saved.rmCol === "object" ? saved.rmCol : {}, rmOpt: saved.rmOpt && typeof saved.rmOpt === "object" ? saved.rmOpt : {}, ircBg: saved.ircBg && typeof saved.ircBg === "object" ? saved.ircBg : {}, ircCol: saved.ircCol && typeof saved.ircCol === "object" ? saved.ircCol : undefined, ircFmt: Array.isArray(saved.ircFmt) ? saved.ircFmt : undefined, ircTrW: Number(saved.ircTrW) || undefined, ircNkW: Number(saved.ircNkW) || undefined,
      applyTheme: saved.applyTheme !== false,
      uiFrames: saved.uiFrames === true,
      uiFrTheme: saved.uiFrTheme === true,
      uiFrShape: this.FR_SHAPES.some(s => s[0] === saved.uiFrShape) ? saved.uiFrShape : "round",
      uiFrW: Math.max(1, Math.min(4, +saved.uiFrW || 1)),
      discordTheme: ["off", "colors"].includes(saved.discordTheme) ? saved.discordTheme : (saved.applyTheme === false ? "off" : "colors"),
      glassIconShape: pick("glassIconShape", ["squircle", "circle"]),
      glassFill: num("glassFill", 5, 60), glassGlow: num("glassGlow", 0, 100),
      shape: pick("shape", ["oct", "rect", "round"]),
      cardShape: pick("cardShape", ["oct", "rect", "round"]),
      tempUnit: pick("tempUnit", ["c", "f"]),
      tempCity: typeof saved.tempCity === "string" ? saved.tempCity : "",
      fxSpeed: num("fxSpeed", 2, 12), fxPower: num("fxPower", 10, 100),
      clockStyle: pick("clockStyle", ["digital", "segment", "analog"]),
      gearPos: pick("gearPos", ["tr", "tl", "br", "bl"]),
      btnDock: pick("btnDock", ["br", "bl", "tr", "tl", "i-tr", "i-tl", "i-br", "i-bl"]), // "card" (separate buttons on the card) is gone: a saved "card" falls back to the bubble
      radioShape: pick("radioShape", ["tower", "bars", "ripple", "wave", "none"]),
      lookPreset: pick("lookPreset", ["none"]),
      fixedW: num("fixedW", 240, 640), fixedH: num("fixedH", 0, 1500),
      bgImage: typeof saved.bgImage === "string" ? saved.bgImage : "",
      bgMedia: typeof saved.bgMedia === "string" ? saved.bgMedia : "",
      activeTheme: typeof saved.activeTheme === "string" ? saved.activeTheme : "",
      ecoPause: saved.ecoPause !== false,
      ecoDelay: ["0", "10", "30", "60", "120", "300"].includes(String(saved.ecoDelay)) ? String(saved.ecoDelay) : "0",
      zkOn: saved.zkOn === true,
      zkEvery: ["30", "60", "120", "300", "600", "900", "1800", "3600"].includes(String(saved.zkEvery)) ? String(saved.zkEvery) : "300",
      zkShow: ["5", "8", "12", "20"].includes(String(saved.zkShow)) ? String(saved.zkShow) : "8",
      zkSize: Math.min(140, Math.max(20, Number(saved.zkSize) || 56)),
      zkColor: typeof saved.zkColor === "string" && /^#[0-9a-f]{6}$/i.test(saved.zkColor) ? saved.zkColor : "#f5d78a",
      zkBubble: saved.zkBubble !== false,
      zkList: Array.isArray(saved.zkList) ? saved.zkList.filter(x => typeof x === "string" && x.trim()).map(x => x.trim().slice(0, 200)).slice(0, 100) : this.zkDefault(),
      radioOn: saved.radioOn === true,
      radioVol: saved.radioVol === undefined ? 60 : Math.min(100, Math.max(0, Number(saved.radioVol) || 0)),
      radioWhere: ["both", "out", "in", "off"].includes(saved.radioWhere) ? saved.radioWhere : (saved.radioIcon === false ? "off" : "both"),
      ecoIdle: ["0", "10", "30", "60", "120", "300"].includes(String(saved.ecoIdle)) ? String(saved.ecoIdle) : "30",
      themeVer: saved.themeVer && typeof saved.themeVer === "object" && !Array.isArray(saved.themeVer) ? saved.themeVer : {},
      bgMuteStart: pick("bgMuteStart", ["muted", "sound"]),
      bgVolume: num("bgVolume", 0, 100),
      bgIntroSec: num("bgIntroSec", 1, 15),
      bgMaxSec: num("bgMaxSec", 10, 60),
      bgLoopMode: ["forever", "once", "count"].includes(saved.bgLoopMode) ? saved.bgLoopMode : "forever",
      bgLoopCount: Number.isFinite(Number(saved.bgLoopCount)) && saved.bgLoopCount != null ? Math.min(99, Math.max(2, Math.round(Number(saved.bgLoopCount)))) : 3,
      dialogTheme: ["blue", "dark", "light"].includes(saved.dialogTheme) ? saved.dialogTheme : "blue",
      pics: this.picLoad(saved),
      startSoundPath: typeof saved.startSoundPath === "string" ? saved.startSoundPath : "",
      startSoundVol: num("startSoundVol", 0, 100),
      bgBlur: num("bgBlur", 0, 30),
      monPort: num("monPort", 1, 65535),
      fwAlertVol: num("fwAlertVol", 0, 100),
      sndChatVol: num("sndChatVol", 0, 100),
      sdOpacity: num("sdOpacity", 20, 100), dkSize: num("dkSize", 60, 200), dkOpacity: num("dkOpacity", 20, 100),
      dkX: num("dkX", -6000, 6000), dkY: num("dkY", -6000, 6000), sdX: num("sdX", -6000, 6000), sdY: num("sdY", -6000, 6000),
      monMode: pick("monMode", ["both", "card", "monitor"]), monTool: ["yes", "no"].includes(saved.monTool) ? saved.monTool : "", // monTool: may Pluginium set up LibreHardwareMonitor ("" = not asked yet)
      bgMode: pick("bgMode", ["each", "all"]),
      bubLay: pick("bubLay", ["auto", "v", "h"]), bubShape: pick("bubShape", ["square", "round"]), gearOpens: pick("gearOpens", ["menu", "settings"]), dkAutoDir: pick("dkAutoDir", ["", "r", "l", "d", "u"]), sdAutoLay: pick("sdAutoLay", ["", "v", "h"]),
      ab: (() => { const a = saved.ab && typeof saved.ab === "object" ? saved.ab : {}; const o = {}; for (const k of ["list", "chat", "srv", "chan"]) o[k] = typeof a[k] === "string" ? a[k] : ""; return o; })(),
      bgDim: Number.isFinite(Number(saved.bgDim)) && saved.bgDim != null ? Math.min(90, Math.max(0, Number(saved.bgDim))) : 45,
      sizes: { ...this.DEFAULT_SIZES, ...(saved.sizes || {}) },
      memberWidth: this.clampW(saved.memberWidth),
      colors: Object.fromEntries(this.FIELDS.map(([k, , d]) => [k, (saved.colors || {})[k] || d])),
      paint: this.paintLoad(saved),
      dialogSize: saved.dialogSize && Number(saved.dialogSize.w) > 300 && Number(saved.dialogSize.h) > 200 ? { w: Math.round(Number(saved.dialogSize.w)), h: Math.round(Number(saved.dialogSize.h)) } : null,
      dialogPos: dp && Number.isFinite(Number(dp.x)) && Number.isFinite(Number(dp.y)) ? { x: Number(dp.x), y: Number(dp.y) } : null,
      dialogOpacity: Number.isFinite(Number(saved.dialogOpacity)) && saved.dialogOpacity != null ? Math.min(100, Math.max(35, Number(saved.dialogOpacity))) : 100
    };
    for (const k of this.BOOLS) this.settings[k] = typeof saved[k] === "boolean" ? saved[k] : S[k];
    { // the light behind the card, one set for each bubble
      const names = Object.keys(this.lights()), hold = (v, lo, hi, d) => { const n = Number(v ?? d); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
      this.settings.bubShadowCut = hold(saved.bubShadowCut, 0, 60, 0); // never negative: the light never goes under the card
      for (const q of ["sdSh", "dkSh"]) {
        const g = k => saved[q + k] ?? S[q + k], pick = (k, l) => { const v = g(k); this.settings[q + k] = l.includes(v) ? v : l[0]; };
        pick("Col", ["theme", "accent", "custom"]); pick("Move", ["slow", "off", "fast"]); pick("Shape", names);
        this.settings[q + "Hex"] = /^#[0-9a-f]{6}$/i.test(String(g("Hex"))) ? g("Hex") : "#2f7bff";
        for (const [k, lo, hi] of [["Op", 1, 300], ["Size", 20, 400], ["Out", -100, 250]]) this.settings[q + k] = hold(g(k), lo, hi, S[q + k]);
      }
    }
  }

  clampW(v) {
    const n = Number(v);
    if (!isFinite(n) || n <= 0) return this.DEFAULT_W;
    return Math.min(this.MAX_W, Math.max(this.MIN_W, Math.round(n)));
  }

  clampH(v) { return Math.min(600, Math.max(60, Math.round(Number(v)) || this.DEFAULT_SIZES.cardH)); }

  sz() {
    const d = this.DEFAULT_SIZES, s = this.settings?.sizes || {}, o = {};
    for (const k in d) { const n = Number(s[k]); o[k] = Number.isFinite(n) ? n : d[k]; }
    return o;
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.store.save("settings", this.saveObj()), 250);
  }

  snapshot() {
    const o = JSON.parse(JSON.stringify(this.settings));
    delete o.dialogPos; delete o.dialogSize; delete o.dialogOpacity; delete o.dialogTheme;
    return o;
  }

  applyData(d) {
    this.edClose();
    const keep = { dialogPos: this.settings.dialogPos, dialogSize: this.settings.dialogSize, dialogOpacity: this.settings.dialogOpacity, dialogTheme: this.settings.dialogTheme };
    this.store.save("settings", { ...d, ...keep });
    this.loadSettings();
    this.weather.key = null;
    this.refreshStyles(); this.updateHeader(); this.loadWeather(true);
    this._rebuild?.();
  }

  // ---- the three "My defaults" buttons share one state: the one just pressed shows its done text until ANY option changes
  dfltCur() {
    const d = this._ds; if (!d) return null;
    if (d.sig === null) { if (Date.now() - d.t < 700) return d.kind; try { d.sig = JSON.stringify(this.snapshot()); } catch (e) { d.sig = ""; } return d.kind; }
    let sig = ""; try { sig = JSON.stringify(this.snapshot()); } catch (e) { return d.kind; }
    if (sig !== d.sig) { this._ds = null; return null; }
    return d.kind;
  }

  dfltSet(kind) {
    // restore / reset apply settings that settle a moment later, so their reference is taken a little after the press; save takes it at once
    let sig = null; if (kind === "save" || kind === "bgreset" || kind === "bgclear") { try { sig = JSON.stringify(this.snapshot()); } catch (e) { sig = ""; } }
    this._ds = { kind, sig, t: Date.now() }; this.dfltSync();
  }

  dfltSync() {
    const cur = this.dfltCur();
    for (const k in this._dfBtns || {}) {
      this._dfBtns[k] = this._dfBtns[k].filter(e => e.isConnected);
      for (const e of this._dfBtns[k]) e._render(cur === k);
    }
  }

  dfltReg(kind, el, render) {
    if (!this._dfBtns) this._dfBtns = {};
    (this._dfBtns[kind] = this._dfBtns[kind] || []).push(el);
    el._render = render; render(this.dfltCur() === kind);
    if (!this._dfTimer) this._dfTimer = setInterval(() => {
      this.dfltSync();
      if (!Object.values(this._dfBtns || {}).some(l => l.length)) { clearInterval(this._dfTimer); this._dfTimer = 0; }
    }, 400);
  }

  // kind: save | restore ; label -> doneLabel while that button was the last one pressed
  dfltButton(kind, label, doneLabel, fn, alt) {
    const e = this.h("button", { className: "mp-btn" + (alt ? " alt" : ""), type: "button", onclick: fn });
    e.dataset.k = kind;
    this.dfltReg(kind, e, on => { e.dataset.st = on ? "done" : ""; e.textContent = on ? doneLabel : label; });
    return e;
  }

  dfltResetButton(label) {
    const e = this.h("button", { className: "mp-btn alt", type: "button" });
    e.dataset.k = "reset";
    let armed = 0, t = 0;
    this.dfltReg("reset", e, on => { e.dataset.st = armed ? "armed" : on ? "done" : ""; e.textContent = armed ? "Click again to confirm" : on ? "Reset" : label; });
    e.onclick = () => {
      if (!armed) { armed = 1; this.dfltSync(); t = setTimeout(() => { armed = 0; this.dfltSync(); }, 3000); return; }
      clearTimeout(t); armed = 0; this.factoryReset();
    };
    return e;
  }

  saveMyDefaults() {
    this.store.save("userDefaults", this.snapshot());
    this.api.UI.showToast("Saved as your defaults", { type: "success" });
    this.dfltSet("save");
    this._rebuild?.();
  }

  restoreMyDefaults() {
    const d = this.store.load("userDefaults");
    if (!d || typeof d !== "object") { this.api.UI.showToast("You have not saved your own defaults yet", { type: "error" }); return; }
    this.applyData(d);
    this.api.UI.showToast("Your defaults restored", { type: "success" });
    this.dfltSet("restore");
  }

  factoryReset() {
    this.applyData(JSON.parse(JSON.stringify(this.MY_CARD)));
    this.api.UI.showToast("Factory settings restored", { type: "success" });
    this.dfltSet("reset");
  }

  defaultsCard() {
    return this.sec("My defaults",
      this.h("div", { className: "mp-seg" },
        this.dfltButton("save", "Save as my defaults", "Saved", () => this.saveMyDefaults()),
        this.dfltButton("restore", "Restore my defaults", "Restored", () => this.restoreMyDefaults(), true),
        this.dfltResetButton("Factory reset")));
  }

  c(k) {
    const P = this.settings.paint || {}, C = this.settings.colors, rgb = v => [1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16));
    if (P.bg && k === "hg1") return P.bg;
    if (P.bg && k === "hg2") return "#" + rgb(P.bg).map(x => Math.round(x * 0.75).toString(16).padStart(2, "0")).join("");
    if (P.border && k === "border") return P.border;
    const u = P.all ? this.cardCol(k, rgb(P.all)) : this._utRgb ? this.cardCol(k, this._utRgb.map(x => Math.round(x * 255))) : "";
    return u || C[k] || this.DEFAULT_COLORS[k];
  }

  // color of the bubbles and of the floating button's menu: their own blue, or the theme's when Bubbles > Theme colors is on
  bc(k) { return this.settings.bubTheme ? this.c(k) : "#2f9bff"; }

  // the whole card from one color (the pencil, or the chosen downloaded theme); Online and Offline keep their own
  cardCol(k, t) {
    const mix = (p, b) => "#" + t.map((x, i) => Math.round(x * p + b[i] * (1 - p)).toString(16).padStart(2, "0")).join("");
    if (k === "hg1") return mix(0.26, [5, 7, 14]);
    if (k === "hg2") return mix(0.12, [5, 7, 14]);
    if (k === "border" || k === "frame" || k === "clockC" || k === "memberC") return mix(1, [0, 0, 0]);
    if (k === "nameC" || k === "chanC") return mix(0.55, [255, 255, 255]);
    if (k === "labC") return mix(0.2, [255, 255, 255]);
    return "";
  }

  // the main color of a downloaded theme, read from its CSS text: its brand / accent variable, else its most used saturated color
  utPickColor(css) {
    try {
      css = String(css || "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/url\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, "");
      const decl = n => { const m = new RegExp("--" + n + "\\s*:\\s*([^;}]+)", "i").exec(css); return m ? m[1].trim() : ""; };
      const hsl = (h, s, l) => { h = ((h % 360) + 360) % 360; s /= 100; l /= 100; const a = s * Math.min(l, 1 - l), f = n => { const k = (n + h / 30) % 12; return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return [f(0), f(8), f(4)]; };
      const parse = (v, d) => {
        v = String(v || "").replace(/!important/i, "").trim(); d = d || 0; if (!v || d > 6) return null;
        let m = /^var\(\s*--([\w-]+)\s*(?:,\s*([^)]*))?\)/i.exec(v);
        if (m) return parse(decl(m[1]), d + 1) || (m[2] ? parse(m[2], d + 1) : null);
        m = /^#([0-9a-f]{3,8})/i.exec(v);
        if (m) { let h = m[1]; h = h.length < 6 ? h.slice(0, 3).split("").map(x => x + x).join("") : h.slice(0, 6); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255); }
        m = /^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/i.exec(v);
        if (m) return [m[1], m[2], m[3]].map(x => Math.min(255, Number(x)) / 255);
        m = /^hsla?\(\s*([\d.]+)(?:deg)?[ ,]+([\d.]+)%[ ,]+([\d.]+)%/i.exec(v);
        if (m) return hsl(Number(m[1]), Number(m[2]), Number(m[3]));
        m = /^([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)$/.exec(v); // a bare "r, g, b" value
        return m ? [m[1], m[2], m[3]].map(x => Math.min(255, Number(x)) / 255) : null;
      };
      for (const n of ["brand-500", "brand-experiment", "brand-360", "brand", "accent", "accent-color", "accent-main", "main-color", "theme-color", "primary-color", "primary", "color-primary", "color-accent", "neon", "neon-color", "highlight"]) {
        const v = parse(decl(n)); if (v) return v;
      }
      const cnt = new Map(), re = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b|rgba?\(\s*[\d.]+[ ,]+[\d.]+[ ,]+[\d.]+|hsla?\(\s*[\d.]+(?:deg)?[ ,]+[\d.]+%[ ,]+[\d.]+%/gi;
      let m;
      while ((m = re.exec(css))) {
        const v = parse(m[0]); if (!v) continue;
        const mx = Math.max(...v), mn = Math.min(...v);
        if (mx < 0.45 || (mx - mn) / mx < 0.4) continue;
        const k = v.map(x => Math.round(x * 255)).join(",");
        cnt.set(k, (cnt.get(k) || 0) + 1);
      }
      let best = null, bn = 0;
      for (const [k, n] of cnt) if (n > bn) { bn = n; best = k; }
      return best ? best.split(",").map(x => Number(x) / 255) : null;
    } catch (e) { return null; }
  }

  // color for the settings window itself: from its own palette, never from the theme
  dc(k) {
    return (this.DLG_PAL[this.settings.dialogTheme] || this.DLG_PAL.blue)[k] || this.DEFAULT_COLORS[k];
  }

  // the title bar of the settings window: the window's own colors (the close button stays red)
  dlgBarCss() {
    const m = this.settings.dialogTheme, blue = m !== "dark" && m !== "light", p = this.DLG_PAL[blue ? "blue" : m], T = "#mp-poproot #ppm.pop", line = blue ? "#2f7bff" : p.line;
    return `
${T}{background:${blue ? "linear-gradient(180deg,#13245a,#0c1638)" : p.bg3}!important}
${T} .tb{background:none!important;border-bottom:1px solid ${line}!important;box-shadow:none!important}
${T} .tb b{color:${p.text}!important;text-shadow:none!important}
${T} .wc{border-color:${line}!important;box-shadow:none!important}
${T} .wc button:not(.x){background:${p.input}!important;box-shadow:none!important}
${T} .wc button:not(.x):hover{background:${p.hover}!important}
${T} .wc button:not(.x) svg path:not(.pb),${T} .wc .pin svg .pn{stroke:${p.text}!important}
${T} .wc .pin:not(.on) svg .pb{fill:${p.text}!important}`;
  }

  // Dark and White: plain surfaces instead of the blue neon
  dlgPlainCss() {
    const m = this.settings.dialogTheme, p = this.DLG_PAL[m]; if (m !== "dark" && m !== "light") return "";
    const D = "#mp-dialog", light = m === "light";
    return `
${D}{color-scheme:${m};--nb:${p.line};--nc:${p.head};background:${p.float};box-shadow:0 14px 44px rgba(0,0,0,.45)}
${D} .mp-dhead{box-shadow:none}
${D} h2{color:${p.text};text-shadow:none}
${D} .mp-tab.on{color:${p.text};background:${p.sel};box-shadow:none}
${D} .mp-cols>div{background:${p.panel};box-shadow:none}
${D} .mp-sub{text-shadow:none}
${D} select{color:${p.text}!important;background-color:${p.input}!important;box-shadow:none}
${D} input[type=text],${D} input[type=number]{color:${p.text};background:${p.input};box-shadow:none}
${D} input[type=range]{background:linear-gradient(90deg,#2ecc71 var(--p,50%),${p.track} var(--p,50%))}
${D} input[type=checkbox],${D} input[type=checkbox]:checked{background:${p.track}!important;border-color:${p.line}}
${D} input[type=checkbox]::before{background:${p.muted}!important}
${D} input[type=checkbox]:checked::before{background:${light ? "#1fa858" : "#2ecc71"}!important}
${D} .mp-btn:not([data-k]){border-color:${p.accent};background:${p.accent};box-shadow:none}
${D} .mp-btn.alt:not([data-k]){border-color:${p.line};background:${p.input};color:${p.text};box-shadow:none}` + (light ? `
${D} .mp-btn[data-k="reset"]:not([data-st="armed"]):not([data-st="done"]),${D} .mp-btn[data-k="bgclear"]:not([data-st]){color:#b42318!important}
${D} .ob-ok,${D} .ob-v em{color:#147a43}` : "");
  }

  // <user folder>/Pluginium (C:\\Users\\<name>\\Pluginium on Windows), taken from the system so it fits every user. Creates nothing.
  ppNewPath() {
    const path = require("path");
    let home = "";
    try { home = require("os").homedir(); } catch (e) {}
    if (!home) home = (typeof process !== "undefined" && process.env && (process.env.USERPROFILE || process.env.HOME)) || "";
    return home ? path.join(home, "Pluginium") : "";
  }

  ppRoot() {
    if (!this._root) this._root = this.ppNewPath();
    if (!this._root) throw new Error("Cannot find the user folder");
    return this._root;
  }

  cfgDir() { return require("path").join(this.ppRoot(), "Config"); }

  setColor(k, v) {
    this.settings.colors[k] = String(v).toLowerCase();
    // Picking a colour turns on the switch it depends on, so it shows at once
    const theme = /^(bg[123]|float|sel|hover|input|text|muted|accent)$/.test(k);
    if (theme) {
      this.settings.discordTheme = "colors";
      if (this.settings.activeTheme) { this.settings.activeTheme = ""; this.utApply(); }
    }
    if (k === "uiFr") this.settings.uiFrames = true;
    clearTimeout(this._liveT);
    this._liveT = setTimeout(() => { if (theme || k === "uiFr") this.applyThemeStyle(); this.refreshStyles(); this.save(); }, 120);
  }

  colorField(k) {
    const label = (this.FIELDS.find(f => f[0] === k) || [k, k])[1];
    const hex = v => /^#[0-9a-f]{6}$/i.test(v);
    const color = this.h("input", { type: "color", value: this.c(k) });
    const text = this.h("input", { type: "text", value: this.c(k), maxLength: 7, spellcheck: false });
    const apply = v => { color.value = v; text.value = v; this.setColor(k, v); };
    color.addEventListener("input", () => { text.value = color.value; this.setColor(k, color.value); });
    text.addEventListener("change", () => {
      let v = text.value.trim(); if (v && v[0] !== "#") v = "#" + v;
      if (hex(v)) apply(v.toLowerCase()); else text.value = this.c(k);
    });
    const eye = window.EyeDropper ? [this.h("button", { className: "mp-eye", type: "button", title: "Pick a color from the screen (e.g. from your Discord theme)", textContent: "\u25CE",
      onclick: async () => { try { const r = await new window.EyeDropper().open(); apply(r.sRGBHex); } catch (e) {} } })] : [];
    return this.h("div", { className: "mp-field" }, color, this.h("span", { textContent: label }), text, ...eye);
  }

  // ==========================================================================
  // 3. CONSENT NOTICE (first start)
  // ==========================================================================

  // The agreement lives in BetterDiscord's own plugin storage on purpose: nothing of Pluginium's own folder may exist before the user agrees.
  CONSENT_VER() { return 4; }

  hasConsent() {
    try { const c = this.api.Data.load("consent"); return !!(c && Number(c.version) >= this.CONSENT_VER()); } catch (e) { return false; }
  }

  closeConsent() { document.getElementById("mp-consent")?.remove(); }

  noticeBack(card) { return this.h("div", { id: "mp-consent", style: "position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.6)" }, card); }

  // shown once, right after Agree. The button opens Discord's own invite window; the user accepts there or not.
  askJoin() {
    this.closeConsent();
    const el = (css, text, ...kids) => this.h("div", { style: css, textContent: text || "" }, ...kids), line = "font-size:12.5px;line-height:1.5;color:#d8dbe6;margin:0 0 6px";
    const btn = (text, css, fn) => this.h("button", { type: "button", textContent: text, style: "padding:8px 14px;border:0;border-radius:6px;font-weight:700;font-size:12px;cursor:pointer;" + css, onclick: () => { this.closeConsent(); fn && fn(); } });
    const join = async () => {
      const code = "yEYHf8hkTR", gid = "1562532895921279089";
      if (this.api.Webpack.getStore("GuildStore").getGuild(gid)) { this.sdGo(gid, "1562608907774328873"); return; } // already a member: Discord shows no invite window
      try { await BdApi.UI.showInviteModal(code); } catch (e) { console.warn("[Pluginium] invite window failed, opening the link", e); window.open("https://discord.gg/" + code, "_blank"); }
    };
    document.body.append(this.noticeBack(el("width:320px;max-width:92vw;max-height:92vh;overflow:auto;box-sizing:border-box;padding:18px 18px 15px;background:#15171f;color:#e8ecfa;border:1px solid #3a3f55;border-radius:12px;box-shadow:0 16px 46px rgba(0,0,0,.6);font-family:var(--font-primary,sans-serif);text-align:center", "",
      this.h("img", { src: this.fwLogoUri(), alt: "", style: "width:64px;height:64px;display:block;margin:0 auto 8px" }),
      el("font-size:16px;font-weight:800;color:#fff;margin:0 0 8px", "Thank you for choosing Pluginium!"),
      el(line, "The Pluginium Team put a lot of time and care into this work. Please appreciate their effort \u2764\uFE0F"),
      el(line, "Please do not change the code or share modified copies. Have an idea or found a problem? Tell us in our server."),
      el(line, "We would be happy to see you in our Discord server: help, news and new versions."),
      el("display:flex;justify-content:center;gap:8px;margin:14px 0 0", "", btn("Maybe later", "background:#2b2f3d;color:#d8dbe6"), btn("Join our server", "background:#5865f2;color:#fff", join)))));
  }

  askConsent(readOnly) {
    if (document.getElementById("mp-consent")) return;
    const el = (t, css, text, ...kids) => this.h(t, { style: css, textContent: text || "" }, ...kids);
    let where = ""; try { where = this.ppNewPath(); } catch (e) {}
    const done = () => this.closeConsent();
    const row = (ic, text) => el("div", "display:flex;gap:8px;font-size:12px;line-height:1.4;color:#d8dbe6;margin:0 0 7px", "", el("span", "flex:none;width:16px;text-align:center", ic), el("span", "", text));
    const btn = (text, bg, col, fn) => this.h("button", { type: "button", textContent: text, style: "padding:6px 12px;border:0;border-radius:6px;font-weight:700;font-size:12px;cursor:pointer;background:" + bg + ";color:" + col, onclick: fn });
    const det = el("div", "display:none;max-height:130px;overflow:auto;margin:6px 0 0;padding:7px 9px;border-radius:7px;background:#0e1017;font-size:11px;line-height:1.45;color:#aab0c4", "", ...[
      "Folder: " + (where || "Pluginium in your user folder") + ". Inside it: Config (settings), Frames (your frame pictures) and Theme (downloaded themes).",
      "Weather: the city goes to open-meteo.com. Finding the city from your IP address asks ipwho.is, only if you turn it on.",
      "Radio: played from stream.radiojar.com, only if you turn it on.",
      "Themes and updates: the lists are read from GitHub. A file is downloaded only when you press its button.",
      "System monitor: reads the numbers of LibreHardwareMonitor on this computer. You are asked before it is downloaded.",
      "Pictures (avatars, icons, emojis) come from Discord's own servers.",
      "BetterDiscord and its plugins are not made or supported by Discord, and Discord may take action on an account that uses them. There is no warranty: the author is not responsible for any loss, damage or account action.",
      "Delete Pluginium turns it off and deletes its own file. Nothing is created."
    ].map(t => el("div", "margin:0 0 4px", "\u2022 " + t)));
    const more = this.h("div", { textContent: "\u25B8 Full details", style: "cursor:pointer;font-size:11.5px;color:#8ea2ff;user-select:none", onclick: () => { const open = det.style.display === "none"; det.style.display = open ? "block" : "none"; more.textContent = (open ? "\u25BE" : "\u25B8") + " Full details"; } });
    const agree = () => {
      try { this.api.Data.save("consent", { version: this.CONSENT_VER(), time: Date.now() }); } catch (e) { console.error("[Pluginium] could not save the agreement", e); }
      done();
      this.begin();
      this.askJoin();
    };
    const card = el("div", "width:340px;max-width:92vw;max-height:92vh;overflow:auto;box-sizing:border-box;padding:13px 15px;background:#15171f;color:#e8ecfa;border:1px solid #3a3f55;border-radius:12px;box-shadow:0 16px 46px rgba(0,0,0,.6);font-family:var(--font-primary,sans-serif)", "",
      el("div", "display:flex;align-items:center;gap:9px;margin:0 0 10px;font-size:15px;font-weight:800;color:#fff", "", this.h("img", { src: this.fwLogoUri(), alt: "", style: "width:26px;height:26px;border-radius:6px" }), el("span", "", "Welcome to Pluginium")),
      row("\u{1F4C1}", "Your settings are saved in a Pluginium folder in your user folder."),
      row("\u26A0\uFE0F", "Unofficial and still in development. It has been used and tested for a long time on paid accounts and is considered safe, but a risk remains: it can go against Discord's Terms. Use it at your own risk."),
      row("\u{1F310}", "Uses the internet for weather, radio, themes and updates. Only the city you choose is sent, to get the weather."),
      row("\u{1F512}", "Your Discord account data is never collected. No tracking."),
      more, det,
      el("div", "display:flex;justify-content:flex-end;gap:8px;margin:12px 0 0", "", ...(readOnly ? [btn("Close", "#5865f2", "#fff", done)] : [btn("Delete Pluginium", "#ed4245", "#fff", () => this.deleteSelf()), btn("Agree", "#2ecc71", "#06140c", agree)])),
      el("div", "margin:11px 0 0;padding:9px 0 0;border-top:1px solid #2b2f3d;font-size:11.5px;line-height:1.4;color:#8fc7ff;text-align:center", "", "\u{1F499} ", el("b", "color:#bfe0ff", "Special thanks to BetterDiscord"), " and its community. Pluginium would not exist without them."));
    // no Escape and no click outside: the user has to choose
    const ov = this.noticeBack(card);
    if (readOnly) ov.addEventListener("mousedown", e => { if (e.target === ov) done(); });
    document.body.append(ov);
  }

  // ==========================================================================
  // 4. CSS: theme, card look, glass, shine, shapes
  // ==========================================================================

  litDlg(css) { return css.replace(/var\(--mp-(\w+)\)/g, (m, k) => this.dc(k) || m); }

  // Templates below are written with var(--mp-key); here every one is replaced by the real hex value, so the
  // stylesheet never depends on custom properties being defined (a missing variable = transparent background).
  lit(css) { return css.replace(/var\(--mp-(\w+)\)/g, (m, k) => this.c(k) || m); }

  uiStyle() {
    this._fitBust = (this._fitBust || 0) + 1; // sizes may have changed: let the number auto-fit run again
    this.api.DOM.removeStyle("Pluginium-ui");
    {
      // the settings window's rules (one rule on each line) get the window's own colors, all the others the card's
      const out = this.uiCss().split("\n").map(l => /#mp-dialog|^\.mp-btn/.test(l) ? this.litDlg(l) : this.lit(l)).join("\n") + this.dlgPlainCss() + this.dlgBarCss();
      this.api.DOM.addStyle("Pluginium-ui", out);
    }
  }

  refreshStyles() {
    this.uiStyle();
    this.api.DOM.removeStyle("Pluginium-look");
    this.api.DOM.removeStyle("Pluginium-mon");
    this.api.DOM.addStyle("Pluginium-mon", this.monCss());
    this.applyThemeStyle();
  }

  applyThemeStyle() {
    this.artTheme(true);
    try { const sd = document.getElementById("mp-side"); if (sd) this.sdTheme(sd); } catch (e) { console.debug("[Pluginium] side bubble", e); }
    const mode = this.settings.discordTheme;
    const css = mode === "colors" ? this.lit(this.themeCss()) : "";
    if (css !== this._themeCssCache) {
      this._themeCssCache = css;
      this.api.DOM.removeStyle("Pluginium-theme");
      if (css) this.api.DOM.addStyle("Pluginium-theme", css);
    }
    // one switch + one color frames every Discord area (server list, channels, chat, members, voice panel)
    const fr = this.settings.uiFrames ? this.uiFramesCss() : "";
    if (fr !== this._uiFrCache) {
      this._uiFrCache = fr;
      this.api.DOM.removeStyle("Pluginium-uiframes");
      if (fr) this.api.DOM.addStyle("Pluginium-uiframes", fr);
    }
  }

  uiFramesCss() {
    const th = this.settings.uiFrTheme && this.sdThemeRgb(); // the theme color; a blue theme has no --mp-th, so its own blue is written behind it
    const c = th ? `var(--mp-th,rgb(${th.map(x => Math.round(x * 255)).join(",")}))` : "var(--mp-uiFr,#2f9bff)", w = Math.max(1, Math.min(4, +this.settings.uiFrW || 1)), rad = (this.FR_SHAPES.find(s => s[0] === this.settings.uiFrShape) || this.FR_SHAPES[0])[2], ring = `box-shadow:inset 0 0 0 ${w}px ${c},inset 0 0 10px color-mix(in srgb,${c} 35%,transparent)!important;border-radius:${rad}px`;
    return `[class*="sidebar_"]::after{content:"";position:absolute!important;inset:0!important;width:auto!important;height:auto!important;background:none!important;pointer-events:none;z-index:50;${ring}}[class*="sidebarList_"]{position:relative;border-top-left-radius:0!important;border-left-color:transparent!important}[class*="sidebarList_"] [class*="scroller_"]{clip-path:inset(0 0 12px 0)}[class*="stack_"][class*="scroller_"]{clip-path:inset(0 0 16px 0)}[class*="panels_"]::before{content:"";position:absolute;left:64px;bottom:100%;height:48px;width:${w}px;background:${c};pointer-events:none;z-index:60}[class*="sidebarList_"]::before{content:"";position:absolute;left:0;top:0;bottom:64px;width:${w}px;background:${c};pointer-events:none;z-index:60}#mp-header{anchor-name:--mp-card}[class*="membersWrap_"]{position:relative}[class*="membersWrap_"]::after{content:"";position:absolute;left:0;right:0;bottom:0;top:anchor(--mp-card bottom,0px);pointer-events:none;z-index:50;box-sizing:border-box!important;border:0 solid ${c}!important;border-width:0 ${w}px ${w}px 0!important;border-bottom-right-radius:${rad}px!important;box-shadow:inset -9px 0 9px -9px ${c},inset 0 -9px 9px -9px ${c}!important}[class*="panels_"]::after{content:"";position:absolute;left:-8px;right:-8px;top:0;height:0;border-top:${w}px solid ${c};pointer-events:none;z-index:60}[class*="search_i16Ad0"]{box-shadow:none!important;border-radius:${rad}px!important}[class*="search_"][class*="bWCaDq"]{box-sizing:border-box!important;width:240px!important;margin-left:12px!important;position:relative!important;left:8px!important;height:28px!important;box-shadow:inset 0 0 0 ${w}px ${c}!important;border-radius:${rad}px!important}[class*="form_"][class*="formWithLoadedChatInput"]::before{display:none!important}[class*="channelTextArea"]{position:relative!important;border-radius:${rad}px!important}[class*="channelTextArea"]::after{content:"";position:absolute;inset:0;border-radius:${rad}px;box-shadow:inset 0 0 0 ${w}px ${c};pointer-events:none;z-index:5}[class*="channelTextArea"] [class*="scrollableContainer"]{border:none!important;box-shadow:none!important}[class*="chatTypingGradient"],[class*="chatGradient"]{background:none!important}[class*="chatContent_"]{position:relative}[class*="chatContent_"]::after{content:"";position:absolute;inset:0;border-radius:${rad}px;${ring};pointer-events:none;z-index:50}[class*="chatContent_"]:not(:last-child)::after{border-bottom-right-radius:0}[class*="panels_"]>[class*="container_"]{position:relative}[class*="panels_"]{background:transparent!important;border-color:transparent!important;box-shadow:none!important}` + this.uiFrameShapeCss(c, w);
  }

  // key, name, corner radius
  FR_SHAPES = [["round", "Rounded", 10], ["sharp", "Sharp", 0], ["cut", "Cut corners", 8], ["corners", "Corners only", 0], ["tech", "Tech", 0], ["double", "Double", 8], ["dashed", "Dashed", 8], ["neon", "Neon", 10], ["fade", "Fade", 10], ["duo", "Two colors", 10]];

  // every shape after Rounded and Sharp draws its own line over the same areas (big = the side lists and the chat, small = the message box and the search box)
  uiFrameShapeCss(c, w) {
    const k = this.settings.uiFrShape, mix = p => `color-mix(in srgb,${c} ${p}%,transparent)`, duo = "#b04dff", bright = `color-mix(in srgb,${c} 45%,white)`;
    const corners = (len, th) => ["0 0", "100% 0", "0 100%", "100% 100%"].flatMap(p => [[len, th], [th, len]].map(([a, b]) => `linear-gradient(${c},${c}) ${p}/${a}px ${b}px no-repeat`)).join(",");
    const cut = n => { const ring = (o, q) => { const i = o + q + "px", a = o + "px", j = `calc(100% - ${o + q}px)`, e = `calc(100% - ${o}px)`; return `${i} ${a},${j} ${a},${e} ${i},${e} ${j},${j} ${e},${i} ${e},${a} ${j},${a} ${i},${i} ${a}`; }; return `polygon(evenodd,${ring(0, n)},${ring(w, n - w * 0.586)},${n}px 0px)`; }; // the slanted sides stay as thick as the straight ones
    const LOOK = {
      cut: s => ({ "border-radius": 0, background: c, "clip-path": cut(s ? 8 : 14) }),
      corners: s => ({ background: corners(s ? 12 : 30, w + 1) }),
      tech: s => ({ background: corners(s ? 10 : 24, w + 2), "box-shadow": `inset 0 0 0 1px ${mix(45)}` }),
      double: () => ({ border: `${w}px solid ${c}`, outline: `${w}px solid ${mix(55)}`, "outline-offset": -2 * w - 3 + "px" }),
      dashed: () => ({ border: `${w + 0.5}px dashed ${c}` }),
      neon: s => ({ "box-shadow": `inset 0 0 0 ${w}px ${bright},inset 0 0 ${s ? 6 : 9}px ${c},inset 0 0 ${s ? 12 : 26}px ${mix(60)}` }),
      fade: () => ({ border: `${w + 0.5}px solid ${c}`, "mask-image": "linear-gradient(115deg,#000 0,transparent 42%,transparent 58%,#000 100%)" }),
      duo: () => ({ padding: w + 0.5 + "px", background: `linear-gradient(135deg,${c},${duo})`, mask: "linear-gradient(#000 0 0) content-box exclude,linear-gradient(#000 0 0)" })
    }[k];
    if (!LOOK) return "";
    const box = s => Object.entries({ "box-shadow": "none", background: "none", ...LOOK(s) }).map(([p, v]) => `${p}:${v}!important`).join(";"), line = (sel, css) => `${sel}{${css}}`;
    const search = '[class*="search_"][class*="bWCaDq"]', V = '[class*="panels_"]::before,[class*="sidebarList_"]::before', H = '[class*="panels_"]::after', M = '[class*="membersWrap_"]::after';
    const paint = { dashed: d => `repeating-linear-gradient(${d},${c} 0 6px,transparent 6px 11px)`, duo: d => `linear-gradient(${d},${c},${duo})`, neon: () => bright }[k], dim = { corners: 0.22, tech: 0.45, fade: 0.4 }[k];
    return line('[class*="sidebar_"]::after,[class*="chatContent_"]::after', box(false))
      + line(search, "box-shadow:none!important") + line(search + "::after", 'content:"";position:absolute;inset:0;pointer-events:none;z-index:5;border-radius:inherit')
      + line('[class*="channelTextArea"]::after,' + search + "::after", box(true))
      + (paint ? line(V, "background:" + paint("180deg")) + line(H, `border:0;height:${w}px;background:${paint("90deg")}`) : "")
      + (k === "neon" ? line(V + "," + H, `box-shadow:0 0 6px ${c}`) : "") + (dim ? line(V + "," + H, "opacity:" + dim) + line(M, `border-color:${mix(dim * 100)}!important`) : "")
      + ({ dashed: line(M, "border-style:dashed!important;box-shadow:none!important"), neon: line(M, `border-color:${bright}!important;box-shadow:inset -14px 0 14px -9px ${c},inset 0 -14px 14px -9px ${c}!important`), duo: line(M, `border-bottom-color:${duo}!important`) }[k] || "");
  }

  // Overrides Discord's CSS variables with our --mp-* variables (set live on <html>).
  themeCss() {
    return `.theme-dark,.theme-light,.theme-darker,.theme-midnight,:root{
--background-primary:var(--mp-bg1);--background-secondary:var(--mp-bg2);--background-secondary-alt:var(--mp-bg2);--background-tertiary:var(--mp-bg3);
--background-floating:var(--mp-float);--background-nested-floating:var(--mp-float);--background-mobile-primary:var(--mp-bg1);--background-mobile-secondary:var(--mp-bg2);
--background-modifier-hover:color-mix(in srgb,var(--mp-hover) 70%,transparent);--background-modifier-selected:var(--mp-sel);
--background-modifier-active:color-mix(in srgb,var(--mp-sel) 80%,transparent);--background-modifier-accent:color-mix(in srgb,var(--mp-muted) 20%,transparent);
--chat-background:var(--mp-bg1);--chat-background-default:var(--mp-bg1);--channeltextarea-background:var(--mp-input);--input-background:var(--mp-input);
--bg-base-primary:var(--mp-bg1);--bg-base-secondary:var(--mp-bg2);--bg-base-tertiary:var(--mp-bg3);
--background-base-low:var(--mp-bg2);--background-base-lower:var(--mp-bg2);--background-base-lowest:var(--mp-bg3);--bg-overlay-app-frame:var(--mp-bg3);--bg-app-frame:var(--mp-bg3);--app-frame-background:var(--mp-bg3);
--background-surface-high:var(--mp-float);--background-surface-higher:var(--mp-float);--background-surface-highest:var(--mp-float);
--bg-surface-overlay:var(--mp-float);--bg-overlay-1:var(--mp-bg2);--bg-overlay-2:var(--mp-bg2);--bg-overlay-3:var(--mp-bg1);
--header-primary:var(--mp-text);--header-secondary:var(--mp-muted);--text-normal:var(--mp-text);--text-default:var(--mp-text);
--text-muted:var(--mp-muted);--text-subtle:var(--mp-muted);
--interactive-normal:var(--mp-muted);--interactive-hover:var(--mp-text);--interactive-active:var(--mp-text);--interactive-muted:color-mix(in srgb,var(--mp-muted) 55%,transparent);
--brand-500:var(--mp-accent);--brand-experiment:var(--mp-accent);--brand-experiment-560:var(--mp-accent);--button-filled-brand-background:var(--mp-accent);
--text-brand:color-mix(in srgb,var(--mp-accent) 70%,white);
--scrollbar-thin-thumb:color-mix(in srgb,var(--mp-muted) 35%,transparent);--scrollbar-auto-thumb:color-mix(in srgb,var(--mp-muted) 35%,transparent);
--scrollbar-auto-track:transparent;--scrollbar-thin-track:transparent}
body,#app-mount{background:var(--mp-bg3)!important}
[class*="sidebar_"],[class*="guilds_"],[class*="guilds_"] [class*="scroller_"],nav[aria-label*="Servers"],[class*="titleBar_"],[class*="bar_"][class*="typeWindows"]{background:var(--mp-bg3)!important}
[class*="chatContent_"],[class*="chat_"]{background:var(--mp-bg1)!important}
[class*="channelTextArea_"]{background:var(--mp-input)!important}
`;
  }

  octPoly(n) {
    return `polygon(${n}px 0,calc(100% - ${n}px) 0,100% ${n}px,100% calc(100% - ${n}px),calc(100% - ${n}px) 100%,${n}px 100%,0 calc(100% - ${n}px),0 ${n}px)`;
  }

  uiCss() {
    const w = this.clampW(this.settings?.memberWidth);
    const z = this.sz();
    // stat frames: width 0 = auto = fill the column (the three columns share the row and adapt to the text sizes)
    const wd = w => (w ? `width:${Math.max(40, w)}px` : "width:100%");
    // independence: every frame / part keeps the layout footprint of its DEFAULT size (a "slot"); a bigger or smaller one gets the
    // opposite margin, so it grows / shrinks around the center of its slot and never pushes or pulls anything else
    const D = this.DEFAULT_SIZES, m2 = (d, v, f = 1) => (((d - v) * f) / 2).toFixed(2) + "px";
    const topH = Math.max(D.iconH, D.clockH);
    const stt = this.settings, slotN = 26 + 2 * z.lineW, slotC = D.chanS * 1.25 + (stt.frameChan && !stt.glassCard && stt.shape !== "oct" ? 2 : 0);
    const statCss = [["total", "mem"], ["online", "on"], ["offline", "off"]].map(([c, p]) =>
      `#mp-header .mp-stat.${c} .mp-word{font-size:${z[p + "LabS"]}px;margin-block:${m2(D[p + "LabS"], z[p + "LabS"], 1.1)};transform:translate(${z[p + "LabX"]}px,${z[p + "LabY"]}px);color:var(--mp-labC)}
#mp-header .mp-stat.${c} .mp-ico{width:${z[p + "IcoS"]}px;height:${z[p + "IcoS"]}px;margin:${m2(D[p + "IcoS"], z[p + "IcoS"])};transform:translate(${z[p + "IcoX"]}px,${z[p + "IcoY"]}px)}
#mp-header .mp-stat.${c} .mp-num{font-size:${z[p + "NumS"]}px;margin-block:${m2(D[p + "NumS"], z[p + "NumS"], 1.1)};transform:translate(${z[p + "NumX"]}px,${z[p + "NumY"]}px)}`).join("\n");
    // octagon (cut corners) polygons used by the neon boxes
    const oct = n => this.octPoly(n);
    // server icon: the picture is a % of its frame (>100% zooms in and is cropped by the frame)
    const ip = Math.max(8, (Math.min(z.iconW, z.iconH) - 2 * z.lineW) * z.iconP / 100);
    return `[class*="membersWrap_"]{width:${w}px!important;min-width:${w}px!important;max-width:${w}px!important;display:flex!important;flex-direction:column;overflow:hidden}
[class*="membersWrap_"]>[class*="members_"]{flex:1 1 auto;min-height:0;width:100%!important;min-width:0!important;max-width:100%!important}
[class*="membersWrap_"] [class*="member_"]{max-width:none!important;min-width:0!important;box-sizing:border-box}
[class*="membersWrap_"] [class*="member_"] [class*="content_"],[class*="membersWrap_"] [class*="member_"] [class*="layout_"]{min-width:0!important;max-width:100%!important}

#mp-header{position:relative;box-sizing:border-box;width:100%;max-width:100%;height:120px;min-height:120px;flex:none;overflow:hidden;color:#fff;font-family:inherit;background:linear-gradient(135deg,var(--mp-hg1),var(--mp-hg2))}
#mp-header .mp-bg{position:absolute;inset:0;background-size:cover;background-position:center;background-repeat:no-repeat}
#mp-header .mp-dim{position:absolute;inset:0;background:#000;opacity:0}
.mp-abg{position:absolute;inset:0;z-index:-1;pointer-events:none;overflow:hidden}
.mp-abi{position:absolute;inset:0;background-size:cover;background-position:center;background-repeat:no-repeat}
.mp-abi video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.mp-abd{position:absolute;inset:0;background:#000;opacity:0}
#mp-header .mp-frame{position:absolute;inset:0;pointer-events:none;box-shadow:inset 0 0 0 1.5px var(--mp-border),inset 0 0 12px color-mix(in srgb,var(--mp-border) 45%,transparent)}
#mp-header .mp-body{position:relative;box-sizing:border-box;height:100%;padding:6px;display:flex;flex-direction:column;justify-content:space-between;gap:8px}
#mp-header[data-rs=fixed] .mp-body{justify-content:space-between;width:${this.settings.fixedW}px;max-width:none;position:absolute;right:0;top:0}

#mp-header .mp-top{display:flex;align-items:center;gap:6px;height:50px;flex:none;min-width:0}
#mp-header .mp-fw{--mpc:var(--mp-frame);flex:none;width:46px;height:46px}
#mp-header .mp-fo{box-sizing:border-box;width:100%;height:100%;padding:2px;background:var(--mpc);clip-path:${oct(9)}}
#mp-header .mp-fi{position:relative;overflow:hidden;width:100%;height:100%;background:#070b14;clip-path:${oct(7.5)}}
#mp-header .mp-icon{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
#mp-header .mp-init{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-weight:900;font-size:20px;color:var(--mp-nameC)}
#mp-header .mp-title{flex:1 1 auto;min-width:0;font-weight:900;font-size:16px;line-height:20px;letter-spacing:.02em;--mpc:var(--mp-nameC);color:var(--mpc);text-shadow:0 0 6px color-mix(in srgb,var(--mpc) 50%,transparent),0 1px 2px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#mp-header .mp-titlebox{flex:0 1 auto;min-width:0;margin-inline:auto;display:flex;flex-direction:column;justify-content:center;gap:1px}
#mp-header .mp-titlebox .mp-title{flex:none}
#mp-header .mp-namebox{--mpc:var(--mp-frame);flex:none;align-self:flex-start;max-width:100%;min-width:0}
#mp-header .mp-chan{align-self:flex-start;max-width:100%;box-sizing:border-box;font-weight:700;line-height:1.25;--mpc:var(--mp-chanC);color:var(--mpc);text-shadow:0 1px 2px #000;white-space:nowrap;overflow:visible;min-height:0;text-overflow:ellipsis}
#mp-header .mp-chan.fr{border:1px solid var(--mpc);border-radius:10px;padding:0 8px;background:color-mix(in srgb,var(--mpc) 16%,rgba(7,11,26,.55));box-shadow:0 0 5px color-mix(in srgb,var(--mpc) 45%,transparent)}
@keyframes mpblink{0%,49%{opacity:1}50%,100%{opacity:0}}
#mp-header .mp-colon.blink{animation:mpblink 1s linear infinite}
html.mp-eco *,html.mp-eco *::before,html.mp-eco *::after{animation-play-state:paused!important}
#mp-header .mp-gear{position:absolute;z-index:3;box-sizing:border-box;padding:2px;border:1px solid color-mix(in srgb,var(--mp-frame) 70%,transparent);border-radius:5px;background:rgba(0,0,0,.4);color:var(--mp-clockC);cursor:pointer}
#mp-header[data-gear=tr] .mp-gear{top:3px;right:3px}
#mp-header[data-gear=tl] .mp-gear{top:3px;left:3px}
#mp-header[data-gear=br] .mp-gear{bottom:3px;right:3px}
#mp-header[data-gear=bl] .mp-gear{bottom:3px;left:3px}
#mp-header .mp-gear:hover{background:rgba(255,255,255,.2)}
#mp-header .mp-gear svg{width:100%;height:100%;display:block}

#mp-header .mp-bo{box-sizing:border-box;width:100%;height:100%;padding:1.5px;background:var(--mpc);clip-path:${oct(8)}}
#mp-header .mp-bi{box-sizing:border-box;width:100%;height:100%;display:flex;align-items:center;gap:6px;padding:0 7px;background:linear-gradient(135deg,color-mix(in srgb,var(--mpc) 24%,#04070e),color-mix(in srgb,var(--mpc) 6%,#04070e));clip-path:${oct(6.5)}}

#mp-header .mp-fw.nof{filter:none}
#mp-header .mp-fw.nof .mp-fo{background:transparent;clip-path:none;padding:0}
#mp-header .mp-fw.nof .mp-fi{background:transparent;clip-path:none}
#mp-header .mp-fw.nof .mp-icon{border-radius:8px}
#mp-header.mono .mp-time{font-family:Consolas,"Courier New",monospace;letter-spacing:.5px}
#mp-header .mp-sg{display:inline-block;height:.76em;width:auto;aspect-ratio:60/96;margin:0 .035em;vertical-align:baseline;overflow:visible;fill:currentColor;filter:drop-shadow(0 1px 1px #000a) drop-shadow(0 0 .13em color-mix(in srgb,var(--mpc) 55%,transparent))}
#mp-header .mp-sg.c{aspect-ratio:24/96;margin:0}
#mp-header .mp-sg .off{opacity:.1}
#mp-header .mp-analog{display:none;flex:none}
#mp-header .mp-clock.an{flex-direction:row;gap:5px;flex-wrap:wrap;align-content:center;justify-content:center}
#mp-header .mp-clock.an .mp-time{display:none}
#mp-header .mp-clock.an .mp-analog{display:block}
#mp-header .mp-clock.an .mp-date{display:flex;flex-direction:column;line-height:11px;text-align:left}
#mp-header .mp-clock.an .mp-ds{display:none}
#mp-header .mp-clock.an .mp-temp{flex-basis:100%;text-align:center}
#mp-header .mp-an-face{fill:none;stroke:color-mix(in srgb,var(--mpc) 75%,white);stroke-width:3.5}
#mp-header .mp-an-t{stroke:color-mix(in srgb,var(--mpc) 60%,white);stroke-width:3;stroke-linecap:round}
#mp-header .mp-an-h{stroke:color-mix(in srgb,var(--mpc) 20%,white);stroke-width:7;stroke-linecap:round}
#mp-header .mp-an-m{stroke:color-mix(in srgb,var(--mpc) 20%,white);stroke-width:5;stroke-linecap:round}
#mp-header .mp-an-s{stroke:var(--mp-nameC);stroke-width:2.5;stroke-linecap:round}
#mp-header .mp-an-c{fill:var(--mp-nameC)}
#mp-header .mp-box.nof{filter:none}
#mp-header .mp-box.nof .mp-bo{background:transparent;clip-path:none;padding:0}
#mp-header .mp-box.nof .mp-bi{background:transparent;clip-path:none}
#mp-header .mp-pf{position:absolute;inset:0;z-index:2;pointer-events:none;box-sizing:border-box}
#mp-header>.mp-pf{z-index:0}
#mp-header .mp-box>.mp-pf,#mp-header .mp-chan>.mp-pf{z-index:-1}
#mp-header .mp-me .bd{z-index:3}
#mp-header.mp-pic{clip-path:none!important;border-radius:0!important;box-shadow:none!important}
#mp-header.mp-pic>.mp-frame{display:none!important}
#mp-header .mp-me.mp-pic{box-shadow:none!important;border-radius:0!important}
#mp-header .mp-box.mp-pic,#mp-header .mp-fw.mp-pic,#mp-header .mp-chan.mp-pic{position:relative;isolation:isolate;filter:none!important}
#mp-header .mp-box.mp-pic::before,#mp-header .mp-box.mp-pic::after,#mp-header .mp-box.mp-pic .mp-bo::before,#mp-header .mp-box.mp-pic .mp-bo::after,#mp-header .mp-box.mp-pic .mp-bi::before,#mp-header .mp-box.mp-pic .mp-bi::after,#mp-header .mp-fw.mp-pic::before,#mp-header .mp-fw.mp-pic::after,#mp-header .mp-fw.mp-pic .mp-fo::before,#mp-header .mp-fw.mp-pic .mp-fo::after,#mp-header .mp-fw.mp-pic .mp-fi::before,#mp-header .mp-fw.mp-pic .mp-fi::after{display:none!important}
#mp-header .mp-box.mp-pic .mp-bo,#mp-header .mp-box.mp-pic .mp-bi,#mp-header .mp-fw.mp-pic .mp-fo,#mp-header .mp-fw.mp-pic .mp-fi,#mp-header .mp-chan.mp-pic{background:none!important;clip-path:none!important;box-shadow:none!important;border-color:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
#mp-header .mp-fw.mp-pic .mp-fi{clip-path:inset(calc(var(--mp-pt,0px)*.35))!important}
#mp-header .mp-ipic{background:var(--mp-ip) center/contain no-repeat!important}
#mp-header .mp-ico.mp-ipic{filter:none!important}
#mp-header .mp-ipic>*{display:none!important}
#mp-header .mp-tower.mp-ipic[data-st=loading]{filter:drop-shadow(0 0 3px #f5b942)}
#mp-header .mp-tower.mp-ipic[data-st=error]{filter:drop-shadow(0 0 3px #ff5c5c)}
#mp-header .mp-box.nof .mp-word,#mp-header .mp-box.nof .mp-date,#mp-header .mp-box.nof .mp-temp{text-shadow:0 1px 3px #000}
#mp-header .mp-clockbox{--mpc:var(--mp-clockC);flex:none;width:86px;height:44px}
#mp-header .mp-clock{flex-direction:column;justify-content:center;align-items:center;gap:1px;padding:0 4px}
#mp-header .mp-time{display:flex;align-items:baseline;gap:2px;line-height:18px;font-weight:800;font-size:17px;color:color-mix(in srgb,var(--mpc) 55%,white);text-shadow:0 0 6px color-mix(in srgb,var(--mpc) 60%,transparent);white-space:nowrap}
#mp-header .mp-ap{font-size:8px;font-weight:800;line-height:8px;opacity:.9}
#mp-header .mp-date{font-size:9.5px;line-height:11px;font-weight:700;color:color-mix(in srgb,var(--mpc) 70%,white);white-space:nowrap}
#mp-header .mp-temp{font-size:9.5px;line-height:11px;font-weight:700;color:color-mix(in srgb,var(--mpc) 70%,white);white-space:nowrap}

#mp-header .mp-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;height:52px;flex:none}
#mp-header .mp-stat{min-width:0;height:100%;width:100%;justify-self:center;align-self:center}
#mp-header .mp-stat.total{--mpc:var(--mp-memberC)}
#mp-header .mp-stat.online{--mpc:var(--mp-online)}
#mp-header .mp-stat.offline{--mpc:var(--mp-offline)}
#mp-header .mp-ico{flex:none;width:18px;height:18px;display:block;color:color-mix(in srgb,var(--mpc) 75%,white)}
#mp-header .mp-stat.online .mp-ico{filter:drop-shadow(0 0 4px var(--mpc))}
#mp-header .mp-st{display:flex;flex-direction:column;flex:1 1 0;min-width:0;line-height:1.1}
#mp-header .mp-st>*{flex:none}
#mp-header .mp-word{font-size:10px;font-weight:700;color:#e3e9f7;white-space:nowrap}
#mp-header .mp-num{font-size:17px;font-weight:800;color:color-mix(in srgb,var(--mpc) 80%,white);text-shadow:0 0 6px color-mix(in srgb,var(--mpc) 55%,transparent);white-space:nowrap}

#mp-header{height:${z.cardH}px;min-height:${z.cardH}px}
#mp-header .mp-top{height:${topH}px}
#mp-header .mp-fw{width:${z.iconW}px;height:${z.iconH}px;margin:${m2(D.iconH, z.iconH)} ${m2(D.iconW, z.iconW)}}
#mp-header .mp-title{font-size:${z.nameS}px}
#mp-header .mp-gear{width:${z.gearS}px;height:${z.gearS}px}
#mp-header .mp-clockbox{width:${z.clockW}px;min-width:0;height:${z.clockH}px;margin:${m2(D.clockH, z.clockH)} ${m2(D.clockW, z.clockW)}}
#mp-header .mp-time{font-size:${z.timeS}px;line-height:${(z.timeS * 1.1).toFixed(1)}px;margin-block:${m2(D.timeS, z.timeS, 1.1)}}
#mp-header .mp-ap{font-size:${z.apS}px;line-height:${z.apS}px;transform:translate(${z.apX}px,${z.apY}px)}
#mp-header .mp-date{font-size:${z.dateS}px;line-height:${(z.dateS * 1.15).toFixed(1)}px;margin-block:${m2(D.dateS, z.dateS, 1.15)}}
#mp-header .mp-clock.an .mp-date{margin-block:0}
#mp-header .mp-temp{font-size:${z.tempS}px;line-height:${(z.tempS * 1.15).toFixed(1)}px;margin-block:${m2(D.tempS, z.tempS, 1.15)}}
#mp-header .mp-stats{height:${Math.max(D.memH, D.onH, D.offH)}px;grid-template-rows:minmax(0,1fr);align-items:center;justify-content:center}
#mp-header .mp-stat.total{height:${z.memH}px;${wd(z.memW)}}
#mp-header .mp-stat.online{height:${z.onH}px;${wd(z.onW)}}
#mp-header .mp-stat.offline{height:${z.offH}px;${wd(z.offW)}}

${this.styleCss()}
#mp-header .mp-analog{width:${z.analogS}px;height:${z.analogS}px;margin:${m2(D.analogS, z.analogS)}}
${statCss}
${this.settings.autoFit ? "" : "#mp-header .mp-st{flex:1 0 auto;min-width:max-content}"}
#mp-header .mp-bg,.mp-abi{transform:translate(${z.bgX}px,${z.bgY}px) scale(${z.bgZ / 100});filter:blur(${Number(this.settings.bgBlur) || 0}px);${(Number(this.settings.bgBlur) || 0) > 0 ? `inset:-${2 * Number(this.settings.bgBlur)}px;` : ""}}
#mp-header .mp-fw{transform:translate(calc(${z.iconX}px + var(--mp-sx,0px)),calc(${z.iconY}px + var(--mp-sy,0px)))}
#mp-header .mp-icon{inset:auto;top:50%;left:50%;width:${ip.toFixed(1)}px;height:${ip.toFixed(1)}px;transform:translate(calc(-50% + ${z.iconPX}px),calc(-50% + ${z.iconPY}px))}
#mp-header .mp-init{font-size:${Math.round(ip * 0.42)}px;transform:translate(${z.iconPX}px,${z.iconPY}px)}
#mp-header .mp-title{transform:translate(${z.nameX}px,${z.nameY}px)}
#mp-header .mp-time{transform:translate(${z.timeX}px,${z.timeY}px)}
#mp-header .mp-date{transform:translate(${z.dateX}px,${z.dateY}px)}
#mp-header .mp-temp{transform:translate(${z.tempX}px,${z.tempY}px)}
#mp-header .mp-analog{transform:translate(${z.anX}px,${z.anY}px)}
#mp-header .mp-titlebox{flex:1 1 0;min-width:0;margin-inline:0;padding:0;align-items:center}
#mp-header .mp-namebox{align-self:center;${z.nameW ? `width:${z.nameW}px;max-width:none;` : "max-width:calc(var(--mp-cw,240px) - 12px);width:max-content;"}${z.nameH ? `height:${z.nameH}px;margin-block:${m2(slotN, z.nameH)};` : `height:${slotN}px;`}transform:translate(${z.nameBX}px,${z.nameBY}px)}
#mp-header .mp-namebox .mp-bo{height:100%}
#mp-header .mp-namebox .mp-bi{padding:3px 2px;justify-content:safe center;overflow:visible}
#mp-header .mp-namebox .mp-title{flex:none;min-width:0;max-width:100%;margin-inline:auto;overflow:hidden;text-overflow:ellipsis}
#mp-header .mp-namebox.nof .mp-title,#mp-header .mp-chan:not(.fr) .mp-ct{max-width:calc(var(--mp-cw,240px) - 12px)} /* no frame to see: a long name is not cut at the frame's width */
#mp-header .mp-namebox:not(.nof) .mp-bi{padding-inline:10px}
#mp-header .mp-namebox.nof .mp-bi{padding:0}
#mp-header .mp-chan .mp-ct{display:block;flex:none;min-width:0;max-width:100%;margin-inline:auto;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transform:translate(${z.chanTX}px,${z.chanTY}px)}
#mp-header .mp-chan{font-size:${z.chanS}px;align-self:center;${z.chanW ? `width:${z.chanW}px;max-width:none;` : "width:max-content;max-width:calc(var(--mp-cw,240px) - 12px);"}margin-block:${z.chanH ? m2(slotC, z.chanH) : m2(D.chanS, z.chanS, 1.25)};transform:translate(${z.chanX}px,${z.chanY}px);${z.chanH ? `height:${z.chanH}px;display:flex;align-items:center;justify-content:safe center;` : ""}}
#mp-header .mp-clockbox{transform:translate(calc(${z.clockX}px + var(--mp-sx,0px)),calc(${z.clockY}px + var(--mp-sy,0px)))}
#mp-header .mp-stat.total{transform:translate(calc(${z.memX}px + var(--mp-sx,0px)),calc(${z.memY}px + var(--mp-sy,0px)))}
#mp-header .mp-stat.online{transform:translate(calc(${z.onX}px + var(--mp-sx,0px)),calc(${z.onY}px + var(--mp-sy,0px)))}
#mp-header .mp-stat.offline{transform:translate(calc(${z.offX}px + var(--mp-sx,0px)),calc(${z.offY}px + var(--mp-sy,0px)))}

${this.textCss()}
${this.glassCardCss()}
${this.i3dCss()}
${this.fxCss()}
${this.fillCss()}
${this.cardShapeCss()}
${this.chanShapeCss()}
${this.cardButtonsCss()}
${this.edModeCss()}
${this.paintCss()}
.mp-panel .mp-btn{padding:8px 16px;border:none;border-radius:6px;background:var(--brand-500,#5865f2);color:#fff;font-weight:700;cursor:pointer;align-self:flex-start}

/* ---- settings window: wide, tabbed, movable (no dark backdrop, so the card stays visible) ---- */
#mp-overlay,#mp-overlay *{-webkit-app-region:no-drag}
#mp-overlay{position:fixed;inset:0;z-index:100000;pointer-events:none;font-family:var(--font-primary,sans-serif)}
#mp-dialog{pointer-events:auto;position:fixed;left:24px;top:24px;box-sizing:border-box;width:min(920px,66vw);height:min(620px,86vh);min-width:min(620px,98vw);min-height:320px;max-width:98vw;max-height:98vh;resize:both;overflow:hidden;display:flex;flex-direction:column;border-radius:12px;background:var(--mp-float);color:var(--mp-text);box-shadow:0 14px 44px rgba(0,0,0,.65);border:1px solid color-mix(in srgb,var(--mp-muted) 28%,transparent)}
#mp-dialog .mp-dhead{flex:none;display:flex;align-items:center;gap:8px;padding:8px 12px;cursor:move;user-select:none;background:color-mix(in srgb,var(--mp-bg3) 85%,transparent);border-bottom:1px solid color-mix(in srgb,var(--mp-muted) 22%,transparent)}
#mp-dialog h2{margin:0;font-size:16px;font-weight:800;color:var(--mp-text)}
#mp-dialog .mp-hint{font-size:11px;color:var(--mp-muted);white-space:nowrap}
#mp-dialog .mp-hb{flex:none;width:26px;height:26px;padding:0;border:none;border-radius:5px;background:color-mix(in srgb,var(--mp-muted) 25%,transparent);color:var(--mp-text);font-size:14px;cursor:pointer}
#mp-dialog .mp-hb:hover{background:color-mix(in srgb,var(--mp-accent) 60%,transparent)}
#mp-dialog .mp-dbody{flex:1 1 auto;min-height:0;display:flex}
#mp-dialog .mp-tabs{flex:none;width:168px;box-sizing:border-box;padding:10px 8px;display:flex;flex-direction:column;gap:4px;overflow:auto;border-right:1px solid color-mix(in srgb,var(--mp-muted) 22%,transparent)}
#mp-dialog .mp-tab{text-align:left;padding:9px 12px;border:none;border-radius:6px;background:transparent;color:var(--mp-muted);font-weight:700;font-size:13px;cursor:pointer}
#mp-dialog .mp-tab:hover{background:var(--mp-hover);color:var(--mp-text)}
#mp-dialog .mp-tab.on{background:var(--mp-sel);color:var(--mp-text)}
#mp-dialog .upx-n{float:right;min-width:18px;height:18px;padding:0 4px;box-sizing:border-box;border:1.5px solid #2ee87f;border-radius:9px;color:#2ee87f;font-size:11px;line-height:15px;text-align:center}
@keyframes upxOn{0%,100%{color:#2ee87f}50%{color:var(--mp-muted)}}
#mp-dialog .mp-tab.upg{animation:upxOn 1.8s ease-in-out infinite;animation-play-state:running!important}
#mp-dialog .ob{--g:#2ee87f;--b:#2f8bff;--p:#b13dff;color:var(--mp-text);font-family:var(--font-primary,sans-serif)}
#mp-dialog .ob *{box-sizing:border-box;animation-play-state:running!important}
#mp-dialog .ob-hero{position:relative;display:flex;align-items:center;gap:6px;min-height:204px;border-radius:16px;overflow:hidden;color:#eef2ff;background:radial-gradient(circle at 128px 50%,#1c2a78 0,#0d1440 38%,#070a20 78%)}
#mp-dialog .ob-st{position:relative;flex:none;width:236px;height:200px;margin-left:10px}
#mp-dialog .ob-st>svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:none}
#mp-dialog .ob-r1{stroke:url(#obG);stroke-width:1.6;opacity:.85}#mp-dialog .ob-r2{stroke:url(#obG);stroke-width:1;opacity:.3}
#mp-dialog .ob-flow{stroke:#3d9bff;stroke-linecap:round;animation:obFlow 18s linear infinite}#mp-dialog .ob-flow:nth-child(n+6){stroke:#9ad3ff}#mp-dialog .ob-met{filter:drop-shadow(0 0 3px #2f8bffcc)}
#mp-dialog .ob-core{position:absolute;z-index:2;left:78px;top:58px;width:80px;height:80px;object-fit:contain;animation:obCore 4s ease-in-out infinite}
#mp-dialog .ob-pr{stroke:var(--g);stroke-width:3.4;stroke-linecap:round;stroke-dasharray:352;stroke-dashoffset:352;transform:rotate(-90deg);transform-origin:118px 98px}
#mp-dialog .ob-wave{position:absolute;z-index:1;left:58px;top:38px;width:120px;height:120px;border-radius:50%;border:2px solid var(--g);opacity:0;pointer-events:none}
#mp-dialog .ob-n{position:absolute;left:0;top:0;width:32px;height:32px;border:0;padding:0;border-radius:50%;display:grid;place-items:center;cursor:pointer;color:#fff;font:800 13px/1 var(--font-primary,sans-serif);offset-rotate:0deg;offset-anchor:50% 50%;offset-position:0 0;animation:obGo 48s linear infinite;animation-delay:calc(48s * var(--o));background:var(--c)}
#mp-dialog .ob-n svg{width:18px;height:18px;display:block}
#mp-dialog .ob-st:hover .ob-n{animation-play-state:paused!important}
#mp-dialog .ob-n.up::before,#mp-dialog .ob-n.up::after{content:"";position:absolute;inset:-4px;border-radius:50%;border:2px solid var(--g)}
#mp-dialog .ob-n.up::after{animation:obPing 1.9s ease-out infinite}
#mp-dialog .ob-n.wk{background:var(--g)}
#mp-dialog .ob-tx{position:relative;flex:1 1 auto;min-width:0;padding:16px 18px 16px 4px}
#mp-dialog .ob-ck{font-size:13px;font-weight:700;color:#a9b8ea;font-variant-numeric:tabular-nums}
#mp-dialog .ob-ti{margin:3px 0 4px;font-size:23px;line-height:1.15;font-weight:800;text-wrap:balance}
#mp-dialog .ob-la{font-size:12px;color:#a9b8ea}#mp-dialog .ob-la b{color:#eef2ff}
#mp-dialog .ob-bs{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}
#mp-dialog .ob-b{position:relative;overflow:hidden;border:0;border-radius:9px;padding:8px 15px;font-family:inherit;font-size:12.5px;line-height:1.3;font-weight:700;color:#fff;background:#2a6bff;cursor:pointer;white-space:nowrap;transition:transform .15s,filter .15s}
#mp-dialog .ob-b:hover{filter:brightness(1.14)}#mp-dialog .ob-b:active{transform:scale(.95)}#mp-dialog .ob-b:disabled{opacity:.5;cursor:default}
#mp-dialog .ob-b.go{background:#16b862;color:#03150b}#mp-dialog .ob-b.q{background:#ffffff1f;color:#eef2ff}
#mp-dialog .ob-b.go::after{content:"";position:absolute;top:0;bottom:0;left:-60%;width:40%;background:linear-gradient(100deg,transparent,#ffffff80,transparent);animation:obSheen 3.4s ease-in-out infinite}
#mp-dialog .ob-l{margin-top:10px;display:grid;gap:7px}
#mp-dialog .ob-w{position:relative;overflow:hidden;display:grid;grid-template-columns:36px minmax(0,1fr) auto;gap:3px 12px;align-items:center;padding:11px 13px;border-radius:13px;background:color-mix(in srgb,var(--mp-bg3) 55%,transparent);transition:background .3s}
#mp-dialog .ob-w.up{background:color-mix(in srgb,#23a55a 16%,transparent)}#mp-dialog .ob-w.hi{background:color-mix(in srgb,var(--c) 34%,transparent)}
#mp-dialog .ob-i{width:36px;height:36px;border-radius:11px;display:grid;place-items:center;background:var(--c)}#mp-dialog .ob-i svg{width:21px;height:21px;display:block}#mp-dialog .ob-i img{width:36px;height:36px;object-fit:contain}
#mp-dialog .ob-h{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 9px}#mp-dialog .ob-h b{font-size:14.5px}
#mp-dialog .ob-v{font-size:12px;color:var(--mp-muted);font-variant-numeric:tabular-nums}#mp-dialog .ob-v em{display:inline-block;font-style:normal;font-weight:800;color:#35c47a}
#mp-dialog .ob-d{font-size:12px;line-height:1.45;opacity:.82}
#mp-dialog .ob-ne{grid-column:2/-1;margin:3px 0 0;padding:0 0 0 15px;list-style:disc;font-size:12px;line-height:1.5}
#mp-dialog .ob-ok{display:flex;align-items:center;gap:5px;font-size:12px;font-weight:700;color:#35c47a;white-space:nowrap}
#mp-dialog .ob-ok svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:3;stroke-linecap:round;stroke-linejoin:round}#mp-dialog .ob-ok.nw path{stroke-dasharray:24;animation:obTick .5s .1s ease-out backwards}
#mp-dialog .ob-bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:var(--g);transform-origin:0 50%;transform:scaleX(0)}
@keyframes obGo{0%{offset-distance:0;transform:scale(.92);z-index:1}25%{transform:scale(.68);z-index:1;filter:brightness(.72)}50%{transform:scale(.92);z-index:1}50.1%{z-index:3}75%{transform:scale(1.14);z-index:3;filter:brightness(1.1)}100%{offset-distance:100%;transform:scale(.92);z-index:3}}
@keyframes obFlow{from{stroke-dashoffset:var(--d)}to{stroke-dashoffset:calc(var(--d) - 400px)}}
@keyframes obCore{50%{transform:translateY(-4px) scale(1.04)}}
@keyframes obPing{from{transform:scale(1);opacity:.9}to{transform:scale(1.75);opacity:0}}
@keyframes obDust{50%{opacity:.45}}
@keyframes obSheen{0%,55%{left:-60%}100%{left:130%}}
@keyframes obIn{from{opacity:0;transform:translateX(26px)}}
@keyframes obTick{from{stroke-dashoffset:24}}
#mp-dialog .ob-w.in{animation:obIn .45s cubic-bezier(.2,.8,.2,1) backwards;animation-delay:calc(var(--k) * 70ms)}
#mp-dialog .ob-v em.nw{animation:obVer .42s cubic-bezier(.2,.8,.2,1) backwards}
#mp-dialog .ob-n.no{opacity:.45}
#mp-dialog .ob-st>.ob-fr{z-index:2;pointer-events:none;clip-path:polygon(70px 111.8px,166px 84.2px,166px 200px,70px 200px)}
#mp-dialog .ob-sec{margin:8px 2px 0;font-size:12.5px;font-weight:700;color:var(--mp-muted)}
#mp-dialog .ob-i{color:#fff;font-weight:800;font-size:15px}
#mp-dialog .ob-a{display:flex;align-items:center;gap:7px}
#mp-dialog .ob-bin{width:28px;height:28px;padding:6px;border:0;border-radius:8px;background:transparent;color:var(--mp-muted);cursor:pointer}
#mp-dialog .ob-bin svg{display:block;width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round}#mp-dialog .ob-bin:hover:not(:disabled){background:#d83c3e;color:#fff}
#mp-dialog .ob-dust{position:absolute;left:0;top:0;width:1px;height:1px;border-radius:50%;animation:obDust 7s ease-in-out infinite}
@keyframes obVer{from{transform:translateY(14px);opacity:0}}
@media (prefers-reduced-motion:reduce){#mp-dialog .ob *,#mp-dialog .ob *::before,#mp-dialog .ob *::after{animation:none!important}#mp-dialog .ob-n{offset-distance:calc(var(--o) * -100%)}}
#mp-dialog,#mp-dialog *{scrollbar-width:none!important}#mp-dialog ::-webkit-scrollbar{display:none!important}#mp-dialog .mp-content{flex:1 1 auto;min-width:0;box-sizing:border-box;overflow:auto;padding:14px 16px}
#mp-dialog .mp-cols{display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;align-items:start}
#mp-dialog .mp-cols>div{container-type:inline-size;box-sizing:border-box;min-width:0;padding:10px 12px 12px;border-radius:8px;border:1px solid color-mix(in srgb,var(--mp-muted) 25%,transparent);background:color-mix(in srgb,var(--mp-bg3) 40%,transparent)}
#mp-dialog .mp-sub{font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--mp-muted);margin-top:14px}
/* a section: its controls sit side by side and wrap; headings and plain blocks take the whole line */
#mp-dialog .mp-sec{display:flex;flex-wrap:wrap;align-items:center;gap:9px 16px}
#mp-dialog .mp-sec>*{flex:1 1 100%;min-width:0;margin:0}
#mp-dialog .mp-sec .mp-row,#mp-dialog .mp-sec .mp-field{margin:0}
#mp-dialog .mp-sec>.mp-field{flex:0 1 320px}
#mp-dialog .mp-sec>.mp-br{height:0;margin-bottom:-9px}
#mp-dialog .mp-sec>details>.mp-sub{margin:0}
#mp-dialog .mp-sec label.mp-check{margin:0;font-size:13px}
#mp-dialog .mp-sec>.mp-sub:not(:first-child){margin-top:4px}
#mp-dialog .mp-sec>label.mp-check{flex:0 0 auto;min-width:calc(33.33% - 11px);margin:0;font-size:13px}
#mp-dialog .mp-sec>.mp-rng{flex:1 1 210px;max-width:calc(50% - 8px)}
#mp-dialog .mp-sec>.mp-pick{flex:0 1 auto}
#mp-dialog .mp-rng,#mp-dialog .mp-pick{display:flex;align-items:center;gap:8px;min-width:0}
#mp-dialog .mp-lab{flex:none;font-size:13px;font-weight:600}
#mp-dialog .mp-val{flex:none;min-width:38px;font-size:12px;font-family:monospace}
#mp-dialog .mp-rng input[type=range]{flex:1 1 auto;min-width:0;width:60px;cursor:pointer}
#mp-dialog .mp-pick select{flex:0 1 auto;width:auto}
#mp-dialog .mp-seg{display:flex;flex-wrap:wrap;gap:6px}
#mp-dialog .mp-sec.mp-ln .mp-lab{min-width:var(--lw)}
#mp-dialog .mp-sec.mp-ln>.mp-rng{max-width:none;flex-basis:100%}
#mp-dialog .mp-sec.mp-ln>.mp-pick{flex:1 1 100%}
#mp-dialog input[type=color].mp-sw{flex:none;align-self:stretch;box-sizing:border-box;width:50px;height:auto;min-height:24px;padding:5px 10px;margin:0;cursor:pointer}
#mp-dialog .mp-sw::-webkit-color-swatch-wrapper{padding:0}
#mp-dialog .mp-sw::-webkit-color-swatch{border:none;border-radius:4px}
#mp-dialog .mp-msg{font-size:12px;opacity:.8}
#mp-dialog .mp-msg:empty{display:none}
#mp-dialog .mp-msg.mp-lock{opacity:1;font-weight:600}
#mp-dialog .mp-sec>.mp-dim{opacity:.35}
#mp-dialog .mp-pal{display:grid;grid-template-columns:repeat(auto-fill,minmax(108px,1fr));gap:8px 12px;align-items:center;margin-top:8px}
#mp-dialog .mp-pal label{display:flex;align-items:center;gap:6px;font-size:12px;white-space:nowrap}
#mp-dialog details>summary{cursor:pointer}
@container (max-width:430px){#mp-dialog .mp-sec>.mp-rng{max-width:none;flex-basis:100%}}
#mp-dialog .mp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:8px 0}
#mp-dialog .mp-field{display:flex;align-items:center;gap:8px;min-width:0;margin-top:8px}
#mp-dialog .mp-field span{flex:1 1 auto;min-width:0;font-size:12px;font-weight:600;line-height:1.2}
#mp-dialog input[type=color]{width:34px;height:26px;padding:0;border:none;border-radius:4px;background:transparent;cursor:pointer;flex:none}
#mp-dialog input[type=text]{width:78px;padding:4px 6px;border-radius:4px;border:1px solid color-mix(in srgb,var(--mp-muted) 30%,transparent);background:var(--mp-input);color:var(--mp-text);font-family:monospace;font-size:12px;flex:none}
#mp-dialog select{min-width:0;max-width:100%;flex:1 1 auto}
#mp-dialog .mp-btn{padding:7px 14px;border:none;border-radius:6px;background:var(--mp-accent);color:#fff;font-weight:700;cursor:pointer}
#mp-dialog .mp-btn.alt{background:color-mix(in srgb,var(--mp-muted) 25%,transparent);color:var(--mp-text)}
#mp-dialog .mp-btn:hover{filter:brightness(1.12)}
.mp-btn[data-k="save"][data-st="done"]{background:#2ea043!important;color:#fff!important}
.mp-btn[data-k="restore"][data-st="done"]{background:#0e8fa3!important;color:#fff!important}
.mp-btn[data-k="refresh"][data-st="done"]{background:#7b61ff!important;color:#fff!important}
.mp-btn[data-k="allreset"][data-st="done"],.mp-btn[data-k="bgreset"][data-st="done"]{background:#e08a1e!important;color:#fff!important}
.mp-btn[data-k="reset"]{background:rgba(216,58,58,.28)!important;color:#ffb4b4!important}
.mp-btn[data-k="reset"][data-st="armed"]{background:#d83a3a!important;color:#fff!important}
.mp-btn[data-k="reset"][data-st="done"]{background:#e08a1e!important;color:#fff!important}
.mp-btn[data-k="bgclear"]{background:rgba(216,58,58,.28)!important;color:#ffb4b4!important}
.mp-btn[data-k="bgclear"][data-st="done"]{background:#e08a1e!important;color:#fff!important}
.mp-btn[data-k="bgclear"][data-st="none"]{background:color-mix(in srgb,var(--mp-muted) 25%,transparent)!important;color:var(--mp-muted)!important;opacity:.6;cursor:default}
#mp-dialog input[type=number]{width:58px;flex:none;box-sizing:border-box;padding:3px 4px;border-radius:4px;border:1px solid color-mix(in srgb,var(--mp-muted) 30%,transparent);background:var(--mp-input);color:var(--mp-text);font-family:monospace;font-size:12px}
#mp-dialog.mp-min{height:auto!important;min-height:0!important;resize:none}
#mp-dialog.mp-min .mp-dbody{display:none}
#mp-dialog .mp-eye{flex:none;width:24px;height:24px;padding:0;border:none;border-radius:4px;background:color-mix(in srgb,var(--mp-muted) 25%,transparent);color:var(--mp-text);cursor:pointer}
#mp-dialog label.mp-check{display:flex;align-items:center;gap:8px;cursor:pointer;font-size:14px;margin-top:6px}
/* ---- neon blue look for the whole settings window ---- */
#mp-dialog{--nb:#2f7bff;--nc:#38b6ff;background:linear-gradient(160deg,color-mix(in srgb,var(--mp-float) 72%,#0b2c8a),color-mix(in srgb,var(--mp-float) 90%,#000));border:1px solid var(--nb);box-shadow:0 0 0 1px rgba(56,182,255,.22),0 0 28px rgba(47,123,255,.5),0 14px 44px rgba(0,0,0,.7)}
#mp-dialog .mp-dhead{border-bottom:1px solid var(--nb);box-shadow:0 1px 12px rgba(47,123,255,.35)}
#mp-dialog h2{color:#fff;text-shadow:0 0 10px rgba(56,182,255,.7)}
#mp-dialog .mp-tabs{border-right:1px solid var(--nb)}
#mp-dialog .mp-tab{border:1px solid transparent;border-radius:12px}
#mp-dialog .mp-tab.on{color:#fff;border-color:var(--nb);background:linear-gradient(90deg,rgba(47,123,255,.5),rgba(47,123,255,.12));box-shadow:0 0 12px rgba(47,123,255,.45)}
#mp-dialog .mp-cols>div{border:1px solid var(--nb);border-radius:18px;padding:12px 14px 14px;background:linear-gradient(180deg,rgba(14,40,110,.3),rgba(4,12,34,.5));box-shadow:0 0 14px rgba(47,123,255,.35),inset 0 0 18px rgba(47,123,255,.12)}
#mp-dialog .mp-sub{color:var(--nc);text-shadow:0 0 8px rgba(56,182,255,.5)}
#mp-dialog select{appearance:none;-webkit-appearance:none;padding:6px 30px 6px 12px!important;border:1px solid var(--nb)!important;border-radius:12px!important;color:#fff!important;background:rgba(6,18,50,.85) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M6 9l6 6 6-6' fill='none' stroke='%2338b6ff' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 9px center/14px!important;box-shadow:0 0 8px rgba(47,123,255,.3);cursor:pointer}
#mp-dialog input[type=text],#mp-dialog input[type=number]{border:1px solid var(--nb);border-radius:10px;background:rgba(6,18,50,.85);color:#fff;box-shadow:0 0 8px rgba(47,123,255,.25)}
#mp-dialog input[type=range]{-webkit-appearance:none;appearance:none;height:8px;border-radius:8px;border:1px solid rgba(46,204,113,.55);background:linear-gradient(90deg,#2ecc71 var(--p,50%),rgba(6,18,50,.9) var(--p,50%));box-shadow:none}
#mp-dialog input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:18px;height:18px;border-radius:50%;border:none;background:#2ecc71;box-shadow:none}
#mp-dialog input[type=checkbox]{-webkit-appearance:none;appearance:none;position:relative;flex:none;width:38px;height:20px;margin:0;border-radius:20px;border:1px solid rgba(56,182,255,.55);background:rgba(6,18,50,.85);cursor:pointer;transition:background .18s,box-shadow .18s}
#mp-dialog input[type=checkbox]::before{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:#7f9bd0;transition:transform .18s,background .18s}
#mp-dialog input[type=checkbox]:checked{background:linear-gradient(90deg,var(--nb),var(--nc));box-shadow:0 0 10px rgba(56,182,255,.6)}
#mp-dialog input[type=checkbox]:checked::before{transform:translateX(18px);background:#fff;box-shadow:0 0 6px #fff}
#mp-dialog label.mp-check{gap:10px}
#mp-dialog .mp-btn:not([data-k]){border:1px solid var(--nc);border-radius:14px;background:linear-gradient(180deg,#2a6bff,#0f3fd0);color:#fff;box-shadow:0 0 12px rgba(56,182,255,.45)}
#mp-dialog .mp-btn.alt:not([data-k]){background:rgba(10,30,90,.6);color:#dbe9ff;box-shadow:0 0 8px rgba(47,123,255,.3)}
#mp-dialog .mp-btn.mp-on,#mp-dialog .mp-btn.alt.mp-on,#mp-dialog .mp-btn.mp-on:not([data-k]),#mp-dialog .mp-btn.alt.mp-on:not([data-k]){background:#23a55a;color:#fff;border-color:#2ecc71;box-shadow:0 0 10px rgba(46,204,113,.55)}
#mp-dialog .mp-btn[data-k]{border-radius:14px}
#mp-dialog .mp-btn,#mp-dialog .mp-btn[data-k],#mp-dialog .mp-btn:not([data-k]){padding:4px 10px!important;font-size:11px!important;font-weight:600!important;line-height:1.3!important;border-radius:9px!important;min-height:0!important;width:auto}
#mp-dialog input[type=checkbox]{width:30px;height:16px;border-radius:16px}
#mp-dialog input[type=checkbox]::before{top:2px;left:2px;width:10px;height:10px}
#mp-dialog input[type=checkbox],#mp-dialog input[type=checkbox]:checked{box-sizing:border-box!important;width:30px!important;height:16px!important;background:rgba(6,18,50,.85)!important;box-shadow:none!important;transition:none}
#mp-dialog input[type=checkbox]::before,#mp-dialog input[type=checkbox]:checked::before{box-sizing:border-box!important;top:2px!important;left:2px!important;width:10px!important;height:10px!important;transition:transform .18s,background .18s}
#mp-dialog input[type=checkbox]::before{background:#7f9bd0!important;box-shadow:none!important}
#mp-dialog input[type=checkbox]:checked::before{transform:translateX(14px)!important;background:#2ecc71!important;box-shadow:none!important}
`;
  }

  glassCardCss() {
    const st = this.settings;
    const A = Math.round(st.glassFill);
    const G = Math.round((st.glassGlow / 100) * 18);
    const lw = this.sz().lineW;
    const oc = st.shape === "oct"; // octagon stays an octagon with glass on
    const R = oc ? 0 : st.shape === "rect" ? 4 : 18, Ri = Math.max(0, R - lw);
    const mx = (c, p) => `color-mix(in srgb,${c} ${p}%,transparent)`;
    const wh = a => `rgba(255,255,255,${a.toFixed(2)})`;
    // colored rim + soft glow
    const ring = c => `background:linear-gradient(160deg,color-mix(in srgb,${c} 55%,white),${c} 40%,${mx(c, 45)});box-shadow:0 0 ${G}px ${mx(c, 50)}`;
    // translucent glass body with colored light at the bottom
    const fill = c => `background:linear-gradient(transparent 40%,${mx(c, Math.min(85, Math.round(A * 1.7)))}),rgba(5,8,20,.65);box-shadow:inset 0 2px 1px ${wh(0.45)}`;
    const gloss = `content:"";position:absolute;left:8%;right:8%;top:1.5px;height:38%;background:linear-gradient(${wh(0.25)},transparent);border-radius:${Ri}px ${Ri}px 50% 50%;pointer-events:none;z-index:0`;
    const circle = st.glassIconShape === "circle";
    const fr = circle ? "50%" : oc ? "0" : `${R + 2}px`, fri = circle ? "50%" : oc ? "0" : `${Math.max(0, R + 2 - lw)}px`;
    const cutB = this.octPoly(8), cutBi = this.octPoly(Math.max(0, 8 - 0.586 * lw)), cutF = this.octPoly(9), cutFi = this.octPoly(Math.max(0, 9 - 0.586 * lw));
    const icons = ["total", "online", "offline"].map(c =>
      `#mp-header.glass .mp-stat.${c} .mp-ico{fill:url(#mpg-${c});stroke:color-mix(in srgb,var(--mpc) 30%,white);stroke-width:.7;stroke-linejoin:round;filter:drop-shadow(0 0 ${Math.max(3, Math.round(G / 2))}px ${mx("var(--mpc)", 85)})}`).join("\n");
    return `#mp-header.glass .mp-box,#mp-header.glass .mp-fw:not(.nof){filter:none}
${oc && G ? `#mp-header.glass .mp-box:not(.nof){filter:drop-shadow(0 0 ${Math.max(2, Math.round(G / 3))}px ${mx("var(--mpc)", 75)})}\n#mp-header.glass .mp-fw:not(.nof){filter:drop-shadow(0 0 ${Math.max(2, Math.round(G / 3))}px ${mx("var(--mpc)", 75)})}\n` : ""}#mp-header.glass .mp-box:not(.nof) .mp-bo{clip-path:${oc ? cutB : "none"};border-radius:${R}px;padding:${lw}px;${ring("var(--mpc)")}}
#mp-header.glass .mp-box:not(.nof) .mp-bi{clip-path:${oc ? cutBi : "none"};border-radius:${Ri}px;position:relative;${fill("var(--mpc)")}}
#mp-header.glass .mp-box:not(.nof) .mp-bi::before{${gloss}}
#mp-header.glass .mp-box:not(.nof) .mp-bi>*{position:relative;z-index:1}
#mp-header.glass .mp-fw:not(.nof) .mp-fo{clip-path:${oc && !circle ? cutF : "none"};border-radius:${fr};padding:${lw}px;${ring("var(--mpc)")}}
#mp-header.glass .mp-fw:not(.nof) .mp-fi{clip-path:${oc && !circle ? cutFi : "none"};border-radius:${fri};overflow:hidden;${fill("var(--mpc)")}}
#mp-header.glass .mp-fw:not(.nof) .mp-fi::before{${gloss};z-index:2}
${icons}
#mp-header.glass .mp-num,#mp-header.glass .mp-time{color:color-mix(in srgb,var(--mpc) 55%,white)}
#mp-header.glass .mp-time{text-shadow:0 1px 0 ${wh(0.3)},0 0 8px ${mx("var(--mpc)", 70)}}
#mp-header.glass .mp-gear{border-radius:50%;border:1px solid color-mix(in srgb,var(--mp-clockC) 70%,white);background:radial-gradient(circle at 50% 120%,${mx("var(--mp-clockC)", 60)},transparent 70%),rgba(7,11,26,.5);box-shadow:0 0 8px ${mx("var(--mp-clockC)", 50)},0 2px 4px rgba(0,0,0,.4),inset 0 1px 1px ${wh(0.5)}}
#mp-header.glass .mp-an-face{fill:${mx("var(--mpc)", 14)};stroke-width:3}
#mp-header.glass .mp-analog{filter:drop-shadow(0 1px 1px rgba(0,0,0,.5)) drop-shadow(0 0 3px ${mx("var(--mpc)", 70)})}
#mp-header.glass .mp-chan.fr{border:none;border-radius:999px;padding:0 8px;background:radial-gradient(120% 120% at 50% 130%,${mx("var(--mpc)", 50)},transparent 70%),rgba(7,11,26,.5);box-shadow:inset 0 1px 1px ${wh(0.4)},0 0 8px ${mx("var(--mpc)", 40)},0 0 0 1px ${mx("var(--mpc)", 60)}}
`;
  }

  textCss() { // dark outline behind the text; with Liquid Glass the clock keeps its glow too
    const st = this.settings; if (st.textShadow === false) return "";
    return `#mp-header .mp-num,#mp-header .mp-word,#mp-header .mp-time,#mp-header .mp-date,#mp-header .mp-temp{text-shadow:0 1px 3px #000,0 0 2px #000!important}
#mp-header.glass .mp-time{text-shadow:0 1px 3px #000,0 0 2px #000,0 0 8px color-mix(in srgb,var(--mpc) 70%,transparent)!important}
`;
  }

  i3dCss() {
    const ids = ["total", "online", "offline"];
    const dark = "color-mix(in srgb,var(--mpc) 38%,black)";
    const per = ids.map(id =>
      `#mp-header.i3d .mp-stat.${id} .mp-ico{overflow:visible;stroke:color-mix(in srgb,var(--mpc) 35%,black);stroke-width:.6;stroke-linejoin:round;filter:drop-shadow(0 1px 0 ${dark}) drop-shadow(0 2px 0 ${dark}) drop-shadow(0 3.5px 2.5px rgba(0,0,0,.6)) drop-shadow(0 0 5px color-mix(in srgb,var(--mpc) 65%,transparent))}
#mp-header.i3d .mp-stat.${id} .mp-h{fill:url(#mph-${id})}
#mp-header.i3d .mp-stat.${id} .mp-b{fill:url(#mpg-${id})}`).join("\n");
    const gd = "color-mix(in srgb,var(--mp-clockC) 38%,black)";
    return `#mp-header .mp-gl{fill:#fff;stroke:none;opacity:0}
#mp-header.i3d .mp-gl{opacity:.55}
${per}
#mp-header.i3d .mp-gear{overflow:visible}
#mp-header.i3d .mp-gear svg{overflow:visible;stroke-width:2.4;filter:drop-shadow(0 1px 0 ${gd}) drop-shadow(0 2px 0 ${gd}) drop-shadow(0 3px 2px rgba(0,0,0,.55))}
`;
  }

  // octagon ring (outer cut c, line thickness t) as one clip-path polygon: only the outline stays visible
  octRing(c, t) {
    const R = n => `calc(100% - ${n}px)`, p = (x, y) => `${x} ${y}`;
    const ci = Math.max(0, c - 0.586 * t), a = t + ci;
    const o = [p(`${c}px`, "0"), p(R(c), "0"), p("100%", `${c}px`), p("100%", R(c)), p(R(c), "100%"), p(`${c}px`, "100%"), p("0", R(c)), p("0", `${c}px`)];
    const i = [p(`${a}px`, `${t}px`), p(`${t}px`, `${a}px`), p(`${t}px`, R(a)), p(`${a}px`, R(t)), p(R(a), R(t)), p(R(t), R(a)), p(R(t), `${a}px`), p(R(a), `${t}px`)];
    return `polygon(${[...o, o[0], i[0], ...i.slice(1), i[0], o[0]].join(",")})`;
  }

  // selectors of the frames whose inner background is switched off
  ringSel() {
    return { B: ".mp-box.nofill:not(.nof)", F: ".mp-fw.nofill:not(.nof)" };
  }

  // The frame line is the colored outer layer and the inner layer covers it. To remove the inner background, the outer
  // layer's own paint is dropped and the line is redrawn as a hollow ring on a ::before layer BEHIND the content
  // (clipping the layer itself would also hide the text and icons) -> the card background shows through the frame.
  fillCss() {
    const st = this.settings, lw = this.sz().lineW;
    const { B, F } = this.ringSel();
    const bi = `#mp-header ${B} .mp-bi`, fi = `#mp-header ${F} .mp-fi`;
    const bo = `#mp-header ${B} .mp-bo`, fo = `#mp-header ${F} .mp-fo`;
    let css = `${bi},${fi}{background:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;box-shadow:none!important}
${bi}::before,${fi}::before{display:none!important}
${fi}::after{box-shadow:none!important}
${bo},${fo}{background:none!important;box-shadow:none!important;clip-path:none!important;position:relative}
${bi},${fi}{position:relative;z-index:1}
${bo}::before,${fo}::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:0;box-sizing:border-box;background-color:var(--mpc)}
#mp-header ${B} .mp-word,#mp-header ${B} .mp-num,#mp-header ${B} .mp-time,#mp-header ${B} .mp-date,#mp-header ${B} .mp-temp{text-shadow:0 1px 3px #000,0 0 2px #000}
`;
    // octagon rings are drawn with a polygon; rounded / rectangle / circle rings with a hollow mask
    const octB = st.shape === "oct";
    const octF = octB && !(st.glassCard === true && st.glassIconShape === "circle");
    const maskRing = sel => `${sel}{border-radius:inherit;border:${lw}px solid transparent;-webkit-mask:linear-gradient(#000 0 0) padding-box,linear-gradient(#000 0 0) border-box;-webkit-mask-composite:xor;mask-composite:exclude}\n`;
    css += octB ? `${bo}::before{clip-path:${this.octRing(8, lw)}}\n` : maskRing(`${bo}::before`);
    css += octF ? `${fo}::before{clip-path:${this.octRing(9, lw)}}\n` : maskRing(`${fo}::before`);
    return css;
  }

  cardShapeCss() {
    const st = this.settings, z = this.sz();
    const c = Math.max(2, z.cardCut), t = z.lineW;
    if (st.cardShape === "round") return `#mp-header{border-radius:${c}px}\n#mp-header .mp-frame{border-radius:${c}px}\n`;
    if (st.cardShape !== "oct") return "";
    const ci = Math.max(0, c - 0.586 * t);
    const R = n => `calc(100% - ${n}px)`;
    const p = (x, y) => `${x} ${y}`;
    const outer = [p(`${c}px`, "0"), p(R(c), "0"), p("100%", `${c}px`), p("100%", R(c)), p(R(c), "100%"), p(`${c}px`, "100%"), p("0", R(c)), p("0", `${c}px`)];
    const a = t + ci;
    const inner = [p(`${a}px`, `${t}px`), p(`${t}px`, `${a}px`), p(`${t}px`, R(a)), p(`${a}px`, R(t)), p(R(a), R(t)), p(R(t), R(a)), p(R(t), `${a}px`), p(R(a), `${t}px`)];
    const ring = [...outer, outer[0], inner[0], ...inner.slice(1), inner[0], outer[0]];
    return `#mp-header{clip-path:polygon(${outer.join(",")})}
#mp-header .mp-frame{box-shadow:none;background:var(--mp-border);clip-path:polygon(${ring.join(",")})}
`;
  }

  styleCss() {
    const st = this.settings, lw = this.sz().lineW;
    const R = st.shape === "rect" ? 3 : st.shape === "round" ? 10 : 0;
    const flat = st.shape !== "oct";
    let css = `#mp-header .mp-bo,#mp-header .mp-fo{padding:${lw}px}`;
    if (flat) css += `\n#mp-header .mp-bo,#mp-header .mp-fo{clip-path:none;border-radius:${R}px}\n#mp-header .mp-bi,#mp-header .mp-fi{clip-path:none;border-radius:${Math.max(0, R - lw)}px}`;
    const C = "var(--mp-border)", sh = [];
    if (st.sideT !== false) sh.push(`inset 0 ${lw}px 0 0 ${C}`);
    if (st.sideR !== false) sh.push(`inset -${lw}px 0 0 0 ${C}`);
    if (st.sideB !== false) sh.push(`inset 0 -${lw}px 0 0 ${C}`);
    if (st.sideL !== false) sh.push(`inset ${lw}px 0 0 0 ${C}`);
    if (st.frameCard === false) sh.length = 0; // card border off: no lines
    css += `\n#mp-header .mp-frame{box-shadow:${sh.length ? sh.join(",") : "none"}}`;
    if (st.frameCard === false) css += `\n#mp-header.mp-nbd .mp-frame{background:none!important}\n#mp-header.mp-nbd .mp-frame::before{display:none!important}`;
    if (st.fillCard === false) css += `\n#mp-header{background:none!important}`; // card background (fill) off
    return css;
  }

  fxCss() { // light effects: only opacity / transform are animated
    const st = this.settings, lw = this.sz().lineW, T = st.fxSpeed, P = st.fxPower / 100;
    const C = "var(--mp-border)";
    let css = `#mp-header .mp-fx{position:absolute;inset:0;pointer-events:none;border-radius:inherit;overflow:hidden}
#mp-header .mp-fx i,#mp-header .mp-fx b{display:none;position:absolute}`;
    if (st.fxGlow) css += `
#mp-header .mp-fx::before{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 30px 6px ${C};animation:mpBreathe ${T}s ease-in-out infinite}
@keyframes mpBreathe{0%,100%{opacity:${(P * 0.15).toFixed(2)}}50%{opacity:${Math.min(1, P * 1.6).toFixed(2)}}}`;
    if (st.fxShine) css += `
#mp-header .mp-fx i{display:block;top:0;bottom:0;left:0;width:40%;opacity:${(P * 0.8).toFixed(2)};background:linear-gradient(105deg,transparent 20%,color-mix(in srgb,${C} 35%,white) 50%,transparent 80%);transform:translateX(-110%);animation:mpSweep ${T}s ease-in-out infinite}
@keyframes mpSweep{0%{transform:translateX(-110%)}45%,100%{transform:translateX(260%)}}`;
    return css;
  }

  // one digit made of seven separate bars (":" = two dots); the bars that are off stay faintly visible
  segSvg(ch) {
    const W = 50, H = 96, r = 5.5, g = 1.4;
    if (ch === ":") return `<svg class="mp-sg c" viewBox="0 0 24 96" aria-hidden="true"><g transform="translate(10) skewX(-6)"><rect x="1" y="25" width="12" height="12"/><rect x="1" y="59" width="12" height="12"/></g></svg>`;
    const hz = y => [[r + g, y], [2 * r + g, y - r], [W - 2 * r - g, y - r], [W - r - g, y], [W - 2 * r - g, y + r], [2 * r + g, y + r]];
    const vt = (x, a, b) => [[x, a + g], [x + r, a + r + g], [x + r, b - r - g], [x, b - g], [x - r, b - r - g], [x - r, a + r + g]];
    const M = H / 2, bars = [hz(r), vt(W - r, r, M), vt(W - r, M, H - r), hz(H - r), vt(r, M, H - r), vt(r, r, M), hz(M)]; // a b c d e f g
    const on = ["abcdef", "bc", "abged", "abgcd", "fgbc", "afgcd", "afgedc", "abc", "abcdefg", "abcdfg"][ch] || "g";
    return `<svg class="mp-sg" viewBox="0 0 60 96" aria-hidden="true"><g transform="translate(10) skewX(-6)">${bars.map((p, i) => `<polygon${on.includes("abcdefg"[i]) ? "" : ' class="off"'} points="${p.map(q => q.map(v => v.toFixed(1)).join(",")).join(" ")}"/>`).join("")}</g></svg>`;
  }

  // writes the hour, the minutes or the ":" as text, or as bars when the clock's type is Segments
  setDigits(n, v) {
    if (this.settings.clockStyle !== "segment") { if (n.dataset.sg) delete n.dataset.sg; if (n.textContent !== v) n.textContent = v; return; }
    if (n.dataset.sg !== v) { n.dataset.sg = v; n.innerHTML = [...v].map(c => this.segSvg(c)).join(""); }
  }

  analogSvg() {
    let t = "";
    for (let i = 0; i < 12; i++) {
      const a = (i * 30 * Math.PI) / 180, r1 = i % 3 === 0 ? 33 : 38, r2 = 43;
      t += `<line class="mp-an-t" x1="${(50 + r1 * Math.sin(a)).toFixed(1)}" y1="${(50 - r1 * Math.cos(a)).toFixed(1)}" x2="${(50 + r2 * Math.sin(a)).toFixed(1)}" y2="${(50 - r2 * Math.cos(a)).toFixed(1)}"/>`;
    }
    return `<svg class="mp-analog" viewBox="0 0 100 100" aria-hidden="true"><circle class="mp-an-face" cx="50" cy="50" r="47"/>${t}<line class="mp-an-h" x1="50" y1="50" x2="50" y2="29"/><line class="mp-an-m" x1="50" y1="50" x2="50" y2="15"/><line class="mp-an-s" x1="50" y1="57" x2="50" y2="11"/><circle class="mp-an-c" cx="50" cy="50" r="4"/></svg>`;
  }

  glassDefs(id) {
    return `<defs><linearGradient id="mpg-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:color-mix(in srgb,var(--mpc) 35%,white)"/><stop offset="0.55" style="stop-color:var(--mpc)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--mpc) 65%,black)"/></linearGradient><radialGradient id="mph-${id}" cx="0.35" cy="0.28" r="0.8"><stop offset="0" style="stop-color:color-mix(in srgb,var(--mpc) 22%,white)"/><stop offset="0.5" style="stop-color:var(--mpc)"/><stop offset="1" style="stop-color:color-mix(in srgb,var(--mpc) 50%,black)"/></radialGradient></defs>`;
  }

  personSvg(id) {
    return '<svg class="mp-ico" viewBox="3 3 26 27" preserveAspectRatio="xMidYMid meet" fill="currentColor" aria-hidden="true">' + this.glassDefs(id) +
      '<circle class="mp-h" cx="16" cy="10" r="6"/><path class="mp-b" d="M4 29c0-7 5-11 12-11s12 4 12 11z"/>' +
      '<ellipse class="mp-gl" cx="14" cy="7.8" rx="2.4" ry="1.5" transform="rotate(-30 14 7.8)"/><path class="mp-gl" d="M8.2 25.5c.6-3.4 3.4-5.3 7.8-5.3-3 .8-5 2.8-5.6 5.3z"/></svg>';
  }

  groupSvg(id) {
    return '<svg class="mp-ico" viewBox="0 3 32 27" preserveAspectRatio="xMidYMid meet" fill="currentColor" aria-hidden="true">' + this.glassDefs(id) +
      '<circle class="mp-h" cx="16" cy="10" r="5"/><path class="mp-b" d="M6 29c0-6 4-9 10-9s10 3 10 9z"/>' +
      '<circle class="mp-h" cx="5.5" cy="12.5" r="3.5"/><path class="mp-b" d="M0 27c0-4.5 2.5-7 6-7 1 0 2 .2 2.8.6-2 1.7-3.1 4-3.3 6.4z"/>' +
      '<circle class="mp-h" cx="26.5" cy="12.5" r="3.5"/><path class="mp-b" d="M32 27c0-4.5-2.5-7-6-7-1 0-2 .2-2.8.6 2 1.7 3.1 4 3.3 6.4z"/>' +
      '<ellipse class="mp-gl" cx="14.4" cy="8" rx="2" ry="1.3" transform="rotate(-30 14.4 8)"/><path class="mp-gl" d="M9 26c.5-2.8 2.9-4.4 6.4-4.4-2.5.7-4.2 2.3-4.8 4.4z"/></svg>';
  }

  gearSvg() {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
  }

  chanShapeCss() {
    const st = this.settings, glass = !!st.glassCard;
    const a = "#mp-header .mp-chan.fr", g = "#mp-header.glass .mp-chan.fr";
    if (st.shape === "oct") {
      const n = 5;
      return `${a},${g}{border:none;border-radius:0;clip-path:${this.octPoly(n)};position:relative;box-shadow:none}
${a}::after,${g}::after{content:"";position:absolute;inset:0;pointer-events:none;background:${glass ? "color-mix(in srgb,var(--mpc) 70%,transparent)" : "var(--mpc)"};clip-path:${this.octRing(n, 1)}}
`;
    }
    const R = st.shape === "rect" ? 3 : 10, RG = st.shape === "rect" ? 4 : 18;
    return `${a}{border-radius:${R}px;clip-path:none}
${g}{border-radius:${RG}px;clip-path:none}
`;
  }

  // ==========================================================================
  // EDIT MODE (pencil in the settings bubble)
  // Click = the whole group, Alt + click = one part inside it, one handle at the bottom right = size.
  // While dragging only translate / scale change on screen; the sizes are written once, when the mouse is released.
  // Places and sizes live in settings.sizes, the colors in settings.paint. Nothing is kept until Save.
  // ==========================================================================
  edGroups() {
    return this._view === "monitor" ? this.monGroups() : this.cardGroups();
  }

  cardGroups() {
    if (this._edG) return this._edG;
    const T = (sel, p, n, min, max, o) => ({ key: p, n, sel, x: p + "X", y: p + "Y", s: p + "S", min, max, text: true, ...o });
    const stat = (cls, p, n) => ({ id: cls, n, sel: ".mp-stat." + cls, x: p + "X", y: p + "Y", w: p + "W", h: p + "H", minW: 40, minH: 16, free: p + "Free", in: [
      T(`.mp-stat.${cls} .mp-ico`, p + "Ico", "icon", 6, 160, { text: false }),
      T(`.mp-stat.${cls} .mp-num`, p + "Num", "number", 6, 160, { fit: true }),
      T(`.mp-stat.${cls} .mp-word`, p + "Lab", "label", 5, 120, { fit: true })] });
    return this._edG = [
      { id: "icon", n: "Server icon", sel: ".mp-fw", x: "iconX", y: "iconY", w: "iconW", h: "iconH", minW: 16, minH: 16, in: [{ sel: ".mp-icon,.mp-init", x: "iconPX", y: "iconPY", s: "iconP", min: 20, max: 500, pct: true }] },
      { id: "name", n: "Server name", sel: ".mp-namebox", x: "nameBX", y: "nameBY", w: "nameW", h: "nameH", minW: 24, minH: 12, auto: true, in: [{ key: "name", n: "text", sel: ".mp-title", x: "nameX", y: "nameY", s: "nameS", min: 6, max: 120, text: true, cut: true }] },
      { id: "chan", n: "Channel name", sel: ".mp-chan", x: "chanX", y: "chanY", w: "chanW", h: "chanH", minW: 24, minH: 10, auto: true, in: [{ key: "chan", n: "text", sel: ".mp-chan .mp-ct", x: "chanTX", y: "chanTY", s: "chanS", min: 6, max: 80, text: true, cut: true }] },
      { id: "me", n: "Avatar", sel: ".mp-me", x: "meX", y: "meY", w: "meW", h: "meH", minW: 14, minH: 14, in: [] },
      { id: "tower", n: "Radio", sel: ".mp-tower", x: "towerX", y: "towerY", w: "towerW", h: "towerH", minW: 8, minH: 8, in: [] },
      { id: "clock", n: "Clock", sel: ".mp-clockbox", x: "clockX", y: "clockY", w: "clockW", h: "clockH", minW: 30, minH: 14, in: [
        T(".mp-time", "time", "time", 8, 160, { also: "apS" }), T(".mp-ap", "ap", "AM / PM", 5, 80), T(".mp-date", "date", "date", 5, 80), T(".mp-temp", "temp", "temperature", 5, 80),
        T(".mp-analog", "an", "dial", 14, 200, { s: "analogS", text: false })] },
      stat("total", "mem", "Members"), stat("online", "on", "Online"), stat("offline", "off", "Offline")
    ];
  }

  edLay() { const s = this.settings; return JSON.stringify({ sizes: s.sizes, paint: s.paint, pics: s.pics, fixedW: s.fixedW, fixedH: s.fixedH, memberWidth: s.memberWidth, bub: { sdX: s.sdX, sdY: s.sdY, dkX: s.dkX, dkY: s.dkY } }); }

  // a stored layout as settings; the bubbles follow the card's size, so their places come back only when the size does
  edRead(j) { const { bub, ...l } = JSON.parse(j); return l.sizes.cardH === this.settings.sizes.cardH && l.memberWidth === this.settings.memberWidth ? l : { ...l, ...bub }; }

  edApply(j) {
    const l = this.edRead(j); Object.assign(this.settings, l);
    if ("sdX" in l) for (const id of ["mp-dock", "mp-side"]) { const d = document.getElementById(id); if (d) d._kbx = NaN; } // already in place: bubKeep must not move them again
  }

  // what goes to the disk: while editing, the last saved layout (so another setting saved meanwhile never keeps an unsaved edit)
  saveObj() { return this._ed ? { ...this.settings, ...this.edRead(this._ed.base) } : this.settings; }

  edNode(d) {
    const hd = document.getElementById("mp-header"); if (!hd) return null;
    for (const n of hd.querySelectorAll(d.sel)) { const r = n.getBoundingClientRect(); if (r.width > 0 && r.height > 0 && getComputedStyle(n).visibility !== "hidden") return n; }
    return null;
  }

  edRect(d, n) {
    let r = n.getBoundingClientRect();
    if (d.text) { const q = document.createRange(); q.selectNodeContents(n); const t = q.getBoundingClientRect(); if (t.width > 0 && t.height > 0) r = d.cut ? { left: Math.max(t.left, r.left), right: Math.min(t.right, r.right), top: t.top, bottom: t.bottom } : t; } // cut = a long name ends with "..." at its own edge
    return { l: r.left, t: r.top, r: r.right, b: r.bottom, cx: (r.left + r.right) / 2, cy: (r.top + r.bottom) / 2 };
  }

  edParts(g) { const out = []; for (const d of g.in) { const n = this.edNode(d); if (n) out.push({ d, n, r: this.edRect(d, n) }); } return out; }

  edBox(s) {
    const n = this.edNode(s.p || s.g); if (!n) return null;
    const b = this.edRect(s.p || s.g, n); if (s.p) return b;
    for (const { d, r } of this.edParts(s.g)) { if (d.pct) continue; /* the server picture is cut by its frame */ b.l = Math.min(b.l, r.l); b.t = Math.min(b.t, r.t); b.r = Math.max(b.r, r.r); b.b = Math.max(b.b, r.b); }
    return b;
  }

  // what is under the mouse: the smallest part wins, then the smallest frame
  edHit(x, y, alone) {
    let best = null, area = Infinity;
    const inside = r => x >= r.l && x <= r.r && y >= r.t && y <= r.b, size = r => (r.r - r.l) * (r.b - r.t);
    const gs = this.edGroups().filter(g => this.edNode(g));
    for (const g of gs) for (const { d, r } of this.edParts(g)) if (inside(r) && size(r) < area) { best = { g, p: d }; area = size(r); }
    if (!best) for (const g of gs) { const r = this.edRect(g, this.edNode(g)); if (inside(r) && size(r) < area) { best = { g, p: null }; area = size(r); } }
    if (!best) return null;
    if (!alone) best.p = null;
    return best;
  }

  // ---- COLORS WITH THE PENCIL ----
  // settings.paint: "all" / "bg" / "border" = the card, "mon" = the monitor, a group id = that group, "group/part" = one part.
  // Nothing in it = Auto: the preset / theme colors (settings.colors). A bigger choice replaces the smaller ones inside it.
  monGroups() {
    if (this._edM) return this._edM;
    const row = (cls, name, ic2, w2) => ({ id: "mm" + cls, sel: ".mm-row." + cls, n: name, in: [
      { key: "ic", sel: `.mm-row.${cls} .mm-a .mm-ic`, n: "icon" }, { key: "lab", sel: `.mm-row.${cls} .mm-l`, n: "names", text: true },
      { key: "val", sel: `.mm-row.${cls} .mm-v`, n: "number", text: true }, { key: "sub", sel: `.mm-row.${cls} .mm-s`, n: "small text", text: true },
      { key: "ic2", sel: `.mm-row.${cls} .mm-b .mm-ic`, n: ic2 + " icon" }, { key: "val2", sel: `.mm-row.${cls} .mm-v2`, n: ic2 + " number", text: true }, ...(w2 ? [{ key: "sub2", sel: `.mm-row.${cls} .mm-s2`, n: w2, text: true }] : [])] });
    return this._edM = [
      { id: "mmhead", sel: ".mm-head", n: "Windows & Uptime", in: [{ key: "ic", sel: ".mm-os .mm-ic", n: "Windows icon" }, { key: "lab", sel: ".mm-hl", n: "Windows text", text: true }, { key: "ic2", sel: ".mm-up .mm-ic", n: "Uptime icon" }, { key: "val", sel: ".mm-utv", n: "Uptime text", text: true }] },
      row("cpu", "CPU", "fan", "RPM"), row("gpu", "GPU", "fan", "RPM"), row("ram", "RAM", "temperature"), row("temps", "Motherboard", "SSD")];
  }

  paintKey() { // what the palette colors now; "" = it has no color of its own (your avatar)
    const E = this._ed, S = E.sel; if (!S) return this._view === "monitor" ? "mon" : E.tgt;
    if (S.g.id === "me") return "";
    return S.p && !S.p.pct ? S.g.id + "/" + S.p.key : S.g.id;
  }

  paintClear(mon) { const P = this.settings.paint; for (const k in P) if (/^(mon$|mm)/.test(k) === !!mon) delete P[k]; }

  // the picture that Color works on now: the one of the chosen frame / icon, or the card's with Border
  picOwn() { const E = this._ed, k = this.picKey(); return (k && (E.sel || E.tgt === "border") && this.settings.pics[k]) || null; }

  paintSet(v, live) { // v = "#rrggbb" or "" (Auto); live = more of the same drag in the color window: one Undo step for all of it
    const E = this._ed, own = this.picOwn(), k = this.paintKey(), P = this.settings.paint, pics = this.settings.pics; if (!own && !k) return;
    if (!live) this.edPush();
    if (own) own.c = v;
    else {
      if (k === "all") this.paintClear(false); else if (k === "mon") this.paintClear(true);
      else for (const q in P) if (q.startsWith(k + "/")) delete P[q];
      if (v) P[k] = v; else delete P[k];
      for (const q in pics) if (k === "all" || q === k || q.startsWith(k + "/")) pics[q].c = v;
    }
    this.uiStyle(); this.updateHeader();
  }

  paintCss() {
    const P = this.settings.paint; let css = "";
    const rule = (sel, c) => `${sel.split(",").map(x => "#mp-header " + x).join(",")}{--mpc:${c}!important;--mi-1:${c}!important;--mi-2:${c}!important;--mi-3:${c}!important;color:${c}!important}\n`;
    if (P.mon) { const w = p => `color-mix(in srgb,${P.mon} ${p}%,white)`; css += `#mp-header .mp-mon{--mp-th:${P.mon};--mp-th-l:${w(75)};--mp-th-xl:${w(50)};--mp-th-g:${P.mon}}\n`; }
    for (const g of [...this.cardGroups(), ...this.monGroups()]) {
      if (P[g.id]) { css += rule(g.sel, P[g.id]); for (const d of g.in) if (!d.pct) css += rule(d.sel, P[g.id]); }
      for (const d of g.in) if (P[g.id + "/" + d.key]) css += rule(d.sel, P[g.id + "/" + d.key]);
    }
    return css;
  }

  // the colors chosen with the pencil
  paintLoad(saved) {
    const P = {}, S = saved.paint && typeof saved.paint === "object" ? saved.paint : {};
    for (const k in S) if (/^[\w/]{1,40}$/.test(k) && /^#[0-9a-f]{6}$/i.test(S[k] || "")) P[k] = S[k].toLowerCase();
    return P;
  }

  // the palette beside the card: Color or Picture, one at a time
  edPalette() {
    const E = this._ed, h = this.h.bind(this);
    E.tgt = "all"; E.palOn = false; E.mode = "color"; E.touched = false; E.files = {};
    E.name = h("div", { className: "pl-n", title: "Drag: move this anywhere. Double click: back under the bar", ondblclick: () => { this._palAt = null; this.edSync(); } });
    E.modes = h("div", { className: "pl-t" }, ...[["color", "Color"], ["pic", "Picture"]].map(([k, t]) => { const b = h("button", { type: "button", textContent: t, onclick: () => { E.mode = k; this.edSync(); } }); b.dataset.t = k; return b; }));
    E.chips = h("div", { className: "pl-t pl-s" }, ...[["all", "Whole card"], ["bg", "Background"], ["border", "Border"]].map(([k, t]) => { const b = h("button", { type: "button", textContent: t, onclick: () => { E.tgt = k; this.edSync(); } }); b.dataset.t = k; return b; }));
    const sw = ["#ffffff", "#9aa4b8", "#2f9bff", "#19d3e6", "#14b8a6", "#23d160", "#a3e635", "#ffd35a", "#ff8a3d", "#ff4040", "#ff4fa3", "#9b6bff"].map(c => { const b = h("button", { type: "button", className: "pl-c", title: c, style: "background:" + c, onclick: () => this.paintSet(c) }); b.dataset.c = c; return b; });
    let live = false, raf = 0;
    E.pick = h("input", { type: "color", title: "Any color",
      oninput: () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; if (this._ed !== E) return; this.paintSet(E.pick.value, live); live = true; }); },
      onchange: () => { cancelAnimationFrame(raf); raf = 0; this.paintSet(E.pick.value, live); live = false; } });
    E.auto = h("button", { type: "button", className: "pl-a", textContent: "Auto", title: "Back to the card's own color", onclick: () => this.paintSet("") });
    E.pics = h("div", { className: "pl-p" });
    let held = false;
    E.thick = h("input", { type: "range", min: 4, max: 40, step: 1,
      oninput: () => { const p = this.settings.pics[this.picKey()]; if (!p) return; if (!held) { this.edPush(); held = true; } p.t = Number(E.thick.value); this.updateHeader(); },
      onchange: () => { held = false; } });
    E.thickV = h("span", { className: "pl-v" });
    E.thickR = h("div", { className: "pl-b pl-r" }, h("span", { textContent: "Thickness" }), E.thick, E.thickV);
    E.colorBox = h("div", { className: "pl-x" }, E.chips, h("div", { className: "pl-g" }, ...sw), h("div", { className: "pl-b" }, h("label", {}, E.pick, "Other color"), E.auto));
    E.picBox = h("div", { className: "pl-x" }, E.pics, E.thickR);
    return E.pal = h("div", { id: "mp-edpal", onpointerdown: e => this.edPalDrag(e) }, E.name, E.modes, E.colorBox, E.picBox);
  }

  // the short guide beside the card (the monitor has colors only)
  edInfoSync(x, y) {
    const E = this._ed, mon = this._view === "monitor", n = E.info, h = this.h.bind(this);
    E.bar.querySelector(".ed-info").classList.toggle("on", !!E.infoOn); n.style.display = E.infoOn ? "" : "none";
    if (!E.infoOn) return;
    if (n.dataset.v !== String(mon)) {
      n.dataset.v = String(mon);
      n.replaceChildren(...(mon ? [
        ["Click", "choose a panel"],
        ["Alt + click", "choose one part of it"],
        ["Colors", "color it (nothing chosen = all)"]
      ] : [
        ["Drag", "move it, it lines up with the others"],
        ["Shift + drag", "move it freely"],
        ["Alt + click", "choose one part only"],
        ["Corner handle", "make it bigger or smaller"],
        ["Card blue edges", "card height and width"],
        ["Frame", "size of the frame only"],
        ["Color", "color it, or the picture on it"],
        ["Save", "keep it and close"],
        ["Pencil", "close without saving"],
        ["Custom Style"],
        ["1. Palette", "open it from the bar"],
        ["2. Click", "what you want on the card"],
        ["3. Picture", "then + and your PNG or WebP"],
        ["Counter icon", "Alt + click to replace it"],
        ["Thickness", "of the picture frame"],
        ["Auto", "the picture's own colors"],
        ["None", "back to the normal look"],
        ["\u00d7", "click twice to delete it"]
      ]).concat(mon ? [["Save", "keep it and close"], ["Pencil", "close without saving"]] : []).flatMap(([a, b]) => b ? [h("b", { textContent: a }), h("span", { textContent: b })] : [h("b", { className: "in-t", textContent: a })]));
    }
    this.edBeside(n, x, y);
  }

  // puts a small panel to the left of the card (and of a bubble that stands there); no room = under the bar
  edBeside(n, x, y) {
    const r = document.getElementById("mp-header").getBoundingClientRect(), w = n.offsetWidth, h = n.offsetHeight, t = Math.max(2, Math.min(r.top, innerHeight - h - 2)); let l = r.left - w - 10;
    for (const _ of [0, 1]) for (const id of ["mp-dock", "mp-side"]) { const b = document.getElementById(id)?.getBoundingClientRect(); if (b && b.width && b.left < l + w && b.right > l && b.top < t + h && b.bottom > t) l = b.left - w - 6; }
    if (l < 2) return this.edUnder(n, x, y);
    n.style.left = Math.round(l) + "px"; n.style.top = Math.round(t) + "px";
  }

  // puts a small panel under the bar, or over it when there is no room
  edUnder(n, x, y) {
    const w = n.offsetWidth, h = n.offsetHeight, bh = this._ed.bar.offsetHeight;
    n.style.left = Math.round(Math.min(Math.max(2, x), innerWidth - w - 2)) + "px";
    n.style.top = Math.round(y + bh + 5 + h < innerHeight ? y + bh + 5 : Math.max(2, y - h - 5)) + "px";
  }

  // the palette shows what is chosen, then its colors or its pictures
  edPalSync(x, y) {
    const E = this._ed, S = E.sel, mon = this._view === "monitor", pk = this.picKey(), own = this.picOwn(), k = own ? "picture" : this.paintKey(), now = own ? own.c : this.settings.paint[k] || "";
    const hint = !mon && !S && !E.touched; // opened with nothing chosen: one line, until something on the card is clicked
    E.pal.style.display = E.palOn ? "" : "none"; E.pal.classList.toggle("hint", hint); E.bar.querySelector(".ed-color").classList.toggle("on", E.palOn);
    if (!E.palOn) return;
    const pic = !!pk && E.mode === "pic", on = (n, v) => { n.style.display = v ? "" : "none"; };
    E.name.textContent = hint ? "Click something on the card" : S ? S.g.n + (S.p && !S.p.pct ? ": " + S.p.n : "") + (!k && !pic ? " has no color of its own" : "") : mon ? "Whole monitor" : "Card";
    on(E.modes, !hint && pk); on(E.colorBox, !hint && !pic); on(E.picBox, !hint && pic);
    for (const b of E.modes.children) b.classList.toggle("on", (b.dataset.t === "pic") === pic);
    on(E.chips, !S && !mon);
    for (const b of E.chips.children) b.classList.toggle("on", b.dataset.t === E.tgt);
    for (const b of E.pal.querySelectorAll(".pl-c")) { b.disabled = !k; b.classList.toggle("on", b.dataset.c === now); }
    E.pick.disabled = !k; if (now && document.activeElement !== E.pick) E.pick.value = now;
    E.auto.disabled = !k; E.auto.classList.toggle("on", !now);
    if (!hint && pic) this.edPicSync(pk);
    const at = this._palAt; if (hint || !at) return this.edUnder(E.pal, x + (E.bar.offsetWidth - E.pal.offsetWidth) / 2, y); // under the middle of the bar // dragged by hand: it stays there, inside the window
    E.pal.style.left = Math.max(2, Math.min(at.x, innerWidth - E.pal.offsetWidth - 2)) + "px"; E.pal.style.top = Math.max(2, Math.min(at.y, innerHeight - E.pal.offsetHeight - 2)) + "px";
  }

  // the palette moves by any empty place on it; a double click on its name puts it back under the bar
  edPalDrag(e) {
    const E = this._ed; if (!E || e.button !== 0 || E.pal.classList.contains("hint") || e.target.closest("button,input,label,.pl-p")) return;
    e.preventDefault(); const r = E.pal.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    const move = m => { if (this._ed !== E || !m.buttons) return end(); if (!this._palAt && Math.abs(m.clientX - x0) + Math.abs(m.clientY - y0) < 4) return; this._palAt = { x: Math.round(r.left + m.clientX - x0), y: Math.round(r.top + m.clientY - y0) }; this.edSync(); };
    const end = () => { window.removeEventListener("pointermove", move, true); for (const t of ["pointerup", "pointercancel"]) window.removeEventListener(t, end, true); };
    window.addEventListener("pointermove", move, true); for (const t of ["pointerup", "pointercancel"]) window.addEventListener(t, end, true);
  }

  // the small pictures: None, the files of this kind, +
  edPicSync(k) {
    const E = this._ed, dir = this.picDir(k), p = this.settings.pics[k];
    if (!E.files[dir]) { E.files[dir] = []; this.picFiles(dir).then(l => { if (this._ed === E) { E.files[dir] = l; this.edSync(); } }); }
    const names = E.files[dir], key = [k, p ? p.f : "", ...names.map(n => n + (this.picGet(dir, n) ? "+" : "-"))].join("|");
    if (E.pics._k !== key) {
      E.pics._k = key; const h = this.h.bind(this), top = E.pics.scrollTop;
      const tile = (cls, text, title, fn) => h("button", { type: "button", className: cls, textContent: text, title, onclick: fn });
      E.pics.replaceChildren(tile(p ? "" : "on", "None", "The normal look", () => this.picSet(k, "")), ...names.map(n => {
        const g = this.picGet(dir, n), b = tile(p && p.f === n ? "on" : "", "", n, () => this.picSet(k, n)); if (g) b.style.backgroundImage = 'url("' + g.url + '")';
        const x = tile("pl-d", "\u00d7", "Delete this picture's file (click twice)", () => { if (x.classList.contains("arm")) this.picDelete(dir, n); else { x.classList.add("arm"); setTimeout(() => x.classList.remove("arm"), 3000); } });
        return h("div", {}, b, x);
      }), tile("pl-n2", "+", "Add a picture (PNG or WebP with a clear background)", () => this.picPick(k)));
      E.pics.scrollTop = top;
    }
    E.thickR.style.display = p && dir === "Frames" ? "" : "none";
    if (p) { E.thickV.textContent = p.t + "px"; if (Number(E.thick.value) !== p.t) E.thick.value = p.t; }
  }

  edToggle() { if (this._ed) this.edEnd(false); else this.edStart(); }

  edStart() {
    if (this._ed || !document.getElementById("mp-header")) return;
    const h = this.h.bind(this), btn = (cls, path, title, fn) => { const b = h("button", { type: "button", className: cls, title, ariaLabel: title, onclick: e => { e.stopPropagation(); fn(); } }); b.innerHTML = '<svg viewBox="0 0 24 24">' + path + "</svg>"; return b; };
    const E = this._ed = { base: this.edLay(), undo: [], sel: null, frame: false, drag: null, view: this._view };
    E.grip = h("i", { title: "Drag to change the size" });
    E.box = h("div", { id: "mp-edsel" }, ...["t", "r", "b", "l"].map(k => { const n = h("b", { title: "Drag this side" }); n.dataset.e = k; return n; }), E.grip); // the four sides answer only in Frame
    E.big = h("div", { id: "mp-edbig" }); // the group's frame, shown while one part inside it is selected
    E.bar = h("div", { id: "mp-edbar" },
      btn("ed-save", '<path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7M7 3v4a1 1 0 0 0 1 1h7"/>', "Save and close", () => this.edEnd(true)),
      btn("ed-undo", '<path d="M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>', "Undo: one step back", () => this.edUndo()),
      btn("ed-reset", '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5"/>', "Reset: back to the built-in layout", () => this.edReset()),
      btn("ed-frame", '<path d="M7 4.5h10M7 19.5h10M4.5 7v10M19.5 7v10"/><rect x="2" y="2" width="5" height="5" rx="1"/><rect x="17" y="2" width="5" height="5" rx="1"/><rect x="2" y="17" width="5" height="5" rx="1"/><rect x="17" y="17" width="5" height="5" rx="1"/>', "Frame: change the size of the frame only", () => { E.frame = !E.frame; if (E.frame && E.sel) E.sel = { g: E.sel.g, p: null }; this.edSync(); }),
      btn("ed-color", '<path d="M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8z"/><g stroke="none"><circle cx="6.5" cy="12.5" r="1.7" fill="#4db5ff"/><circle cx="8.5" cy="7.5" r="1.7" fill="#5ee08a"/><circle cx="13.5" cy="6" r="1.7" fill="#ffd35a"/><circle cx="17.5" cy="10.2" r="1.7" fill="#ff6b6b"/></g>', "Colors and pictures", () => { E.palOn = !E.palOn; E.infoOn = false; if (E.palOn && !E.sel) E.touched = false; this.edSync(); }),
      btn("ed-info", '<circle cx="12" cy="12" r="10"/><path d="M12 11.5v5M12 7.5v.1"/>', "How to use", () => { E.infoOn = !E.infoOn; E.palOn = false; this.edSync(); }));
    E.info = h("div", { id: "mp-edinfo" });
    E.edges = [["h", "Drag: card height"], ["w", "Drag: card width"]].map(([k, title]) => { const n = h("div", { className: "mp-edc", title }); n.dataset.c = k; return n; }); // the card itself: bottom edge and left edge
    E.guides = [0, 1].map(() => h("div", { className: "mp-edg" })); // the magnet's lines: up-down, left-right
    document.body.append(...E.edges, ...E.guides, E.big, E.box, E.bar, this.edPalette(), E.info);
    const inCard = e => { const hd = document.getElementById("mp-header"); return !!(hd && e.target instanceof Node && hd.contains(e.target)); };
    const eat = e => { e.preventDefault(); e.stopImmediatePropagation(); };
    E.down = e => {
      if (E.edges.includes(e.target)) { eat(e); if (e.button === 0 && !E.drag) this.edCard(e.target.dataset.c, e); return; }
      const own = e.target instanceof Node && E.box.contains(e.target), grip = e.target === E.grip || (own && !e.altKey); // the handle sizes what is selected, with or without Alt
      if (!own && !inCard(e)) return;
      eat(e);
      if (e.button !== 0 || E.drag) return;
      E.touched = true;
      if (!grip) { E.sel = this.edHit(e.clientX, e.clientY, e.altKey); if (E.sel && E.sel.p) E.frame = false; } // one part alone has no frame
      this.edSync();
      if (E.sel && this._view !== "monitor") this.edDrag(grip ? (E.frame ? "frame" : "size") : "move", e);
    };
    E.block = e => { if (E.edges.includes(e.target) || (e.target instanceof Node && E.box.contains(e.target)) || inCard(e)) eat(e); };
    window.addEventListener("pointerdown", E.down, true);
    for (const t of ["mousedown", "click", "dblclick"]) window.addEventListener(t, E.block, true);
    this.edSync();
  }

  // close the mode without drawing anything (also used when the plugin stops)
  edClose() {
    const E = this._ed; if (!E) return;
    if (E.drag) E.drag.cancel();
    window.removeEventListener("pointerdown", E.down, true);
    for (const t of ["mousedown", "click", "dblclick"]) window.removeEventListener(t, E.block, true);
    E.box.remove(); E.big.remove(); E.bar.remove(); E.pal.remove(); E.info.remove(); [...E.edges, ...E.guides].forEach(n => n.remove());
    document.getElementById("mp-header")?.classList.remove("mp-ed");
    document.querySelector("#mp-dock .dk-pen")?.classList.remove("ed-on");
    this._ed = null;
  }

  edEnd(keep) {
    const E = this._ed; if (!E) return;
    const changed = this.edLay() !== E.base;
    if (!keep) this.edApply(E.base);
    this.edClose();
    if (keep) { this.store.save("settings", this.saveObj()); this.api.UI.showToast("Layout saved", { type: "success" }); }
    else if (changed) { this.uiStyle(); this.updateHeader(); this.api.UI.showToast("Edit mode closed without saving", { type: "info" }); }
  }

  edUndo() {
    const E = this._ed, last = E && E.undo.pop(); if (!last) return;
    this.edApply(last); this.uiStyle(); this.updateHeader();
  }

  edPush() { const u = this._ed.undo; u.push(this.edLay()); if (u.length > 50) u.shift(); }

  edReset() {
    this.edPush(); this._ed.sel = null;
    if (this._view === "monitor") { this.paintClear(true); this.uiStyle(); this.updateHeader(); return; }
    this.paintClear(false); this.settings.pics = {};
    const S = this.settings, M = this.MY_CARD, z = { ...S.sizes };
    for (const k in this.DEFAULT_SIZES) if (!/^(bg[XYZ]$|gearS$)/.test(k)) z[k] = M.sizes[k] ?? this.DEFAULT_SIZES[k]; // the background picture and the buttons are not part of the layout
    S.sizes = z; S.fixedW = M.fixedW; S.fixedH = M.fixedH; S.memberWidth = M.memberWidth;
    this.uiStyle(); this.updateHeader();
  }

  // height or width of the whole card; the card is held at its top right corner, so the width opens to the left
  edCard(k, e) {
    const E = this._ed, S = this.settings, x0 = e.clientX, y0 = e.clientY, h0 = S.sizes.cardH ?? this.DEFAULT_SIZES.cardH, w0 = this.clampW(S.memberWidth), before = this.edLay();
    let px = x0, py = y0, raf = 0;
    const hd = document.getElementById("mp-header"), wrap = hd.closest('[class*="membersWrap_"]'), WP = ["width", "min-width", "max-width"];
    // the counters hang on the bottom edge and the avatar on the left one: whatever a new size moves is put back on its place (the names are not tied to an edge)
    const items = this.cardGroups().filter(g => !g.auto).map(g => { const n = hd.querySelector(g.sel), r = n && n.getBoundingClientRect(); return r && r.width ? { g, n, x: r.left, y: r.top, t: n.style.translate } : null; }).filter(Boolean);
    const drift = i => { i.n.style.translate = i.t; const r = i.n.getBoundingClientRect(); return [i.x - r.left, i.y - r.top]; };
    const hold = () => { for (const i of items) { const [x, y] = drift(i); if (Math.abs(x) > 0.05 || Math.abs(y) > 0.05) i.n.style.translate = x + "px " + y + "px"; } };
    // while the mouse moves only the card itself is touched; the full redraw comes once, at the end
    const paint = () => {
      raf = 0;
      if (k === "h") { S.sizes.cardH = this.clampH(Math.max(1, h0 + py - y0)); this.applyCardSize(hd); }
      else { S.memberWidth = this.clampW(Math.max(1, w0 + x0 - px)); if (wrap) for (const p of WP) wrap.style.setProperty(p, S.memberWidth + "px", "important"); hd.style.setProperty("--mp-cw", Math.round(hd.getBoundingClientRect().width) + "px"); }
      hold(); this.edSync();
    };
    const draw = () => { for (const i of items) i.n.style.translate = i.t; if (wrap) for (const p of WP) wrap.style.removeProperty(p); this.uiStyle(); this.updateHeader(); };
    const move = ev => { if (ev.pointerId !== e.pointerId) return; px = ev.clientX; py = ev.clientY; if (!raf) raf = requestAnimationFrame(paint); };
    const off = () => { cancelAnimationFrame(raf); raf = 0; window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", stop, true); E.drag = null; };
    const keep = () => { // the same places, written into the layout
      const Z = S.sizes, r1 = v => Math.round(v * 10) / 10; let any = false;
      for (const i of items) { const [x, y] = drift(i); if (Math.abs(x) < 0.05 && Math.abs(y) < 0.05) continue; any = true; Z[i.g.x] = r1((Number(Z[i.g.x]) || 0) + x); Z[i.g.y] = r1((Number(Z[i.g.y]) || 0) + y); }
      if (any) { this.uiStyle(); this.updateHeader(); }
    };
    const stop = () => { off(); this.edApply(before); draw(); };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      off(); if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 0) { px = ev.clientX; py = ev.clientY; paint(); draw(); hd.style.setProperty("--mp-cw", Math.round(hd.getBoundingClientRect().width) + "px"); keep(); }
      if (S.sizes.cardH !== h0 || S.memberWidth !== w0) { E.undo.push(before); if (E.undo.length > 50) E.undo.shift(); if (this._tab === "card") this.dlgRefresh(); }
      this.edSync();
    };
    E.sel = null; E.drag = { live: true, cancel: () => { off(); draw(); } }; this.edSync();
    window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", stop, true);
  }

  // the magnet: where a dragged group (m = its box now) sticks on one axis. Everything on the card counts, near or far: the line closest to the mouse wins (within 5px), so moving a little picks another one.
  // Side by side or one under the other = the same line (start, middle or end); next to each other = a 6px gap, or the gap two neighbours already have; last, the middle of the card
  edSnap(m, others, card, x) {
    const NEAR = 5, GAP = 6, [a, b, c, d] = x ? ["l", "r", "t", "b"] : ["t", "b", "l", "r"], apart = (p, q, lo, hi) => Math.max(q[lo] - p[hi], p[lo] - q[hi]);
    let best = null;
    const put = (v, dist, o, at, plus = 0) => { const s = Math.abs(v) - plus; if (Math.abs(v) <= NEAR && (!best || s < best.s - 0.2 || (s < best.s + 0.2 && dist < best.dist))) best = { v, s, dist, o, at }; };
    for (const o of others) {
      const cross = apart(m, o, c, d), main = apart(m, o, a, b), dist = Math.hypot(Math.max(0, cross), Math.max(0, main));
      if (cross >= -4) { put(o[a] - m[a], dist, o, o[a]); put(o[b] - m[b], dist, o, o[b]); const mid = (o[a] + o[b]) / 2; put(mid - (m[a] + m[b]) / 2, dist, o, mid, Math.abs((o[b] - o[a]) - (m[b] - m[a])) < 6 ? 0.6 : 0); } // almost the same size: the middle line comes a little before the edges, they are 1-2px apart
      if (cross < 0) {
        const gaps = [GAP];
        for (const q of others) if (q !== o && apart(q, o, c, d) < 0) { const g = apart(q, o, a, b); if (g >= 2 && g <= 80) gaps.push(g); }
        for (const g of gaps) { put(o[b] + g - m[a], dist, o, null); put(o[a] - g - m[b], dist, o, null); }
      }
    }
    const mid = x ? (card.left + card.right) / 2 : (card.top + card.bottom) / 2;
    put(mid - (m[a] + m[b]) / 2, 9999, { l: card.left, r: card.right, t: card.top, b: card.bottom }, mid);
    return best;
  }

  // the thin line that shows what the group sticks to: along the shared line, or across the gap
  edGuide(i, hit, m) {
    const s = this._ed.guides[i].style; if (!hit) { s.display = "none"; return; }
    const x = i === 0, o = hit.o; let l, t, w = 1, h = 1;
    if (hit.at !== null) { if (x) { l = hit.at; t = Math.min(o.t, m.t); h = Math.max(o.b, m.b) - t; } else { t = hit.at; l = Math.min(o.l, m.l); w = Math.max(o.r, m.r) - l; } }
    else if (x) { l = Math.min(o.r, m.r); w = Math.max(o.l, m.l) - l; t = (Math.max(o.t, m.t) + Math.min(o.b, m.b)) / 2; }
    else { t = Math.min(o.b, m.b); h = Math.max(o.t, m.t) - t; l = (Math.max(o.l, m.l) + Math.min(o.r, m.r)) / 2; }
    s.display = "block"; s.left = l + "px"; s.top = t + "px"; s.width = Math.max(1, w) + "px"; s.height = Math.max(1, h) + "px";
  }

  edDrag(kind, e) {
    const E = this._ed, S = E.sel, d0 = S.p || S.g, node = this.edNode(d0), hd = document.getElementById("mp-header");
    if (!node || !hd) return;
    const box = this.edBox(S), card = hd.getBoundingClientRect(), z = this.sz(), W = box.r - box.l, H = box.b - box.t;
    const er = node.getBoundingClientRect(), fr = S.p ? null : this.edRect(S.g, node), parts = S.p ? [{ d: S.p, n: node, r: box }] : this.edParts(S.g);
    const cs = getComputedStyle(node), m = cs.transform && cs.transform !== "none" ? new DOMMatrixReadOnly(cs.transform) : { m41: 0, m42: 0 };
    const t0 = parseFloat(node.style.translate) || 0, pad = S.g.auto && !S.p ? 4 : 0; // the names are kept 4px inside the card by a small shift: it becomes part of the place
    const ox = (er.left + er.right) / 2 - m.m41 - t0, oy = (er.top + er.bottom) / 2 - m.m42; // the point CSS scales around
    const mar = ["marginTop", "marginRight", "marginBottom", "marginLeft"].map(k => parseFloat(cs[k]) || 0);
    const val = d => { const n = d.fit && this.edNode(d); return n ? parseFloat(getComputedStyle(n).fontSize) || z[d.s] : z[d.s]; }; // a shrunk text starts from the size on screen
    const big = S.p && this.edBox({ g: S.g, p: null }), group = S.p ? this.edParts(S.g) : null, fr0 = S.p && this.edRect(S.g, this.edNode(S.g));
    const vals = new Map(S.g.in.map(d => [d, val(d)]));
    let lo = 0.1, hi = 10;
    if (kind === "size") {
      for (const { d } of parts) if (S.p || !d.pct) { lo = Math.max(lo, Math.min(1, d.min / vals.get(d))); hi = Math.min(hi, Math.max(1, d.max / vals.get(d))); }
      if (fr) lo = Math.max(lo, Math.min(1, Math.max(S.g.minW / W, S.g.minH / H)));
    }
    const side = (kind === "frame" && e.target.dataset.e) || "all"; let L = box.l, T = box.t; // a dragged side moves alone, the handle moves the four sides
    // the handle never cuts the contents: a side that reaches them stops there and the others go on
    const inn = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (const p of parts) if (!p.d.pct) { inn.l = Math.min(inn.l, p.r.l); inn.t = Math.min(inn.t, p.r.t); inn.r = Math.max(inn.r, p.r.r); inn.b = Math.max(inn.b, p.r.b); }
    const grow = (a, b, ia, ib, v, min) => { // a / b = the two sides, ia / ib = the contents, v = how far each side goes out (minus = in)
      let x = a - v, y = b + v;
      if (ia >= a && ia < Infinity) x = Math.min(x, ia);
      if (ib <= b && ib > -Infinity) y = Math.max(y, ib);
      if (y - x < min) { const c = (a + b) / 2; x = c - min / 2; y = c + min / 2; }
      return [x, y];
    };
    const x0 = e.clientX, y0 = e.clientY; let px = x0, py = y0, raf = 0, on = false, dx = 0, dy = 0, k = 1, w = W, hh = H, free = e.shiftKey;
    const others = kind === "move" && !S.p ? this.edGroups().filter(g => g !== S.g && this.edNode(g)).map(g => this.edBox({ g, p: null })) : null; // the magnet is for whole groups only
    const clamp = (v, a, b) => (a > b ? 0 : Math.min(b, Math.max(a, v)));
    const all = [node, ...parts.map(p => p.n)];
    const clean = () => { for (const n of all) for (const c of ["translate", "scale", "width", "height", "minWidth", "maxWidth", "margin"]) n.style[c] = ""; if (S.g.id === "chan" && !S.p) for (const c of ["alignItems", "justifyContent", "display"]) node.style[c] = ""; };
    const show = b => this.edOutline(b);
    const paint = () => {
      raf = 0;
      if (!on) { if (Math.abs(px - x0) < 3 && Math.abs(py - y0) < 3) return; on = true; }
      if (kind === "move") {
        dx = clamp(px - x0, card.left + pad - box.l, card.right - pad - box.r); dy = clamp(py - y0, card.top - box.t, card.bottom - box.b);
        if (others) {
          const at = () => ({ l: box.l + dx, t: box.t + dy, r: box.r + dx, b: box.b + dy }), m = at(), inside = (v, lo, hi) => v >= lo - 0.1 && v <= hi + 0.1;
          let sx = free ? null : this.edSnap(m, others, card, true), sy = free ? null : this.edSnap(m, others, card, false);
          if (sx && !inside(dx + sx.v, card.left + pad - box.l, card.right - pad - box.r)) sx = null;
          if (sy && !inside(dy + sy.v, card.top - box.t, card.bottom - box.b)) sy = null;
          dx = sx ? Math.round((dx + sx.v) * 10) / 10 : Math.round(dx);
          dy = sy ? Math.round((dy + sy.v) * 10) / 10 : Math.round(dy);
          this.edGuide(0, sx, at()); this.edGuide(1, sy, at());
        } else { dx = Math.round(dx); dy = Math.round(dy); }
        node.style.translate = t0 + dx + "px " + dy + "px";
        show({ l: box.l + dx, t: box.t + dy, r: box.r + dx, b: box.b + dy });
      } else if (kind === "size") {
        k = Math.min(hi, Math.max(lo, 1 + (px - x0 + py - y0) / (W + H)));
        node.style.scale = String(k); node.style.translate = (box.l - ox) * (1 - k) + "px " + (box.t - oy) * (1 - k) + "px";
        show({ l: box.l, t: box.t, r: box.l + W * k, b: box.t + H * k });
      } else {
        if (side === "all") {
          const [xa, xb] = grow(box.l, box.r, inn.l, inn.r, px - x0, S.g.minW), [ya, yb] = grow(box.t, box.b, inn.t, inn.b, py - y0, S.g.minH);
          L = xa; T = ya; w = Math.round((xb - xa) * 10) / 10; hh = Math.round((yb - ya) * 10) / 10;
        } else {
        if (side === "l" || side === "r") w = Math.round(Math.max(S.g.minW, W + (side === "l" ? x0 - px : px - x0)));
        if (side === "t" || side === "b") hh = Math.round(Math.max(S.g.minH, H + (side === "t" ? y0 - py : py - y0)));
        L = side === "l" ? box.r - w : box.l; T = side === "t" ? box.b - hh : box.t;
        }
        const mw = (er.right - er.left - w) / 2, mh = (er.bottom - er.top - hh) / 2, st = node.style;
        st.width = w + "px"; st.height = hh + "px"; st.minWidth = "0"; st.maxWidth = "none"; st.margin = `${mar[0] + mh}px ${mar[1] + mw}px ${mar[2] + mh}px ${mar[3] + mw}px`;
        if (S.g.id === "chan") { st.display = "flex"; st.alignItems = "center"; st.justifyContent = "safe center"; }
        st.translate = ""; for (const p of parts) p.n.style.translate = "";
        const r = node.getBoundingClientRect(), tx = L - r.left, ty = T - r.top; st.translate = tx + "px " + ty + "px";
        const sh = parts.map(p => { const q = this.edRect(p.d, p.n); return [p.r.cx - q.cx, p.r.cy - q.cy]; }); // the contents stay where they are
        parts.forEach((p, i) => { if (!parts.some(o => o !== p && o.n.contains(p.n))) p.n.style.translate = sh[i][0] + "px " + sh[i][1] + "px"; });
        show({ l: L, t: T, r: L + w, b: T + hh });
      }
    };
    const move = ev => { if (ev.pointerId !== e.pointerId) return; px = ev.clientX; py = ev.clientY; free = ev.shiftKey; if (!raf) raf = requestAnimationFrame(paint); };
    const off = () => { cancelAnimationFrame(raf); raf = 0; window.removeEventListener("pointermove", move, true); window.removeEventListener("pointerup", up, true); window.removeEventListener("pointercancel", stop, true); };
    const noGuides = () => E.guides.forEach(n => { n.style.display = "none"; });
    const stop = () => { off(); noGuides(); clean(); E.drag = null; this.edSync(); };
    const up = ev => {
      if (ev.pointerId !== e.pointerId) return;
      px = ev.clientX; py = ev.clientY; free = ev.shiftKey; off(); paint(); noGuides(); clean(); E.drag = null;
      if (!on) { this.edSync(); return; }
      this.edPush();
      const Z = this.settings.sizes, r1 = v => Math.round(v * 10) / 10, add = (key, v) => { Z[key] = r1((Number(Z[key]) || 0) + v); };
      // one part alone: when the big frame on screen is not the real one (a part had left it, or its size is automatic), the real one takes its place and size
      const bake = S.p && big && (["l", "t", "r", "b"].some(q => Math.abs(big[q] - fr0[q]) > 0.5) || (S.g.auto && kind === "size" && !(z[S.g.w] && z[S.g.h])));
      if (kind === "move" && !bake) { add(d0.x, dx + t0); add(d0.y, dy); this.uiStyle(); this.updateHeader(); return; }
      if (S.g.free && !Z[S.g.free] && (!S.p || bake || (S.p.fit && kind === "size"))) { Z[S.g.free] = 1; for (const d of S.g.in) if (d.fit) Z[d.s] = r1(vals.get(d)); } // sized by hand: this group is not auto-shrunk any more
      const at = c => ({ x: box.l + k * (c.cx - box.l), y: box.t + k * (c.cy - box.t) });
      let wantF = null; const want = [];
      if (bake) {
        Z[S.g.w] = r1(big.r - big.l); Z[S.g.h] = r1(big.b - big.t); wantF = { x: (big.l + big.r) / 2, y: (big.t + big.b) / 2 };
        if (kind === "size") { Z[S.p.s] = r1(vals.get(S.p) * k); if (S.p.also) Z[S.p.also] = r1(z[S.p.also] * k); }
        for (const p of group) {
          const holds = p.d !== S.p && p.n.contains(node), goes = p.d === S.p || node.contains(p.n); // holds = the time around the chosen AM / PM: kept by its corner
          want.push([p, holds ? { l: p.r.l, t: p.r.t } : !goes ? { x: p.r.cx, y: p.r.cy } : kind === "size" ? at(p.r) : { x: p.r.cx + dx, y: p.r.cy + dy }]);
        }
      } else if (kind === "size") {
        if (S.p) { Z[S.p.s] = r1(vals.get(S.p) * k); if (S.p.also) Z[S.p.also] = r1(z[S.p.also] * k); want.push([parts[0], at(box)]);
        }
        else {
          if (!S.g.auto || z[S.g.w]) Z[S.g.w] = r1((er.right - er.left) * k);
          if (S.g.id !== "chan" || z[S.g.h]) Z[S.g.h] = r1((er.bottom - er.top) * k);
          for (const d of S.g.in) if (!d.pct) Z[d.s] = r1(vals.get(d) * k);
          wantF = at(fr); for (const p of parts) want.push([p, at(p.r)]);
        }
      } else {
        Z[S.g.w] = w; Z[S.g.h] = hh; wantF = { x: L + w / 2, y: T + hh / 2 };
        for (const p of parts) want.push([p, { x: p.r.cx, y: p.r.cy }]);
        for (const d of S.g.in) if (d.pct) { const lw = 2 * z.lineW; Z[d.s] = r1(z[d.s] * (Math.min(W, H) - lw) / Math.max(4, Math.min(w, hh) - lw)); } // the picture is a % of its frame
      }
      this.uiStyle(); this.updateHeader();
      if (kind === "size" && S.p && S.g.auto && Z[S.g.w]) { const cut = node.scrollWidth - node.clientWidth; if (cut > 0) { Z[S.g.w] = r1(Z[S.g.w] + cut + 1); this.uiStyle(); } } // a name made bigger than its frame: the frame widens, the name is not cut
      // the real result against what was on screen: the difference goes into the offsets
      let fx = 0, fy = 0;
      if (wantF) { const q = this.edRect(S.g, this.edNode(S.g)); fx = wantF.x - q.cx; fy = wantF.y - q.cy; add(S.g.x, fx); add(S.g.y, fy); }
      const fix = want.map(([p, c]) => { const q = this.edRect(p.d, p.n); return "l" in c ? [p, c.l - q.l - fx, c.t - q.t - fy] : [p, c.x - q.cx - fx, c.y - q.cy - fy]; });
      for (const [p, x, y] of fix) {
        const o = fix.find(f => f[0] !== p && f[0].n.contains(p.n)); // AM / PM sits inside the time
        add(p.d.x, x - (o ? o[1] : 0)); add(p.d.y, y - (o ? o[2] : 0));
      }
      this.uiStyle(); this.updateHeader();
    };
    E.drag = { cancel: () => { off(); noGuides(); clean(); E.drag = null; } };
    window.addEventListener("pointermove", move, true); window.addEventListener("pointerup", up, true); window.addEventListener("pointercancel", stop, true);
  }

  edOutline(b, el) {
    const s = (el || this._ed.box).style; if (!b) { s.display = "none"; return; }
    s.display = "block"; s.left = b.l - 3 + "px"; s.top = b.t - 3 + "px"; s.width = b.r - b.l + 6 + "px"; s.height = b.b - b.t + 6 + "px";
  }

  // the bar and the outline follow the card
  edSync() {
    const E = this._ed; if (!E || (E.drag && !E.drag.live)) return;
    const hd = document.getElementById("mp-header"), show = !!hd, mon = this._view === "monitor";
    if (E.view !== this._view) { E.view = this._view; E.sel = null; E.frame = false; }
    document.querySelector("#mp-dock .dk-pen")?.classList.add("ed-on");
    hd?.classList.toggle("mp-ed", show);
    E.bar.style.display = show ? "" : "none"; for (const n of E.edges) n.style.display = show && !mon ? "" : "none";
    E.bar.querySelector(".ed-frame").style.display = mon ? "none" : ""; E.box.classList.toggle("still", mon);
    if (!show) { E.pal.style.display = E.info.style.display = "none"; this.edOutline(null); this.edOutline(null, E.big); return; }
    E.bar.classList.toggle("frame", E.frame); E.box.classList.toggle("frame", E.frame); E.box.classList.toggle("one", !!(E.sel && E.sel.p));
    E.bar.querySelector(".ed-undo").disabled = !E.undo.length;
    this.edOutline(E.sel ? this.edBox(E.sel) : null);
    this.edOutline(E.sel && E.sel.p ? this.edBox({ g: E.sel.g, p: null }) : null, E.big);
    const r = hd.getBoundingClientRect(); E.bar.style.width = Math.min(270, Math.floor(r.width)) + "px"; // as wide as the card
    const w = E.bar.offsetWidth, h = E.bar.offsetHeight, x = Math.min(Math.max(2, (r.left + r.right - w) / 2), innerWidth - w - 2);
    const [eh, ew] = E.edges.map(n => n.style);
    eh.left = r.left + "px"; eh.top = r.bottom - 4 + "px"; eh.width = r.width + "px"; ew.left = r.left - 5 + "px"; ew.top = r.top + "px"; ew.height = r.height + "px";
    let y = r.bottom + 6;
    for (const id of ["mp-dock", "mp-side"]) { // never on top of a bubble that sits under the card
      const d = document.getElementById(id); if (!d) continue;
      const L = parseFloat(d.style.left), T = parseFloat(d.style.top);
      if (L < x + w && L + d.offsetWidth > x && T < y + h && T + d.offsetHeight > y) y = T + d.offsetHeight + 6;
    }
    y = Math.min(y, innerHeight - h - 2); E.bar.style.left = Math.round(x) + "px"; E.bar.style.top = Math.round(y) + "px";
    this.edPalSync(x, y); this.edInfoSync(x, y);
  }

  edModeCss() {
    return `#mp-header.mp-ed,#mp-header.mp-ed *{cursor:default!important;user-select:none!important}
#mp-edsel{position:fixed;z-index:9991;display:none;box-sizing:border-box;pointer-events:none;border:1px solid rgba(255,255,255,.75);border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.45)}
#mp-edsel.one{border-color:#ffd35a}
#mp-edbig{position:fixed;z-index:9990;display:none;box-sizing:border-box;pointer-events:none;border:1px dashed rgba(255,255,255,.75);border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.45)}
#mp-edsel.frame{border-style:dashed;border-color:#3ddc84}
#mp-edsel i{position:absolute;right:-6px;bottom:-6px;width:11px;height:11px;box-sizing:border-box;border-radius:3px;background:#fff;border:1px solid rgba(0,0,0,.6);cursor:nwse-resize;pointer-events:auto;touch-action:none}
.mp-edg{position:fixed;z-index:9992;display:none;pointer-events:none;background:#ff4fa3;box-shadow:0 0 3px #ff4fa3}
.mp-edc{position:fixed;z-index:9989;touch-action:none}
.mp-edc::after{content:"";position:absolute;background:#2a8cff;border-radius:2px;opacity:.75}
.mp-edc:hover::after{opacity:1;box-shadow:0 0 6px #2a8cff}
.mp-edc[data-c=h]{height:9px;cursor:ns-resize}.mp-edc[data-c=h]::after{left:0;right:0;top:3px;height:2px}
.mp-edc[data-c=w]{width:9px;cursor:ew-resize}.mp-edc[data-c=w]::after{top:0;bottom:0;left:4px;width:2px}
#mp-edsel.still i{display:none}
#mp-edsel b{display:none;position:absolute;pointer-events:auto;touch-action:none}
#mp-edsel.frame b{display:block}
#mp-edsel b[data-e=t]{left:0;right:0;top:-5px;height:8px;cursor:ns-resize}
#mp-edsel b[data-e=b]{left:0;right:0;bottom:-5px;height:8px;cursor:ns-resize}
#mp-edsel b[data-e=l]{top:0;bottom:0;left:-5px;width:8px;cursor:ew-resize}
#mp-edsel b[data-e=r]{top:0;bottom:0;right:-5px;width:8px;cursor:ew-resize}
#mp-edbar{position:fixed;z-index:9992;box-sizing:border-box;display:flex;gap:2px;padding:3px;border-radius:9px;background:rgba(7,11,26,.96);border:1px solid color-mix(in srgb,var(--mp-frame) 60%,transparent)}
#mp-edbar button{flex:1 1 0;height:28px;padding:0;display:grid;place-items:center;border:0;border-radius:6px;background:none;color:#e8edf8;cursor:pointer}
#mp-edbar svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
#mp-edbar button:focus-visible,#mp-edpal button:focus-visible{outline:2px solid #fff;outline-offset:1px}
#mp-edbar button:hover{background:rgba(255,255,255,.16)}
#mp-edbar button:disabled{opacity:.4;cursor:default}
#mp-edbar .ed-save{color:#4ade80}
#mp-edbar.frame .ed-frame,#mp-edbar .ed-color.on{background:#23a55a;color:#fff}
#mp-edbar .ed-info{order:-1;flex:0 0 22px;color:#8d97ad}
#mp-edbar .ed-info:hover,#mp-edbar .ed-info.on{background:none;color:#fff}
#mp-edbar .ed-info svg{width:14px;height:14px}
#mp-edinfo{position:fixed;z-index:100002;width:270px;box-sizing:border-box;display:grid;grid-template-columns:auto 1fr;gap:4px 8px;padding:8px;border-radius:8px;background:rgba(7,11,26,.97);border:1px solid color-mix(in srgb,var(--mp-frame) 60%,transparent);color:#cfd8ee;font:500 11px/1.3 var(--font-primary,sans-serif)}
#mp-edinfo b{white-space:nowrap;color:#6fc0ff;font-weight:700}
#mp-edinfo .in-t{grid-column:1/-1;margin-top:4px;padding-top:7px;border-top:1px solid rgba(255,255,255,.15);color:#fff}
#mp-edpal{position:fixed;z-index:100002;width:204px;box-sizing:border-box;display:flex;flex-direction:column;gap:7px;padding:8px;border-radius:8px;background:rgba(7,11,26,.97);border:1px solid color-mix(in srgb,var(--mp-frame) 60%,transparent);color:#fff;font:600 11px/1.3 var(--font-primary,sans-serif)}
#mp-edpal{-webkit-app-region:no-drag}#mp-edpal .pl-n{cursor:grab;user-select:none}#mp-edpal .pl-n:active{cursor:grabbing}#mp-edpal.hint{width:auto;padding:5px 9px}#mp-edpal.hint .pl-n{cursor:default}#mp-edpal:not(.hint) .pl-n:before{content:"\\2807";margin-right:6px;opacity:.6}
#mp-edpal button{border:0;border-radius:4px;background:rgba(255,255,255,.1);color:#fff;font:inherit;cursor:pointer}
#mp-edpal .pl-t{display:flex;gap:4px}#mp-edpal .pl-t button{flex:1 1 auto;padding:4px 5px}
#mp-edpal .pl-s button{padding:3px 2px;font-size:10px;white-space:nowrap}
#mp-edpal .pl-t .on,#mp-edpal .pl-a.on{background:#23a55a}
#mp-edpal .pl-x{display:flex;flex-direction:column;gap:7px}
#mp-edpal .pl-p{display:grid;grid-template-columns:repeat(4,1fr);grid-auto-rows:42px;gap:5px;max-height:89px;overflow:auto;scrollbar-width:thin}
#mp-edpal .pl-p>div{position:relative}
#mp-edpal .pl-p>button,#mp-edpal .pl-p>div>button:first-child{display:block;width:100%;height:100%;padding:0;border:2px solid transparent;background:#141c36 center/82% 78% no-repeat}
#mp-edpal .pl-p .on{border-color:#23a55a!important;background-color:#143524!important}
#mp-edpal .pl-p .pl-n2{font-size:18px;border:2px dashed rgba(255,255,255,.35);background:none}
#mp-edpal .pl-d{position:absolute;top:1px;right:1px;width:15px;height:15px;padding:0;line-height:13px;background:#000c;opacity:0}
#mp-edpal .pl-p>div:hover .pl-d,#mp-edpal .pl-d:focus-visible,#mp-edpal .pl-d.arm{opacity:1}
#mp-edpal .pl-d.arm{background:#d83c3c}
#mp-edpal .pl-r{gap:7px}#mp-edpal .pl-r input{flex:1;width:auto;min-width:0;height:16px;accent-color:#2ecc71}#mp-edpal .pl-v{min-width:28px;text-align:right}
#mp-edpal .pl-g{display:grid;grid-template-columns:repeat(6,1fr);gap:5px}
#mp-edpal .pl-c{height:24px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.25)}
#mp-edpal .pl-c.on{outline:2px solid #fff;outline-offset:1px}
#mp-edpal .pl-b{display:flex;justify-content:space-between;align-items:center}
#mp-edpal label{display:flex;align-items:center;gap:6px;cursor:pointer}
#mp-edpal input{width:28px;height:22px;padding:0;border:0;border-radius:4px;background:none;cursor:pointer}
#mp-edpal .pl-a{padding:4px 12px}#mp-edpal :disabled{opacity:.4;cursor:default}
#mp-dock .dk-pen.ed-on{background:#2ea043!important;color:#fff!important}`;
  }

  cardButtonsCss() {
    const z = this.sz(), g = z.gearS, off = g + 7, dk = Math.min(30, Math.max(18, g));
    return `/* header buttons */
#mp-header .mp-mute{position:absolute;z-index:3;box-sizing:border-box;width:${g}px;height:${g}px;padding:0;display:flex;align-items:center;justify-content:center;border:1px solid color-mix(in srgb,var(--mp-frame) 70%,transparent);border-radius:5px;background:rgba(0,0,0,.4);color:var(--mp-clockC);font-size:${Math.max(9, Math.round(g * 0.62))}px;line-height:1;cursor:pointer;opacity:0;transition:opacity .15s}
#mp-header:hover .mp-mute{opacity:1}
#mp-header .mp-mute:hover{background:rgba(255,255,255,.2)}
#mp-header .mp-radio{position:absolute;z-index:3;box-sizing:border-box;width:${g}px;height:${g}px;padding:0;display:flex;align-items:center;justify-content:center;border:1px solid currentColor;border-radius:5px;background:rgba(0,0,0,.5);color:#9aa3b2;cursor:pointer;opacity:.6;transition:opacity .15s,color .25s,box-shadow .25s}
#mp-header:hover .mp-radio,#mp-header .mp-radio:not([data-st=off]){opacity:1}
#mp-header .mp-radio svg{width:68%;height:68%;display:block;pointer-events:none}
#mp-header .mp-radio[data-st=playing]{color:#ffffff;box-shadow:0 0 9px rgba(235,245,255,.7)}
#mp-header .mp-radio[data-st=loading]{color:#f5b942}
#mp-header .mp-radio[data-st=error]{color:#ff5c5c}
#mp-header[data-gear=tr] .mp-radio{top:3px;right:${off + (g + 4)}px}
#mp-header[data-gear=tr][data-vid="1"] .mp-radio{right:${off + 2 * (g + 4)}px}
#mp-header[data-gear=tl] .mp-radio{top:3px;left:${off + (g + 4)}px}
#mp-header[data-gear=tl][data-vid="1"] .mp-radio{left:${off + 2 * (g + 4)}px}
#mp-header[data-gear=br] .mp-radio{bottom:3px;right:${off + (g + 4)}px}
#mp-header[data-gear=br][data-vid="1"] .mp-radio{right:${off + 2 * (g + 4)}px}
#mp-header[data-gear=bl] .mp-radio{bottom:3px;left:${off + (g + 4)}px}
#mp-header[data-gear=bl][data-vid="1"] .mp-radio{left:${off + 2 * (g + 4)}px}
#mp-header[data-dock]:not([data-dock="card"]) :is(.mp-gear,.mp-mute,.mp-radio){display:none!important}
#mp-header[data-dock="card"] .mp-tower{display:none!important}
#mp-header .mp-tower{position:absolute;z-index:3;box-sizing:border-box;width:${z.towerW}px;height:${z.towerH}px;padding:0;margin:0;display:flex;align-items:center;justify-content:center;border:0;background:transparent;color:#9aa3b2;cursor:pointer;opacity:.8;transition:opacity .15s,color .25s,filter .25s}
#mp-header .mp-tower:hover{opacity:1}
#mp-header .mp-tower svg{width:100%;height:100%;display:block;overflow:visible;pointer-events:none}
#mp-header .mp-tower .an{stroke:#ffffff;opacity:.4}
#mp-header .mp-tower .an.fl{fill:#ffffff;stroke:none}
#mp-header .mp-tower[data-st=playing]{color:#ffffff;opacity:1;filter:drop-shadow(0 0 3px rgba(235,245,255,.85))}
#mp-header .mp-tower[data-st=loading]{color:#f5b942;opacity:1}
#mp-header .mp-tower[data-st=error]{color:#ff5c5c;opacity:1}
#mp-header .mp-tower[data-st=playing] .an,#mp-header .mp-tower[data-st=loading] .an{opacity:1}
#mp-header .mp-tower[data-st=playing] .w1{animation:mpTw 1.1s ease-in-out infinite}
#mp-header .mp-tower[data-st=playing] .w2{animation:mpTw 1.1s ease-in-out .38s infinite}
#mp-header .mp-tower[data-st=loading] .w1,#mp-header .mp-tower[data-st=loading] .w2{animation:mpTw 1.8s ease-in-out infinite}
@keyframes mpTw{0%,100%{opacity:.1}50%{opacity:1}}
#mp-header .mp-tower .bar{transform-box:fill-box;transform-origin:50% 100%;transform:scaleY(.3)}
#mp-header .mp-tower[data-st=playing] .bar{animation:mpBar .9s ease-in-out infinite}
#mp-header .mp-tower[data-st=loading] .bar{animation:mpBar 1.7s ease-in-out infinite}
#mp-header .mp-tower[data-st=playing] .bar:nth-child(2){animation-duration:.7s;animation-delay:.1s}
#mp-header .mp-tower[data-st=playing] .bar:nth-child(3){animation-duration:1.1s;animation-delay:.2s}
#mp-header .mp-tower[data-st=playing] .bar:nth-child(4){animation-duration:.8s;animation-delay:.05s}
@keyframes mpBar{0%,100%{transform:scaleY(.25)}50%{transform:scaleY(1)}}
#mp-header .mp-tower .rg{transform-box:fill-box;transform-origin:50% 50%;transform:scale(1.3)}
#mp-header .mp-tower[data-st=playing] .rg{animation:mpRip 1.6s ease-out infinite}
#mp-header .mp-tower[data-st=playing] .rg2{animation-delay:.8s}
#mp-header .mp-tower[data-st=loading] .rg{animation:mpRip 2.6s ease-out infinite}
#mp-header .mp-tower[data-st=loading] .rg2{animation-delay:1.3s}
@keyframes mpRip{0%{transform:scale(.5);opacity:.95}100%{transform:scale(2.5);opacity:0}}
#mp-header .mp-tower[data-shape=wave] svg{overflow:hidden}
#mp-header .mp-tower[data-st=playing] .wv{animation:mpWv .8s linear infinite}
#mp-header .mp-tower[data-st=loading] .wv{animation:mpWv 1.6s linear infinite}
@keyframes mpWv{from{transform:translateX(0)}to{transform:translateX(-12px)}}
#mp-header .mp-tower{top:4px;right:4px;transform:translate(${z.towerX}px,${z.towerY}px)}
#mp-header .mp-me{position:absolute;z-index:4;left:calc(100% - var(--mp-cw,240px) + 6px);top:${z.cardH - z.meH - 6}px;box-sizing:border-box;width:${z.meW}px;height:${z.meH}px;transform:translate(${z.meX}px,${z.meY}px);border-radius:4px;border:0;box-shadow:0 0 0 2px var(--c,#80848e),0 0 8px 2px var(--c,#80848e);background:transparent center/100% 100% no-repeat;cursor:pointer;padding:0;transition:border-color .25s}
#mp-header .mp-me .mt{position:absolute;left:100%;top:50%;transform:translateY(-50%);margin-left:6px;max-width:150px;padding:2px 7px;border-radius:9px;background:rgba(0,0,0,.55);color:#fff;font:11px/1.3 sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;pointer-events:none;display:flex;gap:4px;align-items:center}
#mp-header .mp-me.open .mt{display:none}
#mp-header .mp-me .bd{position:absolute;right:-12%;bottom:-12%;width:42%;height:42%;pointer-events:none;filter:drop-shadow(0 0 1px #000)}
#mp-header .mp-me .mt img{width:14px;height:14px}
#mp-dock{position:fixed;z-index:9990;box-sizing:border-box;display:flex;align-items:center;gap:4px;padding:4px;border-radius:10px;background:rgba(7,11,26,.94);border:1px solid color-mix(in srgb,${this.bc("frame")} 75%,transparent);box-shadow:0 4px 14px rgba(0,0,0,.55);opacity:0;pointer-events:none;transition:opacity .15s}
#mp-dock.on,#mp-dock.live{opacity:1;pointer-events:auto}
#mp-dock .dk-radio{order:0}
#mp-dock .dk-mute{order:2}
#mp-dock .dk-gear{order:4}
#mp-dock[data-side=r]{flex-direction:row-reverse}
#mp-dock .dk-radio{color:#9aa3b2;border-color:currentColor}
#mp-dock .dk-radio svg{overflow:visible}
#mp-dock .dk-radio .an{stroke:#ffffff;opacity:.4}
#mp-dock .dk-radio .an.fl{fill:#ffffff;stroke:none}
#mp-dock .dk-radio[data-st=playing]{color:#ffffff;opacity:1;filter:drop-shadow(0 0 3px rgba(235,245,255,.85))}
#mp-dock .dk-radio[data-st=loading]{color:#f5b942;opacity:1}
#mp-dock .dk-radio[data-st=error]{color:#ff5c5c;opacity:1}
#mp-dock .dk-radio[data-st=playing] .an,#mp-dock .dk-radio[data-st=loading] .an{opacity:1}
#mp-dock .dk-radio[data-st=playing] .w1{animation:mpTw 1.1s ease-in-out infinite}
#mp-dock .dk-radio[data-st=playing] .w2{animation:mpTw 1.1s ease-in-out .38s infinite}
#mp-dock .dk-radio[data-st=loading] .w1,#mp-dock .dk-radio[data-st=loading] .w2{animation:mpTw 1.8s ease-in-out infinite}
#mp-dock .dk-radio .bar{transform-box:fill-box;transform-origin:50% 100%;transform:scaleY(.3)}
#mp-dock .dk-radio[data-st=playing] .bar{animation:mpBar .9s ease-in-out infinite}
#mp-dock .dk-radio[data-st=loading] .bar{animation:mpBar 1.7s ease-in-out infinite}
#mp-dock .dk-radio[data-st=playing] .bar:nth-child(2){animation-duration:.7s;animation-delay:.1s}
#mp-dock .dk-radio[data-st=playing] .bar:nth-child(3){animation-duration:1.1s;animation-delay:.2s}
#mp-dock .dk-radio[data-st=playing] .bar:nth-child(4){animation-duration:.8s;animation-delay:.05s}
#mp-dock .dk-radio .rg{transform-box:fill-box;transform-origin:50% 50%;transform:scale(1.3)}
#mp-dock .dk-radio[data-st=playing] .rg{animation:mpRip 1.6s ease-out infinite}
#mp-dock .dk-radio[data-st=playing] .rg2{animation-delay:.8s}
#mp-dock .dk-radio[data-st=loading] .rg{animation:mpRip 2.6s ease-out infinite}
#mp-dock .dk-radio[data-st=loading] .rg2{animation-delay:1.3s}
#mp-dock .dk-radio[data-shape=wave] svg{overflow:hidden}
#mp-dock .dk-radio[data-st=playing] .wv{animation:mpWv .8s linear infinite}
#mp-dock .dk-radio[data-st=loading] .wv{animation:mpWv 1.6s linear infinite}
#mp-dock .dk-radio[data-st=playing]{box-shadow:0 0 8px rgba(235,245,255,.7)}
#mp-dock button{box-sizing:border-box;width:${dk}px;height:${dk}px;padding:0;display:flex;align-items:center;justify-content:center;border:1px solid color-mix(in srgb,${this.bc("frame")} 70%,transparent);border-radius:6px;background:rgba(255,255,255,.06);color:${this.bc("clockC")};cursor:pointer;font-size:${Math.max(10, Math.round(dk * 0.62))}px;line-height:1}
#mp-dock button:hover{background:rgba(255,255,255,.2)}
#mp-dock button svg{width:78%;height:78%;display:block;pointer-events:none}
#mp-dock.d3{padding:5px 6px;gap:5px;border-radius:18px;border:1px solid rgba(150,170,255,.55);background:linear-gradient(180deg,rgba(64,80,150,.97) 0%,rgba(18,25,58,.98) 48%,rgba(5,8,22,.99) 100%);box-shadow:0 10px 22px rgba(0,0,0,.65),0 2px 0 rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.38),inset 0 -2px 4px rgba(0,0,0,.55),0 0 14px rgba(90,110,255,.28)}
#mp-dock.d3::before{content:"";position:absolute;left:9px;right:9px;top:2px;height:38%;border-radius:14px 14px 40px 40px/12px 12px 14px 14px;background:linear-gradient(180deg,rgba(255,255,255,.26),rgba(255,255,255,0));pointer-events:none}
#mp-dock.d3 button{position:relative;border-radius:50%;border:1px solid rgba(165,185,255,.6);color:#eaf0ff;background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.45),rgba(255,255,255,0) 44%),linear-gradient(180deg,#4d61bd 0%,#1d2b70 55%,#0d1642 100%);box-shadow:0 3px 0 #070c24,0 5px 8px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 3px rgba(0,0,0,.45);transition:transform .08s,box-shadow .08s,filter .15s}
#mp-dock.d3 button:hover{filter:brightness(1.2);background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.5),rgba(255,255,255,0) 44%),linear-gradient(180deg,#4d61bd 0%,#1d2b70 55%,#0d1642 100%)}
#mp-dock.d3 button:active{transform:translateY(2px);box-shadow:0 1px 0 #070c24,0 2px 4px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,0,0,.45)}
#mp-dock.d3 button svg{stroke-width:2.5;overflow:visible;filter:drop-shadow(0 -1px 0 rgba(255,255,255,.6)) drop-shadow(0 1px 0 #0a1236) drop-shadow(0 2px 0 #0a1236) drop-shadow(0 3px 0 #0a1236) drop-shadow(0 5px 3px rgba(0,0,0,.65))}
#mp-dock.d3 button:active svg{filter:drop-shadow(0 -1px 0 rgba(255,255,255,.45)) drop-shadow(0 1px 0 #0a1236) drop-shadow(0 2px 2px rgba(0,0,0,.6))}
#mp-dock.d3 .dk-mute{font-weight:900;text-shadow:0 -1px 0 rgba(255,255,255,.6),0 1px 0 #0a1236,0 2px 0 #0a1236,0 3px 0 #0a1236,0 5px 4px rgba(0,0,0,.65)}
#mp-dock.d3 .dk-mute:active{text-shadow:0 -1px 0 rgba(255,255,255,.45),0 1px 0 #0a1236,0 2px 2px rgba(0,0,0,.6)}
#mp-dock.d3 .dk-radio{color:#b4bdd0}
#mp-dock.d3 .dk-radio[data-st=playing]{color:#ffffff;box-shadow:0 3px 0 #06210f,0 5px 8px rgba(0,0,0,.6),0 0 10px rgba(235,245,255,.75),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 3px rgba(0,0,0,.45)}
#mp-dock.d3 .dk-radio[data-st=loading]{color:#f5b942}
#mp-dock.d3 .dk-radio[data-st=error]{color:#ff6b6b}
body:has([class*="standardSidebarView"]) :is(#mp-dock,#mp-side,.mp-bsh,#mp-edbar,#mp-edsel,#mp-edbig,.mp-edc,#mp-edpal,#mp-edinfo),body:has([class*="backdrop_"]) :is(#mp-dock,#mp-side,.mp-bsh,#mp-edbar,#mp-edsel,#mp-edbig,.mp-edc,#mp-edpal,#mp-edinfo),body:has([class*="layers_"]>[class*="layer_"]~[class*="layer_"]) :is(#mp-dock,#mp-side,.mp-bsh,#mp-edbar,#mp-edsel,#mp-edbig,.mp-edc,#mp-edpal,#mp-edinfo),body:has([class*="settingsContainer"],[class*="sidebarRegion"],[role="dialog"][aria-modal="true"]) :is(#mp-dock,#mp-side,.mp-bsh,#mp-edbar,#mp-edsel,#mp-edbig,.mp-edc,#mp-edpal,#mp-edinfo){display:none!important}
#mp-side{position:fixed;z-index:9990;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px;border-radius:10px;background:rgba(7,11,26,.94);border:1px solid color-mix(in srgb,${this.bc("frame")} 75%,transparent);box-shadow:0 4px 14px rgba(0,0,0,.55)}
#mp-side button{position:relative;box-sizing:border-box;width:${dk}px;height:${dk}px;padding:0;display:flex;align-items:center;justify-content:center;border:1px solid color-mix(in srgb,${this.bc("frame")} 70%,transparent);border-radius:6px;background:rgba(255,255,255,.06);color:${this.bc("clockC")};cursor:pointer;line-height:1}
#mp-side button:hover{background:rgba(255,255,255,.2)}
#mp-side button svg{width:78%;height:78%;display:block;pointer-events:none;overflow:visible}
#mp-side .sd-fr{flex-direction:column;gap:1px;height:auto;padding:4px 0 3px;border-color:rgba(120,150,255,.55);color:#d6e2ff;font-weight:800;font-size:${Math.max(9, Math.round(dk * 0.42))}px}
#mp-side .sd-fr svg{width:${Math.round(dk * 0.68)}px;height:${Math.round(dk * 0.68)}px}
#mp-side .sd-fr .mp-frn{color:#2ee87f;text-shadow:0 0 6px rgba(46,232,127,.55);font-variant-numeric:tabular-nums}
#mp-side .sd-dm:not(.lit),#mp-side .sd-sv:not(.lit){opacity:.62}
#mp-side:where(:not(.sq)) .sd-dm.lit{color:#fff;background:#e0701a;border-color:#ffb35c;box-shadow:0 0 10px rgba(255,160,60,.85);animation:sdPulse 1.3s ease-in-out infinite}
#mp-side:where(:not(.sq)) .sd-sv.lit{color:#fff;background:#0096b8;border-color:#7df3ff;box-shadow:0 0 10px rgba(0,229,255,.85);animation:sdPulse 1.3s ease-in-out infinite}
${this.settings.bubTheme ? "" : "#mp-dock,#mp-side,#mp-frpop{" + ["", "-l", "-xl", "-d", "-s", "-g", "-ln"].map(k => "--mp-th" + k + ":initial").join(";") + "}"}
#mp-dock.sq,#mp-side.sq{border-radius:3px}
#mp-dock.sq button,#mp-side.sq button{border-radius:2px}
#mp-dock.rd,#mp-side.rd{border-radius:999px}
#mp-dock.rd button,#mp-side.rd button{border-radius:50%}
#mp-dock.rd button svg,#mp-side.rd button svg{width:68%;height:68%}
#mp-side.rd .sd-fr{height:${dk}px;padding:0;margin-bottom:3px}
#mp-side.rd.hz .sd-fr{margin:0 2px 0 0}
#mp-side.rd.hz .sd-fr .mp-frn{bottom:-3px}
#mp-side.rd .sd-fr .mp-frn{position:absolute;left:50%;bottom:-5px;transform:translateX(-50%);padding:0 3px;border-radius:9px;background:#070b1a;font-size:${Math.max(8, Math.round(dk * 0.4))}px;line-height:1.1}
#mp-dock.sq.on,#mp-dock.sq.live{opacity:var(--dk-op,1)}
#mp-dock.sq{opacity:var(--dk-op,1);transform:translate(0,0);clip-path:inset(-24px calc(-1 * var(--g,0px)) -24px -24px);transition:opacity .28s ease,transform .32s cubic-bezier(.2,.8,.25,1),clip-path .32s cubic-bezier(.2,.8,.25,1)}
#mp-side.sq{opacity:var(--sd-op,1);transform:translate(0,0);clip-path:inset(-24px calc(-1 * var(--g,0px)) -24px -24px);transition:opacity .28s ease,transform .32s cubic-bezier(.2,.8,.25,1),clip-path .32s cubic-bezier(.2,.8,.25,1)}
#mp-side.sq.hz{flex-direction:row;align-items:center}
#mp-side.sq.hz:not(.rd) .sd-fr{flex-direction:row;gap:3px;width:auto;height:${dk}px;padding:0 4px 0 2px}
#mp-dock.sq[data-side=r]{flex-direction:row}
#mp-dock.sq.vert,#mp-dock.sq.vert[data-side=r]{flex-direction:column}
#mp-dock.sq .dk-off,#mp-dock.sq.dk-col button:not(.dk-radio){display:none!important}
#mp-dock.sq .dk-mon::before{content:"";width:62%;height:48%;box-sizing:border-box;border:2px solid currentColor;border-bottom-width:4px}
#mp-side.sq .lit{outline:2px solid #ff2d2d;outline-offset:-2px;animation:sdRed 1.1s linear infinite}
#mp-side.sq .sd-sv.lit.ment::after{content:"@";position:absolute;right:-4px;top:-4px;width:11px;height:11px;border-radius:50%;background:#e02424;color:#fff;font:800 8px/11px sans-serif;text-align:center}
@keyframes mpLiB{from{opacity:.4;transform:scale(.9)}to{transform:scale(1.05)}}
@keyframes mpLiR{to{transform:rotate(360deg)}}
@keyframes mpLiW{0%{transform:scale(.7);opacity:0}50%{opacity:1}100%{transform:scale(1.2);opacity:0}}
@keyframes mpLiS{from{transform:rotate(-7deg)}to{transform:rotate(7deg)}}
@keyframes mpLiF{from{opacity:.4;transform:scale(.8) rotate(-8deg)}to{transform:scale(1.08) rotate(8deg)}}
@keyframes mpLiA{from{transform:translate(-5%,3%) scale(1)}to{transform:translate(5%,-3%) scale(1.14)}}
@keyframes mpLiG{to{offset-distance:100%}}
@media (prefers-reduced-motion:reduce){.mp-bsh>i{animation:none!important}}
@keyframes sdRed{0%,49%{outline-color:#ff2d2d}50%,100%{outline-color:transparent}}
@keyframes sdPulse{0%,100%{opacity:1;scale:1}50%{opacity:.7;scale:1.07}}
#mp-side:where(:not(.sq)) .sd-sv.lit.ment{background:#c62828;border-color:#ff9a9a;box-shadow:0 0 10px rgba(255,70,70,.9)}
#mp-side:where(:not(.sq)) .sd-fr.lit{border-color:#ffb35c;box-shadow:0 0 10px rgba(255,160,60,.85);animation:sdPulse 1.3s ease-in-out infinite}
#mp-side.d3{padding:6px 5px;gap:6px;border-radius:18px;border:1px solid rgba(150,170,255,.55);background:linear-gradient(180deg,rgba(64,80,150,.97) 0%,rgba(18,25,58,.98) 48%,rgba(5,8,22,.99) 100%);box-shadow:0 10px 22px rgba(0,0,0,.65),0 2px 0 rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.38),inset 0 -2px 4px rgba(0,0,0,.55),0 0 14px rgba(90,110,255,.28)}
#mp-side.d3::before{content:"";position:absolute;left:3px;right:3px;top:2px;height:22%;border-radius:14px 14px 40px 40px/12px 12px 14px 14px;background:linear-gradient(180deg,rgba(255,255,255,.26),rgba(255,255,255,0));pointer-events:none}
#mp-side.d3 button{border-radius:50%;border:1px solid rgba(165,185,255,.6);color:#eaf0ff;background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.45),rgba(255,255,255,0) 44%),linear-gradient(180deg,#4d61bd 0%,#1d2b70 55%,#0d1642 100%);box-shadow:0 3px 0 #070c24,0 5px 8px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 3px rgba(0,0,0,.45);transition:transform .08s,box-shadow .08s,filter .15s}
#mp-side.d3 button:hover{filter:brightness(1.2)}
#mp-side.d3 button:active{transform:translateY(2px);box-shadow:0 1px 0 #070c24,0 2px 4px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,0,0,.45)}
#mp-side.d3 button svg{stroke-width:2.5;overflow:visible;filter:drop-shadow(0 -1px 0 rgba(255,255,255,.6)) drop-shadow(0 1px 0 #0a1236) drop-shadow(0 2px 0 #0a1236) drop-shadow(0 3px 0 #0a1236) drop-shadow(0 5px 3px rgba(0,0,0,.65))}
#mp-side.d3 button:active svg{filter:drop-shadow(0 -1px 0 rgba(255,255,255,.45)) drop-shadow(0 1px 0 #0a1236) drop-shadow(0 2px 2px rgba(0,0,0,.6))}
#mp-side.d3 .sd-fr{border-radius:${dk}px}
#mp-side.d3 .sd-fr .mp-frn{font-weight:900;text-shadow:0 1px 0 #06361c,0 2px 0 #06361c,0 3px 0 #06361c,0 5px 4px rgba(0,0,0,.6)}
#mp-side.d3 .sd-dm.lit{border-color:#ffd09a;background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.5),rgba(255,255,255,0) 44%),linear-gradient(180deg,#ffb35c 0%,#e0701a 55%,#8a3d08 100%);box-shadow:0 3px 0 #4a2004,0 5px 8px rgba(0,0,0,.6),0 0 12px rgba(255,160,60,.9),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 3px rgba(0,0,0,.45)}
#mp-side.d3 .sd-sv.lit{border-color:#b8fbff;background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.5),rgba(255,255,255,0) 44%),linear-gradient(180deg,#00e5ff 0%,#0096b8 55%,#00506a 100%);box-shadow:0 3px 0 #00303f,0 5px 8px rgba(0,0,0,.6),0 0 12px rgba(0,229,255,.9),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 3px rgba(0,0,0,.45)}
/* 4D icons only: no circles in any bubble, the icons carry the 3D depth */
#mp-dock.d3 button,#mp-side.d3 button{background:none;border:none;box-shadow:none;border-radius:0;color:#eaf0ff}
#mp-dock.d3 button:hover,#mp-side.d3 button:hover{background:none;filter:brightness(1.3)}
#mp-dock.d3 button:active,#mp-side.d3 button:active{background:none;box-shadow:none;transform:translateY(3px)}
#mp-dock.d3 button svg,#mp-side.d3 button svg{width:78%;height:78%;stroke-width:2.2;overflow:visible;filter:drop-shadow(0 -.5px 0 rgba(255,255,255,.55)) drop-shadow(0 1px 0 #1a2a78) drop-shadow(0 2px 2px rgba(0,0,0,.55))}
#mp-dock.d3 button:active svg,#mp-side.d3 button:active svg{filter:drop-shadow(0 1px 0 #14216a) drop-shadow(0 1px 1px rgba(0,0,0,.5))}
#mp-dock.d3 .dk-mute{text-shadow:0 -.5px 0 rgba(255,255,255,.55),0 1px 0 #1a2a78,0 2px 2px rgba(0,0,0,.55)}
#mp-dock.d3 .dk-mute:active{text-shadow:0 1px 0 #14216a,0 1px 1px rgba(0,0,0,.5)}
#mp-dock.d3 .dk-radio[data-st=playing]{box-shadow:none;color:#ffffff;filter:drop-shadow(0 0 5px rgba(235,245,255,.95))}
/* neon capsule picture look: the picture is the bubble, the buttons are hit areas over its round plates; it slides out from the card's edge like the side bubble */
/* the way the bubble slides out of the card is worked out from where it sits (data-out, set in dockPlace): l / r = to the left / right of the card, u / d = above / below it */
#mp-dock:is(.art,.sq)[data-out=l]{clip-path:inset(-24px calc(-1 * var(--g,0px)) -24px -24px)}
#mp-dock:is(.art,.sq)[data-out=r]{clip-path:inset(-24px -24px -24px calc(-1 * var(--g,0px)))}
#mp-dock:is(.art,.sq)[data-out=u]{clip-path:inset(-24px -24px calc(-1 * var(--g,0px)) -24px)}
#mp-dock:is(.art,.sq)[data-out=d]{clip-path:inset(calc(-1 * var(--g,0px)) -24px -24px -24px)}
#mp-dock:is(.art,.sq)[data-out=l]:not(.on):not(.live){transform:translateX(calc(100% + var(--g,0px)));clip-path:inset(-24px 100% -24px -24px);pointer-events:none}
#mp-dock:is(.art,.sq)[data-out=r]:not(.on):not(.live){transform:translateX(calc(-100% - var(--g,0px)));clip-path:inset(-24px -24px -24px 100%);pointer-events:none}
#mp-dock:is(.art,.sq)[data-out=u]:not(.on):not(.live){transform:translateY(calc(100% + var(--g,0px)));clip-path:inset(-24px -24px 100% -24px);pointer-events:none}
#mp-dock:is(.art,.sq)[data-out=d]:not(.on):not(.live){transform:translateY(calc(-100% - var(--g,0px)));clip-path:inset(100% -24px -24px -24px);pointer-events:none}
#mp-dock:is(.art,.sq)[data-pos^=i-]:not(.on):not(.live){opacity:0;pointer-events:none;transform:translateY(-30%) scale(.9)}
#mp-dock:is(.art,.sq)[data-pos^=i-b]:not(.on):not(.live){transform:translateY(30%) scale(.9)}
#mp-dock:is(.art,.sq):not(.on):not(.live) button{pointer-events:none}
#mp-side.d3 .sd-fr{border-radius:${dk}px;border:1px solid rgba(165,185,255,.6);color:#eaf0ff;height:auto;min-height:${dk}px;padding:4px 0 3px;gap:1px;background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.45),rgba(255,255,255,0) 44%),linear-gradient(180deg,#4d61bd 0%,#1d2b70 55%,#0d1642 100%);box-shadow:0 3px 0 #070c24,0 5px 8px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.5),inset 0 -2px 3px rgba(0,0,0,.45)}
#mp-side.d3 .sd-fr:hover{background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.5),rgba(255,255,255,0) 44%),linear-gradient(180deg,#4d61bd 0%,#1d2b70 55%,#0d1642 100%);filter:brightness(1.2)}
#mp-side.d3 .sd-fr:active{background:radial-gradient(circle at 35% 24%,rgba(255,255,255,.4),rgba(255,255,255,0) 44%),linear-gradient(180deg,#4d61bd 0%,#1d2b70 55%,#0d1642 100%);box-shadow:0 1px 0 #070c24,0 2px 4px rgba(0,0,0,.6),inset 0 1px 0 rgba(255,255,255,.4),inset 0 -1px 2px rgba(0,0,0,.45)}
#mp-side.d3 .sd-fr svg{width:${Math.round(dk * 0.68)}px;height:${Math.round(dk * 0.68)}px;flex:none;filter:drop-shadow(0 -1px 0 rgba(255,255,255,.6)) drop-shadow(0 1px 0 #0a1236) drop-shadow(0 2px 0 #0a1236)}
#mp-side .sd-fr .mp-frn{display:block;flex:none;line-height:1;position:relative;z-index:3}
#mp-side.d3 .sd-dm.lit{background:none;border:none;box-shadow:none;color:#ffb35c;filter:drop-shadow(0 0 6px currentColor);animation:sdGlow 1.3s ease-in-out infinite}
#mp-side.d3 .sd-sv.lit{background:none;border:none;box-shadow:none;color:#ffffff;filter:drop-shadow(0 0 6px currentColor);animation:sdGlow 1.3s ease-in-out infinite}
@keyframes sdGlow{0%,100%{opacity:1;scale:1}50%{opacity:.7;scale:1.07}}
#mp-side.d3 .sd-fr.lit{filter:drop-shadow(0 0 6px currentColor);animation:sdGlow 1.3s ease-in-out infinite}
#mp-side.d3 .sd-sv.lit.ment{color:#ff6b6b}

/* hidden until the mouse comes; with an alert only the plate that has it shows */
#mp-side:is(.art,.sq):not(.shown):not(.alert){transform:translateX(calc(100% + var(--g,0px)));clip-path:inset(-24px 100% -24px -24px);pointer-events:none}
/* which way the bubble slides out (data-out): l = to the left (the first look), r = right, u = up, d = down */
#mp-side:is(.art,.sq)[data-out=r]{clip-path:inset(-24px -24px -24px calc(-1 * var(--g,0px)))}
#mp-side:is(.art,.sq)[data-out=u]{clip-path:inset(-24px -24px calc(-1 * var(--g,0px)) -24px)}
#mp-side:is(.art,.sq)[data-out=d]{clip-path:inset(calc(-1 * var(--g,0px)) -24px -24px -24px)}
#mp-side:is(.art,.sq)[data-out=r]:not(.shown):not(.alert){transform:translateX(calc(-100% - var(--g,0px)));clip-path:inset(-24px -24px -24px 100%);pointer-events:none}
#mp-side:is(.art,.sq)[data-out=u]:not(.shown):not(.alert){transform:translateY(calc(100% + var(--g,0px)));clip-path:inset(-24px -24px 100% -24px);pointer-events:none}
#mp-side:is(.art,.sq)[data-out=d]:not(.shown):not(.alert){transform:translateY(calc(-100% - var(--g,0px)));clip-path:inset(100% -24px -24px -24px);pointer-events:none}
#mp-side:is(.art,.sq):not(.shown):not(.alert) button{pointer-events:none}
#mp-side.sq.alert:not(.shown){pointer-events:none;background:none;border-color:transparent;box-shadow:none}
#mp-side.sq.alert:not(.shown) button:not(.lit){visibility:hidden}
#mp-side:is(.art,.sq).alert:not(.shown) button:not(.lit){pointer-events:none}
#mp-side:is(.art,.sq).alert:not(.shown) button.lit{pointer-events:auto}
#mp-header[data-gear=tr] .mp-mute{top:3px;right:${off + g + 4}px}
#mp-header[data-gear=tl] .mp-mute{top:3px;left:${off + g + 4}px}
#mp-header[data-gear=br] .mp-mute{bottom:3px;right:${off + g + 4}px}
#mp-header[data-gear=bl] .mp-mute{bottom:3px;left:${off + g + 4}px}
#mp-header .mp-bg video.mp-vid{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
#mp-header .mp-body,#mp-header .mp-frame{transition:opacity .7s ease}
#mp-header.mp-intro .mp-body,#mp-header.mp-intro .mp-frame,#mp-header.mp-intro .mp-fx{opacity:0;pointer-events:none}
#mp-header .mp-gear{opacity:0;transition:opacity .15s}
#mp-header:hover .mp-gear{opacity:1}
#mp-header:not(:hover) .mp-gear{pointer-events:none}
#mp-header .mp-chan.fr.nofill{background:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
`;
  }

  // ==========================================================================
  // 6. CARD HEADER: stats, clock, weather, build and update
  // ==========================================================================

  statsFor(gid) {
    let online = null, offline = null, total = null, hasOff = false;
    try {
      const ret = this.stores.list?.getProps?.(gid, this.stores.selChannel?.getChannelId?.());
      const gs = ret?.groups;
      if (Array.isArray(gs) && gs.length) {
        let on = 0, off = 0;
        for (const g of gs) {
          if (g.id === "offline") { off += g.count || 0; hasOff = true; } else on += g.count || 0;
        }
        online = on; offline = off; total = on + off;
      }
    } catch (e) {}
    try {
      const mc = this.stores.count?.getMemberCount?.(gid);
      if (mc) {
        if (online == null) {
          const oc = this.stores.count?.getOnlineCount?.(gid);
          total = mc;
          if (oc != null) { online = oc; offline = Math.max(0, mc - oc); }
        } else if (!hasOff || mc > total) {
          // large servers do not send the offline group: derive it from the member count
          total = mc; offline = Math.max(0, mc - online);
        }
      }
    } catch (e) {}
    return total == null ? null : { total, online, offline };
  }

  // shrink a number's font until it fits inside its box (never below 8px)
  fitNum(n, min = 8) {
    const box = n.parentElement;
    const key = n.textContent + "|" + box.clientWidth + "|" + n.dataset.base + "|" + (this._fitBust || 0);
    if (n._fit === key) return;
    n.style.fontSize = "";
    let fs = parseFloat(getComputedStyle(n).fontSize) || 17;
    n.dataset.base = String(fs);
    let guard = 0;
    while (n.scrollWidth > box.clientWidth + 0.5 && fs > min && guard++ < 24) { fs -= 0.5; n.style.fontSize = fs + "px"; }
    n._fit = n.textContent + "|" + box.clientWidth + "|" + n.dataset.base + "|" + (this._fitBust || 0);
  }

  chanName() {
    try {
      const id = this.stores.selChannel?.getChannelId?.();
      const ch = id && this.stores.channel?.getChannel?.(id);
      if (!ch || !ch.name) return "";
      return ((ch.type === 2 || ch.type === 13) ? "\u{1F50A} " : "# ") + ch.name;
    } catch (e) { return ""; }
  }

  clockParts() {
    const d = new Date();
    let h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, "0");
    let ap = "";
    if (!this.settings.clock24) { ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; }
    const hh = this.settings.clock24 ? String(h).padStart(2, "0") : String(h);
    const date = `${d.getFullYear()}\u00b7${String(d.getMonth() + 1).padStart(2, "0")}\u00b7${String(d.getDate()).padStart(2, "0")}`;
    const s = d.getSeconds(), mi = d.getMinutes();
    return { hh, mm: m, ap, date, y: String(d.getFullYear()),
      md: `${String(d.getMonth() + 1).padStart(2, "0")}\u00b7${String(d.getDate()).padStart(2, "0")}`,
      hDeg: (d.getHours() % 12) * 30 + mi * 0.5, mDeg: mi * 6 + s * 0.1, sDeg: s * 6 };
  }

  wIcon(code) {
    if (code == null) return "";
    if (code === 0) return "\u2600\uFE0F";
    if (code <= 2) return "\u{1F324}\uFE0F";
    if (code === 3) return "\u2601\uFE0F";
    if (code === 45 || code === 48) return "\u{1F32B}\uFE0F";
    if (code >= 51 && code <= 57) return "\u{1F326}\uFE0F";
    if (code >= 61 && code <= 67) return "\u{1F327}\uFE0F";
    if (code >= 71 && code <= 77) return "\u2744\uFE0F";
    if (code >= 80 && code <= 82) return "\u{1F327}\uFE0F";
    if (code === 85 || code === 86) return "\u2744\uFE0F";
    if (code >= 95) return "\u26C8\uFE0F";
    return "";
  }

  tempText() {
    const w = this.weather, U = this.settings.tempUnit === "f" ? "F" : "C";
    if (w.c == null) return `--\u00b0${U}`;
    const v = U === "F" ? w.c * 9 / 5 + 32 : w.c;
    const ic = this.wIcon(w.code);
    return `${ic ? ic + " " : ""}${Math.round(v)}\u00b0${U}`;
  }

  async loadWeather(force) {
    const st = this.settings, w = this.weather;
    if (!st.showTemp || w.busy) return;
    const key = (st.tempCity || "").trim().toLowerCase();
    if (!force && w.key === key && Date.now() - w.t < 900000) return;
    // no city typed and the automatic (IP) location was not allowed: send no request at all
    if (!key && !st.tempAutoLoc) { w.lat = null; w.lon = null; w.geoKey = null; w.c = null; w.code = null; w.key = key; w.t = Date.now(); this.soon(); return; }
    w.busy = true;
    try {
      const nf = this.api.Net?.fetch ? this.api.Net.fetch.bind(this.api.Net) : fetch;
      const get = async u => { const r = await nf(u); return r.json(); };
      let lat, lon;
      if (w.geoKey === key && w.lat != null) { lat = w.lat; lon = w.lon; }
      else {
        if (key) {
          const g = await get("https://geocoding-api.open-meteo.com/v1/search?count=1&name=" + encodeURIComponent(st.tempCity.trim()));
          const r = g?.results?.[0];
          if (!r) throw new Error("city not found");
          lat = r.latitude; lon = r.longitude;
        } else {
          const g = await get("https://ipwho.is/");
          if (g?.latitude == null) throw new Error("no location");
          lat = g.latitude; lon = g.longitude;
        }
        w.lat = lat; w.lon = lon; w.geoKey = key;
      }
      const d = await get(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`);
      const cur = d?.current;
      if (!cur || cur.temperature_2m == null) throw new Error("no data");
      w.c = cur.temperature_2m; w.code = cur.weather_code; w.key = key; w.t = Date.now();
    } catch (e) {
      if (w.key !== key) { w.c = null; w.code = null; }
      w.key = key; w.t = Date.now() - 840000; // retry in about a minute
    } finally {
      w.busy = false;
      this.soon();
    }
  }

  buildHeader() {
    const stat = (cls, label, svg) =>
      `<div class="mp-box mp-stat ${cls}"><div class="mp-bo"><div class="mp-bi">${svg}<div class="mp-st"><span class="mp-word">${label}</span><div class="mp-num">-</div></div></div></div></div>`;
    const el = this.h("div", { id: "mp-header" });
    el.innerHTML =
      `<div class="mp-bg"><video class="mp-vid" muted loop playsinline preload="auto" disablepictureinpicture style="display:none"></video></div><div class="mp-dim"></div><div class="mp-frame"></div><div class="mp-fx"><i></i><b></b></div>` +
      `<div class="mp-body">` +
        `<div class="mp-top">` +
          `<div class="mp-fw"><div class="mp-fo"><div class="mp-fi"><img class="mp-icon" alt="" draggable="false"><span class="mp-init"></span></div></div></div>` +
          `<div class="mp-titlebox"><div class="mp-box mp-namebox"><div class="mp-bo"><div class="mp-bi"><div class="mp-title"></div></div></div></div><div class="mp-chan"><span class="mp-ct"></span></div></div>` +
          `<div class="mp-box mp-clockbox"><div class="mp-bo"><div class="mp-bi mp-clock"><div class="mp-time"><span class="mp-t"><span class="mp-hh">--</span><span class="mp-colon">:</span><span class="mp-mm">--</span></span><span class="mp-ap"></span></div>${this.analogSvg()}<div class="mp-date"><span class="mp-dy"></span><span class="mp-ds">\u00b7</span><span class="mp-dmd"></span></div><div class="mp-temp"></div></div></div></div>` +
        `</div>` +
        `<div class="mp-stats">${stat("total", "Members", this.groupSvg("total"))}${stat("online", "Online", this.personSvg("online"))}${stat("offline", "Offline", this.personSvg("offline"))}</div>` +
      `<button class="mp-gear" type="button" title="Pluginium settings">${this.gearSvg()}</button><button class="mp-mute" type="button" title="Mute / unmute the video" style="display:none">&#128263;</button><button class="mp-radio" type="button" title="Quran radio" style="display:none"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8l10-5"/><circle cx="9" cy="14" r="2.5"/><path d="M15 12h3M15 16h3"/></svg></button><button class="mp-tower" type="button" title="Quran radio" style="display:none"></button><div class="mp-me" title="My status"></div>` +
      `</div>` + this.monHtml();
    el.querySelector(".mp-gear").addEventListener("click", e => { e.stopPropagation(); this.openDialog(); });
    el.querySelector(".mp-mute").addEventListener("click", e => { e.stopPropagation(); this.mediaToggleMute(); });
    el.querySelector(".mp-radio").addEventListener("click", e => { e.stopPropagation(); this.radioToggle(); });
    el.querySelector(".mp-tower").addEventListener("click", e => { e.stopPropagation(); this.radioToggle(); });
    el.querySelector(".mp-me").addEventListener("click", e => { e.stopPropagation(); this.mePop(e.currentTarget); });
    this.meSync(el); { const t = setInterval(() => { if (!el.isConnected) { clearInterval(t); return; } this.meSync(el); }, 2000); }
    el.addEventListener("mouseenter", () => { if (this.bubShadowOn()) return; this.dockShow(); this.sdHov("card", true); }); // with the shadows on, only the mouse on a bubble's shadow brings it out
    el.addEventListener("mouseleave", () => { if (this.bubShadowOn()) return; this.dockLater(); this.sdHov("card", false); });
    const v = el.querySelector(".mp-vid");
    v.addEventListener("playing", () => { this.introBegin(); this.mediaApply(); });
    v.addEventListener("error", () => { this.introSkip(); });
    return el;
  }

  updateHeader() {
    if (this._ed && this._ed.drag) return; // nothing is drawn again while an element is being dragged
    this.artTheme();
    try { this.updateHeaderCore(); } finally { try { this.areaSync(document.getElementById("mp-header")); } catch (e) {} try { this.edSync(); } catch (e) { console.debug("[Pluginium] edit mode", e); } }
  }

  updateHeaderCore() {
    try {
      let el = document.getElementById("mp-header");
      const wrap = document.querySelector('[class*="membersWrap_"]');
      if (!this.settings.showHeader || !wrap) { el?.remove(); this.dockRemove(); this.sdRemove(); return; }
      const gid = this.stores.selGuild.getGuildId();
      if (!gid) { el?.remove(); this.dockRemove(); this.sdRemove(); return; }
      if (el && (!el.querySelector(".mp-body") || !el.querySelector(".mp-fx") || !el.querySelector(".mp-temp") || !el.querySelector(".mp-h") || !el.querySelector(".mp-namebox") || !el.querySelector(".mp-radio") || !el.querySelector(".mp-tower") || !el.querySelector(".mp-me") || el.querySelector(".mp-fr") || !el.querySelector(".mp-mute") || !el.querySelector(".mp-ct") || !el.querySelector(".mp-mon"))) { el.remove(); el = null; } // old layout -> rebuild
      if (!el) el = this.buildHeader();
      if (wrap.firstChild !== el) wrap.insertBefore(el, wrap.firstChild);
      if (el._gid !== gid) {
        if (el._gid && this.settings.fxIn) el.animate([{ opacity: 0, translate: "0 -8px" }, { opacity: 1, translate: "0 0" }], { duration: 350, easing: "ease-out" });
        el._gid = gid;
      }

      const guild = this.stores.guild.getGuild(gid);
      const name = guild?.name || "";
      const title = el.querySelector(".mp-title");
      if (title.textContent !== name) title.textContent = name;
      const img = el.querySelector(".mp-icon");
      const init = el.querySelector(".mp-init");
      if (guild?.icon) {
        const u = `https://cdn.discordapp.com/icons/${gid}/${guild.icon}.${guild.icon.startsWith("a_") ? "gif" : "png"}?size=64`;
        if (img.getAttribute("src") !== u) img.setAttribute("src", u);
        img.style.display = ""; init.textContent = "";
      } else {
        img.removeAttribute("src"); img.style.display = "none";
        const ch = Array.from(name.trim())[0] || "";
        if (init.textContent !== ch) init.textContent = ch;
      }

      // background image + dimming
      this.mediaEnsure();
      const md = this.mediaCur();
      const vurl = md && md.kind === "video" ? md.url : "";
      const bg = md && md.kind !== "video" ? md.url : (md ? "" : (this.settings.bgImage || ""));
      if (el._bg !== bg) {
        el._bg = bg;
        el.querySelector(".mp-bg").style.backgroundImage = bg ? `url("${bg.replace(/"/g, "%22")}")` : "none";
        if (bg && md) setTimeout(() => this.introBegin(), 0);
        this._gifKey = "";
      }
      this.gifApply(el, md);
      const vid = el.querySelector(".mp-vid");
      if (!vid._lp) { vid._lp = 1; vid.addEventListener("ended", () => this.videoEnded(vid)); }
      vid.loop = this.settings.bgLoopMode === "forever";
      if (el._vid !== vurl) {
        el._vid = vurl; this._loops = 0; this._loopHalt = false;
        if (vurl) { vid.src = vurl; vid.style.display = ""; }
        else { vid.pause(); vid.removeAttribute("src"); vid.load(); vid.style.display = "none"; }
      }
      el.querySelector(".mp-dim").style.opacity = (bg || vurl) ? String(this.settings.bgDim / 100) : "0";
      el.dataset.vid = vurl ? "1" : "";
      const mb = el.querySelector(".mp-mute");
      mb.style.display = vurl ? "" : "none";
      const mt = this.mediaIsMuted() ? "\u{1F507}" : "\u{1F50A}";
      if (mb.textContent !== mt) mb.textContent = mt;
      this.radioIconSync(el);
      this.dockSync(el);
      el.classList.toggle("mp-intro", ((this._introPending && !!this.settings.bgMedia) || Date.now() < this._introUntil));
      if (vurl) this.mediaApply();

      el.dataset.gear = this.settings.gearPos;
      this.monForce(); el.dataset.mm = this.settings.monMode || "both";
      el.dataset.view = this._view === "monitor" ? "monitor" : "card";
      this.smSync();
      el.dataset.cs = this.settings.cardShape;
      el.querySelector(".mp-frame").style.display = this.settings.frameCard ? "" : "none";
      el.classList.toggle("mp-nbd", !this.settings.frameCard); // card border off
      const chn = el.querySelector(".mp-chan");
      const cname = this.settings.showChannel ? this.chanName() : "";
      chn.style.display = cname ? "" : "none";
      const cts = chn.querySelector(".mp-ct");
      if (cts.textContent !== cname) cts.textContent = cname;
      chn.classList.toggle("fr", !!this.settings.frameChan);
      chn.classList.toggle("nofill", this.settings.fillChan === false);
      el.querySelector(".mp-colon").classList.toggle("blink", !!this.settings.blinkColon);
      el.querySelector(".mp-clock").classList.toggle("an", this.settings.clockStyle === "analog");
      el.querySelector(".mp-date").style.display = this.settings.showDate ? "" : "none";
      el.classList.toggle("mono", !!this.settings.monoClock);
      el.classList.toggle("glass", !!this.settings.glassCard);
      el.classList.toggle("i3d", this.settings.icons3d !== false);
      el.querySelector(".mp-gear").style.display = "";

      // optional frames around the clock and the three stat boxes
      el.querySelector(".mp-fw").classList.toggle("nof", !this.settings.frameIcon);
      el.querySelector(".mp-clockbox").classList.toggle("nof", !this.settings.frameClock);
      el.querySelector(".mp-stat.total").classList.toggle("nof", !this.settings.frameTotal);
      el.querySelector(".mp-stat.online").classList.toggle("nof", !this.settings.frameOnline);
      el.querySelector(".mp-stat.offline").classList.toggle("nof", !this.settings.frameOffline);

      const nb = el.querySelector(".mp-namebox");
      nb.classList.toggle("nof", !this.settings.frameName);
      nb.classList.toggle("nofill", this.settings.fillName === false);

      // Show off = the whole frame with everything inside is hidden (its place stays, so nothing else moves)
      for (const [q, k] of [[".mp-fw", "showIcon"], [".mp-namebox", "showName"], [".mp-stat.total", "showTotal"], [".mp-stat.online", "showOnline"], [".mp-stat.offline", "showOffline"]]) {
        const n = el.querySelector(q); if (!n) continue;
        const hid = this.settings[k] === false;
        n.style.visibility = hid ? "hidden" : ""; n.style.pointerEvents = hid ? "none" : "";
      }

      // background inside each frame (on/off)
      el.querySelector(".mp-fw").classList.toggle("nofill", this.settings.fillIcon === false);
      el.querySelector(".mp-clockbox").classList.toggle("nofill", this.settings.fillClock === false);
      el.querySelector(".mp-stat.total").classList.toggle("nofill", this.settings.fillTotal === false);
      el.querySelector(".mp-stat.online").classList.toggle("nofill", this.settings.fillOnline === false);
      el.querySelector(".mp-stat.offline").classList.toggle("nofill", this.settings.fillOffline === false);

      this.sdSync(el);
      this.frUpdate(el);

      // clock + date
      const clk = el.querySelector(".mp-clockbox");
      clk.style.display = this.settings.showClock ? "" : "none";
      if (this.settings.showClock) {
        const p = this.clockParts();
        const hh = el.querySelector(".mp-hh"), mm = el.querySelector(".mp-mm"), a = el.querySelector(".mp-ap"), dy = el.querySelector(".mp-dy"), dmd = el.querySelector(".mp-dmd");
        this.setDigits(hh, p.hh); this.setDigits(mm, p.mm); this.setDigits(el.querySelector(".mp-colon"), ":");
        if (a.textContent !== p.ap) a.textContent = p.ap;
        if (dy.textContent !== p.y) dy.textContent = p.y;
        if (dmd.textContent !== p.md) dmd.textContent = p.md;
        if (this.settings.clockStyle === "analog") {
          const hand = (cls, deg) => el.querySelector(cls)?.setAttribute("transform", `rotate(${deg} 50 50)`);
          hand(".mp-an-h", p.hDeg); hand(".mp-an-m", p.mDeg); hand(".mp-an-s", p.sDeg);
        }
      }

      // temperature
      const tp = el.querySelector(".mp-temp");
      const showT = !!(this.settings.showClock && this.settings.showTemp);
      tp.style.display = showT ? "" : "none";
      el.classList.toggle("wt", showT);
      if (showT) {
        const t = this.tempText();
        if (tp.textContent !== t) tp.textContent = t;
        this.loadWeather();
      }

      // counts
      const st = this.statsFor(gid);
      const f = n => (n == null ? "-" : Number(n).toLocaleString());
      const set = (cls, v) => { const n = el.querySelector(`.mp-stat.${cls} .mp-num`); const t = f(v); if (n.textContent !== t) n.textContent = t; const w = el.querySelector(`.mp-stat.${cls} .mp-word`); if (this.settings.autoFit && !this.sz()[{ total: "mem", online: "on", offline: "off" }[cls] + "Free"]) { this.fitNum(n); if (w) this.fitNum(w, 6); } else { n.style.fontSize = ""; n._fit = null; if (w) { w.style.fontSize = ""; w._fit = null; } } };
      set("total", st?.total); set("online", st?.online); set("offline", st?.offline);
      this.applyCardSize(el);
      this.placeFrames(el);
      this.picApply(el);
    } catch (e) { /* never break the UI */ }
  }

  // Card size:
  // the card is only a window. Its content lives on a fixed-size stage at the top-RIGHT of the card (the size the card had
  // the first time it was drawn), so dragging the list's left edge only opens / closes space on the left, and changing the
  // height only adds / removes space at the bottom: nothing inside moves, stretches or is re-spaced.
  applyCardSize(el) {
    const z = this.sz(), body = el.querySelector(".mp-body");
    el.dataset.rs = "fixed";
    this._rs = 1;
    if (!body) return;
    const px = n => Math.max(0, Math.round(n)) + "px";
    el.style.height = px(z.cardH); el.style.minHeight = px(z.cardH);
    el.style.removeProperty("--mp-s");
    const rows = [el.querySelector(".mp-top"), el.querySelector(".mp-stats")].filter(Boolean);
    const cs = getComputedStyle(body), gap = parseFloat(cs.rowGap) || 8;
    const nat = rows.reduce((a, r) => a + r.offsetHeight, 0) + gap * (rows.length - 1) + (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0);
    const bh = Math.max(z.cardH, Math.ceil(nat)); // never a stale stored height: it pushed the frames under the card
    if (!(this.settings.fixedH > 0) || this.settings.fixedH !== bh) {
      if (!(this.settings.fixedH > 0)) this.settings.fixedW = Math.min(640, Math.max(240, Math.round(el.clientWidth) || this.settings.memberWidth || 340));
      this.settings.fixedH = bh;
      if (!this._ed) try { this.store.save("settings", this.saveObj()); } catch (e) {} // while editing, Save writes it
    }
    body.style.width = px(this.settings.fixedW); body.style.height = px(this.settings.fixedH);
    if (this._view === "monitor") { const hh = Math.max(parseFloat(el.style.height) || 0, 186); el.style.height = px(hh); el.style.minHeight = px(hh); }
  }

  // The three stat columns share the row by what their text needs AT THE DEFAULT SIZES (so no size or width the person sets
  // on one frame ever changes the other two): a frame that is made bigger or smaller grows around the center of its column.
  fitStatColumns(el) {
    const stats = el.querySelector(".mp-stats");
    if (!stats) return;
    if (this.settings.autoFit) { if (stats.style.gridTemplateColumns) stats.style.gridTemplateColumns = ""; return; }
    const z = this.sz(), gap = 5, avail = stats.clientWidth - 2 * gap;
    if (!(avail > 120)) return;
    const sc = this._rs || 1;
    const textW = n => { const r = document.createRange(); r.selectNodeContents(n); return r.getBoundingClientRect().width / sc; };
    const D = this.DEFAULT_SIZES;
    const need = [["total", "mem"], ["online", "on"], ["offline", "off"]].map(([q, p]) => {
      const st = el.querySelector(`.mp-stat.${q}`), bi = st.querySelector(".mp-bi"), cs = getComputedStyle(bi);
      const kw = D[p + "LabS"] / (z[p + "LabS"] || D[p + "LabS"]), kn = D[p + "NumS"] / (z[p + "NumS"] || D[p + "NumS"]);
      const t = Math.max(textW(st.querySelector(".mp-word")) * kw, textW(st.querySelector(".mp-num")) * kn);
      return Math.ceil(parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + z.lineW * 2 + D[p + "IcoS"] + (parseFloat(cs.columnGap) || 6) + t + 2);
    });
    const share = avail / 3;
    let cols = need.map(n => Math.max(share, n));
    if (cols.reduce((a, b) => a + b, 0) > avail + 0.5) {
      const big = need.map(n => (n > share ? n : 0));
      const bigSum = big.reduce((a, b) => a + b, 0), small = big.filter(b => !b).length;
      cols = small ? big.map(b => b || Math.max(40, (avail - bigSum) / small)) : big.map(b => b * avail / bigSum);
      const sum = cols.reduce((a, b) => a + b, 0);
      if (sum > avail + 0.5) cols = cols.map(c => c * avail / sum);
    }
    const tpl = cols.every(c => Math.abs(c - share) < 0.5) ? "" : cols.map(c => c.toFixed(1) + "px").join(" ");
    if (stats.style.gridTemplateColumns !== tpl) stats.style.gridTemplateColumns = tpl;
  }

  placeFrames(el) {
    const z = this.sz(), D = this.DEFAULT_SIZES, card = el.getBoundingClientRect();
    if (!card.width) return;
    this.fitStatColumns(el);
    const fw = el.querySelector(".mp-fw"), clk = el.querySelector(".mp-clockbox");
    // (older versions set these inline - clear them, the stylesheet now keeps every frame in its own slot)
    fw.style.marginInline = ""; clk.style.marginInline = ""; clk.style.minWidth = "";
    const tb = el.querySelector(".mp-titlebox");
    if (tb) { tb.style.paddingLeft = ""; tb.style.paddingRight = ""; }
    // text whose WIDTH follows its font size (AM / PM, the analog clock's date): keep the footprint of the default size
    const foot = (n, v0, v) => {
      if (!n) return;
      const w = n.offsetWidth;
      if (!(w > 0) || !(v > 0)) { if (n.style.marginInline) n.style.marginInline = ""; return; }
      const mi = (w / v) * (v0 - v) / 2;
      const t = Math.abs(mi) < 0.05 ? "" : mi.toFixed(2) + "px";
      if (n.style.marginInline !== t) n.style.marginInline = t;
    };
    foot(el.querySelector(".mp-ap"), D.apS, z.apS);
    const dEl = el.querySelector(".mp-date");
    if (dEl && dEl.closest(".mp-clock.an")) foot(dEl, D.dateS, z.dateS); else if (dEl && dEl.style.marginInline) dEl.style.marginInline = "";
    // frames stay where they are put: nothing slides back inside the card (clear any old slide-back offset)
    const keep = node => { if (node) { node.style.removeProperty("--mp-sx"); node.style.removeProperty("--mp-sy"); } };
    keep(fw, z.iconX, z.iconY); keep(clk, z.clockX, z.clockY);
    keep(el.querySelector(".mp-stat.total"), z.memX, z.memY); keep(el.querySelector(".mp-stat.online"), z.onX, z.onY); keep(el.querySelector(".mp-stat.offline"), z.offX, z.offY);
  }

  // ==========================================================================
  // 7. BACKGROUND MEDIA: picture / video / GIF, power saving, intro
  // ==========================================================================

  MEDIA_MAX_SEC() { return Math.min(60, Math.max(10, Number(this.settings.bgMaxSec) || 30)); }

  mediaKindOf(path) {
    const ext = (String(path).split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i) || [])[1];
    const e = (ext || "").toLowerCase();
    if (["mp4", "webm", "m4v", "ogv", "mov"].includes(e)) return { kind: "video", mime: e === "webm" ? "video/webm" : e === "ogv" ? "video/ogg" : "video/mp4" };
    if (e === "gif") return { kind: "gif", mime: "image/gif" };
    if (["png", "jpg", "jpeg", "webp", "apng", "avif"].includes(e)) return { kind: "image", mime: e === "jpg" ? "image/jpeg" : "image/" + e };
    return null;
  }

  mediaNote(msg, type) {
    this._mediaMsg = msg ? { text: msg, type: type || "error" } : null;
    if (msg) { try { this.api.UI.showToast("Pluginium: " + msg, { type: type || "error" }); } catch (e) { console.warn("[Pluginium]", msg); } }
    this.mediaStatusRefresh();
  }

  mediaStatusRefresh() {
    const n = this._mediaStatus;
    if (!n || !n.isConnected) return;
    const m = this.mediaCur();
    if (this._mediaMsg) { n.textContent = this._mediaMsg.text; n.style.color = this._mediaMsg.type === "success" ? "#2ea043" : "#ff6b6b"; n.style.fontWeight = "700"; }
    else {
      n.style.color = ""; n.style.fontWeight = "";
      n.textContent = (this._bgK && this._bgK !== "card" && this.settings.bgMode !== "all") ? (!this.settings.ab[this._bgK] ? "No background" : (this._am && this._am[this._bgK]) ? "Set" : "Loading...") : !this.settings.bgMedia ? (this.settings.bgImage ? "Image is set" : "No background") : m ? (m.kind === "video" ? "Video is playing" : m.kind === "gif" ? "GIF is playing" : "Image is set") : "Loading...";
    }
  }

  mediaCur() { return this._media && this._media.path === this.settings.bgMedia && this._media.url ? this._media : null; }

  mediaIsMuted() { return !!this._mMuted; }

  mediaRelease() {
    try { this.gifClear(); } catch (e) {}
    if (this._media && this._media.url && String(this._media.url).startsWith("blob:")) { try { URL.revokeObjectURL(this._media.url); } catch (e) {} }
    this._media = null;
  }

  mediaStop() {
    this.mediaRelease();
    const v = document.querySelector("#mp-header .mp-vid");
    if (v) { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} }
  }

  // look inside the file itself and say exactly what is wrong (returns "" when it looks fine)
  mediaDiagnose(buf, info) {
    const n = buf.length;
    if (n < 12) return "The file is empty or almost empty - the download did not finish";
    const asc = (a, b) => buf.toString("latin1", a, b);
    const head = asc(0, 16);
    if (/^\s*</.test(head)) return "This file is a web page (HTML), not a video - the download failed. Download it again";
    if (info.kind === "gif") return /^GIF8[79]a/.test(head) ? "" : "This file is not a real GIF";
    const isMkv = buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3;
    const isMp4 = asc(4, 8) === "ftyp";
    if (isMkv) return ""; // WebM / MKV: the player will judge it
    // MP4 files that start with another box (free / wide / skip / mdat / moov) are still real MP4
    const t4 = asc(4, 8);
    const mp4Like = isMp4 || ["moov", "mdat", "free", "skip", "wide", "pnot"].includes(t4);
    if (!mp4Like) {
      const hex = Array.from(buf.subarray(0, 12)).map(b => b.toString(16).padStart(2, "0")).join(" ");
      let what = "";
      if (t4 === "styp" || asc(4, 8) === "moof" || asc(4, 8) === "sidx") what = "a DASH segment (one small piece of a split video), not a full video";
      else if (buf[0] === 0x47 && buf[188] === 0x47) what = "an MPEG-TS stream (HLS piece)";
      else if (head.startsWith("FLV")) what = "an FLV file";
      else if (head.startsWith("RIFF")) what = "an AVI / RIFF file";
      else if (head.startsWith("OggS")) what = "an Ogg file";
      else if (head.startsWith("ID3") || (buf[0] === 0xFF && (buf[1] & 0xE0) === 0xE0)) what = "an MP3 audio file";
      else if (head.startsWith("PK")) what = "a ZIP archive";
      else if (head.startsWith("Rar!")) what = "a RAR archive";
      else if (head.startsWith("7z")) what = "a 7z archive";
      else if (head.startsWith("{") || head.startsWith("[")) what = "a text / JSON file (probably an error from the site)";
      else if (head.startsWith("#EXTM3U")) what = "an HLS playlist (a list of links, not a video)";
      else if (head.startsWith("\u00ef\u00bb\u00bf") || /^[\x20-\x7e\r\n\t]{12}/.test(head)) what = "a text file";
      return "This is not a real MP4 or WebM: the file looks like " + (what || "an unknown format") + " (first bytes: " + hex + ", " + Math.round(n / 1024) + " KB). Download the video again or convert it with HandBrake / VLC";
    }
    // MP4: walk the top-level boxes
    const brand = isMp4 ? asc(8, 12) : "none";
    let off = 0, moov = null, hasMdat = false, moof = false;
    while (off + 8 <= n) {
      let size = buf.readUInt32BE(off); const type = asc(off + 4, off + 8); let hdr = 8;
      if (size === 1) { if (off + 16 > n) break; size = Number(buf.readBigUInt64BE(off + 8)); hdr = 16; }
      else if (size === 0) size = n - off;
      if (size < hdr) break;
      if (type === "moov") moov = [off + hdr, Math.min(n, off + size)];
      if (type === "mdat") hasMdat = true;
      if (type === "moof") moof = true;
      if (off + size > n) {
        if (type === "moov") return "Incomplete download: the file is cut before its index (moov) ends. Download it again";
        if (!moov) return "Incomplete download: the file is cut before its index (moov) - it was not downloaded completely (brand " + brand + "). Download it again";
        return "Incomplete download: the file is shorter than it should be (" + Math.round(n / 1048576) + " MB). Download it again";
      }
      off += size;
    }
    if (!moov && moof) return "This is a fragmented / DASH stream piece, not a full video (brand " + brand + "). Download the merged MP4 or use another site";
    if (!moov) return "Incomplete or broken MP4: it has no index (moov)" + (hasMdat ? " - the download stopped early" : "") + ". Download it again";
    // codec names inside the index
    const m = buf.toString("latin1", moov[0], moov[1]);
    const codecs = [["avc1", "H.264"], ["avc3", "H.264"], ["hvc1", "H.265 / HEVC"], ["hev1", "H.265 / HEVC"], ["av01", "AV1"], ["vp09", "VP9"], ["mp4v", "MPEG-4 Part 2"]];
    const found = codecs.filter(([k]) => m.includes(k)).map(([, v]) => v);
    this._mediaCodec = found.length ? Array.from(new Set(found)).join(", ") : (m.includes("vide") ? "unknown video codec" : "no video track");
    if (!m.includes("vide")) return "This MP4 has no video track (sound only, or a piece of a split download)";
    return "";
  }

  // BetterDiscord's fs can hand back a STRING instead of bytes: turn whatever we get into real bytes, never guess
  async mediaBytes(fs, path, size, call) {
    const toBuf = u => Buffer.from(u.buffer, u.byteOffset, u.length);
    const fromStr = str => {
      if (str.length !== size) return null; // not one char per byte -> it was decoded as text, the data is damaged
      const u = new Uint8Array(str.length);
      for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); if (c > 255) return null; u[i] = c; }
      return toBuf(u);
    };
    // 1) the normal way
    let r = await call(fs.readFile, path);
    if (r && typeof r !== "string" && ArrayBuffer.isView(r)) return { buf: Buffer.isBuffer(r) ? r : toBuf(r), how: "readFile" };
    if (r instanceof ArrayBuffer) return { buf: toBuf(new Uint8Array(r)), how: "readFile/ArrayBuffer" };
    if (typeof r === "string") { const b = fromStr(r); r = null; if (b) return { buf: b, how: "readFile/string-as-bytes" }; }
    // 2) read it ourselves in chunks into a buffer we allocate
    try {
      const fd = await call(fs.open, path, "r");
      try {
        const b = Buffer.alloc(size); let pos = 0;
        while (pos < size) {
          const len = Math.min(8 * 1048576, size - pos);
          const n = await new Promise((res, rej) => fs.read(fd, b, pos, len, pos, (e, k) => (e ? rej(e) : res(k))));
          if (!n) break; pos += n;
        }
        if (pos === size) return { buf: b, how: "chunks" };
      } finally { try { fs.close(fd, () => {}); } catch (e) {} }
    } catch (e) {}
    // 3) ask for a byte-per-character string explicitly
    try {
      const t = await call(fs.readFile, path, "latin1");
      if (typeof t === "string") { const b = fromStr(t); if (b) return { buf: b, how: "latin1" }; }
      if (t && ArrayBuffer.isView(t)) return { buf: Buffer.isBuffer(t) ? t : toBuf(t), how: "readFile/latin1-bytes" };
    } catch (e) {}
    throw new Error("Discord's file reader gives text instead of bytes on this computer, so the file cannot be read safely");
  }

  // read the file, make an in-memory blob URL, and check the 30 second limit for videos
  async mediaRead(path) {
    const info = this.mediaKindOf(path);
    if (!info) throw new Error("Unsupported file type (use MP4, WebM or GIF)");
    const fs = require("fs");
    // BetterDiscord's fs has no fs.promises: use the callback functions (they exist everywhere)
    const call = (fn, ...a) => new Promise((res, rej) => { try { fn.call(fs, ...a, (e, r) => (e ? rej(e) : res(r))); } catch (e) { rej(e); } });
    let st;
    try { st = await call(fs.stat, path); } catch (e) { throw new Error("Cannot open the file - check the path (" + (e && e.code ? e.code : "error") + ")"); }
    if (!st.isFile()) throw new Error("That path is not a file");
    if (st.size > 150 * 1024 * 1024) throw new Error("File is too big (over 150 MB)");
    const got = await this.mediaBytes(fs, path, st.size, call);
    const buf = got.buf;
    this._mediaCodec = "";
    // the file check only ADVISES: playing the file decides (so a wrong guess of mine can never block a good video)
    const dbg = (() => { try { const u = Buffer.isBuffer(buf) ? buf : Buffer.from(buf); return " {read via " + got.how + ", " + u.length + " bytes, starts: " + Array.from(u.subarray(0, 12)).map(b => b.toString(16).padStart(2, "0")).join(" ") + "}"; } catch (e) { return " {read failed}"; } })();
    let bad = "";
    try { bad = this.mediaDiagnose(Buffer.isBuffer(buf) ? buf : Buffer.from(buf), info); } catch (e) { bad = ""; }
    if (info.kind !== "video") bad = "";
    const blobUrl = URL.createObjectURL(new Blob([buf], { type: info.mime }));
    let url = blobUrl;
    if (info.kind === "video") {
      // probe the file: first as an in-memory blob, then (if Discord refuses blobs) as a file:// address
      const probe = u => new Promise(res => {
        const t = document.createElement("video");
        let done = false;
        const fin = r => { if (done) return; done = true; clearTimeout(to); try { t.removeAttribute("src"); t.load(); } catch (e) {} res(r); };
        const to = setTimeout(() => fin({ err: "timeout" }), 8000);
        t.preload = "metadata"; t.muted = true;
        t.onloadedmetadata = () => {
          if (Number.isFinite(t.duration)) return fin({ dur: t.duration, w: t.videoWidth });
          t.ondurationchange = () => { if (Number.isFinite(t.duration)) fin({ dur: t.duration, w: t.videoWidth }); };
          try { t.currentTime = 1e101; } catch (e) { fin({ err: "duration" }); }
        };
        t.onerror = () => fin({ err: t.error ? "code " + t.error.code + (t.error.message ? ": " + t.error.message : "") : "unknown" });
        t.src = u;
      });
      let r = await probe(blobUrl), usedFile = false;
      if (r.err) {
        try {
          const fu = require("url").pathToFileURL(path).href;
          const r2 = await probe(fu);
          if (!r2.err) { r = r2; url = fu; usedFile = true; }
        } catch (e) {}
      }
      if (usedFile) URL.revokeObjectURL(blobUrl);
      if (r.err && bad) { URL.revokeObjectURL(blobUrl); throw new Error(bad + " [" + r.err + "]" + dbg); }
      if (r.err) { URL.revokeObjectURL(blobUrl); throw new Error("Discord cannot play this video" + (this._mediaCodec ? " - the file's video codec is " + this._mediaCodec : "") + " (" + r.err + "). Re-export it as H.264 MP4 (yuv420p) or WebM (VP9)" + dbg); }
      if (!(r.w > 0)) { if (!usedFile) URL.revokeObjectURL(blobUrl); throw new Error("This video has sound but no picture Discord can show (probably H.265 / HEVC). Re-export it as H.264 MP4 or WebM (VP9)"); }
      if (r.dur > this.MEDIA_MAX_SEC() + 0.5) { if (!usedFile) URL.revokeObjectURL(blobUrl); throw new Error("Video is " + Math.round(r.dur) + " s long - the limit is " + this.MEDIA_MAX_SEC() + " s (change it above)"); }
    }
    if (info.kind === "gif") {
      let gi = null; try { gi = this.gifInfo(Buffer.isBuffer(buf) ? buf : Buffer.from(buf)); } catch (e) { gi = null; }
      return { path, url, kind: info.kind, buf, gif: gi };
    }
    return { path, url, kind: info.kind };
  }

  // load the saved path when it is not loaded yet (called from updateHeader, guarded)
  mediaEnsure() {
    const path = this.settings.bgMedia;
    if (!path) { if (this._media) this.mediaRelease(); return; }
    if (this._media && this._media.path === path) return;
    if (this._mediaBusy || this._mediaFail === path) return;
    this._mediaBusy = true;
    this.mediaRead(path).then(m => {
      this.mediaRelease(); this._media = m; this._mediaBusy = false; this._mediaFail = ""; this._mediaMsg = null;
      this.updateHeader(); this._rebuild?.();
    }).catch(err => {
      this._mediaBusy = false; this._mediaFail = path; this._introPending = false;
      this.mediaNote(err && err.message ? err.message : "could not load the file");
      this.updateHeader();
    });
  }

  // choose a path: validate first, only then save it
  async mediaSetPath(raw) {
    const path = String(raw || "").trim().replace(/^["']+|["']+$/g, "");
    if (!path) { this.settings.bgMedia = ""; this.mediaRelease(); this._mediaFail = ""; this.store.save("settings", this.saveObj()); this.updateHeader(); this._rebuild?.(); return true; }
    try {
      const m = await this.mediaRead(path);
      this.mediaRelease(); this._media = m; this._mediaFail = "";
      this.settings.bgMedia = path; this.settings.bgImage = "";
      this.store.save("settings", this.saveObj());
      this.updateHeader(); this._rebuild?.();
      this.mediaNote("Background loaded", "success");
      return true;
    } catch (err) {
      this.mediaNote(err && err.message ? err.message : "could not load the file");
      return false;
    }
  }

  mediaPathOf(file) {
    try { if (file.path) return file.path; } catch (e) {}
    try { const w = require("electron").webUtils; if (w && w.getPathForFile) return w.getPathForFile(file); } catch (e) {}
    return "";
  }

  mediaPick(done, set) {
    const inp = this.uDoc().createElement("input"); inp.type = "file"; inp.accept = "image/*,video/mp4,video/webm,.mp4,.webm,.m4v,.gif,.png,.jpg,.jpeg,.webp";
    inp.addEventListener("change", async () => {
      const f = inp.files && inp.files[0];
      if (!f) return;
      const path = this.mediaPathOf(f);
      if (!path) { this.mediaNote("Could not get the file path - paste it in the box instead"); return; }
      if (await (set ? set(path) : this.mediaSetPath(path))) done?.(path);
    });
    inp.click();
  }

  // apply mute / volume / play state to the card's video (cheap: only touches what changed)
  // power saving: when Discord is not the active window, the video, the animations and most of the 1-second updates pause
  ecoOn() { return !!(this.settings && this.settings.ecoPause && (this._blurred || this._idle)); }

  // the window lost focus: wait the chosen time (0 = at once), then pause. Checked by the focus events AND every second (so a missed event cannot leave it running).
  ecoBlur() {
    if (this._blurred || this._blurT || !this.settings || !this.settings.ecoPause) return;
    const d = (Number(this.settings.ecoDelay) || 0) * 1000;
    if (!d) { this._blurred = true; this.ecoApply(); return; }
    this._blurT = setTimeout(() => { this._blurT = 0; if (!document.hasFocus()) { this._blurred = true; this.ecoApply(); } }, d);
  }

  ecoFocus() {
    clearTimeout(this._blurT); this._blurT = 0;
    if (this._blurred) { this._blurred = false; this.ecoApply(); try { this.updateHeader(); } catch (e) {} }
  }

  // idle = the mouse and the keyboard did not move for the chosen time (even if Discord is visible and in front)
  ecoWake() { if (this._idle) { this._idle = false; this.ecoApply(); try { this.updateHeader(); } catch (e) {} } }

  ecoPoll() {
    try {
      if (document.hasFocus()) this.ecoFocus(); else this.ecoBlur();
      const d = (Number(this.settings.ecoIdle) || 0) * 1000;
      if (this.settings.ecoPause && d && !this._idle && Date.now() - (this._lastAct || 0) >= d) { this._idle = true; this.ecoApply(); }
      else if (this._idle && (!d || !this.settings.ecoPause)) this.ecoWake();
    } catch (e) {}
  }

  ecoReset() { clearTimeout(this._blurT); this._blurT = 0; this._blurred = false; this._idle = false; this._lastAct = Date.now(); this.ecoPoll(); this.ecoApply(); }

  ecoApply() {
    try { document.documentElement.classList.toggle("mp-eco", this.ecoOn()); } catch (e) {}
    try { this.mediaApply(); } catch (e) {}
  }

  mediaApply() {
    const v = document.querySelector("#mp-header .mp-vid");
    if (!v || !v.getAttribute("src")) return;
    const vol = Math.min(1, Math.max(0, (this.settings.bgVolume || 0) / 100));
    const mute = !!this._mMuted || !!this._mAutoMuted || vol === 0;
    if (v.muted !== mute) v.muted = mute;
    if (Math.abs(v.volume - vol) > 0.001) v.volume = vol;
    const want = !!this._mPlay && !document.hidden && !this.ecoOn();
    if (want && v.paused) { if (!this._loopHalt) this.mediaTryPlay(v); }
    else if (!want && !v.paused) v.pause();
  }

  mediaTryPlay(v) {
    const pr = v.play();
    if (!pr || !pr.catch) return;
    pr.catch(() => {
      // sound autoplay was refused: play muted now and give the sound back at the first click
      if (!v.muted || !this._mAutoMuted) {
        this._mAutoMuted = true; v.muted = true;
        v.play().catch(() => {});
        if (!this._gestFix) {
          this._gestFix = () => { document.removeEventListener("pointerdown", this._gestFix, true); this._gestFix = null; this._mAutoMuted = false; this.mediaApply(); };
          document.addEventListener("pointerdown", this._gestFix, true);
        }
      }
    });
  }

  mediaToggleMute() {
    this._mMuted = !this._mMuted;
    if (!this._mMuted && this.settings.bgVolume === 0) { this.settings.bgVolume = 60; this.save(); }
    this._mAutoMuted = false;
    this.mediaApply(); this.updateHeader();
  }

  loopTotal() { const m = this.settings.bgLoopMode; return m === "once" ? 1 : m === "count" ? Math.max(2, Number(this.settings.bgLoopCount) || 3) : Infinity; }

  videoEnded(v) {
    if (this.settings.bgLoopMode === "forever") return;
    this._loops = (this._loops || 0) + 1;
    if (this._loops < this.loopTotal()) { try { v.currentTime = 0; } catch (e) {} this.mediaTryPlay(v); }
    else { this._loopHalt = true; } // stays on the last frame: the bar's button turns to Play
  }

  // the repeat options changed: start again from the beginning with the new rule
  loopChanged() {
    clearTimeout(this._loopT);
    this._loopT = setTimeout(() => {
      this._loops = 0; this._loopHalt = false;
      const v = document.querySelector("#mp-header .mp-vid");
      if (v && v.getAttribute("src")) {
        v.loop = this.settings.bgLoopMode === "forever";
        try { v.currentTime = 0; } catch (e) {}
        this.mediaApply();
      }
      this._gifKey = "";
      this.updateHeader();
    }, 300);
  }

  // reads the frame delays and the loop flag of a GIF file (returns null when it cannot)
  gifInfo(b) {
    if (!b || b.length < 14 || b.toString("latin1", 0, 3) !== "GIF") return null;
    let i = 13;
    if (b[10] & 0x80) i += 3 * (1 << ((b[10] & 7) + 1));
    let frames = 0, ms = 0, delay = 0, infinite = false;
    const skipSub = () => { while (i < b.length && b[i] !== 0) i += b[i] + 1; i++; };
    while (i < b.length) {
      const t = b[i++];
      if (t === 0x3b) break;
      if (t === 0x21) {
        const label = b[i++];
        if (label === 0xf9) { delay = b.readUInt16LE(i + 2) * 10; if (delay <= 10) delay = 100; }
        else if (label === 0xff && b.toString("latin1", i + 1, i + 12) === "NETSCAPE2.0") { const sb = i + 1 + b[i]; if (b[sb] === 3 && b[sb + 1] === 1) infinite = b.readUInt16LE(sb + 2) === 0; }
        skipSub();
      } else if (t === 0x2c) {
        const flags = b[i + 8]; i += 9;
        if (flags & 0x80) i += 3 * (1 << ((flags & 7) + 1));
        i++; skipSub();
        frames++; ms += delay || 100; delay = 0;
      } else return null;
    }
    return frames ? { frames, cycleMs: Math.max(50, ms), infinite } : null;
  }

  gifClear() {
    this._gifGen = (this._gifGen || 0) + 1; clearTimeout(this._gifT); this._gifKey = "";
    for (const k of ["_gifAlt", "_gifFrozen"]) { if (this[k]) { try { URL.revokeObjectURL(this[k]); } catch (e) {} this[k] = ""; } }
  }

  // last frame of the GIF as a still picture (blob URL), or "" when the browser cannot decode it
  async gifLastFrame(m, liveImg) {
    const png = c => new Promise(res => c.toBlob(b => res(b ? URL.createObjectURL(b) : ""), "image/png"));
    try {
      if (typeof ImageDecoder !== "undefined") {
        const dec = new ImageDecoder({ data: new Uint8Array(m.buf), type: "image/gif" });
        await dec.tracks.ready;
        const n = dec.tracks.selectedTrack.frameCount;
        const r = await dec.decode({ frameIndex: Math.max(0, n - 1), completeFramesOnly: true });
        const f = r.image, c = document.createElement("canvas");
        c.width = f.displayWidth; c.height = f.displayHeight;
        c.getContext("2d").drawImage(f, 0, 0); f.close(); dec.close();
        const u = await png(c); if (u) return u;
      }
    } catch (e) {}
    try {
      if (liveImg && liveImg.naturalWidth) {
        const c = document.createElement("canvas"); c.width = liveImg.naturalWidth; c.height = liveImg.naturalHeight;
        c.getContext("2d").drawImage(liveImg, 0, 0); return await png(c);
      }
    } catch (e) {}
    return "";
  }

  gifApply(el, md) {
    if (!md || md.kind !== "gif") { if (this._gifKey || this._gifAlt || this._gifFrozen) this.gifClear(); return; }
    const key = md.url + "|" + this.settings.bgLoopMode + "|" + this.settings.bgLoopCount;
    if (this._gifKey === key) return;
    this.gifClear(); this._gifKey = key;
    this.gifRun(el, md);
  }

  async gifRun(el, md) {
    const gen = this._gifGen, bgEl = el.querySelector(".mp-bg"), info = md.gif, total = this.loopTotal();
    const show = u => { bgEl.style.backgroundImage = `url("${u}")`; };
    // the file cannot be read, or it already loops forever by itself: leave it as it is
    if (!info || !md.buf || (total === Infinity && info.infinite)) { show(md.url.replace(/"/g, "%22")); return; }
    let done = 0;
    const round = async () => {
      if (gen !== this._gifGen) return;
      const u = URL.createObjectURL(new Blob([md.buf], { type: "image/gif" }));
      const img = new Image(); img.src = u;
      try { await img.decode(); } catch (e) {}
      if (gen !== this._gifGen) { URL.revokeObjectURL(u); return; }
      const old = this._gifAlt; this._gifAlt = u; show(u);
      if (old) setTimeout(() => { try { URL.revokeObjectURL(old); } catch (e) {} }, 500);
      const cycles = info.infinite && total !== Infinity ? total - done : 1; // a GIF that loops by itself runs all repeats in one go
      this._gifT = setTimeout(async () => {
        if (gen !== this._gifGen) return;
        done += cycles;
        if (done < total) { round(); return; }
        const f = await this.gifLastFrame(md, img);
        if (gen !== this._gifGen) { if (f) URL.revokeObjectURL(f); return; }
        if (f) { this._gifFrozen = f; show(f); } // stays on the last frame
      }, info.cycleMs * cycles);
    };
    round();
  }

  // intro: the media plays alone for N seconds, then the frames fade in
  introBegin() {
    if (!this._introPending) return;
    this._introPending = false;
    if (!this.settings.bgIntro) { this.updateHeader(); return; }
    this._introUntil = Date.now() + Math.max(1, this.settings.bgIntroSec) * 1000;
    clearTimeout(this._introT);
    this._introT = setTimeout(() => { this._introUntil = 0; this.updateHeader(); }, Math.max(1, this.settings.bgIntroSec) * 1000 + 50);
    this.updateHeader();
  }

  introSkip() { this._introPending = false; this._introUntil = 0; this.updateHeader(); }

  bgSource(raw) {
    const v = String(raw || "").trim().replace(/^["']+|["']+$/g, "");
    if (/^(https?:|data:image\/)/i.test(v)) {
      this.mediaRelease(); this._mediaFail = "";
      this.settings.bgMedia = ""; this.settings.bgImage = v;
      this.store.save("settings", this.saveObj()); this.updateHeader(); this._rebuild?.();
      this.mediaNote("Image address saved", "success");
      return Promise.resolve(true);
    }
    return this.mediaSetPath(v);
  }

  bgSectionKids() {
    const h = (t, props, ...k) => this.h(t, props, ...k);
    const up = () => this.updateHeader();
    const all = this.settings.bgMode === "all";
    const k = all ? "card" : (this._bgEdit || "card");
    this._bgK = k;
    const status = h("span", { className: "mp-msg" });
    this._mediaStatus = status; this._mediaMsg = null;
    const cur = k === "card" ? (this.settings.bgMedia || (/^data:/i.test(this.settings.bgImage || "") ? "" : this.settings.bgImage || "")) : (this.settings.ab[k] || "");
    const set = v => k === "card" ? this.bgSource(v) : this.areaSetPath(k, v);
    const path = h("input", { type: "text", placeholder: "File path or https://...", spellcheck: false, value: cur,
      style: "flex:1 1 120px;width:auto;min-width:0;font-family:inherit",
      onchange: async e => { const ok = await set(e.target.value); if (!ok) e.target.value = cur; this.mediaStatusRefresh(); } });
    this.mediaStatusRefresh();
    const place = h("select", { onchange: e => { this._bgEdit = e.target.value; this._rebuild?.(); } },
      ...[["card", "Card"], ["list", "Member list"], ["chat", "Chat"], ["chan", "Channel list"], ["srv", "Server list"]].map(([v, t]) => h("option", { value: v, textContent: t })));
    place.value = k;

    const hasBg = () => !!(this.settings.bgMedia || this.settings.bgImage || Object.values(this.settings.ab).some(Boolean));
    const clr = h("button", { className: "mp-btn alt", type: "button" });
    clr.dataset.k = "bgclear";
    this.dfltReg("bgclear", clr, on => { const has = hasBg(); clr.dataset.st = on ? "done" : has ? "" : "none"; clr.textContent = on ? "All removed" : "Remove all"; clr.style.display = on || has ? "" : "none"; });
    clr.onclick = async () => {
      if (!hasBg()) return;
      this.settings.bgImage = ""; await this.mediaSetPath("");
      for (const q of Object.keys(this.settings.ab)) await this.areaSetPath(q, "");
      path.value = ""; this.mediaStatusRefresh(); this.dfltSet("bgclear"); this._rebuild?.();
    };
    const source = [
      this.selectControl("Mode", "bgMode", [["each", "Each place"], ["all", "Whole screen"]], () => { up(); this._rebuild?.(); }),
      ...(all ? [this.sub("Also on"), this.toggle("Server list", "bgOnSrv", up), this.toggle("Channel list", "bgOnChan", up), this.toggle("Chat", "bgOnChat", up), this.toggle("Member list", "bgOnList", up)]
        : [h("div", { className: "mp-pick" }, h("span", { className: "mp-lab", textContent: "Place" }), place)]),
      h("div", { className: "mp-row", style: "flex-wrap:nowrap" }, path,
        h("button", { className: "mp-btn", type: "button", textContent: "Choose...", title: "Image, video or GIF", onclick: () => this.mediaPick(p => { path.value = p; this.mediaStatusRefresh(); this.dfltSync(); }, k === "card" ? null : v => this.areaSetPath(k, v)) }),
        h("button", { className: "mp-btn alt", type: "button", textContent: "Remove", onclick: async () => {
          if (k === "card") { this.settings.bgImage = ""; await this.mediaSetPath(""); } else await this.areaSetPath(k, "");
          path.value = ""; this.mediaStatusRefresh(); this.dfltSync(); } }), clr),
      status];

    const adjust = [
      this.rangeControl("Dim", "bgDim", 0, 90, 5, up, "%"),
      this.rangeControl("Blur", "bgBlur", 0, 30, 1, () => { this.refreshStyles(); this.updateHeader(); }, "px"),
      this.sizeControl("Zoom", "bgZ", 20, 400, 5),
      this.sizeControl("Up / down", "bgY", -200, 200, 2),
      this.sizeControl("Left / right", "bgX", -200, 200, 2),
      h("div", { className: "mp-pick" }, this.dfltButton("bgreset", "Reset position", "Reset", () => {
        this.settings.sizes.bgZ = 100; this.settings.sizes.bgX = 0; this.settings.sizes.bgY = 0;
        this.refreshStyles(); this.store.save("settings", this.saveObj());
        this.dfltSet("bgreset"); this._rebuild?.();
      }, true))];

    const video = [
      this.selectControl("Play", "bgLoopMode", [["forever", "Always"], ["once", "Once"], ["count", "Set number"]], () => { this.loopChanged(); this._rebuild?.(); }),
      this.toggle("Intro before the frames", "bgIntro", () => { if (!this.settings.bgIntro) this.introSkip(); this._rebuild?.(); }, "Shows only the background first, then the frames"),
      this.rangeControl("Longest", "bgMaxSec", 10, 60, 5, null, "s"),
      ...(this.settings.bgLoopMode === "count" ? [this.rangeControl("Times", "bgLoopCount", 2, 99, 1, () => this.loopChanged(), "x")] : []),
      ...(this.settings.bgIntro ? [this.rangeControl("Intro", "bgIntroSec", 1, 15, 1, null, "s")] : [])];

    const sound = [
      this.selectControl("On start", "bgMuteStart", [["muted", "Muted"], ["sound", "With sound"]], () => { this._mMuted = this.settings.bgMuteStart !== "sound"; this.mediaApply(); this.updateHeader(); }),
      this.rangeControl("Volume", "bgVolume", 0, 100, 1, () => { this.mediaApply(); }, "%")];
    return [this.sec("Background", ...source), this.sec("Adjust", ...adjust), this.sec("Video / GIF", ...video), this.sec("Video sound", ...sound)];
  }

  areaEls() {
    const q = x => { try { return document.querySelector(x); } catch (e) { return null; } };
    return { srv: q('nav[aria-label*="Servers" i]') || q('[class*="guilds_"]'), chan: q('[class*="sidebar_"]'), chat: q('[class*="chatContent_"]'), list: q('[class*="membersWrap_"]') };
  }

  areaClear() {
    try { document.querySelectorAll("[data-mpa]").forEach(n => { n.querySelectorAll(":scope > .mp-abg").forEach(o => o.remove()); delete n.dataset.mpa; delete n.dataset.mps; }); } catch (e) {}
    if (this._abCss) { this._abCss = ""; this.api.DOM.removeStyle("Pluginium-areabg"); }
    if (this._fbVid) { try { this._fbVid.pause(); this._fbVid.removeAttribute("src"); this._fbVid.remove(); } catch (e) {} this._fbVid = null; }
    const c = document.querySelector("#mp-header .mp-bg"); if (c) for (const k of ["left", "top", "width", "height", "inset"]) c.style[k] = "";
  }

  // the video that feeds the copies: the card's own video, or a hidden one when the card is not on screen (home / DMs)
  appMaster(card, url) {
    const cv = card && card.querySelector(".mp-vid[src]");
    if (cv) { if (this._fbVid) { try { this._fbVid.pause(); this._fbVid.remove(); } catch (e) {} this._fbVid = null; } return cv; }
    if (!this._fbVid) {
      const v = document.createElement("video"); v.muted = true; v.loop = true; v.playsInline = true;
      v.style.cssText = "position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none"; document.body.appendChild(v); this._fbVid = v;
    }
    const v = this._fbVid; if (v.getAttribute("src") !== url) v.src = url;
    if (v.paused && !this.ecoOn() && !document.hidden) v.play().catch(() => {});
    return v;
  }

  // media of the Member list / Chat / Server list (each can have its own file)
  areaMediaFree(k) {
    const c = this._am && this._am[k];
    if (c && c.url && String(c.url).startsWith("blob:")) { try { URL.revokeObjectURL(c.url); } catch (e) {} }
    if (this._am) delete this._am[k];
  }

  areaMedia(k) {
    const path = this.settings.ab[k]; this._am = this._am || {};
    const c = this._am[k];
    if (!path) { if (c) this.areaMediaFree(k); return null; }
    if (c && c.path === path && c.url) return c;
    if (/^(https?:|data:image\/)/i.test(path)) return (this._am[k] = { path, kind: "image", url: path });
    this._amBusy = this._amBusy || {}; this._amFail = this._amFail || {};
    if (this._amBusy[k] || this._amFail[k] === path) return null;
    this._amBusy[k] = true;
    this.mediaRead(path).then(m => { this._amBusy[k] = false; this.areaMediaFree(k); this._am[k] = m; this.updateHeader(); this._rebuild?.(); })
      .catch(e => { this._amBusy[k] = false; this._amFail[k] = path; this.mediaNote(e && e.message ? e.message : "could not load the file"); });
    return null;
  }

  async areaSetPath(k, raw) {
    const v = String(raw || "").trim().replace(/^["']+|["']+$/g, "");
    try {
      if (v && !/^(https?:|data:image\/)/i.test(v)) { const m = await this.mediaRead(v); this.areaMediaFree(k); (this._am = this._am || {})[k] = m; }
      else this.areaMediaFree(k);
      this.settings.ab[k] = v; if (this._amFail) delete this._amFail[k];
      this.store.save("settings", this.saveObj()); this.updateHeader(); this._rebuild?.();
      this.mediaNote(v ? "Background loaded" : "Removed", "success");
      return true;
    } catch (e) { this.mediaNote(e && e.message ? e.message : "could not load the file"); return false; }
  }

  areaSync(card) {
    const st = this.settings; if (!st) return;
    const all = st.bgMode === "all", blur2 = 2 * (Number(st.bgBlur) || 0);
    const src = m => m ? { v: m.kind === "video" ? m.url : "", i: m.kind !== "video" ? m.url : "" } : null;
    const cm = this.mediaCur();
    const cardSrc = cm ? src(cm) : (st.bgImage ? { v: "", i: st.bgImage } : null);
    const KEY = { srv: "bgOnSrv", chan: "bgOnChan", chat: "bgOnChat", list: "bgOnList" }, want = {};
    for (const k of ["srv", "chan", "chat", "list"]) {
      const x = all ? (st[KEY[k]] ? cardSrc : null) : src(this.areaMedia(k));
      if (x && (x.v || x.i)) want[k] = x;
    }
    const ks = Object.keys(want), span = all && !!cardSrc && ks.length > 0;
    // one picture on the whole screen: the picture box is as big as the window and shifted, so each place shows its own part
    const place = (inner, host) => {
      if (span) {
        const r = host.getBoundingClientRect();
        inner.style.inset = "auto"; inner.style.left = (-(r.left + blur2)) + "px"; inner.style.top = (-(r.top + blur2)) + "px";
        inner.style.width = (window.innerWidth + 2 * blur2) + "px"; inner.style.height = (window.innerHeight + 2 * blur2) + "px";
      } else for (const q of ["left", "top", "width", "height", "inset"]) inner.style[q] = "";
    };
    if (card) place(card.querySelector(".mp-bg"), card);
    if (!ks.length) { if (this._abCss || document.querySelector("[data-mpa]")) this.areaClear(); return; }
    const X = ":not(#mp-header):not(.mp-abg)", SEL = k => `[data-mpa="${k}"]>*${X}`;
    // Discord paints its surfaces with these variables: made transparent on the place itself, so every inner layer follows
    const VARS = {
      srv: ["--background-tertiary", "--background-base-lowest", "--bg-overlay-app-frame", "--bg-app-frame", "--app-frame-background"],
      chan: ["--background-secondary", "--background-secondary-alt", "--background-base-low", "--background-base-lower", "--bg-overlay-1", "--bg-overlay-2"],
      list: ["--background-secondary", "--background-secondary-alt", "--background-base-low", "--background-base-lower", "--bg-overlay-1", "--bg-overlay-2"],
      chat: ["--background-primary", "--chat-background", "--chat-background-default", "--bg-overlay-3"]
    };
    const parts = [];
    for (const k of ks) {
      const l1 = SEL(k);
      parts.push(`[data-mpa="${k}"]`, l1, l1 + ">*", `[data-mpa="${k}"] [class*="scroller"]:not(#mp-header *)`);
      if (k === "list") parts.push(`[data-mpa="list"] [class*="members_"]:not(#mp-header *)`);
      if (k === "chat") parts.push(`[data-mpa="chat"] [class*="messagesWrapper"]`);
      if (k === "srv") parts.push(`[data-mpa="srv"] [class*="tree"]`);
    }
    const css = "html [data-mpa]{isolation:isolate}\nhtml [data-mpa][data-mps]{position:relative}\n" +
      parts.map(x => "html " + x).join(",") + "{background:transparent!important;background-color:transparent!important}\n" +
      ks.map(k => `html [data-mpa="${k}"]{${VARS[k].map(v => v + ":transparent").join(";")}}`).join("\n") +
      (want.list ? '\nhtml [data-mpa="list"] [class*="member_"]:not(#mp-header *),html [data-mpa="list"] [class*="member_"] [class*="layout_"],html [data-mpa="list"] [class*="member_"] [class*="content_"],html [data-mpa="list"] [class*="member_"]>div{background-color:transparent!important}' : "") +
      '\nhtml [data-mpa="chat"] [class*="channelTextArea"]{background:var(--mp-input,rgba(0,0,0,.45))!important}';
    if (css !== this._abCss) { this._abCss = css; this.api.DOM.removeStyle("Pluginium-areabg"); this.api.DOM.addStyle("Pluginium-areabg", css); }
    const els = this.areaEls(), keep = new Set();
    const cardBg = card ? card.querySelector(".mp-bg").style.backgroundImage : "";
    for (const k of ks) {
      const el = els[k], x = want[k]; if (!el) continue;
      keep.add(el);
      if (el.dataset.mpa !== k) { el.dataset.mpa = k; if (getComputedStyle(el).position === "static") el.dataset.mps = "1"; else delete el.dataset.mps; }
      let ov = el.querySelector(":scope > .mp-abg");
      if (!ov) {
        ov = document.createElement("div"); ov.className = "mp-abg";
        ov.innerHTML = '<div class="mp-abi"><video muted loop playsinline disablepictureinpicture style="display:none"></video></div><div class="mp-abd"></div>';
        el.insertBefore(ov, el.firstChild);
      }
      const inner = ov.firstChild, mv = inner.firstChild;
      inner.style.backgroundImage = x.v ? "none" : (all && cardBg && cardBg !== "none" ? cardBg : `url("${x.i.replace(/"/g, "%22")}")`);
      ov.lastChild.style.opacity = String((Number(st.bgDim) || 0) / 100);
      if (x.v) {
        mv.style.display = "";
        if (all) {
          const m = this.appMaster(card, x.v);
          this._mpidN = this._mpidN || 0; if (!m._mpid) m._mpid = ++this._mpidN;
          const key = "m" + m._mpid + "|" + m.getAttribute("src");
          if (mv._k !== key) { mv._k = key; mv.removeAttribute("src"); try { mv.srcObject = m.captureStream ? m.captureStream() : null; } catch (e) { mv.srcObject = null; } }
          if (mv.paused) mv.play().catch(() => {});
        } else {
          if (mv._k !== x.v) { mv._k = x.v; mv.srcObject = null; mv.src = x.v; }
          if (this.ecoOn() || document.hidden) { if (!mv.paused) mv.pause(); } else if (mv.paused) mv.play().catch(() => {});
        }
      } else if (mv._k) { mv._k = ""; mv.srcObject = null; mv.removeAttribute("src"); mv.style.display = "none"; }
      place(inner, el);
    }
    if (this._fbVid && !(all && ks.some(k => want[k].v))) { try { this._fbVid.pause(); this._fbVid.remove(); } catch (e) {} this._fbVid = null; }
    document.querySelectorAll("[data-mpa]").forEach(n => { if (!keep.has(n)) { n.querySelectorAll(":scope > .mp-abg").forEach(o => o.remove()); delete n.dataset.mpa; delete n.dataset.mps; } });
  }

  // ==========================================================================
  // 8. STARTUP SOUND
  // ==========================================================================

  ssMime(path) {
    const e = ((String(path).split(/[?#]/)[0].match(/\.([a-z0-9]+)$/i) || [])[1] || "").toLowerCase();
    const m = { mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", m4a: "audio/mp4", m4b: "audio/mp4", mp4: "audio/mp4", aac: "audio/aac", flac: "audio/flac", weba: "audio/webm", webm: "audio/webm" };
    return m[e] || "";
  }

  ssNote(msg, type) {
    this._ssMsg = msg ? { text: msg, type: type || "error" } : null;
    if (msg) { try { this.api.UI.showToast("Pluginium: " + msg, { type: type || "error" }); } catch (e) { console.warn("[Pluginium]", msg); } }
    this.ssStatusRefresh();
  }

  ssStatusRefresh() {
    const n = this._ssStatus;
    if (!n || !n.isConnected) return;
    if (this._ssMsg) { n.textContent = this._ssMsg.text; n.style.color = this._ssMsg.type === "success" ? "#2ea043" : "#ff6b6b"; n.style.fontWeight = "700"; return; }
    n.style.color = ""; n.style.fontWeight = "";
    const pth = this.settings.startSoundPath;
    const name = pth ? String(pth).split(/[\\/]/).pop() : "";
    n.textContent = !pth ? "" : (this._ss && !this._ss.paused ? "Playing: " : "Sound: ") + name;
  }

  ssStop() {
    if (this._ss) { try { this._ss.pause(); this._ss.removeAttribute("src"); this._ss.load(); } catch (e) {} this._ss = null; }
    if (this._ssUrl) { try { URL.revokeObjectURL(this._ssUrl); } catch (e) {} this._ssUrl = ""; }
    if (this._ssGest) { try { document.removeEventListener("pointerdown", this._ssGest, true); } catch (e) {} this._ssGest = null; }
  }

  // read the file into memory (never stored in the plugin), check that Discord can decode it
  async ssRead(path) {
    const mime = this.ssMime(path);
    if (!mime) throw new Error("Unsupported sound type (use MP3, WAV, OGG, M4A / MP4 audio, AAC, FLAC or WebM)");
    const fs = require("fs");
    const call = (fn, ...a) => new Promise((res, rej) => { try { fn.call(fs, ...a, (e, r) => (e ? rej(e) : res(r))); } catch (e) { rej(e); } });
    let st;
    try { st = await call(fs.stat, path); } catch (e) { throw new Error("Cannot open the sound file - check the path (" + (e && e.code ? e.code : "error") + ")"); }
    if (!st.isFile()) throw new Error("That path is not a file");
    if (st.size > 50 * 1024 * 1024) throw new Error("Sound file is too big (over 50 MB)");
    const got = await this.mediaBytes(fs, path, st.size, call);
    const url = URL.createObjectURL(new Blob([got.buf], { type: mime }));
    const r = await new Promise(res => {
      const a = new Audio();
      let done = false;
      const fin = v => { if (done) return; done = true; clearTimeout(to); try { a.removeAttribute("src"); a.load(); } catch (e) {} res(v); };
      const to = setTimeout(() => fin({ err: "timeout" }), 8000);
      a.preload = "metadata";
      a.onloadedmetadata = () => fin({ dur: a.duration });
      a.onerror = () => fin({ err: a.error ? "code " + a.error.code + (a.error.message ? ": " + a.error.message : "") : "unknown" });
      a.src = url;
    });
    if (r.err) { URL.revokeObjectURL(url); throw new Error("Discord cannot play this sound (" + r.err + "). Use MP3, WAV, OGG, M4A / AAC, FLAC or WebM audio"); }
    return { url, dur: r.dur };
  }

  async ssPlay(path) {
    this.ssStop();
    const { url } = await this.ssRead(path);
    const a = new Audio(url);
    a.volume = Math.min(1, Math.max(0, (this.settings.startSoundVol || 0) / 100));
    a.onended = () => { this.ssStatusRefresh(); };
    this._ss = a; this._ssUrl = url;
    try { await a.play(); }
    catch (e) {
      // sound autoplay refused: play at the first click inside Discord instead
      this._ssGest = () => { document.removeEventListener("pointerdown", this._ssGest, true); this._ssGest = null; a.play().catch(() => {}); this.ssStatusRefresh(); };
      document.addEventListener("pointerdown", this._ssGest, true);
    }
    this.ssStatusRefresh();
  }

  async ssSetPath(raw) {
    const path = String(raw || "").trim().replace(/^["']+|["']+$/g, "");
    if (!path) { this.ssStop(); this.settings.startSoundPath = ""; this.store.save("settings", this.saveObj()); this.ssNote(null); return true; }
    try {
      const { url } = await this.ssRead(path);
      URL.revokeObjectURL(url);
      this.settings.startSoundPath = path;
      this.store.save("settings", this.saveObj());
      this.ssNote("Sound saved", "success");
      return true;
    } catch (err) {
      this.ssNote(err && err.message ? err.message : "could not load the sound");
      return false;
    }
  }

  startSoundSection() {
    const h = (t, props, ...k) => this.h(t, props, ...k);
    const status = h("span", { className: "mp-msg" });
    this._ssStatus = status; this._ssMsg = null;
    const path = h("input", { type: "text", placeholder: "File path", spellcheck: false, value: this.settings.startSoundPath || "",
      style: "flex:1 1 120px;width:auto;min-width:0;font-family:inherit",
      onchange: async e => { const ok = await this.ssSetPath(e.target.value); if (!ok) e.target.value = this.settings.startSoundPath || ""; this.ssStatusRefresh(); } });
    const btn = (text, fn, alt) => h("button", { className: "mp-btn" + (alt ? " alt" : ""), type: "button", textContent: text, onclick: fn });
    this.ssStatusRefresh();
    return this.sec("Startup sound",
      h("div", { className: "mp-row", style: "flex-wrap:nowrap" }, path,
        btn("Choose...", () => {
          const inp = this.uDoc().createElement("input"); inp.type = "file"; inp.accept = "audio/*,.mp3,.wav,.ogg,.opus,.m4a,.aac,.flac,.mp4,.webm";
          inp.addEventListener("change", async () => {
            const f = inp.files && inp.files[0]; if (!f) return;
            const pth = this.mediaPathOf(f);
            if (!pth) { this.ssNote("Could not get the file path - paste it in the box instead"); return; }
            if (await this.ssSetPath(pth)) path.value = pth;
            this.ssStatusRefresh();
          });
          inp.click();
        }),
        btn("Play", async () => {
          if (!this.settings.startSoundPath) { this.ssNote("Choose a sound first"); return; }
          this._ssMsg = null;
          try { await this.ssPlay(this.settings.startSoundPath); } catch (e) { this.ssNote(e && e.message ? e.message : "could not play the sound"); }
        }, true),
        btn("Stop", () => { this.ssStop(); this.ssStatusRefresh(); }, true),
        btn("Remove", async () => { await this.ssSetPath(""); path.value = ""; this.ssStatusRefresh(); }, true)),
      status,
      this.toggle("Play on start", "startSoundOn"),
      this.rangeControl("Volume", "startSoundVol", 0, 100, 1, () => { if (this._ss) this._ss.volume = Math.min(1, Math.max(0, this.settings.startSoundVol / 100)); }, "%"));
  }

  // ==========================================================================
  // 9. PICTURES: your own pictures as frames and counter icons (chosen with the pencil)
  // settings.pics: "card", a group id ("clock", "me"...) a counter's icon ("total/memIco") or the radio ("tower") = { f: file, t: thickness, c: color or "" }.
  // Files: Pluginium/Frames and Pluginium/Icons. A frame's corners keep their shape, its sides stretch; no size on the card ever changes.
  // ==========================================================================

  // the calls of Discord's fs as promises
  fsCall(fn, ...a) { const fs = require("fs"); return new Promise((res, rej) => { try { fn.call(fs, ...a, (e, r) => (e ? rej(e) : res(r))); } catch (e) { rej(e); } }); }

  picKeys() { return ["card", "icon", "name", "chan", "me", "clock", "total", "online", "offline", "total/memIco", "online/onIco", "offline/offIco", "tower"]; }

  picLoad(saved) {
    const o = {}, src = saved.pics && typeof saved.pics === "object" ? saved.pics : {};
    for (const k of this.picKeys()) { const p = src[k]; if (p && typeof p.f === "string" && this.picName(p.f)) o[k] = { f: p.f, t: Math.min(40, Math.max(4, Math.round(Number(p.t)) || 10)), c: /^#[0-9a-f]{6}$/i.test(p.c || "") ? p.c : "" }; }
    return o;
  }

  picName(n) { return /^[^\\/:*?"<>|]+\.(png|webp)$/i.test(n); }

  picDir(k) { return k.includes("/") || k === "tower" ? "Icons" : "Frames"; }

  picPath(dir, n) { const path = require("path"); return n ? path.join(this.ppRoot(), dir, n) : path.join(this.ppRoot(), dir); }

  // where a picture would go now; "" = nothing here takes one (texts, the monitor)
  picKey() {
    const S = this._ed.sel; if (this._view === "monitor") return ""; if (!S) return "card";
    const k = S.p && !S.p.pct ? S.g.id + "/" + S.p.key : S.g.id; return this.picKeys().includes(k) ? k : "";
  }

  async picFiles(dir) {
    try { return (await this.fsCall(require("fs").readdir, this.picPath(dir))).filter(n => this.picName(n)).sort((a, b) => a.localeCompare(b)).slice(0, 80); } catch (e) { return []; }
  }

  // a picture ready to draw (its clear margin cut off, at most 400px), or null while it loads / when it cannot be opened
  picGet(dir, n) {
    const id = dir + "/" + n, have = this._pics.get(id); if (have) return have.url ? have : null;
    const g = { url: "", tints: new Map() }; this._pics.set(id, g);
    (async () => {
      const fs = require("fs"), file = this.picPath(dir, n), st = await this.fsCall(fs.stat, file), got = await this.mediaBytes(fs, file, st.size, (fn, ...a) => this.fsCall(fn, ...a));
      const src = URL.createObjectURL(new Blob([got.buf], { type: /\.webp$/i.test(n) ? "image/webp" : "image/png" })), im = new Image();
      try {
        await new Promise((res, rej) => { im.onload = res; im.onerror = () => rej(new Error("not a picture")); im.src = src; });
        const draw = (sx, sy, sw, sh, max) => { const s = Math.min(1, max / Math.max(sw, sh)), cv = document.createElement("canvas"); cv.width = Math.max(1, Math.round(sw * s)); cv.height = Math.max(1, Math.round(sh * s)); cv.getContext("2d", { willReadFrequently: true }).drawImage(im, sx, sy, sw, sh, 0, 0, cv.width, cv.height); return cv; };
        const W = im.naturalWidth, H = im.naturalHeight, a = draw(0, 0, W, H, 400), d = a.getContext("2d").getImageData(0, 0, a.width, a.height).data;
        let x0 = a.width, y0 = a.height, x1 = -1, y1 = -1;
        for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) if (d[(y * a.width + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        if (x1 < 0) throw new Error("empty picture");
        const k = W / a.width, q = H / a.height; g.cv = draw(x0 * k, y0 * q, (x1 - x0 + 1) * k, (y1 - y0 + 1) * q, 400);
        g.cut = Math.max(1, Math.round(Math.min(g.cv.width, g.cv.height) / 4)); g.url = g.cv.toDataURL("image/png");
      } finally { URL.revokeObjectURL(src); }
    })().then(() => { if (this._pics.get(id) === g) this.updateHeader(); }).catch(e => { g.bad = true; console.warn("[Pluginium] picture", id, e && e.message); });
    return null;
  }

  // the picture in one color; its light and shade stay
  picTint(g, c) {
    if (!c) return g.url; const have = g.tints.get(c); if (have) return have;
    const cv = document.createElement("canvas"), w = cv.width = g.cv.width, h = cv.height = g.cv.height, x = cv.getContext("2d", { willReadFrequently: true }); x.drawImage(g.cv, 0, 0);
    const im = x.getImageData(0, 0, w, h), a = im.data, rgb = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), lum = i => 0.3 * a[i] + 0.59 * a[i + 1] + 0.11 * a[i + 2]; let top = 1;
    for (let i = 0; i < a.length; i += 4) if (a[i + 3] > 200) top = Math.max(top, lum(i));
    for (let i = 0; i < a.length; i += 4) { const l = Math.min(1, lum(i) / top * 1.15); for (let j = 0; j < 3; j++) a[i + j] = rgb[j] * l; }
    x.putImageData(im, 0, 0); const url = cv.toDataURL("image/png");
    if (g.tints.size > 11) g.tints.delete(g.tints.keys().next().value); // dragging in the color window makes many
    g.tints.set(c, url); return url;
  }

  // draws the chosen pictures over the frames; a missing or bad file = the normal frame
  picApply(el) {
    const P = this.settings.pics, get = k => (P[k] ? this.picGet(this.picDir(k), P[k].f) : null);
    const frame = (n, k) => {
      if (!n) return; const g = get(k); let f = [...n.children].find(c => c.classList.contains("mp-pf"));
      n.classList.toggle("mp-pic", !!g); if (!g) { if (f) { f.remove(); n.style.removeProperty("--mp-pt"); } return; }
      if (!f) { f = this.h("div", { className: "mp-pf" }); if (n === el) n.insertBefore(f, n.querySelector(".mp-body")); else n.append(f); }
      const t = Math.min(P[k].t, Math.floor(Math.min(n.offsetWidth, n.offsetHeight) * 0.45)), url = this.picTint(g, P[k].c);
      if (f._u === url && f._t === t) return; f._u = url; f._t = t;
      f.style.border = t + "px solid transparent"; f.style.borderImage = 'url("' + url + '") ' + g.cut + " / " + t + "px stretch"; n.style.setProperty("--mp-pt", t + "px");
    };
    const icon = (n, k) => {
      if (!n) return; const g = get(k), url = g ? this.picTint(g, P[k].c) : ""; n.classList.toggle("mp-ipic", !!g);
      if ((n._u || "") !== url) { n._u = url; if (url) n.style.setProperty("--mp-ip", 'url("' + url + '")'); else n.style.removeProperty("--mp-ip"); }
    };
    frame(el, "card");
    for (const gr of this.cardGroups()) {
      (gr.id === "tower" ? icon : frame)(el.querySelector(gr.sel), gr.id);
      for (const d of gr.in) if (this.picKeys().includes(gr.id + "/" + d.key)) icon(el.querySelector(d.sel), gr.id + "/" + d.key);
    }
  }

  // file = "" : back to the normal look
  picSet(k, file) {
    const P = this.settings.pics, old = P[k]; this.edPush();
    if (file) P[k] = { f: file, t: old ? old.t : 10, c: old ? old.c : "" }; else delete P[k];
    this.updateHeader();
  }

  picPick(k) {
    const E = this._ed, dir = this.picDir(k), inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/png,image/webp,.png,.webp";
    inp.addEventListener("change", async () => {
      const f = inp.files && inp.files[0]; if (!f) return;
      try { const n = await this.picAdd(dir, f.name, Buffer.from(await f.arrayBuffer())); if (this._ed !== E) return; E.files[dir] = await this.picFiles(dir); if (this._ed === E) this.picSet(k, n); }
      catch (e) { this.api.UI.showToast("Pluginium: " + (e && e.message ? e.message : "could not add the picture"), { type: "error" }); }
    });
    inp.click();
  }

  // copies a picture into the folder; another picture with the same name is never replaced: the new one gets a number
  async picAdd(dir, name, buf) {
    const fs = require("fs"); name = String(name).replace(/[\\/:*?"<>|]/g, "_");
    if (!this.picName(name)) throw new Error("Use a PNG or WebP picture");
    if (buf.length > 25 * 1024 * 1024) throw new Error("The picture is too big (over 25 MB)");
    const u = URL.createObjectURL(new Blob([buf])), im = new Image(), ok = await new Promise(r => { im.onload = () => r(true); im.onerror = () => r(false); im.src = u; }); URL.revokeObjectURL(u);
    if (!ok) throw new Error("Discord cannot open this picture");
    await this.fsCall(fs.mkdir, this.picPath(dir), { recursive: true }).catch(e => { if (!e || e.code !== "EEXIST") throw e; });
    const all = new Set((await this.fsCall(fs.readdir, this.picPath(dir))).map(x => x.toLowerCase())), dot = name.lastIndexOf("."); let n = name;
    for (let i = 2; ; i++) {
      if (!all.has(n.toLowerCase())) break;
      if (Buffer.compare((await this.mediaBytes(fs, this.picPath(dir, n), (await this.fsCall(fs.stat, this.picPath(dir, n))).size, (fn, ...a) => this.fsCall(fn, ...a))).buf, buf) === 0) return n;
      n = name.slice(0, dot) + " " + i + name.slice(dot);
    }
    await this.fsCall(fs.writeFile, this.picPath(dir, n), buf); this._pics.delete(dir + "/" + n);
    return n;
  }

  async picDelete(dir, n) {
    const E = this._ed;
    try { await this.fsCall(require("fs").unlink, this.picPath(dir, n)); } catch (e) { if ((await this.picFiles(dir)).includes(n)) { this.api.UI.showToast("Pluginium: could not delete the picture", { type: "error" }); return; } }
    this._pics.delete(dir + "/" + n); const P = this.settings.pics; for (const k in P) if (P[k].f === n && this.picDir(k) === dir) delete P[k];
    if (E && this._ed === E) E.files[dir] = await this.picFiles(dir);
    this.updateHeader();
  }

  // ==========================================================================
  // 11. BUTTONS BUBBLE (dock), RADIO and AZKAR
  // ==========================================================================

  zkDefault() { return ["سبحان الله", "الحمد لله", "أستغفر الله", "الله أكبر", "لا حول ولا قوة إلا بالله العلي العظيم", "اللهم صلِّ على سيدنا محمد"]; }

  zkReset() {
    clearInterval(this._zkTimer); this._zkTimer = 0;
    if (this.settings.zkOn && this.settings.zkList.length) this._zkTimer = setInterval(() => this.zkNext(), (Number(this.settings.zkEvery) || 300) * 1000);
  }

  zkNext() {
    const list = this.settings.zkList.filter(x => x && x.trim());
    if (!list.length) return;
    this._zkI = (this._zkI || 0) % list.length;
    this.zkDisplay(list[this._zkI++]);
  }

  // mode: "center" | "bubble" | undefined (automatic: center when Discord is the active window, bubble near the clock otherwise)
  zkDisplay(text, mode) {
    const active = document.hasFocus() && !document.hidden;
    if (mode === "bubble" || (!mode && !active && this.settings.zkBubble)) return this.zkBubble(text);
    if (mode === "center" || active) this.zkCenter(text);
  }

  zkCenter(text) {
    const old = document.getElementById("mp-zk"); if (old) old.remove();
    clearTimeout(this._zkHide);
    const d = document.createElement("div"); d.id = "mp-zk"; d.textContent = text; d.dir = "rtl";
    d.style.cssText = "position:fixed;left:50%;top:50%;transform:translate(-50%,-46%) scale(.94);max-width:86vw;z-index:2147482000;pointer-events:none;text-align:center;line-height:1.45;font-weight:700;opacity:0;transition:opacity .7s ease,transform .7s ease;font-family:'Amiri','Noto Naskh Arabic','Segoe UI',Tahoma,serif;font-size:" + this.settings.zkSize + "px;color:" + this.settings.zkColor + ";text-shadow:0 2px 14px rgba(0,0,0,.9),0 0 3px rgba(0,0,0,.9),0 0 30px rgba(0,0,0,.6)";
    document.body.append(d); void d.offsetWidth;
    d.style.opacity = "1"; d.style.transform = "translate(-50%,-50%) scale(1)";
    this._zkHide = setTimeout(() => { d.style.opacity = "0"; d.style.transform = "translate(-50%,-54%) scale(1.03)"; setTimeout(() => d.remove(), 900); }, (Number(this.settings.zkShow) || 8) * 1000);
  }

  zkBubble(text) {
    try {
      if (typeof Notification === "undefined") return false;
      const go = () => { const n = new Notification("\u0630\u0643\u0631", { body: text, dir: "rtl", lang: "ar", silent: true, tag: "pluginium-zikr" }); setTimeout(() => { try { n.close(); } catch (e) {} }, Math.max(4, Number(this.settings.zkShow) || 8) * 1000); };
      if (Notification.permission === "granted") go();
      else if (Notification.permission !== "denied") Notification.requestPermission().then(p => { if (p === "granted") go(); });
      return true;
    } catch (e) { return false; }
  }

  radioSetState(st) {
    this._radioSt = st;
    try { this.radioIconSync(); } catch (e) {}
    const t = { off: "Off", loading: "Connecting...", playing: "Playing", error: "Cannot connect, trying again..." }[st];
    const c = { off: "", loading: "#f5b942", playing: "#ffffff", error: "#ff5c5c" }[st];
    if (this._radioStatEl && this._radioStatEl.isConnected) { this._radioStatEl.textContent = t; this._radioStatEl.style.color = c; }
    if (this._radioBtnEl && this._radioBtnEl.isConnected) this._radioBtnEl.textContent = this.settings.radioOn ? "Stop the radio" : "Play the radio";
  }

  // kind "dk" = buttons bubble, "sd" = side bubble. The place is kept as an offset (dkX/dkY, sdX/sdY) from the preset spot, so it follows the card.
  bubbleDragBind(d, kind) {
    const kx = kind + "X", ky = kind + "Y";
    // a drag must not press the button under the mouse when it ends
    d.addEventListener("click", e => { if (this._bdNoClick && Date.now() < this._bdNoClick) { e.stopPropagation(); e.preventDefault(); } }, true);
    d.addEventListener("pointerdown", e => {
      try {
        if (e.button !== 0 || this.settings.bubbleLock || this._bdrag) return;
        const sx = e.clientX, sy = e.clientY;
        const x0 = parseFloat(d.style.left), y0 = parseFloat(d.style.top);
        if (!isFinite(x0) || !isFinite(y0)) return;
        const bx = Number.isFinite(d._bx) ? d._bx : x0 - (Number(this.settings[kx]) || 0);
        const by = Number.isFinite(d._by) ? d._by : y0 - (Number(this.settings[ky]) || 0);
        let drag = false, prev = null;
        const move = ev => {
          const dx = ev.clientX - sx, dy = ev.clientY - sy;
          if (!drag) {
            if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
            drag = true; this._bdrag = kind;
            prev = [document.body.style.userSelect, document.body.style.cursor];
            document.body.style.userSelect = "none"; document.body.style.cursor = "grabbing";
          }
          const w = d.offsetWidth, h = d.offsetHeight;
          const nx = Math.min(Math.max(2, x0 + dx), Math.max(2, window.innerWidth - w - 2));
          const ny = Math.min(Math.max(2, y0 + dy), Math.max(2, window.innerHeight - h - 2));
          this.settings[kx] = Math.round(nx - bx); this.settings[ky] = Math.round(ny - by);
          d.style.left = Math.round(nx) + "px"; d.style.top = Math.round(ny) + "px";
        };
        const end = () => {
          document.removeEventListener("pointermove", move, true);
          document.removeEventListener("pointerup", end, true);
          document.removeEventListener("pointercancel", end, true);
          if (!drag) return;
          try { document.body.style.userSelect = prev[0]; document.body.style.cursor = prev[1]; } catch (err) { console.debug("[Pluginium] bubble drag", err); }
          this._bdrag = null; this._bdNoClick = Date.now() + 300;
          this.save();
          if (kind === "sd") this.sdDropAuto(); else this.dockDropAuto();
        };
        document.addEventListener("pointermove", move, true);
        document.addEventListener("pointerup", end, true);
        document.addEventListener("pointercancel", end, true);
      } catch (err) { console.debug("[Pluginium] bubble drag", err); }
    });
  }

  dockRemove() { clearTimeout(this._dockT); const d = document.getElementById("mp-dock"); if (d) d.remove(); }

  dockBuild() {
    const gear = this.h("button", { type: "button", className: "dk-gear", title: "Pluginium settings", onclick: e => { e.stopPropagation(); if (document.getElementById("mp-pick")) return this.modPickClose(); this.settings.gearOpens !== "settings" && [...this.mods.values()].some(m => m.button && m.button.open) ? this.dkGearPick(gear) : this.openDialog(); } });
    gear.innerHTML = this.gearSvg();
    const mute = this.h("button", { type: "button", className: "dk-mute", title: "Mute / unmute the video", style: "display:none", onclick: e => { e.stopPropagation(); this.mediaToggleMute(); } });
    const radio = this.h("button", { type: "button", className: "dk-radio", title: "Quran radio", onclick: e => { e.stopPropagation(); this.radioToggle(); } });
    const mon = this.h("button", { type: "button", className: "dk-mon", title: "System monitor", style: "display:none", onclick: e => { e.stopPropagation(); this.setView(this._view === "monitor" ? "card" : "monitor"); } });
    const pen = this.h("button", { type: "button", className: "dk-pen", title: "Edit mode", onclick: e => { e.stopPropagation(); this.edToggle(); } });
    pen.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.500 19z"/><path d="M14.500 6l3.500 3.500"/></svg>';
    const d = this.h("div", { id: "mp-dock" }, gear, pen, mon, mute, radio);
    d.addEventListener("mouseenter", () => this.dockShow());
    d.addEventListener("mouseleave", () => this.dockLater());
    this.bubbleDragBind(d, "dk");
    return d;
  }

  // which buttons are on the capsule (the picture is made again for 4 / 3 / 2 plates; "p" = one round plate while only the radio is on screen) and where each button sits
  dockArtApply(d) {
    try {
      d = d || document.getElementById("mp-dock"); if (!d) return;
      const hdr = document.getElementById("mp-header");
      const has = { radio: ["both", "out"].includes(this.settings.radioWhere), mute: !!(hdr && hdr.dataset.vid), pen: true, gear: true, mon: this.settings.monMode === "both" };
      // where the other buttons come out of the radio: worked out from where the bubble sits (at the start and again each time you drop it)
      if (!this.settings.dkAutoDir) this.settings.dkAutoDir = this.dockAutoDir(null, d);
      const dir = this.settings.dkAutoDir;
      const vert = dir === "d" || dir === "u", radioFirst = dir === "r" || dir === "d"; // d / u = the bubble stands up
      const order = radioFirst ? ["radio", "mon", "mute", "pen", "gear"] : ["gear", "pen", "mute", "mon", "radio"];
      const vis = order.filter(n => has[n]);
      const ri = vis.indexOf("radio");
      // collapsed = the radio is on and the mouse is away: only the radio plate shows, the other buttons wait under it
      const collapsed = ri >= 0 && d.classList.contains("live") && !d.classList.contains("on");
      const k = vis.length < 2 ? "p" : String(vis.length);
      const X = { "2": [26.58, 74.29], "3": [17.36, 49.97, 83.22], "4": [13.15, 37.86, 62.57, 87.28], "5": [10.55, 30.43, 50.17, 69.98, 89.79] };
      if (d.dataset.k !== k) d.dataset.k = k;
      const rc = k === "p" ? 50 : X[k][Math.max(0, ri)];
      d.dataset.dir = dir; d.classList.toggle("vert", vert);
      d.classList.toggle("dk-col", collapsed);
      d.style.setProperty("--dk-rc", String(rc));
      order.forEach(n => {
        const b = d.querySelector(".dk-" + n); if (!b) return;
        const i = vis.indexOf(n);
        b.classList.toggle("dk-off", i < 0);
        const sq = true;
        b.style.order = sq ? String(i) : "";
        if (sq) { b.style.left = ""; b.style.top = ""; return; }
        if (i >= 0) {
          const v = (k === "p" ? 50 : (collapsed ? rc : X[k][i])) + "%";
          if (vert) { b.style.top = v; b.style.left = ""; } else { b.style.left = v; b.style.top = ""; }
        }
      });
    } catch (e) { console.debug("[Pluginium] buttons bubble", e); }
  }

  // the buttons bubble also shows when the mouse comes near it (like the alert bubble)
  // direction of the buttons bubble: wide or tall (the Layout choice, or by where it sits), and the icons come out toward the middle of the card.
  // pt = where the radio plate (or the bubble) is now; without it, the spot of the corner chosen when the bubble was switched on
  dockAutoDir(pt, d) {
    const hdr = document.getElementById("mp-header"); if (!hdr) return "l";
    const r = hdr.getBoundingClientRect(), dk = parseFloat(d && d.style.getPropertyValue("--dk-h")) || 30;
    if (!pt) {
      const m = String(this.settings.btnDock || "br"), inside = m.startsWith("i-"), p = inside ? m.slice(2) : m;
      const left = p.endsWith("l"), top = p[0] === "t";
      pt = { x: left ? r.left + 4 + dk / 2 : r.right - 4 - dk / 2, y: inside ? (top ? r.top + 4 + dk / 2 : r.bottom - 4 - dk / 2) : (top ? r.top - 3 - dk / 2 : r.bottom + 3 + dk / 2) };
    }
    const lay = this.settings.bubLay, shape = lay === "v" || lay === "h" ? lay : this.bubbleShapeAt(pt, dk);
    // along the card edge (wide above or below it, tall beside it) the icons come out toward the middle of the card; sticking out of it (wide beside it, tall above or below it) they come out away from the card
    const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
    if (shape === "h") return pt.x < r.left ? "l" : pt.x > r.right ? "r" : (pt.x < cx ? "r" : "l");
    return pt.y < r.top ? "u" : pt.y > r.bottom ? "d" : (pt.y < cy ? "d" : "u");
  }

  // where the radio plate is on screen now (the bubble's own middle when the radio is not on it)
  dockRefPoint(d) {
    const x = parseFloat(d.style.left), y = parseFloat(d.style.top), w = d.offsetWidth, h = d.offsetHeight;
    if (!isFinite(x) || !isFinite(y) || !w || !h) return null;
    const rb = d.querySelector(".dk-radio");
    if (rb && rb.style.display !== "none" && !rb.classList.contains("dk-off")) {
      const vert = d.classList.contains("vert"), pc = parseFloat(vert ? rb.style.top : rb.style.left);
      if (isFinite(pc)) return vert ? { x: x + w * 0.505, y: y + h * pc / 100 } : { x: x + w * pc / 100, y: y + h * 0.505 };
    }
    return { x: x + w / 2, y: y + h / 2 };
  }

  // after a drag: work the automatic direction out again from where the bubble was dropped, and keep the radio plate exactly where it is
  dockDropAuto() {
    try {
      const d = document.getElementById("mp-dock");
      if (d && !this.dockHidden()) {
        const before = this.dockRefPoint(d), nd = before && this.dockAutoDir(before, d);
        if (nd && nd !== this.settings.dkAutoDir) {
          this.settings.dkAutoDir = nd;
          this.dockArtApply(d); this.dockPlace();
          const after = this.dockRefPoint(d);
          if (after) {
            this.settings.dkX = Math.round((Number(this.settings.dkX) || 0) + before.x - after.x);
            this.settings.dkY = Math.round((Number(this.settings.dkY) || 0) + before.y - after.y);
            this.dockPlace();
          }
          this.save();
        }
      }
    } catch (e) { console.debug("[Pluginium] buttons bubble", e); }
    this.dockShow();
  }

  dockNear(e) {
    const d = document.getElementById("mp-dock");
    if (!d || this.dockHidden() || (this.settings.btnDock || "card") === "card") return;
    let x, y, w, h;
    if (d.classList.contains("dk-col")) { const R = d.querySelector(".dk-radio").getBoundingClientRect(); x = R.left; y = R.top; w = R.width; h = R.height; } // collapsed: only the radio plate counts
    else { x = parseFloat(d.style.left); y = parseFloat(d.style.top); w = d.offsetWidth; h = d.offsetHeight; } // where the bubble is placed (a hidden bubble is slid away, so its box is not used)
    if (!isFinite(x) || !isFinite(y)) return;
    const p = this.bubShadowOn() ? 2 : 24;
    const near = e.clientX >= x - p && e.clientX <= x + w + p && e.clientY >= y - p && e.clientY <= y + h + p;
    if (near === !!this._dkNear) return;
    this._dkNear = near;
    if (near) this.dockShow();
    else { const hd = document.getElementById("mp-header"); if (this.bubShadowOn() || !(hd && hd.matches(":hover"))) this.dockLater(); }
  }

  dockSync(el) {
    try {
      el = el || document.getElementById("mp-header");
      if (!el) { this.dockRemove(); return; }
      const mode = this.settings.btnDock || "card";
      el.dataset.dock = mode;
      if (mode === "card") { this.dockRemove(); return; }
      let d = document.getElementById("mp-dock");
      if (!d) { d = this.dockBuild(); document.body.append(d); }
      d.dataset.pos = mode; d.dataset.side = mode.endsWith("l") ? "l" : "r";
      const sq = true;
      d.classList.remove("d3"); d.classList.toggle("sq", sq); d.classList.toggle("rd", this.settings.bubShape === "round");
      d.querySelector(".dk-gear").style.display = "";
      const mb = d.querySelector(".dk-mute"), cm = el.querySelector(".mp-mute");
      mb.style.display = el.dataset.vid ? "" : "none";
      if (cm && mb.textContent !== cm.textContent) mb.textContent = cm.textContent;
      if (this.dockHidden()) d.classList.remove("on");
      const mn = d.querySelector(".dk-mon");
      if (mn) { mn.style.display = this.settings.monMode === "both" ? "" : "none"; mn.dataset.v = this._view === "monitor" ? "monitor" : "card"; mn.title = this._view === "monitor" ? "Back to the card" : "System monitor"; }
      mb.classList.toggle("muted", !!(this._mMuted || this._mAutoMuted));
      // dkSize has no control any more: it only keeps the bubble on the place saved with it
      const z = this.sz(), dk = Math.min(30, Math.max(18, z.gearS));
      d.style.setProperty("--dk-h", Math.round(dk * 1.5 * (Number(this.settings.dkSize) || 100) / 100) + "px");
      d.style.setProperty("--dk-op", String(Math.min(100, Math.max(20, Number(this.settings.dkOpacity) || 100)) / 100));
      this.dockRadioSync();
      if (this._bubPin) this.dockShow();
    } catch (e) {}
  }

  // the radio button of the bubble: its state, and the bubble stays on screen (radio button only) while the radio is turned on
  dockRadioSync() {
    try {
      const d = document.getElementById("mp-dock"); if (!d) return;
      const b = d.querySelector(".dk-radio"), st = this._radioSt || "off", show = ["both", "out"].includes(this.settings.radioWhere);
      const sh = this.settings.radioShape || "tower";
      if (b._sh !== sh) { b._sh = sh; b.innerHTML = sh === "none" ? this.radioSvg() : this.towerSvg(sh); }
      b.dataset.shape = sh;
      b.style.display = show ? "" : "none"; b.dataset.st = st;
      b.title = { off: "Quran radio: off (click to play)", loading: "Quran radio: connecting... (click to stop)", playing: "Quran radio: playing (click to stop)", error: "Quran radio: cannot connect, trying again (click to stop)" }[st];
      const live = show && !!this.settings.radioOn && !this.dockHidden();
      d.classList.toggle("live", live);
      this.dockArtApply(d); this.dockPlace();
    } catch (e) {}
  }

  dockMode() { return this.settings.btnDock || "card"; }

  dockHidden() { return false; }

  dockPlace() {
    const hdr = document.getElementById("mp-header"), d = document.getElementById("mp-dock");
    if (!hdr || !d) return;
    const r = hdr.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight, m = this.dockMode();
    d.dataset.pos = m;
    const inside = m.startsWith("i-"), p = inside ? m.slice(2) : m; // p: two letters for inside (t|b + l|r), one word for outside
    const left = p.endsWith("l");
    const dir = d.dataset.dir || (left ? "r" : "l"), vert = dir === "d" || dir === "u", top = p[0] === "t";
    // the radio end stays on the same spot whatever the number of buttons; only the other end grows or shrinks (Lmax = the longest, with 4 plates)
    const dkh = parseFloat(d.style.getPropertyValue("--dk-h")) || (vert ? w : h), Lmax = dkh * 4.1109;
    let x, y;
    if (dir === "r") x = left ? r.left + 4 : r.right - 4 - Lmax;
    else if (dir === "l") x = left ? r.left + 4 + Lmax - w : r.right - w - 4;
    else x = left ? r.left + 4 : r.right - w - 4;
    if (!vert) y = inside ? (top ? r.top + 4 : r.bottom - h - 4) : (top ? r.top - h - 3 : r.bottom + 3);
    else if (inside) y = dir === "d" ? (top ? r.top + 4 : r.bottom - 4 - Lmax) : (top ? r.top + 4 + Lmax - h : r.bottom - h - 4);
    else y = dir === "d" ? (top ? r.top - 3 - Lmax : r.bottom + 3) : (top ? r.top - h - 3 : r.bottom + 3 + Lmax - h);
    d._bx = x; d._by = y; // the preset spot: a dragged place is kept as an offset from it
    x += Number(this.settings.dkX) || 0; y += Number(this.settings.dkY) || 0;
    x = Math.min(Math.max(2, x), Math.max(2, window.innerWidth - w - 2));
    y = Math.min(Math.max(2, y), Math.max(2, window.innerHeight - h - 2));
    d.style.left = Math.round(x) + "px"; d.style.top = Math.round(y) + "px";
    // which way it slides out: toward the side of the card it sits on (same rule as the alerts bubble; kept while it is being dragged)
    if (inside) delete d.dataset.out;
    else if (!this._bdrag || !d.dataset.out) {
      const dx = (x + w / 2) - (r.left + r.right) / 2, dy = (y + h / 2) - (r.top + r.bottom) / 2;
      const nx = dx / ((r.right - r.left) / 2 + w / 2), ny = dy / ((r.bottom - r.top) / 2 + h / 2);
      d.dataset.out = Math.abs(nx) >= Math.abs(ny) ? (dx < 0 ? "l" : "r") : (dy < 0 ? "u" : "d");
    }
    if (!inside) this.bubGap(d, x, y, r);
  }

  dockShow() {
    try {
      clearTimeout(this._dockT);
      const hdr = document.getElementById("mp-header"), d = document.getElementById("mp-dock");
      if (!hdr || !d || this.dockHidden() || (this.settings.btnDock || "card") === "card") return;
      d.classList.add("on"); this.dockArtApply(d); this.dockPlace(); this.bubShadowSync();
    } catch (e) {}
  }

  dockLater() {
    clearTimeout(this._dockT);
    if (this._bubPin || document.getElementById("mp-pick")) return; // pinned from General > Bubble & buttons > Look
    this._dockT = setTimeout(() => { if (this._bdrag) return; const d = document.getElementById("mp-dock"); if (d) { d.classList.remove("on"); this.dockArtApply(d); this.dockPlace(); this.bubShadowSync(); } }, 260);
  }

  // the four animated radio marks that can sit inside the card (the animated parts have class "an" and are always green)
  radioSvg() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="12" rx="2"/><path d="M7 8l10-5"/><circle cx="9" cy="14" r="2.5"/><path d="M15 12h3M15 16h3"/></svg>'; }

  towerSvg(sh) {
    const a = 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
    if (sh === "bars") return `<svg ${a}><rect class="an fl bar" x="3" y="4" width="3.4" height="16" rx="1.4"/><rect class="an fl bar" x="8.4" y="4" width="3.4" height="16" rx="1.4"/><rect class="an fl bar" x="13.8" y="4" width="3.4" height="16" rx="1.4"/><rect class="an fl bar" x="19.2" y="4" width="3.4" height="16" rx="1.4"/></svg>`;
    if (sh === "ripple") return `<svg ${a}><circle class="an rg rg1" cx="12" cy="12" r="4" stroke-width="1.8"/><circle class="an rg rg2" cx="12" cy="12" r="4" stroke-width="1.8"/><circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none"/></svg>`;
    if (sh === "wave") return `<svg ${a}><path class="an wv" stroke-width="2.4" d="M0 12q3-8 6 0t6 0 6 0 6 0 6 0 6 0 6 0 6 0"/></svg>`;
    return `<svg ${a}><path class="an w1" d="M8.2 5.4a5.2 5.2 0 0 0 0 7.2M15.8 5.4a5.2 5.2 0 0 1 0 7.2"/><path class="an w2" d="M5.3 2.6a9.2 9.2 0 0 0 0 12.8M18.7 2.6a9.2 9.2 0 0 1 0 12.8"/><circle cx="12" cy="9" r="1.5" fill="currentColor" stroke="none"/><path d="M12 10.8L8.4 21.5M12 10.8l3.6 10.7M9.7 17h4.6"/></svg>`;
  }

  meSync(el) {
    el = el || document.getElementById("mp-header"); const m = el && el.querySelector(".mp-me"); if (!m) return;
    m.style.display = this.settings.showMe === false ? "none" : "";
    try {
      const W = this.api.Webpack, u = W.getStore("UserStore").getCurrentUser(); if (!u) return;
      const st = W.getStore("PresenceStore").getStatus(u.id) || "online";
      const P = W.getStore("UserSettingsProtoStore"), cs = P && P.settings && P.settings.status && P.settings.status.customStatus;
      const txt = (cs && cs.text) || "", en = (cs && cs.emojiName) || "", ei = cs && cs.emojiId && cs.emojiId !== "0" ? cs.emojiId : "";
      const key = [u.id, u.avatar, st, txt, en, ei].join("|"); if (m._k === key) return; m._k = key;
      const col = { online: "#23a55a", idle: "#f0b232", dnd: "#f23f43" }[st] || "#80848e";
      m.style.setProperty("--c", col); m.style.backgroundImage = 'url("' + this.msAv(u, 1) + '")';
      m.title = ({ online: "Online", idle: "Idle", dnd: "Do Not Disturb", invisible: "Invisible", offline: "Invisible" }[st] || st) + (txt ? " - " + txt : "") + " (click to change)";
      const bd = '<svg class="bd" viewBox="0 0 10 10">' + ({ online: '<circle cx="5" cy="5" r="4.5" fill="#23a55a"/>', idle: '<mask id="mpm"><rect width="10" height="10" fill="#fff"/><circle cx="2.8" cy="2.8" r="3" fill="#000"/></mask><circle cx="5" cy="5" r="4.5" fill="#f0b232" mask="url(#mpm)"/>', dnd: '<circle cx="5" cy="5" r="4.5" fill="#f23f43"/><rect x="2.4" y="4.2" width="5.2" height="1.6" rx="0.8" fill="#fff"/>' }[st] || '<circle cx="5" cy="5" r="3.6" fill="none" stroke="#80848e" stroke-width="1.8"/>') + '</svg>';
      m.innerHTML = bd + (false ? '<span class="mt">' + (ei ? '<img src="https://cdn.discordapp.com/emojis/' + ei + '.png?size=32">' : this.msEsc(en)) + (txt ? "<span>" + this.msEsc(txt) + "</span>" : "") + "</span>" : "");
    } catch (e) {}
  }
  meUpd(fn) { try { const U = this.api.Webpack.getModules(x => x && typeof x.updateAsync === "function", { searchExports: true }).find(x => x.type === 1); if (U) U.updateAsync("status", fn, 0); } catch (e) {} }
  mePop(m) {
    const old = document.getElementById("mp-mepop"); if (old) { old.remove(); m.classList.remove("open"); return; }
    const r = m.getBoundingClientRect(), p = document.createElement("div"); p.id = "mp-mepop"; m.classList.add("open");
    p.style.cssText = "position:fixed;z-index:100000;left:" + Math.max(4, r.left) + "px;top:" + (r.bottom + 4) + "px;width:96px;box-sizing:border-box;padding:6px;background:#000;border-radius:6px;color:#fff;font:11px sans-serif";
    const ib = "background:rgba(0,0,0,.35);color:#fff;border:0;border-radius:4px;padding:2px 4px;font:11px sans-serif;outline:0;";
    p.innerHTML = '<div style="margin-bottom:4px">' + [["online", "Online", "#23a55a"], ["idle", "Idle", "#f0b232"], ["dnd", "Do Not Disturb", "#f23f43"], ["invisible", "Invisible", "#80848e"]].map(s => '<div data-s="' + s[0] + '" style="display:flex;align-items:center;gap:6px;cursor:pointer;padding:1px 0;color:' + s[2] + '">' + s[1] + '</div>').join("") + '</div>' +
      '<div style="display:flex;gap:3px"><span class="eb" style="' + ib + 'width:22px;text-align:center;cursor:pointer;flex:none">🙂</span><input class="t" maxlength="128" placeholder="Status" style="' + ib + 'flex:1;min-width:0"></div>' +
      '<div class="eg" style="display:none;margin-top:3px;max-width:84px;font-size:15px;line-height:1.5;background:rgba(0,0,0,.35);border-radius:4px;padding:2px">' + ["✕", "😀", "😂", "😍", "😎", "😴", "🤔", "😢", "😡", "👍", "🙏", "❤️", "🔥", "⭐", "🎮", "🎧", "📚", "💻", "🍕", "☕", "🌙", "🏠", "🚗", "✈️"].map(x => '<span style="cursor:pointer;display:inline-block;width:20px;text-align:center">' + x + "</span>").join("") + "</div>";
    document.body.appendChild(p);
    const close = () => { p.remove(); m.classList.remove("open"); document.removeEventListener("mousedown", off, true); setTimeout(() => this.meSync(), 600); };
    const off = ev => { if (!p.contains(ev.target) && !m.contains(ev.target)) close(); };
    document.addEventListener("mousedown", off, true);
    const T = p.querySelector(".t"), EB = p.querySelector(".eb"), EG = p.querySelector(".eg"); let em = "", tm;
    const save = () => { const t = T.value.trim(); this.meUpd(s => { s.customStatus = (t || em) ? { text: t, emojiId: "0", emojiName: em, expiresAtMs: "0", createdAtMs: String(Date.now()) } : undefined; }); };
    p.querySelectorAll("[data-s]").forEach(b => b.addEventListener("click", () => { const v = b.dataset.s; this.meUpd(s => { s.status = { value: v }; }); close(); }));
    T.addEventListener("input", () => { clearTimeout(tm); tm = setTimeout(save, 500); });
    EB.addEventListener("click", () => { EG.style.display = EG.style.display === "none" ? "block" : "none"; });
    EG.querySelectorAll("span").forEach(sp => sp.addEventListener("click", () => { em = sp.textContent === "✕" ? "" : sp.textContent; EB.textContent = em || "🙂"; EG.style.display = "none"; save(); }));
    const P = this.api.Webpack.getStore("UserSettingsProtoStore"), c = P && P.settings && P.settings.status && P.settings.status.customStatus;
    if (c) { T.value = c.text || ""; em = c.emojiName || ""; if (em) EB.textContent = em; }
    T.focus();
  }
  radioIconSync(el) {
    el = el || document.getElementById("mp-header");
    const b = el && el.querySelector(".mp-radio"); if (!b) return;
    const st = this._radioSt || "off";
    const inside = ["both", "in"].includes(this.settings.radioWhere);
    b.style.display = inside ? "" : "none"; b.dataset.st = st;
    this.dockRadioSync();
    const tw = el.querySelector(".mp-tower");
    if (tw) { const sh = this.settings.radioShape || "tower"; if (tw._sh !== sh) { tw._sh = sh; tw.innerHTML = this.towerSvg(sh); } tw.dataset.shape = sh; tw.style.display = (inside && sh !== "none") ? "" : "none"; tw.dataset.st = st; tw.title = { off: "Quran radio: off (click to play)", loading: "Quran radio: connecting... (click to stop)", playing: "Quran radio: playing (click to stop)", error: "Quran radio: cannot connect, trying again (click to stop)" }[st]; }
    b.title = { off: "Quran radio: off (click to play)", loading: "Quran radio: connecting... (click to stop)", playing: "Quran radio: playing (click to stop)", error: "Quran radio: cannot connect, trying again (click to stop)" }[st];
  }

  radioStart() {
    this.radioStop();
    const a = new Audio(); a.preload = "none"; a.src = this.RADIO_URL; a.volume = Math.min(1, Math.max(0, (Number(this.settings.radioVol) || 0) / 100));
    this._radio = a; this.radioSetState("loading");
    const bad = () => { if (this._radio !== a) return; this.radioSetState("error"); clearTimeout(this._radioRetry); this._radioRetry = setTimeout(() => { if (this._radio === a && this.settings.radioOn) this.radioStart(); }, 15000); };
    a.addEventListener("playing", () => { if (this._radio === a) this.radioSetState("playing"); });
    a.addEventListener("waiting", () => { if (this._radio === a) this.radioSetState("loading"); });
    a.addEventListener("error", bad); a.addEventListener("ended", bad);
    const p = a.play();
    if (p && p.catch) p.catch(() => { // the browser wants a click first: it starts at your next click anywhere in Discord
      if (this._radioGest) return;
      this._radioGest = () => { document.removeEventListener("pointerdown", this._radioGest, true); this._radioGest = null; if (this._radio === a && this.settings.radioOn) a.play().catch(() => {}); };
      document.addEventListener("pointerdown", this._radioGest, true);
    });
  }

  radioStop() {
    clearTimeout(this._radioRetry);
    if (this._radioGest) { document.removeEventListener("pointerdown", this._radioGest, true); this._radioGest = null; }
    const a = this._radio; this._radio = null;
    if (a) { try { a.pause(); a.removeAttribute("src"); a.load(); } catch (e) {} }
    this.radioSetState("off");
  }

  radioToggle() {
    this.settings.radioOn = !this.settings.radioOn; this.store.save("settings", this.saveObj());
    if (this.settings.radioOn) this.radioStart(); else this.radioStop();
  }

  azkarTab() {
    const h = this.h.bind(this), st = this.settings;
    const btn = (text, fn, alt) => h("button", { className: "mp-btn" + (alt ? " alt" : ""), type: "button", textContent: text, onclick: fn });
    const redo = () => { try { this._rebuild && this._rebuild(); } catch (e) {} };
    const persist = () => this.store.save("settings", this.saveObj());
    const list = st.zkList.map((z, i) => h("div", { style: "display:flex;align-items:center;gap:8px;padding:4px 10px;border:1px solid var(--nb);border-radius:10px;max-width:100%;box-sizing:border-box" },
      h("div", { style: "min-width:0;font-size:15px;font-weight:600", textContent: z }),
      (() => { const b = btn("\u2715", () => { st.zkList.splice(i, 1); persist(); this.zkReset(); redo(); }, true); b.title = "Delete"; b.style.cssText = "flex:none;background:none;border:0;box-shadow:none;color:#ff6b6b"; b.style.setProperty("padding", "0 2px", "important"); return b; })()));
    const input = h("input", { type: "text", placeholder: "\u0627\u0643\u062a\u0628 \u0630\u0643\u0631\u0627\u064b \u062c\u062f\u064a\u062f\u0627\u064b...", maxLength: 200, spellcheck: false, style: "flex:1 1 auto;width:auto;min-width:0;direction:rtl;font-size:15px;padding:6px 8px" });
    const add = () => { const v = input.value.trim(); if (!v || st.zkList.length >= 100) return; st.zkList.push(v.slice(0, 200)); persist(); this.zkReset(); redo(); };
    input.addEventListener("keydown", e => { if (e.key === "Enter") add(); });
    const colorIn = h("input", { type: "color", value: st.zkColor, oninput: e => { st.zkColor = e.target.value; hexIn.value = e.target.value; this.save(); } });
    const hexIn = h("input", { type: "text", value: st.zkColor, maxLength: 7, spellcheck: false, onchange: e => {
      let v = e.target.value.trim(); if (v && v[0] !== "#") v = "#" + v;
      if (/^#[0-9a-f]{6}$/i.test(v)) { st.zkColor = v.toLowerCase(); colorIn.value = st.zkColor; this.save(); } else e.target.value = st.zkColor; } });
    const stat = h("span", { style: "font-size:12px;font-weight:700" }); this._radioStatEl = stat;
    const rb = btn(st.radioOn ? "Stop the radio" : "Play the radio", () => { this.radioToggle(); }); this._radioBtnEl = rb;
    this.radioSetState(this._radioSt || "off");

    const azkar = this.sec("Azkar",
      this.toggle("Show the azkar", "zkOn", () => this.zkReset()),
      this.toggle("Bubble outside Discord", "zkBubble", null, "Shows near the Windows clock when Discord is minimized or not active"),
      this.sub("Timing and look"),
      this.selectControl("Every", "zkEvery", [["30", "30 seconds"], ["60", "1 minute"], ["120", "2 minutes"], ["300", "5 minutes"], ["600", "10 minutes"], ["900", "15 minutes"], ["1800", "30 minutes"], ["3600", "1 hour"]], () => this.zkReset()),
      this.selectControl("Stays for", "zkShow", [["5", "5s"], ["8", "8s"], ["12", "12s"], ["20", "20s"]]),
      this.rangeControl("Text size", "zkSize", 20, 140, 2, null, "px"),
      h("div", { className: "mp-pick" }, h("span", { className: "mp-lab", textContent: "Color" }), colorIn, hexIn),
      h("div", { className: "mp-seg" },
        btn("Show one now", () => this.zkDisplay((st.zkList[0] || this.zkDefault()[0]), "center"), true),
        btn("Test the bubble", () => this.zkDisplay((st.zkList[0] || this.zkDefault()[0]), "bubble"), true)));
    const mine = this.sec("My azkar (" + st.zkList.length + ")",
      ...(list.length ? [h("div", { style: "display:flex;flex-wrap:wrap;gap:8px;direction:rtl" }, ...list)] : []),
      h("div", { style: "display:flex;gap:8px;align-items:center" }, input, btn("Add", add), btn("Reset the list", () => { st.zkList = this.zkDefault(); persist(); this.zkReset(); redo(); }, true)));

    const radio = this.sec("Quran radio",
      h("div", { className: "mp-pick" }, rb, stat),
      this.rangeControl("Volume", "radioVol", 0, 100, 1, () => { if (this._radio) this._radio.volume = Math.min(1, Math.max(0, st.radioVol / 100)); }, "%"),
      this.selectControl("Icon", "radioWhere", [["out", "In the bubble"], ["in", "On the card"], ["both", "Both"], ["off", "Hidden"]], () => { this.updateHeader(); redo(); }),
      ...(st.radioWhere === "off" ? [] : [this.selectControl("Style", "radioShape", [["tower", "Tower"], ["bars", "Equalizer"], ["ripple", "Ripple"], ["wave", "Sound wave"], ["none", "Plain"]], () => this.updateHeader())]));
    return h("div", { className: "mp-cols" }, azkar, mine, radio);
  }

  // ==========================================================================
  // 12. FRIENDS LIST and MINI CHAT
  // ==========================================================================

  friendsSvg() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8.4" r="3.4"/><path d="M2.8 20.4c.4-3.6 3-5.8 6.2-5.8s5.8 2.2 6.2 5.8"/><path d="M15.4 5.6a3.2 3.2 0 0 1 0 5.8"/><path d="M17.6 14.8c2.2.6 3.6 2.5 3.8 5.2"/><circle cx="19.4" cy="4.8" r="2.5" fill="#2ee87f" stroke="#070a18" stroke-width="1.3"/></svg>'; }

  friendsData() {
    try {
      if (!this._frStores) { const W = this.api.Webpack; this._frStores = { rel: W.getStore("RelationshipStore"), pres: W.getStore("PresenceStore"), user: W.getStore("UserStore") }; }
      const { rel, pres, user } = this._frStores;
      if (!rel || !pres || !user || typeof rel.getFriendIDs !== "function" || typeof pres.getStatus !== "function") return null;
      const out = [];
      for (const id of rel.getFriendIDs()) {
        const status = pres.getStatus(id);
        if (status !== "online" && status !== "idle" && status !== "dnd") continue;
        const u = user.getUser(id); if (!u) continue;
        const nick = typeof rel.getNickname === "function" ? rel.getNickname(id) : "";
        out.push({ id, status, uname: String(u.username || ""), name: String(nick || u.globalName || u.username || id) });
      }
      out.sort((a, b) => a.name.localeCompare(b.name));
      return out;
    } catch (e) { return null; }
  }

  frUpdate(el) {
    const b = document.querySelector("#mp-side .sd-fr"); if (!b) return;
    b.style.display = "";
    const now = Date.now();
    if (now - (this._frAt || 0) < 2500) return;
    this._frAt = now;
    const list = this.friendsData();
    const txt = list ? (list.length > 99 ? "99+" : String(list.length)) : "?", ttl = list ? "Online friends: " + list.length + " (click for names)" : "Online friends (could not read the friends list)";
    this._frCount = txt;
    b.querySelector(".mp-frn").textContent = txt; b.title = ttl;
    if (this._frPop && this._frKind === "fr") this.frRender();
  }

  frToggle() { if (this._frPop && this._frKind === "fr") this.frClose(); else { this.frClose(); this.frOpen(); } }

  frOpen() {
    const btn = document.querySelector("#mp-side .sd-fr"); if (!btn) return;
    const mk = (css, text) => { const d = document.createElement("div"); d.style.cssText = css; if (text != null) d.textContent = text; return d; };
    const pop = document.createElement("div"); pop.id = "mp-frpop";
    pop.style.cssText = "position:fixed;z-index:100000;width:158px;max-height:340px;display:flex;flex-direction:column;overflow:hidden;border-radius:11px;border:1px solid var(--mp-th,#4b5fd6);background:linear-gradient(180deg,color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(16,22,52)) 14%,rgb(16,22,52)) 98%,transparent),color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(6,9,22)) 10%,rgb(6,9,22)) 98%,transparent));color:#e8ecfa;box-shadow:0 10px 26px rgba(0,0,0,.65),0 0 14px color-mix(in srgb,var(--mp-th-xl,rgb(225,240,255)) 35%,transparent);font:12px/1.25 var(--font-primary,system-ui),sans-serif";
    const head = mk("padding:6px 9px;font-weight:800;font-size:11.5px;border-bottom:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 30%,transparent);background:linear-gradient(90deg,color-mix(in srgb,var(--mp-th-xl,rgb(225,240,255)) 20%,transparent),color-mix(in srgb,var(--mp-th,rgb(47,123,255)) 20%,transparent))", "Online friends");
    const input = document.createElement("input"); input.type = "text"; input.placeholder = "Search...";
    input.style.cssText = "margin:4px 9px 2px;padding:0 6px;height:15px;border-radius:5px;border:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 40%,transparent);background:rgba(0,0,0,.35);color:#e8ecfa;font:9.5px/1 inherit;outline:none;min-width:0;box-sizing:border-box;width:calc(100% - 18px)";
    input.addEventListener("input", () => { this._frShown = 0; this.frRender(); });
    const body = mk("overflow-y:auto;margin-top:5px;padding:5px 0 4px;border-top:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 35%,transparent);flex:1 1 auto");
    const ttl = document.createElement("span"); ttl.textContent = "Online friends"; head.textContent = "";
    head.style.display = "flex"; head.style.alignItems = "center"; head.style.justifyContent = "space-between"; head.style.gap = "6px";
    const mg = document.createElement("button"); mg.type = "button"; mg.title = "Search";
    mg.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg>';
    mg.style.cssText = "flex:none;display:flex;cursor:pointer;border:0;background:transparent;color:#e8ecfa;padding:0 2px";
    input.style.display = "none";
    mg.addEventListener("click", e => { e.stopPropagation(); const on = input.style.display === "none"; input.style.display = on ? "" : "none"; if (on) { try { input.focus(); } catch (x) {} } else if (input.value) { input.value = ""; this._frShown = 0; this.frRender(); } });
    head.append(ttl, mg);
    pop.append(head, input, body);
    this._frPop = pop; this._frUI = { head, input, body, ttl }; this._frShown = 0;
    document.body.appendChild(pop);
    this.frRender();
    this._frKind = "fr"; this.sdPopPlace(pop, btn);
    this._frOut = e => { if (!pop.contains(e.target) && !(e.target.closest && e.target.closest("#mp-side button, #mp-minichat, #mp-mcmenu"))) this.frClose(); };
    this._frKey = e => { if (e.key === "Escape") this.frClose(); };
    document.addEventListener("mousedown", this._frOut, true);
    document.addEventListener("keydown", this._frKey, true);
  }

  frRender() {
    const U = this._frUI; if (!this._frPop || !U) return;
    const all = this.friendsData();
    if (!this._frShown) this._frShown = 30;
    const q = U.input.value.trim().toLowerCase();
    const mk = (css, text) => { const d = document.createElement("div"); d.style.cssText = css; if (text != null) d.textContent = text; return d; };
    (U.ttl || U.head).textContent = all ? "Online friends (" + all.length + ")" : "Online friends";
    const keep = U.body.scrollTop;
    U.body.textContent = "";
    if (!all) { U.body.append(mk("padding:10px 12px;color:var(--mp-th-l,#9fb0d8)", "Could not read your friends list.")); return; }
    const full = all.concat(this.frUnreadExtra(all));
    const list = q ? full.filter(f => f.name.toLowerCase().includes(q) || f.uname.toLowerCase().includes(q)) : full;
    if (!list.length) { U.body.append(mk("padding:10px 12px;color:var(--mp-th-l,#9fb0d8)", q ? "No friend matches your search." : "No friends online right now.")); return; }
    let left = this._frShown;
    for (const [key, label, col] of [["online", "Online", "#23a55a"], ["idle", "Idle", "#f0b232"], ["dnd", "Busy", "#f23f43"], ["offline", "Offline", "#80848e"]]) {
      const g = list.filter(f => f.status === key); if (!g.length) continue;
      for (const f of g) {
        if (left <= 0) break; left--;
        const row = mk("display:flex;align-items:center;gap:7px;padding:2px 9px;cursor:pointer");
        row.append(mk("flex:none;width:7px;height:7px;border-radius:50%;background:" + col + ";box-shadow:0 0 4px " + col), mk("min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", f.name));
        row.title = f.name;
        row.addEventListener("mouseenter", () => { row.style.background = "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 18%,transparent)"; });
        row.addEventListener("mouseleave", () => { row.style.background = ""; });
        const un = this.frUn().get(f.id);
        if (un) row.append(mk("flex:none;margin-left:auto;width:8px;height:8px;border-radius:50%;background:#ff9a3c;box-shadow:0 0 5px #ff9a3c"));
        row.addEventListener("click", e => { e.stopPropagation(); this.frUn().delete(f.id); this.sdSync(); this.mcOpen(f.id, f.name, un && un.cid); if (this._frPop && this._frKind === "fr") this.frRender(); });
        U.body.append(row);
      }
    }
    if (list.length > this._frShown) {
      const more = mk("margin:5px 7px 1px;padding:3px;text-align:center;border-radius:6px;cursor:pointer;font-size:10.5px;font-weight:700;color:var(--mp-th-l,#bcd0ff);border:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 40%,transparent);background:color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 12%,transparent)", "Show 10 more (" + (list.length - this._frShown) + " left)");
      more.addEventListener("click", () => { this._frShown += 10; this.frRender(); });
      U.body.append(more);
    }
    U.body.scrollTop = keep;
  }

  frUn() { return this._frUnread || (this._frUnread = new Map()); }

  frUnreadExtra(all) {
    const out = [];
    try { for (const [uid, v] of this.frUn()) { if (all.some(f => f.id === uid)) continue; out.push({ id: uid, status: "offline", uname: v.uname || "", name: v.name || uid }); } } catch (e) {}
    return out;
  }

  // open the private chat (DM) with a friend
  frOpenDm(id) {
    try {
      const W = this.api.Webpack;
      const A = W.getByKeys("openPrivateChannel");
      if (A && typeof A.openPrivateChannel === "function") { A.openPrivateChannel(id); return; }
      const E = W.getByKeys("ensurePrivateChannel"), N = W.getByKeys("transitionTo");
      if (E && N) { Promise.resolve(E.ensurePrivateChannel(id)).then(cid => { if (cid) N.transitionTo("/channels/@me/" + cid); }); return; }
      console.warn("[Pluginium] could not find Discord's open-private-chat function");
    } catch (e) { console.error("[Pluginium] open private chat failed", e); }
  }

  mcClose() {
    try { if (this._mcMenuClose) this._mcMenuClose(); const mn = document.getElementById("mp-mcmenu"); if (mn) mn.remove(); } catch (e) {}
    try { clearInterval(this._mcTimer); const d = document.getElementById("mp-minichat"); if (d) d.remove(); } catch (e) {}
    this._mcTimer = null; this._mcCh = null; this._mcSig = ""; this._mcMax = 40;
  }

  mcMsgs(cid) {
    try {
      const S = this._mcStore || (this._mcStore = this.api.Webpack.getStore("MessageStore"));
      const ms = S.getMessages(cid);
      const a = (ms && (typeof ms.toArray === "function" ? ms.toArray() : ms._array)) || [];
      return a.slice(-(this._mcMax || 40));
    } catch (e) { return []; }
  }

  mcUpload(cid, file) {
    const W = this.api.Webpack;
    const U = W.getByKeys("uploadFiles");
    const CU = W.getModule(m => m && m.prototype && typeof m.prototype.trackUploadFinished === "function", { searchExports: true });
    if (!cid || !CU) throw new Error("uploader not found");
    const up = new CU({ file, isThumbnail: false, platform: 1 }, cid);
    if (!U) {
      const MA = W.getByKeys("sendMessage", "receiveMessage");
      if (!MA) throw new Error("sender not found");
      return MA.sendMessage(cid, { content: "", tts: false, invalidEmojis: [], validNonShortcutEmojis: [] }, true, { attachmentsToUpload: [up], onAttachmentUploadError: e => { try { console.error("mcUpload", e); } catch (er) {} } });
    }
    U.uploadFiles({ channelId: cid, uploads: [up], draftType: 0, parsedMessage: { content: "", tts: false, invalidEmojis: [], validNonShortcutEmojis: [] } });
  }

  mcOpen(uid, name, cidHint) {
    try {
      const W = this.api.Webpack;
      const old = document.getElementById("mp-minichat");
      const keep = old ? { l: old.style.left, t: old.style.top } : null;
      this.mcClose();
      const mk = (css, text) => { const d = document.createElement("div"); d.style.cssText = css; if (text != null) d.textContent = text; return d; };
      const WID = 420, HEI = 320;
      const box = document.createElement("div"); box.id = "mp-minichat";
      box.style.cssText = "position:fixed;z-index:100001;width:" + WID + "px;height:" + HEI + "px;display:flex;flex-direction:column;overflow:hidden;border-radius:11px;border:1px solid var(--mp-th,#4b5fd6);background:linear-gradient(180deg,color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(16,22,52)) 14%,rgb(16,22,52)) 98%,transparent),color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(6,9,22)) 10%,rgb(6,9,22)) 98%,transparent));color:#e8ecfa;box-shadow:0 10px 26px rgba(0,0,0,.65),0 0 14px color-mix(in srgb,var(--mp-th-xl,rgb(225,240,255)) 35%,transparent);font:12px/1.3 var(--font-primary,system-ui),sans-serif";

      const av = document.createElement("img");
      av.style.cssText = "display:block;width:36px;height:36px;border-radius:50%;object-fit:cover;background:var(--mp-th-d,#1d2b70)";
      const dot = mk("position:absolute;right:-2px;bottom:-2px;width:12px;height:12px;border-radius:50%;border:2px solid var(--mp-th-s,#0b1030);background:#80848e;box-sizing:border-box");
      const avWrap = mk("position:relative;flex:none;width:36px;height:36px"); avWrap.append(av, dot);
      const nm = mk("font-weight:800;font-size:12.5px;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", name);
      const un = document.createElement("span"); un.style.cssText = "margin-left:6px;font-size:10px;font-weight:600;color:var(--mp-th-l,#9fb0d8)"; nm.append(un);
      const st = mk("font-size:10.5px;font-weight:600;color:var(--mp-th-l,#bcd0ff);overflow:hidden;text-overflow:ellipsis;white-space:nowrap");
      const info = mk("flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:2px"); info.append(nm, st);
      const x = mk("flex:none;cursor:pointer;padding:0 3px;font-size:14px;line-height:1;color:var(--mp-th-l,#bcd0ff)", "\u2715");
      x.addEventListener("pointerdown", e => e.stopPropagation());
      x.addEventListener("click", () => this.mcClose());
      const head = mk("display:flex;align-items:center;gap:9px;padding:7px 10px;cursor:move;user-select:none;border-bottom:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 30%,transparent);background:linear-gradient(90deg,color-mix(in srgb,var(--mp-th-xl,rgb(225,240,255)) 20%,transparent),color-mix(in srgb,var(--mp-th,rgb(47,123,255)) 20%,transparent))");
      const mn = mk("flex:none;cursor:pointer;padding:0 5px;font-size:17px;line-height:1;font-weight:800;color:var(--mp-th-l,#bcd0ff)", "\u22EF"); mn.title = "Mute, block, export...";
      mn.addEventListener("pointerdown", e => e.stopPropagation());
      mn.addEventListener("click", e => { e.stopPropagation(); openHdrMenu(e); });
      head.append(avWrap, info, mn, x);

      const body = mk("flex:1 1 auto;min-height:0;overflow-y:auto;padding:6px 8px;display:flex;flex-direction:column;gap:4px");

      const note = mk("display:none;position:absolute;left:10px;right:10px;bottom:46px;padding:4px 8px;border-radius:7px;background:rgba(242,63,67,.92);color:#fff;font-size:11px;z-index:4");
      let noteT = 0;
      const showNote = (t, ok) => { note.textContent = t; note.style.background = ok ? "rgba(35,165,90,.94)" : "rgba(242,63,67,.92)"; note.style.display = "block"; clearTimeout(noteT); noteT = setTimeout(() => { note.style.display = "none"; }, 3500); };
      let replyTo = null, editing = null;
      const iconBtn = (txt, title, fn) => {
        const b = mk("flex:none;width:28px;height:28px;display:flex;align-items:center;justify-content:center;border-radius:7px;cursor:pointer;font-size:15px;background:rgba(255,255,255,.07)", txt); b.title = title;
        b.addEventListener("mouseenter", () => { b.style.background = "rgba(255,255,255,.2)"; });
        b.addEventListener("mouseleave", () => { b.style.background = "rgba(255,255,255,.07)"; });
        b.addEventListener("click", fn); return b;
      };
      const input = document.createElement("input"); input.type = "text"; input.placeholder = "Message..."; input.dir = "auto";
      input.style.cssText = "flex:1 1 auto;min-width:0;height:28px;padding:0 9px;border-radius:7px;border:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 40%,transparent);background:rgba(0,0,0,.35);color:#e8ecfa;font-size:12px;outline:none;box-sizing:border-box";
      const fi = document.createElement("input"); fi.type = "file"; fi.multiple = true; fi.style.display = "none";
      const upFiles = files => {
        for (const f of files) { try { this.mcUpload(this._mcCh, f); } catch (e) { console.error("[Pluginium] mini chat upload failed", e); showNote("Could not send the file: " + (f.name || "")); } }
      };
      fi.addEventListener("change", () => { upFiles([...fi.files]); fi.value = ""; });
      const EMO = "😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😜 🤪 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 🙁 😣 😢 😭 😤 😠 😡 🤬 😱 😨 😰 😥 🤗 🤔 🤭 🤫 😐 😑 😶 🙄 😬 😴 🤤 😷 🤒 🤕 🤢 🤮 🥵 🥶 😵 🤯 🥺 😳 🤓 🧐 👍 👎 👌 ✌️ 🤞 🤟 🤘 👏 🙌 👐 🤝 🙏 💪 👋 🤚 ✋ 👀 🧠 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 ❣️ 💕 💞 💓 💗 💖 💘 💯 💢 💥 💫 💦 🔥 ✨ ⭐ 🌟 🎉 🎊 🎁 🎈 🎵 🎶 🎮 ⚽ 🏆 🥇 ☀️ 🌙 ☁️ ⚡ ❄️ 🌈 🌹 🌸 🍕 🍔 🍟 🍫 🍩 🍰 ☕ 🍉 🍎 🐱 🐶 🐻 🦁 🐸 🐵 🙈 🙉 🙊 💀 👻 👽 🤖 💩 🚀 ✅ ❌ ⚠️ ❓ ❗ ➕ ➖ ▶️ 🔔 📌 📷 💻 📱 💡 🔑 🔒".split(" ");
      const panel = mk("display:none;position:absolute;right:8px;bottom:46px;width:268px;height:160px;overflow-y:auto;padding:6px;border-radius:9px;border:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 45%,transparent);background:color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(8,12,30)) 10%,rgb(8,12,30)) 99%,transparent);box-shadow:0 6px 18px rgba(0,0,0,.6);grid-template-columns:repeat(8,1fr);gap:2px;z-index:3;box-sizing:border-box");
      for (const em of EMO) {
        const c = mk("text-align:center;font-size:17px;line-height:27px;cursor:pointer;border-radius:5px", em);
        c.addEventListener("mouseenter", () => { c.style.background = "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 30%,transparent)"; });
        c.addEventListener("mouseleave", () => { c.style.background = ""; });
        c.addEventListener("click", () => {
          const a = input.selectionStart == null ? input.value.length : input.selectionStart, b = input.selectionEnd == null ? a : input.selectionEnd;
          input.value = input.value.slice(0, a) + em + input.value.slice(b);
          const p = a + em.length; try { input.setSelectionRange(p, p); } catch (e) {} input.focus();
        });
        panel.append(c);
      }
      const gifPanel = mk("display:none;position:absolute;right:8px;bottom:46px;width:340px;height:232px;flex-direction:column;border-radius:9px;border:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 45%,transparent);background:color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(8,12,30)) 10%,rgb(8,12,30)) 99%,transparent);box-shadow:0 6px 18px rgba(0,0,0,.6);z-index:3;box-sizing:border-box;overflow:hidden");
      const gq = document.createElement("input"); gq.type = "text"; gq.placeholder = "Search GIFs..."; gq.dir = "auto";
      gq.style.cssText = "flex:none;margin:6px;height:24px;padding:0 8px;border-radius:6px;border:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 40%,transparent);background:rgba(0,0,0,.35);color:#e8ecfa;font-size:12px;outline:none;box-sizing:border-box";
      const gGrid = mk("flex:1 1 auto;min-height:0;overflow-y:auto;padding:0 6px 6px;display:grid;grid-template-columns:repeat(3,1fr);gap:4px;align-content:start");
      gifPanel.append(gq, gGrid);
      let gT = 0, gSeq = 0, gLoaded = false;
      const gMsg = t => { gGrid.textContent = ""; gGrid.append(mk("grid-column:1/-1;padding:8px;color:var(--mp-th-l,#9fb0d8)", t)); };
      const gifLoad = async q => {
        const my = ++gSeq; gMsg("Loading...");
        try {
          const R = W.getByKeys("getAPIBaseURL", "get") || W.getByKeys("get", "post");
          if (!R) throw new Error("no rest module");
          const query = { provider: "tenor", locale: "en-US", media_format: "mp4" };
          let r;
          if (q) r = await R.get({ url: "/gifs/search", query: Object.assign({ q }, query) });
          else { try { r = await R.get({ url: "/gifs/trending-gifs", query }); } catch (e) { r = await R.get({ url: "/gifs/search", query: Object.assign({ q: "trending" }, query) }); } }
          if (my !== gSeq) return;
          let list = r && r.body; if (list && !Array.isArray(list)) list = list.gifs || [];
          if (!list || !list.length) { gMsg("No GIFs found."); return; }
          gGrid.textContent = "";
          for (const g of list.slice(0, 30)) {
            const th = document.createElement("img"); th.src = g.preview || g.gif_src || g.src;
            th.style.cssText = "display:block;width:100%;height:70px;object-fit:cover;border-radius:5px;cursor:pointer;background:var(--mp-th-s,#0d1642)";
            th.addEventListener("click", () => { sendText(g.url || g.gif_src || g.src); gifPanel.style.display = "none"; });
            gGrid.append(th);
          }
        } catch (e) { console.error("[Pluginium] GIF search failed", e); if (my === gSeq) gMsg("Could not load GIFs."); }
      };
      gq.addEventListener("input", () => { clearTimeout(gT); gT = setTimeout(() => gifLoad(gq.value.trim()), 450); });
      gq.addEventListener("keydown", e => { e.stopPropagation(); if (e.key === "Escape") gifPanel.style.display = "none"; });
      const ctx = mk("flex:none;display:none;align-items:center;gap:6px;padding:4px 9px;font-size:11px;color:var(--mp-th-l,#bcd0ff);background:rgba(255,255,255,.06);border-top:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 25%,transparent)");
      const ctxT = mk("flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"), ctxX = mk("flex:none;cursor:pointer;padding:0 3px;font-size:13px", "\u2715");
      ctx.append(ctxT, ctxX);
      const clearCtx = () => { replyTo = null; editing = null; ctx.style.display = "none"; };
      ctxX.addEventListener("click", () => { if (editing) input.value = ""; clearCtx(); });
      const authorName = m => { try { const a = m && m.author; return (a && (a.globalName || a.global_name || a.username)) || "user"; } catch (e) { return "user"; } };
      const setReply = m => { editing = null; replyTo = m; ctxT.textContent = "Replying to " + authorName(m); ctx.style.display = "flex"; try { input.focus(); } catch (e) {} };
      const setEdit = m => { replyTo = null; editing = m; ctxT.textContent = "Editing message (Enter to save, Esc to cancel)"; ctx.style.display = "flex"; input.value = String(m.content || ""); try { input.focus(); } catch (e) {} };
      const bar = mk("flex:none;display:flex;align-items:center;gap:5px;padding:7px;border-top:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 25%,transparent)");
      const sendText = (t, onFail) => {
        const cid = this._mcCh; if (!t || !cid) return;
        const ref = replyTo; if (ref) clearCtx();
        const fail = e => {
          console.error("[Pluginium] mini chat send failed", e);
          const why = e && ((e.body && e.body.message) || e.message || e.text);
          showNote("Could not send the message" + (why ? ": " + String(why).slice(0, 80) : ""));
          if (typeof onFail === "function") onFail();
        };
        const done = () => { setTimeout(() => this._mcRender && this._mcRender(), 300); };
        try {
          // 1) Discord's own REST call (does not depend on an internal action module that can change)
          const R = W.getByKeys("getAPIBaseURL", "post") || W.getByKeys("get", "post");
          if (R && typeof R.post === "function") {
            const nonce = String((BigInt(Date.now()) - 1420070400000n) << 22n);
            const body = { content: t, nonce, tts: false, flags: 0 }; if (ref) body.message_reference = { message_id: ref.id, channel_id: cid };
            Promise.resolve(R.post({ url: "/channels/" + cid + "/messages", body })).then(done, fail);
            return;
          }
          // 2) fallback: Discord's message action
          const A = W.getByKeys("sendMessage", "editMessage") || W.getByKeys("sendMessage");
          if (!A) throw new Error("send function not found");
          Promise.resolve(A.sendMessage(cid, { content: t, tts: false, invalidEmojis: [], validNonShortcutEmojis: [] }, true, ref ? { messageReference: { channel_id: cid, message_id: ref.id } } : {})).then(done, fail);
        } catch (e) { fail(e); }
      };
      const send = () => {
        const t = input.value.trim(); if (!t) return;
        if (!this._mcCh) { showNote("The chat is not ready yet, try again in a moment"); return; }
        if (editing) {
          const m = editing;
          try {
            Promise.resolve(rest().patch({ url: "/channels/" + m.channel_id + "/messages/" + m.id, body: { content: t } })).then(() => { input.value = ""; clearCtx(); later(); }, e => { console.error("[Pluginium] edit failed", e); showNote("Could not edit the message"); });
          } catch (e) { console.error("[Pluginium] edit failed", e); showNote("Could not edit the message"); }
          return;
        }
        input.value = "";
        sendText(t, () => { if (!input.value) input.value = t; });
      };
      const gifBtn = iconBtn("GIF", "Send a GIF", () => {
        panel.style.display = "none";
        const on = gifPanel.style.display === "flex"; gifPanel.style.display = on ? "none" : "flex";
        if (!on) { if (!gLoaded) { gLoaded = true; gifLoad(""); } try { gq.focus(); } catch (e) {} }
      });
      gifBtn.style.width = "36px"; gifBtn.style.fontSize = "10px"; gifBtn.style.fontWeight = "800";
      bar.append(iconBtn("\uD83D\uDCCE", "Send a file or image", () => fi.click()), input,
        iconBtn("\uD83D\uDE0A", "Emoji", () => { gifPanel.style.display = "none"; panel.style.display = panel.style.display === "grid" ? "none" : "grid"; }),
        gifBtn,
        iconBtn("\u27A4", "Send", send));
      box.append(head, body, ctx, bar, panel, gifPanel, note, fi);
      document.body.appendChild(box);

      // position: next to the friends list (or where the previous mini chat was)
      const clamp = (l, t) => [Math.min(Math.max(4, l), Math.max(4, window.innerWidth - WID - 4)), Math.min(Math.max(4, t), Math.max(4, window.innerHeight - HEI - 4))];
      let px, py;
      if (keep && keep.l) { px = parseFloat(keep.l); py = parseFloat(keep.t); }
      else {
        const fp = document.getElementById("mp-frpop"), r = fp ? fp.getBoundingClientRect() : null;
        if (r) { px = r.left - WID - 8; if (px < 8) px = r.right + 8; py = r.top; } else { px = 80; py = 80; }
      }
      [px, py] = clamp(px, py); box.style.left = Math.round(px) + "px"; box.style.top = Math.round(py) + "px";
      head.addEventListener("pointerdown", e => {
        if (e.button !== 0) return;
        const r = box.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
        try { head.setPointerCapture(e.pointerId); } catch (err) {}
        const mv = ev => { const [a, b] = clamp(ev.clientX - dx, ev.clientY - dy); box.style.left = a + "px"; box.style.top = b + "px"; };
        const end = () => { head.removeEventListener("pointermove", mv); head.removeEventListener("pointerup", end); head.removeEventListener("pointercancel", end); try { head.releasePointerCapture(e.pointerId); } catch (err) {} };
        head.addEventListener("pointermove", mv); head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
        e.preventDefault();
      });

      // friend data + status
      const hdr = () => {
        try {
          const US = W.getStore("UserStore"), PS = W.getStore("PresenceStore");
          const u = US && US.getUser(uid);
          if (u) {
            const url = u.avatar ? "https://cdn.discordapp.com/avatars/" + uid + "/" + u.avatar + ".png?size=64" : "https://cdn.discordapp.com/embed/avatars/" + Number((BigInt(uid) >> 22n) % 6n) + ".png";
            if (av.dataset.u !== url) { av.dataset.u = url; av.src = url; }
            un.textContent = "@" + (u.username || "");
          }
          const s = (PS && PS.getStatus(uid)) || "offline";
          const S = { online: ["Online", "#23a55a"], idle: ["Idle", "#f0b232"], dnd: ["Do Not Disturb", "#f23f43"] }[s] || ["Offline", "#80848e"];
          dot.style.background = S[1];
          const acts = (PS && typeof PS.getActivities === "function" && PS.getActivities(uid)) || [];
          const cs = acts.find(a => a && a.type === 4), ot = acts.find(a => a && a.type !== 4);
          let extra = "";
          if (cs) extra = ((cs.emoji && cs.emoji.name) ? cs.emoji.name + " " : "") + (cs.state || "");
          else if (ot) extra = ({ 0: "Playing ", 1: "Streaming ", 2: "Listening to ", 3: "Watching ", 5: "Competing in " }[ot.type] || "") + (ot.name || "");
          st.textContent = S[0] + (extra.trim() ? " \u2014 " + extra.trim() : "");
        } catch (e) {}
      };

      // messages
      const me = (() => { try { return W.getStore("UserStore").getCurrentUser(); } catch (e) { return null; } })();
      const img = (url, css) => { const i = document.createElement("img"); i.src = url; i.style.cssText = css; return i; };
      const US0 = (() => { try { return W.getStore("UserStore"); } catch (e) { return null; } })();
      const CH0 = (() => { try { return W.getStore("ChannelStore"); } catch (e) { return null; } })();
      const mchip = txt => { const c = document.createElement("span"); c.style.cssText = "padding:0 3px;border-radius:4px;background:color-mix(in srgb,var(--mp-th,rgb(88,101,242)) 38%,transparent);color:var(--mp-th-xl,#d3dcff);font-weight:600"; c.textContent = txt; return c; };
      const fill = (b, txt) => {
        const re = /<a?:\w+:(\d+)>|<@!?(\d+)>|<@&(\d+)>|<#(\d+)>/g; let last = 0, mt;
        while ((mt = re.exec(txt))) {
          if (mt.index > last) b.append(document.createTextNode(txt.slice(last, mt.index)));
          if (mt[1]) b.append(img("https://cdn.discordapp.com/emojis/" + mt[1] + ".webp?size=32", "width:20px;height:20px;vertical-align:-5px"));
          else if (mt[2]) { let n = "user"; try { const u = US0 && US0.getUser(mt[2]); if (u) n = u.globalName || u.global_name || u.username || n; } catch (e) {} b.append(mchip("@" + n)); }
          else if (mt[3]) b.append(mchip("@role"));
          else { let n = "channel"; try { const c = CH0 && CH0.getChannel(mt[4]); if (c && c.name) n = c.name; } catch (e) {} b.append(mchip("#" + n)); }
          last = re.lastIndex;
        }
        if (last < txt.length) b.append(document.createTextNode(txt.slice(last)));
      };

      const rest = () => W.getByKeys("getAPIBaseURL", "get") || W.getByKeys("get", "post");
      const later = () => setTimeout(() => this._mcRender && this._mcRender(), 450);
      const react = (m, em, on) => {
        try {
          const r = rest(); if (!r) throw new Error("no rest module");
          const url = "/channels/" + m.channel_id + "/messages/" + m.id + "/reactions/" + encodeURIComponent(em.id ? em.name + ":" + em.id : em.name) + "/@me";
          const fn = on ? r.put : (r.del || r.delete);
          Promise.resolve(fn.call(r, { url, query: { location: "Message Hover Bar", type: 0 } })).then(later).catch(e => { console.error("[Pluginium] reaction failed", e); showNote("Could not add the reaction"); });
        } catch (e) { console.error("[Pluginium] reaction failed", e); showNote("Could not add the reaction"); }
      };
      const delMsg = m => {
        try {
          const A = W.getByKeys("deleteMessage");
          if (A && typeof A.deleteMessage === "function") A.deleteMessage(m.channel_id, m.id);
          else { const r = rest(); (r.del || r.delete).call(r, { url: "/channels/" + m.channel_id + "/messages/" + m.id }); }
          later();
        } catch (e) { console.error("[Pluginium] delete failed", e); showNote("Could not delete the message"); }
      };
      const copyText = t => {
        try { if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(t); return; } } catch (e) {}
        try { const ta = document.createElement("textarea"); ta.value = t; ta.style.cssText = "position:fixed;left:-999px"; document.body.append(ta); ta.select(); document.execCommand("copy"); ta.remove(); } catch (e) {}
      };
      let menuEl = null, menuOff = null;
      const closeMenu = () => { if (menuEl) { menuEl.remove(); menuEl = null; } if (menuOff) { menuOff(); menuOff = null; } };
      this._mcMenuClose = closeMenu;
      const mkMenu = ev => {
        closeMenu();
        const menu = mk("position:fixed;z-index:100002;min-width:176px;max-width:290px;padding:4px;border-radius:9px;border:1px solid var(--mp-th,#4b5fd6);background:color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(10,14,36)) 12%,rgb(10,14,36)) 99%,transparent);box-shadow:0 8px 22px rgba(0,0,0,.7);font:12px/1.3 var(--font-primary,system-ui),sans-serif;color:#e8ecfa;user-select:none;box-sizing:border-box");
        menu.id = "mp-mcmenu";
        const hov = (d, on, off) => { d.addEventListener("mouseenter", () => { d.style.background = on; }); d.addEventListener("mouseleave", () => { d.style.background = off || ""; }); };
        const item = (txt, fn, danger) => { const d = mk("padding:6px 10px;border-radius:6px;cursor:pointer;color:" + (danger ? "#ff8a8a" : "#e8ecfa"), txt); hov(d, danger ? "rgba(242,63,67,.25)" : "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 28%,transparent)"); d.addEventListener("click", e => { e.stopPropagation(); fn(d); }); return d; };
        const place = () => {
          const w = menu.offsetWidth, h = menu.offsetHeight;
          menu.style.left = Math.round(Math.max(4, Math.min(ev.clientX, window.innerWidth - w - 4))) + "px";
          menu.style.top = Math.round(Math.max(4, Math.min(ev.clientY, window.innerHeight - h - 4))) + "px";
        };
        const show = () => {
          document.body.append(menu); menuEl = menu; place();
          const out = e => { if (!menu.contains(e.target)) closeMenu(); };
          const key = e => { if (e.key === "Escape") { e.stopPropagation(); closeMenu(); } };
          document.addEventListener("mousedown", out, true); document.addEventListener("keydown", key, true);
          body.addEventListener("scroll", closeMenu, { once: true });
          menuOff = () => { document.removeEventListener("mousedown", out, true); document.removeEventListener("keydown", key, true); };
        };
        return { menu, hov, item, place, show };
      };
      const openMenu = (ev, m, mine) => {
        const { menu, hov, item, place, show } = mkMenu(ev);
        const pick = em => { react(m, { id: null, name: em }, true); closeMenu(); };
        const showGrid = () => {
          menu.textContent = ""; menu.style.width = "268px";
          const g = mk("display:grid;grid-template-columns:repeat(8,1fr);gap:2px;max-height:190px;overflow-y:auto");
          for (const em of EMO) { const c = mk("text-align:center;font-size:17px;line-height:27px;cursor:pointer;border-radius:5px", em); hov(c, "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 30%,transparent)"); c.addEventListener("click", e => { e.stopPropagation(); pick(em); }); g.append(c); }
          menu.append(g); place();
        };
        const quick = mk("display:flex;gap:2px;padding:3px 3px 5px;border-bottom:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 25%,transparent);margin-bottom:3px");
        for (const em of ["\uD83D\uDC4D", "\u2764\uFE0F", "\uD83D\uDE02", "\uD83D\uDE2E", "\uD83D\uDE22", "\uD83D\uDE4F", "\uD83D\uDD25"]) {
          const c = mk("flex:1;text-align:center;font-size:17px;line-height:26px;cursor:pointer;border-radius:5px", em); hov(c, "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 30%,transparent)");
          c.addEventListener("click", e => { e.stopPropagation(); pick(em); }); quick.append(c);
        }
        menu.append(quick, item("\uD83D\uDE0A  More reactions...", showGrid));
        const txt = String(m.content || "").trim();
        menu.append(item("\u21A9  Reply", () => { setReply(m); closeMenu(); }));
        if (mine && txt) menu.append(item("\u270F\uFE0F  Edit message", () => { setEdit(m); closeMenu(); }));
        if (txt) menu.append(item("\uD83D\uDCCB  Copy text", () => { copyText(txt); closeMenu(); }));
        menu.append(item("\uD83D\uDD17  Copy message link", () => { copyText("https://discord.com/channels/@me/" + m.channel_id + "/" + m.id); showNote("Link copied", true); closeMenu(); }));
        menu.append(item(m.pinned ? "\uD83D\uDCCC  Unpin message" : "\uD83D\uDCCC  Pin message", () => {
          closeMenu();
          try {
            const r = rest(), url = "/channels/" + m.channel_id + "/pins/" + m.id;
            Promise.resolve(m.pinned ? (r.del || r.delete).call(r, { url }) : r.put({ url })).then(later, e => { console.error("[Pluginium] pin failed", e); showNote("Could not pin / unpin the message"); });
          } catch (e) { console.error("[Pluginium] pin failed", e); showNote("Could not pin / unpin the message"); }
        }));
        if (mine) menu.append(item("\uD83D\uDDD1  Delete message", d => {
          if (d.dataset.sure) { delMsg(m); closeMenu(); } else { d.dataset.sure = "1"; d.textContent = "\u26A0  Click again to delete"; }
        }, true));
        show();
      };

      // ---- chat menu (the three dots in the header): mute, block, export, profile
      // Discord's store can lag behind (or use "@me" for DMs), so what you just did here is remembered for a while and wins over the store
      const muteLoc = this._mcMuteLoc || (this._mcMuteLoc = new Map());
      const isMuted = () => {
        const cid = this._mcCh, l = muteLoc.get(cid);
        if (l && Date.now() - l.t < 30000) return l.on;
        try {
          const S = W.getStore("UserGuildSettingsStore");
          if (S) for (const g of [null, "@me"]) {
            try { if (typeof S.isChannelMuted === "function" && S.isChannelMuted(g, cid)) return true; } catch (e) {}
            try { const c = typeof S.getChannelMuteConfig === "function" && S.getChannelMuteConfig(g, cid); if (c && (!c.end_time || new Date(c.end_time) > Date.now())) return true; } catch (e) {}
            try { const mc = typeof S.getMutedChannels === "function" && S.getMutedChannels(g); if (mc && (typeof mc.has === "function" ? mc.has(cid) : Array.isArray(mc) && mc.includes(cid))) return true; } catch (e) {}
            try { const ov = typeof S.getChannelOverrides === "function" && S.getChannelOverrides(g), o = ov && ov[cid]; if (o && o.muted && (!o.mute_config || !o.mute_config.end_time || new Date(o.mute_config.end_time) > Date.now())) return true; } catch (e) {}
          }
        } catch (e) {}
        return !!(l && l.on && (l.end == null || l.end > Date.now()));
      };
      const isBlocked = () => { try { const S = W.getStore("RelationshipStore"); return !!(S && S.isBlocked(uid)); } catch (e) { return false; } };
      const setMute = secs => {
        const cid = this._mcCh; if (!cid) return;
        const on = secs !== 0;
        const cfg = on ? { muted: true, mute_config: { selected_time_window: secs, end_time: secs > 0 ? new Date(Date.now() + secs * 1000).toISOString() : null } } : { muted: false, mute_config: null };
        const ok = () => { muteLoc.set(cid, { on, t: Date.now(), end: secs > 0 ? Date.now() + secs * 1000 : null }); showNote(on ? "Conversation muted" : "Conversation unmuted", true); };
        const bad = () => showNote("Could not change the mute");
        const viaStore = () => { const G = W.getByKeys("updateChannelOverrideSettings"); if (!G) throw new Error("not found"); G.updateChannelOverrideSettings(null, cid, cfg); ok(); };
        try { Promise.resolve(rest().patch({ url: "/users/@me/guilds/@me/settings", body: { channel_overrides: { [cid]: cfg } } })).then(ok, () => { try { viaStore(); } catch (e) { bad(); } }); }
        catch (e) { try { viaStore(); } catch (e2) { bad(); } }
      };
      const setBlock = on => {
        try {
          const r = rest(), url = "/users/@me/relationships/" + uid;
          Promise.resolve(on ? r.put({ url, body: { type: 2 } }) : (r.del || r.delete).call(r, { url })).then(() => showNote(on ? "User blocked" : "User unblocked", true), e => { console.error("[Pluginium] block failed", e); showNote(on ? "Could not block the user" : "Could not unblock the user"); });
        } catch (e) { console.error("[Pluginium] block failed", e); showNote("Could not change the block"); }
      };
      const exportChat = async fmt => {
        const cid = this._mcCh; if (!cid) return;
        try {
          const r = rest(), all = []; let before = null;
          for (let i = 0; i < 400; i++) {
            showNote("Exporting... " + all.length + " messages", true);
            const q = { limit: 100 }; if (before) q.before = before;
            const res = await r.get({ url: "/channels/" + cid + "/messages", query: q });
            const arr = res && res.body; if (!Array.isArray(arr) || !arr.length) break;
            all.push(...arr); before = arr[arr.length - 1].id; if (arr.length < 100) break;
            await new Promise(ok => setTimeout(ok, 120));
          }
          all.reverse();
          const nameOf = a => (a && (a.global_name || a.username)) || "user", stamp = t => { const d = new Date(t), p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()); };
          let out, ext, mime;
          if (fmt === "json") {
            out = JSON.stringify(all.map(m => ({ id: m.id, time: m.timestamp, edited: m.edited_timestamp || null, author: { id: m.author && m.author.id, username: m.author && m.author.username, name: nameOf(m.author) }, content: m.content || "", attachments: (m.attachments || []).map(a => a.url), reactions: (m.reactions || []).map(x => ({ emoji: x.emoji && (x.emoji.name || x.emoji.id), count: x.count })), pinned: !!m.pinned })), null, 2);
            ext = "json"; mime = "application/json";
          } else {
            const lines = ["Chat with " + name + " - exported " + stamp(Date.now()) + " - " + all.length + " messages", ""];
            for (const m of all) {
              const c = String(m.content || "").split("\n").join("\n    ");
              lines.push("[" + stamp(m.timestamp) + "] " + nameOf(m.author) + ": " + c + (m.edited_timestamp ? " (edited)" : ""));
              for (const a of (m.attachments || [])) lines.push("    [file] " + (a.filename || "") + " " + (a.url || ""));
              for (const e of (m.embeds || [])) { const u = e.url || (e.image && e.image.url) || (e.video && e.video.url); if (u && u !== m.content) lines.push("    [embed] " + u); }
              for (const x of (m.reactions || [])) lines.push("    [reaction] " + (x.emoji && x.emoji.name || "?") + " x" + x.count);
            }
            out = lines.join("\n"); ext = "txt"; mime = "text/plain";
          }
          const fname = ("Chat - " + name + " - " + new Date().toISOString().slice(0, 10) + "." + ext).replace(/[\\/:*?"<>|]/g, "_");
          const url = URL.createObjectURL(new Blob(["\uFEFF" + out], { type: mime + ";charset=utf-8" }));
          const a = document.createElement("a"); a.href = url; a.download = fname; a.style.display = "none"; document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 20000);
          showNote("Exported " + all.length + " messages: " + fname, true);
        } catch (e) { console.error("[Pluginium] export failed", e); showNote("Could not export the chat"); }
      };
      // for finding why a chat is not seen as muted: open the menu, then look in the Console (Ctrl+Shift+I) for "[Pluginium] mute check"
      const muteDiag = () => {
        try {
          const S = W.getStore("UserGuildSettingsStore"), cid = this._mcCh, out = { cid, muteSeen: isMuted() };
          if (!S) { console.log("[Pluginium] mute check: UserGuildSettingsStore not found", out); return; }
          const names = new Set(); let o = S;
          for (let i = 0; o && i < 4; i++, o = Object.getPrototypeOf(o)) Object.getOwnPropertyNames(o).forEach(n => names.add(n));
          out.methods = [...names].filter(n => /mute|override/i.test(n));
          out.res = {};
          for (const g of [null, "@me", "null"]) {
            const r = {};
            for (const n of out.methods) {
              if (!/^(is|get)/i.test(n) || typeof S[n] !== "function") continue;
              try { const v = S[n](g, cid); r[n] = v instanceof Set ? "Set has=" + v.has(cid) + " size=" + v.size : Array.isArray(v) ? "Array has=" + v.includes(cid) + " len=" + v.length : v && typeof v === "object" ? JSON.stringify(v).slice(0, 200) : v; } catch (e) { r[n] = "error"; }
            }
            out.res[String(g)] = r;
          }
          try { const CS = W.getStore("ChannelStore"), c = CS && CS.getChannel(cid); out.channel = c ? { type: c.type, guild: c.guild_id || null } : null; } catch (e) {}
          console.log("[Pluginium] mute check", out);
        } catch (e) { console.log("[Pluginium] mute check failed", e); }
      };
      const openHdrMenu = ev => {
        const { menu, item, place, show } = mkMenu(ev);
        muteDiag();
        const muted = isMuted(), blocked = isBlocked();
        const durations = () => {
          menu.textContent = "";
          for (const [t, sec] of [["15 minutes", 900], ["1 hour", 3600], ["8 hours", 28800], ["24 hours", 86400], ["Until I turn it back on", -1]]) menu.append(item("\uD83D\uDD15  " + t, () => { setMute(sec); closeMenu(); }));
          place();
        };
        menu.append(item("\uD83D\uDC64  Open profile", () => { closeMenu(); try { const P = W.getByKeys("openUserProfileModal"); P.openUserProfileModal({ userId: uid }); } catch (e) { showNote("Could not open the profile"); } }));
        // Unmute shows only while the chat is muted; Mute only while it is not
        if (muted) menu.append(item("\uD83D\uDD14  Unmute conversation", () => { setMute(0); closeMenu(); }), item("\uD83D\uDD15  Change mute time...", durations));
        else menu.append(item("\uD83D\uDD15  Mute conversation...", durations));
        menu.append(item("\uD83D\uDCE5  Export chat (.txt)", () => { closeMenu(); exportChat("txt"); }));
        menu.append(item("\uD83D\uDCE5  Export chat (.json)", () => { closeMenu(); exportChat("json"); }));
        menu.append(item("\uD83C\uDD94  Copy user ID", () => { copyText(String(uid)); showNote("User ID copied", true); closeMenu(); }));
        menu.append(blocked
          ? item("\u2705  Unblock user", () => { setBlock(false); closeMenu(); })
          : item("\u26D4  Block user", d => { if (d.dataset.sure) { setBlock(true); closeMenu(); } else { d.dataset.sure = "1"; d.textContent = "\u26A0  Click again to block"; } }, true));
        show();
      };
      let first = true, olderA = null, olderBusy = false;
      const render = () => {
        const cid = this._mcCh; if (!cid || !box.isConnected) return;
        const msgs = this.mcMsgs(cid), last = msgs[msgs.length - 1];
        const sig = msgs.length + ":" + (last ? last.id + "|" + String(last.content || "").length + "|" + ((last.attachments || []).length) + "|" + ((last.embeds || []).length) : "") + "#" + msgs.map(x => (x.reactions || []).map(r => r.count + (r.me ? "m" : "")).join(",")).join("|") + "#" + msgs.map(x => (x.pinned ? 1 : 0) + "" + ((x.editedTimestamp || x.edited_timestamp) ? 1 : 0) + String(x.content || "").length).join(",");
        if (sig === this._mcSig && !first) return;
        this._mcSig = sig;
        const stick = first || (!olderA && body.scrollHeight - body.scrollTop - body.clientHeight < 40);
        body.textContent = "";
        if (!msgs.length) body.append(mk("padding:10px 4px;color:var(--mp-th-l,#9fb0d8)", "No messages to show."));
        let lastDay = "";
        for (const m of msgs) {
          try {
            const dd = new Date(m.timestamp), dk2 = dd.toDateString();
            if (dk2 !== lastDay) {
              lastDay = dk2;
              body.append(mk("align-self:center;margin:6px 0 2px;padding:1px 10px;border-radius:9px;font-size:10px;font-weight:700;color:var(--mp-th-l,#aebbe6);background:rgba(255,255,255,.08)", dd.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })));
            }
          } catch (e) {}
          const mine = !!(me && m.author && m.author.id === me.id);
          const row = mk("display:flex;justify-content:" + (mine ? "flex-end" : "flex-start"));
          const b = mk("max-width:78%;padding:4px 8px;border-radius:9px;word-break:break-word;background:" + (mine ? "var(--mp-th,#2f5fd6)" : "rgba(255,255,255,.1)"));
          b.dir = "auto";
          let any = false;
          const lone = /^https?:\/\/\S+$/.test(String(m.content || "").trim()) && (m.embeds || []).some(e => e.video || e.image || e.thumbnail);
          try {
            const rf = m.referencedMessage || m.referenced_message, rm = rf && (rf.message || rf);
            if (rm && (rm.id || rm.content != null)) b.append(mk("margin-bottom:3px;padding:1px 6px;border-left:2px solid color-mix(in srgb,var(--mp-th-l,rgb(190,205,255)) 60%,transparent);font-size:10.5px;opacity:.8;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", "\u21AA " + authorName(rm) + ": " + String(rm.content || "[...]").slice(0, 60)));
          } catch (e) {}
          if (m.content && !lone) { const t = mk("white-space:pre-wrap"); fill(t, String(m.content)); b.append(t); any = true; }
          for (const a of (m.attachments || [])) {
            const url = a.proxy_url || a.proxyURL || a.url, ct = a.content_type || a.contentType || "", fn = a.filename || "file";
            if (url && (/^image\//.test(ct) || /\.(png|jpe?g|gif|webp)$/i.test(fn))) b.append(img(url, "display:block;max-width:220px;max-height:170px;border-radius:7px;margin-top:3px"));
            else b.append(mk("margin-top:3px", (/^video\//.test(ct) ? "\uD83C\uDFAC " : "\uD83D\uDCCE ") + fn));
            any = true;
          }
          for (const s of (m.stickerItems || m.sticker_items || [])) { b.append(img("https://media.discordapp.net/stickers/" + s.id + ".png?size=96", "display:block;width:90px;height:90px;margin-top:3px")); any = true; }
          for (const e of (m.embeds || [])) {
            const vid = e.video && (e.video.proxyURL || e.video.proxy_url || e.video.url);
            if (e.type === "gifv" && vid) {
              const v = document.createElement("video"); v.src = vid; v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
              v.style.cssText = "display:block;max-width:220px;max-height:170px;border-radius:7px;margin-top:3px"; b.append(v); any = true; continue;
            }
            const im = e.image || e.thumbnail, url = im && (im.proxyURL || im.proxy_url || im.url);
            if (url) { b.append(img(url, "display:block;max-width:220px;max-height:170px;border-radius:7px;margin-top:3px")); any = true; }
          }
          if (!any) b.append(document.createTextNode(m.type === 3 ? "\uD83D\uDCDE Call" : "[...]"));
          if ((m.reactions || []).length) {
            const rr = mk("display:flex;flex-wrap:wrap;gap:3px;margin-top:3px");
            for (const r of m.reactions) {
              const em = r.emoji || {};
              const rc = mk("display:inline-flex;align-items:center;gap:3px;padding:0 6px;height:18px;border-radius:9px;cursor:pointer;font-size:11px;border:1px solid " + (r.me ? "var(--mp-th-l,#7b9cff)" : "rgba(255,255,255,.18)") + ";background:" + (r.me ? "color-mix(in srgb,var(--mp-th,rgb(88,101,242)) 40%,transparent)" : "rgba(255,255,255,.08)"));
              if (em.id) rc.append(img("https://cdn.discordapp.com/emojis/" + em.id + (em.animated ? ".gif" : ".webp") + "?size=32", "width:14px;height:14px")); else rc.append(document.createTextNode(em.name || "?"));
              rc.append(document.createTextNode(String(r.count)));
              rc.title = r.me ? "Click to remove your reaction" : "Click to react too";
              rc.addEventListener("click", e => { e.stopPropagation(); react(m, { id: em.id || null, name: em.name }, !r.me); });
              rr.append(rc);
            }
            b.append(rr);
          }
          try {
            const dt = new Date(m.timestamp);
            const tm = mk("font-size:9px;opacity:.6;text-align:right;margin-top:1px;direction:ltr;unicode-bidi:isolate", (m.pinned ? "\uD83D\uDCCC " : "") + dt.toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" }) + "  " + dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ((m.editedTimestamp || m.edited_timestamp) ? "  (edited)" : ""));
            b.append(tm);
          } catch (e) {}
          row.addEventListener("contextmenu", e => { e.preventDefault(); e.stopPropagation(); openMenu(e, m, mine); });
          row.append(b); body.append(row);
        }
        if (olderA) { body.scrollTop = olderA.t + (body.scrollHeight - olderA.h); olderA = null; olderBusy = false; }
        else if (stick) body.scrollTop = body.scrollHeight;
        first = false;
      };
      this._mcRender = () => { hdr(); render(); };
      // scrolling to the top loads older messages
      body.addEventListener("scroll", () => {
        if (olderBusy || body.scrollTop > 30 || !this._mcCh) return;
        const cur = this.mcMsgs(this._mcCh); if (!cur.length) return;
        olderBusy = true; olderA = { h: body.scrollHeight, t: body.scrollTop };
        try { const F = W.getByKeys("fetchMessages"); if (F) F.fetchMessages({ channelId: this._mcCh, before: cur[0].id, limit: 30 }); } catch (e) {}
        this._mcMax = (this._mcMax || 40) + 30;
        setTimeout(() => { olderBusy = false; olderA = null; }, 1800);
      });

      input.addEventListener("keydown", e => {
        e.stopPropagation();
        if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(); }
        else if (e.key === "Escape") { if (replyTo || editing) { if (editing) input.value = ""; clearCtx(); } else this.mcClose(); }
      });
      input.addEventListener("paste", e => { const fs = e.clipboardData && e.clipboardData.files; if (fs && fs.length) { e.preventDefault(); upFiles([...fs]); } });
      box.addEventListener("dragover", e => { e.preventDefault(); });
      box.addEventListener("drop", e => { const fs = e.dataTransfer && e.dataTransfer.files; if (fs && fs.length) { e.preventDefault(); upFiles([...fs]); } });

      const go = c => {
        const cid = c && c.id ? c.id : c; if (!cid || !box.isConnected) return;
        this._mcCh = cid; this._mcSig = "";
        try { const F = W.getByKeys("fetchMessages"); if (F) F.fetchMessages({ channelId: cid, limit: 30 }); } catch (e) {}
        this._mcRender();
        this._mcTimer = setInterval(() => this._mcRender(), 1000);
        try { input.focus(); } catch (e) {}
      };
      hdr();
      let cid0 = cidHint || null;
      if (!cid0) { try { const CS = W.getStore("ChannelStore"); if (CS && typeof CS.getDMFromUserId === "function") cid0 = CS.getDMFromUserId(uid); } catch (e) {} }
      if (cid0) go(cid0);
      else {
        // the friend's DM is not in Discord's channel list (so no channel id yet): ask Discord for it, with a few ways to read the answer
        const fail = (why, e) => { console.error("[Pluginium] could not open the chat:", why, e); showNote("Could not open the chat"); };
        const viaRest = () => {
          const R = W.getByKeys("getAPIBaseURL", "post") || W.getByKeys("get", "post");
          if (!R) return fail("no REST module");
          Promise.resolve(R.post({ url: "/users/@me/channels", body: { recipient_id: uid } })).then(r => { const id = r && ((r.body && r.body.id) || r.id); if (id) go(id); else fail("no channel id in the answer", r); }).catch(e => fail("request failed", e));
        };
        let P = null; try { P = W.getByKeys("ensurePrivateChannel"); } catch (e) {}
        if (P && typeof P.ensurePrivateChannel === "function") { try { Promise.resolve(P.ensurePrivateChannel(uid)).then(id => ((id && id.id) || id) ? go(id) : viaRest()).catch(() => viaRest()); } catch (e) { viaRest(); } }
        else viaRest();
      }
    } catch (e) { console.error("[Pluginium] mini chat failed", e); }
  }

  frClose() {
    try {
      if (this._frPop) this._frPop.remove();
      this._frPop = null; this._frUI = null; this._frKind = null;
      if (this._frOut) document.removeEventListener("mousedown", this._frOut, true);
      if (this._frKey) document.removeEventListener("keydown", this._frKey, true);
      this._frOut = this._frKey = null;
    } catch (e) {}
    this.sdHov("pop", false);
  }

  // ==========================================================================
  // 13. SIDE BUBBLE: alerts for messages, friends and servers
  // ==========================================================================

  sdMsgSvg() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10l-5 4v-4H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/></svg>'; }

  sdSrvSvg() { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="6.5" rx="1.6"/><rect x="3" y="13.5" width="18" height="6.5" rx="1.6"/><path d="M7 7.25h.01M7 16.75h.01M11 7.25h6M11 16.75h6"/></svg>'; }

  sdRemove() { const d = document.getElementById("mp-side"); if (d) d.remove(); this.frClose(); }

  sdBuild() {
    const fr = this.h("button", { type: "button", className: "sd-fr", title: "Online friends", onclick: e => { e.stopPropagation(); this.frToggle(); } });
    fr.innerHTML = this.friendsSvg() + '<span class="mp-frn">' + (this._frCount == null ? "0" : this._frCount) + "</span>";
    const dm = this.h("button", { type: "button", className: "sd-dm", title: "New messages", onclick: e => { e.stopPropagation(); this.sdToggle("dm"); } });
    dm.innerHTML = this.sdMsgSvg();
    const sv = this.h("button", { type: "button", className: "sd-sv", title: "Chat in other servers", onclick: e => { e.stopPropagation(); this.sdToggle("sv"); } });
    sv.innerHTML = this.sdSrvSvg();
    const d = this.h("div", { id: "mp-side" }, fr, dm, sv);
    d.addEventListener("mouseenter", () => this.sdHov("over", true));
    d.addEventListener("mouseleave", () => this.sdHov("over", false));
    this.bubbleDragBind(d, "sd");
    return d;
  }

  // ---- light behind the card: where a bubble is hidden, a soft colored light marks its place (it follows the bubble). The mouse on the light brings the bubble out.
  bubShadowOn() { return this.settings.bubShadow !== false; }

  // every shape: name, look, movement, and a second layer with its own movement (the next wave, the spark of the neon). m(a) = the light's color at a%, I = brightness, col = the plain color.
  lights(m = () => "", I = 1, col = "") {
    const E = "ellipse closest-side,", R = "border-radius:50%;background:radial-gradient(" + E, fade = a => `mask:radial-gradient(${E}#000 ${a}%,transparent)`, soft = d => `linear-gradient(${d}deg,transparent,#000 28% 72%,transparent)`;
    const breathe = "mpLiB calc(3s*var(--q)) ease-in-out infinite alternate", wave = "mpLiW calc(5s*var(--q)) linear infinite", next = wave + " calc(-2.5s*var(--q))";
    const ring = `${R}${m(10)} 50%,${m(85)} 72%,transparent)`, sonar = `background:repeating-radial-gradient(${E}${m(80)} 0 2px,transparent 2px 11px);${fade(15)}`;
    return {
      sun: ["Sun", `${R}${m(85)},${m(45)} 45%,transparent)`, breathe],
      rays: ["Sun rays", `background:repeating-conic-gradient(${m(80)} 0 5deg,transparent 5deg 15deg),radial-gradient(${E}${m(70)},transparent 55%);${fade(25)}`, "mpLiR calc(50s*var(--q)) linear infinite"],
      ring: ["Halo ring", ring, wave, ring, next],
      beam: ["Beam", `background:linear-gradient(var(--a),${m(90)},${m(35)} 55%,transparent);${fade(35)}`, "mpLiS calc(4s*var(--q)) ease-in-out infinite alternate"],
      rect: ["Soft rectangle", `border-radius:16px;background:${m(70)};mask:${soft(90)} intersect,${soft(180)}`, breathe],
      neon: ["Sharp neon", `border:2px solid ${col};background:${m(10)};box-shadow:0 0 4px ${col},0 0 ${Math.round(12 * I)}px ${m(90)},0 0 ${Math.round(28 * I)}px ${m(60)},inset 0 0 8px ${m(70)}`, "none",
        `inset:0 auto auto 0;width:min(56px,50%);height:8px;background:radial-gradient(closest-side,#fff,${col} 45%,transparent);offset-path:border-box`, "mpLiG calc(7s*var(--q)) linear infinite"],
      sonar: ["Sonar rings", sonar, wave, sonar, next],
      flare: ["Star flare", `background:linear-gradient(90deg,transparent,${m(90)},transparent) center/100% 7% no-repeat,linear-gradient(transparent,${m(90)},transparent) center/7% 100% no-repeat,radial-gradient(${E}${m(80)},transparent 40%)`, "mpLiF calc(2.4s*var(--q)) ease-in-out infinite alternate"],
      aurora: ["Aurora", `background:radial-gradient(55% 45% at 30% 40%,${m(70)},transparent 70%),radial-gradient(50% 40% at 70% 60%,${m(60)},transparent 70%),radial-gradient(40% 50% at 50% 25%,${m(55)},transparent 70%);${fade(30)}`, "mpLiA calc(7s*var(--q)) ease-in-out infinite alternate"]
    };
  }

  bubShadowSync() {
    try {
      const on = this.bubShadowOn() && !document.hidden && !this._bdrag, hr = document.getElementById("mp-header")?.getBoundingClientRect();
      for (const [sid, bid, p, hid] of [
        ["mp-dk-shadow", "mp-dock", "dk", d => !this.dockHidden() && (this.settings.btnDock || "card") !== "card" && !d.classList.contains("on") && !d.classList.contains("live")],
        ["mp-sd-shadow", "mp-side", "sd", d => !d.classList.contains("shown")]
      ]) {
        const b = document.getElementById(bid), w = b ? b.offsetWidth : 0, h = b ? b.offsetHeight : 0; let sh = document.getElementById(sid);
        if (!(on && w > 4 && h > 4 && hid(b))) { if (sh) sh.style.display = "none"; continue; }
        if (!sh) { sh = this.h("div", { id: sid, className: "mp-bsh", style: "position:fixed;z-index:9989;pointer-events:none" }, this.h("i"), this.h("i")); document.body.append(sh); }
        let x = parseFloat(b.style.left), y = parseFloat(b.style.top); if (!isFinite(x) || !isFinite(y)) ({ left: x, top: y } = b.getBoundingClientRect());
        sh.style.display = "";
        this.bubLightPlace(sh, p, x, y, w, h, hr); this.bubLightLook(sh, p);
      }
    } catch (e) { console.debug("[Pluginium] light behind the card", e); }
  }

  // where the light is and how big; the card covers its middle. Written only when something moved.
  bubLightPlace(sh, p, x, y, w, h, hr) {
    const S = this.settings, k = S[p + "ShSize"] / 100, out = S[p + "ShOut"] / 100, deep = t => Math.round((t + 2 * Math.round(t * .9)) * k), near = (v, a, b) => Math.min(Math.max(v, a), b);
    const pad = 2 * Math.round(Math.min(w, h) * .9), card = hr && hr.width > 0 && hr.height > 0;
    let cx = x + w / 2, cy = y + h / 2, bw = Math.round((w + pad) * k), bh = Math.round((h + pad) * k), ang = 0;
    if (card) {
      const dx = cx - near(cx, hr.left, hr.right), dy = cy - near(cy, hr.top, hr.bottom);
      ang = Math.round(Math.atan2(cx - (hr.left + hr.right) / 2, (hr.top + hr.bottom) / 2 - cy) * 180 / Math.PI); // pointing away from the card
      if (dx || dy) { // same thickness and same distance from the card's edge for both bubbles, so one value moves them together
        const T = Math.max(...["mp-dock", "mp-side"].map(id => { const e = document.getElementById(id); return e ? Math.min(e.offsetWidth, e.offsetHeight) : 0; })), far = T / 2 * out;
        if (Math.abs(dx) >= Math.abs(dy)) { cx = dx < 0 ? hr.left - far : hr.right + far; bw = deep(T); } else { cy = dy < 0 ? hr.top - far : hr.bottom + far; bh = deep(T); }
      }
    }
    if (S[p + "ShShape"] === "rays") bw = bh = Math.max(bw, bh); // rays need a round box
    const l = Math.round(cx - bw / 2), t = Math.round(cy - bh / 2), c = S.bubShadowCut + 1; // Card edge: the card hides that much more
    const clip = card ? `path(evenodd,"M-3000-3000H3000V3000H-3000zM${Math.round(hr.left - l) - c} ${Math.round(hr.top - t) - c}H${Math.round(hr.right - l) + c}V${Math.round(hr.bottom - t) + c}H${Math.round(hr.left - l) - c}z")` : "none";
    const key = [l, t, bw, bh, ang, clip].join(); if (sh._place === key) return; sh._place = key;
    Object.assign(sh.style, { left: l + "px", top: t + "px", width: bw + "px", height: bh + "px", clipPath: clip }); sh.style.setProperty("--a", ang + "deg");
  }

  // its shape, color, brightness and movement. Written only when one of them changed, so the movement never starts again by itself.
  bubLightLook(sh, p) {
    const S = this.settings, [name, mode, hex, op, move] = ["Shape", "Col", "Hex", "Op", "Move"].map(k => S[p + "Sh" + k]);
    const col = mode === "custom" ? hex : mode === "accent" ? this.c("accent") : "var(--mp-th,#2f7bff)", key = [name, col, op, move].join(); // theme: a blue theme keeps blue
    if (sh._look === key) return; sh._look = key;
    const I = op / 100, m = a => { let left = 1; for (let r = I; r > .001; r--) left *= 1 - a / 100 * Math.min(1, r); return `color-mix(in srgb,${col} ${((1 - left) * 100).toFixed(1)}%,transparent)`; }; // over 100% the light is stacked
    const [, css, an, css2, an2] = this.lights(m, I, col)[name], still = move === "off", [a, b] = sh.children, base = "position:absolute;inset:0;box-sizing:border-box;";
    sh.style.setProperty("--q", move === "fast" ? .35 : 1);
    a.style.cssText = base + css + ";animation:" + (still ? "none" : an); b.style.cssText = css2 && !still ? base + css2 + ";animation:" + an2 : "display:none";
  }

  // the side bubble shows while the mouse is over the card, near / over the bubble, or its list is open (it slides out from the card's side)
  sdHov(k, v) {
    this._sdH = this._sdH || {}; this._sdH[k] = v; clearTimeout(this._sdT);
    if (v) this.sdApply(); else this._sdT = setTimeout(() => this.sdApply(), 380);
  }

  sdApply() {
    const d = document.getElementById("mp-side"); if (!d) return;
    const H = this._sdH || {};
    d.classList.toggle("shown", !!(H.card || H.over || H.near || this._frPop || this._bdrag || this._bubPin));
    this.bubShadowSync();
  }

  sdNear(e) {
    try { this.dockNear(e); } catch (er) { console.debug("[Pluginium] buttons bubble", er); }
    const d = document.getElementById("mp-side"); if (!d) return;
    const x = parseFloat(d.style.left), y = parseFloat(d.style.top); if (!isFinite(x) || !isFinite(y)) return;
    const p = this.bubShadowOn() ? 2 : 24, w = d.offsetWidth, h = d.offsetHeight;
    const near = e.clientX >= x - p && e.clientX <= x + w + p && e.clientY >= y - p && e.clientY <= y + h + p;
    if (near !== !!(this._sdH && this._sdH.near)) this.sdHov("near", near);
    const hd = document.getElementById("mp-header"), card = !this.bubShadowOn() && !!(hd && hd.matches(":hover"));
    if (card !== !!(this._sdH && this._sdH.card)) this.sdHov("card", card);
  }

  // the picture takes the Accent color of the chosen Pluginium theme (falls back to Discord's brand color)
  sdThemeRgb() {
    if (this._utRgb) return this._utRgb; // a downloaded theme is on: its color
    const cs = getComputedStyle(document.documentElement);
    const rd = raw => {
      try {
        raw = String(raw || "").trim(); if (!raw) return null;
        const K = this._rgbK || (this._rgbK = new Map()); if (K.has(raw)) return K.get(raw); if (K.size > 200) K.clear(); // adding an element makes Discord work out its whole style again: once for each color is enough
        const t = document.createElement("span"); t.style.display = "none"; t.style.color = raw;
        if (!t.style.color) return null;
        document.body.appendChild(t); const c = getComputedStyle(t).color; t.remove();
        let m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(c);
        if (m) m = [m[1] / 255, m[2] / 255, m[3] / 255].map(Number);
        else { m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(c); m = m ? [m[1], m[2], m[3]].map(Number) : null; }
        K.set(raw, m); return m;
      } catch (e) { return null; }
    };
    const acc = rd(this.c("accent"));
    if (this.settings.discordTheme === "colors") return acc; // Pluginium recolors Discord: its Accent is the theme color
    // another theme (CSS) is active when Discord's own brand color is not the default blurple
    for (const v of ["--brand-500", "--brand-experiment"]) {
      const r = rd(cs.getPropertyValue(v));
      if (r && !(Math.abs(r[0] * 255 - 88) < 8 && Math.abs(r[1] * 255 - 101) < 8 && Math.abs(r[2] * 255 - 242) < 8)) return r;
    }
    return acc;
  }

  // picture filter that turns the blue / purple art into the theme color (blue themes keep the original art)
  themeFlt() {
    const rgb = this.sdThemeRgb();
    if (!rgb) return "";
    const [r, g, b] = rgb, mx = Math.max(r, g, b), df = mx - Math.min(r, g, b), s = mx ? df / mx : 0;
    let h = 0;
    if (df) h = mx === r ? ((g - b) / df) % 6 : mx === g ? (b - r) / df + 2 : (r - g) / df + 4;
    h = Math.round(((h * 60) + 360) % 360);
    if (s < 0.2) return "grayscale(1) brightness(1.1)";
    if (Math.abs(h - 222) <= 25) return "hue-rotate(" + (h - 222) + "deg)";
    return "grayscale(1) sepia(1) hue-rotate(" + (h - 35) + "deg) saturate(" + (2.2 + s * 1.6).toFixed(2) + ") brightness(1.15)";
  }

  sdTheme(d) {
    this.artTheme();
  }

  // theme color as rgb() for the frames ("" = a blue theme: keep the original blue)
  themeCol() {
    const rgb = this.sdThemeRgb(); if (!rgb) return "";
    const [r, g, b] = rgb, mx = Math.max(r, g, b), df = mx - Math.min(r, g, b), s = mx ? df / mx : 0;
    let h = 0;
    if (df) h = mx === r ? ((g - b) / df) % 6 : mx === g ? (b - r) / df + 2 : (r - g) / df + 4;
    h = Math.round(((h * 60) + 360) % 360);
    if (s >= 0.2 && Math.abs(h - 222) <= 25) return "";
    return "rgb(" + Math.round(r * 255) + "," + Math.round(g * 255) + "," + Math.round(b * 255) + ")";
  }


  artRepaint() {
    try {
      clearTimeout(this._arT1); clearTimeout(this._arT2);
      const kick = () => {
        const f = document.querySelector("#mp-header .mp-frame"); if (!f) return;
        f.style.filter = "none";
        requestAnimationFrame(() => requestAnimationFrame(() => { f.style.filter = ""; }));
      };
      this._arT1 = setTimeout(kick, 80);
      this._arT2 = setTimeout(kick, 500); // the system overlay may give the focus back a little later
    } catch (e) { console.debug("[Pluginium] art repaint", e); }
  }

  artTheme(force) {
    try {
      let f = this.themeFlt() || "brightness(1)", th = this.themeCol(), key = f + "|" + th;
      const st = document.documentElement.style;
      let held = false;
      // Discord's own colors can flicker for a moment when the window is minimized, captured or loses focus, which made the card jump back to blue.
      // So a change found by the 1-second tick must be seen 3 times in a row, and never while the window is hidden / without focus (a change you make in settings is applied at once).
      if (!force && this._artF && key !== this._artF) {
        let ok = false;
        if (!document.hidden && document.hasFocus()) {
          if (key !== this._artPend) { this._artPend = key; this._artPendN = 1; }
          else if (++this._artPendN >= 3) ok = true;
        }
        if (!ok) { held = true; if (this._artAcc) { f = this._artAcc.f; th = this._artAcc.th; key = this._artF; } } // keep the last accepted color (still re-applied below if it was wiped)
      }
      if (!held) this._artPend = null;
      // skip only when the value is still really set on <html> (Discord can wipe inline styles on focus change / screenshot)
      if (key === this._artF && st.getPropertyValue("--mp-art-flt") === f) return;
      this._artF = key; this._artAcc = { f, th };
      const mix = (c, p, w) => "color-mix(in srgb," + c + " " + p + "%," + w + ")";
      const V = { "--mp-art-flt": f, "--mp-th": th, "--mp-th-l": th && mix(th, 72, "#fff"), "--mp-th-xl": th && mix(th, 50, "#fff"), "--mp-th-d": th && mix(th, 68, "#000"), "--mp-th-s": th && mix(th, 70, "#000"), "--mp-th-g": th, "--mp-th-ln": th && mix(mix(th, 50, "#fff"), 55, "transparent") };
      for (const k in V) { if (V[k]) st.setProperty(k, V[k]); else st.removeProperty(k); }
    } catch (e) { console.debug("[Pluginium] art theme", e); }
  }

  sdSync(el) {
    try {
      if (!this._sdDm) { this._sdDm = new Map(); this._sdSv = new Map(); }
      el = el || document.getElementById("mp-header");
      if (!el) { this.sdRemove(); return; }
      this.sdPrune();
      let d = document.getElementById("mp-side");
      if (!d) { d = this.sdBuild(); document.body.append(d); }
      const sq = true;
      d.classList.remove("d3"); d.classList.toggle("sq", sq); d.classList.toggle("rd", this.settings.bubShape === "round");
      const nd = this.sdDms().length, ns = [...this._sdSv.values()].filter(g => !g.seen).length;
      const dm = d.querySelector(".sd-dm"), sv = d.querySelector(".sd-sv");
      dm.classList.toggle("lit", nd > 0); sv.classList.toggle("lit", !this._svOff && [...this._sdSv.values()].some(g => !g.seen));
      sv.classList.toggle("ment", !this._svOff && [...this._sdSv.values()].some(g => g.mention && !g.seen));
      dm.title = nd ? "New messages from " + nd + " chat" + (nd > 1 ? "s" : "") + " (click for names)" : "No new messages";
      sv.title = ns ? "New chat in " + ns + " other server" + (ns > 1 ? "s" : "") + " (click for names)" : "No new chat in other servers";
      const fb = d.querySelector(".sd-fr");
      fb.classList.remove("off");
      fb.classList.toggle("lit", this.frUn().size > 0);
      const fn = fb.querySelector(".mp-frn"), t = this._frCount == null ? "0" : String(this._frCount);
      if (fn && fn.textContent !== t) fn.textContent = t;
      const lit = ["fr", "dm", "sv"].filter(k => d.querySelector(".sd-" + k).classList.contains("lit"));
      const hz = this.sdLayNow() === "h"; // wide: the three plates in a row
      d.classList.toggle("hz", hz);
      d.classList.toggle("alert", lit.length > 0);
      d.style.setProperty("--sd-op", String(Math.min(100, Math.max(20, Number(this.settings.sdOpacity) || 100)) / 100));
      this.sdTheme(d);
      this.sdApply();
      this.sdPlace();
      this.sdListRender();
    } catch (e) { console.debug("[Pluginium] side bubble", e); }
  }

  // automatic shape of a bubble: beside the card it stands up, above or below it lies down; inside the card it lies down unless it is clearly nearer a side edge
  bubbleShapeAt(pt, dk) {
    const hdr = document.getElementById("mp-header"); if (!hdr) return "h";
    const r = hdr.getBoundingClientRect();
    if (pt.x < r.left || pt.x > r.right) return "v";
    if (pt.y < r.top || pt.y > r.bottom) return "h";
    const dx = Math.min(pt.x - r.left, r.right - pt.x), dy = Math.min(pt.y - r.top, r.bottom - pt.y);
    return dx + dk < dy ? "v" : "h";
  }

  // the shape the side bubble has now: the Layout choice, or (automatic) what was worked out when it was last dropped (first: standing up, left of the card)
  sdLayNow() { const l = this.settings.bubLay; return l === "v" || l === "h" ? l : (this.settings.sdAutoLay || "v"); }

  // after a drag: the shape follows where the bubble was dropped, and the bubble stays exactly where it is
  sdDropAuto() {
    try {
      const d = document.getElementById("mp-side");
      if (d && !["v", "h"].includes(this.settings.bubLay)) {
        const x = parseFloat(d.style.left), y = parseFloat(d.style.top), w = d.offsetWidth, h = d.offsetHeight;
        if ([x, y, w, h].every(isFinite)) {
          const cx = x + w / 2, cy = y + h / 2, nl = this.bubbleShapeAt({ x: cx, y: cy }, Math.min(w, h));
          if (nl !== this.sdLayNow()) {
            this.settings.sdAutoLay = nl; this.sdSync();
            const x2 = parseFloat(d.style.left), y2 = parseFloat(d.style.top), w2 = d.offsetWidth, h2 = d.offsetHeight;
            this.settings.sdX = Math.round((Number(this.settings.sdX) || 0) + cx - (x2 + w2 / 2));
            this.settings.sdY = Math.round((Number(this.settings.sdY) || 0) + cy - (y2 + h2 / 2));
            this.save();
          }
        }
      }
    } catch (e) { console.debug("[Pluginium] side bubble", e); }
    this.sdPlace(); this.sdApply();
  }

  // the card moved or changed size: the bubbles go with it; a dragged one keeps its distance from the nearest card edge (o = the card before)
  bubKeep(o, r) {
    [["mp-dock", "dkX", "dkY", () => this.dockPlace()], ["mp-side", "sdX", "sdY", () => this.sdPlace()]].forEach(([id, kx, ky, place]) => {
      const d = document.getElementById(id); if (!d) return;
      const bx = d._kbx, by = d._kby, cx = parseFloat(d.style.left) + d.offsetWidth / 2, cy = parseFloat(d.style.top) + d.offsetHeight / 2;
      place(); d._kbx = d._bx; d._kby = d._by;
      if (!o || this._bdrag || !isFinite(bx + by + cx + cy) || (!Number(this.settings[kx]) && !Number(this.settings[ky]))) return;
      const dw = r.width - o.width, dh = r.height - o.height;
      if (Math.abs(dw) < 0.5 && Math.abs(dh) < 0.5) return;
      this.settings[kx] = (Number(this.settings[kx]) || 0) + (r.left - o.left) + (cx > o.left + o.width / 2 ? dw : 0) - (d._bx - bx);
      this.settings[ky] = (Number(this.settings[ky]) || 0) + (r.top - o.top) + (cy > o.top + o.height / 2 ? dh : 0) - (d._by - by);
      place(); this.save();
    });
  }

  // --g = the space between the bubble and the card edge it slides out from, so it comes from under the card
  bubGap(d, x, y, r) {
    const w = d.offsetWidth, h = d.offsetHeight, ox = x < r.right && x + w > r.left, oy = y < r.bottom && y + h > r.top;
    if (!this._bdrag) {
      if (oy && x + w <= r.left + 2) d.dataset.out = "l";
      else if (oy && x >= r.right - 2) d.dataset.out = "r";
      else if (ox && y + h <= r.top + 2) d.dataset.out = "u";
      else if (ox && y >= r.bottom - 2) d.dataset.out = "d";
    }
    const o = d.dataset.out;
    const g = o === "l" ? r.left - x - w : o === "r" ? x - r.right : o === "u" ? r.top - y - h : o === "d" ? y - r.bottom : 0;
    d.style.setProperty("--g", Math.max(0, Math.round(g)) + "px");
  }

  sdPlace() {
    const hdr = document.getElementById("mp-header"), d = document.getElementById("mp-side"); if (!hdr || !d) return;
    const r = hdr.getBoundingClientRect(), w = d.offsetWidth, h = d.offsetHeight;
    let off = 0;
    try { const fw = hdr.querySelector(".mp-fw"); if (fw) off = Math.max(0, fw.getBoundingClientRect().top - r.top); } catch (e) { console.debug("[Pluginium] side bubble", e); }
    const hz = d.classList.contains("hz");
    const bx = hz ? r.left + 4 : r.left - w, by = hz ? r.top - h - 3 : r.top + off; // wide: above the card, from its left edge
    d._bx = bx; d._by = by; // the preset spot: a dragged place is kept as an offset from it
    const x = Math.min(Math.max(2, bx + (Number(this.settings.sdX) || 0)), Math.max(2, window.innerWidth - w - 2));
    const y = Math.min(Math.max(2, by + (Number(this.settings.sdY) || 0)), Math.max(2, window.innerHeight - h - 2));
    d.style.left = Math.round(x) + "px"; d.style.top = Math.round(y) + "px";
    // which way it slides out: toward the side of the card it sits on (kept while it is being dragged)
    if (!this._bdrag) {
      const dx = (x + w / 2) - (r.left + r.right) / 2, dy = (y + h / 2) - (r.top + r.bottom) / 2;
      const nx = dx / ((r.right - r.left) / 2 + w / 2), ny = dy / ((r.bottom - r.top) / 2 + h / 2);
      d.dataset.out = Math.abs(nx) >= Math.abs(ny) ? (dx < 0 ? "l" : "r") : (dy < 0 ? "u" : "d");
    }
    this.bubGap(d, x, y, r);
  }

  sdPopPlace(pop, btn) {
    const r = btn.getBoundingClientRect(), pw = pop.offsetWidth || 210, ph = pop.offsetHeight;
    let x = r.left - pw - 6; if (x < 8) x = r.right + 6;
    pop.style.left = Math.round(Math.max(8, Math.min(x, window.innerWidth - pw - 8))) + "px";
    pop.style.top = Math.round(Math.max(8, Math.min(r.top, window.innerHeight - ph - 8))) + "px";
  }

  // read new messages from Discord's own message events on your PC (nothing is saved or sent anywhere)
  sdStart(n) {
    n = n || 0;
    const retry = why => { if (n < 10) { clearTimeout(this._sdRetry); this._sdRetry = setTimeout(() => this.sdStart(n + 1), 2000); } else console.warn("[Pluginium] side bubble could not start:", why); };
    try {
      this._sdDm = this._sdDm || new Map(); this._sdSv = this._sdSv || new Map();
      const W = this.api.Webpack, user = W.getStore("UserStore");
      this._sdSt = { user, selCh: W.getStore("SelectedChannelStore"), selG: W.getStore("SelectedGuildStore"), guild: W.getStore("GuildStore"), mute: W.getStore("UserGuildSettingsStore"), rel: W.getStore("RelationshipStore"), chan: W.getStore("ChannelStore"), mem: W.getStore("GuildMemberStore") };
      const disp = W.getByKeys("subscribe", "unsubscribe", "dispatch") || (user && user._dispatcher) || null;
      if (!user || !this._sdSt.selCh || !this._sdSt.selG || !this._sdSt.guild || !disp || typeof disp.subscribe !== "function") { retry("Discord is not ready yet"); return; }
      if (this._sdDisp) return;
      this._sdDisp = disp; this._sdOnMsg = ev => this.sdOnMsg(ev);
      this._sdOnSel = () => setTimeout(() => this.sdSync(), 150);
      this._sdFocus = () => this.sdSync();
      disp.subscribe("MESSAGE_CREATE", this._sdOnMsg);
      disp.subscribe("CHANNEL_SELECT", this._sdOnSel);
      window.addEventListener("focus", this._sdFocus);
    } catch (e) { console.debug("[Pluginium] side bubble start", e); retry(e); }
  }

  sdStop() {
    clearInterval(this._bshT); this._bshT = null;
    try { for (const id of ["mp-dk-shadow", "mp-sd-shadow"]) { const e = document.getElementById(id); if (e) e.remove(); } } catch (e) { console.debug("[Pluginium] bubble shadow stop", e); }
    clearTimeout(this._sdRetry); clearTimeout(this._sdT); cancelAnimationFrame(this._sdRaf);
    try { document.removeEventListener("mousemove", this._onSdMove); } catch (e) { console.debug("[Pluginium] side bubble stop", e); }
    try { if (this._sdDisp && this._sdOnMsg) this._sdDisp.unsubscribe("MESSAGE_CREATE", this._sdOnMsg); } catch (e) { console.debug("[Pluginium] side bubble stop", e); }
    try { if (this._sdDisp && this._sdOnSel) this._sdDisp.unsubscribe("CHANNEL_SELECT", this._sdOnSel); } catch (e) { console.debug("[Pluginium] side bubble stop", e); }
    try { if (this._sdFocus) window.removeEventListener("focus", this._sdFocus); } catch (e) { console.debug("[Pluginium] side bubble", e); }
    this._sdDisp = this._sdOnMsg = this._sdOnSel = this._sdFocus = null;
    try { if (this._sdDm) this._sdDm.clear(); if (this._sdSv) this._sdSv.clear(); if (this._frUnread) this._frUnread.clear(); } catch (e) { console.debug("[Pluginium] side bubble", e); }
  }

  sdMuted(gid, cid) {
    try {
      const u = this._sdSt && this._sdSt.mute; if (!u) return false;
      if (gid && typeof u.isMuted === "function" && u.isMuted(gid)) return true;
      if (typeof u.isChannelMuted === "function" && u.isChannelMuted(gid || null, cid)) return true;
    } catch (e) { console.debug("[Pluginium] side bubble", e); }
    return false;
  }

  // every private chat with a new message: friends (also on the friends icon) and others
  sdDms() {
    return [...(this._sdDm || new Map()).values(), ...[...this.frUn()].map(([uid, v]) => ({ name: v.name, t: v.t, uid, cid: v.cid }))];
  }

  sdOnMsg(ev) {
    try {
      const m = ev && ev.message; if (!m || ev.optimistic || !m.author || !m.channel_id) return;
      const S = this._sdSt; if (!S) return;
      const me = S.user.getCurrentUser(); if (me && m.author.id === me.id) return;
      try { if (S.rel && ((typeof S.rel.isBlocked === "function" && S.rel.isBlocked(m.author.id)) || (typeof S.rel.isIgnored === "function" && S.rel.isIgnored(m.author.id)))) return; } catch (e) { console.debug("[Pluginium] side bubble", e); }
      if (!this._sdDm) { this._sdDm = new Map(); this._sdSv = new Map(); }
      if (!m.guild_id) {
        if (document.hasFocus() && S.selCh.getChannelId() === m.channel_id) return;
        if (this._mcCh && this._mcCh === m.channel_id && document.getElementById("mp-minichat")) return;
        if (this.sdMuted(null, m.channel_id)) return;
        const nm = String(m.author.global_name || m.author.username || "?");
        const ch = S.chan && S.chan.getChannel ? S.chan.getChannel(m.channel_id) : null;
        const isFr = (!ch || ch.type === 1) && S.rel && typeof S.rel.isFriend === "function" && S.rel.isFriend(m.author.id);
        if (isFr) {
          const U = this.frUn();
          U.set(m.author.id, { name: nm, uname: String(m.author.username || ""), cid: m.channel_id, t: Date.now() });
          if (U.size > 40) U.delete(U.keys().next().value);
        } else {
          this._sdDm.set(m.channel_id, { name: nm, t: Date.now(), uid: m.author.id, cid: m.channel_id });
          if (this._sdDm.size > 40) this._sdDm.delete(this._sdDm.keys().next().value);
        }
      } else {
        const here = document.hasFocus() && m.guild_id === S.selG.getGuildId();
        if (here && m.channel_id === S.selCh.getChannelId()) return;
        let direct = false, ment = false;
        try {
          if (me && Array.isArray(m.mentions) && m.mentions.some(u => ((u && u.id) || u) === me.id)) direct = true;
          if (!direct && me && S.mem && Array.isArray(m.mention_roles) && m.mention_roles.length) {
            const mb = S.mem.getMember(m.guild_id, me.id);
            if (mb && mb.roles && m.mention_roles.some(r => mb.roles.includes(r))) direct = true;
          }
          ment = direct || !!m.mention_everyone;
        } catch (e) { console.debug("[Pluginium] side bubble", e); }
        const g = S.guild.getGuild(m.guild_id);
        const ch = S.chan && S.chan.getChannel ? S.chan.getChannel(m.channel_id) : null;
        // alert ONLY for: a mention of you / your role, @everyone / @here, or a message in the server's general chat
        const chName = String((ch && ch.name) || "").toLowerCase();
        const isGen = !!(g && g.systemChannelId && g.systemChannelId === m.channel_id) || /general|\u0639\u0627\u0645|\u0627\u0644\u0634\u0627\u062a|main[-_ ]?chat/.test(chName);
        if (!ment && (here || !isGen)) return; // in the open server only a mention from another room counts
        if (!ment && this.sdMuted(m.guild_id, m.channel_id)) return; // a mention or @everyone shows even in a muted server
        const prev = this._sdSv.get(m.guild_id) || { chans: new Map(), mention: false };
        if (prev.seen) { prev.mention = false; prev.chans.clear(); }
        prev.seen = false; prev.gid = m.guild_id;
        const pc = prev.chans.get(m.channel_id) || {};
        prev.chans.set(m.channel_id, { name: "# " + String((ch && ch.name) || "channel"), mention: !!(pc.mention || ment), t: Date.now() });
        if (prev.chans.size > 8) prev.chans.delete(prev.chans.keys().next().value);
        prev.name = String((g && g.name) || "Server"); prev.t = Date.now(); prev.mention = !!(prev.mention || ment);
        this._sdSv.set(m.guild_id, prev);
        if (this._sdSv.size > 40) this._sdSv.delete(this._sdSv.keys().next().value);
      }
      this.sdSync();
    } catch (e) { console.debug("[Pluginium] side bubble", e); }
  }

  // opening that chat / that server turns its light off
  sdPrune() {
    try {
      if (!document.hasFocus() || !this._sdSt) return;
      const cid = this._sdSt.selCh.getChannelId(), gid = this._sdSt.selG.getGuildId();
      if (cid) { this._sdDm.delete(cid); for (const [u, v] of [...this.frUn()]) if (v.cid === cid) this.frUn().delete(u); }
      const g = gid && this._sdSv.get(gid);
      if (g) { // the open server: only mentions in rooms not opened yet stay
        for (const [c, v] of [...g.chans]) if (c === cid || !v.mention) g.chans.delete(c);
        g.mention = g.chans.size > 0;
        if (!g.mention) this._sdSv.delete(gid);
      }
    } catch (e) { console.debug("[Pluginium] side bubble", e); }
  }

  sdToggle(kind) {
    if (this._frPop && this._frKind === kind) { this.frClose(); return; }
    this.frClose();
    const btn = document.querySelector("#mp-side .sd-" + kind); if (!btn) return;
    const mk = (css, text) => { const d = document.createElement("div"); d.style.cssText = css; if (text != null) d.textContent = text; return d; };
    const pop = document.createElement("div"); pop.id = "mp-frpop";
    pop.style.cssText = "position:fixed;z-index:100000;width:210px;max-height:340px;display:flex;flex-direction:column;overflow:hidden;border-radius:11px;border:1px solid var(--mp-th,#4b5fd6);background:linear-gradient(180deg,color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(16,22,52)) 14%,rgb(16,22,52)) 98%,transparent),color-mix(in srgb,color-mix(in srgb,var(--mp-th,rgb(6,9,22)) 10%,rgb(6,9,22)) 98%,transparent));color:#e8ecfa;box-shadow:0 10px 26px rgba(0,0,0,.65),0 0 14px color-mix(in srgb,var(--mp-th-xl,rgb(225,240,255)) 35%,transparent);font:12px/1.25 var(--font-primary,system-ui),sans-serif";
    const head = mk("padding:6px 9px;font-weight:800;font-size:11.5px;border-bottom:1px solid color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 30%,transparent);background:linear-gradient(90deg,color-mix(in srgb,var(--mp-th-xl,rgb(225,240,255)) 20%,transparent),color-mix(in srgb,var(--mp-th,rgb(47,123,255)) 20%,transparent))", kind === "dm" ? "New messages" : "Server Alerts");
    const body = mk("overflow-y:auto;padding:3px 0 5px;flex:1 1 auto");
    head.style.display = "flex"; head.style.alignItems = "center"; head.style.justifyContent = "space-between"; head.style.gap = "6px";
    const ra = document.createElement("button"); ra.type = "button"; ra.textContent = "✔"; ra.setAttribute("aria-label", "Read All"); ra.title = "Read All";
    ra.style.cssText = "flex:none;cursor:pointer;border:none;border-radius:6px;background:none;color:#e8ecfa;font:700 11px/1 var(--font-primary,system-ui),sans-serif;padding:3px 6px";
    ra.addEventListener("click", e => { e.stopPropagation(); if (kind === "dm") { this._sdDm.clear(); this.frUn().clear(); } else this._sdSv.clear(); this.sdSync(); this.sdListRender(); });
    head.append(ra);
    if (kind === "sv") { const ma = document.createElement("button"); ma.type = "button"; ma.setAttribute("aria-label", "Mute Alerts"); ma.style.cssText = ra.style.cssText + ";position:relative"; const paint = () => { const off = !!this._svOff; ma.textContent = "🔔"; ma.title = off ? "Alerts OFF (no light / no sound) - click to turn on" : "Alerts ON - click to turn off the light"; if (off) { const sl = document.createElement("span"); sl.style.cssText = "position:absolute;left:50%;top:50%;width:18px;height:2px;background:#ff3b3b;border-radius:1px;transform:translate(-50%,-50%) rotate(-45deg);pointer-events:none;box-shadow:0 0 0 1px rgba(0,0,0,.45)"; ma.append(sl); } }; paint();
      ma.addEventListener("click", e => { e.stopPropagation(); this._svOff = !this._svOff; paint(); this.sdSync(); this.sdListRender(); });
      ra.style.marginLeft = "auto"; head.insertBefore(ma, ra); ra.style.marginLeft = "0"; ma.style.marginLeft = "auto"; }
    pop.append(head, body);
    this._frPop = pop; this._frUI = { head, body }; this._frKind = kind;
    document.body.appendChild(pop);
    this.sdListRender();
    this.sdPopPlace(pop, btn);
    if (kind === "sv") { for (const g of this._sdSv.values()) g.seen = true; this.sdSync(); }
    this._frOut = e => { if (!pop.contains(e.target) && !(e.target.closest && e.target.closest("#mp-side button, #mp-minichat, #mp-mcmenu"))) this.frClose(); };
    this._frKey = e => { if (e.key === "Escape") this.frClose(); };
    document.addEventListener("mousedown", this._frOut, true);
    document.addEventListener("keydown", this._frKey, true);
  }

  // go to a server (and a channel in it)
  sdGo(gid, cid) {
    try {
      const W = this.api.Webpack;
      const N = W.getByKeys("transitionTo");
      const fn = (N && typeof N.transitionTo === "function") ? N.transitionTo.bind(N) : W.getModule(m => typeof m === "function" && String(m).includes("transitionTo - Transitioning to"), { searchExports: true });
      if (!fn) { console.warn("[Pluginium] could not find Discord's navigation function"); return; }
      fn("/channels/" + gid + (cid ? "/" + cid : ""));
      this._sdSv.delete(gid); this.frClose(); this.sdSync();
    } catch (e) { console.error("[Pluginium] could not open the server / channel", e); }
  }

  sdListRender() {
    const U = this._frUI, k = this._frKind; if (!this._frPop || !U || (k !== "dm" && k !== "sv")) return;
    const mk = (css, text) => { const d = document.createElement("div"); d.style.cssText = css; if (text != null) d.textContent = text; return d; };
    const items = (k === "dm" ? this.sdDms() : [...this._sdSv.values()]).sort((a, b) => b.t - a.t), col = k === "dm" ? "#ff9a3c" : "#00e5ff"; { const ra = U.head.querySelector('[aria-label="Read All"]'), ma = U.head.querySelector('[aria-label="Mute Alerts"]'); if (ra) ra.style.color = items.length ? "#ff5a5a" : "#3ddc84"; }
    U.body.textContent = "";
    if (!items.length) { U.body.append(mk("padding:10px 12px;color:var(--mp-th-l,#9fb0d8)", k === "dm" ? "No new messages." : "No new chat in other servers.")); return; }
    for (const it of items) {
      const row = mk("display:flex;align-items:center;gap:7px;padding:2px 9px");
      row.append(mk("flex:none;width:7px;height:7px;border-radius:50%;background:" + col + ";box-shadow:0 0 4px " + col), mk("min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", it.name));
      row.title = it.name;
      if (k === "dm" && it.uid) {
        row.style.cursor = "pointer";
        row.addEventListener("mouseenter", () => { row.style.background = "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 18%,transparent)"; });
        row.addEventListener("mouseleave", () => { row.style.background = ""; });
        row.addEventListener("click", e => { e.stopPropagation(); this._sdDm.delete(it.cid); this.frUn().delete(it.uid); this.sdSync(); this.mcOpen(it.uid, it.name, it.cid); });
      }
      if (k === "sv" && it.mention) {
        row.firstChild.style.background = "#ff4d4d"; row.firstChild.style.boxShadow = "0 0 4px #ff4d4d";
        row.append(mk("flex:none;margin-left:auto;font-size:10px;font-weight:900;color:#fff;background:#e03c3c;border-radius:6px;padding:0 4px", "@"));
      }
      if (k === "sv" && it.gid) {
        const mb = document.createElement("button"); mb.type = "button"; mb.title = "Mute notifications for this server"; mb.textContent = "🔕";
        mb.style.cssText = "flex:none;cursor:pointer;border:0;background:transparent;color:#e8ecfa;font-size:11px;line-height:1;padding:0 2px;opacity:.75" + (it.mention ? "" : ";margin-left:auto");
        mb.addEventListener("click", e => {
          e.stopPropagation();
          try { const W = BdApi.Webpack, M = W.getByKeys("updateGuildNotificationSettings"); if (M) M.updateGuildNotificationSettings(it.gid, { muted: true, mute_config: { selected_time_window: -1, end_time: null } }); } catch (x) { console.debug("[Pluginium] mute", x); }
          this._sdSv.delete(it.gid); this.sdSync(); this.sdListRender();
        });
        row.append(mb);
        row.style.cursor = "pointer";
        row.addEventListener("mouseenter", () => { row.style.background = "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 18%,transparent)"; });
        row.addEventListener("mouseleave", () => { row.style.background = ""; });
        const newest = it.chans && [...it.chans.entries()].sort((a, b) => b[1].t - a[1].t)[0];
        row.addEventListener("click", e => { e.stopPropagation(); this.sdGo(it.gid, newest && newest[0]); });
      }
      U.body.append(row);
      if (k === "sv" && it.chans) {
        for (const [ccid, c] of [...it.chans.entries()].sort((a, b) => b[1].t - a[1].t).slice(0, 6)) {
          const cl = mk("display:flex;align-items:center;gap:5px;padding:0 9px 2px 23px;font-size:11px;color:" + (c.mention ? "#ffb3b3" : "var(--mp-th-l,#9fb0d8)"));
          cl.append(mk("min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap", c.mention ? it.name + " › " + c.name : c.name));
          if (c.mention) cl.append(mk("flex:none;margin-left:auto;font-size:10px;font-weight:900;color:#fff;background:#e03c3c;border-radius:6px;padding:0 4px", "@"));
          cl.title = it.name + " › " + c.name; cl.style.cursor = "pointer";
          cl.addEventListener("mouseenter", () => { cl.style.background = "color-mix(in srgb,var(--mp-th-l,rgb(120,140,255)) 18%,transparent)"; });
          cl.addEventListener("mouseleave", () => { cl.style.background = ""; });
          cl.addEventListener("click", e => { e.stopPropagation(); this.sdGo(it.gid, ccid); });
          U.body.append(cl);
        }
      }
    }
  }

  // ==========================================================================
  // 14. SYSTEM MONITOR (LibreHardwareMonitor)
  // ==========================================================================

  // 5 glass panels (magenta > cyan gradient border): Windows | Uptime | Network, CPU + CPU fan, GPU + GPU fan,
  // RAM + Motherboard, Storage + SSD. Everything is drawn with CSS and inline SVG (no pictures, no background).
  mmIcon(n) {
    const S = (body, extra) => `<svg class="mm-ic" viewBox="0 0 64 64" aria-hidden="true"${extra || ""}>${body}</svg>`;
    const st = (g, w, body) => `<g fill="none" stroke="url(#ppmm${g})" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round">${body}</g>`;
    const chip = g => st(g, 4.2, '<rect x="14" y="14" width="36" height="36" rx="7"/><rect x="24" y="24" width="16" height="16" rx="3" stroke-width="3.2"/><path d="M22 6v5M32 6v5M42 6v5M22 53v5M32 53v5M42 53v5M6 22h5M6 32h5M6 42h5M53 22h5M53 32h5M53 42h5"/>');
    const P = {
      win: '<path fill="url(#ppmmC)" d="M6 12l23-3.4v20.6H6zM33 8l25-3.6v24.8H33zM6 34.5h23v20.7L6 51.8zM33 34.5h25v25.1L33 55.7z"/>',
      power: st("C", 5.5, '<path d="M19 17a22 22 0 1 0 26 0"/><path d="M32 6v24"/>'),
      globe: st("B", 3.6, '<circle cx="32" cy="32" r="24"/><ellipse cx="32" cy="32" rx="10.5" ry="24"/><path d="M8 32h48M12 19h40M12 45h40M32 8v48"/>'),
      cpu: chip("P"),
      board: st("B", 3.2, '<rect x="8" y="8" width="48" height="48" rx="6"/><rect x="15" y="15" width="17" height="17" rx="2.5"/><path d="M40 14v19M46 14v19"/><rect x="15" y="40" width="24" height="6" rx="1.5"/><circle cx="47" cy="45" r="3.8"/><path d="M15 52h12"/>'),
      temp: st("P", 3.6, '<path d="M25 14a7 7 0 0 1 14 0v21.5a13 13 0 1 1-14 0z"/><path d="M32 22v20"/>') + '<circle cx="32" cy="46" r="5.5" fill="url(#ppmmP)"/>',
      mb: chip("B"),
      // CPU fan: a 3-blade propeller
      fan: `<g fill="url(#ppmmP)">${[0, 120, 240].map(r => `<path transform="rotate(${r} 32 32)" d="M32 30C25 27 20 17 25 9C28 4 36 5 38 11C40 18 37 26 33 30Z"/>`).join("")}</g><circle cx="32" cy="32" r="5.6" fill="#0a0620" stroke="url(#ppmmP)" stroke-width="2.2"/><circle cx="32" cy="32" r="1.8" fill="url(#ppmmP)"/>`,
      // GPU fan: a ring with curved blades inside
      gpufan: `<circle cx="32" cy="32" r="27" fill="none" stroke="url(#ppmmP)" stroke-width="3.4"/><g fill="url(#ppmmP)">${[0, 1, 2, 3, 4, 5, 6].map(i => `<path transform="rotate(${Math.round(i * 360 / 7)} 32 32)" d="M33 30C36 22 41 15 49 13C49 21 44 29 35 34Z"/>`).join("")}</g><circle cx="32" cy="32" r="6" fill="#0a0620" stroke="url(#ppmmP)" stroke-width="2.4"/>`,
      gpu: st("P", 3.4, '<rect x="8" y="16" width="50" height="28" rx="5"/><circle cx="23" cy="30" r="8.5"/><circle cx="43" cy="30" r="8.5"/><circle cx="23" cy="30" r="2.6"/><circle cx="43" cy="30" r="2.6"/><path d="M8 12v38M14 50h8M30 50h18"/>'),
      ram: `<g transform="rotate(-20 32 32)">${st("P", 3.4, '<rect x="4" y="20" width="56" height="20" rx="3"/><rect x="11" y="26" width="9" height="8" rx="1.5"/><rect x="25" y="26" width="9" height="8" rx="1.5"/><rect x="39" y="26" width="9" height="8" rx="1.5"/><path d="M8 40v6M16 40v6M24 40v6M32 40v6M40 40v6M48 40v6M56 40v6"/>')}</g>`,
      ssd: st("C", 3.4, '<rect x="10" y="5" width="44" height="54" rx="7"/><rect x="16" y="20" width="32" height="22" rx="3"/><path d="M24 52h16"/>') +
        '<g fill="url(#ppmmC)"><circle cx="17" cy="12" r="1.8"/><circle cx="47" cy="12" r="1.8"/><circle cx="17" cy="52" r="1.8"/><circle cx="47" cy="52" r="1.8"/></g><text x="32" y="35.5" text-anchor="middle" font-size="12" font-weight="900" fill="url(#ppmmC)" font-family="Arial,sans-serif">SSD</text>'
    };
    const gid = "ppmm-" + n;
    return `<svg class="mm-ic" data-ic="${n}" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="8" y1="6" x2="56" y2="58"><stop offset="0" style="stop-color:var(--mi-1)"/><stop offset=".5" style="stop-color:var(--mi-2)"/><stop offset="1" style="stop-color:var(--mi-3)"/></linearGradient></defs>${(P[n] || "").replace(/url\(#ppmm[PBC]\)/g, "url(#" + gid + ")")}</svg>`;
  }

  monHtml() {
    const I = n => this.mmIcon(n);
    const row = (k, ic, lab, b) => `<div class="mm-row ${k}"><div class="mm-in"><div class="mm-a">${I(ic)}</div><i class="mm-dv"></i><div class="mm-t"><span class="mm-l">${lab}</span><b class="mm-v">-</b>${k === "temps" ? "" : `<span class="mm-s">-</span>`}</div><i class="mm-dv"></i>${b}</div></div>`;
    const fanB = (lab, ic) => `<div class="mm-b">${I(ic)}<div class="mm-t"><span class="mm-l">${lab}</span><b class="mm-v2">-</b><span class="mm-s2">RPM</span></div></div>`;
    const tempB = (ic, lab) => `<div class="mm-b">${ic ? I(ic) : ""}<div class="mm-t"><span class="mm-l">${lab}</span><b class="mm-v2">-</b></div></div>`;
    return `<div class="mp-mon"><div class="mm-all"><div class="mm-bg"></div><div class="mm-fr"></div><div class="mm-rows">` +
      `<div class="mm-head"><div class="mm-in">` +
      `<div class="mm-c mm-os">${I("win")}<b class="mm-hl">Windows</b></div><i class="mm-dv"></i>` +
      `<div class="mm-c mm-up">${I("power")}<span class="mm-upv">Uptime</span><b class="mm-utv">-</b></div></div></div>` +
      row("cpu", "cpu", "CPU", fanB("CPU Fan", "fan")) +
      row("gpu", "gpu", "GPU", fanB("GPU Fan", "gpufan")) +
      row("ram", "ram", "RAM", tempB("temp", "RAM Temp")) +
      row("temps", "board", "Motherboard", tempB("ssd", "SSD")) +
      `</div><div class="mm-need"><b>CPU, GPU, heat and fans need a free app</b><button class="mm-get" type="button"></button><i class="mm-say"></i></div></div></div>`;
  }

  monCss() {
    const K = "#mp-header";
    return `/* Pluginium system monitor (Classic card) */
${K} .mp-mon{display:none}
${K}[data-view=monitor] .mp-mon{display:grid}
${K}[data-view=monitor] .mp-top,${K}[data-view=monitor] .mp-stats{visibility:hidden;pointer-events:none}
${K}[data-view=monitor] :is(.mp-tower,.mp-me){display:none!important}
${K} .mp-mon{position:absolute;inset:0;z-index:2;box-sizing:border-box;padding:8px;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,1fr);gap:0;container-type:size;color:#fff;--mm-1:var(--mp-th-xl,#ff5ce1);--mm-2:var(--mp-th-l,#8d5bff);--mm-3:var(--mp-th,#35b8ff);--mm-4:var(--mp-th,#3ff5ff);--mm-fill:color-mix(in srgb,var(--mp-th,#3a4cc8) 12%,rgb(2,5,16));--mi-1:#b8fdff;--mi-2:#18dcff;--mi-3:#2f6bff;--mi-g:#18dcff;font-family:inherit;pointer-events:none}
${K} .mp-mon *{box-sizing:border-box}
${K} .mm-all{position:relative;min-width:0;min-height:0;container-type:size}
${K} .mm-rows{position:absolute;inset:0;display:grid;grid-template-columns:minmax(0,1fr);grid-template-rows:minmax(0,.78fr) repeat(4,minmax(0,1fr));padding:3px 6px}
${K} .mm-head,${K} .mm-row{position:relative;min-width:0;min-height:0;container-type:size}
${K} .mm-head,${K} .mm-row:not(.temps){background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--mm-3) 60%,transparent) 22%,color-mix(in srgb,var(--mm-3) 60%,transparent) 78%,transparent) bottom/100% 1px no-repeat}
${K} .mm-bg,${K} .mm-fr{position:absolute;inset:0;border-radius:min(9cqh,4.5cqw);pointer-events:none}
${K} .mm-bg{background:linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,.015) 55%),var(--mm-fill);box-shadow:0 0 12px color-mix(in srgb,var(--mp-th-g,rgb(90,110,255)) 40%,transparent),inset 0 0 18px color-mix(in srgb,var(--mp-th-g,rgb(120,90,255)) 20%,transparent)}
${K} .mm-fr{padding:1.6px;background:linear-gradient(115deg,var(--mm-1) 0%,var(--mm-2) 38%,var(--mm-3) 72%,var(--mm-4) 100%);-webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);-webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}
${K} .mm-in{position:absolute;inset:0;display:grid;grid-template-columns:.85fr 1.5px 1.15fr 1.5px 1.2fr;align-items:center;min-width:0}
${K} .mm-head .mm-in{grid-template-columns:1fr 1.5px 1fr}
${K} .mm-dv{justify-self:center;width:1.5px;height:60cqh;background:linear-gradient(180deg,transparent,rgba(220,230,255,.75),transparent)}
${K} .mm-a{display:flex;align-items:center;justify-content:center;min-width:0;height:100%}
${K} .mm-ic{display:block;flex:none;height:84cqh;width:84cqh;max-width:92%;filter:none;--mi-1:var(--mp-th,#dfe6f2);--mi-2:var(--mp-th,#dfe6f2);--mi-3:var(--mp-th,#dfe6f2)}
${K} .mm-t{min-width:0;max-width:100%;display:grid;grid-template-columns:repeat(2,auto);justify-content:center;justify-items:center;align-items:baseline;line-height:1.05;text-align:center;white-space:nowrap}
${K} .mm-t>*{max-width:100%;min-width:0;overflow:hidden;text-overflow:ellipsis}
${K} .mm-l{grid-column:1/-1;font-size:min(26cqh,4cqw);font-weight:600;color:#fff}
${K} .mm-v,${K} .mm-v2{font-size:min(40cqh,7cqw);font-weight:800;letter-spacing:-.01em;color:#fff}
${K} .mm-s,${K} .mm-s2{margin-left:.35em;font-size:min(26cqh,4cqw);font-weight:500;color:#fff}
${K} .mm-b{display:flex;align-items:center;justify-content:center;gap:2cqw;min-width:0;height:100%;padding:0 1cqw}
${K} .mm-b .mm-ic{height:74cqh;width:74cqh}
@container (max-width:300px){${K} .mm-in{grid-template-columns:.6fr 1.5px 1.2fr 1.5px 1.3fr}${K} .mm-b{gap:1cqw;padding:0}${K} .mm-b .mm-ic{height:64cqh;width:64cqh}}
@container (max-width:140px){${K} .mm-b .mm-ic{display:none}}
${K} .mm-c{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:2.2cqw;min-width:0;height:100%;padding:0 1cqw;white-space:nowrap}
${K} .mm-c .mm-ic{height:80cqh;width:80cqh}
${K} .mm-c>b,${K} .mm-c>span{min-width:0;overflow:hidden;text-overflow:ellipsis}
${K} .mm-hl,${K} .mm-utv{font-size:min(38cqh,3.6cqw);font-weight:700;font-variant-numeric:tabular-nums;color:#fff}
${K} .mm-upv{display:none}
${K} .mm-utv:empty{visibility:hidden}
${K} .mm-up.bad .mm-upv{display:block;color:#ffb347;font-size:min(30cqh,2.7cqw);font-weight:700}
${K} .mm-up.bad .mm-utv{display:none}
${K} .mm-need{display:none;position:absolute;inset:38% 8px 6px;flex-direction:column;align-items:center;justify-content:center;gap:3.5cqh;color:#fff;font-size:min(8cqh,4.4cqw);text-align:center;line-height:1.2;pointer-events:auto}
${K} .mm-get{padding:1.8cqh 5cqw;border:0;border-radius:6px;background:#23a55a;color:#fff;font:inherit;font-weight:700;cursor:pointer}
${K} .mm-get:hover{background:#2bbd68}
${K} .mm-get:disabled{opacity:.55;cursor:default}
${K} .mm-need b{font-weight:700}
${K} .mm-need i{font-style:normal;opacity:.75;font-size:min(7cqh,3.9cqw)}
${K}:not(.mp-ed) .mp-mon.need .mm-need{display:flex}
${K}:not(.mp-ed) .mp-mon.need :is(.mm-row:not(.ram),.mm-row.ram .mm-b,.mm-row.ram .mm-t+.mm-dv){display:none}
${K}:not(.mp-ed) .mp-mon.need .mm-row.ram .mm-in{grid-template-columns:.6fr 1.5px 2.4fr}
`;
  }

  // Monitor mode (Settings > Styles > System monitor): "both" = Card + Monitor tabs, "card" = Card only (Monitor hidden), "monitor" = Monitor only
  monForce() {
    const m = this.settings.monMode;
    if (m === "card") this._view = "card"; else if (m === "monitor") this._view = "monitor";
  }

  monApplyMode() {
    this.monForce();
    try { this.refreshStyles(); } catch (e) {}
    this.updateHeader();
    try { this._rebuild && this._rebuild(); } catch (e) {}
    try { this.dockSync(); } catch (e) {}
  }

  setView(v) {
    v = v === "monitor" ? "monitor" : "card";
    if (this.settings.monMode === "card") v = "card"; else if (this.settings.monMode === "monitor") v = "monitor";
    if (v === this._view) return;
    this._view = v;
    this.updateHeader();
    try { this._rebuild && this._rebuild(); } catch (e) {}
    try { this.dockSync(); } catch (e) {}
  }

  // start / stop the readings together with the Monitor side
  smSync() {
    if (this._view === "monitor") { if (!this._sm) this.smStart(); } else if (this._sm) this.smStop();
  }

  smStart() {
    if (this._sm) return;
    this._sm = { cpu: [], gpu: [], ram: [], disk: [], hw: [], okAt: 0, err: "", busy: false, busyAt: 0, n: 0, fails: 0, nextAt: 0, osName: "" };
    this._smTimer = setInterval(() => this.smTick(), 1000);
    this.smTick();
  }

  smStop() {
    clearInterval(this._smTimer); this._smTimer = 0;
    this._sm = null;
  }

  smPort() { return Math.min(65535, Math.max(1, Math.round(Number(this.settings.monPort)) || 8085)); }

  // BetterDiscord does not let a plugin read the computer itself (no "os" / "child_process"), so the numbers come from a small program
  // that runs on this same computer: LibreHardwareMonitor with its "Remote Web Server" turned on (http://127.0.0.1:8085/data.json).
  smGet() {
    const nf = this.api.Net?.fetch ? this.api.Net.fetch.bind(this.api.Net) : fetch;
    return Promise.resolve().then(() => nf("http://127.0.0.1:" + this.smPort() + "/data.json", { cache: "no-store" }))
      .then(r => { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(j => this.smParse(j));
  }

  smFetch() {
    const sm = this._sm;
    if (!sm) return;
    if (sm.busy && Date.now() - sm.busyAt < 8000) return;
    if (Date.now() < sm.nextAt) return; // backing off after failures
    sm.busy = true; sm.busyAt = Date.now();
    this.smGet()
      .then(list => { this._toolLive = true; sm.hw = list; sm.okAt = Date.now(); sm.err = ""; sm.fails = 0; sm.nextAt = 0; })
      .catch(e => {
        this._toolLive = false; sm.err = String(e && e.message || e).slice(0, 60) || "no answer";
        sm.fails++; // wait 2, 4, 8, 16, then 30 seconds between tries until it answers again
        sm.nextAt = Date.now() + Math.min(30000, 1000 * 2 ** Math.min(sm.fails, 5));
      })
      .then(() => { sm.busy = false; });
  }

  // LibreHardwareMonitor's tree (computer > hardware > group > sensor) -> a flat list {n name, t type, v number, i id, h hardware name}
  smParse(root) {
    const out = [];
    const num = t => {
      if (typeof t !== "string") return null;
      t = t.replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\u066B,]/g, ".");
      const m = t.match(/-?\d+(?:\.\d+)?/);
      return m ? parseFloat(m[0]) : null;
    };
    const GRP = { Temperatures: "Temperature", Load: "Load", Fans: "Fan", Data: "Data", Clocks: "Clock", Powers: "Power", Voltages: "Voltage", Controls: "Control", Throughput: "Throughput", Levels: "Level", Factors: "Factor" };
    const kind = img => {
      img = String(img || "").toLowerCase();
      if (/cpu/.test(img)) return "/cpu/0";
      if (/nvidia|ati|gpu/.test(img)) return "/gpu/0";
      if (/hdd|nvme|ssd/.test(img)) return "/hdd/0";
      if (/ram|memory/.test(img)) return "/ram";
      if (/chip|mainboard|lpc/.test(img)) return "/lpc/0";
      if (/nic|network|ethernet|wifi|wi-fi/.test(img)) return "/nic/0";
      return "/hw";
    };
    const walk = (n, hn, hk, grp) => {
      if (!n || typeof n !== "object") return;
      const ch = Array.isArray(n.Children) ? n.Children : [];
      if (!ch.length && n.Value !== undefined && n.Value !== "") {
        const v = num(String(n.Value)), type = n.Type || GRP[grp] || "";
        const mu = String(n.Value).match(/([KMGT]?)i?B\/s/i), bs = mu && v != null ? v * Math.pow(1024, "BKMGT".indexOf((mu[1] || "B").toUpperCase())) : null;
        if (v != null) out.push({ n: String(n.Text || ""), t: type, v, bs, i: n.SensorId ? String(n.SensorId) : hk + "/" + String(type).toLowerCase() + "/" + out.length, h: hn });
        return;
      }
      let g = grp, k = hk, h = hn;
      if (GRP[n.Text] && ch.length) g = n.Text;
      else if (/images_icon\//i.test(String(n.ImageURL || ""))) { k = kind(n.ImageURL); h = String(n.Text || ""); }
      for (const c of ch) walk(c, h, k, g);
    };
    walk(root, "", "/hw", "");
    return out;
  }

  smTick() {
    const sm = this._sm;
    if (!sm) return;
    const el = document.getElementById("mp-header");
    if (!el || this._view !== "monitor") { this.smStop(); return; }
    if (this.ecoOn()) return; // Power saving: Discord is not the active window (or idle), so no drawing and no requests
    try {
      if (sm.n % 2 === 0) this.smFetch();
      sm.n++;
      if (!sm.osName) {
        sm.osName = /Windows/i.test(navigator.userAgent) ? "Windows" : "Computer";
        try {
          const u = navigator.userAgentData;
          if (sm.osName === "Windows" && u && u.getHighEntropyValues) u.getHighEntropyValues(["platformVersion"]).then(v => { const m = parseInt(String(v.platformVersion).split(".")[0], 10); if (this._sm && m > 0) this._sm.osName = m >= 13 ? "Windows 11" : "Windows 10"; }).catch(() => {});
        } catch (e) {}
      }
      const d = this.smData();
      const push = (a, v) => { a.push(v == null ? 0 : v); if (a.length > 40) a.shift(); };
      push(sm.cpu, d.cpu); push(sm.gpu, d.gpu); push(sm.ram, d.ramP); push(sm.disk, d.diskP);
      this.smRender(el, d);
    } catch (e) {
      console.error("[Pluginium] monitor", e);
      const n = el.querySelector(".mm-upv");
      if (n) n.textContent = "error: " + String(e && e.message || e).slice(0, 38);
    }
  }

  smData() {
    const sm = this._sm, hw = Array.isArray(sm.hw) ? sm.hw : [];
    const find = (type, idRe, nameRe, first) => {
      const L = hw.filter(s => s && s.t === type && idRe.test(String(s.i || "").toLowerCase()));
      if (!L.length) return null;
      const pr = nameRe ? L.filter(s => nameRe.test(String(s.n || ""))) : [];
      const U = pr.length ? pr : L;
      return first ? U[0] : U.reduce((a, b) => (b.v > a.v ? b : a));
    };
    const val = (...a) => { const s = find(...a); return s ? s.v : null; };
    const CPU = /^\/(intelcpu|amdcpu|cpu)\//, GPU = /^\/(gpu|nvidiagpu|atigpu)/, MB = /^\/(lpc|motherboard|mainboard)/, DSK = /^\/(nvme|hdd|ssd|storage)/, RAM = /^\/ram/;
    const d = {};
    d.cpu = val("Load", CPU, /^cpu total$/i);
    d.cpuT = val("Temperature", CPU, /package|tctl|tdie|cpu total|core max/i);
    d.gpu = val("Load", GPU, /^gpu core$/i);
    d.gpuT = val("Temperature", GPU, /^gpu core$/i);
    d.board = val("Temperature", MB, /motherboard|system|mainboard|chipset/i, true);
    d.ssd = val("Temperature", DSK, /^temperature( 1)?$/i);
    const rtL = hw.filter(s => s && s.t === "Temperature" && (RAM.test(String(s.i || "").toLowerCase()) || /dimm|dram|memory|\bram\b/i.test(String(s.n || "") + " " + String(s.h || ""))));
    d.ramTemp = rtL.length ? Math.max(...rtL.map(s => s.v)) : null; // hottest memory module, when the board / modules report one
    const fanL = hw.filter(s => s && s.t === "Fan"), inScope = re => fanL.filter(s => re.test(String(s.i || "").toLowerCase()));
    const topFan = L => (L.length ? L.reduce((a, b) => (b.v > a.v ? b : a)).v : null);
    const mbF = inScope(MB).concat(inScope(CPU)), cpuNamed = mbF.filter(s => /cpu/i.test(s.n));
    d.cpuFan = topFan(cpuNamed.length ? cpuNamed : mbF); // the cooler fan of the CPU (on the motherboard header)
    d.gpuFan = topFan(inScope(GPU));
    d.ramP = val("Load", RAM, /^memory$/i, true);
    const ru = val("Data", RAM, /^memory used$/i, true), ra = val("Data", RAM, /^memory available$/i, true);
    d.ramU = ru; d.ramT = ru != null && ra != null ? ru + ra : null;
    if (d.ramP == null && d.ramT) d.ramP = 100 * ru / d.ramT;
    const dk = find("Load", DSK, /used space/i, true);
    d.diskP = dk ? dk.v : null; d.diskName = dk ? dk.h : "";
    // used / total size of that drive (GB) when LibreHardwareMonitor lists them
    const dkD = dk ? hw.filter(s => s && s.t === "Data" && s.h === dk.h && DSK.test(String(s.i || "").toLowerCase())) : [];
    const dkU = dkD.find(s => /used space/i.test(s.n)), dkF = dkD.find(s => /free space|available/i.test(s.n)), dkT = dkD.find(s => /total (size|space)|capacity/i.test(s.n));
    if (d.ramP == null || Date.now() - sm.okAt > 6000) { // without the app: the computer's memory as Discord itself sees it
      try { const m = process.getSystemMemoryInfo(); if (m.total > 0) { d.ramT = m.total / 1048576; d.ramU = (m.total - m.free) / 1048576; d.ramP = 100 * d.ramU / d.ramT; d.ramTemp = null; } } catch (e) {}
    }
    d.diskUsed = dkU ? dkU.v : null; d.diskTotal = dkT ? dkT.v : (dkU && dkF ? dkU.v + dkF.v : null);
    return d;
  }

  // how long the computer has been on (Node "os" module, read on this computer only): { ut: "5h 12m", why: "" } or { ut: "", why: "reason" }
  // Computer uptime. require("os") fails inside Discord on some PCs (it is looked up as a file: ENOENT), so several ways are tried in turn and the first one that works is remembered.
  smUptime() {
    const W = typeof process !== "undefined" && process.platform === "win32";
    const ways = [
      ["os", () => require("os").uptime()],
      ["node:os", () => require("node:os").uptime()],
      ["remote", () => require("electron").remote.require("os").uptime()],
      // Windows only: the high-resolution clock counts from the moment Windows started (about the same as the Task Manager value)
      ["clock", () => { if (!W || typeof process.hrtime !== "function") throw new Error("no clock"); if (process.hrtime.bigint) return Number(process.hrtime.bigint()) / 1e9; const t = process.hrtime(); return t[0] + t[1] / 1e9; }],
      // last resort: can return a wrong number on some versions, so anything under 30 s is rejected below
      ["binding", () => process.binding("os").getUptime()]
    ];
    const order = this._utWay != null ? [ways[this._utWay], ...ways.filter((w, i) => i !== this._utWay)] : ways;
    const errs = [];
    for (const [name, fn] of order) {
      try {
        const sec = Math.floor(Number(fn()));
        if (!Number.isFinite(sec) || sec < 30) { errs.push(name + ": no valid number"); continue; }
        this._utWay = ways.findIndex(w => w[0] === name);
        const dd = Math.floor(sec / 86400), hh = Math.floor(sec % 86400 / 3600), mi = Math.floor(sec % 3600 / 60), ss = sec % 60, p2 = n => String(n).padStart(2, "0");
        // live counter: hours:minutes:seconds, with the days in front when there are any (1d 02:15:30)
        return { ut: (dd > 0 ? dd + "d " : "") + p2(hh) + ":" + p2(mi) + ":" + p2(ss), why: "", via: name };
      } catch (e) { errs.push(name + ": " + String(e && e.message || e).slice(0, 40)); }
    }
    return { ut: "", why: errs.join(" | ").slice(0, 200), via: "" };
  }

  smRender(el, d) {
    const sm = this._sm;
    if (!sm || !el.querySelector(".mm-row")) return;
    const q = s => el.querySelector(s);
    const T = (s, t) => { const n = q(s); if (n && n.textContent !== t) n.textContent = t; };
    const DASH = "\u2014";
    const pc = v => (v == null ? DASH : Math.round(v) + "%");
    const tc = v => (v == null ? DASH : Math.round(v) + " \u00B0C");
    const rp = v => (v == null ? DASH : String(Math.round(v)));
    const size = g => (g >= 1000 ? String(+(g / 1000).toFixed(1)) + " TB" : Math.round(g) + " GB");
    const live = sm.okAt && Date.now() - sm.okAt < 6000;
    const up = q(".mm-up");
    if (up) { up.classList.toggle("ok", !!live); up.classList.toggle("bad", !live && !this.smUptime().ut); up.title = live ? "Reading LibreHardwareMonitor" : "Open LibreHardwareMonitor, then Options > Remote Web Server > Run (port " + this.smPort() + ")" + (sm.err ? "\n(" + sm.err + ")" : ""); }
    q(".mp-mon").classList.toggle("need", !live && sm.fails > 0); // no answer: say what is missing in place of empty numbers
    T(".mm-os b", sm.osName || "Windows");
    T(".mm-upv", live ? "Uptime" : "Not connected"); this.toolPaint(el);
    const uo = this.smUptime(), ut = uo.ut, why = uo.why;
    if (why && !this._utWarned) { this._utWarned = true; console.warn("[Pluginium] uptime could not be read:", why); }
    T(".mm-utv", ut || "n/a");
    T(".mm-row.cpu .mm-v", pc(d.cpu)); T(".mm-row.cpu .mm-s", tc(d.cpuT)); T(".mm-row.cpu .mm-v2", rp(d.cpuFan));
    T(".mm-row.gpu .mm-v", pc(d.gpu)); T(".mm-row.gpu .mm-s", tc(d.gpuT)); T(".mm-row.gpu .mm-v2", rp(d.gpuFan));
    T(".mm-row.ram .mm-v", pc(d.ramP)); T(".mm-row.ram .mm-s", d.ramT ? d.ramU.toFixed(1) + " / " + Math.round(d.ramT) + " GB" : DASH); T(".mm-row.ram .mm-v2", tc(d.ramTemp));
    T(".mm-row.temps .mm-v", tc(d.board)); T(".mm-row.temps .mm-v2", tc(d.ssd));
  }

  // settings window: the "System monitor" box (Styles tab)
  // --- LibreHardwareMonitor set up by one button. A fixed official version: the file must match this SHA-256 or nothing is written.
  // Files go to <user folder>/Pluginium/Tools/LibreHardwareMonitor. It is started only by the button; Windows itself asks for permission.
  toolDir() { return require("path").join(this.ppRoot(), "Tools", "LibreHardwareMonitor"); }
  toolExe() { return require("path").join(this.toolDir(), "LibreHardwareMonitor.exe"); }
  toolHas() { try { return require("fs").existsSync(this.toolExe()); } catch (e) { return false; } }
  toolOpen(file) { return require("electron").shell.openPath(file); }

  async toolGet(say, alive) {
    const V = "v0.9.6", SHA = "086d9f1b5a99e643edc2cfaaac16051685b551e4c5ac0b32a57c58c0e529c001", fs = require("fs"), path = require("path");
    const nf = this.api.Net?.fetch ? this.api.Net.fetch.bind(this.api.Net) : fetch;
    say("Downloading (6 MB)...");
    const r = await nf("https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/download/" + V + "/LibreHardwareMonitor.zip", { timeout: 120000 });
    if (!r.ok) throw new Error("download failed (" + r.status + ")");
    const buf = new Uint8Array(await r.arrayBuffer());
    const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].map(b => b.toString(16).padStart(2, "0")).join("");
    if (sum !== SHA) throw new Error("the downloaded file is not the official one");
    if (!alive()) return;
    say("Unpacking...");
    const files = await this.unzip(buf, n => !/\.(pdb|xml)$/i.test(n)), exe = "LibreHardwareMonitor.exe";
    files.sort((a, b) => (a.name === exe) - (b.name === exe)); // the program itself last: when it is there, everything is
    for (const f of files) {
      if (!alive()) return;
      const to = path.join(this.toolDir(), ...f.name.split("/"));
      fs.mkdirSync(path.dirname(to), { recursive: true }); await this.fsCall(fs.writeFile, to, Buffer.from(f.data));
    }
  }

  // the files of a zip in memory: [{ name, data }]
  async unzip(u, want) {
    const v = new DataView(u.buffer, u.byteOffset, u.byteLength), out = []; let e = u.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("not a zip file");
    for (let n = v.getUint16(e + 10, true), at = v.getUint32(e + 16, true); n > 0; n--) {
      if (v.getUint32(at, true) !== 0x02014b50) throw new Error("damaged zip file");
      const how = v.getUint16(at + 10, true), packed = v.getUint32(at + 20, true), size = v.getUint32(at + 24, true), nl = v.getUint16(at + 28, true), lo = v.getUint32(at + 42, true);
      const name = new TextDecoder().decode(u.subarray(at + 46, at + 46 + nl)).replace(/\\/g, "/");
      at += 46 + nl + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (name.endsWith("/") || !want(name)) continue;
      if (!/^[\w-][\w.-]*(\/[\w-][\w.-]*)*$/.test(name) || (how !== 0 && how !== 8)) throw new Error("unexpected file in the zip");
      const from = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), raw = u.slice(from, from + packed);
      const data = how ? new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()) : raw;
      if (data.length !== size) throw new Error("damaged zip file");
      out.push({ name, data });
    }
    return out;
  }

  // its own options: web server on (this plugin's port), starts hidden beside the clock; everything else in the file stays
  toolConf() {
    const fs = require("fs"), file = this.toolExe().replace(/\.exe$/, ".config"); let x = "";
    try { if (fs.existsSync(file)) x = String(fs.readFileSync(file, "utf8")); } catch (e) {}
    if (!/<appSettings>[\s\S]*<\/appSettings>/.test(x)) x = '<?xml version="1.0" encoding="utf-8"?>\n<configuration>\n  <appSettings>\n  </appSettings>\n</configuration>';
    for (const [k, val] of [["runWebServerMenuItem", "true"], ["startMinMenuItem", "true"], ["minTrayMenuItem", "true"], ["minCloseMenuItem", "true"], ["listenerPort", String(this.smPort())]]) {
      const line = '<add key="' + k + '" value="' + val + '" />', re = new RegExp('<add key="' + k + '"[^>]*>');
      x = re.test(x) ? x.replace(re, line) : x.replace("</appSettings>", "  " + line + "\n  </appSettings>");
    }
    fs.writeFileSync(file, x);
  }

  async toolGo() {
    if (this._tool && this._tool.busy) return;
    if (!this.toolHas() && this.settings.monTool !== "yes") { this._tab = "card"; this.openDialog(); this._rebuild?.(); this.toolShow(); return; } // nothing is downloaded before the user agrees in the settings
    const t = this._tool = { busy: true, msg: "" }, alive = () => this._tool === t, say = m => { if (alive()) { t.msg = m; this.toolPaint(); } };
    const answers = () => this.smGet().then(() => true, () => false), done = () => { if (this._sm) this._sm.nextAt = 0; this._toolLive = true; say(""); };
    try {
      say("Starting...");
      if (await answers()) return done();
      if (!this.toolHas()) await this.toolGet(say, alive);
      if (!alive()) return;
      this.toolConf(); say("Windows asks for permission: press Yes");
      const err = await this.toolOpen(this.toolExe());
      if (typeof err === "string" && err) throw new Error("it was not started (" + err.slice(0, 60) + ")");
      for (let k = 0; k < 45 && alive(); k++) { await new Promise(r => setTimeout(r, 2000)); if (alive() && await answers()) return done(); }
      say("No answer yet. Press Yes when Windows asks, then try again");
    } catch (e) { console.error("[Pluginium] LibreHardwareMonitor", e); say("Did not work: " + String(e && e.message || e).slice(0, 90)); }
    finally { t.busy = false; if (alive()) this.toolPaint(); }
  }

  // deletes the files toolGet wrote (its own folder only). A running program locks its file, and only the user can close it: wait for that.
  async toolDrop() {
    if (this._tool && this._tool.busy) { if (this._tool.drop) this._tool.stop = true; return; }
    const t = this._tool = { busy: true, drop: true, msg: "" }, alive = () => this._tool === t, say = m => { if (alive()) { t.msg = m; this.toolPaint(); } };
    const fs = require("fs"), path = require("path"), dir = this.toolDir(), exe = this.toolExe();
    try {
      let gone = false;
      for (let k = 0; k < 60 && alive() && !t.stop; k++) {
        try { if (fs.existsSync(exe)) fs.unlinkSync(exe); gone = !fs.existsSync(exe); } catch (e) {}
        if (gone) break;
        say("Close it first: right-click its icon beside the clock, then Exit. It is deleted by itself after that"); await new Promise(r => setTimeout(r, 2000));
      }
      if (!alive()) return;
      if (!gone) { say(t.stop ? "Cancelled. Nothing was deleted" : "It is still open. Nothing was deleted"); return; }
      fs.rmSync(dir, { recursive: true, force: true }); try { fs.rmdirSync(path.dirname(dir)); } catch (e) {} // Tools goes too when it is empty
      this._toolLive = false; this._toolSeen = null; this.settings.monTool = ""; this.store.save("settings", this.saveObj()); t.msg = ""; this.api.UI.showToast("LibreHardwareMonitor was deleted", { type: "success" });
    } catch (e) { console.error("[Pluginium] LibreHardwareMonitor", e); say("Some files were not deleted: " + String(e && e.message || e).slice(0, 80)); }
    finally { t.busy = false; if (alive()) { if (!t.msg) this._rebuild?.(); this.toolPaint(); } }
  }

  // scrolls the settings to the notice; the window needs a moment to open
  toolShow(n = 0) {
    const x = this._dlgEl?.isConnected && this._dlgEl.querySelector(".mp-mon-set");
    if (x) x.scrollIntoView({ block: "start" }); else if (n < 40) setTimeout(() => this.toolShow(n + 1), 100);
  }

  // the button and its message, on the monitor and in the settings
  toolPaint(el) {
    const t = this._tool || {}, box = (el || document.getElementById("mp-header"))?.querySelector(".mm-need"), ui = this._toolUi;
    const has = (this._toolSeen && Date.now() - this._toolSeen.at < 5000 && !t.busy ? this._toolSeen : this._toolSeen = { at: Date.now(), v: this.toolHas() }).v;
    const put = (b, m) => { if (!b) return; const x = has ? "Start it" : "Set it up for me"; if (b.textContent !== x) b.textContent = x; b.disabled = !!t.busy; const s = t.msg || (has ? "LibreHardwareMonitor is not running" : "LibreHardwareMonitor, from its official page"); if (m.textContent !== s) m.textContent = s; };
    if (box) { const b = box.querySelector(".mm-get"); if (!b._on) { b._on = true; b.addEventListener("click", e => { e.stopPropagation(); this.toolGo(); }); } const m = box.querySelector(".mm-say"), no = !has && this.settings.monTool === "no"; b.style.display = no ? "none" : ""; if (no) { const s = "Off. You can turn them on in Settings > Appearance"; if (m.textContent !== s) m.textContent = s; } else put(b, m); }
    if (ui) {
      put(ui.b, ui.m); const on = this._toolLive && !t.busy; ui.b.style.display = on || t.drop && t.busy ? "none" : ""; if (on && !t.msg) ui.m.textContent = "LibreHardwareMonitor is running \u2713";
      ui.d.style.display = has ? "" : "none"; ui.d.disabled = !!t.busy && !t.drop; ui.d.textContent = t.busy && t.drop ? "Cancel" : ui.arm ? "Click again to delete" : "Delete the app";
    }
  }

  // what the card shows (this server, this computer or both); the numbers come from LibreHardwareMonitor on this computer
  monKids() {
    const h = this.h.bind(this), pick = this.selectControl("Show", "monMode", [["card", "Card only"], ["monitor", "Monitor only"], ["both", "Both"]], () => this.monApplyMode());
    const wide = { className: "mp-msg", style: "flex:1 1 100%" }, line = t => h("div", { ...wide, textContent: t }), has = this.toolHas(), ask = this.settings.monTool, go = has || ask === "yes";
    const btn = (t, fn, alt, title) => h("button", { className: "mp-btn" + (alt ? " alt" : ""), type: "button", textContent: t, title: title || "", onclick: fn });
    const link = () => btn("Download it myself", () => window.open("https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases", "_blank"), true, "Opens its official page on GitHub in your browser");
    const row = (...k) => { const l = link(); l.style.marginLeft = "auto"; return h("div", { style: "flex:1 1 100%;display:flex;flex-wrap:wrap;align-items:center;gap:6px" }, ...k, l); }; // the choices on the left, the link alone on the right
    const say = v => { this.settings.monTool = v; this.store.save("settings", this.saveObj()); this._rebuild?.(); this.toolPaint(); };
    const ui = this._toolUi = go ? { b: btn("", () => this.toolGo()), m: line(""), d: btn("", () => {
      if (this._tool?.busy || ui.arm) { clearTimeout(ui.arm); ui.arm = 0; this.toolDrop(); } else { ui.arm = setTimeout(() => { ui.arm = 0; this.toolPaint(); }, 4000); this.toolPaint(); }
    }, true, "Deletes its files from the Pluginium folder. If you turned on Run On Windows Startup, turn it off in the app first. Its driver PawnIO stays: Windows Settings > Apps removes it") } : null;
    if (go) this.smGet().then(() => true, () => false).then(v => { this._toolLive = v; if (this._toolUi === ui) this.toolPaint(); });
    const need = [line("RAM and uptime work by themselves. CPU, GPU, temperatures and fans need a free app, LibreHardwareMonitor."),
      ...(go ? [row(ui.d, ui.b), ui.m]
      : ask === "no" ? [line("You chose not to install it. Nothing was downloaded."), row(btn("Change my choice", () => say(""), true))]
      : [h("div", { style: "flex:1 1 100%;box-sizing:border-box;padding:9px 12px;border-radius:10px;border:1px solid #d9962b;background:rgba(217,150,43,.1);font-size:12px;line-height:1.5" },
          h("b", { textContent: "Before you agree" }),
          h("ul", { style: "margin:4px 0 0;padding-left:18px;list-style:disc" }, ...["It is a separate program, not made by Pluginium.", "Pluginium downloads it from its official GitHub page (6 MB) into the Pluginium folder, sets it up and starts it.", "It needs administrator permission to read the sensors: Windows asks you every time it starts.", "The first time it may ask to install its driver, PawnIO.", "It shares its readings through a small web server on port " + this.smPort() + "."].map(t => h("li", { textContent: t })))),
        row(btn("I agree, set it up", () => { say("yes"); this.toolGo(); }), btn("No thanks", () => say("no"), true))]),
      line("If you download it yourself: open it, then Options > Remote Web Server > Run.")];
    this.toolPaint();
    if (this.settings.monMode === "card") return [pick, ...need];
    const status = h("div", { className: "mp-msg" });
    const port = h("input", { type: "number", min: "1", max: "65535", value: String(this.smPort()), style: "width:70px", title: "LibreHardwareMonitor: Options > Remote Web Server > Run",
      onchange: e => { this.settings.monPort = Math.min(65535, Math.max(1, Math.round(Number(e.target.value)) || 8085)); e.target.value = String(this.settings.monPort); this.store.save("settings", this.saveObj()); if (this._sm) this._sm.nextAt = 0; } });
    const test = h("button", { className: "mp-btn", type: "button", textContent: "Test", onclick: () => {
      const upTxt = () => { const u = this.smUptime(); return u.ut ? "  Uptime: " + u.ut + " (" + u.via + ")" : "  Uptime error: " + u.why; };
      status.textContent = "Testing...";
      this.smGet().then(l => { status.textContent = (l.length ? "Connected \u2713  " + l.length + " sensors found." : "Connected, but no sensors were listed.") + upTxt(); })
        .catch(e => { status.textContent = "No answer from LibreHardwareMonitor on port " + this.smPort() + " (" + String(e && e.message || e).slice(0, 50) + "). Open it, then Options > Remote Web Server > Run." + upTxt(); });
    } });
    return [pick, h("div", { className: "mp-pick" }, h("span", { className: "mp-lab", textContent: "Port" }), port, test), ...need, status];
  }

  // ==========================================================================
  // 15. THEMES TAB (downloads)
  // ==========================================================================

  utDir() { return require("path").join(this.ppRoot(), "Theme"); }

  utSafe(n) { return typeof n === "string" && /^[\w .()\-]{1,100}\.css$/i.test(n) && n.indexOf("..") < 0; }

  async utList() {
    let names = [];
    try { names = await this.fsCall(require("fs").readdir, this.utDir()); } catch (e) { return []; }
    return names.filter(n => this.utSafe(n)).sort((a, b) => a.localeCompare(b));
  }

  async utManifest() {
    const r = await fetch(this.THEMES_URL + "?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("the themes list could not be loaded (" + r.status + ")");
    const j = await r.json(), arr = Array.isArray(j) ? j : j && j.themes;
    if (!Array.isArray(arr)) throw new Error("the themes list is not in the expected format");
    const base = new URL(this.THEMES_URL), out = [];
    for (const t of arr) {
      try {
        if (!t || typeof t.file !== "string") continue;
        const u = new URL(t.file, base);
        if (u.origin !== base.origin || !/\.css$/i.test(u.pathname)) continue; // only .css files from the same website
        const file = decodeURIComponent(u.pathname.split("/").pop());
        if (!this.utSafe(file)) continue;
        let preview = "";
        if (typeof t.preview === "string") { try { const pu = new URL(t.preview, base); if (pu.origin === base.origin && /\.(png|jpe?g|webp|gif)$/i.test(pu.pathname)) preview = pu.href; } catch (e) {} }
        out.push({ name: String(t.name || file.replace(/\.css$/i, "")).slice(0, 80), file, url: u.href, preview, previewBad: typeof t.preview === "string" && !!t.preview && !preview, description: String(t.description || "").slice(0, 300), version: String(t.version || "").slice(0, 20) });
      } catch (e) {}
    }
    return out;
  }

  async utDownload(t, onProg) {
    const r = await fetch(t.url + "?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw new Error("download failed (" + r.status + ")");
    let css = "";
    if (r.body && r.body.getReader) {
      const total = Number(r.headers.get("content-length")) || 0, rd = r.body.getReader(), dec = new TextDecoder("utf-8");
      let got = 0;
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        got += value.length; css += dec.decode(value, { stream: true });
        if (css.length > 30e6) throw new Error("the theme file is too big");
        if (onProg) onProg(total ? Math.min(got / total, 0.95) : Math.min(0.9, got / (got + 2e6)));
      }
      css += dec.decode();
    } else css = await r.text();
    if (!css || css.length > 30e6) throw new Error("the theme file is empty or too big");
    const fs = require("fs"), path = require("path"), dir = this.utDir();
    await this.fsCall(fs.mkdir, dir, { recursive: true });
    await this.fsCall(fs.writeFile, path.join(dir, t.file), css, "utf8");
  }

  // preview picture of a theme (a picture file on the website, shown only in this tab; loaded once and kept as a local blob)
  utPreview(url) {
    const m = this._utImg || (this._utImg = new Map()), er = this._utErr || (this._utErr = {});
    if (!m.has(url)) m.set(url, fetch(url + "?t=" + Date.now(), { cache: "no-store" })
      .then(r => { if (!r.ok) { er[url] = "HTTP " + r.status + " (file not found)"; throw new Error("x"); } return r.blob(); })
      .then(b => { if (b.size > 8e6) { er[url] = "picture too big"; return ""; } if (!/^image\//.test(b.type)) { er[url] = "not a picture (" + (b.type || "?") + ")"; return ""; } return URL.createObjectURL(b); })
      .catch(() => { if (!er[url]) er[url] = "could not load"; return ""; }));
    return m.get(url);
  }

  // the picture area of a small theme card (click it to see the picture big; green check circle on its left when the theme is on)
  utShot(t, on) {
    const wrap = this.h("div", { style: "position:relative;width:100%;aspect-ratio:16/10;border-radius:6px;overflow:hidden;background:color-mix(in srgb,currentColor 8%,transparent);display:flex;align-items:center;justify-content:center" });
    const note = this.h("span", { className: "mp-msg", style: "font-size:10px", textContent: t.preview ? "Loading..." : (t.previewBad ? "Preview name or type not valid" : "No preview") });
    wrap.append(note);
    let big = "";
    if (t.preview) {
      const img = this.h("img", { alt: t.name, style: "display:none;width:100%;height:100%;object-fit:cover" });
      wrap.append(img);
      this.utPreview(t.preview).then(u => { if (u) { big = u; img.src = u; img.style.display = "block"; note.style.display = "none"; wrap.style.cursor = "zoom-in"; wrap.title = "Click to enlarge"; } else note.textContent = "Preview: " + ((this._utErr && this._utErr[t.preview]) || "failed"); });
      wrap.onclick = () => { if (big) this.utLightbox(big, t.name); };
    }
    if (on) wrap.append(this.h("div", { textContent: "\u2713", title: "This theme is on", style: "position:absolute;left:4px;top:4px;width:16px;height:16px;border-radius:50%;background:#00d65f;color:#fff;font-weight:900;font-size:10px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.5)" }));
    return wrap;
  }

  utLightbox(url, title) {
    const D = this.uDoc();
    const old = D.getElementById("mp-lightbox"); if (old) old.remove();
    const ov = D.createElement("div"); ov.id = "mp-lightbox";
    ov.style.cssText = "position:fixed;inset:0;z-index:2147483000;background:rgba(0,0,0,.86);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;cursor:zoom-out;padding:24px";
    const im = D.createElement("img"); im.src = url;
    im.style.cssText = "max-width:94vw;max-height:84vh;object-fit:contain;border-radius:10px;box-shadow:0 10px 50px rgba(0,0,0,.7)";
    const cap = D.createElement("div"); cap.textContent = title; cap.style.cssText = "color:#fff;font:600 14px sans-serif";
    const key = e => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    const close = () => { ov.remove(); D.removeEventListener("keydown", key, true); };
    ov.onclick = close; D.addEventListener("keydown", key, true);
    ov.append(im, cap); D.body.append(ov);
  }

  utClearImgs() { try { if (this._utImg) for (const p of this._utImg.values()) p.then(u => u && URL.revokeObjectURL(u)); } catch (e) {} this._utImg = null; this._utErr = {}; }

  async utApply() {
    const file = this.settings && this.settings.activeTheme;
    this.api.DOM.removeStyle("Pluginium-usertheme");
    const had = !!this._utRgb; this._utRgb = null;
    if (!file || !this.utSafe(file)) { if (had) this.refreshStyles(); return; }
    let css = "";
    try { css = await this.fsCall(require("fs").readFile, require("path").join(this.utDir(), file), "utf8"); } catch (e) { this.settings.activeTheme = ""; if (had) this.refreshStyles(); return; }
    if (css) this.api.DOM.addStyle("Pluginium-usertheme", css);
    this._utRgb = this.utPickColor(css);
    this.refreshStyles(); this.updateHeader(); // card, monitor and bubbles take the theme color
  }

  upVer(src) { const m = /@version\s+([\w.\-]+)/.exec(src || ""); return m ? m[1] : ""; }
  upCmp(a, b) { const x = String(a).split("."), y = String(b).split("."); for (let i = 0; i < Math.max(x.length, y.length); i++) { const p = parseInt(x[i], 10) || 0, q = parseInt(y[i], 10) || 0; if (p !== q) return p > q ? 1 : -1; } return 0; }
  upSafe(n) { return typeof n === "string" && /^[\w .()\-]{1,100}\.plugin\.js$/i.test(n) && !n.includes(".."); }
  upList() { return (this._up.list || []).filter(x => x.status === "update"); }
  upKey() { return this.upList().map(x => x.name + "@" + x.version).sort().join(); }
  upFresh() { const k = this.upKey(); return !!k && this.store.load("upSeen") !== k; } // an update the user has not looked at yet
  upMark(b) { // the number on the tab = plugins that really have a newer file on the site; the word turns green on and off as long as there is one
    try {
      b = b || this._dlgEl?.querySelector('.mp-tab[data-k="updates"]'); if (!b) return;
      const n = this.upList().length, old = b.querySelector(".upx-n");
      b.classList.toggle("upg", n > 0);
      if (!n) { if (old) old.remove(); return; }
      if (old) old.textContent = String(n); else b.append(this.h("span", { className: "upx-n", textContent: String(n) }));
    } catch (e) {}
  }
  upSeen() { if (!this.upFresh()) return; this.store.save("upSeen", this.upKey()); this.upBadge(); }
  upOpen() { this.modPickClose(); this._tab = "updates"; this.dlgRefresh(); this.openDialog(); }
  // "New update": a small bubble that comes out of the floating button. It stands next to the button, not inside it: the button's own glow would give it a shadow.
  upBadge() {
    const l = document.getElementById("ppm-launch"); let t = document.getElementById("ppm-upd");
    if (!l || !this.upFresh()) { this._upMo?.disconnect(); this._upMo = null; t?.remove(); return; }
    if (!t) { t = this.h("div", { id: "ppm-upd", innerHTML: "<svg><path/></svg><span>New update</span>", title: "Open the Updates tab", onclick: () => this.upOpen() }); document.body.append(t); }
    const place = () => {
      const z = l.offsetWidth, x = parseFloat(l.style.left) || 0, y = parseFloat(l.style.top) || 0, w = t.offsetWidth, h = 24, left = x + z + 4 + w > innerWidth;
      t.classList.toggle("lf", left); // no room on the right: it comes out on the left
      t.style.left = (left ? x - w - 4 : x + z + 4) + "px"; t.style.top = Math.max(0, Math.min(innerHeight - h, y + z / 2 - h / 2)) + "px";
      t.querySelector("path").setAttribute("d", "M16 1H" + (w - 9) + "a8 8 0 0 1 8 8v6a8 8 0 0 1-8 8H16a8 8 0 0 1-8-8L1 12L8 9a8 8 0 0 1 8-8z");
    };
    place(); this._upMo?.disconnect(); this._upMo = new MutationObserver(place); this._upMo.observe(l, { attributes: true, attributeFilter: ["style"] }); // follows the button while it is dragged
  }
  upAuto() { // looks for updates by itself
    clearTimeout(this._upT); this._upT = setTimeout(async () => { await this.upCheck(); if (this._upT) this.upAuto2(); }, 45000);
  }
  upAuto2() { this._upT = setTimeout(async () => { await this.upCheck(); if (this._upT) this.upAuto2(); }, 6 * 3600 * 1000); }


  // the version written inside the file that is on the site (null = the file is not there). Only the start of the file is downloaded.
  async upRemote(url) {
    const ac = new AbortController(), tm = setTimeout(() => ac.abort(), 15000);
    try {
      const res = await fetch(url + "?t=" + Date.now(), { cache: "no-store", signal: ac.signal });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("HTTP " + res.status);
      const rd = res.body.getReader(), dec = new TextDecoder(); let txt = "";
      for (;;) {
        const { done, value } = await rd.read();
        if (value) txt += dec.decode(value, { stream: true });
        if (/@version\s+[\w.\-]+\s/.test(txt) || done || txt.length > 65536) { try { rd.cancel().catch(() => {}); } catch (e) {} break; }
      }
      const v = this.upVer(txt); if (!v) throw new Error("no version in the file");
      return v;
    } finally { clearTimeout(tm); }
  }

  // the installed copy, whatever its file is called: { version, file } or null
  async upLocal(name, file) {
    const read = async f => { try { return this.upVer(await this.fsCall(require("fs").readFile, require("path").join(BdApi.Plugins.folder, f), "utf8")); } catch (e) { return null; } };
    let p = null; try { p = BdApi.Plugins.get(name); } catch (e) {}
    if (p && this.upSafe(p.filename)) { const v = await read(p.filename); if (v !== null) return { version: v, file: p.filename }; }
    const v = await read(file); return v === null ? null : { version: v, file };
  }

  // an update is shown only when the file on the site is newer than the installed one; the number written in latest.json does not count
  async upCheck() {
    const st = this._up; if (st.busy) return;
    st.busy = true; st.err = "";
    try {
      const url = this.UPDATES_URL, res = await fetch(url + "?t=" + Date.now(), { cache: "no-store" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      const data = await res.json(), arr = Array.isArray(data) ? data : (data && data.plugins) || [], base = new URL(url);
      const one = async t => {
        const file = t && (t.file || ""); if (!this.upSafe(file)) return null;
        let u; try { u = new URL(t.url || file, base); } catch (e) { return null; }
        if (u.origin !== base.origin) return null;
        const name = String(t.name || file.replace(/\.plugin\.js$/i, "")), loc = await this.upLocal(name, file);
        let ver = "", note = "";
        try { const v = await this.upRemote(u.href); if (v === null) { if (!loc) return null; note = "Not on the site"; } else ver = v; } catch (e) { if (!loc) return null; note = "Could not check this one"; }
        const status = !loc ? "new" : ver && this.upCmp(ver, loc.version) > 0 ? "update" : "ok";
        const said = String(t.version || "") === ver; // the news and the date belong to the version written next to them
        return { name, file: loc ? loc.file : file, version: ver, url: u.href, local: loc ? loc.version : null, status, note, description: String(t.description || ""),
          news: said && Array.isArray(t.changes) ? t.changes.filter(x => typeof x === "string" && x.trim()).slice(0, 8).map(x => x.slice(0, 200)) : [], date: said && typeof t.date === "string" ? t.date.slice(0, 20) : "" };
      };
      st.list = (await Promise.all(arr.slice(0, 40).map(one))).filter(Boolean);
      st.time = Date.now(); this.store.save("upLast", st.time);
    } catch (e) { st.err = e && e.message ? e.message : "could not check"; st.list = st.list || []; }
    st.busy = false;
    try { if (this._tab === "updates" && this._upUi?.root.isConnected) { this.upMark(); this._upUi.draw(); } else this.dlgRefresh(); this.upBadge(); } catch (e) {}
  }

  async upInstall(it) {
    const fs = require("fs"), path = require("path"), P = BdApi.Plugins;
    const res = await fetch(it.url + "?t=" + Date.now(), { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const txt = await res.text(), nm = ((/@name\s+(.+)/.exec(txt) || [])[1] || "").trim();
    if (!nm || txt.length < 200) throw new Error("not a valid plugin file");
    if (nm !== it.name) throw new Error("the file on the site is another plugin");
    if (it.local !== null && this.upCmp(this.upVer(txt), it.local) <= 0) throw new Error("the new version is not on the site yet");
    await this.fsCall(fs.writeFile, path.join(P.folder, it.file), txt, "utf8");
    if (it.name === "Pluginium") return; // BetterDiscord loads the new main file by itself
    await new Promise(r => setTimeout(r, it.status === "new" ? 2000 : 300));
    try {
      if (P.get(nm)) { if (it.status !== "new") { P.reload(nm); await new Promise(r => setTimeout(r, 800)); } P.enable(nm); }
    } catch (e) {}
  }

  updatesTab() {
    const h = this.h.bind(this), st = this._up;
    // name, letter (when the plugin is not running, so its own icon is unknown), color, text, module id, needs the core
    const INFO = {
      "Pluginium": ["Pluginium Core", "", "transparent", "Header card for the member list with clock, weather and live member counts, plus bubbles, backgrounds, themes and all the settings."],
      "Pluginium.IRC": ["IRC", "#", "#8b5cf6", "A full IRC chat window inside Discord, with rooms, private messages and sounds.", "irc", 1],
      "Pluginium.Messenger": ["Messenger", "M", "#0ea5a5", "Your friends list and direct messages in one small window.", "messenger", 1],
      "Pluginium.ChatRooms": ["Chat Rooms", "R", "#db2777", "Turns the channels of your servers into MSN style chat rooms.", "rooms", 1],
      "Pluginium.AutoStatus": ["Auto Status", "A", "#d97706", "Changes your Discord status or your status sentence, now or after a delay you choose."] // works alone
    };
    const info = it => INFO[it.name] || [it.name.replace(/^Pluginium\./, ""), it.name.replace(/^Pluginium\./, "").charAt(0).toUpperCase(), "#475a86", it.description];
    const icon = (I, el) => { const m = I[4] && this.mods.get(I[4]), s = m && m.button && m.button.icon; if (s) el.innerHTML = s; else if (I[1]) el.textContent = I[1]; else el.append(h("img", { src: this.fwLogoUri(), draggable: false })); return el; };
    const toast = (m, type) => { try { this.api.UI.showToast("Pluginium: " + m, { type: type || "error" }); } catch (e) {} };
    const wait = t => new Promise(r => setTimeout(r, t));
    const btn = (text, cls, fn) => h("button", { type: "button", className: "ob-b " + cls, textContent: text, disabled: !!(st.busy || st.work), onclick: fn });
    const draw = () => { if (this._upUi?.root.isConnected) this._upUi.draw(); };
    const again = async () => { const p = this.upCheck(); draw(); await p; };
    const run = async items => { // one after the other, the main plugin last (it restarts this window)
      if (st.work || st.busy) return;
      for (const it of [...items].sort((a, b) => (a.name === "Pluginium") - (b.name === "Pluginium"))) {
        const down = it.status === "new"; st.work = it.name; draw();
        try {
          await Promise.all([this.upInstall(it), wait(900)]);
          Object.assign(it, { status: "ok", local: it.version, fresh: true }); st.work = "-"; this._upUi?.pulse(); toast(info(it)[0] + (down ? " downloaded" : " updated"), "success"); draw(); await wait(800);
        } catch (e) { toast(info(it)[0] + ": " + (e && e.message ? e.message : "failed")); }
      }
      st.work = ""; again();
    };
    const del = async it => {
      try { try { BdApi.Plugins.disable(it.name); } catch (e) {} await this.fsCall(require("fs").unlink, require("path").join(BdApi.Plugins.folder, it.file)); toast(info(it)[0] + " deleted", "success"); } catch (e) { toast("could not delete the file"); }
      again();
    };
    // the plugins on the site, and the installed ones that are not there. The core is always the first one
    const rank = { update: 0, ok: 1, new: 2 };
    const all = () => {
      const l = [...(st.list || [])];
      for (const n in INFO) { const p = !l.some(x => x.name === n) && BdApi.Plugins.get(n); if (p) l.push({ name: n, file: p.filename, local: p.version, version: p.version, status: "ok", note: st.list === null || st.err ? " " : "Not on the site yet", news: [] }); }
      return l.sort((a, b) => (b.name === "Pluginium") - (a.name === "Pluginium") || rank[a.status] - rank[b.status]);
    };
    const hm = t => { const x = new Date(t), m = String(x.getMinutes()).padStart(2, "0"); return this.settings.clock24 ? String(x.getHours()).padStart(2, "0") + ":" + m : (x.getHours() % 12 || 12) + ":" + m + (x.getHours() < 12 ? " AM" : " PM"); };

    // top: the logo with the plugins going around it, the clock, how many updates, when the last check was
    const RING = "M23.8 125A98 22 -16 0 1 212.2 71A98 22 -16 0 1 23.8 125", // flat enough for its front half to cross the logo
      // the meteor: five blue strokes for the tail, four light ones for the oval head. Length, width, opacity, how far behind the tip
      LINE = `<path class="ob-r1" d="${RING}"/><g class="ob-met">${[[50, 1.6, .3, 1], [39, 2.1, .35, 1.5], [29, 2.7, .45, 2.2], [20, 3.3, .5, 3], [12, 3.9, .6, 4], [12, 1.4, .6, 0], [10, 2.3, .5, .8], [7.5, 3.2, .5, 2.1], [4, 4.1, .5, 3.8]].map(([n, w, o, k]) => `<path class="ob-flow" pathLength="400" d="${RING}" style="--d:${n + k}px;stroke-width:${w};opacity:${o};stroke-dasharray:${n} ${400 - n}"/>`).join("")}</g>`;
    const stage = h("div", { className: "ob-st", innerHTML: `<svg viewBox="0 0 236 200"><defs><linearGradient id="obG"><stop stop-color="#b13dff"/><stop offset="1" stop-color="#35c8ff"/></linearGradient></defs><ellipse class="ob-r2" cx="118" cy="98" rx="86" ry="30" transform="rotate(34 118 98)"/>${LINE}<circle class="ob-pr" cx="118" cy="98" r="56"/></svg><svg class="ob-fr" viewBox="0 0 236 200">${LINE}</svg><div class="ob-wave"></div>` });
    const core = h("img", { className: "ob-core", src: this.fwLogoUri(), draggable: false }), ring = stage.querySelector(".ob-pr"), wv = stage.querySelector(".ob-wave"); stage.querySelector(".ob-fr").before(core);
    let sd = 7; const rnd = () => (sd = sd * 16807 % 2147483647) / 2147483647;
    const dust = h("div", { className: "ob-dust", style: "box-shadow:" + Array.from({ length: 46 }, () => `${Math.round(rnd() * 620)}px ${Math.round(rnd() * 230)}px 0 ${rnd() > .8 ? .6 : 0}px rgba(200,220,255,${(.25 + rnd() * .6).toFixed(2)})`).join() });
    const clk = h("div", { className: "ob-ck" }), title = h("div", { className: "ob-ti" }), lastEl = h("div", { className: "ob-la" }), acts = h("div", { className: "ob-bs" }), rows = h("div", { className: "ob-l" });
    const root = h("div", { className: "ob" }, h("div", { className: "ob-hero" }, dust, stage, h("div", { className: "ob-tx" }, clk, title, lastEl, acts)), rows);

    const tick = () => {
      const now = Date.now(), last = st.time || Number(this.store.load("upLast")) || 0; clk.textContent = hm(now);
      if (st.busy) { lastEl.textContent = "Please wait"; return; }
      if (!last) { lastEl.textContent = "Not checked yet"; return; }
      const min = Math.floor((now - last) / 60000), today = new Date(last).toDateString() === new Date(now).toDateString();
      const ago = min < 1 ? "just now" : min < 60 ? min + (min === 1 ? " minute ago" : " minutes ago") : min < 1440 ? Math.floor(min / 60) + (min < 120 ? " hour ago" : " hours ago") : Math.floor(min / 1440) + (min < 2880 ? " day ago" : " days ago");
      lastEl.textContent = st.err ? "Last good check: " : "Last check: ";
      lastEl.append(h("b", { textContent: (today ? "today" : new Date(last).toLocaleDateString()) + ", " + hm(last) }), " (" + ago + ")");
    };
    { const t = setInterval(() => root.isConnected ? tick() : clearInterval(t), 1000); }

    let planets = "", first = !st.work, prog = null;
    const row = (it, k) => {
      const I = info(it), up = it.status === "update", ver = h("span", { className: "ob-v" }), off = !!(st.busy || st.work), work = st.work === it.name;
      if (up) ver.append("v" + it.local + " \u2192 ", h("em", { textContent: "v" + it.version })); else ver.append(h(it.fresh ? "em" : "span", { className: it.fresh ? "nw" : "", textContent: "v" + (it.local || it.version) }));
      const act = h("div", { className: "ob-a" });
      if (work) act.append(h("span", { className: "ob-ok", textContent: up ? "Updating..." : "Downloading..." }));
      else if (up) act.append(btn("Update", "go", () => run([it])));
      else if (it.status === "new") act.append(btn("Download", "", () => run([it])));
      else if (it.note) act.append(h("span", { className: "ob-v", textContent: it.note }));
      else act.append(h("span", { className: "ob-ok" + (it.fresh ? " nw" : ""), innerHTML: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Up to date' }));
      if (it.local !== null && it.name !== "Pluginium") act.append(h("button", { type: "button", className: "ob-bin", title: "Delete " + I[0], disabled: off, onclick: () => del(it), innerHTML: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/></svg>' }));
      it.fresh = false;
      const r = h("div", { className: "ob-w" + (up ? " up" : "") + (first ? " in" : ""), style: `--c:${I[2]};--k:${k}` }, icon(I, h("div", { className: "ob-i" })),
        h("div", {}, h("div", { className: "ob-h" }, h("b", { textContent: I[0] }), ver), h("div", { className: "ob-d", textContent: I[3] }, ...(I[5] ? [h("b", { textContent: " Needs Pluginium Core." })] : []))), act,
        ...(up && it.date ? [h("div", { className: "ob-ne", textContent: "Published " + it.date })] : []), ...(up && it.news.length ? [h("ul", { className: "ob-ne" }, ...it.news.map(x => h("li", { textContent: x })))] : []), ...(work ? [h("div", { className: "ob-bar" })] : []));
      r.dataset.r = it.name; return r;
    };
    const paint = () => {
      const l = all(), ups = this.upList(), key = l.map(x => x.name + (x.status === "new")).sort().join(), w = st.work && l.find(x => x.name === st.work);
      if (key !== planets) { // one planet for each add-on, the same distance apart
        planets = key; stage.querySelectorAll(".ob-n").forEach(e => e.remove());
        const add = l.filter(x => x.name !== "Pluginium").sort((a, b) => a.name.localeCompare(b.name));
        add.forEach((it, k) => { const I = info(it), n = icon(I, h("button", { type: "button", className: "ob-n" + (it.status === "new" ? " no" : ""), title: I[0] + (it.status === "new" ? " (not installed)" : ""), style: `--c:${I[2]};--o:${-(k / add.length + Date.now() / 48000 % 1)};offset-path:path("${RING}")`, onclick: () => { const r = [...rows.children].find(x => x.dataset.r === it.name); if (!r) return; r.scrollIntoView({ block: "nearest", behavior: "smooth" }); r.classList.add("hi"); setTimeout(() => r.classList.remove("hi"), 1100); } })); n.dataset.n = it.name; stage.append(n); });
      }
      for (const n of stage.querySelectorAll(".ob-n")) { n.classList.toggle("up", ups.some(x => x.name === n.dataset.n)); n.classList.toggle("wk", st.work === n.dataset.n); }
      requestAnimationFrame(() => stage.querySelectorAll(".ob-n,.ob-flow").forEach(n => n.getAnimations().forEach(a => a.updatePlaybackRate(st.busy ? 6 : 1)))); // the planets hurry while it is checking
      title.textContent = w ? (w.status === "new" ? "Downloading " : "Updating ") + info(w)[0] : st.busy ? "Checking for updates" : st.err ? "Could not reach the update site" : !(st.list || []).length ? "No Pluginium files on the site yet" : ups.length ? ups.length + (ups.length > 1 ? " updates ready" : " update ready") : "Everything is up to date";
      acts.replaceChildren(...(ups.length && !st.err ? [btn("Update all", "go", () => run(ups))] : []), btn(st.err ? "Try again" : "Check now", "q", again));
      // parts: the core, then what has an update, then what is up to date (an updated one moves down there), then what is not installed
      const part = it => it.name === "Pluginium" ? "Main plugin" : it.status === "update" ? "Updates ready" : it.status === "new" ? "Not installed" : l.some(x => x.status === "ok" && x.note && x.name !== "Pluginium") ? "Installed" : "Up to date";
      rows.replaceChildren(...l.flatMap((it, k) => { const t = part(it), r = row(it, k); return k && part(l[k - 1]) === t ? [r] : [h("div", { className: "ob-sec", textContent: t }), r]; })); if (l.length) first = false;
      if (w) prog = [[ring, [{ strokeDashoffset: 352 }, { strokeDashoffset: 35 }]], [rows.querySelector(".ob-bar"), [{ transform: "scaleX(0)" }, { transform: "scaleX(.9)" }]]].map(([e, f]) => e.animate(f, { duration: 2500, easing: "cubic-bezier(.1,.7,.3,1)", fill: "forwards" }));
      else if (prog) { prog.forEach(a => a.cancel()); prog = null; }
      tick();
    };
    const pulse = () => { // an update is in: the ring closes and a wave leaves the logo
      ring.animate([{ strokeDashoffset: 35, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: .4 }, { strokeDashoffset: 0, opacity: 0 }], 700);
      wv.animate([{ transform: "scale(.6)", opacity: 1 }, { transform: "scale(2.5)", opacity: 0 }], { duration: 950, easing: "ease-out" });
      core.animate([{ scale: 1 }, { scale: 1.2 }, { scale: 1 }], { duration: 560, easing: "ease-out" });
    };
    this._upUi = { root, draw: () => { this.upSeen(); paint(); }, pulse };
    if (st.list === null && !st.busy) this.upCheck();
    this.upSeen(); paint();
    return root;
  }

  themesTab() {
    const h = this.h.bind(this), st = this._ut || (this._ut = { list: null, err: "", busy: false, inst: null });
    const btn = (text, fn, alt) => h("button", { className: "mp-btn" + (alt ? " alt" : ""), type: "button", textContent: text, onclick: fn });
    const redo = () => { try { this._rebuild && this._rebuild(); } catch (e) {} };
    const toast = (m, type) => { try { this.api.UI.showToast("Pluginium: " + m, { type: type || "error" }); } catch (e) {} };
    const save = () => this.store.save("settings", this.saveObj());
    const small = (b, extra) => { b.style.cssText += ";padding:3px 5px;font-size:10.5px;line-height:1.3;border-radius:6px;min-height:0" + (extra ? ";" + extra : ""); return b; };
    const load = async () => {
      st.busy = true; st.err = "";
      try { st.list = await this.utManifest(); } catch (e) { st.err = e && e.message ? e.message : "could not load the themes"; st.list = st.list || []; }
      try { st.inst = await this.utList(); } catch (e) { st.inst = []; }
      st.busy = false; redo();
    };
    if (!st.busy && (st.list === null || st.inst === null)) load();
    const inst = st.inst || [], active = this.settings.activeTheme;
    const card = (...kids) => h("div", { style: "display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:10px 12px;margin:0 0 8px;border-radius:10px;border:1px solid color-mix(in srgb,currentColor 18%,transparent)" }, ...kids);
    const grow = (...kids) => h("div", { style: "flex:1 1 200px;min-width:0" }, ...kids);

    const web = [small(btn(st.busy ? "Loading..." : "Refresh list", () => { if (!st.busy) { this.utClearImgs(); st.list = null; st.inst = null; redo(); } }, true), "flex:0 0 auto")];
    if (st.err) web.push(h("div", { className: "mp-msg", textContent: "Could not load the list: " + st.err }));
    else if (st.list && !st.list.length && !st.busy) web.push(h("div", { className: "mp-msg", textContent: "No themes yet" }));
    const cards = [];
    for (const t of st.list || []) {
      const have = inst.includes(t.file), rec = this.settings.themeVer && this.settings.themeVer[t.file];
      const newer = have && !!t.version && !!rec && rec !== t.version, on = active === t.file;
      const dlBtn = label => {
        let b;
        const fill = p => { b.style.backgroundRepeat = "no-repeat"; b.style.backgroundImage = "linear-gradient(90deg,#00d65f " + p * 100 + "%,transparent " + p * 100 + "%)"; };
        b = btn(label, async () => {
          if (b.dataset.busy) return;
          b.dataset.busy = "1"; b.style.color = "#fff"; b.style.textShadow = "0 1px 3px rgba(0,0,0,.65)"; fill(0.02);
          try {
            await this.utDownload(t, p => { fill(p); b.textContent = Math.round(p * 100) + "%"; });
            if (!this.settings.themeVer) this.settings.themeVer = {};
            this.settings.themeVer[t.file] = t.version; save();
            fill(1); b.textContent = "Downloaded \u2713";
            await new Promise(r => setTimeout(r, 350));
            st.inst = await this.utList(); if (on) await this.utApply();
            toast(newer ? "Theme updated" : "Theme downloaded", "success");
          } catch (e) { toast(e && e.message ? e.message : "download failed"); }
          redo();
        }, true);
        b.style.flex = have ? "0 0 auto" : "1 1 100%"; small(b);
        return b;
      };
      const applyBtn = small(btn(on ? "Turn off" : "Apply", async () => { this.settings.activeTheme = on ? "" : t.file; if (!on) { this.paintClear(); this.settings.discordTheme = "off"; this.applyThemeStyle(); } save(); await this.utApply(); redo(); }, on), "flex:1 1 auto");
      const delBtn = btn("\uD83D\uDDD1", async () => {
        try {
          await this.fsCall(require("fs").unlink, require("path").join(this.utDir(), t.file));
          if (this.settings.themeVer) delete this.settings.themeVer[t.file];
          if (this.settings.activeTheme === t.file) { this.settings.activeTheme = ""; await this.utApply(); }
          save(); st.inst = await this.utList(); toast("Theme deleted", "success");
        } catch (e) { toast("could not delete the file"); }
        redo();
      }, true);
      delBtn.title = "Delete this theme from the Theme folder"; small(delBtn, "flex:0 0 auto;width:22px;min-width:0;padding:3px 0;background:#d83c3e;color:#fff;border-color:#d83c3e"); delBtn.style.setProperty("padding", "1px 0", "important"); delBtn.style.setProperty("box-sizing", "border-box", "important"); delBtn.style.setProperty("width", "20px", "important"); delBtn.style.setProperty("font-size", "10px", "important"); delBtn.style.setProperty("line-height", "1.2", "important"); applyBtn.style.setProperty("padding", "1px 8px", "important"); applyBtn.style.setProperty("font-size", "10px", "important"); applyBtn.style.setProperty("line-height", "1.2", "important"); applyBtn.style.setProperty("box-sizing", "border-box", "important"); applyBtn.style.setProperty("min-width", "0", "important");
      const row = h("div", { style: "display:flex;gap:4px;align-items:center;margin-top:4px" }, ...(!have ? [dlBtn("Download")] : [...(newer ? [dlBtn("Update")] : []), applyBtn, delBtn]));
      cards.push(h("div", { style: "display:flex;flex-direction:column;min-width:0;padding:5px;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 18%,transparent)" },
        h("div", { style: "font-weight:700;font-size:11px;margin:0 0 1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis", textContent: t.name + (t.version ? "  v" + t.version : "") }),
        this.utShot(t, on), row));
    }

    if (cards.length) web.push(h("div", { style: "display:grid;grid-template-columns:repeat(4,minmax(0,140px));justify-content:start;gap:8px;margin-top:8px" }, ...cards));

    const mine = [];
    mine.push(small(btn("Open Theme folder", async () => {
      try { await this.fsCall(require("fs").mkdir, this.utDir(), { recursive: true }); const r = await require("electron").shell.openPath(this.utDir()); if (r) toast(r); } catch (e) { toast("could not open the folder"); }
    }, true), "flex:0 0 auto"));
    const webFiles = new Set((st.list || []).map(t => t.file)), own = inst.filter(f => !webFiles.has(f));
    for (const f of own) {
      const on = active === f;
      mine.push(card(
        grow(h("div", { style: "font-weight:700", textContent: f.replace(/\.css$/i, "") + (on ? "  (on)" : "") })),
        btn(on ? "Turn off" : "Apply", async () => { this.settings.activeTheme = on ? "" : f; if (!on) { this.paintClear(); this.settings.discordTheme = "off"; this.applyThemeStyle(); } save(); await this.utApply(); redo(); }, on),
        btn("Delete", async () => {
          try { await this.fsCall(require("fs").unlink, require("path").join(this.utDir(), f)); if (this.settings.themeVer) { delete this.settings.themeVer[f]; save(); } if (on) { this.settings.activeTheme = ""; save(); await this.utApply(); } st.inst = await this.utList(); } catch (e) { toast("could not delete the file"); }
          redo();
        }, true)));
    }
    return h("div", { className: "mp-cols" }, ...this.colorsThemeSections(), this.sec("Theme store", ...web), this.sec("My own themes", ...mine));
  }

  // ==========================================================================
  // 16. SETTINGS WINDOW: controls and tabs
  // ==========================================================================

  // Themes tab: the plugin's own recolor of the whole Discord window (not a website theme): on / off button, the 10 Discord colors and the presets
  colorsThemeSections() {
    const h = this.h.bind(this);
    const presets = h("div", { className: "mp-seg" }), pbtns = [];
    // the chosen preset turns green: it is the one whose colors equal the current colors (a hand-made change turns it off)
    const isOn = colors => { const want = Object.assign({}, this.DEFAULT_COLORS, colors); return Object.keys(want).filter(k => k !== "uiFr").every(k => String(this.settings.colors[k]).toLowerCase() === String(want[k]).toLowerCase()); };
    const mark = () => pbtns.forEach(([b, colors]) => b.classList.toggle("mp-on", this.settings.discordTheme === "colors" && isOn(colors)));
    for (const [name, colors] of Object.entries(this.PRESETS)) {
      const b = h("button", { className: "mp-btn alt", type: "button", textContent: name, onclick: async () => {
        this.paintClear(); // the preset colors the card too
        if (this.settings.discordTheme === "colors" && isOn(colors)) {
          this.settings.discordTheme = "off";
          Object.assign(this.settings.colors, this.DEFAULT_COLORS);
        } else {
          this.settings.discordTheme = "colors";
          if (this.settings.activeTheme) { this.settings.activeTheme = ""; await this.utApply(); }
          Object.assign(this.settings.colors, this.DEFAULT_COLORS, colors);
        }
        this.applyThemeStyle(); this.refreshStyles(); this.updateHeader?.(); this.save(); mark(); this._rebuild?.();
      } });
      pbtns.push([b, colors]); presets.append(b);
    }
    mark();
    const field = this.colorField("uiFr"), own = () => { field.style.display = this.settings.uiFrTheme ? "none" : ""; }; // its own color is needed only without the theme's
    const frames = this.sec("Discord frames",
      (() => {
        const mk = (t, on, fn) => { const b = h("button", { className: "mp-btn alt", type: "button", textContent: t, onclick: () => { fn(); this.applyThemeStyle(); this.save(); upd(); } }); b._on = on; return b; };
        const fb = mk("Show frames", () => this.settings.uiFrames, () => { this.settings.uiFrames = !this.settings.uiFrames; });
        const upd = () => fb.classList.toggle("mp-on", !!fb._on());
        upd();
        const seg = h("div", { className: "mp-seg" }, fb); seg.style.flex = "0 0 auto"; return seg;
      })(),
      this.selectControl("Shape", "uiFrShape", this.FR_SHAPES, () => this.applyThemeStyle()),
      this.rangeControl("Line", "uiFrW", 1, 4, 1, () => this.applyThemeStyle(), "px"),
      this.toggle("Theme color", "uiFrTheme", () => { this.applyThemeStyle(); own(); }, "On = the frames take the color of the theme"),
      field);
    own();
    return [
      this.sec("Color presets", presets, this.fold("Discord colors", h("div", { style: "display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));column-gap:14px;row-gap:8px;margin-top:8px" }, ...["bg1", "bg2", "bg3", "float", "sel", "hover", "input", "text", "muted", "accent"].map(k => this.colorField(k))))),
      frames];
  }

  h(tag, props = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "style") e.style.cssText = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e[k] = v;
    }
    kids.flat().forEach(c => e.append(c));
    return e;
  }

  toggle(label, key, after, tip) {
    return this.h("label", { className: "mp-check", title: tip || "" },
      this.h("input", { type: "checkbox", checked: !!this.settings[key], onchange: e => { this.settings[key] = e.target.checked; this.save(); after?.(); } }), label);
  }

  // up to 4 choices = buttons as wide as their text, more = a list
  selectControl(label, key, opts, after) {
    const set = v => { this.settings[key] = v; this.store.save("settings", this.saveObj()); after?.(); };
    if (opts.length <= 4) return this.segControl(label, opts, () => this.settings[key], set);
    const sel = this.h("select", { onchange: e => set(e.target.value) }, ...opts.map(([v, t]) => this.h("option", { value: v, textContent: t })));
    sel.value = this.settings[key];
    return this.h("div", { className: "mp-pick" }, this.h("span", { className: "mp-lab", textContent: label }), sel);
  }

  segControl(label, opts, get, set) {
    const paint = () => btns.forEach((b, i) => { b.className = "mp-btn" + (opts[i][0] === get() ? "" : " alt"); });
    const btns = opts.map(([v, t]) => this.h("button", { type: "button", textContent: t, onclick: () => { set(v); paint(); } }));
    paint();
    const box = this.h("div", { className: "mp-pick" }, ...(label ? [this.h("span", { className: "mp-lab", textContent: label })] : []), this.h("div", { className: "mp-seg" }, ...btns));
    box._paint = paint;
    return box;
  }

  // one slider with its name and value; sync() shows the value again after an outside change
  slideControl(label, get, set, min, max, step, unit) {
    const val = this.h("span", { className: "mp-val" });
    const range = this.h("input", { type: "range", min, max, step, oninput: e => { set(Number(e.target.value)); val.textContent = get() + unit; } });
    const box = this.h("div", { className: "mp-rng" }, this.h("span", { className: "mp-lab", textContent: label }), range, val);
    box._sync = () => { range.value = get(); val.textContent = get() + unit; };
    box._sync();
    return box;
  }

  rangeControl(label, key, min, max, step, after, unit = "s") {
    return this.slideControl(label, () => this.settings[key], v => { this.settings[key] = v; after?.(); this.save(); }, min, max, step, unit);
  }

  // one choice for both bubbles: automatic (by where each one sits), always vertical, or always horizontal
  bubbleLayoutControl() {
    return this.segControl("Layout", [["auto", "Auto"], ["v", "Vertical"], ["h", "Horizontal"]], () => (["v", "h"].includes(this.settings.bubLay) ? this.settings.bubLay : "auto"), k => {
      this.settings.bubLay = k; this.settings.dkX = 0; this.settings.dkY = 0; this.settings.sdX = 0; this.settings.sdY = 0; this.settings.dkAutoDir = ""; this.settings.sdAutoLay = "";
      this.save(); this.dockSync(); this.sdSync();
    });
  }

  // size and opacity of the two bubbles: three choices side by side pick which bubble the two sliders change
  // which bubble the Look and the light controls change: one of them or both (default)
  bubbleNames() { return this._bubTarget === "sd" ? ["sd"] : this._bubTarget === "dk" ? ["dk"] : ["sd", "dk"]; }

  bubbleLookControls() {
    const syncs = this._bubSyncs = [];
    const op = this.slideControl("Opacity", () => this.settings[this.bubbleNames()[0] + "Opacity"], v => { for (const n of this.bubbleNames()) this.settings[n + "Opacity"] = v; this.dockSync(); this.sdSync(); this.save(); }, 20, 100, 5, "%");
    syncs.push(op._sync);
    // keep both bubbles on screen while the sliders are used (they normally hide when the mouse leaves)
    const cb = this.h("input", { type: "checkbox", checked: !!this._bubPin, onchange: e => {
      this._bubPin = e.target.checked;
      if (this._bubPin) { this.dockShow(); this.sdHov("pin", true); } else { this.dockLater(); this.sdHov("pin", false); }
    } });
    return [this.bubblePick(), op,
      this.toggle("Lock in place", "bubbleLock", null, "Off = drag a bubble to put it anywhere"),
      this.h("label", { className: "mp-check", title: "Keep both bubbles visible while you adjust them" }, cb, "Keep visible"),
      this.toggle("Theme colors", "bubTheme", () => { this.modPickClose(); this.refreshStyles(); }, "Off = the bubbles and the floating button's menu stay blue with every theme")];
  }

  // which bubble the controls under it change; it is in both panels and the two always show the same choice
  bubblePick() {
    const b = this.segControl("Bubble", [["sd", "Alerts"], ["dk", "Settings"], ["both", "Both"]], () => this._bubTarget || "both", k => { this._bubTarget = k; this._bubSyncs.forEach(f => f()); });
    this._bubSyncs.push(b._paint);
    return b;
  }

  // look of the bubble shadows: the three choices (Alerts bubble / Settings bubble / Both) pick which bubble the controls below change
  bubbleShadowControls() {
    const names = () => this.bubbleNames(), syncs = this._bubSyncs;
    const get = kind => this.settings[names()[0] + "Sh" + kind];
    const set = (kind, v) => { for (const n of names()) this.settings[n + "Sh" + kind] = v; this.save(); this.bubShadowSync(); eqSync(); };
    const label = t => this.h("span", { className: "mp-lab", textContent: t });
    const shape = this.h("select", { onchange: e => set("Shape", e.target.value) }, ...Object.entries(this.lights()).map(([v, [t]]) => this.h("option", { value: v, textContent: t })));
    const move = this.segControl("Motion", [["off", "Still"], ["slow", "Calm"], ["fast", "Fast"]], () => get("Move"), v => set("Move", v));
    const colSel = this.segControl("Color", [["theme", "Theme"], ["accent", "Accent"]], () => get("Col"), v => { set("Col", v); syncSel(); });
    const mine = e => { set("Hex", e.target.value); set("Col", "custom"); syncSel(); };
    const pick = this.h("input", { type: "color", className: "mp-btn alt mp-sw", title: "My color", onclick: mine, oninput: mine });
    colSel.lastChild.append(pick);
    // both lights come out by the same amount only with the same Size and Distance: the button copies them from the chosen bubble to the other one
    const eq = this.h("div", { className: "mp-pick" }, label("Not equal"), this.h("button", { className: "mp-btn alt", type: "button", textContent: "Make both equal", title: "Same Size and Distance for both lights", onclick: () => {
      for (const kind of ["Size", "Out"]) { const v = get(kind); this.settings["sdSh" + kind] = this.settings["dkSh" + kind] = v; }
      this.save(); this.bubShadowSync(); eqSync();
    } }));
    const eqSync = () => { eq.style.display = ["Size", "Out"].every(k => this.settings["sdSh" + k] === this.settings["dkSh" + k]) ? "none" : ""; };
    eqSync();
    const syncSel = () => { shape.value = get("Shape"); move._paint(); colSel._paint(); pick.value = get("Hex"); pick.classList.toggle("alt", get("Col") !== "custom"); };
    syncSel(); syncs.push(syncSel);
    const slider = (text, kind, min, max, step) => { const b = this.slideControl(text, () => get(kind), v => set(kind, v), min, max, step, "%"); syncs.push(b._sync); return b; };
    return [
      this.bubblePick(), this.h("div", { className: "mp-pick" }, label("Shape"), shape), move, colSel,
      slider("Size", "Size", 20, 400, 5),
      slider("Brightness", "Op", 1, 300, 1),
      slider("Distance", "Out", -100, 250, 5), eq,
      this.rangeControl("Card edge", "bubShadowCut", 0, 60, 1, () => this.bubShadowSync(), "px")
    ];
  }

  sizeControl(label, key, min, max, step) {
    const unit = key === "bgZ" ? "%" : "px";
    max = Math.max(max, this.WIDE[key] || 0);
    const lo = min < 0 ? -999 : 0;
    const cur = this.sz()[key];
    const apply = v => { this.settings.sizes[key] = v; this.refreshStyles(); this.updateHeader(); this.save(); };
    const range = this.h("input", { type: "range", min, max, step, value: cur, oninput: e => { const v = Number(e.target.value); num.value = v; apply(v); } });
    const num = this.h("input", { type: "number", value: cur, step, title: "Type any value",
      oninput: e => { let v = Number(e.target.value); if (e.target.value === "" || !Number.isFinite(v)) return; v = Math.min(999, Math.max(lo, v)); range.value = v; apply(v); } });
    return this.h("div", { className: "mp-rng" }, this.h("span", { className: "mp-lab", textContent: label }), range, num, this.h("span", { textContent: unit, style: "font-size:11px;opacity:.7;flex:none" }));
  }

  sec(title, ...kids) {
    return this.h("div", { className: "mp-sec" }, this.h("div", { className: "mp-sub", textContent: title }), ...kids);
  }

  sub(text) { return this.h("div", { className: "mp-sub", textContent: text }); }

  // a closed part of a section; it stays open while the window is redrawn
  fold(title, ...kids) {
    const o = this._foldOpen || (this._foldOpen = {});
    return this.h("details", { open: !!o[title], ontoggle: e => { o[title] = e.target.open; } }, this.h("summary", { className: "mp-sub", textContent: title }), ...kids);
  }

  fxSection() {
    const re = () => { this.refreshStyles(); this.updateHeader(); }, sw = () => { re(); this._rebuild?.(); }, st = this.settings, any = ["Icon", "Name", "Chan", "Clock", "Total", "Online", "Offline"].some(k => st["frame" + k]);
    return this.sec("Glass & light",
      this.toggle("Liquid glass", "glassCard", sw, "Shows on the frames that are turned on"),
      this.toggle("Breathing glow", "fxGlow", sw),
      this.toggle("Light sweep", "fxShine", sw),
      this.toggle("Animate on server change", "fxIn", re),
      ...(st.glassCard && any ? [...(st.frameIcon ? [this.selectControl("Icon glass", "glassIconShape", [["squircle", "Squircle"], ["circle", "Circle"]], re)] : []),
        this.sub("Glass"), this.rangeControl("Tint", "glassFill", 5, 60, 1, re, "%"), this.rangeControl("Glow", "glassGlow", 0, 100, 5, re, "%")] : []),
      ...(st.fxGlow || st.fxShine ? [this.sub("Light"), this.rangeControl("Cycle", "fxSpeed", 2, 12, 0.5, re, "s"), this.rangeControl("Strength", "fxPower", 10, 100, 5, re, "%")] : []));
  }



  // two small tables side by side: Frame (shape) / Fill (background inside) / Show (hide the whole frame with its contents)
  framesTable() {
    const h = (t, p, ...k) => this.h(t, p, ...k);
    const rows = [["Server icon", "frameIcon", "fillIcon", "showIcon"], ["Server name", "frameName", "fillName", "showName"], ["Channel name", "frameChan", "fillChan", "showChannel"],
      ["Clock", "frameClock", "fillClock", "showClock"], ["Members", "frameTotal", "fillTotal", "showTotal"], ["Online", "frameOnline", "fillOnline", "showOnline"], ["Offline", "frameOffline", "fillOffline", "showOffline"]];
    const cb = (key, need) => { const off = need && !this.settings[need]; return h("input", { type: "checkbox", checked: this.settings[key] !== false, disabled: !!off, title: off ? "Turn on the frame first" : "", style: "justify-self:center;margin:0;" + (off ? "opacity:.3;cursor:default" : "cursor:pointer"),
      onchange: e => { this.settings[key] = e.target.checked; this.save(); this.updateHeader(); this.meSync(); if (/^frame/.test(key)) this._rebuild?.(); } }); };
    const hd =(t, tip) => h("span", { textContent: t, title: tip, style: "justify-self:center;font-size:11px;font-weight:700;opacity:.75;text-transform:uppercase;cursor:help" });
    const grid = (...k) => h("div", { style: "flex:0 0 auto;display:grid;grid-template-columns:minmax(86px,auto) 42px 38px 42px;grid-auto-rows:17px;gap:7px 4px;align-items:center;font-size:13px" }, ...k);
    const top = () => [h("span"), hd("Frame", "Off = the content sits directly on the card background"), hd("Fill", "The background inside the frame"), hd("Show", "Off = hides the frame completely, with everything inside it")];
    const line = ([name, a, b, c]) => [h("span", { textContent: name }), cb(a), cb(b, a), cb(c)];
    const left = grid(...top(), ...rows.slice(0, 4).flatMap(line)), right = grid(...top(), ...rows.slice(4).flatMap(line));
    const cardCb = (key, tip) => { const e = h("input", { type: "checkbox", checked: !!this.settings[key], title: tip, style: "justify-self:center;margin:0;cursor:pointer",
      onchange: ev => { this.settings[key] = ev.target.checked; this.save(); this.refreshStyles(); this.updateHeader(); } }); return e; };
    left.append(h("span", { textContent: "My avatar" }), h("span"), h("span"), cb("showMe"));
    right.append(h("span", { textContent: "Whole card" }), cardCb("frameCard", "The card's outline"), cardCb("fillCard", "The card's own background"), h("span"));
    return h("div", { style: "display:flex;flex-wrap:wrap;align-items:flex-start;gap:10px 28px" }, left, right);
  }

  weatherSection() {
    const city = this.h("input", { type: "text", value: this.settings.tempCity || "", placeholder: "City, for example Cairo", spellcheck: false,
      style: "width:190px;font-family:inherit",
      onchange: e => { this.settings.tempCity = e.target.value.trim(); this.store.save("settings", this.saveObj()); this.loadWeather(true); } });
    return this.sec("Temperature",
      this.toggle("Show", "showTemp", () => { this.updateHeader(); this.loadWeather(true); }, "Shown with the clock"),
      this.selectControl("Unit", "tempUnit", [["c", "\u00b0C"], ["f", "\u00b0F"]], () => this.updateHeader()),
      this.h("div", { className: "mp-pick" }, city),
      this.toggle("Find it by my IP (ipwho.is)", "tempAutoLoc", () => { this.loadWeather(true); }, "Used only when the city box is empty; sends your IP to ipwho.is"));
  }

  frameStyleSection(after) {
    const rs = () => this.refreshStyles();
    const match = this.h("button", { className: "mp-btn alt", type: "button", textContent: "Reset to Discord's look", title: "Rectangle frames, a thin line and all four card sides", onclick: () => {
      Object.assign(this.settings, { shape: "rect", cardShape: "rect", sideT: true, sideR: true, sideB: true, sideL: true });
      this.settings.sizes.lineW = 1.5;
      this.refreshStyles(); this.updateHeader(); this.store.save("settings", this.saveObj());
      (after || (() => this._rebuild?.()))();
    } });
    const s = this.sec("Frame style",
      this.selectControl("Small frames", "shape", this.SHAPES, rs),
      this.selectControl("Card frame", "cardShape", this.SHAPES, () => { this.refreshStyles(); this.updateHeader(); this._rebuild?.(); }),
      ...(this.settings.cardShape !== "rect" ? [this.sizeControl("Card corners", "cardCut", 4, 40, 1)] : []),
      this.sizeControl("Line thickness", "lineW", 1, 6, 0.5),
      ...(this.settings.cardShape !== "oct" ? [this.h("div", { style: "flex:1 1 100%;display:flex;gap:8px 16px;flex-wrap:wrap;align-items:center" }, this.h("span", { className: "mp-lab", textContent: "Card sides" }), this.toggle("Top", "sideT", rs), this.toggle("Right", "sideR", rs), this.toggle("Bottom", "sideB", rs), this.toggle("Left", "sideL", rs))] : []),
      this.h("div", { className: "mp-seg" }, match));
    s.classList.add("mp-ln"); s.style.setProperty("--lw", "96px"); return s; // one choice per line, the controls start on one line
  }

  // ---- Shared helpers (used by the IRC / Rooms / Messenger modules) ----
  fwK() { return { list: "DISCORD_PLUGINIUM_FRIENDS", chat: "DISCORD_PLUGINIUM_CHAT", rooms: "DISCORD_PLUGINIUM_ROOMS", dm: "DISCORD_PLUGINIUM_DM", prof: "DISCORD_PLUGINIUM_PROFILE", irc: "DISCORD_PLUGINIUM_IRC", set: "DISCORD_PLUGINIUM_SETTINGS" }; }

  fwPop() {
    if (this._fwFns) return this._fwFns;
    try {
      const W = this.api.Webpack, ts = f => { try { return Function.prototype.toString.call(f); } catch (e) { return ""; } };
      const mod = W.getModule(m => { try { return !!m && Object.values(m).some(f => typeof f === "function" && /type:"POPOUT_WINDOW_OPEN"/.test(ts(f))); } catch (e) { return false; } });
      if (!mod) return null;
      const pick = re => { for (const k of Object.keys(mod)) { const f = mod[k]; if (typeof f === "function" && re.test(ts(f))) return f; } return null; };
      const fns = { open: pick(/type:"POPOUT_WINDOW_OPEN"/), aot: pick(/POPOUT_WINDOW_SET_ALWAYS_ON_TOP/), close: pick(/type:"POPOUT_WINDOW_CLOSE"/) };
      if (!fns.open) return null;
      return (this._fwFns = fns);
    } catch (e) { return null; }
  }

  fwReact() { return (this.api && this.api.React) || (typeof BdApi !== "undefined" && BdApi.React) || null; }

  fwIsOpen(key) {
    try { return Array.from(this.api.Webpack.getStore("PopoutWindowStore").getWindowKeys() || []).indexOf(key) >= 0; } catch (e) { return false; }
  }



  // opens / closes the Messenger (friends window); the chat window opens from a friend
  msCss() { return `#ppm .rh,#ppm .rtb,#ppm .rmem,#ppm .rinfo{display:none}
#ppm .rbody{flex:1 1 auto;display:flex;min-height:0;position:relative}#ppm .rbody>.msgs{flex:1 1 auto;min-width:0}
#ppm .win.room .ch-h{display:none}
#ppm .win.room .rh{display:flex;align-items:center;gap:10px;padding:8px 12px;background:linear-gradient(120deg,#16318fcc,#5a2bd199);background-size:cover;background-position:center;border-bottom:1px solid #3b6cff44}
#ppm .rh .av{width:42px;height:42px;border-radius:10px;font-size:18px;font-weight:700}
#ppm .rh .ri{flex:1;min-width:0}#ppm .rh b{display:flex;align-items:center;gap:6px;font-size:15px;white-space:nowrap;min-width:0}
#ppm .rh .rhi{width:16px;height:16px;fill:none;stroke:#8fd0ff;stroke-width:2;flex:none}#ppm .rh b>span{overflow:hidden;text-overflow:ellipsis}
#ppm .rh select{max-width:150px;flex:none;background:#0a1a5acc;color:#fff;border:1px solid #3b6cff66;border-radius:6px;font:inherit;font-size:12px;font-weight:400;padding:1px 4px;outline:0}
#ppm .rh small{display:block;color:#9fb4ee;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ppm .rcnt{flex:none;font-size:11px;line-height:1.35;color:#cfe0ff;background:#0a1a5a99;border:1px solid #3b6cff44;border-radius:8px;padding:3px 8px;text-align:center}
#ppm .win.room .rtb{display:flex;gap:3px;padding:4px 8px;background:linear-gradient(180deg,#132468cc,#0a1236cc);border-bottom:1px solid #3b6cff33}
#ppm .rtb button{width:30px;height:28px;padding:0;display:grid;place-items:center;border-radius:7px;border:1px solid transparent;background:transparent;color:#bcd0ff;cursor:pointer;transition:all .15s}
#ppm .rtb button:hover{background:#1d3f9a66;border-color:#5aa8ff55;color:#fff}#ppm .rtb button.lv:hover{background:#7a1a2a88;border-color:#ff6b6b77}
#ppm .win.room .comp .box .rtb{background:transparent!important;border:0!important;padding:0 2px;gap:1px;align-items:center}#ppm .comp .box .rtb button{width:26px;height:26px}#ppm .rtop{margin:4px 8px;padding:6px 10px;border-left:3px solid #3ba55d;background:#3ba55d1a;border-radius:4px;font-size:12.5px;line-height:1.4;word-break:break-word}#ppm .rtop.rwel{border-left-color:#5aa8ff;background:#5aa8ff1a}#ppm .rtop.rpin{border-left-color:#e3b341;background:#e3b3411a}
#ppm .rtb2,#ppm .rv .rtb2,#ppm .rtb2 button,#ppm .rv .rtb2 button{background:transparent!important;border:0!important;box-shadow:none!important}#ppm .rtb2{margin-left:auto;display:flex;gap:6px;align-items:center;padding-right:8px}#ppm .rtb2 button{width:34px;height:34px;display:grid;place-items:center;border-radius:6px;cursor:pointer}#ppm .rtb2 svg{width:20px;height:20px}#ppm .send.tx{width:auto!important;min-width:0!important;padding:0 14px!important;border-radius:6px!important;font:600 13px inherit;font-weight:600;white-space:nowrap}#ppm .rtb svg{width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;pointer-events:none}
#ppm .win.room .rmem{display:block;flex:0 0 240px;min-width:170px;border-left:1px solid #3b6cff33;background:#0a123699;overflow:auto}
#ppm .rmem .rmh{position:sticky;top:0;padding:6px 8px;font-size:12px;font-weight:700;color:#cfe0ff;background:#101c52f2;border-bottom:1px solid #3b6cff33;z-index:1}
#ppm .rmr{display:grid;grid-template-columns:18px 24px minmax(0,1fr) 12px;align-items:center;gap:6px;padding:3px 8px;cursor:pointer;border-radius:6px;margin:1px 3px}
#ppm .rmr:hover{background:#1d3f9a55}#ppm .rmr .rk{width:18px;height:18px;filter:drop-shadow(0 0 2px rgba(120,170,255,.45))}#ppm .rmr .av{width:24px!important;height:24px!important;border-radius:5px!important;border-width:1px!important;font-size:11px;box-shadow:none!important}#ppm .rmr{position:relative;overflow:hidden;margin:3px 3px}#ppm .rmr>*:not(.np){position:relative;z-index:1}#ppm .rmr .np{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:0;opacity:.6}#ppm .rmr .av{position:relative;overflow:visible!important}#ppm .rmr .dc{position:absolute;left:-4px;top:-4px;width:32px;height:32px;pointer-events:none;z-index:1}
#ppm .rmr .nm{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ppm .rmr .st{width:11px;height:11px}
#ppm .win.room .rinfo.open{display:block;position:absolute;right:248px;top:8px;width:240px;z-index:3;padding:10px 12px;border-radius:10px;background:#101c52f5;border:1px solid #5aa8ff66;box-shadow:0 8px 24px #000a;font-size:12px;line-height:1.6;color:#eef3ff}
#ppm .rm{padding:3px 12px;line-height:1.45}#ppm .rm .rn{font-weight:700}#ppm .rm .says{color:#9fb4ee;font-size:12px}#ppm .rm .rt{color:#7f93c8;font-size:11px;margin-right:5px}
#ppm .rm .rx{display:inline;color:#eef3ff;overflow-wrap:anywhere}#ppm .rm .rx img{max-width:220px;max-height:200px;border-radius:8px;display:block;margin-top:3px}
#ppm .rm .rx img.emj{display:inline;width:20px;height:20px;margin:0;vertical-align:-4px;border-radius:0}
#ppm .rsys{padding:2px 12px;color:#7fd8a0;font-size:12px;font-style:italic}
#ppm .rjoin{margin:1px 8px;padding:1px 8px;color:#39ff9f;font-size:12.5px;font-weight:600}
#ppm .rm:hover{background:#ffffff0a}
#ppm .rm .rrs{display:flex;flex-wrap:wrap;gap:4px;margin:2px 0 1px 46px}
#ppm .rm .rr{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:9px;background:#ffffff12;border:1px solid #ffffff22;font-size:12px;cursor:pointer;color:#dfe6f5}
#ppm .rm .rr.me{background:#3b6cff33;border-color:#5b8cff}
#ppm .rm .rr img{width:16px;height:16px}
#ppm .m .rrs{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 0}
#ppm .m .rr{display:inline-flex;align-items:center;gap:4px;padding:1px 7px;border-radius:9px;background:#ffffff12;border:1px solid #ffffff22;font-size:12px;cursor:pointer;color:#dfe6f5}
#ppm .m .rr.me{background:#3b6cff33;border-color:#5b8cff}
#ppm .m .rr img{width:16px;height:16px}
#ppm .nobub .m .bub{background:none!important;border:0!important;box-shadow:none!important;padding:0!important}
#ppm .rm .rpin{color:#ffcf4d;font-size:11px;margin-left:4px}
#ppm .rm .rref{display:block;margin-left:46px;font-size:11.5px;color:#8ea0c0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#ppm .rbar{display:flex;align-items:center;gap:8px;padding:3px 10px;font-size:12px;color:#cfd8f0;background:#3b6cff22;border-top:1px solid #3b6cff55}
#ppm .rbar b{flex:1;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;font-weight:500}
#ppm .rbar i{cursor:pointer;font-style:normal;color:#ff8a8a}
#ppm .menu .emr{display:flex;flex-wrap:wrap;gap:2px;padding:2px 6px 6px;border-bottom:1px solid #3b6cff44;margin-bottom:4px;max-width:210px}
#ppm .menu .emr span{cursor:pointer;font-size:18px;padding:2px 3px;border-radius:6px}
#ppm .menu .emr span:hover{background:#ffffff1a}
#ppm .rjoin .rt{margin-right:6px;color:#9fb3c8;font-weight:400}#ppm .rm .ri{width:20px;height:20px;vertical-align:-5px;margin-right:4px}#ppm .rjoin .ri{width:15px;height:15px;vertical-align:-3px;margin-right:4px}
#ppm .fmt{display:inline-flex;align-items:center;gap:2px;position:relative}#ppm .fmt .ib{font-size:14px}
#ppm .cdot{display:block;width:14px;height:14px;border-radius:50%;border:1px solid #fff8;background:conic-gradient(red,yellow,lime,cyan,blue,magenta,red)}
#ppm .cpal{display:none;position:absolute;bottom:34px;left:0;padding:5px;gap:4px;border-radius:8px;background:#101c52f5;border:1px solid #5aa8ff66;z-index:5}#ppm .cpal.open{display:flex}
#ppm .cpal button{width:18px;height:18px;border-radius:50%;border:1px solid #fff6;padding:0;cursor:pointer}
@media (max-width:640px){#ppm .win.room .rmem{flex-basis:180px}#ppm .win.room .rinfo.open{right:188px}}
#ppm .mbody{flex:1 1 auto;display:flex;min-height:0}#ppm .mbody>.list{flex:1 1 auto;min-width:0}
#ppm .mnav{flex:none;width:30px;display:flex;flex-direction:column;align-items:center;gap:4px;padding:6px 0;background:linear-gradient(180deg,#0a1236e6,#101c52cc);border-right:1px solid #3b6cff33;backdrop-filter:blur(6px)}
#ppm .mnav button{width:24px;height:24px;padding:0;display:grid;place-items:center;border-radius:7px;border:1px solid transparent;background:#1d3f9a33;color:#9fb4ee;cursor:pointer;transition:all .15s}
#ppm .mnav button:hover{color:#fff;background:#1d3f9a77}
#ppm .mnav button.on{color:#fff;border-color:#8b3dffaa;background:#3b2a9a66;box-shadow:0 0 8px #8b3dff88}
#ppm .mnav svg{width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;pointer-events:none}
#ppm .svr{cursor:pointer}#ppm .grp.back{cursor:pointer}
#ppm .list .fr .av{width:28px!important;height:28px!important;border-radius:6px!important;border-width:1px!important;font-size:14px!important;box-shadow:0 0 5px #3b6cff55!important}
#ppm .fr{position:relative;overflow:hidden}#ppm .fr>*:not(.np){position:relative;z-index:1}#ppm .fr .np{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;z-index:0;border-radius:inherit;opacity:.45}#ppm .fr .av{overflow:visible!important}#ppm .fr .av .dc{position:absolute;left:-15%;top:-15%;width:130%;height:130%;pointer-events:none;z-index:2}
#ppm{box-sizing:border-box;color-scheme:dark;
--navy:#0a1236;--navy2:#101c52;--glass:#1d3f9a;--edge:#5aa8ff;--pu:#8b3dff;--pu2:#c05cff;--tx:#fff;--mut:#9fb4ee;--on:#3ddc4b;--aw:#ffb21e;--dn:#f23b3b;--off:#8a93ad}#ppm .win{position:absolute;display:flex;flex-direction:column;min-width:300px;min-height:360px;border-radius:14px;resize:both;overflow:hidden;
background:linear-gradient(180deg,#14297a,#0b1545 45%,#0a1236);border:1px solid var(--edge);box-shadow:0 0 0 1px #0b1a5a,0 0 26px #3b6cff55,0 18px 50px #000a;transition:box-shadow .2s,opacity .2s,transform .2s}#ppm .win.hide{opacity:0;pointer-events:none;transform:scale(.96)}#ppm .win.max{inset:0 !important;width:auto !important;height:auto !important;border-radius:0;resize:none}#ppm .tb{display:flex;align-items:center;gap:8px;height:42px;padding:0 6px 0 10px;cursor:grab;user-select:none;background:linear-gradient(180deg,#3d79e8aa,#1a3a9c88 55%,#14297a);border-bottom:1px solid #6fb2ff66;touch-action:none}#ppm .tb:active{cursor:grabbing}#ppm .tb b{font-weight:600;font-size:15px;flex:1;text-shadow:0 1px 2px #000a}#ppm .logo{width:30px;height:30px;object-fit:contain;filter:drop-shadow(0 0 6px #8b3dffaa)}#ppm .wc{display:flex;border-radius:7px;overflow:hidden;border:1px solid #0b1a5a;box-shadow:0 0 8px #0006}#ppm .wc button{width:34px;height:22px;border:0;color:#fff;cursor:pointer;background:linear-gradient(180deg,#6aa6ff,#2a58c8 50%,#1c46b0);font-size:12px;transition:filter .15s}#ppm .wc button:hover{filter:brightness(1.25)}#ppm .wc button:active{filter:brightness(.85)}#ppm .wc .x{width:44px;background:linear-gradient(180deg,#ff8a8a,#d8283a 50%,#b81428)}#ppm .wc svg{width:12px;height:12px;stroke:#fff;fill:none;stroke-width:2.2}#ppm .prof{display:flex;gap:12px;padding:10px 12px;align-items:center;position:relative;background:linear-gradient(120deg,#16318f66,#5a2bd155)}#ppm .av{border-radius:12px;display:grid;place-items:center;flex:none;border:2px solid #6fb2ffaa;background:linear-gradient(135deg,var(--a),var(--b));font-size:22px;box-shadow:0 0 10px #3b6cff66}#ppm .prof .av{width:64px;height:64px;font-size:34px}#ppm .prof h2{margin:0;font-size:19px;font-weight:600;cursor:pointer}#ppm .pm{color:#9cc0ff;font-style:italic;font-size:13px}#ppm .sel{background:#0000;border:0;color:#fff;font:inherit;cursor:pointer;display:flex;align-items:center;gap:6px;padding:2px 4px;border-radius:6px}#ppm .sel:hover{background:#ffffff1c}#ppm .st{width:16px;height:16px;flex:none}#ppm .tools{display:flex;gap:4px;padding:6px 10px;background:#0a1a5a99;border-block:1px solid #3b6cff44;align-items:center}#ppm .ib{background:none;border:0;color:#cfe0ff;width:32px;height:30px;border-radius:8px;cursor:pointer;display:grid;place-items:center;transition:background .15s,color .15s}#ppm .ib:hover{background:#ffffff1f;color:#fff}#ppm .ib:active{background:#8b3dff55}#ppm .ib svg{width:19px;height:19px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}#ppm .search{flex:1;display:flex;align-items:center;gap:8px;margin:8px 10px;padding:0 12px;height:36px;border-radius:10px;background:#0a1a5acc;border:1px solid #3b6cff66}#ppm .search:focus-within{border-color:var(--pu2);box-shadow:0 0 0 2px #8b3dff44}#ppm .search input{flex:1;background:none;border:0;outline:0;color:#fff;font:inherit;min-width:0}#ppm .search input::placeholder{color:#b6c6f2}#ppm .list{flex:1;overflow:auto;min-height:0;scrollbar-width:thin;scrollbar-color:#4f7cff #0a1a5a}#ppm .grp{display:flex;align-items:center;gap:8px;padding:5px 10px;margin:2px 6px;border-radius:8px;cursor:pointer;background:none;font-weight:600;border:0}#ppm .grp .ar{transition:transform .2s;font-size:10px}#ppm .grp.c .ar{transform:rotate(-90deg)}#ppm .fr{display:flex;align-items:center;gap:10px;padding:5px 10px;margin:1px 6px;border-radius:10px;cursor:pointer;border:1px solid transparent;transition:background .15s}#ppm .fr:hover{background:#3b6cff33;border-color:#3b6cff66}#ppm .fr.sel2{background:linear-gradient(90deg,#8b3dff44,#3b6cff33);border-color:#8b3dffaa}#ppm .fr .av{width:38px;height:38px;font-size:19px;border-radius:50%}#ppm .fr .n{flex:1;min-width:0;line-height:1.2}#ppm .fr .n b{font-weight:600;display:block}#ppm .fr .n small{color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}#ppm .fr .ib{opacity:0;width:28px}#ppm .fr:hover .ib,#ppm .fr.sel2 .ib{opacity:1}#ppm .fr.off{opacity:.65}#ppm .fr{padding-right:4px;margin-right:2px}#ppm .fr .n b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ppm .fr .ib{display:none}#ppm .fr:hover .ib,#ppm .fr.sel2 .ib{display:inline-flex}#ppm .hidden{display:none !important}#ppm .sb{display:flex;align-items:center;gap:8px;padding:8px 12px;background:#0a1a5acc;border-top:1px solid #3b6cff66;color:#dfe9ff}#ppm .sb span{flex:1}#ppm .ch-h{display:flex;gap:12px;align-items:center;padding:10px 12px;background:linear-gradient(120deg,#16318f66,#5a2bd144);border-bottom:1px solid #3b6cff55}#ppm .ch-h .av{width:50px;height:50px;border-radius:12px}#ppm .ch-h .sp{flex:1}#ppm .ch-h small{color:var(--mut);display:block;margin-left:22px}#ppm .msgs{flex:1;overflow:auto;min-height:0;padding:12px 14px;background:linear-gradient(180deg,#0a1236,#080e2c);display:flex;flex-direction:column;gap:12px;scrollbar-width:thin;scrollbar-color:#4f7cff #0a1a5a}#ppm .date{align-self:center;padding:3px 16px;border-radius:12px;background:#1a2660;border:1px solid #3b6cff55;color:#d4e0ff;font-size:13px}#ppm .m{display:flex;gap:10px;align-items:flex-start;max-width:88%;animation:ppmIn .25s ease}#ppm .m.me{align-self:flex-end;flex-direction:row-reverse}#ppm .m .av{width:38px;height:38px;border-radius:50%;font-size:19px}#ppm .bub{padding:8px 13px;border-radius:14px;background:#252d52;border:1px solid #3a4478;line-height:1.35;overflow-wrap:anywhere}#ppm .m.me .bub{background:linear-gradient(135deg,#6a2de0,#a24cff);border-color:#c08aff;box-shadow:0 0 14px #8b3dff55}#ppm .who{color:#58b8ff;font-weight:600;margin-right:8px}#ppm .t{color:#9fb0e0;font-size:12px}#ppm .sticker{font-size:78px;line-height:1;padding:4px 10px;filter:drop-shadow(0 0 12px #8b3dffaa)}#ppm .typing{color:var(--mut);font-size:12px;min-height:16px;padding:0 16px}#ppm .comp{padding:8px 12px 10px;background:linear-gradient(180deg,#0c1648,#14297a)}#ppm .box{display:flex;align-items:center;gap:6px;padding:4px 6px 4px 10px;border-radius:24px;background:#0a1236;border:1px solid #3b6cff77}#ppm .box:focus-within{border-color:var(--pu2);box-shadow:0 0 0 2px #8b3dff44}#ppm .box input{flex:1;min-width:0;background:none;border:0;outline:0;color:#fff;font:inherit;padding:8px 4px}#ppm .box input::placeholder{color:#9fb0e0}#ppm .send{width:40px;height:40px;border-radius:50%;border:1px solid #c08aff;cursor:pointer;color:#fff;background:linear-gradient(135deg,#6a2de0,#b05cff);display:grid;place-items:center;box-shadow:0 0 12px #8b3dff77;transition:transform .15s,filter .15s}#ppm .send:hover{filter:brightness(1.15);transform:scale(1.06)}#ppm .send:active{transform:scale(.94)}#ppm .send svg{width:19px;height:19px;fill:#fff}#ppm .acts{display:flex;gap:4px;margin-top:6px;position:relative}#ppm .gif{font-weight:800;font-size:11px;border:1.5px solid currentColor;border-radius:5px;padding:1px 4px}#ppm .pick{position:absolute;bottom:44px;left:0;display:none;grid-template-columns:repeat(6,1fr);gap:2px;padding:8px;border-radius:12px;background:#101c52;border:1px solid var(--edge);box-shadow:0 8px 24px #000a;z-index:5}#ppm .pick.open{display:grid}#ppm .pick button{background:none;border:0;font-size:22px;cursor:pointer;border-radius:8px;padding:4px}#ppm .pick button:hover{background:#ffffff22}@keyframes ppmIn{from{opacity:0;transform:translateY(6px)}}#ppm{font:14px "Segoe UI",system-ui,sans-serif;color:#fff;line-height:1.3}#ppm *{box-sizing:border-box}#ppm .win{position:fixed;z-index:100002}#ppm button,#ppm input{font-family:inherit;margin:0}#ppm .fr .ib{opacity:0}#ppm .fr:hover .ib,#ppm .fr.sel2 .ib{opacity:1}#ppm .prof>div:nth-child(2){flex:1;min-width:0}#ppm .prof h2{display:block!important;margin:0!important;font-size:19px!important;line-height:1.25!important;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ppm .sel{display:flex!important;align-items:center;gap:6px}#ppm .pm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}#ppm .prof .av{overflow:hidden}#ppm .search{flex:none;height:34px;margin:2px 10px 6px}#ppm .ib.on{background:#8b3dff66;color:#fff}#ppm .gifin{grid-column:1/-1;width:260px;background:#0a1236;border:1px solid #3b6cff77;border-radius:8px;color:#fff;padding:7px 10px;outline:0;font:inherit}#ppm .menu{display:flex;flex-direction:column;min-width:170px;padding:4px;border-radius:10px;background:#101c52;border:1px solid #5aa8ff;box-shadow:0 8px 24px #000a}#ppm .menu button{background:none;border:0;color:#fff;text-align:left;padding:7px 10px;border-radius:7px;cursor:pointer}#ppm .menu button:hover{background:#8b3dff66}`; }
  // chat room rank icons: Thor / yellow / red / brown hammers and the normal member icon (symbols #ppm-hm-t/y/r/b/n)
  msRankSprite() {
    const hm = (k, a, b, c, extra) => '<symbol id="ppm-hm-' + k + '" viewBox="0 0 24 24"><defs><linearGradient id="ppm-hg-' + k + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + a + '"/><stop offset=".55" stop-color="' + b + '"/><stop offset="1" stop-color="' + c + '"/></linearGradient><linearGradient id="ppm-hh-' + k + '" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3a2414"/><stop offset=".5" stop-color="#8a5a32"/><stop offset="1" stop-color="#3a2414"/></linearGradient></defs><g transform="rotate(-38 12 12)"><rect x="10.7" y="9.5" width="2.6" height="12.5" rx="1" fill="url(#ppm-hh-' + k + ')"/><rect x="10.3" y="20" width="3.4" height="2.4" rx=".8" fill="' + c + '"/><rect x="4.5" y="2.6" width="15" height="8" rx="1.8" fill="url(#ppm-hg-' + k + ')" stroke="rgba(0,0,0,.55)" stroke-width=".7"/><path d="M5.6 4.2h12.8" stroke="#fff" stroke-opacity=".7" stroke-width=".9" stroke-linecap="round"/><path d="M8 3v7M16 3v7" stroke="rgba(0,0,0,.25)" stroke-width=".7"/></g>' + (extra || "") + "</symbol>";
    return '<svg width="0" height="0" style="position:absolute"><defs>' +
      hm("t", "#f4f8ff", "#9aa8c2", "#4b566e", '<path d="M19.2 12.5l-2.1 3.3h2l-1.7 3.6" fill="none" stroke="#7fd8ff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>') +
      hm("y", "#fff3b0", "#f2c230", "#9a6a08") + hm("r", "#ffb3a8", "#e4382c", "#7a120c") + hm("b", "#e2b98a", "#9a6234", "#4e2c12") +
      '<symbol id="ppm-hm-n" viewBox="0 0 24 24"><image x="3" y="3" width="18" height="18" href="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAAXNSR0IArs4c6QAAAARnQU1BAACxjwv8YQUAAAAJcEhZcwAADsMAAA7DAcdvqGQAAARMSURBVEhLldNbTFN3AAZwnveyp2WWIqXFclHZZLrJlmy6RNTAlm2CWCZD2AS56ERdWDPHwNQZxx7ckmXAhNGWciltEdpyqQYYDGgplCBzoVegpZSLXIotLZDNb2lpoD011X3J7+GcnP/3nZzkBAU9J5EsOZPOkhv3lg7iWOUY9pUOgs6SP4y6qThCfPZ/h86Sm1MEGowsOGFZB/T2p5hyANKJVSRyH4F+Q84nnnnh0Ir6R28NmDHvBJSPN9FsWofYo828gb6FTTAaxxFR0n+DePa5iSzpP5hQNQaj/R88sKyjxbQOybQvqXkDbZZ17GcNIOq7vpeJHQFDY/Z28seXMLK0ieYpJ8RGJ8QmfzLLBi62T4J+vfcysSNgqMyeocFZOyRGJ5qm1nDPm9GxTTLtxG3lHMILu+uIHQETU9KnnHE+Rb3BDsHEmptockeTR7PRAZ72CajXOoeJHQGzv7hXOb32L3g6Gxr0dvD1dggMDggNDogMDrB1NnB0NnD1dlSPW0G9cl9J7AiYmOIepc66CZ7GBr7Ojir1E5Q+XEWJygrm0DK+GVpx+1ZlxfmuOYQXyFTEjoAh57cPK2ZsuPPXKpjKZXylWEahy+AyvvZyXWVFAleNPQWyn4kdAUO71MHPbdHhmmIFBf2LuLptaYd8CUzVKt74fgD0AtlnxI6AoRd0UOhXZCgaXER+7wIu9fi73PcYaa1mUHNaQTz/Qgm70DobXdiJ/D8XkdU1j2yPC13zyOmed397SrYY4XnSbuLZgNmTJ40nZzYjoWIEAu0yfhlbQfp9CzIezHrMuWV2ziOtw4LYkgFQs1sQnis5QOzyCy1XwqDkSMHqMaN5wob8P+aQLJ0Bo9WC1LYtZz3SXGSzyOhaQPzv46DlSEHLEacSO7dDy5aE7koXoXx0EexxKz5qnsbHYjM+kZhxSmJG0jMkS81IbjXjTIcFCXUTCD0nAjVLTCF2u0POEJqyhFpU/W1FgtCIRJEJHzT5+9Dlnj/Xixz6cRiUTKGJ2B1EOd+URsuXotFgwwnBFI41TCGev+W4R3zjluNeTng5KTQhUWwBNacFlM9FJ30GyGmNHXkteuR3zyKOq8e7PMO292on/Bz1OOJSt+Vo3QTeb5hC7A8qhKYLZD4Dr6bycWdkAXE1ehyq1uFN9o63vBzmeNO7xXm8zdHjHa4Bh6t1CEmt8/03Xjldi5ujS4goUyPmrmZLpdbttWd43aVqxwGP2CotDvImQWbU+g7sTm/El4oFhJVrEFGhRkS52j3mEuklylu5GlEVGkS7/KbB3rta7KvUI7pMg5CzfN8Bcmr9r7tS6hByUQZKkRxht4YRVq51D7pQy1zUW1zXLhVaUH96BOptFcKKFdh9tRMh55oQnMxFMKNW6DPgHmHUvkQ+w2OSTtd0kpK5ClISB9tOsRH8RQtIn9aDlMTeuZ/EtpKSOO2kZE4jKaWmMPgMz+9v/g+1L//iNGTemwAAAABJRU5ErkJggg=="/></symbol>' +
      "</defs></svg>";
  }

  msSprite() { return this.msRankSprite() + `<svg width="0" height="0" style="position:absolute"><defs>
<linearGradient id="ppm-lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6fb2ff"/><stop offset=".5" stop-color="#8b3dff"/><stop offset="1" stop-color="#d070ff"/></linearGradient>
<symbol id="ppm-pp" viewBox="0 0 64 64"><g transform="skewX(-12) translate(8 0)"><path d="M14 56 L22 10 H40 C52 10 58 17 56 27 C54 37 46 42 35 42 H29 L26 56Z" fill="url(#ppm-lg)"/><path d="M29 20 H38 C42 20 44 23 43 27 C42 31 39 33 35 33 H28Z" fill="#0a1236"/><path d="M41 18v10M36 23h10" stroke="#fff" stroke-width="3.4" stroke-linecap="round"/></g></symbol>
<symbol id="ppm-u" viewBox="0 0 16 16"><circle cx="8" cy="5" r="3.2" fill="var(--c)" stroke="#fff" stroke-opacity=".7" stroke-width=".8"/><path d="M2 14.5c0-3.6 2.7-5.5 6-5.5s6 1.9 6 5.5z" fill="var(--c)" stroke="#fff" stroke-opacity=".7" stroke-width=".8"/><ellipse cx="6.8" cy="3.6" rx="1.2" ry=".8" fill="#fff" opacity=".6"/></symbol>
<symbol id="ppm-s-on" viewBox="0 0 16 16"><use href="#ppm-u" style="--c:#3ddc4b"/></symbol>
<symbol id="ppm-s-aw" viewBox="0 0 16 16"><use href="#ppm-u" style="--c:#ffb21e"/><circle cx="12.5" cy="12.5" r="3.4" fill="#fff" stroke="#c57d00"/><path d="M12.5 10.6v2l1.2.8" stroke="#c57d00" fill="none" stroke-width="1"/></symbol>
<symbol id="ppm-s-dn" viewBox="0 0 16 16"><use href="#ppm-u" style="--c:#f23b3b"/><circle cx="12.5" cy="12.5" r="3.4" fill="#fff" stroke="#b81428"/><path d="M10.8 12.5h3.4" stroke="#b81428" stroke-width="1.6"/></symbol>
<symbol id="ppm-s-of" viewBox="0 0 16 16"><use href="#ppm-u" style="--c:#8a93ad"/><circle cx="12.5" cy="12.5" r="3.4" fill="#fff" stroke="#5c6580"/><path d="M11 11l3 3M14 11l-3 3" stroke="#5c6580" stroke-width="1"/></symbol>
</defs></svg>`; }
  msEsc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
  msSt(s) { return s === "online" ? "on" : s === "idle" ? "aw" : s === "dnd" ? "dn" : "of"; }
  msS() {
    if (!this._msS) { const W = this.api.Webpack; this._msS = { rel: W.getStore("RelationshipStore"), pres: W.getStore("PresenceStore"), user: W.getStore("UserStore"), chan: W.getStore("ChannelStore") }; }
    return this._msS;
  }
  msDeco(uid, gid) {
    try {
      const W = BdApi.Webpack, u = W.getStore("UserStore").getUser(uid); if (!u) return "";
      const mem = gid ? W.getStore("GuildMemberStore").getMember(gid, uid) : null;
      const dc = (mem && mem.avatarDecoration && mem.avatarDecoration.asset) || (u.avatarDecorationData && u.avatarDecorationData.asset) || (u.avatarDecoration && u.avatarDecoration.asset);
      const np = u.collectibles && u.collectibles.nameplate && u.collectibles.nameplate.asset;
      return { dc: dc ? '<img class="dc" src="https://cdn.discordapp.com/avatar-decoration-presets/' + dc + '.png?size=96&passthrough=true">' : "", np: np ? '<video class="np" autoplay loop muted playsinline src="https://cdn.discordapp.com/assets/collectibles/' + np + 'asset.webm"></video>' : "" };
    } catch (e) { return ""; }
  }

  msColDf(k) { return k === "rmCol" ? { bg: "#e6edf8", bg2: "#9db5e0", tb: "#31519b", hd: "#6b5fb5", tl: "#c9d6ee", ls: "#f2f5fb", ms: "#fbfcff", cp: "#e6edf8", sb: "#c9d6ee", tx: "#000000", nm: "#0c2a73", ed: "#31519b", acc: "#0c2a73" } : { bg: "#dce8f9", bg2: "#a8c4ed", tb: "#3c6fc4", hd: "#c4d8f4", tl: "#b7cdef", ls: "#eef4fc", ms: "#f4f8fe", cp: "#e3ecfa", sb: "#b7cdef", tx: "#10203f", nm: "#1f4e9c", ed: "#7a9cd3", acc: "#1f4e9c" }; }
  msColPal(sk = "msCol") {
    const d = document.createElement("div"); d.className = "mp-pal";
    const df = this.msColDf(sk);
    const L = [["bg", "Background"], ["bg2", "Background 2"], ["tb", "Title bar"], ["hd", "Header"], ["tl", "Toolbar"], ["ls", "List / Members"], ["ms", "Messages"], ["cp", "Composer"], ["sb", "Status bar"], ["tx", "Text"], ["nm", "Names"], ["ed", "Edge"], ["acc", "Accent"]];
    for (const [k, n] of L) {
      const l = document.createElement("label");
      const i = document.createElement("input"); i.type = "color"; i.value = (this.settings[sk] || {})[k] || df[k];
      i.oninput = () => { this.settings[sk] = { ...(this.settings[sk] || {}), [k]: i.value }; this.save(); this.msColApply && this.msColApply(); };
      l.append(i, n); d.append(l);
    }
    const r = document.createElement("button"); r.textContent = "Reset colors"; r.className = "mp-btn";
    r.onclick = () => { this.settings[sk] = {}; this.save(); this.msColApply && this.msColApply(); d.querySelectorAll("input").forEach((i, x) => i.value = df[L[x][0]]); };
    d.append(r); return d;
  }
  fwCard() {
    const T = (l, k, cb, tip) => this.toggle(l, k, cb, tip);
    // section of a chat plugin: locked, with the reason, while that plugin is missing or off (parts marked by free() stay usable)
    const free = (ok, ...els) => { if (ok) for (const e of els) e._free = true; return els; };
    const box = (title, id, n, ...kids) => {
      if (this.mod(id)) return this.sec(title, ...kids);
      for (const k of kids.flat()) if (!k._free) { k.inert = true; k.classList.add("mp-dim"); }
      return this.sec(title, this.h("div", { className: "mp-msg mp-lock", textContent: "\u{1F512} Pluginium." + n + (BdApi.Plugins.get("Pluginium." + n) ? " is turned off" : " is not installed") }), ...kids);
    };
    for (const k of ["Join", "Mode", "Bots"]) if (this.settings["ircShow" + k] === undefined) this.settings["ircShow" + k] = !this.settings["ircHide" + k];
    return [
      box("Messenger", "messenger", "Messenger",
        T("Auto start", "msAutoMs"),
        T("Start minimized", "msAutoMin"),
        ...free(this.mod("irc") || this.mod("rooms"), T("Always on top", "fwTop", () => { try { const p = this.fwPop(), K = this.fwK(); p.aot(K.list, !!this.settings.fwTop); p.aot(K.chat, !!this.settings.fwTop); } catch (e) {} })),
        T("Message bubbles", "msBubOn"),
        this.sub("When a friend comes online"),
        T("Sound", "fwAlert", () => { this._fwSeen = null; this._fwT0 = Date.now(); }),
        T("Windows notification", "fwAlertNote"),
        this.rangeControl("Volume", "fwAlertVol", 0, 100, 1, null, "%"),
        this.fold("Messenger colors", this.msColPal("msCol"))),
      box("IRC Chat", "irc", "IRC",
        T("Auto start", "msAutoIrc"),
        T("Join messages", "ircShowJoin"),
        T("Mode messages", "ircShowMode"),
        T("Bots in the list", "ircShowBots"),
        this.sub("Sounds"),
        T("Online", "sndIrcJoinOn", null, "Someone has joined online"),
        T("New member", "sndIrcJoinSv", null, "A new member joined the server"),
        T("Kick / ban", "sndIrcKick"),
        T("Mention", "sndIrcMention"),
        T("DM", "sndIrcDm"),
        ...free(this.mod("rooms"), this.sub("IRC and Chat Rooms volume"),
          this.rangeControl("Volume", "sndChatVol", 0, 100, 1, null, "%"))),
      box("Chat Rooms", "rooms", "ChatRooms",
        T("Auto start", "msAutoRooms"),
        T("Join sound", "sndRoomJoin"),
        this.fold("Chat Rooms colors", this.msColPal("rmCol")))];
  }
  msColCss(k = "msCol") {
    const c = { ...this.msColDf(k), ...(this.settings[k] || {}) };
    const L = h => { const m = /^#?([0-9a-f]{6})/i.exec(h || ""); if (!m) return 0; const n = parseInt(m[1], 16); return (0.299 * (n >> 16) + 0.587 * (n >> 8 & 255) + 0.114 * (n & 255)) / 255; };
    const lt = h => L(h) > .55, f = h => lt(h) ? c.tx : "#ffffff", mu = h => "color-mix(in srgb," + f(h) + " 62%,transparent)", mx = (a, b, p) => "color-mix(in srgb," + a + " " + p + "%," + b + ")";
    const P = "#ppm ", J = (a) => a.filter(s => k !== "rmCol" || !/^\.(rhm|rc(?![a-z])|rwq|rm2|rt(?![a-z])|rr(?![a-z])|rft)/.test(s)).map(s => P + s).join(",") || ".ppm-none", I = "!important";
    const S = (sel, h, x = "") => J(sel) + "{background:" + h + I + ";color:" + f(h) + I + ";" + x + "}";
    const T = (sel, col) => J(sel) + "{color:" + col + I + "}";
    const box = h => lt(h) ? "#ffffff" : mx(h, "#000", 70);
    let o = "#ppm{--edge:" + c.ed + ";--tx:" + c.tx + ";--pu:" + c.acc + ";--pu2:" + c.acc + ";--glass:" + c.acc + ";--mut:" + mu(c.ls) + "}";
    o += J([".win", ".pbody"]) + "{background:linear-gradient(180deg," + c.bg + "," + c.bg2 + ")" + I + ";color:" + f(c.bg) + "}";
    o += J([".tb"]) + "{background:linear-gradient(180deg," + mx(c.tb, "#fff", 72) + "," + c.tb + ")" + I + ";color:" + f(c.tb) + I + "}" + T([".tb b", ".tb span", ".tb .t", ".tb .bk"], f(c.tb));
    o += S([".prof", ".ch-h", ".win.room .rh", ".rhm"], c.hd, "border-color:" + c.ed + I) + T([".prof b", ".ch-h b", ".rh b", ".rhm h2", ".pn b"], f(c.hd)) + T([".pm", ".ch-h small", ".rh small", ".rhm p", ".rcnt"], mu(c.hd)) + J([".rh select", ".rcnt"]) + "{background:" + mx(c.hd, f(c.hd), 85) + I + ";color:" + f(c.hd) + I + ";border-color:" + c.ed + I + "}" + J([".rhm h2"]) + "{text-shadow:none" + I + "}";
    o += S([".tools", ".win.room .rtb", ".search", ".rc"], c.tl, "border-color:" + c.ed + I) + T([".tools .ib", ".rtb button", ".rc a", ".rc .ct"], f(c.tl)) + J([".rc a:hover", ".rc a.on"]) + "{background:" + mx(c.acc, "transparent", 22) + I + "}";
    o += J([".search input", ".rwq"]) + "{background:" + box(c.tl) + I + ";color:" + f(box(c.tl)) + I + ";border-color:" + c.ed + I + "}" + J([".search input::placeholder", ".rwq::placeholder"]) + "{color:" + mu(box(c.tl)) + I + "}";
    o += S([".list", ".win.room .rmem", ".rm2", ".rwl"], c.ls) + S([".rmem .rmh", ".rr.hd", ".rt"], mx(c.ls, c.acc, 82), "border-color:" + c.ed + I);
    o += T([".fr .n b", ".rr .nm b"], c.nm) + T([".fr .n small", ".rr .tp", ".rt small", ".rr"], mu(c.ls)) + J([".fr:hover", ".rmr:hover", ".rr.svr:hover"]) + "{background:" + mx(c.acc, "transparent", 16) + I + "}" + J([".fr.sel2"]) + "{background:" + mx(c.acc, "transparent", 28) + I + "}" + J([".rr.svr:nth-child(odd)"]) + "{background:" + mx(c.ls, c.acc, 94) + I + "}";
    o += S([".msgs"], c.ms) + J([".bub"]) + "{background:" + mx(c.ms, lt(c.ms) ? "#fff" : "#000", 40) + I + ";border-color:" + mx(c.ed, "transparent", 55) + I + ";color:" + f(c.ms) + I + "}" + J([".m.me .bub"]) + "{background:" + mx(c.acc, c.ms, 18) + I + ";color:" + f(c.ms) + I + "}";
    o += J([".date"]) + "{background:" + mx(c.acc, c.ms, 14) + I + ";color:" + f(c.ms) + I + "}" + T([".who"], c.nm) + T([".rm .rx", ".m .txt"], f(c.ms)) + T([".t", ".rm .rt", ".rm .says", ".typing"], mu(c.ms)) + (lt(c.ms) ? T([".rsys"], "#1a7f3c") : "");
    o += S([".comp"], c.cp, "border-color:" + c.ed + I) + J([".comp .box"]) + "{background:" + box(c.cp) + I + ";border-color:" + c.ed + I + "}" + T([".comp .box input", ".comp .box textarea", ".comp .box [contenteditable]"], f(box(c.cp))) + J([".box input::placeholder", ".box textarea::placeholder"]) + "{color:" + mu(box(c.cp)) + I + "}" + S([".df"], c.cp, "border-color:" + c.ed + I) + J([".df textarea"]) + "{background:" + box(c.cp) + I + ";color:" + f(box(c.cp)) + I + ";border-color:" + c.ed + I + "}" + J([".df textarea::placeholder"]) + "{color:" + mu(box(c.cp)) + I + "}" + J([".df button"]) + "{background:" + c.acc + I + ";color:" + f(c.acc) + I + ";border-color:" + c.ed + I + "}" + S([".dh"], c.hd) + T([".dh", ".dh *"], f(c.hd));
    o += S([".sb", ".rft"], c.sb, "border-color:" + c.ed + I);
    if (k === "rmCol") { const u = this.settings[k] || {}, R = a => a.map(s => "#ppm#ppm .rv " + s).join(",");
      if (u.cp) o += R([".comp", ".typing", ".typing *"]) + "{background:" + c.cp + I + ";border-top-color:" + c.ed + I + "}" + R([".comp .acts .fmt", ".comp .acts .fmt button", ".typing"]) + "{color:" + f(c.cp) + I + "}";
      if (u.tl) o += R([".rtb", ".rtb2", ".rtb3"]) + "{background:" + c.tl + I + "}" + R([".rh .rtb button", ".rh .rtb2 button", ".rh .rtb3 button"]) + "{color:" + f(c.tl) + I + "}"; }
    return o;
  }

  msColApply() {
    try {
      const PS = BdApi.Webpack.getStore("PopoutWindowStore"), K = this.fwK();
      for (const k of ["list", "chat", "rooms", "dm", "prof"]) { const w = PS.getWindow(K[k]); if (!w || !w.document || !w.document.head) continue; const d = w.document; let s = d.getElementById("ppm-mscol"); if (!s) { s = d.createElement("style"); s.id = "ppm-mscol"; d.head.appendChild(s); } s.textContent = this.msColCss(k === "rooms" ? "rmCol" : "msCol"); }
    } catch (e) {}
  }

  msAv(u, an) {
    try {
      if (!u) return "";
      try { if (typeof u.getAvatarURL === "function") { const s = String(u.getAvatarURL(undefined, 128, !!an) || ""); if (/^(https?:)?\/\//.test(s)) return s.startsWith("//") ? "https:" + s : s; } } catch (e) {}
      if (u.avatar) return "https://cdn.discordapp.com/avatars/" + u.id + "/" + u.avatar + ".png?size=64";
      return "https://cdn.discordapp.com/embed/avatars/" + Number((BigInt(u.id) >> 22n) % 6n) + ".png";
    } catch (e) { return ""; }
  }
  msBg(url) { return url ? 'background:#1d3f9a url(&quot;' + this.msEsc(url) + '&quot;) center/cover' : ""; }

  msTb(title) {
    return '<div class="tb"><img class="logo" src="' + this.fwLogoUri() + '" draggable="false"><b>' + this.msEsc(title) + '</b><div class="wc"><button data-a="pin" class="pin' + (this.settings.fwTop !== false ? ' on' : '') + '" title="Keep on top"><svg viewBox="0 0 12 12"><path class="pn" d="M6 7.6v4"/><ellipse class="pb" cx="6" cy="2.1" rx="2.7" ry="1.5"/><path class="pb" d="M4.5 3.3h3l.6 3H3.9z"/><rect class="pb" x="2.8" y="6" width="6.4" height="1.4" rx=".7"/></svg></button><button data-a="min" title="Minimize"><svg viewBox="0 0 12 12"><path d="M2 9h8"/></svg></button><button data-a="max" title="Maximize"><svg viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8" fill="none"/></svg></button><button class="x" data-a="close" title="Close"><svg viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8"/></svg></button></div></div>';
  }
  msTbWire(wrap, key) {
    const self = this, fns = this.fwPop(), K = this.fwK();
    wrap.querySelector(".wc").addEventListener("click", ev => {
      const b = ev.target.closest("button"); if (!b || !fns) return;
      if (b.dataset.a === "close") { try { fns.close(key); } catch (er) {} return; }
      if (b.dataset.a === "min") { try { DiscordNative.window.minimize(key); } catch (er) {} return; }
      if (b.dataset.a === "max") { try { DiscordNative.window.maximize(key); } catch (er) {} return; }
      const on = self.settings.fwTop === false; self.settings.fwTop = on; try { self.save(); } catch (er) {}
      const PS = BdApi.Webpack.getStore("PopoutWindowStore");
      for (const kk of Object.values(K)) { try { if (fns.aot && self.fwIsOpen(kk)) fns.aot(kk, on); } catch (er) {} try { const w2 = PS && PS.getWindow(kk); if (w2) w2.document.querySelectorAll(".wc .pin").forEach(p => p.classList.toggle("on", on)); } catch (er) {} }
    });
  }
  msPopShow(key, Host, w, h, more) {
    const fns = this.fwPop(), e = this.fwReact().createElement;
    fns.open(key, () => e(Host), { defaultWidth: w, defaultHeight: h, width: w, height: h, minWidth: 320, minHeight: 360, ...more });
    for (const t of [500, 1500, 3000]) setTimeout(() => this.msColApply(), t);
    if (this.settings.fwTop !== false) for (const t of [400, 1000, 2000, 3500]) setTimeout(() => { try { if (fns.aot && this.fwIsOpen(key)) fns.aot(key, true); } catch (er) {} }, t);
  }
  msStName(st) { return { online: "Online", idle: "Away", dnd: "Do Not Disturb", streaming: "Streaming" }[st] || "Offline"; }
  msStCol(st) { return { online: "#3ba55d", idle: "#faa81a", dnd: "#ed4245", streaming: "#9146ff" }[st] || "#747f8d"; }

  // private chat in its own small window (never replaces the room)
  dmIrcTheme(wrap) {
    const on = !!this._dmIrc, o = (this.settings && this.settings.ircBg) || {}, im = on ? o.img : null, W = wrap.querySelector(".win");
    wrap.classList.toggle("irct", on);
    let st = wrap.querySelector("style.irct-css");
    if (!st) { st = wrap.ownerDocument.createElement("style"); st.className = "irct-css"; wrap.appendChild(st); }
    if (im) { W.style.setProperty("background", '#1a1a1a url("' + im + '") center/cover no-repeat', "important"); } else if (on) { W.style.setProperty("background", o.c || "#1a1a1a", "important"); } else { W.style.removeProperty("background"); }
    if (!on) { st.textContent = ""; return; }
    const al = im ? Math.round((o.o == null ? 50 : o.o) * 2.55).toString(16).padStart(2, "0") : "", bg = k => (o[k] || "#1a1a1a") + al;
    const fr = "border:1px solid #00b4ff!important;border-radius:6px!important;box-shadow:0 0 6px rgba(0,180,255,.5),inset 0 0 6px rgba(0,180,255,.25)!important", p = "#ppm.irct .win ";
    st.textContent = p + ".dh{margin:4px 6px;background:" + bg("t") + "!important;" + fr + "}" + p + ".msgs{margin:4px 6px;background:" + bg("c") + "!important;" + fr + "}" + p + ".df{margin:0 6px 6px;background:" + bg("b") + "!important;" + fr + "}" + p + ".df textarea{background:" + bg("i") + "!important;color:#eee!important;" + fr + "}" + p + ".df textarea::placeholder{color:#8fd8ff!important}" + p + ".df button," + p + ".dh button{background:" + bg("i") + "!important;color:#eee!important;" + fr + "}";
  }

  msDmOpen(f) {
    try {
      if (!f || !f.id) return;
      const React = this.fwReact(), K = this.fwK(), key = K.dm;
      if (!this.fwPop() || !React) return;
      this._dmF = f; this._dmIrc = this._dmNext; this._dmNext = 0;
      if (this.fwIsOpen(key)) { try { DiscordNative.window.restore(key); } catch (er) {} try { if (this._dmGo) this._dmGo(); } catch (er) {} try { if (this._dmTheme) this._dmTheme(); } catch (er) {} return; }
      const self = this;
      const css = '#ppm .dh{display:flex;align-items:center;gap:10px;padding:8px 12px;background:linear-gradient(90deg,#16246e,#3a1a6e);border-bottom:1px solid #3a4fa8;flex:none}#ppm .dh .av{width:40px;height:40px;border-radius:50%;background-size:cover;background-position:center;flex:none;position:relative}#ppm .dh .av i{position:absolute;right:-1px;bottom:-1px;width:12px;height:12px;border-radius:50%;border:2px solid #16246e}#ppm .dh .nm{flex:1;min-width:0}#ppm .dh .nm b{display:block;color:#fff;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}#ppm .dh .nm small{color:#9fb0ff;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:block}#ppm .dh button{background:#3d5bff;border:0;color:#fff;border-radius:6px;padding:5px 8px;cursor:pointer;font-size:13px}#ppm .df{display:flex;gap:6px;padding:8px;border-top:1px solid #3a4fa8;background:#0a1236;flex:none}#ppm .df textarea{flex:1;resize:none;height:40px;background:#0f1a4a;border:1px solid #3a4fa8;color:#fff;border-radius:8px;padding:8px;font:inherit;font-size:14px;outline:none}#ppm .df button{background:#3d5bff;border:0;color:#fff;border-radius:8px;padding:0 16px;cursor:pointer;font-weight:600}';
      const Host = function PluginiumDm() {
        const ref = React.useRef(null);
        React.useEffect(() => {
          const el = ref.current; if (!el) return;
          const wrap = el.ownerDocument.createElement("div"); wrap.id = "ppm"; wrap.className = "pop";
          wrap.innerHTML = self.msSprite() + "<style>" + self.msCss() + self.msPopCss() + css + "</style>" + '<div class="win" style="display:flex;flex-direction:column;position:absolute;inset:0">' + self.msTb("Private chat") + '<div class="dh"></div><div class="msgs"></div><div class="df"><textarea placeholder="Type a message..."></textarea><label title="Send image or file" style="cursor:pointer;font-size:20px;align-self:center">📎<input type="file" multiple hidden></label><button>Send</button></div></div>';
          el.appendChild(wrap); self.msTbWire(wrap, key); self._dmTheme = () => self.dmIrcTheme(wrap); try { self._dmTheme(); } catch (er) {}
          const hd = wrap.querySelector(".dh"), L = wrap.querySelector(".msgs"), ta = wrap.querySelector("textarea"), W = self.api.Webpack, S = self.msS();
          let cid = null, sig = "", cur = null;
          const head = () => {
            const f = cur, u = S.user.getUser(f.id), st = (() => { try { return S.pres.getStatus(f.id); } catch (er) { return ""; } })();
            let act = ""; try { const c = (S.pres.getActivities(f.id) || []).find(a => a.type === 4); if (c) act = (c.emoji && !c.emoji.id ? c.emoji.name + " " : "") + (c.state || ""); } catch (er) {}
            hd.innerHTML = '<div class="av" style="' + self.msBg(f.av || (u && self.msAv(u))) + '"><i style="background:' + self.msStCol(st) + '"></i></div><div class="nm"><b>' + self.msEsc(f.name || (u && (u.globalName || u.username)) || "") + "</b><small>" + self.msEsc(act || self.msStName(st)) + '</small></div><button data-d="prof" title="Profile">👤</button><button data-d="call" title="Call">📞</button>';
          };
          const paint = force => {
            if (!cid || !cur) return;
            const ms = self.mcMsgs(cid);
            const s = cid + "|" + ms.map(m => m.id + ":" + String(m.content || "").length + ":" + (m.attachments || []).length + (m.editedTimestamp ? 1 : 0)).join(",");
            if (!force && s === sig) return; sig = s;
            const near = L.scrollHeight - L.scrollTop - L.clientHeight < 90, f = cur;
            const me = S.user.getCurrentUser(), myBg = self.msBg(self.msAv(me)), frBg = self.msBg(f.av), today = new Date().toDateString();
            let h = "", day = "";
            if (!ms.length) h = '<div class="date">No messages yet. Say hello!</div>';
            for (const m of ms) {
              const d = new Date(+m.timestamp || Date.now()), dk = d.toDateString();
              if (dk !== day) { day = dk; h += '<div class="date">' + (dk === today ? "Today, " : "") + d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) + "</div>"; }
              const tm = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }), mine = m.author && me && m.author.id === me.id;
              let body = self.msEsc(m.content || "").replace(/\n/g, "<br>");
              for (const a of (m.attachments || [])) {
                const u = self.msEsc(a.proxy_url || a.url || "");
                body += (/^image\//.test(a.content_type || "") || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url || "")) ? '<img src="' + u + '" style="max-width:220px;max-height:200px;border-radius:10px;display:block;margin-top:4px">' : '<a href="' + self.msEsc(a.url || "") + '" target="_blank" rel="noopener" style="color:#9cc0ff;display:block">📎 ' + self.msEsc(a.filename || "file") + "</a>";
              }
              if (!body) body = "<i>(message)</i>";
              h += mine ? '<div class="m me"><div class="av" style="' + myBg + '"></div><div class="bub">' + body + ' <span class="t">' + tm + "</span></div></div>"
                : '<div class="m"><div class="av" style="' + frBg + '"></div><div><span class="who">' + self.msEsc(f.name) + '</span><span class="t">' + tm + '</span><div class="bub" style="margin-top:3px">' + body + "</div></div></div>";
            }
            L.innerHTML = h; if (near || force) L.scrollTop = 1e9;
          };
          const go = () => {
            const f = self._dmF; if (!f) return; cur = f; cid = null; sig = ""; head(); L.innerHTML = '<div class="date">Loading...</div>';
            const ok = c => { if (!c || cur !== f) return; cid = c; try { const F = W.getByKeys("fetchMessages"); if (F && !self.mcMsgs(c).length) F.fetchMessages({ channelId: c, limit: 40 }); } catch (er) {} paint(true); };
            let c = null; try { c = S.chan.getDMFromUserId(f.id); } catch (er) {}
            if (c) ok(c); else Promise.resolve(W.getByKeys("ensurePrivateChannel").ensurePrivateChannel(f.id)).then(ok, () => { L.innerHTML = '<div class="date">Could not open this chat</div>'; });
            setTimeout(() => { try { ta.focus(); } catch (er) {} }, 300);
          };
          const send = () => {
            const t = ta.value.trim(); if (!t || !cid) return; ta.value = "";
            try { const A = W.getByKeys("sendMessage", "editMessage", "deleteMessage") || W.getModule(x => x && typeof x.sendMessage === "function" && typeof x.editMessage === "function", { searchExports: true }); if (A) { A.sendMessage(cid, { content: t, tts: false, invalidEmojis: [], validNonShortcutEmojis: [] }, undefined, {}); return; } } catch (er) {}
            try { W.getByKeys("getAPIBaseURL", "post").post({ url: "/channels/" + cid + "/messages", body: { content: t, nonce: String((BigInt(Date.now()) - 1420070400000n) << 22n), tts: false, flags: 0 } }); } catch (er) { ta.value = t; }
          };
          ta.addEventListener("keydown", ev => { ev.stopPropagation(); if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); send(); } });
          wrap.querySelector(".df button").onclick = send;
          const fin = wrap.querySelector(".df input"); fin.onchange = () => { try { if (cid) for (const fl of fin.files) self.mcUpload(cid, fl); } catch (er) { console.error("[Pluginium] dm upload failed", er); self.msNote("Could not send the file"); } fin.value = ""; };
          hd.onclick = ev => { const b = ev.target.closest("button"); if (!b || !cur) return; if (b.dataset.d === "prof") self.msProfOpen(cur.id); else self.frOpenDm(cur.id); };
          self._dmGo = go; go();
          const t = setInterval(() => { try { paint(); } catch (er) {} }, 800), t2 = setInterval(() => { try { if (cur) head(); } catch (er) {} }, 5000);
          return () => { clearInterval(t); clearInterval(t2); self._dmGo = null; try { wrap.remove(); } catch (er) {} };
        }, []);
        return React.createElement("div", { ref, style: { position: "fixed", inset: 0 } });
      };
      this.msPopShow(key, Host, 440, 580);
    } catch (er) { console.error("[Pluginium] dm window failed", er); }
  }
  // DM sound: vibrate.mp3 (embedded)
  msDmSound() { const t = Date.now(); if (t - (this._dmSndAt || 0) < 1500) return; this._dmSndAt = t; try { const a = new Audio("data:audio/mpeg;base64,SUQzBAAAAAAAYlRCUE0AAAAFAAADMTI4AFRFTkMAAAAWAAADTEFNRSBpbiBGTCBTdHVkaW8gMTIAVERSQwAAAAYAAAMyMDE5AFRTU0UAAAAPAAADTGF2ZjU3LjgzLjEwMAAAAAAAAAAAAAAA//tQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAASW5mbwAAAA8AAABUAACJ9AAEBwoNEBMTFhkcHyIiJSgrLjExNTg7PkFEREdKTVBTU1ZZXF9iYmVoa25xcXR3en2Ag4OGiYyPkpKVmJyfoqKlqKuusbG0t7q9wMPDxsnMz9LS1djb3uHh5Ofq7fDw8/b5/P8AAAAATGF2YzU3LjEwAAAAAAAAAAAAAAAAJAJAAAAAAAAAifTEObN0AAAAAAAAAAAAAAAAAAAAAP/7kGQAD/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABExBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/7kmRAj/AAAGkAAAAIAAANIAAAAQAAAaQAAAAgAAA0gAAABFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5JkQI/wAABpAAAACAAADSAAAAEAAAGkAAAAIAAANIAAAARVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//uSZECP8AAAaQAAAAgAAA0gAAABAAABpAAAACAAADSAAAAEVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUFjlGGDgkCQTD/2DASDA8pqxYspSlGHPwwEAGgHAaExzFixym3u/RYcCQDQCAEAOEw/xhZTrr17lKLDASAaA0Egnr/o5Tb3ha6NG3ShIKydvYQz/rkYJgDAGAMNt2jRo25/+1zMQwJgBgBgTEcsRLzMzM17b88vJYhgTADADA+FB5UzEsSxLJ688pTV5LEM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SQTWq5kVRgxak2rS/84JAhvZ97TxAqp4x9jUo36atzWp/9bsP/spSDIgBgAQDvTRPtru7Wl8MPumIYGgqOhWZyUOZChmSAA8cAUOFexx0F9vVryLDNn8y/66kDozAYrAYoE6pmp0v///1W////6lFc9D3r9v6UBYeKh1By1xt1yDwKnQXbQRRDlcarADLMD+MNBtanHfWKCSwGCbM1q5XfvsqXZBxmn9W/3UGr//tT06ErF0NlW0ruyffbQne87R9jcqEd9C1rAIQgACd/U5IvKZtY0E2wIRBWYHESb/+5JEhQACpSdT4xRTPE5o6MkLtHYKMN9l57FKsTyj4tge0dhIR8aehUAgtRGYi/UZrc0jUimi/+phujSLbJmnbfux0yIkIQgSukQe70v////////9zZ9iP+r5z/9FEEd3l2QFJjElIIyhb7CwswagWpdjUVoZwFthcHha405K6TLHABrnbzI6XvSrdqyg1YXnjQ0pYYm/1Crfs352yureWVjA2lC91rfnNCr7KP6Km3u9ZwEABrb0RX0LnnYbblrDiIBTB8JDe2XjBILGsv0WUjp7qpP/62FrDaD9Z//09JYAcAgS8mhWtv///+3///6udPouo9/+piAATlrVAAPx2KW8FyJ9zSk27ZvB1pLy+u2BqOMUF7+/lv86kFxs8CRYaEWm2uRl/lXR3JRw4VCW51fbp7QRDbfZP12X9CJXXYz7v73oTXn/+KftShp/b9s32xdfx005ASBpgsLwKE874ug2sDgICNSEPw5bpK/rfZ7fzkfIrY02f/qoORgCeAmRbVUigj/f//62/vt/+v1GKev7v+tNajBXdpdzBPVxJ1XA//uSRKIAcqM01/npOrxGaOilF7GCCnDRRe1k5cEoo6KAHsnaVRaKidsoQIhq7MfB1Js6mFMVpSi7YM4hqSokUT+9bb/R4OxIUg0PR0labU30AUS7epd2QL73WI/69zUCRS72et9jSC03XNSXWPQQCEc9ShTLJrDnJVSv8pqYBhQXiP+cnNOhbMFQKBwCrDM5f6lz2kyrL/7sViC9X/7TEFeX8wf//9X6+1v///zPV/b/xogjM0sxgVIokpkaAhtCBNhKx4N5XwB+oYX90uI/rtshXYmiaArlV/03+lXnx+paf13vXfgeWXzXVu2ytdU6HzKOuf/670/9fPptN/1/+9q+TrVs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peGEHZYIbBabLK5847h3EDLldjzC1aDvi4iPm1phMze0rsySxaZs6qnwiWSGpM39gJfP8ki5GKIx23MtT9p/c/zpzUiP+1ChOWQN15UKu7YDV+u83dA74Zx/cG/1IY/uacKkbXyJkAYG+kPpUI7wlArC8rn4hIXDg9pDXTMrzH5gspDFQCOIC1/MQqy+wmCZoKGAHJyBuDAnKFxoOHAsGQwbDC0qEdwaPmGh9SYwa1BtricYtU+9wWBhSXr3P0ii0KYHnU0sRRizu72PbNA5d6kJvTRyQYjbphIkiFz4CBghAoKaDHGfAwBBV7B5s1vdfizl9mInGBOCCwODiwsYOSBsuoaguN+ZUi9WbJr5FEspjEi7iHvLMZYcJ2JcjWm91jnLxkDVCwNqAM8ufW808cn0J6hE5OIqwQnBCNg5cVuSYSj5lVnb4e8BbMIJLgJB8KQ9KoDSkB5eIKglIwmHYqiKXBKXiCiJI+h0OxBEVIDY7EJWSVK5cytgW0XRsutLoV2raP/7kkTrCdLDRcQQOywQX8ioQAtjgky8YRckaS7BZYvhxJ2yQNey607AuhZxqOoSSKmjIQLCixWAkkcNFDYsyJtE0VJDRU0KLk0lYKmihs0u/Rdcbb5Z8bayyzBDmAkAALGwRMhYTDIZKAioCRsBRLAT9QS16JsNhxTKFF7U+ALQdmZ1GgQFsyQz5speV9oqIg0dFKgqbISYQmSwqXBGBEyieqhSlND0MCIlIiIqEgKEw0ROpIkpWqV3VD5HFTr5JNQ4tvqRsuQq+3HxrBVa0JhoMUAAAY1y6pe3VX4fAwoGJkAqWvksNY3GX6UZjghC/4Q8hYVn/8hGHPxfWL5hyfMMQviF/wr/k/kIX9cw+a8hP+QhMJhwoCArAJSQDImcr48zVVX9VUmkQChrKwvB9HCbxlLkFpqmqDQNBQOrBUadBVklDhIRPy31gq/4NCJWWBr5Z/PS3twag1KuxFlX4K5FTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/+5JE7gBEuDHFMZlkEnPEKGInKWgJQbL/AYR7gRgJH+BnoghVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV"); a.volume = 0.8; a.play().catch(() => {}); } catch (e) {} }
  msProfHtml(uid, gid) {
    const W = this.api.Webpack, S = this.msS(), x = v => this.msEsc(v == null ? "" : String(v));
    const u = S.user.getUser(uid) || { id: uid, username: uid }, PS = W.getStore("UserProfileStore");
    let p = {}, gp = {}; try { p = PS.getUserProfile(uid) || {}; } catch (er) {} try { if (gid) gp = PS.getGuildMemberProfile(uid, gid) || {}; } catch (er) {}
    let mem = null, G = null; try { if (gid) { mem = W.getStore("GuildMemberStore").getMember(gid, uid); G = W.getStore("GuildStore").getGuild(gid); } } catch (er) {}
    let st = "", acts = []; try { st = S.pres.getStatus(uid); acts = S.pres.getActivities(uid) || []; } catch (er) {}
    const hex = n => "#" + Number(n).toString(16).padStart(6, "0"), dt = d => d ? new Date(d).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" }) : "";
    const ban = gp.banner || p.banner, acc = p.accentColor != null ? p.accentColor : u.accentColor;
    const banBg = ban ? "background:url(https://cdn.discordapp.com/" + (gp.banner ? "guilds/" + gid + "/users/" + uid + "/banners/" : "banners/" + uid + "/") + ban + (String(ban).startsWith("a_") ? ".gif" : ".png") + "?size=600) center/cover" : (acc != null ? "background:" + hex(acc) : "background:linear-gradient(90deg,#3d5bff,#a24cff)");
    const sec = (t, c) => c ? '<div class="ps"><h4>' + t + "</h4>" + c + "</div>" : "";
    let h = '<div class="pb" style="' + banBg + '"></div><div class="pa" style="' + this.msBg(this.msAv(u, 1)) + '">' + (this.msDeco(uid, gid).dc || "") + '<i style="background:' + this.msStCol(st) + '" title="' + this.msStName(st) + '"></i></div>';
    const bd = (p.badges || []).map(b => '<img title="' + x(b.description) + '" src="https://cdn.discordapp.com/badge-icons/' + x(b.icon) + '.png">').join("");
    if (bd) h += '<div class="pbd">' + bd + "</div>";
    h += '<div class="pn">' + (this.msDeco(uid).np || "") + '<b>' + x((mem && mem.nick) || u.globalName || u.username) + "</b><div>@" + x(u.username) + (u.discriminator && u.discriminator !== "0" ? "#" + x(u.discriminator) : "") + (gp.pronouns || p.pronouns ? " • " + x(gp.pronouns || p.pronouns) : "") + (u.bot ? ' <span class="rl">BOT</span>' : "") + "</div></div>";
    const tn = { 0: "Playing", 1: "Streaming", 2: "Listening to", 3: "Watching", 5: "Competing in" };
    let ac = ""; for (const a of acts) {
      if (a.type === 4) ac += "<div>" + (a.emoji && !a.emoji.id ? x(a.emoji.name) + " " : "") + x(a.state) + "</div>";
      else ac += "<div><b>" + (tn[a.type] || "") + " " + x(a.name) + "</b>" + (a.details ? "<br><small>" + x(a.details) + "</small>" : "") + (a.state ? "<br><small>" + x(a.state) + "</small>" : "") + "</div>";
    }
    h += sec("Status", '<span class="rl"><i style="background:' + this.msStCol(st) + '"></i>' + this.msStName(st) + "</span>" + ac);
    h += sec("About me", x(gp.bio || p.bio).replace(/\n/g, "<br>"));
    if (mem) {
      let rs = []; for (const r of (mem.roles || [])) { let o = null; try { const RS = W.getStore("GuildRoleStore"); o = RS && RS.getRole ? RS.getRole(gid, r) : null; } catch (er) {} if (!o && G && G.roles) o = G.roles[r]; if (o) rs.push(o); }
      rs.sort((a, b) => (b.position || 0) - (a.position || 0));
      h += sec("Roles in " + x(G && G.name), rs.map(o => { const c = o.colorString || (o.color ? hex(o.color) : "#99aab5"); return '<span class="rl" style="color:' + c + '"><i style="background:' + c + '"></i>' + x(o.name) + "</span>"; }).join("") || "<small>No roles</small>");
    }
    let cr = ""; try { cr = dt(Number((BigInt(uid) >> 22n) + 1420070400000n)); } catch (er) {}
    h += sec("Member since", "<div>🗓️ Discord: " + cr + "</div>" + (mem && mem.joinedAt ? "<div>🏠 " + x(G && G.name) + ": " + dt(mem.joinedAt) + "</div>" : "") + (p.premiumSince ? "<div>💎 Nitro since " + dt(p.premiumSince) + "</div>" : "") + (mem && mem.premiumSince ? "<div>🚀 Boosting since " + dt(mem.premiumSince) + "</div>" : ""));
    let mg = []; try { mg = PS.getMutualGuilds(uid) || []; } catch (er) {}
    h += sec("Mutual servers (" + mg.length + ")", mg.map(o => '<span class="rl">' + x(o.guild && o.guild.name) + (o.nick ? " <small>(" + x(o.nick) + ")</small>" : "") + "</span>").join(""));
    let mf = []; try { mf = PS.getMutualFriends(uid) || []; } catch (er) {}
    h += sec("Mutual friends (" + mf.length + ")", mf.map(o => { const v = o.user || o; return '<span class="rl">' + x(v.globalName || v.username) + "</span>"; }).join(""));
    h += sec("Connections", (p.connectedAccounts || []).map(c => '<span class="rl">' + x(c.type) + ": " + x(c.name) + (c.verified ? " ✔" : "") + "</span>").join(""));
    let note = ""; try { const N = W.getStore("NoteStore"); const n = N && N.getNote(uid); note = n && (n.note || (typeof n === "string" ? n : "")); } catch (er) {}
    h += sec("Note", x(note));
    h += sec("User ID", "<small>" + x(uid) + "</small>");
    return h;
  }

  // the profile in its own small window
  msProfOpen(uid, gid) {
    try {
      if (!uid) return;
      const React = this.fwReact(), K = this.fwK(), key = K.prof, W = this.api.Webpack;
      if (!this.fwPop() || !React) return;
      if (!gid) { try { const R = this._ms; if (R && R.room) gid = R.room.gid; } catch (er) {} }
      this._pfU = { uid, gid };
      try { const P = W.getByKeys("fetchProfile"); if (P) Promise.resolve(P.fetchProfile(uid, { guildId: gid, withMutualGuilds: true, withMutualFriends: true })).catch(() => {}); } catch (er) {}
      if (this.fwIsOpen(key)) { try { DiscordNative.window.restore(key); } catch (er) {} try { if (this._pfGo) this._pfGo(); } catch (er) {} return; }
      const self = this;
      const css = '#ppm .pbody{flex:1;overflow:auto;position:relative;background:linear-gradient(180deg,#0a1236,#080e2c);scrollbar-width:thin;scrollbar-color:#4f7cff #0a1a5a;padding-bottom:8px}#ppm .pb{height:120px}#ppm .pa{width:88px;height:88px;border-radius:50%;border:5px solid #0a1236;margin:-48px 0 0 14px;background-size:cover;background-position:center;position:relative;background-color:#0a1236}#ppm .pa .dc{position:absolute;left:-12%;top:-12%;width:124%;height:124%;pointer-events:none;z-index:1}#ppm .pn{position:relative;isolation:isolate;overflow:hidden}#ppm .pn .np{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:.6;z-index:-1;pointer-events:none}#ppm .pa i{position:absolute;right:1px;bottom:1px;width:18px;height:18px;border-radius:50%;border:3px solid #0a1236}#ppm .pbd{position:absolute;right:12px;top:128px;display:flex;gap:3px;padding:3px 5px;background:#0f1a4a;border-radius:8px}#ppm .pbd img{width:22px;height:22px}#ppm .pn{padding:4px 16px 2px}#ppm .pn b{font-size:21px;color:#fff}#ppm .pn div{color:#9fb0ff;font-size:13px}#ppm .ps{margin:8px 12px;padding:8px 10px;background:#0f1a4a;border:1px solid #2a3a8a;border-radius:8px;color:#dfe6ff;font-size:13px;line-height:1.45;word-wrap:break-word}#ppm .ps h4{margin:0 0 5px;font-size:11px;text-transform:uppercase;color:#8ea2ff;letter-spacing:.5px}#ppm .ps small{color:#9fb0ff}#ppm .rl{display:inline-flex;align-items:center;gap:5px;margin:2px;padding:2px 8px;border-radius:10px;background:#16224f;font-size:12px;color:#dfe6ff}#ppm .rl i{width:9px;height:9px;border-radius:50%;flex:none}#ppm .pf{display:flex;gap:6px;padding:8px 12px;border-top:1px solid #3a4fa8;background:#0a1236;flex:none}#ppm .pf button{flex:1;background:#3d5bff;border:0;color:#fff;border-radius:8px;padding:8px;cursor:pointer;font-weight:600}#ppm .pf button:hover{filter:brightness(1.15)}';
      const Host = function PluginiumProfile() {
        const ref = React.useRef(null);
        React.useEffect(() => {
          const el = ref.current; if (!el) return;
          const wrap = el.ownerDocument.createElement("div"); wrap.id = "ppm"; wrap.className = "pop";
          wrap.innerHTML = self.msSprite() + "<style>" + self.msCss() + self.msPopCss() + css + "</style>" + '<div class="win" style="display:flex;flex-direction:column;position:absolute;inset:0">' + self.msTb("Profile") + '<div class="pbody"></div><div class="pf"><button data-p="msg">💬 Message</button><button data-p="call">📞 Call</button><button data-p="id">🆔 Copy ID</button></div></div>';
          el.appendChild(wrap); self.msTbWire(wrap, key);
          const B = wrap.querySelector(".pbody"); let last = "";
          const paint = top => { const U = self._pfU; if (!U) return; const h = self.msProfHtml(U.uid, U.gid); if (h !== last) { last = h; const sc = B.scrollTop; B.innerHTML = h; B.scrollTop = top ? 0 : sc; } };
          wrap.querySelector(".pf").onclick = ev => {
            const b = ev.target.closest("button"), U = self._pfU; if (!b || !U) return;
            if (b.dataset.p === "msg") { const u = self.msS().user.getUser(U.uid); const f = self.msFind(U.uid) || { id: U.uid, name: u ? (u.globalName || u.username) : U.uid, av: u ? self.msAv(u) : "" }; self.msDmOpen(f); }
            else if (b.dataset.p === "call") self.frOpenDm(U.uid);
            else { try { DiscordNative.clipboard.copy(U.uid); } catch (er) { try { navigator.clipboard.writeText(U.uid); } catch (er2) {} } b.textContent = "✔ Copied"; setTimeout(() => { b.textContent = "🆔 Copy ID"; }, 1200); }
          };
          self._pfGo = () => paint(true); paint(true);
          const t = setInterval(() => { try { paint(); } catch (er) {} }, 1500);
          return () => { clearInterval(t); self._pfGo = null; try { wrap.remove(); } catch (er) {} };
        }, []);
        return React.createElement("div", { ref, style: { position: "fixed", inset: 0 } });
      };
      this.msPopShow(key, Host, 400, 620);
    } catch (er) { console.error("[Pluginium] profile window failed", er); }
  }

  msNote(t) { const R = this._ms, d = this._mnDoc; if (d && d.defaultView && !d.defaultView.closed && (!R || !R.root || R.root.ownerDocument !== d)) this.msToast(d, t); if (!R) return; R.noteUntil = Date.now() + 4000; R.typ.textContent = t; R.cnt.textContent = t; clearTimeout(this._msNT); this._msNT = setTimeout(() => { if (this._ms) { this._ms.typ.textContent = ""; this.msRenderList && this.msRenderList(true); } }, 4000); }



  msCsGet() { try { return this.api.Webpack.getStore("UserSettingsProtoStore").settings.status.customStatus || {}; } catch (e) { return {}; } }

  // small emoji grid under a status input; the chosen one is kept on inp._em (click again = none)
  msEmoPick(inp) {
    const doc = inp.ownerDocument, d = doc.createElement("div"), r = inp.getBoundingClientRect(), W = doc.defaultView;
    const L = "😀 😂 😍 🥰 😎 🤩 😴 🤔 😢 😡 🥳 😇 🤗 😏 🙃 😷 🤒 💤 ❤️ 💔 🔥 ⭐ ✨ 🎮 🎧 🎵 📚 💻 ☕ 🍕 🏠 🚗 ✈️ 🌙 ☀️ 🌧️ 👍 👋 🙏 💪 🎉 🎁 💯 ✅ ❌ ⚠️ 🕌 📿".split(" ");
    d.style.cssText = "position:fixed;z-index:2147483647;display:grid;grid-template-columns:repeat(8,22px);gap:2px;padding:4px;background:#111;border:1px solid #555;border-radius:6px;box-shadow:0 4px 14px #000a";
    d.innerHTML = L.map(x => '<span data-e="' + x + '" style="width:22px;height:22px;display:flex;align-items:center;justify-content:center;font-size:15px;cursor:pointer;border-radius:4px">' + x + "</span>").join("");
    if (inp._em) { inp.value = inp._em + " " + inp.value; inp._em = ""; inp.select(); }
    const mark = () => {};
    d.onmousedown = e => { e.preventDefault(); e.stopPropagation(); const s = e.target.closest("span"); if (!s) return; const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart, b = inp.selectionEnd == null ? a : inp.selectionEnd; inp.value = inp.value.slice(0, a) + s.dataset.e + inp.value.slice(b); const p = a + s.dataset.e.length; inp.focus(); inp.setSelectionRange(p, p); };
    doc.body.appendChild(d); mark();
    const h = d.offsetHeight, w = d.offsetWidth; let top = r.bottom + 3; if (top + h > W.innerHeight) top = Math.max(0, r.top - h - 3);
    d.style.top = top + "px"; d.style.left = Math.max(0, Math.min(r.left, W.innerWidth - w)) + "px";
    return d;
  }


  msSetCustom(text, em) {
    const W = this.api.Webpack;
    try {
      const AC = this.msAC && this.msAC();
      if (!AC) throw new Error("settings module not found");
      Promise.resolve(AC.updateAsync("status", d => { d.customStatus = (text || em) ? { text: text || "", emojiId: "0", emojiName: em || "", expiresAtMs: "0", createdAtMs: String(Date.now()) } : undefined; }, 0))
        .then(() => setTimeout(() => this.msMe && this.msMe(), 1500), e => { console.warn("[Pluginium] custom status failed", e); this.msNote("Could not save the status text"); });
    } catch (e) { console.warn("[Pluginium] custom status failed", e); this.msNote("Could not save the status text"); }
  }


  msSetStatus(k) {
    const W = this.api.Webpack, s = this.msS(), me = s.user.getCurrentUser();
    if (!me || (s.pres.getStatus(me.id) || "") === k) return;
    const errs = [], AC = () => { const r = this.msAC && this.msAC(); if (!r) throw new Error("settings module not found"); return r; };
    const SS = () => { const cur = s.pres.getStatus(me.id); const r = W.getModule(x => { try { return x && typeof x.updateSetting === "function" && typeof x.getSetting === "function" && typeof x.useSetting === "function" && x.getSetting() === cur; } catch (e) { return false; } }, { searchExports: true }); if (!r) throw new Error("status setting not found"); return r; };
    const A = [
      () => SS().updateSetting(k),
      () => AC().updateAsync("status", d => { if (!d.status) d.status = {}; d.status.status = { value: k }; }, 0),
      () => { const Q = W.getByKeys("getAPIBaseURL", "post") || W.getByKeys("get", "post") || W.getModule(x => x && typeof x.patch === "function" && typeof x.post === "function", { searchExports: true }); return Q.patch({ url: "/users/@me/settings", body: { status: k } }); },
      () => { const Q = W.getModule(x => x && typeof x.patch === "function" && typeof x.post === "function", { searchExports: true }); return Q.patch({ url: "/users/@me/settings", body: { status: k } }); }
    ];
    let i = 0;
    const verify = (n, ok) => { if ((s.pres.getStatus(me.id) || "") === k) return ok(); if (n <= 0) return next(); setTimeout(() => verify(n - 1, ok), 500); };
    const next = () => {
      if (i >= A.length) { console.warn("[Pluginium] status failed", errs); return this.msNote("Could not change the status: " + (errs.join(" | ").slice(0, 160) || "no change seen")); }
      const fn = A[i++];
      try { Promise.resolve(fn()).then(() => verify(6, () => this.msMe && this.msMe()), e => { errs.push(String(e && (e.message || e.body && e.body.message) || e)); console.warn("[Pluginium] status attempt failed", e); next(); }); }
      catch (e) { errs.push(String(e && e.message || e)); console.warn("[Pluginium] status attempt failed", e); next(); }
    };
    next();
  }

  msFind(id) { const R = this._ms; return (R && R.rows && R.rows[id]) || (R && R.rrows && R.rrows[id]) || (this.msFriends ? this.msFriends() : []).find(x => x.id === id); }

  // the servers I am in (Discord's own order)
  msMore(btn, f, ctx) {
    const old = btn.ownerDocument.getElementById("ppm-menu"); if (old) old.remove();
    const R = this._ms, C = ctx || (R && R.room ? { gid: R.room.gid, inp: R.inp, root: R.root } : { root: R && R.root }), m = btn.ownerDocument.createElement("div"); m.id = "ppm-menu"; m.className = "menu";
    const b = btn.getBoundingClientRect();
    m.style.cssText = "position:fixed;max-height:calc(100vh - 8px);overflow-y:auto;z-index:" + ((R && R.z || 99999) + 5) + ";left:" + Math.min(b.left, btn.ownerDocument.defaultView.innerWidth - 190) + "px;top:" + Math.min(b.bottom + 4, btn.ownerDocument.defaultView.innerHeight - 90) + "px";
    let h = "", G = null, mem = null, my = 0n; this._mnDoc = btn.ownerDocument;
    if (C.gid) {
      try {
        const W = this.api.Webpack, me = this.msS().user.getCurrentUser().id, GM = W.getStore("GuildMemberStore"), GR = W.getStore("GuildRoleStore");
        G = W.getStore("GuildStore").getGuild(C.gid); mem = GM.getMember(G.id, f.id);
        const rs = ((mem && mem.roles) || []).map(r => GR.getRole(G.id, r)).filter(Boolean).sort((a, b) => b.position - a.position);
        if (rs.length) h += '<div style="padding:4px 10px 6px;display:flex;flex-wrap:wrap;gap:4px;max-width:220px;border-bottom:1px solid #3b6cff44;margin-bottom:4px">' + rs.map(r => '<span style="font-size:11px;padding:1px 6px;border-radius:8px;border:1px solid ' + (r.colorString || "#8ea6d8") + ';color:' + (r.colorString || "#cfd8f0") + '">' + this.msEsc(r.name) + "</span>").join("") + "</div>";
        if (G.ownerId === me) my = -1n; else for (const r of GM.getMember(G.id, me).roles || []) { const ro = GR.getRole(G.id, r); if (ro && ro.permissions != null) my |= BigInt(ro.permissions); }
        if (my & 8n) my = -1n;
        h += '<button data-i="men">Mention</button>';
        if (f.id !== me && G.ownerId !== f.id) {
          if (my & 1099511627776n) h += '<button data-i="to" data-d="600">Timeout 10 minutes</button><button data-i="to" data-d="3600">Timeout 1 hour</button><button data-i="to" data-d="86400">Timeout 1 day</button><button data-i="to" data-d="604800">Timeout 1 week</button>' + (mem && mem.communicationDisabledUntil && new Date(mem.communicationDisabledUntil) > new Date() ? '<button data-i="to" data-d="0">Remove timeout</button>' : "");
          if (my & 4194304n) h += '<button data-i="mute">Server mute / unmute</button>';
          if (my & 8388608n) h += '<button data-i="deaf">Server deafen / undeafen</button>';
          if (my & 2n) h += '<button data-i="kick" style="color:#ff6b6b">Kick ' + this.msEsc(f.name) + "</button>";
          if (my & 4n) h += '<button data-i="ban" style="color:#ff4d4d">Ban ' + this.msEsc(f.name) + "</button>";
        }
      } catch (x) {}
    }
    m.innerHTML = '<button data-i="prof">👤 Open profile</button><button data-i="msg">💬 Send message</button>' + h +'<button data-i="dm">Open in Discord</button><button data-i="id">Copy user ID</button>';
    this.msMoreX(m, f, C, btn);
    m.addEventListener("click", e => {
      const t = e.target.closest("button"); if (!t) return; const i = t.dataset.i, win = btn.ownerDocument.defaultView;
      const GA = () => this.api.Webpack.getByKeys("kickUser", "banUser"), fail = x => this.msNote("Discord refused: " + ((x && (x.body && x.body.message || x.message)) || "no permission"));
      try {
        if (i === "prof") this.msProfOpen(f.id, G && G.id);
        else if (i === "msg") this.msDmOpen(f);
        else if (i === "dm") this.frOpenDm(f.id);
        else if (i === "id") { try { DiscordNative.clipboard.copy(f.id); } catch (x) { try { navigator.clipboard.writeText(f.id); } catch (x2) {} } }
        else if (i === "men") { if (C.inp) { C.inp.value += (C.inp.value && !/\s$/.test(C.inp.value) ? " " : "") + "<@" + f.id + "> "; C.inp.focus(); } }
        else if (i === "to") { const d = +t.dataset.d; Promise.resolve(GA().setCommunicationDisabledUntil({ guildId: G.id, userId: f.id, communicationDisabledUntilTimestamp: d ? new Date(Date.now() + d * 1000).toISOString() : null, duration: d || undefined })).then(() => this.msNote(d ? f.name + " timed out" : "Timeout removed"), fail); }
        else if (i === "mute" || i === "deaf") { const vs = this.api.Webpack.getStore("VoiceStateStore").getVoiceState(G.id, f.id); if (!vs) this.msNote(f.name + " is not in a voice channel"); else Promise.resolve(GA()[i === "mute" ? "setServerMute" : "setServerDeaf"](G.id, f.id, !(i === "mute" ? vs.mute : vs.deaf))).catch(fail); }
        else if (i === "kick") { if (win.confirm("Kick " + f.name + " from " + G.name + "?")) Promise.resolve(GA().kickUser(G.id, f.id, "")).then(() => this.msNote(f.name + " kicked"), fail); }
        else if (i === "ban") { if (win.confirm("Ban " + f.name + " from " + G.name + "?")) Promise.resolve(GA().banUser(G.id, f.id, 0, "")).then(() => this.msNote(f.name + " banned"), fail); }
      } catch (x) { fail(x); }
      m.remove();
    });
    (btn.closest("#ppm") || C.root).appendChild(m);
    { const vw = btn.ownerDocument.defaultView, r = m.getBoundingClientRect(); let t = b.bottom + 4; if (t + r.height > vw.innerHeight - 4) t = b.top - r.height - 4; m.style.top = Math.max(4, Math.min(t, vw.innerHeight - r.height - 4)) + "px"; m.style.left = Math.max(4, Math.min(b.left, vw.innerWidth - r.width - 4)) + "px"; }
    const out = e => { if (!m.contains(e.target)) { m.remove(); btn.ownerDocument.removeEventListener("mousedown", out, true); } };
    setTimeout(() => btn.ownerDocument.addEventListener("mousedown", out, true), 0);
  }


  // ---- chat room: a server text channel shown MSN-style in the chat window (members on the right with rank hammers) ----
  msNameColor(id) { const P = ["#6fb2ff", "#c05cff", "#ff8fb1", "#7fe0a0", "#ffd36e", "#8fd0ff", "#ff9f6e"]; let h = 0; for (const c of String(id || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return P[h % P.length]; }

  // message text: escaped, custom emojis, **bold** / *italic* / __underline__, colored ansi blocks (the text color of the composer)
  msFmt(t) {
    const AC = { 31: "#f0524f", 32: "#8fc23f", 33: "#e3b341", 34: "#4f9ef0", 35: "#d670d6", 36: "#3fc7c7", 37: "#ffffff" };
    let s = this.msEsc(t || "");
    s = s.replace(/```ansi\n\u001b\[(?:\d+;)?(\d+)m([\s\S]*?)(?:\u001b\[0m)?\n?```/g, (x, c, b) => '<span style="color:' + (AC[c] || "inherit") + '">' + b + "</span>");
    s = s.replace(/&lt;(a?):(\w+):(\d+)&gt;/g, (x, an, n, id) => '<img class="emj" alt=":' + n + ':" src="https://cdn.discordapp.com/emojis/' + id + (an ? ".gif" : ".webp") + '?size=48">');
    s = s.replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>").replace(/__([^_\n]+)__/g, "<u>$1</u>").replace(/\*([^*\n]+)\*/g, "<i>$1</i>");
    return s.replace(/\n/g, "<br>");
  }

  // rank from Discord permissions: t = owner (Thor), y = Administrator, r = moderator (kick / ban / manage messages / timeout), b = has a colored role, n = member
  msRank(G, mem, uid) {
    if (G.ownerId === uid) return "t";
    let p = 0n;
    try { const GR = this.api.Webpack.getStore("GuildRoleStore"); for (const r of (mem && mem.roles) || []) { const ro = GR.getRole(G.id, r); if (ro && ro.permissions != null) p |= BigInt(ro.permissions); } } catch (e) {}
    if (p & 8n) return "y";
    if (p & (2n | 4n | 8192n | 1099511627776n)) return "r";
    if (p & (32n | 268435456n | 4194304n | 8388608n | 16777216n | 134217728n)) return "b";
    return "n";
  }

  msRkIco(rk, v) {
    return rk ? '<svg class="ri"><use href="#ppm-hm-' + rk + '"/></svg>' : "";
  }

  // "X is online" line in the room chat + ChatJoin.wav (from the plugins folder)
  msJoinLine(j) {
    const tm = new Date(j.t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    if (j.k) return '<div class="rjoin" style="color:#ff3b3b;font-size:18px;font-weight:bold;margin:8px 0"><span class="rt">' + tm + "</span><b style=\"color:#ff3b3b\">" + this.msEsc(j.n) + "</b> has been kicked out " + this.msEsc(j.sv || "") + (j.ban ? " banned" : "") + "</div>";
    const RC = { t: "#7fd8ff", y: "#f2c230", r: "#ff5a4a", b: "#d39a62", n: "#39ff9f" };
    const lc = j.rk && j.rk !== "n" ? RC[j.rk] : "#8e8e8e";
    const ic = '<svg class="ri"><use href="#ppm-hm-' + (j.rk || "n") + '"/></svg>';
    return '<div class="rjoin" style="color:' + lc + '"><span class="rt">' + tm + "</span>" + ic + "<b" + (j.c ? ' style="color:' + j.c + '"' : "") + ">" + this.msEsc(j.n) + '</b> has joined <span style="color:#3ba55d">' + (j.sv ? "server" : "online") + "</span></div>";
  }


  msPerms(gid, cid) {
    try {
      const W = this.api.Webpack, me = this.msS().user.getCurrentUser().id, G = W.getStore("GuildStore").getGuild(gid), GM = W.getStore("GuildMemberStore"), GR = W.getStore("GuildRoleStore");
      if (G.ownerId === me) return -1n;
      try { const PS = W.getStore("PermissionStore"), ch = W.getStore("ChannelStore").getChannel(cid); if (PS && ch && PS.computePermissions) { const p = BigInt(PS.computePermissions(ch)); return p & 8n ? -1n : p; } } catch (x) {}
      let my = 0n; const ev = GR.getRole(G.id, G.id); if (ev && ev.permissions != null) my |= BigInt(ev.permissions);
      for (const r of (GM.getMember(G.id, me) || {}).roles || []) { const ro = GR.getRole(G.id, r); if (ro && ro.permissions != null) my |= BigInt(ro.permissions); }
      return my & 8n ? -1n : my;
    } catch (x) { return 2048n | 64n; }
  }

  ppReactFns() {
    if (this._rxF) return this._rxF; const W = this.api.Webpack, M = W.getModule(m => m && Object.values(m).some(f => typeof f === "function" && /userHasRe/.test(String(f).slice(0, 400))));
    if (!M) return null; let add = null, rem = null;
    for (const k in M) { const s = typeof M[k] === "function" ? String(M[k]).slice(0, 400) : ""; if (/userHasRe/.test(s)) add = M[k]; else if (/"MESSAGE_REACTION_REMOVE"/.test(s) && /channelId:\w+,messageId/.test(s.replace(/\s/g, ""))) rem = M[k]; }
    return add && rem ? (this._rxF = { add, rem }) : null;
  }

  ppReact(cid, mid, em, add) {
    const F = this.ppReactFns(); if (!F) return Promise.reject(new Error("Reaction function not found"));
    const e = { id: em.id || null, name: em.name, animated: !!em.animated };
    return Promise.resolve(add ? F.add(cid, mid, e, "Message") : F.rem({ channelId: cid, messageId: mid, emoji: e, location: "Message" }));
  }

  msReact(mid, key, on, ctx) {
    const R = this._ms; if (!ctx && (!R || !R.room)) return; const i = key.lastIndexOf(":"), em = i > 0 && /^\d+$/.test(key.slice(i + 1)) ? { name: key.slice(0, i), id: key.slice(i + 1) } : { name: key };
    this.ppReact(ctx ? ctx.cid : R.room.cid, mid, em, !on).then(() => setTimeout(() => ctx ? ctx.repaint() : this.msRoomPaint && this.msRoomPaint(true), 300), x => this.msNote("Discord refused: " + ((x && (x.body && x.body.message || x.message)) || "no permission")));
  }

  msMsgMenu(e, row, ctx) {
    const R = this._ms, doc = row.ownerDocument, win = doc.defaultView, old = doc.getElementById("ppm-menu"); if (old) old.remove();
    const C = ctx || { gid: R.room.gid, cid: R.room.cid, inp: R.inp, root: R.root, repaint: () => this.msRoomPaint && this.msRoomPaint(true), reply: o => { R.edit = null; R.reply = o; this.msBar && this.msBar(); }, edit: o => { R.reply = null; R.edit = o; this.msBar && this.msBar(); } };
    const W = this.api.Webpack, cid = C.cid, gid = C.gid, mid = row.dataset.id;
    const msg = (this.mcMsgs(cid) || []).find(m => m.id === mid); if (!msg) return;
    const me = this.msS().user.getCurrentUser().id, a = msg.author || {}, mine = a.id === me, my = gid ? this.msPerms(gid, cid) : 2112n;
    const name = (gid && W.getStore("GuildMemberStore").getNick(gid, a.id)) || a.globalName || a.username || "user";
    const m = doc.createElement("div"); m.id = "ppm-menu"; m.className = "menu";
    m.style.cssText = "position:fixed;z-index:" + ((R && R.z || 99999) + 5) + ";left:" + Math.min(e.clientX, win.innerWidth - 230) + "px;top:" + Math.min(e.clientY, win.innerHeight - 330) + "px";
    let h = "";
    if (my & 64n || (msg.reactions || []).length) h += '<div class="emr">' + ["👍", "❤️", "😂", "😮", "😢", "🔥", "🎉", "👀", "💯", "🙏"].map(x => "<span data-e='" + x + "'>" + x + "</span>").join("") + "</div>";
    if (my & 2048n) h += '<button data-i="rep">↪ Reply</button>';
    if (mine && msg.content != null) h += '<button data-i="ed">✏️ Edit message</button>';
    if (my & 8192n) h += '<button data-i="pin">📌 ' + (msg.pinned ? "Unpin" : "Pin") + " message</button>";
    h += '<button data-i="ct">Copy text</button><button data-i="cl">Copy message link</button><button data-i="cm">Copy message ID</button>';
    if (!mine && gid) h += '<button data-i="men">Mention ' + this.msEsc(name) + '</button><button data-i="mod">' + this.msEsc(name) + " …</button>";
    h += '<button data-i="cu">Copy user ID</button>';
    if (mine || my & 8192n) h += '<button data-i="del" style="color:#ff5c5c">🗑 Delete message</button>';
    m.innerHTML = h; this._mnDoc = doc; m.style.maxHeight = "calc(100vh - 8px)"; m.style.overflowY = "auto";
    this.msMsgX(m, msg, C, my, me, mine, row);
    const fail = x => this.msNote("Discord refused: " + ((x && (x.body && x.body.message || x.message)) || "no permission")), rp = () => setTimeout(() => C.repaint(), 400);
    const cp = t => { try { DiscordNative.clipboard.copy(t); } catch (x) { try { navigator.clipboard.writeText(t); } catch (x2) {} } };
    m.addEventListener("click", ev => {
      const em = ev.target.closest("[data-e]");
      if (em) { const k = em.dataset.e, ex = (msg.reactions || []).find(r => r.emoji && !r.emoji.id && r.emoji.name === k); this.msReact(mid, k, !!(ex && ex.me), ctx); m.remove(); return; }
      const t = ev.target.closest("button"); if (!t) return; const i = t.dataset.i;
      const A = W.getByKeys("sendMessage", "editMessage", "deleteMessage");
      try {
        if (i === "rep") { C.reply({ id: mid, name }); C.inp.focus(); }
        else if (i === "ed") { C.inp.value = msg.content; C.edit({ id: mid, name }); C.inp.focus(); }
        else if (i === "del") { if (!t.dataset.sure) { t.dataset.sure = "1"; t.textContent = "\u26A0 Click again to delete"; return; } Promise.resolve(A.deleteMessage(cid, mid)).then(rp, fail); }
        else if (i === "pin") { const P = W.getByKeys("pinMessage", "unpinMessage"), ch = W.getStore("ChannelStore").getChannel(cid); Promise.resolve(P[msg.pinned ? "unpinMessage" : "pinMessage"](ch, mid)).then(rp, fail); }
        else if (i === "ct") cp(msg.content || "");
        else if (i === "cl") cp("https://discord.com/channels/" + gid + "/" + cid + "/" + mid);
        else if (i === "cm") cp(mid);
        else if (i === "cu") cp(a.id);
        else if (i === "men") { C.inp.value += (C.inp.value && !/\s$/.test(C.inp.value) ? " " : "") + "<@" + a.id + "> "; C.inp.focus(); }
        else if (i === "mod") { m.remove(); return this.msMore(row, this.msFind(a.id) || { id: a.id, name }, ctx); }
      } catch (x) { fail(x); }
      m.remove();
    });
    (row.closest("#ppm") || C.root).appendChild(m);
    { const r = m.getBoundingClientRect(); m.style.top = Math.max(4, Math.min(e.clientY, win.innerHeight - r.height - 4)) + "px"; m.style.left = Math.max(4, Math.min(e.clientX, win.innerWidth - r.width - 4)) + "px"; }
    const out = x => { if (!m.contains(x.target)) { m.remove(); doc.removeEventListener("mousedown", out, true); } };
    setTimeout(() => doc.addEventListener("mousedown", out, true), 0);
  }

  // ---- Discord's own right-click actions (IRC menus): shown by role / permission ----
  msApi(method, url, body) {
    const H = this._http || (this._http = this.api.Webpack.getModule(x => x && typeof x.get === "function" && typeof x.post === "function" && typeof x.put === "function" && typeof x.patch === "function" && typeof x.del === "function", { searchExports: true }));
    return H ? Promise.resolve(H[method]({ url, body })) : Promise.reject(new Error("Discord API not found"));
  }
  msDo(p, ok) { return Promise.resolve(p).then(r => { if (ok) this.msNote(ok); return r; }, x => { this.msNote("Discord refused: " + ((x && (x.body && x.body.message || x.message)) || "no permission")); }); }
  msCopy(t) { try { DiscordNative.clipboard.copy(t); } catch (x) { try { navigator.clipboard.writeText(t); } catch (x2) {} } }
  msGoto(path) {
    try { const W = this.api.Webpack, N = W.getByKeys("transitionTo"); const fn = N && typeof N.transitionTo === "function" ? N.transitionTo.bind(N) : W.getModule(m => typeof m === "function" && String(m).includes("transitionTo - Transitioning to"), { searchExports: true }); fn(path); window.focus(); } catch (x) {}
  }
  msToast(doc, t) {
    const old = doc.getElementById("ppm-toast"); if (old) old.remove();
    const d = doc.createElement("div"); d.id = "ppm-toast"; d.textContent = t; d.style.cssText = "position:fixed;left:50%;bottom:56px;transform:translateX(-50%);z-index:2147483000;background:#101c52;border:1px solid #5aa8ff;color:#fff;padding:6px 14px;border-radius:10px;font-size:13px;pointer-events:none";
    doc.body.appendChild(d); setTimeout(() => d.remove(), 3500);
  }
  msMenu(host, x, y, items) {
    const doc = host.ownerDocument, win = doc.defaultView, old = doc.getElementById("ppm-menu"); if (old) old.remove(); this._mnDoc = doc;
    const m = doc.createElement("div"); m.id = "ppm-menu"; m.className = "menu";
    m.style.cssText = "position:fixed;left:0;top:0;max-width:260px;max-height:calc(100vh - 8px);overflow-y:auto;z-index:" + (((this._ms && this._ms.z) || 99999) + 5);
    for (const it of items) {
      if (!it) continue;
      if (typeof it === "string") { const d = doc.createElement("div"); d.textContent = it; d.style.cssText = "padding:4px 10px;font-size:11px;opacity:.7"; m.appendChild(d); continue; }
      const b = doc.createElement("button"); b.textContent = it[0]; if (it[2]) b.style.color = it[2];
      b.onclick = e => { e.stopPropagation(); m.remove(); try { it[1](); } catch (er) { this.msDo(Promise.reject(er)); } };
      m.appendChild(b);
    }
    host.appendChild(m);
    { const r = m.getBoundingClientRect(); m.style.left = Math.max(4, Math.min(x, win.innerWidth - r.width - 4)) + "px"; m.style.top = Math.max(4, Math.min(y, win.innerHeight - r.height - 4)) + "px"; }
    const out = e => { if (!m.contains(e.target)) { m.remove(); doc.removeEventListener("mousedown", out, true); } };
    setTimeout(() => doc.addEventListener("mousedown", out, true), 0);
    return m;
  }
  // adds [label, fn, color] buttons to an open menu (before "ref" when given)
  msAddBtns(m, items, ref) {
    for (const it of items) { if (!it) continue; const b = m.ownerDocument.createElement("button"); b.textContent = it[0]; if (it[2]) b.style.color = it[2]; b.addEventListener("click", () => { try { it[1](); } catch (er) { this.msDo(Promise.reject(er)); } }); m.insertBefore(b, ref || null); }
  }
  // input box (Electron has no window.prompt); calls ok(text)
  msAsk(host, label, val, ok) {
    const doc = host.ownerDocument, old = doc.getElementById("ppm-ask"); if (old) old.remove();
    const d = doc.createElement("div"); d.id = "ppm-ask"; d.style.cssText = "position:fixed;left:50%;top:40%;transform:translate(-50%,-50%);z-index:" + (((this._ms && this._ms.z) || 99999) + 9) + ";background:#101c52;border:1px solid #5aa8ff;border-radius:10px;padding:10px;color:#fff;box-shadow:0 8px 24px #000a;min-width:240px";
    const t = doc.createElement("div"); t.textContent = label; t.style.marginBottom = "6px";
    const i = doc.createElement("input"); i.value = val || ""; i.style.cssText = "width:100%;box-sizing:border-box;background:#06103a;color:#fff;border:1px solid #3b6cff;border-radius:6px;padding:5px";
    const bar = doc.createElement("div"); bar.style.cssText = "display:flex;justify-content:flex-end;gap:6px;margin-top:8px";
    const done = yes => { d.remove(); if (yes) ok(i.value.trim()); };
    for (const [s, y] of [["OK", true], ["Cancel", false]]) { const b = doc.createElement("button"); b.textContent = s; b.style.cssText = "background:#1b2f7a;color:#fff;border:1px solid #5aa8ff;border-radius:6px;padding:4px 14px;cursor:pointer"; b.onclick = () => done(y); bar.appendChild(b); }
    i.onkeydown = e => { e.stopPropagation(); if (e.key === "Enter") done(true); else if (e.key === "Escape") done(false); };
    d.append(t, i, bar); host.appendChild(d); i.focus(); i.select();
  }
  msTopPos(gid, uid) {
    let p = 0; try { const W = this.api.Webpack, GR = W.getStore("GuildRoleStore"); for (const r of (W.getStore("GuildMemberStore").getMember(gid, uid) || {}).roles || []) { const o = GR.getRole(gid, r); if (o && o.position > p) p = o.position; } } catch (x) {} return p;
  }
  msTextChans(gid) { try { return ((this.api.Webpack.getStore("GuildChannelStore").getChannels(gid) || {}).SELECTABLE || []).map(x => x && x.channel).filter(c => c && (c.type === 0 || c.type === 5)); } catch (x) { return []; } }
  msInvite(cid) { this.msDo(this.msApi("post", "/channels/" + cid + "/invites", { max_age: 86400, max_uses: 0 })).then(r => { const c = r && r.body && r.body.code; if (c) { this.msCopy("https://discord.gg/" + c); this.msNote("Invite link copied (1 day)"); } }); }
  msMarkRead(cids) {
    const W = this.api.Webpack, RS = W.getStore("ReadStateStore"), CS = W.getStore("ChannelStore");
    const list = cids.map(c => { let m = null; try { m = RS.lastMessageId(c) || (CS.getChannel(c) || {}).lastMessageId; } catch (x) {} return m ? { channel_id: c, message_id: m, read_state_type: 0 } : null; }).filter(Boolean);
    for (let i = 0; i < list.length; i += 100) this.msDo(this.msApi("post", "/read-states/ack-bulk", { read_states: list.slice(i, i + 100) }));
  }

  // extra member actions, placed above "Open in Discord"
  msMoreX(m, f, C, btn) {
    try {
      const W = this.api.Webpack, me = this.msS().user.getCurrentUser().id, gid = C.gid, host = btn.closest("#ppm") || C.root, win = btn.ownerDocument.defaultView, it = [];
      const b = btn.getBoundingClientRect(), RL = W.getStore("RelationshipStore"), rel = "/users/@me/relationships/" + f.id;
      if (gid) {
        const G = W.getStore("GuildStore").getGuild(gid), P = this.msPerms(gid, C.cid), mem = W.getStore("GuildMemberStore").getMember(gid, f.id), top = this.msTopPos(gid, me), owner = G.ownerId === me;
        const above = owner || (G.ownerId !== f.id && top > this.msTopPos(gid, f.id)), self = f.id === me;
        if (mem && (self ? P & (67108864n | 134217728n) : (P & 134217728n) && above)) it.push(["Change nickname", () => this.msAsk(host, "Nickname (empty = reset)", mem.nick || "", v => this.msDo(this.msApi("patch", "/guilds/" + gid + "/members/" + (self ? "@me" : f.id), { nick: v }), "Nickname changed"))]);
        if (mem && P & 268435456n) it.push(["Roles ▸", () => {
          const GR = W.getStore("GuildRoleStore"), has = new Set(mem.roles || []);
          let all = []; try { const s = GR.getSortedRoles ? GR.getSortedRoles(gid) : Object.values(GR.getRolesSnapshot ? GR.getRolesSnapshot(gid) : GR.getRoles(gid)); all = [...s].sort((a, b) => b.position - a.position); } catch (x) {}
          const rows = all.filter(r => r.id !== gid && !r.managed && (owner || r.position < top)).map(r => [(has.has(r.id) ? "✓ " : "+ ") + r.name, () => this.msDo(this.msApi(has.has(r.id) ? "del" : "put", "/guilds/" + gid + "/members/" + f.id + "/roles/" + r.id), (has.has(r.id) ? "Role removed: " : "Role added: ") + r.name), r.colorString || ""]);
          setTimeout(() => this.msMenu(host, b.left, b.bottom + 4, rows.length ? rows : ["No roles you can manage"]), 0);
        }]);
        const vs = W.getStore("VoiceStateStore").getVoiceState(gid, f.id);
        if (vs && vs.channelId && f.id !== me && P & 16777216n) it.push(["Disconnect from voice", () => this.msDo(this.msApi("patch", "/guilds/" + gid + "/members/" + f.id, { channel_id: null }), "Disconnected")]);
        if (P & 1n && C.cid) it.push(["Invite to server (copy link)", () => this.msInvite(C.cid)]);
      }
      if (f.id !== me && RL) {
        if (RL.isFriend(f.id)) it.push(["Remove friend", () => { if (win.confirm("Remove " + f.name + " from friends?")) this.msDo(this.msApi("del", rel), "Friend removed"); }]);
        else if (!RL.isBlocked(f.id)) it.push(["Add friend", () => this.msDo(this.msApi("put", rel, {}), "Friend request sent")]);
        if (RL.isBlocked(f.id)) it.push(["Unblock", () => this.msDo(this.msApi("del", rel), "Unblocked")]);
        else it.push(["Block", () => { if (win.confirm("Block " + f.name + "?")) this.msDo(this.msApi("put", rel, { type: 2 }), "Blocked"); }, "#ff6b6b"]);
      }
      this.msAddBtns(m, it, m.querySelector('[data-i="dm"]'));
    } catch (x) {}
  }

  // extra message actions, placed above "Copy message ID"
  msMsgX(m, msg, C, my, me, mine, row, x, y) {
    try {
      const W = this.api.Webpack, gid = C.gid, cid = C.cid, mid = msg.id, doc = row.ownerDocument, win = doc.defaultView, host = row.closest("#ppm") || C.root, base = "/channels/" + cid + "/messages/" + mid;
      const sel = String(win.getSelection ? win.getSelection() : "").trim(), url = (String(msg.content || "").match(/https?:\/\/[^\s<>]+/) || [])[0], att = [...(msg.attachments || [])];
      const ch = W.getStore("ChannelStore").getChannel(cid), it = [];
      if (sel) it.push(["Copy selected text", () => this.msCopy(sel)]);
      if (gid && ch && (ch.type === 0 || ch.type === 5) && my & 34359738368n) it.push(["Create thread", () => this.msAsk(host, "Thread name", String(msg.content || "thread").slice(0, 40), v => v && this.msDo(this.msApi("post", base + "/threads", { name: v, auto_archive_duration: 1440 }), "Thread created"))]);
      it.push(["Mark unread", () => this.msDo(this.msApi("post", "/channels/" + cid + "/messages/" + (BigInt(mid) - 1n) + "/ack", { manual: true, mention_count: 0 }), "Marked unread")]);
      if (msg.content) it.push(["Speak message", () => { win.speechSynthesis.cancel(); win.speechSynthesis.speak(new win.SpeechSynthesisUtterance(msg.content)); }]);
      if (url) it.push(["Open link", () => window.open(url, "_blank")], ["Copy link", () => this.msCopy(url)]);
      att.forEach((a, n) => { const s = att.length > 1 ? " " + (n + 1) : ""; it.push(["Open attachment" + s, () => window.open(a.url, "_blank")], ["Copy attachment link" + s, () => this.msCopy(a.url)]); });
      if ((msg.embeds || []).length && (mine || my & 8192n)) it.push(["Remove embeds", () => this.msDo(this.msApi("patch", base, { flags: (msg.flags || 0) | 4 }), "Embeds removed").then(() => C.repaint())]);
      if ((msg.reactions || []).length && my & 8192n) it.push(["Remove all reactions", () => { if (win.confirm("Remove all reactions?")) this.msDo(this.msApi("del", base + "/reactions"), "Reactions removed").then(() => C.repaint()); }, "#ff6b6b"]);
      it.push(["Open in Discord", () => this.msGoto("/channels/" + (gid || "@me") + "/" + cid + "/" + mid)]);
      this.msAddBtns(m, it, m.querySelector('[data-i="cm"]'));
    } catch (er) {}
  }

  // right-click on a reaction chip
  msRxMenu(e, chip, C) {
    const row = chip.closest("[data-id]"), mid = row.dataset.id, key = chip.dataset.e, mine = chip.classList.contains("me"), win = chip.ownerDocument.defaultView, host = chip.closest("#ppm") || C.root;
    const url = "/channels/" + C.cid + "/messages/" + mid + "/reactions", enc = encodeURIComponent(key), x = e.clientX, y = e.clientY, my = C.gid ? this.msPerms(C.gid, C.cid) : 2112n;
    const rp = p => p.then(() => setTimeout(() => C.repaint(), 400));
    this.msMenu(host, x, y, [
      [mine ? "Remove my reaction" : "React", () => this.msReact(mid, key, mine, C)],
      ["Who reacted ▸", () => this.msDo(this.msApi("get", url + "/" + enc + "?limit=50")).then(r => { if (r) this.msMenu(host, x, y, (r.body || []).map(u => [u.global_name || u.username, () => this.msProfOpen(u.id, C.gid)])); })],
      my & 8192n ? ["Remove this emoji", () => rp(this.msDo(this.msApi("del", url + "/" + enc))), "#ff6b6b"] : null,
      my & 8192n ? ["Remove all reactions", () => { if (win.confirm("Remove all reactions?")) rp(this.msDo(this.msApi("del", url))); }, "#ff6b6b"] : null
    ]);
  }

  // right-click on a channel row
  msChMenu(e, el, C) {
    const W = this.api.Webpack, gid = el.dataset.g, cid = el.dataset.c, ch = W.getStore("ChannelStore").getChannel(cid); if (!ch) return;
    const win = el.ownerDocument.defaultView, host = el.closest("#ppm") || C.root, P = this.msPerms(gid, cid), manage = P & 16n, US = W.getStore("UserGuildSettingsStore"), muted = !!(US && US.isChannelMuted(gid, cid)), path = "/channels/" + cid;
    const edit = (label, val, make) => () => this.msAsk(host, label, val, v => this.msDo(this.msApi("patch", path, make(v)), "Channel updated"));
    this.msMenu(host, e.clientX, e.clientY, [
      "# " + ch.name,
      ["Mark as read", () => this.msMarkRead([cid])],
      P & 1n ? ["Invite (copy link)", () => this.msInvite(cid)] : null,
      ["Copy channel link", () => this.msCopy("https://discord.com/channels/" + gid + "/" + cid)],
      [muted ? "Unmute channel" : "Mute channel", () => this.msDo(this.msApi("patch", "/users/@me/guilds/" + gid + "/settings", { channel_overrides: { [cid]: { muted: !muted } } }), muted ? "Unmuted" : "Muted")],
      manage ? ["Edit name", edit("Channel name", ch.name, v => ({ name: v }))] : null,
      manage ? ["Edit topic", edit("Channel topic", ch.topic || "", v => ({ topic: v }))] : null,
      manage ? ["Slowmode (seconds)", edit("Slowmode seconds (0 = off)", String(ch.rateLimitPerUser || 0), v => ({ rate_limit_per_user: Math.max(0, Math.min(21600, parseInt(v, 10) || 0)) }))] : null,
      manage ? ["Clone channel", () => this.msDo(this.msApi("post", "/guilds/" + gid + "/channels", { name: ch.name, type: ch.type, topic: ch.topic || "", parent_id: ch.parent_id, nsfw: !!ch.nsfw, rate_limit_per_user: ch.rateLimitPerUser || 0, permission_overwrites: Object.values(ch.permissionOverwrites || {}).map(o => ({ id: o.id, type: o.type, allow: String(o.allow), deny: String(o.deny) })) }), "Channel cloned")] : null,
      manage ? ["Delete channel", () => { if (win.confirm("Delete #" + ch.name + "? This cannot be undone.")) this.msDo(this.msApi("del", path), "Channel deleted"); }, "#ff4d4d"] : null,
      ["Open in Discord", () => this.msGoto("/channels/" + gid + "/" + cid)],
      ["Copy channel ID", () => this.msCopy(cid)]
    ]);
  }

  // right-click on a server row
  msSrvMenu(e, el, C) {
    const W = this.api.Webpack, gid = el.dataset.g, G = W.getStore("GuildStore").getGuild(gid); if (!G) return;
    const win = el.ownerDocument.defaultView, host = el.closest("#ppm") || C.root, me = this.msS().user.getCurrentUser().id, P = this.msPerms(gid), US = W.getStore("UserGuildSettingsStore"), muted = !!(US && US.isMuted(gid));
    const cs = this.msTextChans(gid), inv = cs.find(c => c.id === C.cid) || cs[0], mem = W.getStore("GuildMemberStore").getMember(gid, me);
    this.msMenu(host, e.clientX, e.clientY, [
      G.name,
      ["Mark as read", () => this.msMarkRead(cs.map(c => c.id))],
      inv && this.msPerms(gid, inv.id) & 1n ? ["Invite (copy link)", () => this.msInvite(inv.id)] : null,
      [muted ? "Unmute server" : "Mute server", () => this.msDo(this.msApi("patch", "/users/@me/guilds/" + gid + "/settings", { muted: !muted }), muted ? "Unmuted" : "Muted")],
      P & (67108864n | 134217728n) ? ["Change my nickname", () => this.msAsk(host, "Nickname (empty = reset)", (mem && mem.nick) || "", v => this.msDo(this.msApi("patch", "/guilds/" + gid + "/members/@me", { nick: v }), "Nickname changed"))] : null,
      P & 16n ? ["Create text channel", () => this.msAsk(host, "New channel name", "", v => v && this.msDo(this.msApi("post", "/guilds/" + gid + "/channels", { name: v, type: 0 }), "Channel created"))] : null,
      [P & 32n ? "Open in Discord (server settings)" : "Open in Discord", () => this.msGoto("/channels/" + gid + (inv ? "/" + inv.id : ""))],
      ["Copy server ID", () => this.msCopy(gid)],
      G.ownerId !== me ? ["Leave server", () => { if (win.confirm("Leave " + G.name + "?")) this.msDo(this.msApi("del", "/users/@me/guilds/" + gid, { lurking: false }), "Left " + G.name); }, "#ff4d4d"] : null
    ]);
  }

  msPopCss() {
    return `#ppm.pop{position:fixed;inset:0;background:radial-gradient(120% 60% at 0% 100%,rgba(112,64,235,.45),transparent 62%),linear-gradient(180deg,#0b1340,#090e30)}
#ppm.pop .win{position:absolute !important;inset:0 !important;left:0 !important;top:0 !important;width:auto !important;height:auto !important;min-width:0 !important;transform:none !important;opacity:1 !important;pointer-events:auto !important;resize:none !important;border-radius:0 !important}
#ppm.pop .tb{-webkit-app-region:drag;cursor:default}
#ppm.pop .wc{-webkit-app-region:no-drag}
#ppm:not(.pop) .wc .pin{display:none}
#ppm .wc .pin svg{transition:transform .25s,filter .25s;transform-origin:50% 60%}
#ppm .wc .pin svg .pb{fill:#fff;stroke:none}
#ppm .wc .pin svg .pn{stroke:#fff;stroke-width:1;fill:none;stroke-linecap:round}
#ppm .wc .pin.on svg{transform:rotate(35deg);filter:drop-shadow(0 0 3px #ff2b2b)}
#ppm .wc .pin.on svg .pb{fill:#ff2b2b}`;
  }



  // ---- Shared chat engine (ported from 1.50.174, used by Chat Rooms / Messenger) ----
  msBuild(noFw) {
    const root = document.createElement("div"); root.id = "ppm";
    const L = '<img class="logo" src="' + this.fwLogoUri() + '" draggable="false">';
    const WC = '<div class="wc"><button data-a="pin" class="pin' + (this.settings.fwTop !== false ? ' on' : '') + '" title="Keep on top"><svg viewBox="0 0 12 12"><path class="pn" d="M6 7.6v4"/><ellipse class="pb" cx="6" cy="2.1" rx="2.7" ry="1.5"/><path class="pb" d="M4.5 3.3h3l.6 3H3.9z"/><rect class="pb" x="2.8" y="6" width="6.4" height="1.4" rx=".7"/></svg></button><button data-a="min" title="Minimize"><svg viewBox="0 0 12 12"><path d="M2 9h8"/></svg></button><button data-a="max" title="Maximize"><svg viewBox="0 0 12 12"><rect x="2" y="2" width="8" height="8"/></svg></button><button class="x" data-a="close" title="Close"><svg viewBox="0 0 12 12"><path d="M2 2l8 8M10 2l-8 8"/></svg></button></div>';
    const IP = '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.500-6s6.500 2 6.500 6M19 8v6M16 11h6"/></svg>';
    root.innerHTML = this.msSprite() + '<style>' + this.msCss() + '</style>' +
`<div class="win hide" data-r="fw"><div class="tb">${L}<b>Pluginium Messenger</b>${WC}</div>
<div class="prof"><div class="av" data-r="myAv"><img data-r="myImg" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:inherit;display:block"></div><div><h2 data-r="myName"></h2><button class="sel" data-r="mySt" title="Change status"><svg class="st" data-r="myStI"><use href="#ppm-s-on"/></svg><span data-r="myStT">Online</span> ▾</button><div class="pm" data-r="myPm"></div></div></div>
<div class="tools"><button class="ib" data-r="sbtn" title="Search friends"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.500"/><path d="M16 16l5 5"/></svg></button><label class="search hidden" data-r="sbox" style="flex:1;margin:0 4px;height:30px"><input data-r="q" placeholder="Search Friends..."></label><div style="flex:1" data-r="sgap"></div><button class="ib" data-r="addf" title="Add friend (opens Discord friends)">${IP}</button><button class="ib" data-r="games" title="Show only friends who are playing"><svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M8 10v5M5.500 12.500h5M15.500 11.500h.01M18 14h.01"/></svg></button><button class="ib" data-r="set" title="Pluginium settings"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg></button></div>
<div class="mbody"><div class="mnav" style="display:none"><button data-t="fr" class="on" title="Friends"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6"/><circle cx="17" cy="9" r="2.500"/><path d="M17 14c2.500 0 4.500 1.500 4.500 4.500"/></svg></button><button data-t="sv" title="Servers"><svg viewBox="0 0 24 24"><rect x="3" y="3.500" width="18" height="5" rx="1.500"/><rect x="3" y="9.500" width="18" height="5" rx="1.500"/><rect x="3" y="15.500" width="18" height="5" rx="1.500"/><path d="M6.500 6h.01M6.500 12h.01M6.500 18h.01"/></svg></button></div><div class="list" data-r="list"></div></div>
<div class="sb"><svg class="st" style="width:20px;height:20px"><use href="#ppm-s-on"/></svg><span data-r="cnt"></span></div></div>
<div class="win hide" data-r="cw" style="min-width:360px"><div class="tb">${L}<b data-r="ctitle"></b>${WC}</div>
<div class="ch-h"><div class="av" data-r="cav" style="width:50px;height:50px;border-radius:12px"></div><div class="sp"><b style="font-size:18px;display:flex;gap:6px;align-items:center"><svg class="st" data-r="cst"><use href="#ppm-s-on"/></svg><span data-r="cname"></span></b><small data-r="cstt"></small></div>
<button class="ib" data-r="vid" title="Video call (opens the chat in Discord)"><svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="3"/><path d="M15 10l6-3v10l-6-3"/></svg></button>
<button class="ib" data-r="vc" title="Voice call (opens the chat in Discord)"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg></button>
<button class="ib" data-r="mng" title="Manage friend">${IP}</button></div>
<div class="rh" data-r="rh"><div class="av" data-r="ricon"></div><div class="ri"><b><svg class="rhi" viewBox="0 0 24 24"><path d="M4 5h16v11H9l-5 4z"/></svg><span data-r="rname"></span><select data-r="rch" title="Choose the room channel"></select></b><small data-r="rdesc"></small></div><div class="rcnt" data-r="rcnt"></div></div>

<div class="rbody"><div class="msgs" data-r="msgs"></div><div class="rinfo" data-r="rinfo"></div><div class="rmem" data-r="rmem"></div></div><div class="typing" data-r="typ"></div>
<div class="comp"><div class="box"><button class="ib" data-r="emo" title="Emoji">😊</button><input data-r="inp" placeholder="Type a message..." autocomplete="off"><div class="rtb" data-r="rtb"><button data-ra="invite" title="Invite: copy an invite link to this room"><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-4 3-6 6.5-6s6.5 2 6.5 6M19 8v6M16 11h6"/></svg></button><button data-ra="video" title="Video: join the server's voice channel and open it in Discord"><svg viewBox="0 0 24 24"><rect x="2" y="6" width="13" height="12" rx="3"/><path d="M15 10l6-3v10l-6-3"/></svg></button><button data-ra="voice" title="Voice: join the server's voice channel"><svg viewBox="0 0 24 24"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg></button><button data-ra="act" title="Activities: open the voice channel in Discord to start one"><svg viewBox="0 0 24 24"><rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M8 10v5M5.5 12.5h5M15.5 11.5h.01M18 14h.01"/></svg></button><button data-ra="info" title="Room info"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/></svg></button><button data-ra="leave" class="lv" title="Leave the room (closes this window)"><svg viewBox="0 0 24 24"><path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/></svg></button></div><button class="send tx" data-r="sendb" title="Send">Send</button></div>
<div class="acts"><div class="pick" data-r="pick"></div>
<button class="ib" data-r="img" title="Send an image"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.500"/><path d="M4 18l5-5 4 4 3-3 4 4"/></svg></button>
<button class="ib" data-r="file" title="Attach a file"><svg viewBox="0 0 24 24"><path d="M20 11l-8 8a5 5 0 01-7-7l8-8a3.500 3.500 0 015 5l-8 8a2 2 0 01-3-3l7-7"/></svg></button>
<button class="ib" data-r="gif" title="Send a GIF (paste its link)"><span class="gif">GIF</span></button>
<button class="ib" data-r="stk" title="Stickers"><svg viewBox="0 0 24 24"><path d="M4 4h16v10l-6 6H4z"/><path d="M14 20v-6h6"/></svg></button>
<span class="fmt"><button class="ib" data-fmt="**" title="Bold"><b>B</b></button><button class="ib" data-fmt="*" title="Italic"><i>I</i></button><button class="ib" data-fmt="__" title="Underline"><u>U</u></button><button class="ib" data-r="colb" title="Text color"><span class="cdot" data-r="cdot"></span></button><div class="cpal" data-r="cpal"></div></span>
<input type="file" data-r="fin" class="hidden" multiple></div></div></div>`;
    const q = s => root.querySelector('[data-r="' + s + '"]');
    const R = this._ms = { root, fw: q("fw"), cw: q("cw"), list: q("list"), q: q("q"), cnt: q("cnt"), msgs: q("msgs"), typ: q("typ"), inp: q("inp"), pick: q("pick"), col: {}, cur: null, cid: null, sig: "", csig: "", z: 100002, pm: "e" };
    for (const k of ["myAv", "myImg", "myName", "mySt", "myStI", "myStT", "myPm", "cav", "cname", "cstt", "cst", "ctitle", "fin"]) R[k] = q(k);
    // window positions
    const sv = this.store.load("msPos") || {}, vw = innerWidth, vh = innerHeight;
    const place = (w, k, def) => {
      const p = sv[k] || def;
      w.style.width = Math.min(p[2], vw - 20) + "px"; w.style.height = Math.min(p[3], vh - 20) + "px";
      w.style.left = Math.max(0, Math.min(p[0], vw - 120)) + "px"; w.style.top = Math.max(0, Math.min(p[1], vh - 60)) + "px";
    };
    place(R.fw, "fw", [24, 20, 400, Math.min(640, vh - 60)]); place(R.cw, "cw", [450, 60, Math.min(560, Math.max(380, vw - 480)), Math.min(560, vh - 90)]);
    for (const w of [R.fw, R.cw]) this.msWin && this.msWin(w);
    // friends list
    R.q.addEventListener("input", () => {
      this.msRenderList && this.msRenderList(true);
      // inside a server: ask Discord for members with this name too
      clearTimeout(R.qT); const v = R.q.value.trim();
      if (R.tab === "sv" && R.gid && v) R.qT = setTimeout(() => this.msLoadMembers(R.gid, v), 400);
    });
    // left strip: Friends / Servers (same list area)
    R.tab = "fr"; R.gid = null;
    const nav = R.fw.querySelector(".mnav");
    nav.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.t === "sv") { this.msRoomsOpen(); return; }
      R.tab = b.dataset.t; R.gid = null; R.q.value = "";
      nav.querySelectorAll("button").forEach(x => x.classList.toggle("on", x === b));
      this.msRenderList && this.msRenderList(true);
    });
    R.list.addEventListener("click", e => {
      if (e.target.closest(".back")) { R.gid = null; R.q.value = ""; return this.msRenderList && this.msRenderList(true); }
      const g = e.target.closest(".grp"); if (g) { R.col[g.dataset.g] = !R.col[g.dataset.g]; return this.msRenderList && this.msRenderList(true); }
      const sv = e.target.closest(".svr"); if (sv) return this.msRoom && this.msRoom(sv.dataset.g);
      const r = e.target.closest(".fr"); if (!r) return;
      const f = this.msFind(r.dataset.id); if (!f) return;
      const a = e.target.closest("button"), act = a ? a.dataset.a : "chat";
      if (!a) return;
      if (act === "call") this.frOpenDm(f.id); else if (act === "more") this.msMore(a, f); else this.msChat && this.msChat(f);
    });
    R.list.addEventListener("dblclick", e => {
      if (e.target.closest("button")) return;
      const r = e.target.closest(".fr"); if (!r) return;
      const f = this.msFind(r.dataset.id); if (f) this.msChat && this.msChat(f);
    });
    R.myImg.onerror = () => { if (!R.myImg.dataset.fb) { R.myImg.dataset.fb = "1"; R.myImg.src = "https://cdn.discordapp.com/embed/avatars/0.png"; } };
    const stMenu = e => { e.stopPropagation(); this.msStatusMenu && this.msStatusMenu(e.currentTarget); };
    R.mySt.addEventListener("click", stMenu); R.myName.addEventListener("click", () => this.msEditCustom && this.msEditCustom());
    R.sbox = q("sbox"); R.games = false; const sgap = q("sgap");
    q("sbtn").addEventListener("click", () => { const h = R.sbox.classList.toggle("hidden"); sgap.style.display = h ? "" : "none"; if (h) { R.q.value = ""; this.msRenderList && this.msRenderList(true); } else R.q.focus(); });
    R.q.addEventListener("keydown", e => { if (e.key === "Escape") { R.q.value = ""; R.sbox.classList.add("hidden"); sgap.style.display = ""; this.msRenderList && this.msRenderList(true); } });
    q("games").addEventListener("click", e => { R.games = !R.games; e.currentTarget.classList.toggle("on", R.games); this.msRenderList && this.msRenderList(true); });
    q("gif").addEventListener("click", () => {
      if (R.pick.classList.contains("open") && R.pm === "g") return R.pick.classList.remove("open");
      R.pm = "g"; R.pick.dataset.m = "g"; R.pick.innerHTML = '<input class="gifin" placeholder="Paste a GIF link, press Enter">'; R.pick.classList.add("open");
      const i = R.pick.firstChild; i.focus();
      i.addEventListener("keydown", e => { e.stopPropagation(); if (e.key !== "Enter") return; const v = i.value.trim(); if (/^https?:\/\//i.test(v)) { this.msSend(v); R.pick.classList.remove("open"); } else this.msNote("Paste a link that starts with https://"); });
    });
    q("set").addEventListener("click", () => { try { this.openDialog(); } catch (e) {} });
    q("addf").addEventListener("click", () => { try { this.api.Webpack.getByKeys("transitionTo").transitionTo("/channels/@me"); } catch (e) {} });
    q("vid").addEventListener("click", () => R.cur && this.frOpenDm(R.cur.id));
    q("vc").addEventListener("click", () => R.cur && this.frOpenDm(R.cur.id));
    q("mng").addEventListener("click", e => R.cur && this.msMore(e.currentTarget, R.cur));
    // composer
    q("sendb").addEventListener("click", () => this.msSend());
    R.inp.addEventListener("keydown", e => {
      const P = R.mnp; if (!P || !P.isConnected) return; const it = [...P.querySelectorAll("[data-id]")]; if (!it.length) return; const k = it.findIndex(x => x.classList.contains("on"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); e.stopImmediatePropagation(); const n = (k + (e.key === "ArrowDown" ? 1 : -1) + it.length) % it.length; it.forEach((x, j) => x.classList.toggle("on", j === n)); }
      else if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); e.stopImmediatePropagation(); (it[k] || it[0]).dispatchEvent(new (R.inp.ownerDocument.defaultView.MouseEvent)("mousedown", { bubbles: true, cancelable: true })); }
      else if (e.key === "Escape") { e.stopImmediatePropagation(); P.remove(); }
    });
    R.inp.addEventListener("input", () => this.msMention && this.msMention());
    R.inp.addEventListener("blur", () => setTimeout(() => R.mnp && R.mnp.remove(), 150));
    R.inp.addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); this.msSend(); } else if (e.key === "Escape" && (R.edit || R.reply)) { if (R.edit) R.inp.value = ""; R.edit = R.reply = null; this.msBar && this.msBar(); } e.stopPropagation(); });
    // the other person sees "typing..." while I write here (sent at most every 8 s, like Discord)
    R.inp.addEventListener("input", () => {
      if (!R.cid || !R.inp.value.trim() || Date.now() - (R.tySent || 0) < 8000) return;
      R.tySent = Date.now();
      try { const T = this.api.Webpack.getByKeys("startTyping", "stopTyping"); if (T) T.startTyping(R.cid); } catch (e) {}
    });
    this._msTy = setInterval(() => this.msTyping && this.msTyping(), 700);
    R.inp.addEventListener("keyup", e => e.stopPropagation());
    R.q.addEventListener("keydown", e => e.stopPropagation());
    const E = "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 🤨 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 🤤 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠 🤬 😈 👿 💀 💩 🤡 👻 👽 🤖 👍 👎 👌 ✌ 🤞 🤟 🤘 👋 👏 🙌 🤝 🙏 💪 👀 ❤ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💕 💯 🔥 ✨ ⭐ 🌹 🎉 🎁 🎂 🎮 ⚽ ☕ 🍕".split(" "), S =["😻", "🐱", "🦊", "🐼", "🤖", "👾", "🚀", "💎", "🌈", "🥷", "⚡", "🍕"];
    const pk = m => { if (R.pick.classList.contains("open") && R.pm === m) return R.pick.classList.remove("open"); R.pm = m; R.pick.dataset.m = m; R.pick.innerHTML = (m === "e" ? E : S).map(x => "<button>" + x + "</button>").join(""); R.pick.classList.add("open"); };
    q("emo").addEventListener("click", () => pk("e")); q("stk").addEventListener("click", () => pk("s"));
    R.pick.addEventListener("click", e => {
      if (e.target.tagName !== "BUTTON") return;
      if (R.pm === "e") { R.inp.value += e.target.textContent; R.inp.focus(); } else this.msSend(e.target.textContent);
      R.pick.classList.remove("open");
    });
    q("img").addEventListener("click", () => { R.fin.accept = "image/*"; R.fin.click(); });
    q("file").addEventListener("click", () => { R.fin.accept = ""; R.fin.click(); });
    R.fin.addEventListener("change", () => {
      try { for (const f of R.fin.files) this.mcUpload(R.cid, f); setTimeout(() => this.msPaint(), 1500); } catch (e) { this.msNote("Could not send the file"); }
      R.fin.value = "";
    });
    // ---- chat room controls ----
    for (const k of ["rh", "ricon", "rname", "rch", "rdesc", "rcnt", "rtb", "rmem", "rinfo", "cpal", "cdot"]) R[k] = q(k);
    R.rch.addEventListener("change", () => R.room && this.msRoom && this.msRoom(R.room.gid, R.rch.value));
    R.rtb.addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.msRoomAction(b.dataset.ra); }); if (R.rh) { const t2 = R.rh.ownerDocument.createElement("div"); t2.className = "rtb rtb2"; const ac = R.rtb.querySelector('[data-ra="act"]'); if (ac) ac.remove(); const t3 = R.rh.ownerDocument.createElement("div"); t3.className = "rtb rtb2 rtb3"; for (const k of ["invite", "info"]) { const b = R.rtb.querySelector('[data-ra="' + k + '"]'); if (b) t3.appendChild(b); } const sl = R.rh.querySelector("select"); if (sl) sl.after(t3); else R.rh.appendChild(t3); t3.addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.msRoomAction(b.dataset.ra); }); for (const k of ["leave"]) { const b = R.rtb.querySelector('[data-ra="' + k + '"]'); if (b) t2.appendChild(b); } R.rh.appendChild(t2); t2.addEventListener("click", e => { const b = e.target.closest("button"); if (b) this.msRoomAction(b.dataset.ra); }); }
    R.cw.querySelectorAll("[data-fmt]").forEach(b => b.addEventListener("click", () => {
      const m = b.dataset.fmt, i = R.inp, s = i.selectionStart, en = i.selectionEnd, v = i.value;
      i.value = v.slice(0, s) + m + v.slice(s, en) + m + v.slice(en); i.focus(); i.setSelectionRange(s + m.length, en + m.length);
    }));
    R.cpal.innerHTML = [["", "#ffffff"], ["31", "#f0524f"], ["32", "#8fc23f"], ["33", "#e3b341"], ["34", "#4f9ef0"], ["35", "#d670d6"], ["36", "#3fc7c7"]].map(c => '<button data-c="' + c[0] + '" style="background:' + c[1] + '" title="' + (c[0] ? "Text color" : "No color") + '"></button>').join("");
    q("colb").addEventListener("click", () => R.cpal.classList.toggle("open"));
    R.cpal.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; R.color = b.dataset.c; R.inp.style.color = R.color ? b.style.background : ""; R.cdot.style.background = R.color ? b.style.background : ""; R.cpal.classList.remove("open"); R.inp.focus(); });
    this._msT = setInterval(() => { const r = this._ms; if (!r) return; if (Date.now() - (this._msOpenAt || 0) > 4000 && !this.fwIsOpen(this.fwK().list) && (!r.noFw || !this.fwIsOpen(this.fwK().chat)) && !(r.inRooms && this.fwIsOpen(this.fwK().rooms))) { this.msClose(); return; } this.msRenderList && this.msRenderList(); this.msPaint(); this.msMe && this.msMe(); }, 1500);
    // live updates from Discord's own events (not throttled when minimized; not affected by power saving)
    try {
      const W = this.api.Webpack, d = W.getByKeys("subscribe", "unsubscribe", "dispatch") || W.getModule(m => m && m.dispatch && m.subscribe && m.unsubscribe, { searchExports: true });
      if (d && !this._msDisp) {
        let q = 0; const ev = ["MESSAGE_CREATE", "MESSAGE_UPDATE", "MESSAGE_DELETE", "PRESENCE_UPDATES", "TYPING_START", "GUILD_MEMBER_UPDATE", "GUILD_MEMBER_ADD"];
        const fn = (e) => { try { const mg = e && e.type === "MESSAGE_CREATE" && e.message; if (mg && !e.guildId && !mg.guild_id && mg.author && mg.author.id !== this.msS().user.getCurrentUser().id && this.settings.sndDm !== false) this.msDmSound(); } catch (er) {} try { const R = this._ms, u = e && e.type === "GUILD_MEMBER_ADD" && e.user; if (u && R && R.room && e.guildId === R.room.gid && Date.now() - (Date.parse(e.joinedAt || "") || 0) < 120000) { (R.rnew || (R.rnew = {}))[u.id] = 1; if (R.rseen) delete R.rseen[u.id]; } } catch (er) {} if (q) return; q = 1; Promise.resolve().then(() => { q = 0; if (!this._ms) return; try { this.msPaint(); this.msRenderList && this.msRenderList(); } catch (e) {} }); };
        ev.forEach(e => d.subscribe(e, fn)); this._msDisp = () => { ev.forEach(e => { try { d.unsubscribe(e, fn); } catch (er) {} }); this._msDisp = null; };
      }
    } catch (e) {}
    this.msMe && this.msMe(); this.msRenderList && this.msRenderList(true); this._msOpenAt = Date.now(); this._ms.noFw = !!noFw; if (!noFw) this.msPopOpen("fw"); this.msGlow();
  }



  msClose() {
    this._msMin = null; this.msSubClose();
    clearInterval(this._msT); this._msT = 0; clearInterval(this._msTy); this._msTy = 0;
    try { if (this._msDisp) this._msDisp(); } catch (er) {}
    try { this.fwClose(); } catch (er) {}
    try { this.msSave && this.msSave(); } catch (e) {}
    const m = document.getElementById("ppm-menu"); if (m) m.remove();
    if (this._ms) { this._ms.root.remove(); this._ms = null; }
    this.msGlow();
  }

  // the floating button glows while the Messenger is open
  msGo(path) {
    try {
      const W = this.api.Webpack, N = W.getByKeys("transitionTo");
      const fn = N && typeof N.transitionTo === "function" ? N.transitionTo.bind(N) : W.getModule(m => typeof m === "function" && String(m).includes("transitionTo - Transitioning to"), { searchExports: true });
      if (fn) fn(path);
    } catch (e) {}
  }

  msGuilds() {
    try {
      const W = this.api.Webpack, GS = W.getStore("GuildStore"), SG = W.getStore("SortedGuildStore");
      const all = GS.getGuilds() || {};
      let ids = []; try { ids = SG && typeof SG.getFlattenedGuildIds === "function" ? SG.getFlattenedGuildIds() : []; } catch (e) {}
      if (!ids || !ids.length) ids = Object.keys(all);
      return ids.map(id => all[id]).filter(Boolean).map(g => ({ id: g.id, name: String(g.name || g.id), av: g.icon ? "https://cdn.discordapp.com/icons/" + g.id + "/" + g.icon + ".png?size=64" : "" }));
    } catch (e) { return []; }
  }

  // big servers load only a few members: ask Discord for members by name start (a-z, 0-9; up to 100 each), or by the search text
  msLoadMembers(gid, query) {
    try {
      const RQ = this.api.Webpack.getByKeys("requestMembers", "requestMembersById"); if (!RQ) return;
      if (query) { RQ.requestMembers(gid, query, 100, true); return; }
      const L = this._msLoaded || (this._msLoaded = {}); if (L[gid] && Date.now() - L[gid] < 600000) return; L[gid] = Date.now();
      [..."abcdefghijklmnopqrstuvwxyz0123456789"].forEach((c, i) => setTimeout(() => { try { if (this._ms) RQ.requestMembers(gid, c, 100, true); } catch (e) {} }, i * 350));
    } catch (e) {}
  }



  msPaint(force) {
    const R = this._ms; if (R && R.room && this.msRoomPaint) return this.msRoomPaint(force);
    if (!R || !R.cid || !R.cur) return;
    const ms = this.mcMsgs(R.cid);
    const sig = R.cid + "|" + ms.map(m => m.id + ":" + String(m.content || "").length + ":" + (m.attachments || []).length + (m.editedTimestamp ? 1 : 0) + (m.reactions || []).map(x => (x.count || 0) + (x.me ? "m" : "")).join(".")).join(",");
    if (!force && sig === R.csig) return; R.csig = sig;
    const near = R.msgs.scrollHeight - R.msgs.scrollTop - R.msgs.clientHeight < 90, f = R.cur;
    const me = this.msS().user.getCurrentUser(), myBg = this.msBg(this.msAv(me)), frBg = this.msBg(f.av), today = new Date().toDateString();
    let h = "", day = "";
    if (!ms.length) h = '<div class="date">No messages yet. Say hello!</div>';
    for (const m of ms) {
      const d = new Date(+m.timestamp || Date.now()), dk = d.toDateString();
      if (dk !== day) { day = dk; h += '<div class="date">' + (dk === today ? "Today, " : "") + d.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }) + "</div>"; }
      const tm = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }), mine = m.author && me && m.author.id === me.id;
      let body = this.msEsc(m.content || "").replace(/\n/g, "<br>");
      for (const a of (m.attachments || [])) {
        const u = this.msEsc(a.proxy_url || a.url || "");
        body += (/^image\//.test(a.content_type || "") || /\.(png|jpe?g|gif|webp)(\?|$)/i.test(a.url || "")) ? '<img src="' + u + '" style="max-width:220px;max-height:200px;border-radius:10px;display:block;margin-top:4px">' : '<a href="' + this.msEsc(a.url || "") + '" target="_blank" rel="noopener" style="color:#9cc0ff;display:block">📎 ' + this.msEsc(a.filename || "file") + "</a>";
      }
      if (!body) body = "<i>(message)</i>";
      let rr = ""; for (const x of (m.reactions || [])) { const e = x.emoji || {}, k = e.id ? e.name + ":" + e.id : e.name; rr += '<span class="rr' + (x.me ? " me" : "") + '" data-e="' + this.msEsc(k) + '" title="' + this.msEsc(e.name) + '">' + (e.id ? '<img src="https://cdn.discordapp.com/emojis/' + e.id + "." + (e.animated ? "gif" : "webp") + '?size=32">' : this.msEsc(e.name)) + (x.count || x.count_details && x.count_details.normal || 1) + "</span>"; }
      if (rr) body += '<div class="rrs">' + rr + "</div>";
      h += mine ? '<div class="m me" data-id="' + m.id + '"><div class="av" style="' + myBg + '"></div><div class="bub">' + body + ' <span class="t">' + tm + "</span></div></div>"
        : '<div class="m" data-id="' + m.id + '"><div class="av" style="' + frBg + '"></div><div><span class="who">' + this.msEsc(f.name) + '</span><span class="t">' + tm + '</span><div class="bub" style="margin-top:3px">' + body + "</div></div></div>";
    }
    R.msgs.innerHTML = h; R.msgs.classList.toggle("nobub", this.settings.msBubOn === false); if (near || force) R.msgs.scrollTop = 1e9;
    const C = { gid: null, cid: R.cid, inp: R.inp, root: R.root, repaint: () => this.msPaint(true), reply: o => { R.edit = null; R.reply = o; this.msBar && this.msBar(); }, edit: o => { R.reply = null; R.edit = o; this.msBar && this.msBar(); } };
    R.msgs.oncontextmenu = e => { const r = e.target.closest(".m[data-id]"); if (!r || R.room) return; e.preventDefault(); e.stopPropagation(); this.msMsgMenu(e, r, C); };
    R.msgs.onclick = e => { const x = e.target.closest(".rr"); if (!x || R.room) return; this.msReact(x.closest(".m").dataset.id, x.dataset.e, x.classList.contains("me"), C); };
  }

  msShow(k) { if (k === "cw" && !(this._ms && this._ms.inRooms)) this.msPopOpen("cw"); }

  // minimize: both pop-outs minimize natively (windows stay alive); they come back when Discord is focused / shown, and follow Discord when it is minimized
  msRoomsClose() { try { const f = this._fwFns, k = this.fwK().rooms; if (f && f.close && this.fwIsOpen(k)) f.close(k); } catch (e) {} }
  msSubClose() { const f = this._fwFns, K = this.fwK(); for (const k of [K.dm, K.prof]) { try { if (k === K.dm && this._dmIrc && this.fwIsOpen(K.irc)) continue; if (f && f.close && this.fwIsOpen(k)) f.close(k); } catch (e) {} } }

  // title bar for the small pop-outs (DM / profile)
  msRoomsOpen() { const m = this.mod("rooms"); if (m && m.button && m.button.open) m.button.open(this); else BdApi.UI.showToast("Pluginium.ChatRooms is not enabled", { type: "warning" }); }
  msSend(txt) {
    const R = this._ms; if (!R) return;
    txt = (txt == null ? R.inp.value : txt).trim(); if (!txt) return;
    if (!R.cid) return this.msNote("The chat is not ready yet, try again in a moment");
    const W = this.api.Webpack, old = R.inp.value;
    // text color from the composer: sent as a colored ansi block (Discord shows it in color)
    if (R.color && !/^https?:\/\//i.test(txt) && txt.indexOf("```") < 0) txt = "```ansi\n\u001b[0;" + R.color + "m" + txt + "\n```";
    const fail = e => { const why = e && ((e.body && e.body.message) || e.message); this.msNote("Could not send the message" + (why ? ": " + String(why).slice(0, 80) : "")); R.inp.value = old || txt; };
    const done = () => { setTimeout(() => this.msPaint(), 300); setTimeout(() => this.msPaint(), 1200); };
    R.inp.value = "";
    // 1) Discord's own send action (the same one Discord's chat box uses); 2) fallback: the REST call
    const rest = () => {
      const Q = W.getByKeys("getAPIBaseURL", "post") || W.getModule(x => x && typeof x.post === "function" && typeof x.patch === "function" && typeof x.del === "function", { searchExports: true });
      if (!Q) throw new Error("send function not found");
      const nonce = String((BigInt(Date.now()) - 1420070400000n) << 22n);
      return Promise.resolve(Q.post({ url: "/channels/" + R.cid + "/messages", body: { content: txt, nonce, tts: false, flags: 0 } }));
    };
    const rep = R.reply; R.reply = null; const ed = R.edit; R.edit = null; this.msBar && this.msBar();
    try {
      const A = W.getByKeys("sendMessage", "editMessage", "deleteMessage") || W.getModule(x => x && typeof x.sendMessage === "function" && typeof x.editMessage === "function", { searchExports: true });
      if (ed && A) return void Promise.resolve(A.editMessage(R.cid, ed.id, { content: txt })).then(() => setTimeout(() => this.msRoomPaint && this.msRoomPaint(true), 400), fail);
      if (A) Promise.resolve(A.sendMessage(R.cid, { content: txt, tts: false, invalidEmojis: [], validNonShortcutEmojis: [] }, undefined, rep ? { messageReference: { channel_id: R.cid, message_id: rep.id } } : {})).then(done, e => { console.warn("[Pluginium] messenger send failed, trying REST", e); try { rest().then(done, fail); } catch (er) { fail(er); } });
      else rest().then(done, fail);
    } catch (e) { console.error("[Pluginium] messenger send failed", e); fail(e); }
  }


  // opens the friends window ("fw") or the chat window ("cw") as a separate window made by Discord's own pop-out system; the Messenger design is mounted into it
  msPopOpen(k) {
    try {
      const fns = this.fwPop(), React = this.fwReact(), K = this.fwK(), key = k === "fw" ? K.list : K.chat;
      if (!fns || !React) { this.msNote("Could not reach Discord's pop-out system"); return; }
      if (this.fwIsOpen(key)) return;
      const self = this, e = React.createElement;
      const Host = function PluginiumMessenger() {
        const ref = React.useRef(null);
        React.useEffect(() => {
          const el = ref.current, R = self._ms; if (!el || !R) return;
          const doc = el.ownerDocument, w = R[k], wrap = doc.createElement("div");
          wrap.id = "ppm"; wrap.className = "pop";
          wrap.innerHTML = self.msSprite() + "<style>" + self.msCss() + self.msPopCss() + "</style>";
          wrap.appendChild(w); w.classList.remove("hide"); el.appendChild(wrap);
          // html written before the window existed lost its inline styles (pictures, name colors): draw it again inside the window
          if (k === "cw") { R.rsig = ""; setTimeout(() => self.msPaint(true), 0); }
          return () => { try { wrap.remove(); } catch (er) {} };
        }, []);
        return e("div", { ref, style: { position: "fixed", inset: 0 } });
      };
      const sz = k === "fw" ? [332, 547] : (this._ms && this._ms.room ? [820, 620] : [488, 391]);
      fns.open(key, () => e(Host), { defaultWidth: sz[0], defaultHeight: sz[1], width: sz[0], height: sz[1], minWidth: 280, minHeight: 360 });
    for (const t of [500, 1500, 3000]) setTimeout(() => this.msColApply(), t);
      if (this.settings.fwTop !== false) for (const t of [400, 1000, 2000, 3500]) setTimeout(() => { try { if (fns.aot && this.fwIsOpen(key)) fns.aot(key, true); } catch (er) { console.warn("[Pluginium] always-on-top failed", er); } }, t);
    } catch (er) { console.error("[Pluginium] messenger window failed", er); }
  }

  msGlow() { const l = document.getElementById("ppm-launch"); if (l) { l.classList.toggle("on", !!this._ms); l.classList.toggle("min", !!this._msMin); } }


  fwClose() {
    try { const fns = this._fwFns, K = this.fwK(); if (fns && fns.close) { if (this.fwIsOpen(K.list)) fns.close(K.list); if (this.fwIsOpen(K.chat)) fns.close(K.chat); } } catch (er) {}
  }
  msToggle() { const m = this.mod("messenger"); if (m && m.button && m.button.open) m.button.open(this); else BdApi.UI.showToast("Pluginium.Messenger is not enabled", { type: "warning" }); }
  msMinK(fn) { const K = this.fwK(); [K.list, K.chat, K.rooms, K.irc].forEach(k => { if (this.fwIsOpen(k)) try { DiscordNative.window[fn](k); } catch (e) {} }); }
  msMin() { this.msMinK("minimize"); this._msMin = 1; this._msMinAt = Date.now(); this.msGlow(); }
  msUnmin() { if (!this._msMin) return; this._msMin = 0; this.msMinK("restore"); this.msGlow(); }
  // ---- Module registry: modules call core.register({id, tab, card(core), start(core), stop(core), button:{label, open(core)}}) ----
  register(m) {
    if (!m || !m.id) return;
    if (this.mods.has(m.id)) this.unregister(m.id);
    this.mods.set(m.id, m);
    try { m.start && m.start(this); } catch (e) { console.error("[Pluginium] module start failed", m.id, e); }
    this.dlgRefresh();
  }

  unregister(id) {
    const m = this.mods.get(id);
    if (!m) return;
    try { m.stop && m.stop(this); } catch (e) { console.error("[Pluginium] module stop failed", id, e); }
    this.mods.delete(id);
    this.modPickClose();
    this.dlgRefresh();
  }

  mod(id) { return this.mods.get(id) || null; }

  modPickClose() {
    const p = document.getElementById("mp-pick");
    if (p) p.remove();
    if (this._pickGear) { const g = this._pickGear; g.style.transform = ""; setTimeout(() => { if (g.style.transform) return; g.style.transition = ""; g.style.removeProperty("background"); g.style.removeProperty("border"); g.style.boxShadow = ""; if (this._pickDk) { this._pickDk.style.clipPath = ""; this._pickDk = null; } }, 320); this._pickGear = null; try { this.dockLater(); } catch (e) {} }
    if (this._pickOff) { document.removeEventListener("mousedown", this._pickOff, true); this._pickOff = null; }
  }

  // Floating Pluginium launcher: drag to move, click = module menu, right-click hides, Ctrl+Alt+Shift+M shows.
  ppmLaunch() {
    try { this.api.DOM.addStyle("Pluginium-ms-dock", '#ppm-launch{position:fixed;z-index:100001;width:44px;height:44px;display:grid;place-items:center;cursor:pointer;touch-action:none;user-select:none;transition:transform .15s,filter .15s}#ppm-launch{filter:var(--pgi)}#ppm-launch:hover{transform:scale(1.08)}#ppm-launch svg,#ppm-launch img{pointer-events:none}#ppm-launch.act{filter:var(--pgo);animation:ppmlg 1.8s ease-in-out infinite}@keyframes ppmlg{50%{scale:1.06}}#ppm-upd{position:fixed;z-index:100001;box-sizing:border-box;height:24px;padding:0 10px 0 17px;font:700 11px/24px var(--font-primary,sans-serif);color:#2ee87f;white-space:nowrap;cursor:pointer;user-select:none;transform-origin:0 50%;animation:ppmUpd .35s cubic-bezier(.2,.9,.3,1.2)}#ppm-upd.lf{padding:0 17px 0 10px;transform-origin:100% 50%}#ppm-upd svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:none;stroke:'+this.bc("frame")+';stroke-width:1.2}#ppm-upd.lf svg{transform:scaleX(-1)}@keyframes ppmUpd{from{transform:scale(0)}}'); } catch (e) {}
    if (!this._lk) { this._lk = ev => { if (ev.ctrlKey && ev.altKey && ev.shiftKey && (ev.key || "").toLowerCase() === "m") { this.store.save("msBtnHide", false); this.ppmLaunch(); } }; document.addEventListener("keydown", this._lk); }
    if (this.store.load("msBtnHide") || document.getElementById("ppm-launch")) return;
    const b = document.createElement("div"); b.id = "ppm-launch"; b.title = "Pluginium";
    b.innerHTML = '<img class="lg" src="' + this.ppmLogoUri() + '" style="width:44px;height:44px;object-fit:contain;pointer-events:none" draggable="false">';
    const cl = (x, y) => { const z = b.offsetWidth || 44; return [Math.max(0, Math.min(innerWidth - z, x)), Math.max(0, Math.min(innerHeight - z, y))]; };
    let [x, y] = cl(...(this.store.load("msBtnPos") || [innerWidth - 70, innerHeight - 160]));
    b.style.left = x + "px"; b.style.top = y + "px"; b.style.opacity = (this.settings.msBtnOp ?? 100) / 100; this.ppmGlow(b);
    let d = null;
    b.onpointerdown = e => { if (e.button !== 0) return; x = parseFloat(b.style.left) || x; y = parseFloat(b.style.top) || y; d = { sx: e.clientX, sy: e.clientY, x, y, mv: false }; b.setPointerCapture(e.pointerId); };
    b.onpointermove = e => { if (!d) return; const dx = e.clientX - d.sx, dy = e.clientY - d.sy; if (!d.mv && Math.hypot(dx, dy) < 5) return; d.mv = true; [x, y] = cl(d.x + dx, d.y + dy); b.style.left = x + "px"; b.style.top = y + "px"; };
    b.onpointerup = () => { if (!d) return; const mv = d.mv; d = null; if (mv) { b._c = null; return this.store.save("msBtnPos", [x, y]); } if (document.getElementById("ppm-upd")) return this.upOpen(); if (document.getElementById("mp-pick")) return this.modPickClose(); [...this.mods.values()].some(m => m.button && m.button.open) ? this.dkGearPick(b) : this.openDialog(); };
    b.oncontextmenu = e => { e.preventDefault(); this.store.save("msBtnHide", true); this.modPickClose(); b.remove(); this.upBadge(); };
    document.body.appendChild(b);
    this.ppmSize(b); this.upBadge();
    try { this.msGlow && this.msGlow(); } catch (e) {}
    const act = () => b.classList.toggle("act", [...this.mods.keys()].some(id => this.ppmRun(id)));
    act(); const iv = setInterval(() => { if (!b.isConnected) return clearInterval(iv); act(); }, 700);
  }
  // is this module running now (its window open, messenger also minimized)? drives the soft green
  ppmRun(id) {
    const k = this.fwK();
    if (id === "messenger") return !!this._ms || [k.list, k.chat, k.dm, k.prof].some(x => this.fwIsOpen(x));
    return !!k[id] && !!this.fwIsOpen(k[id]);
  }
  // glow of the floating button: soft white when nothing is open, the chosen color while something is; Glow strength 0 to 200%
  ppmGlow(b) {
    b = b || document.getElementById("ppm-launch"); if (!b) return;
    const s = this.settings.msBtnGlowS / 100, hx = v => Math.round(255 * Math.min(1, v)).toString(16).padStart(2, "0"), r = 6 * Math.max(1, s);
    const g = (c, a, z) => s ? `drop-shadow(0 0 2px ${c}${hx(a * s)}) drop-shadow(0 0 ${r}px ${c}${hx(z * s)})` + (s > 1 ? ` drop-shadow(0 0 4px ${c}${hx(z * (s - 1))})` : "") : "none";
    b.style.setProperty("--pgi", g("#ffffff", .55, .3)); b.style.setProperty("--pgo", g(this.settings.msBtnGlow, .95, .75));
  }
  // size of the floating P+ button (General > Floating button & gear > Floating button size, 50% to 200% of 44 px)
  ppmSize(b) {
    b = b || document.getElementById("ppm-launch"); if (!b) return;
    const z = Math.round(44 * Math.min(200, Math.max(50, Number(this.settings.msBtnSize) || 100)) / 100);
    const old = parseFloat(b.style.width), L = parseFloat(b.style.left) || 0, T = parseFloat(b.style.top) || 0;
    if (old && !b._c) b._c = [L + old / 2, T + old / 2]; // the center stays put while the size changes
    b.style.width = b.style.height = z + "px";
    const im = b.querySelector("img"); if (im) im.style.width = im.style.height = z + "px";
    const nx = Math.max(0, Math.min(innerWidth - z, old ? b._c[0] - z / 2 : L)), ny = Math.max(0, Math.min(innerHeight - z, old ? b._c[1] - z / 2 : T)); b.style.left = nx + "px"; b.style.top = ny + "px"; if (old) this.store.save("msBtnPos", [nx, ny]);
  }
  // Small theme-colored gear menu: on click the gear grows and the buttons come out on a circle close to it, each joined to the gear by a line.
  dkGearPick(gear) {
    this.modPickClose();
    const items = [];
    for (const [id, m] of this.mods) if (m.button && m.button.open)
      items.push({ id, t: m.button.label || m.button.title || id, i: m.button.icon || (m.button.label || m.button.title || id).charAt(0).toUpperCase(), f: () => { try { m.button.open(this); } catch (e) { console.error("[Pluginium] module open failed", id, e); } } });
    items.push({ t: "Pluginium Settings", i: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-linecap="round"><circle cx="12" cy="12" r="6" stroke-width="4"/><path stroke-width="3.8" d="M12 2.4v2M12 19.6v2M2.4 12h2M19.6 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"/></svg>', z: .73, f: () => this.openDialog() });
    gear.style.transition = "none"; gear.style.transform = ""; // measure the gear in its place, even if it is still coming back from an earlier open
    const r = gear.getBoundingClientRect(), s = gear.offsetWidth || r.width || 26, n = items.length; // layout width: hover / open animations do not count
    let cx = r.left + r.width / 2, cy = r.top + r.height / 2; const gx0 = cx, gy0 = cy;
    let sb = gear.id === "ppm-launch" ? Math.round(35.2 * this.settings.msBtnMenu / 100) : Math.round(s * 0.8), gr = s * (gear.id === "ppm-launch" ? 1.4 : 1.3) / 2, R = gr + sb / 2 + Math.max(2, Math.round(s * 0.08)) + (gear.closest("#mp-dock") ? Math.max(6, Math.round(s * 0.2)) : 0), step = 2 * Math.asin(Math.min(1, (sb + 4) / (2 * R))), col = this.bc("frame");
    const dk = gear.closest("#mp-dock");
    const out = dk && dk.dataset.out; let base = dk ? { l: Math.PI, r: 0, u: -Math.PI / 2, d: Math.PI / 2 }[out] : Math.atan2(innerHeight / 2 - cy, innerWidth / 2 - cx); // the floating button has no dock: its buttons come out toward the middle of the screen
    // out = where the bubble sits around the card: left / right / above / below it: the buttons come out the same way, away from the card
    if (base === undefined) base = Math.PI / 2;
    const ang = k => base + (k - (n - 1) / 2) * step;
    const dr = dk ? dk.getBoundingClientRect() : null; // the gear first slides out of the bubble's frame (outward, the way the buttons come out), then the buttons come out of it
    const at = b => { const l = dr ? (Math.abs(Math.cos(b)) > 0.5 ? dr.width : dr.height) / 2 + gr * 0.5 : 0; // three quarters of the gear outside the frame, one quarter still inside it
    cx = gx0 + Math.cos(b) * l; cy = gy0 + Math.sin(b) * l; };
    at(base);
    const fit = (b, r) => { const st = 2 * Math.asin(Math.min(1, (sb + 4) / (2 * r))); for (let k = 0; k < n; k++) { const a = b + (k - (n - 1) / 2) * st, px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r; if (px - sb / 2 < 2 || px + sb / 2 > innerWidth - 2 || py - sb / 2 < 2 || py + sb / 2 > innerHeight - 2) return false; } return true; };
    const Rmin = gr + sb / 2; let rr = R; while (rr > Rmin && !fit(base, rr)) rr = Math.max(Rmin, rr - 4); // not enough room that way: the buttons come closer to the gear first
    let rad = () => R, from = () => gr + 3; // distance of a button from the center / where its arm starts
    if (!dk) { // floating button (rounded square): every arm has the same visible length from its edge; the fan turns near a screen edge, the button stays put
      const h = s * 1.3 / 2, rc = h * .35, q = h - rc, gap = Math.max(10, Math.round(s * .32));
      from = a => { const u = Math.abs(Math.cos(a)), v = Math.abs(Math.sin(a)); let t = h / Math.max(u, v); if (t * u > q && t * v > q) { const m = q * (u + v); t = m + Math.sqrt(Math.max(0, m * m - 2 * q * q + rc * rc)); } return t; };
      rad = a => from(a) + gap + sb / 2;
      step = 2 * Math.asin(Math.min(1, (sb + 10) / (2 * (h + gap + sb / 2))));
      const free = b => items.every((_, k) => { const a = b + (k - (n - 1) / 2) * step, px = cx + Math.cos(a) * rad(a), py = cy + Math.sin(a) * rad(a); return px - sb / 2 >= 2 && px + sb / 2 <= innerWidth - 2 && py - sb / 2 >= 2 && py + sb / 2 <= innerHeight - 2; });
      let ok = false;
      for (let i = 0; i <= 24 && !ok; i++) { const t = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12; if (free(t)) { base = t; ok = true; } }
      if (!ok) { // corner: only then the button steps in
        const px = items.map((_, k) => Math.cos(ang(k)) * rad(ang(k))), py = items.map((_, k) => Math.sin(ang(k)) * rad(ang(k))), m = sb / 2 + 2;
        cx = Math.min(innerWidth - Math.max(h, Math.max(...px) + m), Math.max(h, m - Math.min(...px), cx)); cy = Math.min(innerHeight - Math.max(h, Math.max(...py) + m), Math.max(h, m - Math.min(...py), cy));
      }
    } else if (fit(base, rr)) R = rr; else { at(base + Math.PI); if (fit(base + Math.PI, R)) base += Math.PI; else { at(base); R = rr; } } // only when even the closest ring does not fit: the other way
    if (dk) step = 2 * Math.asin(Math.min(1, (sb + 10) / (2 * R)));
    { const ct = gear.id === "ppm-launch" ? "none" : getComputedStyle(gear).transform; gear.style.transition = "transform .3s cubic-bezier(.2,.8,.25,1)"; gear.style.transform = (ct && ct !== "none" ? ct + " " : "") + (dr || cx !== gx0 || cy !== gy0 ? "translate(" + (cx - gx0) + "px," + (cy - gy0) + "px) " : "") + "scale(1.3)"; this._pickGear = gear; if (dk) { const gs = gear.style; gs.setProperty("background", `radial-gradient(circle at 35% 25%,rgba(255,255,255,.2),rgba(255,255,255,0) 50%),color-mix(in srgb,${col} 20%,#050a1e)`, "important"); gs.setProperty("border", `1px solid ${col}`, "important"); gs.boxShadow = `0 0 10px ${col},inset 0 0 8px color-mix(in srgb,${col} 40%,transparent)`; dk.style.clipPath = "none"; this._pickDk = dk; } } // the gear comes out with its own round frame (same look as the buttons) and the bubble stops clipping it while the menu is open. The art dock centers its buttons with transform (translate -50%): that translate is kept and the slide + grow are added after it
    if (dk) this.dockShow(); // the bubble stays on screen (and in place) while this menu is open
    const p = this.h("div", { id: "mp-pick", style: "position:fixed;inset:0;pointer-events:none;z-index:100000" });
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("style", "position:fixed;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible");
    p.appendChild(svg);
    const pts = [];
    items.forEach((it, k) => {
      const a = ang(k), on = !!it.id && this.ppmRun(it.id), c = on ? this.settings.msBtnRun : col, f = from(a) * (dk ? 1 : .6); // what is open has its own color: button, icon and arm. The arms of the floating button start behind the logo
      const x = Math.max(2, Math.min(innerWidth - sb - 2, cx + Math.cos(a) * rad(a) - sb / 2)), y = Math.max(2, Math.min(innerHeight - sb - 2, cy + Math.sin(a) * rad(a) - sb / 2));
      const dx = x + sb / 2 - cx, dy = y + sb / 2 - cy, len = Math.hypot(dx, dy) || 1;
      const ln = document.createElementNS(NS, "line");
      ln.setAttribute("x1", cx + dx / len * f); ln.setAttribute("y1", cy + dy / len * f);
      ln.setAttribute("x2", cx + dx - dx / len * sb / 2); ln.setAttribute("y2", cy + dy - dy / len * sb / 2);
      ln.setAttribute("style", `stroke:${c};stroke-width:2;stroke-linecap:round`);
      svg.appendChild(ln);
      ln.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, delay: 140, fill: "backwards" });
      const bt = this.h("button", { type: "button", title: it.t, style: `position:absolute;left:${x}px;top:${y}px;width:${sb}px;height:${sb}px;border-radius:${this.settings.bubShape === "square" ? Math.round(sb * .22) + "px" : "50%"};border:1px solid ${c};background:radial-gradient(circle at 35% 25%,rgba(255,255,255,.2),rgba(255,255,255,0) 50%),color-mix(in srgb,${c} 20%,#050a1e);box-shadow:none;color:${on ? c : this.bc("clockC")};font:bold ${Math.round(sb * .55)}px sans-serif;cursor:pointer;pointer-events:auto;display:flex;align-items:center;justify-content:center;padding:0`, onclick: e => { e.stopPropagation(); this.modPickClose(); it.f(); } }, String(it.i).startsWith("<") ? "" : it.i);
      if (String(it.i).startsWith("<")) { bt.innerHTML = it.i; const sv = bt.firstElementChild; if (sv) { sv.style.width = sv.style.height = Math.round(sb * (it.z || .65)) + "px"; if (on) for (const e of [sv, ...sv.querySelectorAll("*")]) for (const q of ["stroke", "fill"]) if (/^(#fff|#ffffff|white|currentColor)$/i.test(e.getAttribute(q) || "")) e.setAttribute(q, c); } }
      p.appendChild(bt); pts.push({ bt, ln, dx, dy, len, f });
      bt.animate([{ transform: `translate(${-dx}px,${-dy}px) scale(.3)`, opacity: 0 }, { transform: "none", opacity: 1 }], { duration: 220, delay: 140, easing: "ease-out", fill: "backwards" });
    });
    document.body.appendChild(p);
    const lay = (gx, gy) => pts.forEach(o => { const ux = o.dx / o.len, uy = o.dy / o.len; o.bt.style.left = (gx + o.dx - sb / 2) + "px"; o.bt.style.top = (gy + o.dy - sb / 2) + "px"; o.ln.setAttribute("x1", gx + ux * o.f); o.ln.setAttribute("y1", gy + uy * o.f); o.ln.setAttribute("x2", gx + o.dx - ux * sb / 2); o.ln.setAttribute("y2", gy + o.dy - uy * sb / 2); });
    lay(gx0, gy0); // first laid out around the gear where it still is; they follow it while it slides out
    let lx = gx0, ly = gy0; const follow = () => { if (!p.isConnected) return; if (!gear.isConnected) return this.modPickClose(); const q = gear.getBoundingClientRect(), gx = q.left + q.width / 2, gy = q.top + q.height / 2; if (gx !== lx || gy !== ly) { lx = gx; ly = gy; lay(gx, gy); } requestAnimationFrame(follow); }; requestAnimationFrame(follow); // the buttons stay joined to the gear when it is dragged
    this._pickOff = e => { if (!p.contains(e.target) && e.target !== gear && !gear.contains(e.target)) this.modPickClose(); };
    document.addEventListener("mousedown", this._pickOff, true);
  }
  tabsAll() {
    const t = this.TABS.slice();
    for (const [id, m] of this.mods) if (m.tab) t.push(["mod:" + id, m.tab]);
    return t.filter((x, i) => x[0] || (t[i + 1] && t[i + 1][0]));
  }

  dlgRefresh() {
    if (!this._dlgEl?.isConnected || !this._dlgTabs) return;
    try {
      this._dlgTabs();
      if (!this.tabsAll().some(t => t[0] === this._tab)) this._tab = "general";
      this._rebuild && this._rebuild();
    } catch (e) {}
  }

  tabContent(key) {
    if (key.startsWith("mod:")) { const m = this.mods.get(key.slice(4)); try { return m && m.card ? m.card(this) : this.h("div"); } catch (e) { console.error("[Pluginium] module card failed", e); return this.h("div"); } }
    const C = (...kids) => this.h("div", { className: "mp-cols" }, ...kids);
    const S = (t, ...kids) => this.sec(t, ...kids);
    const T = (l, k, after) => this.toggle(l, k, after);
    const up = () => this.updateHeader();
    const btn = (text, fn, alt) => this.h("button", { className: "mp-btn" + (alt ? " alt" : ""), type: "button", textContent: text, onclick: fn });

    if (key === "azkar") return this.azkarTab();
    if (key === "themes") return this.themesTab();
    if (key === "updates") return this.updatesTab();
    if (key === "messenger") return C(...this.fwCard());

    if (key === "general") {
      const menu = () => { const l = document.getElementById("ppm-launch"); if (l) this.dkGearPick(l); }; // shows the menu while its look is being set
      const col = (label, key, after) => this.h("label", { className: "mp-check" }, this.h("input", { type: "color", value: this.settings[key], oninput: e => { this.settings[key] = e.target.value; after(e.target.value); this.save(); } }), label);
      return C(
        this.defaultsCard(),
        S("Settings window",
          this.selectControl("Colors", "dialogTheme", [["dark", "Dark"], ["blue", "Blue"], ["light", "White"]], () => { this.refreshStyles(); this._rebuild?.(); })),
        S("Floating Pluginium button",
          (() => { const cb = this.h("input", { type: "checkbox", checked: !this.store.load("msBtnHide"), onchange: () => { if (cb.checked) { this.store.save("msBtnHide", false); this.ppmLaunch(); } else { this.store.save("msBtnHide", true); this.modPickClose(); document.getElementById("ppm-launch")?.remove(); this.upBadge(); } } }); return this.h("label", { className: "mp-check" }, cb, "Show"); })(), this.h("div", { className: "mp-br" }),
          (this.settings.msBtnOp ??= 100, this.rangeControl("Opacity", "msBtnOp", 10, 100, 5, () => { const l = document.getElementById("ppm-launch"); if (l) l.style.opacity = this.settings.msBtnOp / 100; }, "%")),
          (this.settings.msBtnSize ??= 100, this.rangeControl("Size", "msBtnSize", 50, 200, 5, () => { this.ppmSize(); menu(); }, "%")),
          this.rangeControl("Menu buttons size", "msBtnMenu", 50, 200, 5, menu, "%"), this.rangeControl("Glow strength", "msBtnGlowS", 0, 200, 5, () => this.ppmGlow(), "%"), this.h("div", { className: "mp-br" }),
          col("Open window color", "msBtnRun", menu), col("Glow color", "msBtnGlow", () => this.ppmGlow())),
        S("Power saving",
          T("On", "ecoPause", () => { this.ecoReset(); this._rebuild?.(); }, "The video background and the animations pause until you move the mouse"),
          ...(this.settings.ecoPause ? [this.h("div", { className: "mp-br" }), this.selectControl("Mouse idle for", "ecoIdle", [["0", "Off"], ["10", "10 seconds"], ["30", "30 seconds"], ["60", "1 minute"], ["120", "2 minutes"], ["300", "5 minutes"]], () => this.ecoReset()),
          this.selectControl("Discord not active", "ecoDelay", [["0", "At once"], ["10", "10 seconds"], ["30", "30 seconds"], ["60", "1 minute"], ["120", "2 minutes"], ["300", "5 minutes"]], () => this.ecoReset())] : [])),
        this.startSoundSection());
    }
    if (key === "card") {
      return C(
        S("Card",
          T("Show the card", "showHeader", up),
          T("Fit text to frames", "autoFit", () => { this.refreshStyles(); this.updateHeader(); }, "Shrinks the numbers and labels to fit their frame. Off = free sizes"),
          T("Text outline", "textShadow", () => this.refreshStyles(), "A dark outline that keeps the text readable on any background"),
          T("3D icons", "icons3d", up)),
        S("Frames", this.framesTable()),
        this.frameStyleSection(),
        this.fxSection(),
        (() => { const s = S("System monitor", ...this.monKids()); s.classList.add("mp-mon-set"); return s; })());
    }
    if (key === "bubbles") {
      const ln = (s, w) => { s.classList.add("mp-ln"); s.style.setProperty("--lw", w); return s; }; // names as wide as the longest one: the controls start on one line
      return C(
        ln(S("Bubbles",
          this.segControl("Shape", [["square", "Square"], ["round", "Round"]], () => this.settings.bubShape === "round" ? "round" : "square", k => { this.settings.bubShape = k; this.save(); this.modPickClose(); this.dockSync(); this.sdSync(); }),
          this.bubbleLayoutControl(),
          this.selectControl("Gear opens", "gearOpens", [["menu", "Menu"], ["settings", "Settings"]], () => this.modPickClose()),
          ...this.bubbleLookControls()), "74px"),
        ln(S("Light behind the card",
          this.toggle("On", "bubShadow", () => { this.bubShadowSync(); this._rebuild?.(); }),
          ...(this.settings.bubShadow ? this.bubbleShadowControls() : [])), "70px"));
    }

    if (key === "clock") {
      return C(
        S("Clock",
          this.selectControl("Type", "clockStyle", [["digital", "Digital"], ["segment", "Segments"], ["analog", "Analog"]], () => { up(); this._rebuild?.(); }), this.sub("Show"),
          T("Clock", "showClock", up),
          T("Date", "showDate", up),
          T("24-hour", "clock24", up),
          T("Blinking colon", "blinkColon", up),
          ...(this.settings.clockStyle === "digital" ? [T("Digital digits", "monoClock", up)] : [])),
        this.weatherSection());
    }

    if (key === "bg") return C(...this.bgSectionKids());

    return this.h("div");
  }

  closeDialog() { this.teardown(); }

  // inner size of the settings window: always the same
  DLG_SIZE = [728, 549];

  openDialog() {
    const fns = this.fwPop(), R = this.fwReact();
    if (!fns || !R) { if (!document.getElementById("mp-overlay")) this.buildDialog(); return; }
    const key = this.fwK().set, self = this;
    if (this.fwIsOpen(key)) { try { DiscordNative.window.restore(key); } catch (e) {} return; }
    this.msPopShow(key, function PpmSet() {
      const ref = R.useRef(null);
      R.useEffect(() => ref.current ? self.dlgPopMount(ref.current, key) : undefined, []);
      return R.createElement("div", { ref });
    }, ...this.DLG_SIZE, { resizable: false, maximizable: false });
  }

  // settings inside their own popout window; returns the cleanup
  dlgPopMount(el, key) {
    const doc = el.ownerDocument;
    const root = doc.createElement("div"); root.id = "mp-poproot";
    const bar = doc.createElement("div"); bar.id = "ppm"; bar.className = "pop";
    const css = "#mp-poproot{position:fixed;inset:0;display:flex;flex-direction:column;background:var(--mp-float)}#mp-poproot>#ppm.pop{position:relative;inset:auto;flex:none}"
      + "#mp-poproot #mp-overlay{position:relative;inset:auto;flex:1;min-height:0;pointer-events:auto}"
      + "#mp-poproot #mp-dialog{position:absolute;inset:0;width:auto!important;height:auto!important;min-width:0;min-height:0;max-width:none;max-height:none;resize:none;border-radius:0;border:0;box-shadow:none;opacity:1!important}"
      + "#mp-poproot .mp-dhead{display:none}";
    bar.innerHTML = this.msSprite() + "<style>" + this.msCss() + this.msPopCss() + css + "</style>" + this.msTb("Pluginium settings");
    root.append(bar); el.append(root);
    bar.querySelector('[data-a="max"]').remove();
    this.msTbWire(bar, key);
    // Discord reopens a popout with the size it remembers for it: put the fixed size back
    const win = doc.defaultView, [fw, fh] = this.DLG_SIZE;
    const fix = () => { if (!win.closed && (Math.abs(win.innerWidth - fw) > 1 || Math.abs(win.innerHeight - fh) > 1)) win.resizeTo(fw, fh); };
    fix(); for (const t of [200, 800]) setTimeout(fix, t);
    // the popout document does not get the BetterDiscord / plugin styles by itself
    const sync = () => {
      doc.querySelectorAll("style[data-mpsync]").forEach(n => n.remove());
      document.querySelectorAll('bd-head style,style[id^="Pluginium"],style[id^="mp-"]').forEach(s => { const c = doc.createElement("style"); c.setAttribute("data-mpsync", ""); c.textContent = s.textContent; doc.head.append(c); });
    };
    for (const [from, to] of [[document.documentElement, doc.documentElement], [document.body, doc.body]]) {
      to.classList.add(...from.classList);
      for (const a of from.attributes) if (a.name === "style" || a.name.startsWith("data-")) to.setAttribute(a.name, a.value);
    }
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(document.querySelector("bd-head") || document.head, { childList: true, subtree: true, characterData: true });
    this.buildDialog(root);
    const done = () => {
      if (this._dlgPop !== done) return;
      this._dlgPop = null; mo.disconnect();
      if (this.onKey) { try { doc.removeEventListener("keydown", this.onKey, true); } catch (e) {} this.onKey = null; }
      this._rebuild = null; this._dlgEl = null;
    };
    this._dlgPop = done;
    return done;
  }

  // the document the user is working in (file pickers / previews must open there)
  uDoc() { const d = this._dlgEl?.ownerDocument; return d && d.hasFocus() ? d : document; }

  buildDialog(host) {
    if (!this.tabsAll().some(t => t[0] === this._tab)) this._tab = "general";

    const content = this.h("div", { className: "mp-content" });
    const tabs = this.h("div", { className: "mp-tabs" });
    const render = () => {
      tabs.querySelectorAll(".mp-tab[data-k]").forEach(b => b.classList.toggle("on", b.dataset.k === this._tab));
      const top = content.scrollTop;
      content.textContent = "";
      try { content.append(this.tabContent(this._tab)); } catch (e) { console.error("[Pluginium] tab failed", e); }
      content.scrollTop = top;
    };
    this._rebuild = render;
    this._dlgTabs = () => {
      tabs.querySelectorAll(".mp-tab[data-k],.mp-tabg").forEach(b => b.remove());
      const cl = tabs.querySelector(".mp-tcl");
      let n = 0;
      for (const [k, t] of this.tabsAll()) {
        if (!k) { tabs.insertBefore(this.h("div", { className: "mp-tabg", textContent: t, style: "flex:none;margin:" + (n++ ? "10px" : "2px") + " 6px 3px;font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.55" }), cl); continue; }
        const b = this.h("button", { className: "mp-tab", type: "button", textContent: t, onclick: () => { this._tab = k; content.scrollTop = 0; render(); } });
        b.dataset.k = k;
        if (k === "updates") this.upMark(b);
        tabs.insertBefore(b, cl);
      }
    };
    this._dlgTabs();
    if (this._up.list === null && !this._up.busy) this.upCheck();
    tabs.append(this.h("button", { className: "mp-tab mp-tcl", type: "button", textContent: "Close window", style: "margin-top:auto;text-align:center;background:color-mix(in srgb,var(--mp-muted) 22%,transparent)", onclick: () => this.closeDialog() }));

    const dialog = this.h("div", { id: "mp-dialog", role: "dialog" });
    // blue fill of every slider up to its thumb
    const paintRanges = () => dialog.querySelectorAll("input[type=range]").forEach(r => { const mn = Number(r.min) || 0, mx = Number(r.max) || 100; r.style.setProperty("--p", (((Number(r.value) - mn) / (mx - mn)) * 100) + "%"); });
    dialog.addEventListener("input", paintRanges);
    new MutationObserver(paintRanges).observe(dialog, { childList: true, subtree: true });
    const op = this.h("input", { type: "range", min: 35, max: 100, step: 5, value: this.settings.dialogOpacity, title: "Window opacity (lower it to see the card behind the window)",
      style: "width:80px;cursor:pointer;flex:none",
      oninput: e => { this.settings.dialogOpacity = Number(e.target.value); dialog.style.opacity = String(this.settings.dialogOpacity / 100); this.save(); } });
    const savePos = () => { const r = dialog.getBoundingClientRect(); this.settings.dialogPos = { x: Math.round(r.left), y: Math.round(r.top) }; this.save(); };
    // the window always stays inside the Discord window
    const place = (x, y) => {
      const W = window.innerWidth, H = window.innerHeight, w = dialog.offsetWidth, h = dialog.offsetHeight;
      x = Math.min(Math.max(0, x), Math.max(0, W - w));
      y = Math.min(Math.max(0, y), Math.max(0, H - h));
      dialog.style.left = x + "px"; dialog.style.top = y + "px";
    };
    const hb = (txt, title, fn) => this.h("button", { className: "mp-hb", type: "button", textContent: txt, title, onclick: fn, onpointerdown: e => e.stopPropagation() });
    const head = this.h("div", { className: "mp-dhead" },
      this.h("h2", { textContent: "Pluginium settings" }),
      this.h("span", { style: "flex:1 1 auto" }),
      this.h("span", { className: "mp-hint", textContent: "Opacity" }), op,
      hb("\u25E7", "Dock to the left", () => { place(0, dialog.offsetTop); savePos(); }),
      hb("\u25E8", "Dock to the right", () => { place(window.innerWidth - dialog.offsetWidth, dialog.offsetTop); savePos(); }),
      hb("\u2581", "Collapse / expand the window", () => { dialog.classList.toggle("mp-min"); const r = dialog.getBoundingClientRect(); place(r.left, r.top); }),
      hb("\u2715", "Close", () => this.closeDialog()));
    head.addEventListener("pointerdown", e => {
      if (e.button !== 0 || e.target.closest("button,input,select")) return;
      const r = dialog.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
      try { head.setPointerCapture(e.pointerId); } catch (err) {}
      const mv = ev => place(ev.clientX - dx, ev.clientY - dy);
      const end = () => {
        head.removeEventListener("pointermove", mv); head.removeEventListener("pointerup", end); head.removeEventListener("pointercancel", end);
        try { head.releasePointerCapture(e.pointerId); } catch (err) {}
        savePos();
      };
      head.addEventListener("pointermove", mv); head.addEventListener("pointerup", end); head.addEventListener("pointercancel", end);
      e.preventDefault();
    });

    dialog.append(head, this.h("div", { className: "mp-dbody" }, tabs, content));
    const overlay = this.h("div", { id: "mp-overlay" }, dialog);
    dialog.style.opacity = String(this.settings.dialogOpacity / 100);
    // only close with Escape while the window itself has focus (so Escape keeps working in Discord)
    this._dlgEl = overlay;
    if (host) {
      host.append(overlay);
      this.onKey = e => { if (e.key === "Escape") { e.stopPropagation(); this.closeDialog(); } };
      host.ownerDocument.addEventListener("keydown", this.onKey, true);
      render();
      return;
    }
    this.onKey = e => { if (e.key === "Escape" && dialog.contains(document.activeElement)) { e.stopPropagation(); this.closeDialog(); } };
    document.addEventListener("keydown", this.onKey, true);
    this.onResize = () => { const r = dialog.getBoundingClientRect(); place(r.left, r.top); };
    window.addEventListener("resize", this.onResize);
    document.body.append(overlay);
    try { this._ro = new ResizeObserver(() => { const r = dialog.getBoundingClientRect(); place(r.left, r.top); }); this._ro.observe(dialog); } catch (e) {}
    const p = this.settings.dialogPos, sz = this.settings.dialogSize;
    if (sz) { dialog.style.width = Math.min(sz.w, innerWidth - 8) + "px"; dialog.style.height = Math.min(sz.h, innerHeight - 8) + "px"; }
    dialog.addEventListener("mouseup", () => { const r = dialog.getBoundingClientRect(), o = this.settings.dialogSize; if (r.width > 300 && r.height > 200 && (!o || Math.abs(o.w - r.width) > 2 || Math.abs(o.h - r.height) > 2)) { this.settings.dialogSize = { w: Math.round(r.width), h: Math.round(r.height) }; this.save(); } });
    place(p ? p.x : 24, p ? p.y : 24);
    render();
  }

  getSettingsPanel() {
    const btn = (text, fn) => this.h("button", { className: "mp-btn", type: "button", textContent: text, onclick: fn });
    if (!this.hasConsent()) {
      return this.h("div", { style: "display:flex;flex-direction:column;gap:12px;color:var(--header-primary);font-size:14px" },
        this.h("div", { textContent: "Pluginium is waiting for your agreement. Nothing is created until you agree." }),
        btn("Show the notice", () => this.askConsent(false)));
    }
    return this.h("div", { className: "mp-panel", style: "display:flex;flex-direction:column;gap:12px;color:var(--header-primary);font-size:14px" },
      this.h("div", { textContent: "All settings are in one tabbed window you can drag anywhere (the gear on the card opens it too). Sizes and positions: edit mode (the pencil in the settings bubble)." }),
      btn("Open settings window", () => this.openDialog()),
      this.dfltButton("save", "Save current look as my defaults", "Saved", () => this.saveMyDefaults()),
      this.dfltButton("restore", "Restore my defaults", "Restored", () => this.restoreMyDefaults()),
      btn("Read the notice again", () => this.askConsent(true)),
      this.h("div", { style: "opacity:.7", textContent: "Settings are stored locally only." }));
  }

  // ==========================================================================
  // 17. EMBEDDED ARTWORK (base64 pictures, keep at the bottom)
  // ==========================================================================



  // Pluginium logo (black background cut away), used everywhere including the floating button
  ppmLogoUri() { return this.fwLogoUri(); }
  fwLogoUri() { return "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAQAAAAEACAYAAABccqhmAAAWfmNhQlgAABZ+anVtYgAAAB5qdW1kYzJwYQARABCAAACqADibcQNjMnBhAAAAFlhqdW1iAAAAR2p1bWRjMm1hABEAEIAAAKoAOJtxA3VybjpjMnBhOjZiYjJiMjcwLTNkYjUtNGM4Ni04ODIxLTRkZTNkNGQ3YThkNgAAAAOTanVtYgAAAClqdW1kYzJhcwARABCAAACqADibcQNjMnBhLmFzc2VydGlvbnMAAAAAuGp1bWIAAABEanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5pbmdyZWRpZW50LnYzAAAAABhjMnNoaJOaqRI797zs483aNtmGCQAAAGxjYm9yo2lkYzpmb3JtYXRpaW1hZ2UvcG5namluc3RhbmNlSUR4LHhtcDppaWQ6NWMzNmNjZTUtZjgyNS00YjI1LWI1OWQtOGIwMzlhMjBlNmNhbHJlbGF0aW9uc2hpcGhwYXJlbnRPZgAAAeJqdW1iAAAAQWp1bWRjYm9yABEAEIAAAKoAOJtxE2MycGEuYWN0aW9ucy52MgAAAAAYYzJzaDJ/n+03eAe6bbHA7oVASkoAAAGZY2JvcqJnYWN0aW9uc4KiZmFjdGlvbmtjMnBhLm9wZW5lZGpwYXJhbWV0ZXJzoWtpbmdyZWRpZW50c4GiY3VybHgtc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5pbmdyZWRpZW50LnYzZGhhc2hYIOsHGpywS8F4Xxgi/Ug6T+iafyyZ/nm0qbLEbB7dwdqipGZhY3Rpb254HWNvbS5hbnRocm9waWMuY2xhdWRlLnByb3ZpZGVkanBhcmFtZXRlcnOheB9jb20uYW50aHJvcGljLm9yaWdpbi1jb25maWRlbmNlZ3Vua25vd25rZGVzY3JpcHRpb254ZkNsYXVkZSBwcm92aWRlZCB0aGlzIGZpbGUgYXQgdGhlIHJlcXVlc3Qgb2YgYSB1c2VyIGFuZCBtYXkgaGF2ZSBjcmVhdGVkIG9yIG1vZGlmaWVkIHRoZSBmaWxlIGNvbnRlbnRzLm1zb2Z0d2FyZUFnZW50oWRuYW1lZkNsYXVkZXJhbGxBY3Rpb25zSW5jbHVkZWT1AAAAyGp1bWIAAABAanVtZGNib3IAEQAQgAAAqgA4m3ETYzJwYS5oYXNoLmRhdGEAAAAAGGMyc2hbt6frjKdfhi74r7tr76AbAAAAgGNib3KlY2FsZ2ZzaGEyNTZjcGFkTQAAAAAAAAAAAAAAAABkaGFzaFggIlLn0vo3O9nMqvmgvNH6fDisZCn5bMEss5g6tr9EMdpkbmFtZW5qdW1iZiBtYW5pZmVzdGpleGNsdXNpb25zgaJlc3RhcnQYIWZsZW5ndGgZFooAAAI+anVtYgAAACdqdW1kYzJjbAARABCAAACqADibcQNjMnBhLmNsYWltLnYyAAAAAg9jYm9ypWNhbGdmc2hhMjU2aXNpZ25hdHVyZXhNc2VsZiNqdW1iZj0vYzJwYS91cm46YzJwYTo2YmIyYjI3MC0zZGI1LTRjODYtODgyMS00ZGUzZDRkN2E4ZDYvYzJwYS5zaWduYXR1cmVqaW5zdGFuY2VJRHgseG1wOmlpZDpiMDgwZWQ5Ny01N2IzLTQwNTQtYTg4YS1lNTY0MWExOWViNWFyY3JlYXRlZF9hc3NlcnRpb25zg6JjdXJseC1zZWxmI2p1bWJmPWMycGEuYXNzZXJ0aW9ucy9jMnBhLmluZ3JlZGllbnQudjNkaGFzaFgg6wcanLBLwXhfGCL9SDpP6Jp/LJn+ebSpssRsHt3B2qKiY3VybHgqc2VsZiNqdW1iZj1jMnBhLmFzc2VydGlvbnMvYzJwYS5hY3Rpb25zLnYyZGhhc2hYIGgpIG+swlq46JBBEwLYU9xzfX0dJgGCYLN/nzW/BouZomN1cmx4KXNlbGYjanVtYmY9YzJwYS5hc3NlcnRpb25zL2MycGEuaGFzaC5kYXRhZGhhc2hYIAgAgDRXe7VQ6KByQxJgyyQadhkctgK/d5kMY9sE/RaedGNsYWltX2dlbmVyYXRvcl9pbmZvo2RuYW1lb0FudGhyb3BpYyBGaWxlc2d2ZXJzaW9uZTEuMC4wa3NwZWNWZXJzaW9uZTIuNC4wAAAQOGp1bWIAAAAoanVtZGMyY3MAEQAQgAAAqgA4m3EDYzJwYS5zaWduYXR1cmUAAAAQCGNib3LShFkCEqIBJhghWQIKMIICBjCCAY2gAwIBAgIUQOWgCu7COdC+uIP6BkIFPWdVEwAwCgYIKoZIzj0EAwMwSTEXMBUGA1UEChMOQW50aHJvcGljLCBQQkMxLjAsBgNVBAMTJUFudGhyb3BpYyBDb250ZW50IENyZWRlbnRpYWxzIFJvb3QgQ0EwHhcNMjYwODA3MTg0MzU2WhcNMjgwODA2MTk0MzU2WjBEMRcwFQYDVQQKEw5BbnRocm9waWMsIFBCQzEpMCcGA1UEAxMgQW50aHJvcGljIENsYXVkZSBDb250ZW50IFNpZ25pbmcwWTATBgcqhkjOPQIBBggqhkjOPQMBBwNCAASYegpry1AYBRTVNL1CpTlbROnY3dey+UrsF9C3phYrATN3ZHf93Mo8RQN0KOUuOn19P4oWNFWe5n2/She9N7eTo1gwVjAOBgNVHQ8BAf8EBAMCB4AwFQYDVR0lBA4wDAYKKwYBBAGD6F4CATAMBgNVHRMBAf8EAjAAMB8GA1UdIwQYMBaAFM5R4gSBTmRbI/jjxM+aPpzB11zCMAoGCCqGSM49BAMDA2cAMGQCMDFzHRSeAXrSy1WOzkbhPZ6Km2wGTmZ/2gK18k8BQGXyqz88Rdrz6CTX9flAnYNVxgIwcF9c3fVhqmJKpi+UhasNUMko69cyX6STPfta3Q8EjyzDjzoyrol46FP6VFHhvUcJoWNwYWRZDZ4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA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"; }

};
