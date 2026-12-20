/* EN90 · 训练台
   单页应用，无构建、无框架。
   朗读：DeepSeek TTS / 浏览器 speechSynthesis；
   语音输入：DeepSeek ASR / 浏览器 Web Speech；
   自由对话走 DeepSeek / OpenAI 兼容接口（key 只存本地浏览器）。
   线上版数据全部存本机浏览器；仅在本机/局域网 server.py 下才尝试同步存档。
*/
'use strict';

/* ==================== 基础 ==================== */
const $  = (s, r) => (r || document).querySelector(s);
const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
const APP_VERSION = '2.1.0';
const DAY1 = '2026-12-14';
const DAY_MS = 86400000;

const store = {
  get(k, d) { try { const v = localStorage.getItem('en90.' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) {
    try { localStorage.setItem('en90.' + k, JSON.stringify(v)); } catch (e) { toast('本地存储写入失败'); }
    if (typeof scheduleSync === 'function') scheduleSync();
  },
};

function todayKey(d) {
  const t = d || new Date();
  return t.getFullYear() + '-' + String(t.getMonth() + 1).padStart(2, '0') + '-' + String(t.getDate()).padStart(2, '0');
}
function dayIndex() {
  const now = new Date(); now.setHours(0, 0, 0, 0);
  const d1 = new Date(DAY1); d1.setHours(0, 0, 0, 0);
  return Math.floor((now - d1) / DAY_MS) + 1;
}
function mmss(sec) {
  sec = Math.max(0, Math.round(sec));
  return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
}
let toastT;
function toast(msg, ms) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms || 2200);
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

/* ==================== 设置 ==================== */
const DEFAULTS = {
  baseUrl: 'https://api.deepseek.com',
  model: 'deepseek-chat',
  key: '',
  rate: 1.0,
  voiceURI: '',
  ttsEngine: 'auto',   // auto | system | deepseek
  asrEngine: 'auto',   // auto | browser | deepseek
  mode: 'full',        // full | std | light
  level: null,         // null=未体检 | 0=连T1都卡 | 1..4=起点档
};
const CONFIG = window.EN90_CONFIG || {};
let settings = Object.assign({}, DEFAULTS, CONFIG);
(function () {
  const saved = store.get('settings', {});
  for (const k in saved) { if (saved[k] !== '' && saved[k] != null) settings[k] = saved[k]; }
})();

/* ==================== 自动同步（仅本机/局域网 server.py 下启用） ==================== */
var syncReady = false, syncTimer = null, syncState = 'off', lastSync = '';

/** 线上托管（GitHub Pages / Cloudflare Pages 等）时不做 /api/state 同步，数据只存本机。 */
function isLocalSyncHost() {
  if (location.protocol === 'file:') return false;
  const h = location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '::1'
    || /^192\.168\./.test(h) || /^10\./.test(h) || /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
}

function snapshotState() {
  const s = Object.assign({}, settings);
  delete s.key;                                   // key 绝不写到磁盘上
  return {
    savedAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    device: /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent) ? 'phone' : 'pc',
    settings: s,
    logs: store.get('logs', {}),
    review: store.get('review', {}),
    vocab: store.get('vocab', {}),
    gloss: store.get('gloss', {}),
    words: store.get('words', {}),
    seen: store.get('seen', {}),
    assess: store.get('assess', null),
    feedback: store.get('feedback', []),
    syncAt: store.get('syncAt', ''),
  };
}
function scheduleSync() {
  if (!syncReady) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(pushState, 800);
}
async function pushState() {
  if (location.protocol === 'file:') { syncState = 'file'; updateSyncBadge(); return; }
  if (!isLocalSyncHost()) { syncState = 'local'; updateSyncBadge(); return; }
  try {
    const r = await fetch('/api/state', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(snapshotState()),
    });
    syncState = r.ok ? 'ok' : 'err';
    if (r.ok) lastSync = new Date().toLocaleTimeString('zh-CN');
  } catch (e) { syncState = 'err'; }
  updateSyncBadge();
}
async function pullState() {
  if (location.protocol === 'file:') { syncState = 'file'; return; }
  if (!isLocalSyncHost()) { syncState = 'local'; return; }
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    if (!r.ok) { syncState = 'err'; return; }
    const j = await r.json();
    syncState = 'ok';
    if (!j || !j.savedAt) return;
    const localAt = store.get('syncAt', '');
    if (localAt && j.savedAt <= localAt) return;       // 本地已经更新
    ['logs', 'review', 'vocab', 'gloss', 'words', 'seen'].forEach(k => { if (j[k] != null) store.set(k, j[k]); });
    if (j.assess !== undefined) store.set('assess', j.assess);
    if (j.settings) {
      if (j.settings.level != null) settings.level = j.settings.level;
      if (j.settings.mode) settings.mode = j.settings.mode;
    }
    store.set('syncAt', j.savedAt);
    lastSync = j.savedAt.replace('T', ' ').slice(0, 19);
  } catch (e) { syncState = 'err'; }
}
function updateSyncBadge() {
  const el = $('#syncBadge');
  if (!el) return;
  const map = {
    ok: `<span class="pill ok">已同步到电脑文件</span>`,
    err: `<span class="pill bad">同步失败（本机服务没开？）</span>`,
    file: `<span class="pill warn">file:// 下无法同步</span>`,
    local: `<span class="pill ok">手机本地保存（不依赖电脑）</span>`,
    off: `<span class="pill">未连接</span>`,
  };
  el.innerHTML = (map[syncState] || map.off) + (lastSync ? ` <small style="color:var(--dim)">${esc(lastSync)}</small>` : '');
}

/* 手机上音频需要一次用户手势解锁（系统 TTS + HTMLAudio 各解锁一次） */
function installWarmup() {
  const w = () => {
    try {
      if (window.speechSynthesis) {
        const u = new SpeechSynthesisUtterance('a');
        u.volume = 0; u.lang = 'en-US';
        speechSynthesis.speak(u);
      }
    } catch (e) {}
    try {
      const a = new Audio('data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAgD4AAAB9AAACABAAZGF0YQAAAAA=');
      a.volume = 0;
      a.play().catch(() => {});
    } catch (e) {}
    document.removeEventListener('pointerdown', w);
  };
  document.addEventListener('pointerdown', w, { once: true });
}

/* ==================== TTS ==================== */
function dsBase() { return String(settings.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, ''); }
function dsToolsUrl(name) {
  const b = dsBase();
  return /\/v1$/i.test(b) ? b + '/tools/' + name : b + '/v1/tools/' + name;
}
function hashKey(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

const TTS = {
  voices: [], picked: null, token: 0, ready: false, speaking: false,
  last: null,                  // 最近朗读的句子，用于反馈上下文
  audio: null, audioUrl: null, dsCtrl: null, _finishCurrent: null,

  init() {
    const load = () => {
      const all = window.speechSynthesis ? speechSynthesis.getVoices() : [];
      this.voices = all.filter(v => /^en/i.test(v.lang));
      this.ready = this.voices.length > 0;
      this.picked = this.voices.find(v => v.voiceURI === settings.voiceURI) || this.pickBest();
      document.dispatchEvent(new Event('voices'));
    };
    if (!window.speechSynthesis) return;
    load();
    speechSynthesis.onvoiceschanged = load;
  },
  pickBest() {
    const pref = [/natural/i, /aria/i, /guy/i, /jenny/i, /sonia/i, /zira/i, /david/i];
    for (const p of pref) {
      const v = this.voices.find(v => p.test(v.name) && /en-US/i.test(v.lang));
      if (v) return v;
    }
    return this.voices.find(v => /en-US/i.test(v.lang)) || this.voices[0] || null;
  },
  /** 默认用主声音（客户）；alt=true 时换一个不同性别的声音（我方） */
  voiceFor(alt) {
    if (!alt || this.voices.length < 2) return this.picked;
    const isFemale = /aria|jenny|sonia|zira|female|samantha|karen|moira/i.test(this.picked ? this.picked.name : '');
    const want = isFemale ? /guy|david|mark|male|daniel|alex/i : /aria|jenny|zira|sonia|female|samantha/i;
    return this.voices.find(v => want.test(v.name)) || this.voices[0];
  },
  /** 本次该按什么顺序尝试朗读引擎；auto 会先系统后 DeepSeek（或反过来）并自动兜底 */
  engineOrder(opt) {
    const pref = opt.engine || settings.ttsEngine || 'auto';
    const hasSys = !!window.speechSynthesis;
    const hasDS = !!settings.key;
    if (pref === 'system') return ['system'];
    if (pref === 'deepseek') return ['deepseek'];
    // auto：有 Key 就优先 DeepSeek（手机自带 TTS 往往机械、不好听），失败再回退系统
    if (hasDS) return hasSys ? ['deepseek', 'system'] : ['deepseek'];
    if (hasSys && this.voices.length) return ['system'];
    return ['system'];
  },
  /** 固定训练句子的内置 Microsoft Natural 音频（与电脑版同源）；AI 动态回复不在其中 */
  bundleUrl(text, opt) {
    const v = opt.alt ? 'guy' : 'ava';
    const m = window.EN90_AUDIO && window.EN90_AUDIO[v];
    return (m && m[text]) || '';
  },
  speakBundle(text, opt, my) {
    const url = this.bundleUrl(text, opt);
    if (!url) return Promise.resolve('missing');
    return new Promise(resolve => {
      if (my !== this.token) return resolve('cancelled');
      let done = false, guard = null;
      const finish = how => {
        if (done) return;
        done = true;
        if (guard) clearTimeout(guard);
        if (this._finishCurrent === finish) this._finishCurrent = null;
        resolve(my === this.token ? how : 'cancelled');
      };
      this._finishCurrent = finish;
      const a = new Audio();
      this.audio = a;
      guard = setTimeout(() => finish('timeout'), Math.max(20000, text.length * 220 + 20000));
      a.onended = () => finish('end');
      a.onerror = () => finish('error');
      try {
        a.playbackRate = opt.rate != null ? opt.rate : Number(settings.rate) || 1;
        a.preservesPitch = true; a.mozPreservesPitch = true; a.webkitPreservesPitch = true;
      } catch (e) {}
      a.src = url;
      a.play().catch(() => finish('error'));
    });
  },
  stopSystem() { try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch (e) {} },
  stopAudio() {
    if (this.dsCtrl) { const c = this.dsCtrl; this.dsCtrl = null; try { c.abort(); } catch (e) {} }
    if (this.audio) {
      const a = this.audio; this.audio = null;
      try { a.onended = null; a.onerror = null; a.pause(); a.removeAttribute('src'); a.load(); } catch (e) {}
    }
    if (this.audioUrl) { const u = this.audioUrl; this.audioUrl = null; try { URL.revokeObjectURL(u); } catch (e) {} }
  },
  _settle(how) {
    const f = this._finishCurrent;
    this._finishCurrent = null;
    if (f) { try { f(how || 'cancelled'); } catch (e) {} }
  },
  cancel() {
    this.token++;
    this.speaking = false;
    this._settle('cancelled');
    this.stopSystem();
    this.stopAudio();
  },
  async speak(text, opt) {
    opt = opt || {};
    text = String(text == null ? '' : text);
    if (!text.trim()) return 'error';
    this._settle('cancelled');
    const my = ++this.token;
    this.last = { text, alt: !!opt.alt, at: Date.now() };
    this.speaking = true;
    this.stopSystem();
    this.stopAudio();
    const order = [];
    if (opt.onlyBundle) order.push('bundle');
    else if (!opt.noBundle && window.EN90_AUDIO) order.push('bundle');
    if (!opt.onlyBundle) order.push(...this.engineOrder(opt));
    let how = 'error';
    for (const eng of order) {
      if (my !== this.token) { how = 'cancelled'; break; }
      how = eng === 'bundle'
        ? await this.speakBundle(text, opt, my)
        : eng === 'deepseek'
          ? await this.speakDeepSeek(text, opt, my)
          : await this.speakSystem(text, opt, my);
      if (how === 'end' || how === 'cancelled') break;
      // 失败的引擎彻底收尾，再试下一个
      this.stopSystem();
      this.stopAudio();
    }
    if (my === this.token) {
      this.speaking = false;
      if (how === 'error' && !opt.quiet) toast('朗读失败：请检查网络或 API Key（设置里可切换朗读引擎）');
    }
    return how;
  },
  speakSystem(text, opt, my) {
    return new Promise(resolve => {
      if (!window.speechSynthesis) return resolve('error');
      if (my !== this.token) return resolve('cancelled');
      let done = false, guard = null;
      const finish = how => {
        if (done) return;
        done = true;
        if (guard) clearTimeout(guard);
        if (this._finishCurrent === finish) this._finishCurrent = null;
        resolve(my === this.token ? how : 'cancelled');
      };
      this._finishCurrent = finish;
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'en-US';
      u.rate = opt.rate != null ? opt.rate : Number(settings.rate) || 1;
      const v = opt.alt ? this.voiceFor(true) : this.picked;
      if (v) u.voice = v;
      guard = setTimeout(() => finish('timeout'), Math.max(7000, text.length * 110 + 3000));
      u.onend = () => finish('end');
      u.onerror = () => finish('error');
      try { speechSynthesis.speak(u); } catch (e) { finish('error'); }
    });
  },
  async dsBlob(text, voice, my) {
    const key = `https://en90-tts.local/${voice}/${hashKey(voice + '|' + text)}-${text.length}`;
    let cache = null;
    try {
      if (window.caches) {
        cache = await caches.open('en90-tts-v1');
        const hit = await cache.match(key);
        if (hit) return await hit.blob();
      }
    } catch (e) {}
    const ctrl = new AbortController();
    this.dsCtrl = ctrl;
    let res;
    try {
      res = await fetch(dsToolsUrl('tts'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + settings.key },
        body: JSON.stringify({ text, voice_id: voice, format: 'wav', filter_markdown: true }),
        signal: ctrl.signal,
      });
    } finally {
      if (this.dsCtrl === ctrl) this.dsCtrl = null;
    }
    if (!res.ok) {
      const t = await res.text().catch(() => '');
      throw new Error('TTS ' + res.status + ' ' + t.slice(0, 160));
    }
    const blob = await res.blob();
    try { if (cache) await cache.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/wav' } })); } catch (e) {}
    return blob;
  },
  async speakDeepSeek(text, opt, my) {
    if (!settings.key || !window.Audio) return 'error';
    const voice = opt.alt ? 'tide' : 'stella';
    let blob;
    try {
      blob = await this.dsBlob(text, voice, my);
    } catch (e) {
      if (my !== this.token || (e && e.name === 'AbortError')) return 'cancelled';
      return 'error';
    }
    if (my !== this.token) return 'cancelled';
    return await new Promise(resolve => {
      let done = false, guard = null;
      const finish = how => {
        if (done) return;
        done = true;
        if (guard) clearTimeout(guard);
        if (this._finishCurrent === finish) this._finishCurrent = null;
        resolve(my === this.token ? how : 'cancelled');
      };
      this._finishCurrent = finish;
      const a = new Audio();
      const url = URL.createObjectURL(blob);
      this.audio = a; this.audioUrl = url;
      guard = setTimeout(() => finish('timeout'), 30000 + text.length * 140);
      a.onended = () => finish('end');
      a.onerror = () => finish('error');
      try {
        a.playbackRate = opt.rate != null ? opt.rate : Number(settings.rate) || 1;
        a.preservesPitch = true; a.mozPreservesPitch = true; a.webkitPreservesPitch = true;
      } catch (e) {}
      a.src = url;
      a.play().catch(() => finish('error'));
    });
  },
};

/* ==================== 语音识别 ==================== */
function srErrText(e) {
  const s = String(e || '');
  if (s === 'not-allowed' || s === 'service-not-allowed') return '浏览器语音识别被拦截（' + s + '）。请在设置把「语音输入引擎」切到「自动」或「DeepSeek」';
  if (s === 'audio-capture') return '没有检测到麦克风';
  if (s === 'network') return '系统语音识别网络错误；可改用 DeepSeek';
  return s;
}

/** 把 Float32 单声道 PCM 编码为 DeepSeek ASR 接受的 16-bit WAV */
function encodeWav(chunks, length, rate) {
  const samples = Math.min(length, Math.floor(rate * 120));
  const buffer = new ArrayBuffer(44 + samples * 2);
  const view = new DataView(buffer);
  const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples * 2, true);
  let off = 44, written = 0;
  for (const c of chunks) {
    for (let i = 0; i < c.length && written < samples; i++, written++) {
      const x = Math.max(-1, Math.min(1, c[i]));
      view.setInt16(off, x < 0 ? x * 0x8000 : x * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

const SR = {
  rec: null, listening: false, uploading: false, mode: null, my: 0, ds: null, uploadCtrl: null,
  browserOK: !!(window.SpeechRecognition || window.webkitSpeechRecognition),
  get ok() {
    return this.browserOK || !!(settings.key && navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      && (window.AudioContext || window.webkitAudioContext));
  },
  engine(opt) {
    const pref = (opt && opt.engine) || settings.asrEngine || 'auto';
    const canDS = !!(settings.key && navigator.mediaDevices && navigator.mediaDevices.getUserMedia
      && (window.AudioContext || window.webkitAudioContext));
    if (pref === 'browser') return this.browserOK ? 'browser' : null;
    if (pref === 'deepseek') return canDS ? 'deepseek' : null;
    // auto：优先 DeepSeek，避免华为浏览器 SpeechRecognition 返回 not-allowed 的问题
    if (canDS) return 'deepseek';
    if (this.browserOK) return 'browser';
    return null;
  },
  start(opt) {
    opt = opt || {};
    this.cancel();
    const eng = this.engine(opt);
    if (eng === 'browser') return this.startBrowser(opt);
    if (eng === 'deepseek') return this.startDeepSeek(opt);
    toast('语音输入不可用：请先填 DeepSeek key，并允许麦克风');
    if (opt.onEnd) opt.onEnd('');
    return false;
  },
  startBrowser(opt) {
    const C = window.SpeechRecognition || window.webkitSpeechRecognition;
    const my = ++this.my;
    this.mode = 'browser';
    const r = new C();
    r.lang = 'en-US'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
    let finalTxt = '';
    r.onresult = ev => {
      if (my !== this.my) return;
      let interim = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        if (res.isFinal) finalTxt += res[0].transcript + ' ';
        else interim += res[0].transcript;
      }
      if (opt.onInterim) opt.onInterim(interim);
    };
    r.onerror = e => {
      if (my !== this.my) return;
      if (opt.onError) opt.onError(e.error);
    };
    r.onend = () => {
      if (my !== this.my) return;
      this.listening = false; this.rec = null;
      if (opt.onEnd) opt.onEnd(finalTxt.trim());
    };
    try { r.start(); } catch (e) { toast('识别启动失败：' + e.message); return false; }
    this.rec = r; this.listening = true;
    return true;
  },
  startDeepSeek(opt) {
    const my = ++this.my;
    this.mode = 'deepseek';
    this.listening = true;
    const st = {
      opt, my, ready: false, cancelled: false, ended: false,
      chunks: [], length: 0, rate: 16000, stream: null, owned: false,
      ctx: null, src: null, proc: null,
    };
    this.ds = st;
    (async () => {
      try {
        let stream = null, owned = false;
        // 与整场录音共用麦克风流，避免同时开两个采集源（部分手机只允许一个）
        if (typeof Rec !== 'undefined' && Rec.stream && Rec.stream.getAudioTracks().some(t => t.readyState === 'live')) {
          stream = Rec.stream;
        } else {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
          owned = true;
        }
        st.stream = stream; st.owned = owned;
        if (st.cancelled || my !== this.my) { if (owned) stream.getTracks().forEach(t => t.stop()); return; }
        let ctx;
        try { ctx = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 }); }
        catch (e) { ctx = new (window.AudioContext || window.webkitAudioContext)(); }
        st.ctx = ctx;
        st.rate = ctx.sampleRate || 16000;
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        st.src = src; st.proc = proc;
        proc.onaudioprocess = ev => {
          if (st.cancelled) return;
          const d = ev.inputBuffer.getChannelData(0);
          st.chunks.push(new Float32Array(d));
          st.length += d.length;
          if (st.length >= 120 * st.rate) setTimeout(() => { if (my === this.my && this.ds === st) this.stop(); }, 0);
        };
        src.connect(proc);
        proc.connect(ctx.destination);   // 只为让 ScriptProcessor 持续回调；输出是静音
        if (ctx.state === 'suspended') { try { await ctx.resume(); } catch (e) {} }
        if (st.cancelled || my !== this.my) { this.cleanupDS(st); return; }
        st.ready = true;
        if (opt.onStatus) opt.onStatus('录音中…（说完再点一下）');
      } catch (e) {
        if (my !== this.my || st.cancelled) return;
        this.cleanupDS(st);
        this.ds = null; this.listening = false;
        const msg = (e && e.name === 'NotAllowedError') ? '麦克风权限被拒绝' : ('麦克风打不开：' + ((e && e.message) || e));
        if (opt.onError) opt.onError(msg);
      }
    })();
    return true;
  },
  cleanupDS(st) {
    if (!st) return;
    st.cancelled = true;
    if (st.proc) { try { st.proc.onaudioprocess = null; st.proc.disconnect(); } catch (e) {} }
    if (st.src) { try { st.src.disconnect(); } catch (e) {} }
    if (st.ctx) { try { st.ctx.close(); } catch (e) {} }
    if (st.owned && st.stream) { try { st.stream.getTracks().forEach(t => t.stop()); } catch (e) {} }
    st.ready = false;
  },
  stop() {
    if (this.mode === 'deepseek' && this.ds) {
      const st = this.ds;
      this.ds = null;
      this.listening = false;
      if (!st.ready) {
        this.cleanupDS(st);
        if (st.opt.onEnd) st.opt.onEnd('');
        return;
      }
      const wav = st.length ? encodeWav(st.chunks, st.length, st.rate) : null;
      this.cleanupDS(st);
      if (!wav) {
        if (st.opt.onError) st.opt.onError('没有录到声音');
        return;
      }
      if (st.opt.onStatus) st.opt.onStatus('识别中…');
      const ctrl = new AbortController();
      this.uploadCtrl = ctrl;
      this.uploading = true;
      (async () => {
        try {
          const form = new FormData();
          form.append('file', new Blob([wav], { type: 'audio/wav' }), 'recording.wav');
          const res = await fetch(dsToolsUrl('asr'), {
            method: 'POST',
            headers: { 'Authorization': 'Bearer ' + settings.key },
            body: form,
            signal: ctrl.signal,
          });
          if (!res.ok) {
            const t = await res.text().catch(() => '');
            throw new Error('ASR ' + res.status + ' ' + t.slice(0, 160));
          }
          const j = await res.json();
          const txt = ((j && j.text) || '').trim();
          if (st.opt.onEnd) st.opt.onEnd(txt);
        } catch (e) {
          if (e && e.name === 'AbortError') return;
          if (st.opt.onError) st.opt.onError('语音识别失败：' + ((e && e.message) || e));
        } finally {
          if (this.uploadCtrl === ctrl) {
            this.uploadCtrl = null;
            this.uploading = false;
          }
        }
      })();
      return;
    }
    if (this.mode === 'browser' && this.rec) {
      const r = this.rec;
      this.rec = null;
      try { r.stop(); } catch (e) {}
    }
    this.listening = false;
  },
  cancel() {
    this.my++;
    if (this.rec) { const r = this.rec; this.rec = null; try { r.abort ? r.abort() : r.stop(); } catch (e) {} }
    if (this.ds) { const st = this.ds; this.ds = null; this.cleanupDS(st); }
    if (this.uploadCtrl) { try { this.uploadCtrl.abort(); } catch (e) {} this.uploadCtrl = null; }
    this.uploading = false;
    this.listening = false;
    this.mode = null;
  },
};

/* ==================== 录音 ==================== */
const Rec = {
  stream: null, mr: null, chunks: [], url: null, blob: null, t0: 0,
  async start() {
    if (this.mr) await this.stop(true);
    this.blob = null;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    this.chunks = [];
    this.mr = new MediaRecorder(this.stream);
    this.mr.ondataavailable = e => { if (e.data.size) this.chunks.push(e.data); };
    this.mr.start();
    this.t0 = Date.now();
  },
  stop(silent) {
    return new Promise(resolve => {
      const done = () => {
        if (this.stream) this.stream.getTracks().forEach(t => t.stop());
        this.stream = null; this.mr = null;
        resolve(silent ? null : { blob: this.blob, url: this.url, ms: Date.now() - this.t0 });
      };
      if (!this.mr) return done();
      this.mr.onstop = () => {
        this.blob = new Blob(this.chunks, { type: 'audio/webm' });
        if (this.url) URL.revokeObjectURL(this.url);
        this.url = URL.createObjectURL(this.blob);
        done();
      };
      try { this.mr.stop(); } catch (e) { done(); }
    });
  },
  download(name) {
    if (!this.url) return toast('还没有录音');
    const a = document.createElement('a');
    a.href = this.url; a.download = name || ('rec-' + todayKey() + '.webm');
    a.click();
  },
};

/* ==================== 段落定义 ==================== */
const SEGS = [
  { id: 'a', n: 'A', name: '块→义测速', time: '09:30–09:50', min: 20, desc: '听到就出中文义。不查、不重听、不回退' },
  { id: 'b', n: 'B', name: '三点复述', time: '09:50–10:10', min: 20, desc: '听一遍对话，用英文说三点，录音' },
  { id: 'c', n: 'C', name: '丢词继续', time: '10:10–10:25', min: 15, desc: '漏一个词不停，只抓四要素' },
  { id: 'd', n: 'D', name: '预测', time: '10:30–10:55', min: 25, desc: '先猜下一句，再验证。别逐词听' },
  { id: 'e', n: 'E', name: '跟读', time: '10:55–11:25', min: 30, desc: '唯一允许看稿的一段' },
  { id: 'f', n: 'F', name: '记录', time: '11:25–11:30', min: 5, desc: '填数字、存录音' },
];
const MODES = {
  full:  { label: '120 完整', segs: ['a', 'b', 'c', 'd', 'e', 'f'], blocks: 12, retell: 90 },
  std:   { label: '70 标准',  segs: ['a', 'b', 'c', 'd', 'f'],        blocks: 12, retell: 90 },
  light: { label: '25 降载',  segs: ['a', 'b', 'c', 'f'],             blocks: 8,  retell: 60 },
};
function mode() { return MODES[settings.mode] || MODES.full; }
function visibleSegs() { return SEGS.filter(s => mode().segs.includes(s.id)); }

/* ==================== 日志 ==================== */
function getLog(d) { const all = store.get('logs', {}); return all[d] || null; }
function setLog(d, patch) {
  const all = store.get('logs', {});
  all[d] = Object.assign({ date: d, day: dayIndex() }, all[d] || {}, patch);
  store.set('logs', all);
  return all[d];
}
function dlgFor(offset) {
  const i = ((dayIndex() - 1 + offset) % DATA.dialogues.length + DATA.dialogues.length) % DATA.dialogues.length;
  return DATA.dialogues[i];
}
function pickBlocks(n, seedOffset) {
  const pool = [];
  DATA.listen.forEach(g => g.items.forEach(it => pool.push({ en: it[0], zh: it[1], g: g.g })));
  const seed = (dayIndex() * 7919 + (seedOffset || 0) * 104729) % 99991;
  let s = seed;
  const rnd = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n);
}

/* ==================== 轮转：按「最久没练」选题 ==================== */
function seenGet() { return store.get('seen', {}); }
function seenTouch(items) {
  const s = seenGet(), t = Date.now();
  items.forEach(it => { const k = (typeof it === 'string') ? it : (it && it.en); if (k) s[k] = t; });
  store.set('seen', s);
}
/** 从池子里取 n 个最久没练的（没练过的最优先） */
function leastSeen(pool, n) {
  const s = seenGet();
  return pool.slice()
    .map(p => ({ p, t: s[p.en] || 0 }))
    .sort((a, b) => (a.t - b.t) || (Math.random() - 0.5))
    .slice(0, n)
    .map(x => x.p);
}

/* ==================== 卡点本（间隔复习） ==================== */
function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + n);
  return todayKey(d);
}
function reviewGet() { return store.get('review', {}); }
function reviewAdd(items) {
  const r = reviewGet(), t = todayKey();
  items.forEach(it => {
    const k = (it && it.en || '').trim();
    if (!k) return;
    if (!r[k]) r[k] = { zh: it.zh || '', seen: 0, pass: 0, miss: 0, added: t, due: t };
    else if (it.zh && !r[k].zh) r[k].zh = it.zh;
  });
  store.set('review', r);
}
function reviewDue(n) {
  const r = reviewGet(), t = todayKey();
  return Object.keys(r).map(k => Object.assign({ en: k }, r[k]))
    .filter(x => !x.due || x.due <= t)
    .sort((a, b) => (b.miss - a.miss) || (a.pass - b.pass))
    .slice(0, n);
}
function reviewMark(en, ok) {
  const r = reviewGet(), it = r[en];
  if (!it) return;
  it.seen++;
  if (ok) { it.pass++; it.due = addDays(todayKey(), it.pass >= 3 ? 7 : it.pass >= 2 ? 3 : 1); }
  else { it.miss++; it.due = todayKey(); }
  store.set('review', r);
}
function reviewAll() { const r = reviewGet(); return Object.keys(r).map(k => Object.assign({ en: k }, r[k])); }

/* ==================== 路由 ==================== */
const VIEWS = { today: '今日', assess: '测评', read: '精读', words: '生词本', check: '体检', lib: '素材库', chat: '对话', log: '日志', feedback: '反馈', setup: '设置' };
const DRILL_VIEW = 'drill';
let currentView = 'today';
let currentDrill = null;
let lastContextSnapshot = '';
let lastViewSnapshot = '';
let stopFn = null; // 当前 drill 的清理函数

function nav(to) {
  if (stopFn) { try { stopFn(); } catch (e) {} stopFn = null; }
  if (to === 'feedback' && currentView !== 'feedback') {
    lastContextSnapshot = feedbackContextNow();
    lastViewSnapshot = currentView === DRILL_VIEW && currentDrill
      ? (currentDrill.title + (currentDrill.sub ? ' / ' + currentDrill.sub : ''))
      : (VIEWS[currentView] || currentView || '');
  }
  TTS.cancel(); SR.cancel();
  currentView = to;
  if (to !== DRILL_VIEW) currentDrill = null;
  const target = (to in VIEWS || to === DRILL_VIEW) ? to : 'today';
  $$('.view').forEach(v => v.classList.remove('on'));
  const el = $('#v-' + target);
  if (el) el.classList.add('on');
  if (to in VIEWS && !/^#import=/.test(location.hash || '') && location.hash !== '#' + to) history.replaceState(null, '', '#' + to);
  renderNav();
  if (to === 'today') renderToday();
  else if (to === 'assess') renderAssess();
  else if (to === 'read') renderRead();
  else if (to === 'words') renderWords();
  else if (to === 'check') renderCheck();
  else if (to === 'lib') renderLib();
  else if (to === 'chat') renderChat();
  else if (to === 'log') renderLog();
  else if (to === 'feedback') renderFeedback();
  else if (to === 'setup') renderSetup();
}
function renderNav() {
  const items = [['today', '今日'], ['assess', '测评'], ['read', '精读'], ['words', '生词本'], ['check', '体检'], ['lib', '素材库'], ['chat', '对话'], ['log', '日志'], ['feedback', '反馈'], ['setup', '设置']];
  $('#nav').innerHTML = items.map(([k, v]) =>
    `<button data-go="${k}" class="${currentView === k || (currentView === DRILL_VIEW && k === 'today') ? 'on' : ''}">${v}</button>`
  ).join('');
  $$('#nav button').forEach(b => b.onclick = () => nav(b.dataset.go));
}
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]');
  if (g) nav(g.dataset.go);
});
window.addEventListener('hashchange', () => {
  const raw = location.hash || '';
  if (raw.startsWith('#import=')) { consumeImportLink(); return; }
  const h = raw.replace('#', '');
  if (h && h !== currentView && (h in VIEWS)) nav(h);
});

/* ==================== 意见反馈本（只存本机） ==================== */
function feedbackList() {
  const a = store.get('feedback', []);
  return Array.isArray(a) ? a : [];
}
function feedbackContextNow() {
  const parts = [];
  if (currentView === DRILL_VIEW && currentDrill) {
    parts.push('训练：' + currentDrill.title + (currentDrill.sub ? ' / ' + currentDrill.sub : ''));
  } else {
    parts.push('页面：' + (VIEWS[currentView] || currentView || ''));
  }
  const last = TTS.last;
  if (last && last.text && Date.now() - last.at < 30 * 60 * 1000) {
    parts.push('最近播放：' + last.text + (last.alt ? '（我方）' : '（客户）'));
  }
  return parts.join('\n');
}
function feedbackTime(iso) {
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleString('zh-CN', { hour12: false });
}
function feedbackMarkdown(list) {
  const arr = list || feedbackList();
  let md = '# EN90 意见反馈\n\n';
  md += '- 导出时间：' + feedbackTime(new Date().toISOString()) + '\n';
  md += '- 应用版本：' + APP_VERSION + '\n';
  md += '- 页面地址：' + location.origin + location.pathname + '\n';
  md += '- 设备：' + navigator.userAgent + '\n';
  md += '- 共 ' + arr.length + ' 条\n\n';
  arr.forEach((f, i) => {
    md += '## ' + (i + 1) + '. ' + feedbackTime(f.at) + ' · ' + (f.sev || '体验') + '\n\n';
    md += '- 页面/训练：' + (f.view || '') + '\n';
    if (f.context) md += '- 上下文：\n\n```\n' + f.context + '\n```\n\n';
    md += '**发生了什么**\n\n' + (f.text || '') + '\n\n';
    if (f.want) md += '**希望怎么改**\n\n' + f.want + '\n\n';
    md += '---\n\n';
  });
  return md;
}
async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(okMsg || '已复制');
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.left = '-9999px'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e2) {}
    ta.remove();
    toast(ok ? (okMsg || '已复制') : '复制失败，请长按选择文字');
    return ok;
  }
}
function downloadTextFile(name, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { try { URL.revokeObjectURL(a.href); a.remove(); } catch (e) {} }, 800);
}

function renderFeedback() {
  const v = $('#v-feedback');
  const list = feedbackList();
  const ctx = lastContextSnapshot || feedbackContextNow();
  const sevOpts = ['体验小问题', '影响使用', '挡住练习'];
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <div><h1 style="margin:0">意见反馈</h1>
      <small>学习时发现问题就随手记一条。只保存在这台手机；攒够后复制/导出给我，我据此改版。</small></div>
      <span class="pill">v${esc(APP_VERSION)}</span>
    </div>
    <div class="card">
      <h3>记一条新反馈</h3>
      <label class="fld"><span>自动带上的上下文（可修改）</span>
        <textarea id="fbCtx" rows="2">${esc(ctx)}</textarea></label>
      <label class="fld"><span>发生了什么 / 哪里不对</span>
        <textarea id="fbText" rows="3" placeholder="例：点「再听」时第二句被第一句打断了"></textarea></label>
      <label class="fld"><span>你希望改成什么样（可选）</span>
        <textarea id="fbWant" rows="2" placeholder="例：同一时间只播一句，播完才能播下一句"></textarea></label>
      <label class="fld"><span>严重程度</span>
        <select id="fbSev">${sevOpts.map(x => `<option>${x}</option>`).join('')}</select></label>
      <div class="row">
        <button class="btn primary" id="fbAdd">保存这条反馈</button>
        <small>保存后不会自动上传，只有你导出/分享才会离开手机。</small>
      </div>
    </div>
    <div class="card">
      <div class="row between" style="margin-bottom:8px">
        <h3 style="margin:0">已记录 <span class="pill">${list.length} 条</span></h3>
        <div class="row">
          <button class="btn sm" id="fbCopy" ${list.length ? '' : 'disabled'}>复制全部</button>
          <button class="btn sm" id="fbShare" ${list.length ? '' : 'disabled'}>分享/发送</button>
          <button class="btn sm ghost" id="fbMd" ${list.length ? '' : 'disabled'}>导出 Markdown</button>
          <button class="btn sm ghost" id="fbJson" ${list.length ? '' : 'disabled'}>导出 JSON</button>
        </div>
      </div>
      ${list.length ? `<div class="fb-list">${list.map((f, i) => `
        <div class="fb-item">
          <div class="row between">
            <small style="color:var(--dim)">${feedbackTime(f.at)} · ${esc(f.sev || '体验')}</small>
            <button class="btn sm ghost" data-fbdel="${i}" title="删除">删除</button>
          </div>
          <div class="fb-view">${esc(f.view || '')}</div>
          ${f.context ? `<pre class="fb-ctx">${esc(f.context)}</pre>` : ''}
          <div class="fb-text">${esc(f.text || '')}</div>
          ${f.want ? `<div class="fb-want"><b>希望：</b>${esc(f.want)}</div>` : ''}
        </div>`).join('')}</div>` : '<p><small>还没有反馈。练的时候遇到任何别扭的地方，都可以回来记一条。</small></p>'}
      ${list.length ? '<div class="row" style="margin-top:10px"><button class="btn sm ghost" id="fbClear">清空全部反馈</button></div>' : ''}
    </div>
    <div class="warnbox">
      <b>反馈怎么变成修改：</b>在这里点「复制全部」或「导出 Markdown」，把内容发给 AI。我读完改代码并发布新版本；你手机联网重新打开这个网址就会更新，学习记录还在。旅行期间可以离线记事，但 AI 要等电脑可用时才能看到并修改。
    </div>`;

  $('#fbAdd').onclick = () => {
    const text = $('#fbText').value.trim();
    if (!text) { toast('先写一下发生了什么'); return; }
    const ctxNow = $('#fbCtx').value.trim();
    const item = {
      id: 'fb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString(),
      view: lastViewSnapshot || (currentView === DRILL_VIEW && currentDrill ? (currentDrill.title + (currentDrill.sub ? ' / ' + currentDrill.sub : '')) : (VIEWS[currentView] || currentView)),
      context: ctxNow,
      text,
      want: $('#fbWant').value.trim(),
      sev: $('#fbSev').value,
      appVersion: APP_VERSION,
    };
    const cur = feedbackList();
    cur.unshift(item);
    store.set('feedback', cur);
    toast('已保存到本机');
    renderFeedback();
  };
  $$('[data-fbdel]').forEach(b => b.onclick = () => {
    const i = +b.dataset.fbdel;
    const arr = feedbackList();
    if (!arr[i]) return;
    if (!confirm('删除这条反馈？')) return;
    arr.splice(i, 1);
    store.set('feedback', arr);
    renderFeedback();
  });
  const cl = $('#fbClear');
  if (cl) cl.onclick = () => {
    if (!confirm('清空所有反馈？不可恢复。')) return;
    store.set('feedback', []);
    renderFeedback();
  };
  const copyBtn = $('#fbCopy');
  if (copyBtn) copyBtn.onclick = () => copyText(feedbackMarkdown(), '全部反馈已复制（Markdown）');
  const shareBtn = $('#fbShare');
  if (shareBtn) shareBtn.onclick = async () => {
    const text = feedbackMarkdown();
    if (navigator.share) {
      try { await navigator.share({ title: 'EN90 意见反馈', text }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(text, '当前浏览器不支持系统分享，已复制到剪贴板');
  };
  const mdBtn = $('#fbMd');
  if (mdBtn) mdBtn.onclick = () => downloadTextFile('en90-feedback-' + todayKey() + '.md', feedbackMarkdown(), 'text/markdown;charset=utf-8');
  const jsonBtn = $('#fbJson');
  if (jsonBtn) jsonBtn.onclick = () => downloadTextFile('en90-feedback-' + todayKey() + '.json', JSON.stringify({ appVersion: APP_VERSION, at: new Date().toISOString(), items: feedbackList() }, null, 2), 'application/json;charset=utf-8');
}

/* ==================== 体检：找到断点 ==================== */
function renderCheck() {
  const v = $('#v-check');
  const lv = settings.level;
  const lvTxt = (lv === null || lv === undefined) ? '<span class="pill warn">还没测</span>'
    : lv === 0 ? '<span class="pill bad">连 T1 都卡</span>'
    : `<span class="pill ok">起点 L${lv}</span>`;
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <div><h1 style="margin:0">断点体检</h1>
      <small>4 档 × 6 句。找到你能过的最高一档——那就是你的起点。</small></div>
      ${lvTxt}
    </div>
    <div class="card">
      <div class="warnbox" style="margin-bottom:14px">
        唯一的规则：<b>每档给够时间</b>（T1 给 4 秒，越往上越短）。<br>
        反应过来就按 <b>J</b>，卡住就按 <b>K</b>。<b>卡住不许重听</b>——我要的是你第一次的真实反应。
      </div>
      <div class="stage" id="cStage">
        <div class="big" id="cMain">点下面开始</div>
        <div class="hint" id="cHint">从 T1 开始。T1 应该全过；如果 T1 都卡，那问题不在难度，我们换方向。</div>
      </div>
      <div class="bar" style="margin:14px 0"><i id="cBar" style="width:0%"></i></div>
      <div class="row between"><small id="cProg"></small><small id="cLive"></small></div>
      <div class="keys"><button class="btn primary lg" id="cStart">开始（约 6 分钟）</button></div>
      <div class="keys hidden" id="cKeys">
        <div class="k j" id="cJ"><span class="cap">J</span> 过了</div>
        <div class="k k" id="cK"><span class="cap">K</span> 卡住</div>
      </div>
    </div>
    <div class="card hidden" id="cRes"></div>`;

  const stMain = () => $('#cMain'), stHint = () => $('#cHint');
  let ti = 0, ii = 0, marks = [], t0 = 0, timer = null, running = false, results = [];

  function show(m, h, cls) {
    const a = stMain(), b = stHint();
    if (!a) return;
    a.textContent = m; a.className = 'big' + (cls ? ' ' + cls : '');
    b.textContent = h || '';
  }

  async function next() {
    if (!running) return;
    const t = DATA.tiers[ti];
    if (ii >= t.items.length) return endTier();
    const it = t.items[ii];
    $('#cProg').textContent = `${t.name} · ${ii + 1}/${t.items.length} · 允许 ${(t.thr / 1000).toFixed(1)} 秒`;
    $('#cBar').style.width = ((ti * 6 + ii) / 24 * 100) + '%';
    show('🔊', '听…');
    const how = await TTS.speak(it[0], { rate: settings.rate });
    if (!running || how === 'cancelled') return;
    t0 = performance.now();
    show('？', '说出中文意思 → J 过了 / K 卡住');
    clearTimeout(timer);
    timer = setTimeout(() => answer('timeout'), t.thr * 2);
  }

  function answer(kind) {
    if (!running || !t0) return;
    clearTimeout(timer);
    const t = DATA.tiers[ti];
    const dt = Math.round(performance.now() - t0);
    t0 = 0;
    const stuck = kind !== 'j' || dt > t.thr;
    marks.push({ en: t.items[ii][0], zh: t.items[ii][1], dt, stuck });
    $('#cLive').textContent = `${stuck ? '卡' : '过'} · ${dt}ms`;
    show(t.items[ii][0], t.items[ii][1]);
    ii++;
    setTimeout(() => { if (running) next(); }, stuck ? 1500 : 850);
  }

  function endTier() {
    const t = DATA.tiers[ti];
    const pass = marks.filter(m => !m.stuck).length;
    results.push({ tier: t.id, name: t.name, pass, total: marks.length, marks: marks.slice() });
    const ok = pass >= 4;
    marks = []; ii = 0;
    if (ok && ti < DATA.tiers.length - 1) {
      show(`${t.name} 过：${pass}/6`, `进入下一档 ${DATA.tiers[ti + 1].name}`, 'pulse');
      ti++;
      setTimeout(() => { if (running) next(); }, 1400);
    } else if (ok) {
      finish(4);
    } else {
      finish(ti);   // 0 = 连 T1 都过不了
    }
  }

  function finish(level) {
    running = false;
    clearTimeout(timer);
    $('#cKeys').classList.add('hidden');
    $('#cStart').classList.remove('hidden');
    $('#cStart').textContent = '重新测一次';
    $('#cBar').style.width = '100%';
    settings.level = level;
    store.set('settings', settings);
    results.forEach(x => reviewAdd(x.marks.filter(m => m.stuck).map(m => ({ en: m.en, zh: m.zh }))));
    const t = DATA.tiers[Math.min(level, 4) - 1];
    const advice = level === 0
      ? '连 T1 都卡，说明不是难度问题——是"声音→意思"这条线还没接上。起点用<b>预热词块</b>（36 个售前最小砖块），A 段会自动切过去。'
      : level >= 3
      ? '你已经能处理带数字和条件的句子，可以直接用<b>会议对话</b>做 B/C/D。'
      : `起点是 <b>${t ? t.name : ''}</b>。B/C/D（整段对话）先别做，现在做那个只会挫败；先只做 A 段 + 预热词块。`;
    const r = $('#cRes');
    r.classList.remove('hidden');
    r.innerHTML = `
      <h3>结论：起点 L${level}</h3>
      <p style="font-size:15px;margin:8px 0">${advice}</p>
      <table><thead><tr><th>档</th><th>过了</th><th>卡住的原句</th></tr></thead><tbody>
        ${results.map(x => `<tr>
          <td class="nowrap">${x.name}</td>
          <td class="num">${x.pass}/${x.total}</td>
          <td style="color:var(--dim);font-size:12.5px">${x.marks.filter(m => m.stuck).map(m => esc(m.en)).join('<br>') || '—'}</td>
        </tr>`).join('')}
      </tbody></table>
      <div class="row" style="margin-top:14px">
        <button class="btn primary" data-go="a">去 A 段（用 L${level} 的材料）</button>
        <button class="btn ghost" data-go="today">回今日</button>
      </div>
      <p style="margin-top:10px"><small>卡住的原句就是你真正的短板。把它们抄下来，明天开头先回听这几句。</small></p>`;
    show(`完成`, `起点 L${level}`, '');
  }

  $('#cJ').onclick = () => answer('j');
  $('#cK').onclick = () => answer('k');
  $('#cStart').onclick = () => {
    if (running) return;
    running = true; ti = 0; ii = 0; marks = []; results = [];
    $('#cStart').classList.add('hidden');
    $('#cKeys').classList.remove('hidden');
    $('#cRes').classList.add('hidden');
    next();
  };
  const onKey = e => {
    if (!running) return;
    const k = e.key.toLowerCase();
    if (k === 'j') { e.preventDefault(); answer('j'); }
    if (k === 'k') { e.preventDefault(); answer('k'); }
  };
  document.addEventListener('keydown', onKey);
  stopFn = () => { running = false; clearTimeout(timer); TTS.cancel(); document.removeEventListener('keydown', onKey); };
}

/* ==================== 今日 ==================== */
function renderToday() {
  const d = todayKey(), log = getLog(d), mi = dayIndex();
  const segs = visibleSegs();
  const done = k => !!(log && log.done && log.done[k]);
  const nDone = segs.filter(s => done(s.id)).length;
  const rate = log && log.a ? log.a.rate : null;

  const lvNow = settings.level;
  const _g = glossGet();
  const _allEn = [];
  DATA.listen.forEach(gr => gr.items.forEach(it => _allEn.push(it[0])));
  const glossDone = _allEn.filter(e => (_g[e] || 0) >= 1).length;
  const holdBack = (glossDone < 30) || (lvNow !== null && lvNow !== undefined && lvNow < 3);
  const isHold = id => holdBack && ['b', 'c', 'd', 'e'].includes(id);
  const lvLabel = (lvNow === null || lvNow === undefined) ? '未体检'
    : lvNow === 0 ? 'L0 预热词块'
    : 'L' + lvNow + ' · ' + (DATA.tiers[lvNow - 1] ? DATA.tiers[lvNow - 1].name : '');

  $('#v-today').innerHTML = `
  <div class="row between" style="margin-bottom:14px">
    <div>
      <h1>Day ${mi} <small style="font-weight:400">· ${d} · ${new Date().toLocaleDateString('zh-CN', { weekday: 'long' })}</small></h1>
      <small>完成 ${nDone}/${segs.length} 段</small>
    </div>
    <div class="row">
      <select id="modeSel" style="width:auto">
        ${Object.keys(MODES).map(k => `<option value="${k}" ${settings.mode === k ? 'selected' : ''}>${MODES[k].label}</option>`).join('')}
      </select>
      <button class="btn sm ghost" data-go="feedback" title="记一条体验反馈">✎ 反馈</button>
    </div>
  </div>

  ${(Object.keys(wordsGet()).length + Object.keys(glossGet()).length + Object.keys(store.get('logs', {})).length + Object.keys(store.get('vocab', {})).length) === 0
    ? `<div class="warnbox" style="margin-bottom:12px">这台手机还没有学习记录。<button class="btn sm primary" data-go="setup" style="margin-left:6px">导入电脑进度</button></div>`
    : ''}

  <div class="card hi" style="border-color:#2a4a6b">
    <div class="row between" style="margin-bottom:8px">
      <h3 style="margin:0">今日目标</h3>
      <small>${(() => {
        const c = countsToday();
        const done = wordsDoneToday(), total = wordsTodayTotal();
        const items = [
          { n: c.t || 0, g: DAILY_GOAL.t, m: 3 },
          { n: c.l || 0, g: DAILY_GOAL.l, m: 4 },
          { n: c.r || 0, g: DAILY_GOAL.r, m: 5 },
          { n: c.s || 0, g: DAILY_GOAL.s, m: 4 },
          { n: done, g: total, m: 0.35 },
          { n: c.m || 0, g: DAILY_GOAL.m, m: 5 },
          { n: c.p || 0, g: DAILY_GOAL.p, m: 8 },
          { n: c.a || 0, g: DAILY_GOAL.a, m: 5 },
        ];
        let mins = 0; items.forEach(x => { mins += Math.max(0, x.g - x.n) * x.m; });
        return mins > 0 ? ('还剩约 ' + Math.round(mins) + ' 分钟') : '今天的量做完了';
      })()}</small>
    </div>
    <div class="grid" style="grid-template-columns:1fr 1fr;gap:8px">
      ${(() => {
        const c = countsToday();
        const done = wordsDoneToday(), total = wordsTodayTotal();
        const rows = [
          { k: 't', name: '精读验收', n: c.t || 0, g: DAILY_GOAL.t, unit: '次' },
          { k: 'l', name: '听句选义', n: c.l || 0, g: DAILY_GOAL.l, unit: '组' },
          { k: 'r', name: '听短段', n: c.r || 0, g: DAILY_GOAL.r, unit: '组' },
          { k: 's', name: '说 · 中译英', n: c.s || 0, g: DAILY_GOAL.s, unit: '组' },
          { k: 'v', name: '生词复习', n: done, g: total, unit: '个' },
          { k: 'm', name: '速记', n: c.m || 0, g: DAILY_GOAL.m, unit: '组' },
          { k: 'p', name: '压时间', n: c.p || 0, g: DAILY_GOAL.p, unit: '组' },
          { k: 'a', name: 'A 段', n: c.a || 0, g: DAILY_GOAL.a, unit: '组' },
        ];
        return rows.map(r => `<div style="border:1px solid var(--line);border-radius:8px;padding:7px 10px;background:var(--bg)">
          <div class="row between">
            <small>${r.name}</small>
            <small class="num ${r.n >= r.g ? 'pill ok' : ''}" style="font-family:var(--mono)">${r.n}/${r.g}</small>
          </div>
          <div class="bar" style="margin-top:4px"><i style="width:${r.g ? Math.min(100, r.n / r.g * 100) : 0}%"></i></div>
        </div>`).join('');
      })()}
    </div>
    <p style="margin:8px 0 0"><small>每天固定这么多，做完就算今天过关。<b>超出不限，但不能低于目标。</b></small></p>
  </div>

  <div class="card hi" style="border-color:#2f4a6d">
    <div class="row between">
      <div>
        <h3 style="margin:0">第 0 步 · 水平测评</h3>
        <small style="color:var(--dim)">52 题 / 20 分钟。测完才有资格谈"练什么"——之前三次都是猜的。</small>
      </div>
      <button class="btn primary" data-go="assess">${store.get('assess', null) ? '再测一次' : '开始测评'}</button>
    </div>
  </div>

  <div class="card hi" style="border-color:#6b5320">
    <div class="row between">
      <div>
        <h3 style="margin:0">第 1 步 · 精读（今天先做这个）</h3>
        <div class="bignum" style="font-size:34px;margin:6px 0">${glossDone}<span class="unit">/ 60 句读懂</span></div>
        <small style="color:var(--dim)">读都读不懂的句子，听多少遍都没用。先把意思拿回来。</small>
      </div>
      <button class="btn primary" data-go="read">去精读</button>
    </div>
    <div class="bar" style="margin-top:10px"><i style="width:${glossDone / 60 * 100}%"></i></div>
  </div>

  <div class="card hi">
    <div class="row between">
      <div>
        <h3>A 段 · 每分钟块数</h3>
        <div class="${rate ? 'bignum' : 'bignum empty'}" ${rate ? '' : 'style="font-size:26px;letter-spacing:0"'}>${rate ? rate.toFixed(1) : '未测'}<span class="unit">${rate ? '块 / 分钟' : ''}</span></div>
      </div>
      <div style="text-align:right">
        ${log && log.a
          ? `<div class="pill ok">秒出 ${log.a.instant}/${log.a.total}</div>
             <div style="margin-top:6px"><small>中位反应 ${log.a.median} ms</small></div>`
          : `<small>还没测。这是唯一能告诉你<br>“在不在前进”的数字。</small>`}
      </div>
    </div>
  </div>

  <div class="card tight" style="border-color:#2f4a6d">
    <div class="row between">
      <small>当前难度：<b>${lvLabel}</b>${holdBack ? ' · 整段对话先别做' : ''}</small>
      <button class="btn sm ghost" data-go="check">${(lvNow === null || lvNow === undefined) ? '先做 10 分钟体检 →' : '重新体检'}</button>
    </div>
    ${(lvNow !== null && lvNow !== undefined && lvNow <= 2) ? `
    <div style="margin-top:8px"><small>今天加做 5 分钟：<a href="#" data-go="lib">素材库 → 预热词块</a>，过一遍再去 A 段。那些砖头就是 T2 缺的东西。</small></div>` : ''}
    ${location.protocol === 'file:' ? `
    <div style="margin-top:8px"><small style="color:var(--bad)">⚠ 你是 file:// 打开的：录音和语音识别可能被拦。练习不受影响，但「对话」要双击 启动.cmd 从 localhost 打开。</small></div>` : ''}
  </div>

  <div class="card">
    ${segs.map(s => `
      <div class="seg ${done(s.id) ? 'done' : ''}">
        <div class="seg-time">${s.time}</div>
        <div>
          <div class="seg-name">${s.n} · ${s.name} ${done(s.id) ? '<span class="pill ok">完成</span>' : ''}${isHold(s.id) ? '<span class="pill warn">现在做不了，先别碰</span>' : ''}</div>
          <div class="seg-desc">${s.desc} · ${s.min} 分钟</div>
        </div>
        <div class="seg-act"><button class="btn sm ${isHold(s.id) ? 'ghost' : 'primary'}" data-drill="${s.id}">开始</button></div>
      </div>`).join('')}
    <div class="row" style="margin-top:6px">
      <small>今天用到的对话：<b>${dlgFor(0).title}</b>（B）／<b>${dlgFor(1).title}</b>（C）／<b>${dlgFor(2).title}</b>（D＋跟读）</small>
    </div>
  </div>

  <div class="card tight" style="border-color:#2f4a6d">
    <div class="row between">
      <div>
        <small><b>听 · 听句选义</b> —— 只播英文，四选一，自动判分。</small>
        <div><small style="color:var(--dim)">这是 B 段下面的一级台阶：听懂了单句，才谈得上整段。</small></div>
      </div>
      <button class="btn sm primary" data-drill="l">开始</button>
    </div>
  </div>

  <div class="card tight" style="border-color:#2f4a6d">
    <div class="row between">
      <div>
        <small><b>听 · 听短段</b> —— 2–3 句连起来听，回答一个问题。</small>
        <div><small style="color:var(--dim)">单句稳了之后上这一级。再往上才是 B 段整段。</small></div>
      </div>
      <button class="btn sm primary" data-drill="r">开始</button>
    </div>
  </div>

  <div class="card tight" style="border-color:#2f6b52">
    <div class="row between">
      <div>
        <small><b>说 · 中译英</b> —— 看中文，出声说英文，再对标准说法。</small>
        <div><small style="color:var(--dim)">测评说你的理解够了（听句 7/9），卡的是产出。这一段只练说。8 句一组。</small></div>
      </div>
      <button class="btn sm primary" data-drill="s">开始</button>
    </div>
  </div>

  <div class="card tight" style="border-color:#2f4a6d">
    <div class="row between">
      <div>
        <small><b>精读验收</b> —— 12 题，看/听英文选意思，自动判分。</small>
        <div><small style="color:var(--dim)">通过线 10/12。这是检验"读懂没读懂"的硬指标，不靠自评。</small></div>
      </div>
      <button class="btn sm primary" data-drill="t">开始</button>
    </div>
  </div>

  <div class="card tight" style="border-color:#4a3a6b">
    <div class="row between">
      <div>
        <small><b>生词本复习</b> —— 到期 ${wordsDue().length} 个，句子挖空。</small>
        <div><small style="color:var(--dim)">间隔 1/2/4/7/15/30 天，答错打回重来。</small></div>
      </div>
      <button class="btn sm primary" data-drill="v">开始</button>
    </div>
  </div>

  <div class="card tight" style="border-color:#6b5320">
    <div class="row between">
      <div>
        <small><b>速记 · 词块（声音优先）</b> —— 一次 6 个，先看+听，再只听不看。</small>
        <div><small style="color:var(--dim)">你说"素材库都翻不出来"——先用这个把砖头接上，6 分钟一组。</small></div>
      </div>
      <button class="btn sm primary" data-drill="m">开始</button>
    </div>
  </div>

  <div class="card tight">
    <div class="row between">
      <div>
        <small><b>加练 · 压时间</b> —— 同一句连续 5 遍，压到 2 秒以内。</small>
        <div><small style="color:var(--dim)">只出你已经精读过的句子。缺的是速度就练重复，不是换新材料。</small></div>
      </div>
      <button class="btn sm primary" data-drill="p">开始</button>
    </div>
  </div>

  <div class="card tight">
    <div class="row between">
      <small>${log ? `今天记录已存 · A=${log.a ? log.a.rate.toFixed(1) : '—'} · B=${log.b ? '有录音' : '未录'}` : '今天还没有任何记录'}</small>
      <button class="btn sm ghost" data-go="log">看全部日志</button>
    </div>
  </div>`;

  $('#modeSel').onchange = e => {
    settings.mode = e.target.value; store.set('settings', settings); renderToday();
  };
}

/* ==================== Drill 壳 ==================== */
function drillShell(title, sub) {
  nav(DRILL_VIEW);
  currentDrill = { title: String(title || ''), sub: String(sub || '') };
  $('#v-drill').classList.add('on');
  $('#v-drill').innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <div><h2 style="margin:0">${title}</h2><small>${sub}</small></div>
      <div class="row">
        <button class="btn sm ghost" data-go="feedback">✎ 反馈</button>
        <button class="btn sm ghost" data-go="today">← 返回今日</button>
      </div>
    </div>
    <div id="drillBody"></div>`;
  return $('#drillBody');
}
function go(id) {
  if (id === 'a') drillA();
  else if (id === 'b') drillB();
  else if (id === 'c') drillC();
  else if (id === 'd') drillD();
  else if (id === 'e') drillE();
  else if (id === 'p') drillP();
  else if (id === 'm') drillM();
  else if (id === 's') drillS();
  else if (id === 'v') drillV();
  else if (id === 't') drillT();
  else if (id === 'l') drillL();
  else if (id === 'r') drillR();
  else if (id === 'f') drillF();
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-drill]');
  if (b) go(b.dataset.drill);
});

function markDone(seg, extra) {
  const d = todayKey(), log = getLog(d) || { done: {} };
  log.done = log.done || {};
  log.done[seg] = true;
  setLog(d, Object.assign({ done: log.done }, extra || {}));
}

/* ==================== A：块→义测速 ==================== */
let aRound = 0;
function drillA() {
  const n = mode().blocks;
  const lv = settings.level;
  let pool, thr, srcName;
  // 素材池：优先用「已经精读过的 60 句」——他读懂了才能练速度；没有则退回档位材料
  const gg = glossGet();
  const studied = [];
  DATA.listen.forEach(g => g.items.forEach(it => { if ((gg[it[0]] || 0) >= 1) studied.push({ en: it[0], zh: it[1] }); }));
  if (studied.length >= 8) {
    pool = studied;
    thr = (DATA.tiers[Math.min(Math.max((lv || 1) - 1, 0), 3)] || DATA.tiers[0]).thr;
    srcName = '已精读过的句子 ' + studied.length + ' 句 · 门槛 ' + (thr / 1000).toFixed(1) + ' 秒';
  } else if (lv === 0) {
    pool = DATA.preheat.map(p => ({ en: p[0], zh: p[1] }));
    thr = 4500;
    srcName = '预热词块 · 36 个售前最小砖块（连 T1 都卡，先接这条线）';
  } else if (lv >= 1 && lv <= 3) {
    // 爬坡：用你没过的那一档做材料，但给"你刚过的那档"的时间
    const grow = DATA.tiers[lv];
    const base = DATA.tiers[lv - 1];
    pool = grow.items.map(p => ({ en: p[0], zh: p[1] }));
    thr = base.thr;
    srcName = grow.name + ' 材料 · 给 ' + (base.thr / 1000).toFixed(1) + ' 秒（爬坡段）';
  } else if (lv === 4) {
    const t = DATA.tiers[3];
    pool = t.items.map(p => ({ en: p[0], zh: p[1] }));
    thr = t.thr;
    srcName = 'T4 · 满速 ' + (t.thr / 1000).toFixed(1) + ' 秒（你已经到顶了）';
  } else {
    const t = DATA.tiers[0];
    pool = t.items.map(p => ({ en: p[0], zh: p[1] }));
    thr = t.thr;
    srcName = 'T1 · 还没体检，先用最浅这一档';
  }
  const blocks = [];
  const due = (lv === 0) ? [] : reviewDue(Math.min(4, Math.floor(n / 3)));
  due.forEach(d => blocks.push({ en: d.en, zh: d.zh, rv: true }));
  const fill = Math.max(0, n - blocks.length);
  leastSeen(pool, fill).forEach(b => blocks.push(b));
  aRound++;
  if (due.length) srcName += ' · 前 ' + due.length + ' 条是卡点本到期的';
  let i = -1, marks = [], times = [], t0 = 0, timer = null, running = false;

  const body = drillShell('A · 块→义测速', srcName);

  body.innerHTML = `
    <div class="card">
      <div class="stage" id="stage">
        <div class="big" id="stMain">准备</div>
        <div class="hint" id="stHint">听到英文，说出中文意思。绝不重听。</div>
      </div>
      <div class="bar" style="margin:14px 0"><i id="bar" style="width:0%"></i></div>
      <div class="row between" style="margin-bottom:10px">
        <small id="prog">0 / ${n}</small>
        <small id="live"></small>
      </div>
      <div class="keys">
        <button class="btn primary lg" id="startBtn">开始</button>
      </div>
      <div class="keys hidden" id="keyRow">
        <div class="k j" id="kJ"><span class="cap">J</span> 过了</div>
        <div class="k k" id="kK"><span class="cap">K</span> 卡住</div>
      </div>
    </div>
    <div class="card tight hidden" id="result"></div>
    <div class="warnbox">测的时候绝不重听、绝不查词。想不起来就按 K——那个 K 就是你今天的真实短板。<b>这一档给你 ${(thr / 1000).toFixed(1)} 秒</b>，够的。</div>`;

  const stage = $('#stage'), stMain = $('#stMain'), stHint = $('#stHint');
  const bar = $('#bar'), prog = $('#prog'), live = $('#live');

  function show(text, hint, cls) {
    stMain.textContent = text;
    stMain.className = 'en' + (cls ? ' ' + cls : '');
    stHint.textContent = hint || '';
  }

  async function next() {
    i++;
    if (i >= blocks.length) return finish();
    prog.textContent = (i + 1) + ' / ' + blocks.length;
    bar.style.width = (i / blocks.length * 100) + '%';
    show('🔊', '听…');
    const how = await TTS.speak(blocks[i].en, { rate: settings.rate });
    if (!running) return;
    if (how === 'cancelled') return;
    t0 = performance.now();
    show('？', '说中文意思 → J 过了 / K 卡住');
    clearTimeout(timer);
    timer = setTimeout(() => answer('timeout'), thr * 2);
  }

  function answer(kind) {
    if (!running || t0 === 0) return;
    clearTimeout(timer);
    const dt = Math.round(performance.now() - t0);
    t0 = 0;
    const b = blocks[i];
    const marked = kind === 'k' || kind === 'timeout' || dt > thr;
    marks.push({ en: b.en, zh: b.zh, g: b.g, dt, stuck: marked, rv: !!b.rv });
    if (b.rv) reviewMark(b.en, !marked);
    times.push(marked ? thr * 2 : dt);
    live.textContent = `上一条 ${marked ? '卡' : '过'} · ${dt} ms`;
    show(b.en, b.zh, '');
    setTimeout(() => { if (running) next(); }, marked ? 1600 : 900);
  }

  function finish() {
    running = false; clearTimeout(timer);
    bar.style.width = '100%'; bar.classList.add('ok');
    show('完成', '下面看结果');
    $('#keyRow').classList.add('hidden');
    const totalSec = times.reduce((a, b) => a + b, 0) / 1000;
    const minutes = Math.max(totalSec, 1) / 60;
    const rate = blocks.length / minutes;
    const instant = marks.filter(m => !m.stuck).length;
    const sorted = marks.map(m => m.dt).sort((a, b) => a - b);
    const median = sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
    const stuck = marks.filter(m => m.stuck);

    bumpCount('a');
    seenTouch(blocks);
    markDone('a', { a: { rate, instant, total: blocks.length, median, totalSec: Math.round(totalSec), stuck: stuck.map(s => s.en), level: settings.level, thr } });
    reviewAdd(stuck.map(s => ({ en: s.en, zh: s.zh })));   // 卡点自动进复习队列

    const r = $('#result');
    r.classList.remove('hidden');
    r.innerHTML = `
      <h3>结果</h3>
      <div class="row between" style="margin:8px 0">
        <div><div class="bignum">${rate.toFixed(1)}<span class="unit">块/分钟</span></div></div>
        <div style="text-align:right">
          <div class="pill ${instant / blocks.length >= .7 ? 'ok' : 'warn'}">过了 ${instant}/${blocks.length}（门槛 ${(thr / 1000).toFixed(1)}s）</div>
          <div style="margin-top:6px"><small>中位 ${median} ms · 总用时 ${mmss(totalSec)}</small></div>
        </div>
      </div>
      <hr>
      <h3>卡点 / 慢的（这就是今天的短板）</h3>
      ${stuck.length ? `<table><tbody>${stuck.map(s => `<tr><td style="width:52%">${esc(s.en)}</td><td>${esc(s.zh)}</td><td class="num">${s.dt}ms</td></tr>`).join('')}</tbody></table>` : '<p><small>全过。明天换一批。</small></p>'}
      <div class="row" style="margin-top:12px">
        <button class="btn sm" id="again">再测一遍（换一批块）</button>
        <button class="btn sm ghost" data-go="today">回今日</button>
      </div>
      <p style="margin-top:10px"><small>接下来 7 分钟做「卡点强化」：只重放上面这几条，出声跟读一遍再听一遍——学习发生在这里，不在测速里。</small></p>`;
    $('#again').onclick = () => drillA();
  }

  const start = () => {
    if (running) return;
    running = true; i = -1; marks = []; times = [];
    $('#startBtn').classList.add('hidden');
    $('#keyRow').classList.remove('hidden');
    next();
  };
  $('#startBtn').onclick = start;
  const j = () => answer('j'), k = () => answer('k');
  $('#kJ').onclick = j; $('#kK').onclick = k;

  const onKey = e => {
    if (!running) return;
    const key = e.key.toLowerCase();
    if (key === 'j') { e.preventDefault(); j(); }
    if (key === 'k') { e.preventDefault(); k(); }
  };
  document.addEventListener('keydown', onKey);

  stopFn = () => { running = false; clearTimeout(timer); TTS.cancel(); document.removeEventListener('keydown', onKey); };
  $('#startBtn').focus();
}

/* ==================== 播放对话 ==================== */
async function playDialogue(d, opt) {
  opt = opt || {};
  for (let i = 0; i < d.lines.length; i++) {
    if (opt.abort && opt.abort()) return 'cancelled';
    if (opt.onLine) opt.onLine(i, d.lines[i]);
    const how = await TTS.speak(d.lines[i][1], { alt: d.lines[i][0] === 'A' });
    if (how === 'cancelled' || (opt.abort && opt.abort())) return 'cancelled';
    await new Promise(r => setTimeout(r, opt.gap != null ? opt.gap : 320));
  }
  if (opt.onEnd) opt.onEnd();
  return 'end';
}

/* ==================== B：三点复述 ==================== */
function drillB() {
  const d = dlgFor(0);
  let abort = false, recState = 'idle', cdTimer = null;

  const body = drillShell('B · 三点复述', `对话：${d.title} · 只听一遍，然后用英文说三点`);
  body.innerHTML = `
    <div class="card">
      <div class="stage" id="stage">
        <div class="big" id="stMain">准备</div>
        <div class="hint" id="stHint">点开始，对话只播一遍。听完用英文说出三点。</div>
      </div>
      <div class="bar" style="margin:14px 0"><i id="bar" style="width:0%"></i></div>
      <div class="keys"><button class="btn primary lg" id="startBtn">播放对话（一遍）</button></div>
    </div>
    <div class="card hidden" id="recCard">
      <h3>现在用英文说三点（不要写稿）</h3>
      <p><small>① 客户要什么 ② 客户在担心什么 ③ 下一步谁做什么</small></p>
      <div class="row between" style="margin:12px 0" id="recRow">
        <div class="countdown" id="cd">${mode().retell}″</div>
        <button class="btn bad" id="stopRec">停止录音</button>
      </div>
      <div id="recOut"></div>
    </div>
    <div class="card hidden" id="checkCard">
      <h3>对照答案：你覆盖了几点？</h3>
      <div id="ptList"></div>
      <p style="margin-top:10px"><small>只勾你真的说出来的。少勾一点没关系，虚报才要命。</small></p>
    </div>`;

  const stage = $('#stage'), stMain = $('#stMain'), stHint = $('#stHint'), bar = $('#bar');

  $('#startBtn').onclick = async () => {
    $('#startBtn').disabled = true;
    stMain.textContent = '播放中…'; stMain.className = 'big pulse';
    stHint.textContent = '不许暂停、不许重听。听不懂就丢，继续跟。';
    await playDialogue(d, {
      onLine: (i) => { bar.style.width = ((i + 1) / d.lines.length * 100) + '%'; },
      abort: () => abort,
    });
    if (abort) return;
    stMain.textContent = '听完了'; stMain.className = 'big';
    stHint.textContent = '现在开始录音，说三点。';
    startRetell();
  };

  async function startRetell() {
    $('#recCard').classList.remove('hidden');
    try { await Rec.start(); }
    catch (e) { toast('麦克风打不开：' + e.message); return; }
    recState = 'rec';
    let left = mode().retell;
    const cd = $('#cd');
    cdTimer = setInterval(async () => {
      left--; cd.textContent = left + '″';
      if (left <= 0) { clearInterval(cdTimer); await stopRetell(); }
    }, 1000);
  }

  async function stopRetell() {
    if (recState !== 'rec') return;
    recState = 'done';
    clearInterval(cdTimer);
    const out = await Rec.stop();
    const row = $('#recRow');
    if (row) row.classList.add('hidden');
    const oc = $('#recOut');
    oc.innerHTML = `
      <audio controls src="${out.url}" style="width:100%;margin:8px 0"></audio>
      <div class="row">
        <button class="btn sm" id="dl">下载录音</button>
        <button class="btn sm ghost" id="again">重来一遍</button>
      </div>`;
    $('#dl').onclick = () => Rec.download(`rec-${todayKey()}-b.webm`);
    $('#again').onclick = () => drillB();
    $('#checkCard').classList.remove('hidden');
    const picks = [false, false, false];
    $('#ptList').innerHTML = d.points.map((p, i) => `
      <label class="row" style="align-items:flex-start;padding:7px 0;border-bottom:1px solid var(--line)">
        <input type="checkbox" data-p="${i}" style="width:18px;height:18px;margin-top:2px">
        <span>${esc(p)}</span>
      </label>`).join('') + `<div class="row" style="margin-top:12px"><button class="btn primary" id="saveB">保存今天的结果</button></div>`;
    $$('#ptList input').forEach(cb => cb.onchange = () => { picks[+cb.dataset.p] = cb.checked; });
    $('#saveB').onclick = () => {
      const hit = picks.filter(Boolean).length;
      markDone('b', { b: { dialogue: d.id, hit, of: d.points.length, rec: true, sec: mode().retell } });
      toast(hit >= 2 ? `过了：${hit}/3` : `没过：${hit}/3，明天重测同一段`);
      nav('today');
    };
  }

  $('#stopRec').onclick = stopRetell;
  stopFn = () => { abort = true; clearInterval(cdTimer); TTS.cancel(); Rec.stop(true); };
}

/* ==================== C：丢词继续 ==================== */
function drillC() {
  const d = dlgFor(1);
  let abort = false;
  const body = drillShell('C · 丢词继续', `对话：${d.title} · 听到不懂的词，立刻放弃它，继续跟`);
  const keys = [['who', '谁在说／谁和谁'], ['want', '他要什么'], ['num', '关键数字／型号'], ['next', '下一步是什么']];
  body.innerHTML = `
    <div class="card">
      <div class="stage" id="stage">
        <div class="big" id="stMain">准备</div>
        <div class="hint">规则：任何一个词听不懂，立刻丢，不许回退。你只负责抓四要素。</div>
      </div>
      <div class="keys"><button class="btn primary lg" id="startBtn">播放（一遍）</button></div>
    </div>
    <div class="card hidden" id="form">
      <h3>四要素</h3>
      ${keys.map(([k, label]) => `
        <label class="fld"><span>${label}</span><input data-k="${k}" placeholder="听到什么写什么，别补"></label>`).join('')}
      <div class="row"><button class="btn primary" id="reveal">对照标准答案</button></div>
    </div>
    <div class="card hidden" id="keyCard"></div>`;

  $('#startBtn').onclick = async () => {
    $('#startBtn').disabled = true;
    $('#stMain').textContent = '播放中…'; $('#stMain').className = 'big pulse';
    await playDialogue(d, { abort: () => abort, gap: 240 });
    if (abort) return;
    $('#stMain').textContent = '听完了'; $('#stMain').className = 'big';
    $('#form').classList.remove('hidden');
  };

  $('#reveal').onclick = () => {
    const vals = {};
    $$('#form input').forEach(i => vals[i.dataset.k] = i.value.trim());
    const e = d.elements;
    $('#keyCard').classList.remove('hidden');
    $('#keyCard').innerHTML = `
      <h3>标准答案</h3>
      <table><tbody>
        ${keys.map(([k, label]) => `<tr><td style="width:26%;color:var(--dim)">${label}</td><td style="width:37%">${esc(vals[k] || '—')}</td><td>${esc(e[k])}</td></tr>`).join('')}
      </tbody></table>
      <p style="margin-top:8px"><small>右列是标准答案。对不上不是英语问题，是你丢词之后没接住——下一次别回头修它。</small></p>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="saveC">保存</button></div>`;
    $('#saveC').onclick = () => {
      markDone('c', { c: { dialogue: d.id, mine: vals } });
      toast('已保存'); nav('today');
    };
  };
  stopFn = () => { abort = true; TTS.cancel(); };
}

/* ==================== D：预测 ==================== */
function drillD() {
  const d = dlgFor(2);
  let i = 0, abort = false, hits = 0, total = 0;
  const body = drillShell('D · 预测', `对话：${d.title} · 只播一句，先猜下一句，再验证`);

  function render() {
    body.innerHTML = `
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <small>第 ${Math.min(i + 1, d.lines.length)} / ${d.lines.length} 句</small>
          <small>猜中 ${hits} / ${total}</small>
        </div>
        <div class="stage" id="stage">
          <div class="big" id="stMain">${i === 0 ? '点开始：先听第一句' : '点「播这一句」'}</div>
          <div class="hint" id="stHint"></div>
        </div>
        <div class="keys" id="ks">
          <button class="btn primary" id="playLine">播这一句</button>
        </div>
      </div>
      <div class="card tight">
        <small>要诀：听到一句就停下来想「对方下一句大概会说什么」。商务会议的走向是可以猜的——猜对了就等于不用听懂每个词。猜完再说下一句。</small>
      </div>`;
    $('#playLine').onclick = playNow;
  }

  async function playNow() {
    if (i >= d.lines.length) return;
    const line = d.lines[i];
    $('#stMain').textContent = '🔊 ' + (line[0] === 'C' ? '客户' : '我方');
    $('#stMain').className = 'big pulse';
    $('#stHint').textContent = '';
    await TTS.speak(line[1], { alt: line[0] === 'A' });
    if (abort) return;
    // 显示这句话，并要求预测下一句
    $('#stMain').className = 'en';
    $('#stMain').textContent = line[1];
    if (i + 1 < d.lines.length) {
      $('#stHint').textContent = '现在猜：对方下一句会说什么？（说出来就行，不用打分）';
      $('#ks').innerHTML = `
        <button class="btn" id="reveal">显示下一句</button>
        <button class="btn ghost sm" id="hit">猜中了</button>
        <button class="btn ghost sm" id="miss">没猜中</button>`;
      $('#reveal').onclick = () => { i++; total++; render(); playNow(); };
      $('#hit').onclick = () => { hits++; toast('记下：猜中'); };
      $('#miss').onclick = () => { toast('记下：没猜中'); };
    } else {
      $('#stHint').textContent = '最后一句了。';
      $('#ks').innerHTML = `<button class="btn primary" id="fin">结束并保存</button>`;
      $('#fin').onclick = () => {
        markDone('d', { d: { dialogue: d.id, hits, total } });
        toast(`预测 ${hits}/${total}`); nav('today');
      };
    }
  }
  render();
  stopFn = () => { abort = true; TTS.cancel(); };
}

/* ==================== E：跟读 ==================== */
function drillE() {
  const d = dlgFor(2);
  let i = 0, abort = false;
  const body = drillShell('E · 跟读', `对话：${d.title} · 唯一允许看稿的一段`);

  function render() {
    body.innerHTML = `
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <small>第 ${i + 1} / ${d.lines.length} 句</small>
          <small>${d.lines[i][0] === 'C' ? '客户' : '我方'}</small>
        </div>
        <div class="stage">
          <div class="en" style="font-size:21px">${esc(d.lines[i][1])}</div>
        </div>
        <div class="keys">
          <button class="btn" id="replay">再听</button>
          <button class="btn primary" id="next">跟读一遍 → 下一句</button>
        </div>
      </div>
      <div class="card tight">
        <h3>全部对白</h3>
        <div style="max-height:30vh;overflow:auto">
          ${d.lines.map((l, k) => `<p style="${k === i ? 'color:var(--fg);font-weight:600' : 'color:var(--dim)'};font-size:13.5px;margin:4px 0">
            <span class="pill ${l[0] === 'C' ? '' : 'key'}">${l[0] === 'C' ? '客' : '我'}</span> ${esc(l[1])}</p>`).join('')}
        </div>
        <p><small>跟读三次就够了，不要十次。目标是「嘴能跟上」，不是「背下来」。</small></p>
      </div>`;
    const play = () => TTS.speak(d.lines[i][1], { alt: d.lines[i][0] === 'A' });
    $('#replay').onclick = play;
    $('#next').onclick = () => {
      if (i + 1 < d.lines.length) { i++; render(); setTimeout(play, 200); }
      else { markDone('e', { e: { dialogue: d.id, lines: d.lines.length } }); toast('跟读完成'); nav('today'); }
    };
    play();
  }
  render();
  stopFn = () => { abort = true; TTS.cancel(); };
}

/* ==================== F：记录 ==================== */
function drillF() {
  const d = todayKey(), log = getLog(d) || {};
  const body = drillShell('F · 记录', '填完就算今天结束。别在这一段里补练。');
  const a = log.a, b = log.b, c = log.c, dd = log.d, e = log.e;
  body.innerHTML = `
    <div class="card">
      <h3>今天的数字</h3>
      <table><tbody>
        <tr><td style="color:var(--dim)">A 段速率</td><td class="num">${a ? a.rate.toFixed(1) + ' 块/分' : '—'}</td></tr>
        <tr><td style="color:var(--dim)">A 段秒出</td><td class="num">${a ? a.instant + '/' + a.total : '—'}</td></tr>
        <tr><td style="color:var(--dim)">A 段中位反应</td><td class="num">${a ? a.median + ' ms' : '—'}</td></tr>
        <tr><td style="color:var(--dim)">B 三点覆盖</td><td class="num">${b ? b.hit + '/' + b.of : '—'}</td></tr>
        <tr><td style="color:var(--dim)">C 对白</td><td>${c ? c.dialogue : '—'}</td></tr>
        <tr><td style="color:var(--dim)">D 预测</td><td class="num">${dd ? dd.hits + '/' + dd.total : '—'}</td></tr>
        <tr><td style="color:var(--dim)">E 跟读</td><td class="num">${e ? e.lines + ' 句' : '—'}</td></tr>
      </tbody></table>
      <hr>
      <label class="fld"><span>今天卡得最狠的 3 个块（明天开头先回听）</span>
        <textarea id="stuck">${a && a.stuck ? a.stuck.slice(0, 6).join('\n') : ''}</textarea></label>
      <label class="fld"><span>明天第一个动作</span>
        <input id="nextAct" placeholder="例：09:30 坐下，先测 A 段 12 块"></label>
      <div class="row">
        <button class="btn primary" id="saveF">收工</button>
        <button class="btn ghost" id="dlB" ${b ? '' : 'disabled'}>下载 B 段录音</button>
      </div>
    </div>`;
  $('#saveF').onclick = () => {
    markDone('f', { f: { stuck: $('#stuck').value.trim(), nextAct: $('#nextAct').value.trim() } });
    toast('今天收工'); nav('today');
  };
  $('#dlB').onclick = () => Rec.download(`rec-${d}-b.webm`);
  stopFn = () => {};
}

/* ==================== 加练 P：压时间 ==================== */
function drillP() {
  const lv = settings.level;
  const due = reviewDue(6);
  // 只用「已经精读过的句子」——没学过的句子拿来压时间只会更挫败
  const g = glossGet();
  const studied = [];
  DATA.listen.forEach(gr => gr.items.forEach(it => { if ((g[it[0]] || 0) >= 1) studied.push({ en: it[0], zh: it[1] }); }));
  let pool;
  if (due.length >= 3) {
    pool = due.map(d => ({ en: d.en, zh: d.zh }));
  } else if (studied.length >= 3) {
    pool = leastSeen(studied, 6);
  } else if (lv === 0) {
    pool = DATA.preheat.map(p => ({ en: p[0], zh: p[1] })).slice(0, 6);
  } else {
    pool = DATA.tiers[0].items.map(p => ({ en: p[0], zh: p[1] }));
  }
  const REPS = 5, MAX = 6000, TARGET = 2000;
  let ii = 0, rep = 0, times = [], results = [], t0 = 0, timer = null, running = false;

  const body = drillShell('加练 · 压时间', '只练你已经精读过的句子。同一句连续 5 遍');
  body.innerHTML = `
    <div class="card">
      <div class="row between" style="margin-bottom:10px">
        <small id="pProg"></small><small id="pDots"></small>
      </div>
      <div class="stage" id="pStage">
        <div class="big" id="pMain">点开始</div>
        <div class="hint" id="pHint">一句 5 遍。第 1 遍慢没关系，我要看第 5 遍。</div>
      </div>
      <div class="row" style="justify-content:center;margin:14px 0">
        <div class="bignum" id="pMs" style="font-size:38px">—<span class="unit">ms</span></div>
      </div>
      <div class="keys"><button class="btn primary lg" id="pStart">开始（6 句 × 5 遍 ≈ 15 分钟）</button></div>
      <div class="keys hidden" id="pKeys">
        <div class="k j" id="pJ"><span class="cap">J</span> 想到了</div>
        <div class="k k" id="pK"><span class="cap">K</span> 没想起</div>
      </div>
    </div>
    <div class="warnbox">这一段的目的是<b>把同一句压到 2 秒以内</b>，不是换新材料。速度只靠重复次数，不靠新句子。</div>
    <div class="card hidden" id="pRes"></div>`;

  const $m = () => $('#pMain'), $h = () => $('#pHint'), $ms = () => $('#pMs');
  function show(t, h) { const a = $m(), b = $h(); if (a) a.textContent = t; if (b) b.textContent = h || ''; }

  async function nextRep() {
    if (!running) return;
    const it = pool[ii];
    $('#pProg').textContent = `第 ${ii + 1}/${pool.length} 句 · 第 ${rep + 1}/${REPS} 遍`;
    $('#pDots').innerHTML = Array.from({ length: REPS }, (_, k) => `<span class="pill ${k < rep ? 'ok' : ''}">${k + 1}</span>`).join(' ');
    show('🔊', '听…');
    const how = await TTS.speak(it.en, { rate: settings.rate });
    if (!running || how === 'cancelled') return;
    t0 = performance.now();
    show('？', '说中文意思');
    clearTimeout(timer);
    timer = setTimeout(() => answer('timeout'), MAX);
  }

  function answer(kind) {
    if (!running || !t0) return;
    clearTimeout(timer);
    const dt = kind === 'timeout' ? MAX : Math.round(performance.now() - t0);
    t0 = 0;
    times.push(dt);
    const it = pool[ii];
    $ms().innerHTML = `${dt}<span class="unit">ms</span>`;
    show(it.en, it.zh);
    rep++;
    if (rep >= REPS) setTimeout(endItem, 900);
    else setTimeout(() => { if (running) { show('🔊', '再来一遍'); nextRep(); } }, 700);
  }

  function endItem() {
    const first = times[0], best = Math.min.apply(null, times), last = times[times.length - 1];
    const avg = Math.round(times.reduce((a, b) => a + b, 0) / times.length);
    results.push({ en: pool[ii].en, zh: pool[ii].zh, first, best, last, avg, times: times.slice() });
    ii++; rep = 0; times = [];
    if (ii < pool.length) {
      show('换下一句', `上一句：第一遍 ${first}ms → 最好 ${best}ms`);
      setTimeout(() => { if (running) nextRep(); }, 1100);
    } else finish();
  }

  function finish() {
    running = false; clearTimeout(timer);
    $('#pKeys').classList.add('hidden');
    show('完成', '看下面这张表');
    const need = results.filter(r => r.best > TARGET);
    reviewAdd(need.map(r => ({ en: r.en, zh: r.zh })));
    bumpCount('p');
    seenTouch(results.map(r => r.en));
    markDone('a', { extraP: { at: new Date().toLocaleTimeString('zh-CN'), items: results.map(r => ({ en: r.en, first: r.first, best: r.best })) } });
    const gain = results.map(r => r.first - r.best);
    const avgGain = Math.round(gain.reduce((a, b) => a + b, 0) / Math.max(1, gain.length));
    const r = $('#pRes');
    r.classList.remove('hidden');
    r.innerHTML = `
      <h3>结果 <span class="pill ${avgGain > 0 ? 'ok' : 'warn'}">平均提速 ${avgGain} ms</span></h3>
      <table><thead><tr><th>句子</th><th>第1遍</th><th>最好</th><th>5遍</th></tr></thead><tbody>
        ${results.map(x => `<tr>
          <td>${esc(x.en)}<br><small style="color:var(--dim)">${esc(x.zh)}</small></td>
          <td class="num">${x.first}</td>
          <td class="num" style="color:${x.best <= TARGET ? 'var(--ok)' : 'var(--warn)'}">${x.best}</td>
          <td class="num" style="color:var(--dim);font-size:12px">${x.times.join('·')}</td>
        </tr>`).join('')}
      </tbody></table>
      <p style="margin-top:10px"><small>${avgGain > 0
        ? `同一天内同一句就能快 ${avgGain}ms——这就是"练得动"的证据。明天 A 段会先把这几句端上来。`
        : '今天没有提速，不代表明天没有。这个指标是看三天的趋势，不是看一次。'}</small></p>
      <div class="row" style="margin-top:12px"><button class="btn primary" data-go="today">回今日</button></div>`;
  }

  $('#pJ').onclick = () => answer('j');
  $('#pK').onclick = () => answer('k');
  $('#pStart').onclick = () => {
    if (running) return;
    running = true; ii = 0; rep = 0; times = []; results = [];
    $('#pStart').classList.add('hidden');
    $('#pKeys').classList.remove('hidden');
    $('#pRes').classList.add('hidden');
    nextRep();
  };
  const onKey = e => {
    if (!running) return;
    const k = e.key.toLowerCase();
    if (k === 'j') { e.preventDefault(); answer('j'); }
    if (k === 'k') { e.preventDefault(); answer('k'); }
  };
  document.addEventListener('keydown', onKey);
  stopFn = () => { running = false; clearTimeout(timer); TTS.cancel(); document.removeEventListener('keydown', onKey); };
}

/* ==================== 说 S：中译英 ==================== */
function drillS() {
  // 优先复习卡过的，其余从表达库按顺序取
  const pool = [];
  DATA.speak.forEach(c => c.items.forEach(it => pool.push({ en: it[0], zh: it[1], c: c.c })));
  const rv = reviewGet();
  const today = todayKey();
  // 卡点本里「今天到期」的才该出现，且要轮转，不是永远取前 3 条
  const dueRv = pool.filter(p => rv[p.en] && (!rv[p.en].due || rv[p.en].due <= today));
  const asked = leastSeen(dueRv, 3);
  const fresh = pool.filter(p => !rv[p.en]);
  const group = asked.concat(leastSeen(fresh, 8 - asked.length)).slice(0, 8);
  const sid = String(Date.now());

  let i = 0, ok = 0, bad = 0, answers = [];

  /** 当前输入框里的话 */
  function mineNow() { return ($('#sIn').value || '').trim(); }

  /** 写一条记录（good: true/false/undefined=只存未判） */
  function persistAnswer(idx, good) {
    const it = group[idx];
    if (!it) return null;
    const mine = mineNow();
    if (!mine) return null;
    const d = diffWords(mine, it.en);
    const rec = {
      key: sid + ':' + idx, zh: it.zh, std: it.en, mine,
      good: (good === undefined ? null : !!good),
      missing: d.missing, extra: d.extra, at: Date.now(),
    };
    const day = todayKey(), log = getLog(day) || {};
    const arr = Array.isArray(log.speakItems) ? log.speakItems.slice() : [];
    const k = arr.findIndex(x => x.key === rec.key);
    if (k >= 0) arr[k] = rec; else arr.push(rec);
    setLog(day, { speakItems: arr });
    return rec;
  }

  function mark(good) {
    const it = group[i];
    const mine = mineNow();
    if (!mine) { toast('先录入你的说法（或点麦克风说一遍）'); return; }
    const rec = persistAnswer(i, good);
    seenTouch([it.en]);
    const day = todayKey(), log = getLog(day) || {};
    const cur = log.speak || { ok: 0, bad: 0 };
    setLog(day, { speak: { ok: cur.ok + (good ? 1 : 0), bad: cur.bad + (good ? 0 : 1) } });
    answers.push(rec);
    toast('已保存（日志页可看）');
    if (good) { ok++; } else { bad++; reviewAdd([{ en: it.en, zh: it.zh }]); }
    reviewMark(it.en, good);
    i++;
    render();
  }

  const body = drillShell('说 · 中译英', '看着中文，先出声说英文，再对标准说法');
  body.innerHTML = `
    <div class="card">
      <div class="row between" style="margin-bottom:10px">
        <small id="sProg"></small><small id="sLive"></small>
      </div>
      <div class="bar" style="margin-bottom:14px"><i id="sBar" style="width:0%"></i></div>
      <div class="stage" style="min-height:140px">
        <div class="en" id="sZh" style="font-size:22px"></div>
        <div class="hint" id="sHint">出声说英文。说不全也要说，别在心里过。</div>
      </div>
      <div class="row" style="margin-top:12px">
        <input id="sIn" placeholder="把你说的英文打在这里（或点麦克风说）" autocomplete="off" autocapitalize="off" spellcheck="false">
        <button class="btn sm" id="sMic">🎤 说</button>
        <button class="btn sm primary" id="sSaveMine">💾 保存</button>
      </div>
      <div class="row" style="margin-top:6px">
        <small id="sMicTip" style="color:var(--dim)"></small>
      </div>
      <div class="card hidden" id="sAns" style="margin:14px 0 0;background:var(--bg)">
        <div style="font-size:16px;font-family:var(--mono);line-height:1.5" id="sEn"></div>
        <div class="row" style="margin-top:10px">
          <button class="btn sm" id="sPlay">🔊 听标准说法</button>
        </div>
        <div id="sAna" class="hidden" style="margin-top:12px"></div>
      </div>
      <div class="keys" id="sK1"><button class="btn primary" id="sShow">说完了，看标准说法</button></div>
      <div class="keys hidden" id="sK2">
        <button class="btn ok" id="sOk">说对了</button>
        <button class="btn bad" id="sBad">没说对</button>
      </div>
    </div>
    <div class="warnbox">这一段练的是<b>产出</b>。你的理解本来就够（听句 7/9），卡的是"说不出来"。<b>必须出声</b>，心里默念等于没练。</div>`;

  function render() {
    const it = group[i];
    if (!it) return finish();
    $('#sProg').textContent = `${i + 1} / ${group.length} · ${it.c}`;
    $('#sBar').style.width = (i / group.length * 100) + '%';
    $('#sZh').textContent = it.zh;
    $('#sAns').classList.add('hidden');
    $('#sAna').classList.add('hidden');
    $('#sIn').value = '';
    $('#sIn').disabled = false;
    $('#sMic').disabled = false;
    $('#sMic').textContent = '🎤 说';
    $('#sMic').classList.remove('bad');
    $('#sMicTip').textContent = '';
    $('#sEn').textContent = it.en;
    $('#sPlay').onclick = () => TTS.speak(it.en, { rate: settings.rate });
    $('#sK1').classList.remove('hidden');
    $('#sK2').classList.add('hidden');
    $('#sHint').textContent = '出声说英文。说不全也要说，别在心里过。';
  }

  /** 逐词对比：标准答案里有哪些词你没说 */
  function diffWords(mine, std) {
    const nrm = s => String(s || '').toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').split(/\s+/).filter(Boolean);
    const m = nrm(mine), s = nrm(std);
    const mSet = new Set(m), sSet = new Set(s);
    return {
      missing: [...new Set(s.filter(w => !mSet.has(w)))],
      extra: [...new Set(m.filter(w => !sSet.has(w)))],
      exact: m.join(' ') === s.join(' '),
      empty: m.length === 0,
    };
  }

  function finish() {
    $('#sBar').style.width = '100%';
    $('#sZh').textContent = '这一组说完';
    $('#sHint').textContent = `说对 ${ok} · 没说对 ${bad}`;
    $('#sK1').classList.add('hidden');
    $('#sK2').classList.add('hidden');
    bumpCount('s');
    markDone('a', {});
    const d = document.createElement('div');
    d.className = 'card';
    d.innerHTML = `
      <h3>这一组完成</h3>
      <p>说对 <b style="color:var(--ok)">${ok}</b> · 没说对 <b style="color:var(--bad)">${bad}</b></p>
      ${answers.some(a => a.mine) ? `<table><thead><tr><th>你的说法</th><th>标准</th><th>漏的词</th></tr></thead><tbody>
        ${answers.map(a => `<tr>
          <td style="font-size:12.5px">${esc(a.mine || '（没录）')}</td>
          <td style="font-size:12.5px;color:var(--dim)">${esc(a.std)}</td>
          <td style="font-size:12px">${(a.missing || []).map(w => `<span class="pill warn" style="margin:1px">${esc(w)}</span>`).join('') || '—'}</td>
        </tr>`).join('')}
      </tbody></table>` : ''}
      <p><small>没说对的已经进卡点本，明天会先端上来。说对率不需要 8/8——5/8 以上就说明这批句子你能产出了。</small></p>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" id="sNext">再来一组</button>
        <button class="btn ghost" data-go="today">回今日</button>
      </div>`;
    $('#drillBody').appendChild(d);
    $('#sNext').onclick = () => drillS();
  }

  $('#sShow').onclick = async () => {
    const it = group[i];
    if (!it) return;
    if (mineNow()) persistAnswer(i, undefined);   // 点「看标准说法」也自动存一份
    $('#sAns').classList.remove('hidden');
    $('#sK1').classList.add('hidden');
    $('#sK2').classList.remove('hidden');
    $('#sHint').textContent = '对比一下：差在哪个词上？';
    if (it) TTS.speak(it.en, { rate: settings.rate });

    const mine = ($('#sIn').value || '').trim();
    const d = diffWords(mine, it.en);
    const ana = $('#sAna');
    ana.classList.remove('hidden');
    if (d.empty) {
      ana.innerHTML = `<div class="warnbox">你没录入自己的说法。先打出来或按 🎤 说一遍，我才能告诉你差在哪。</div>`;
      return;
    }
    const same = d.exact;
    ana.innerHTML = `
      <div class="${same ? 'okbox' : 'warnbox'}">
        <b>你说的：</b>${esc(mine)}<br>
        <b>标准：</b>${esc(it.en)}
      </div>
      ${same ? `<p style="margin-top:8px"><b style="color:var(--ok)">完全正确。</b></p>` : `
      <table style="margin-top:10px"><tbody>
        ${d.missing.length ? `<tr><td style="width:26%;color:var(--warn)">没说到的词</td><td>${d.missing.map(w => `<span class="pill warn" style="margin:2px">${esc(w)}</span>`).join('')}</td></tr>` : ''}
        ${d.extra.length ? `<tr><td style="color:var(--bad)">多出来的词</td><td>${d.extra.map(w => `<span class="pill bad" style="margin:2px">${esc(w)}</span>`).join('')}</td></tr>` : ''}
      </tbody></table>
      <p style="margin-top:8px"><small>这是**词级**对比。语法/搭配对不对，看下面。</small></p>`}
      <div id="sAi" style="margin-top:10px"></div>`;
    if (!settings.key) {
      $('#sAi').innerHTML = `<small style="color:var(--dim)">没配 key，只能做词级对比。配了 key 我能评价语法和搭配。</small>`;
      return;
    }
    $('#sAi').innerHTML = `<small style="color:var(--dim)">正在让 AI 分析你的说法…</small>`;
    try {
      const sys = `你是英语口语教练。学员在把一句中文翻译成英文。请评价他的说法。
只输出一个 JSON，不要 markdown 代码块：
{"verdict":"说对了 / 差一点 / 说错了","issues":[{"type":"词选错|语法|漏了|多了|搭配不地道","what":"他写的","better":"更好的说法"}],"advice":"一句话最该改的地方"}
中文原句：${it.zh}
标准说法：${it.en}
学员的说法：${mine}
规则：最多 3 条 issues；只挑真正影响理解的；advice 必须具体到词。`;
      const out = await llm([{ role: 'system', content: sys }], { temperature: 0.2, max_tokens: 400 });
      let obj = null;
      try { obj = JSON.parse(out); } catch (e) { const m = out.match(/\{[\s\S]*\}/); if (m) { try { obj = JSON.parse(m[0]); } catch (e2) {} } }
      const ai = $('#sAi');
      if (!ai) return;
      if (!obj) { ai.innerHTML = `<pre style="white-space:pre-wrap;font-size:13px">${esc(out)}</pre>`; return; }
      const vColor = obj.verdict === '说对了' ? 'var(--ok)' : obj.verdict === '差一点' ? 'var(--warn)' : 'var(--bad)';
      ai.innerHTML = `
        <div style="margin-top:6px"><b style="color:${vColor};font-size:15px">AI 判：${esc(obj.verdict || '')}</b></div>
        ${(obj.issues || []).length ? `<table style="margin-top:8px"><tbody>
          ${obj.issues.map(x => `<tr><td style="width:22%;color:var(--warn);font-size:12.5px">${esc(x.type || '')}</td>
            <td style="font-family:var(--mono);font-size:13px">${esc(x.what || '')}</td>
            <td style="color:var(--ok);font-family:var(--mono);font-size:13px">${esc(x.better || '')}</td></tr>`).join('')}
        </tbody></table>` : ''}
        <p style="margin-top:8px"><b>${esc(obj.advice || '')}</b></p>`;
    } catch (e) {
      const ai = $('#sAi');
      if (ai) ai.innerHTML = `<small style="color:var(--warn)">AI 分析失败：${esc(e.message)}</small>`;
    }
  };

  // 麦克风：点一次开始说，再点一次停止并保存
  let micOn = false;
  function micIdle() {
    micOn = false;
    const btn = $('#sMic'); if (!btn) return;
    btn.disabled = false; btn.textContent = '🎤 说';
    btn.classList.remove('bad');
    const tip = $('#sMicTip'); if (tip) tip.textContent = '';
    const inp = $('#sIn'); if (inp) inp.placeholder = '把你说的英文打在这里（或点麦克风说）';
  }
  $('#sMic').onclick = () => {
    const btn = $('#sMic');
    if (!SR.ok) { toast('语音输入不可用：请检查 DeepSeek key 与麦克风权限，或直接打字'); return; }
    if (micOn) {                              // 第二次点击 = 停止（onEnd 会填字并保存）
      micOn = false;
      if (btn) { btn.disabled = true; btn.textContent = '识别中…'; }
      $('#sMicTip').textContent = '正在识别，请稍等…';
      SR.stop();
      return;
    }
    if (SR.listening || SR.uploading) { toast('正在识别上一句，稍等'); return; }
    micOn = true;
    btn.textContent = '⏹ 说完了'; btn.classList.add('bad');
    $('#sMicTip').textContent = '正在听…说完了再点一次这个按钮，才会保存。';
    $('#sIn').placeholder = '说话中…';
    SR.start({
      onInterim: t => { $('#sIn').value = t; },
      onStatus: s => {
        const b = $('#sMic');
        if (b) b.textContent = s.indexOf('识别') >= 0 ? '识别中…' : '⏹ 说完了';
        const tip = $('#sMicTip'); if (tip) tip.textContent = s;
        const inp = $('#sIn'); if (inp) inp.placeholder = s.indexOf('识别') >= 0 ? '识别中…' : '说话中…';
      },
      onEnd: txt => {
        micIdle();
        if (txt && txt.trim()) {
          $('#sIn').value = txt.trim();
          const rec = persistAnswer(i, undefined);
          toast(rec ? '已保存（日志页可看）' : '没保存到，请再试');
        }
      },
      onError: e => { micIdle(); toast('识别失败：' + srErrText(e)); },
    });
  };
  $('#sSaveMine').onclick = () => {
    const rec = persistAnswer(i, undefined);
    if (!rec) { toast('输入框是空的，先打字或说一遍'); return; }
    toast('已保存（日志页可看）');
  };
  $('#sIn').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#sShow').click(); } };
  $('#sOk').onclick = () => mark(true);
  $('#sBad').onclick = () => mark(false);
  render();
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 测评：五维度 ==================== */
function renderAssess() {
  const last = store.get('assess', null);
  const v = $('#v-assess');
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <div><h1 style="margin:0">水平测评</h1>
      <small>52 题 · 约 20 分钟 · 五个维度分开算分，不合成一个总数</small></div>
      ${last ? `<span class="pill ok">上次 ${esc(String(last.at).slice(0, 10))}</span>` : '<span class="pill warn">还没测</span>'}
    </div>
    <div id="aBody"></div>`;
  renderAssessIntro();
}

function renderAssessIntro() {
  const body = $('#aBody');
  const last = store.get('assess', null);
  body.innerHTML = `
    <div class="card">
      <h3>这个测试在测什么</h3>
      <table><tbody>
        <tr><td style="width:26%"><b>听音辨形</b> 6 题</td><td>只播声音，不给文字，四选一拼写。测<b>音</b>这一层。</td></tr>
        <tr><td><b>词汇分频</b> 24 题</td><td>高频 / 商务 / 行业 各 8 个。看你在<b>哪一段开始成片崩塌</b>。</td></tr>
        <tr><td><b>读句抓义</b> 9 题</td><td>给文字，选意思。3 个难度。测句法 + 词义。</td></tr>
        <tr><td><b>听句抓义</b> 9 题</td><td>同难度，另一批句子，<b>只播一遍</b>。和读句对比。</td></tr>
        <tr><td><b>书面产出</b> 4 题</td><td>中文→英文写出来。测能不能<b>产出</b>。</td></tr>
      </tbody></table>
      <div class="okbox" style="margin-top:12px">
        最关键的一条：<b>听句 vs 读句的差</b>。<br>
        读得懂、听不出来 → 断点在「声音→意思」那一跳。<br>
        两边都低 → 不是听力问题，是词和句没到手。
      </div>
      <div class="row" style="margin-top:14px">
        <button class="btn primary lg" id="aStart">开始测评</button>
        ${last ? '<button class="btn ghost" id="aLast">看上次结果</button>' : ''}
      </div>
      <p style="margin-top:10px"><small>不用紧张，也别查任何东西。答不上就猜——<b>猜错比空着有用</b>，我要看的是断点在哪，不是分数。</small></p>
    </div>`;
  $('#aStart').onclick = runAssess;
  const al = $('#aLast');
  if (al) al.onclick = () => showProfile(last);
}

let assessStop = null;
function runAssess() {
  const A = DATA.assess;
  const qs = [];
  A.decode.forEach(d => qs.push({ kind: 'decode', d }));
  A.vocab.forEach(b => b.items.forEach(it => qs.push({ kind: 'vocab', band: b.band, d: it })));
  A.read.forEach(d => qs.push({ kind: 'read', d }));
  A.listen.forEach(d => qs.push({ kind: 'listen', d }));
  A.produce.forEach(d => qs.push({ kind: 'produce', d }));

  const res = { at: new Date().toISOString(), decode: 0, vocab: { 高频: 0, 商务: 0, 行业: 0 }, read: { 1: 0, 2: 0, 3: 0 }, listen: { 1: 0, 2: 0, 3: 0 }, produce: [] };
  let i = 0;
  const NAMES = { decode: '听音辨形', vocab: '词汇', read: '读句抓义', listen: '听句抓义', produce: '书面产出' };
  const body = $('#aBody');

  function head() {
    const q = qs[i];
    return `<div class="row between" style="margin-bottom:10px">
      <small>${NAMES[q.kind]} · 第 ${i + 1} / ${qs.length}</small>
      <small id="aTag" style="color:var(--dim)"></small></div>
      <div class="bar" style="margin-bottom:14px"><i style="width:${i / qs.length * 100}%"></i></div>`;
  }

  function render() {
    if (i >= qs.length) return finish();
    const q = qs[i];
    body.innerHTML = `<div class="card">${head()}<div id="qArea"></div></div>`;
    const area = $('#qArea');
    if (q.kind === 'decode') {
      $('#aTag').textContent = '只放声音，不显示文字';
      area.innerHTML = `
        <div class="stage" style="min-height:110px"><div class="big" id="dSay">🔊 听</div>
        <div class="hint">这个音是下面哪个词？</div></div>
        <div class="keys" style="margin-bottom:12px"><button class="btn sm ghost" id="dReplay">再听一次</button></div>
        <div class="grid" style="grid-template-columns:1fr 1fr" id="dOpts"></div>`;
      TTS.speak(q.d.say, { rate: settings.rate });
      $('#dReplay').onclick = () => TTS.speak(q.d.say, { rate: settings.rate });
      $('#dOpts').innerHTML = q.d.opts.map((o, k) => `<button class="btn" data-k="${k}" style="font-family:var(--mono);font-size:15px">${esc(o)}</button>`).join('');
      $$('#dOpts [data-k]').forEach(b => b.onclick = () => { if (+b.dataset.k === q.d.a) res.decode++; lock(); });
    } else if (q.kind === 'vocab') {
      $('#aTag').textContent = q.band + '词汇';
      area.innerHTML = `
        <div class="stage" style="min-height:100px"><div class="en" style="font-size:26px">${esc(q.d.w)}</div>
        <div class="hint">这个词是什么意思？</div></div>
        <div class="grid" style="grid-template-columns:1fr 1fr;margin-top:12px" id="vOpts"></div>`;
      $('#vOpts').innerHTML = q.d.opts.map((o, k) => `<button class="btn" data-k="${k}" style="text-align:left">${esc(o)}</button>`).join('');
      $$('#vOpts [data-k]').forEach(b => b.onclick = () => { if (+b.dataset.k === q.d.a) res.vocab[q.band]++; lock(); });
    } else if (q.kind === 'read' || q.kind === 'listen') {
      const isL = q.kind === 'listen';
      $('#aTag').textContent = '难度 L' + q.d.lv + (isL ? ' · 只播一遍' : '');
      area.innerHTML = `
        <div class="stage" style="min-height:120px">
          <div class="${isL ? 'big pulse' : 'en'}" id="qText" style="font-size:${isL ? '20px' : '21px'}">${isL ? '🔊 听…' : esc(q.d.en)}</div>
          <div class="hint">${isL ? '这句是什么意思？' : '这句是什么意思？'}</div>
        </div>
        <div class="grid" style="margin-top:12px" id="rOpts"></div>`;
      if (isL) TTS.speak(q.d.en, { rate: settings.rate });
      $('#rOpts').innerHTML = q.d.opts.map((o, k) => `<button class="btn" data-k="${k}" style="text-align:left">${esc(o)}</button>`).join('');
      $$('#rOpts [data-k]').forEach(b => b.onclick = () => {
        if (+b.dataset.k === q.d.a) res[isL ? 'listen' : 'read'][q.d.lv]++;
        if (isL) TTS.speak(q.d.en, { rate: settings.rate });
        lock();
      });
    } else {
      $('#aTag').textContent = '写英文';
      area.innerHTML = `
        <div class="stage" style="min-height:90px"><div class="en" style="font-size:19px">${esc(q.d.zh)}</div>
        <div class="hint">用英文写出来。想不全就写一半，别空着。</div></div>
        <textarea id="pIn" placeholder="Type your English here..." style="margin-top:12px"></textarea>
        <div class="row" style="margin-top:10px"><button class="btn primary" id="pGo">提交</button></div>
        <div id="pAfter" class="hidden" style="margin-top:12px"></div>`;
      $('#pGo').onclick = () => {
        const ans = $('#pIn').value.trim();
        const low = ans.toLowerCase();
        const hits = q.d.keys.filter(k => low.includes(k.toLowerCase())).length;
        res.produce.push({ zh: q.d.zh, answer: ans, hits, keysNeeded: q.d.keys.length });
        $('#pIn').disabled = true; $('#pGo').disabled = true;
        const pa = $('#pAfter');
        pa.classList.remove('hidden');
        pa.innerHTML = `<div class="okbox">参考说法：<b>${esc(q.d.model)}</b></div>
          <div class="row" style="margin-top:10px"><button class="btn primary" id="pNext">下一个</button></div>`;
        $('#pNext').onclick = next;
      };
    }
  }

  function lock() {
    $$('[data-k]').forEach(b => b.disabled = true);
    setTimeout(next, 260);
  }
  function next() { i++; render(); }

  function finish() {
    store.set('assess', res);
    showProfile(res);
  }

  render();
  assessStop = () => { TTS.cancel(); };
  stopFn = assessStop;
}

function showProfile(res) {
  const body = $('#aBody');
  if (!body) return;
  const dv = res.vocab['高频'], db = res.vocab['商务'], di = res.vocab['行业'];
  const r1 = res.read[1], r2 = res.read[2], r3 = res.read[3];
  const l1 = res.listen[1], l2 = res.listen[2], l3 = res.listen[3];
  const pHits = res.produce.reduce((a, p) => a + p.hits, 0);
  const pNeed = res.produce.reduce((a, p) => a + (p.keysNeeded || 1), 0) || 1;
  const readTot = r1 + r2 + r3, lisTot = l1 + l2 + l3;
  const gap = readTot - lisTot;

  const bar = (n, d) => {
    const p = d ? n / d * 100 : 0;
    return `<div class="bar" style="margin-top:4px"><i style="width:${p}%;background:${p >= 67 ? 'var(--ok)' : p >= 34 ? 'var(--warn)' : 'var(--bad)'}"></i></div>`;
  };
  const row = (name, n, d, extra) => `<tr>
    <td style="width:30%">${name}</td>
    <td style="width:14%" class="num">${n}/${d}</td>
    <td style="width:38%">${bar(n, d)}</td>
    <td style="font-size:12.5px;color:var(--dim)">${extra || ''}</td></tr>`;

  // 结论：按优先级判定最短板
  let verdict = '', advice = '';
  if (res.decode < 4) {
    verdict = '音这一层没接上：连"听到的是哪个词"都不稳。';
    advice = '这是最底层。先做听音辨形，不做任何句子训练——句子听多少遍都没有意义。';
  } else if (dv < 5) {
    verdict = '基础高频词就有缺口（' + dv + '/8）。';
    advice = '这是 3500 词的估算不成立的地方。先用速记把高频词补到 7/8，再谈其他。';
  } else if (di < 4 && db < 6) {
    verdict = '高频词够用，但商务和行业词成片缺失（商务 ' + db + '/8，行业 ' + di + '/8）。';
    advice = '瓶颈是"场景词"：不是英语水平问题，是没接触过这套业务词汇。速记 82 个词块就是解药。';
  } else if (r1 + l1 < 3) {
    verdict = '最简单的句子也抓不住（读 ' + r1 + '/3，听 ' + l1 + '/3）。';
    advice = '问题在句子这一层，不在词。先精读，把最短的句子读透。';
  } else if (gap >= 4) {
    verdict = '读得懂但听不出来（读 ' + readTot + '/9，听 ' + lisTot + '/9，差 ' + gap + '）。';
    advice = '这就是典型的"声音→意思"断点。词和句都有，缺的是把声音连到意思。速记 + 压时间。';
  } else if (gap <= -2) {
    verdict = '听得比读得好，这个不常见——可能是猜的运气好，或阅读习惯太重。';
    advice = '以读句为准。先精读，把速度压上来。';
  } else {
    verdict = '读和听差不多（读 ' + readTot + '/9，听 ' + lisTot + '/9）。';
    advice = '没有明显断层，属于"整体偏低但均匀"。按档次往上爬就行。';
  }

  body.innerHTML = `
    <div class="card hi">
      <h3>你的分维度档案 <small style="color:var(--dim)">${esc(String(res.at).slice(0, 16).replace('T', ' '))}</small></h3>
      <table><tbody>
        ${row('听音辨形', res.decode, 6, res.decode >= 5 ? '音这一层过关' : '音这一层弱')}
        ${row('高频词汇', dv, 8, '')}
        ${row('商务词汇', db, 8, '')}
        ${row('行业词汇', di, 8, '')}
        ${row('读句 L1/L2/L3', readTot, 9, 'L1 ' + r1 + '/3 · L2 ' + r2 + '/3 · L3 ' + r3 + '/3')}
        ${row('听句 L1/L2/L3', lisTot, 9, 'L1 ' + l1 + '/3 · L2 ' + l2 + '/3 · L3 ' + l3 + '/3')}
        ${row('读听差', gap, 9, gap > 0 ? '读比听强 ' + gap + ' 分' : gap < 0 ? '听比读强 ' + (-gap) + ' 分' : '持平')}
        ${row('书面产出', pHits, pNeed, '关键词命中')}
      </tbody></table>
    </div>
    <div class="card" style="border-color:#2f4a6d">
      <h3>结论</h3>
      <p style="font-size:16px;margin:8px 0"><b>${esc(verdict)}</b></p>
      <p>${esc(advice)}</p>
    </div>
    <div class="card">
      <h3>你的产出原文（这 4 句我会单独看）</h3>
      <table><tbody>
        ${res.produce.map(p => `<tr>
          <td style="width:34%;color:var(--dim)">${esc(p.zh)}</td>
          <td>${esc(p.answer) || '<span style="color:var(--bad)">（空）</span>'}</td>
          <td class="num">${p.hits}/${p.keysNeeded || 1}</td></tr>`).join('')}
      </tbody></table>
    </div>
    <div class="row">
      <button class="btn primary" id="aAgain">再测一次</button>
      <button class="btn ghost" data-go="today">回今日</button>
      <button class="btn ghost" id="aCopy">复制结果（贴给他）</button>
    </div>`;
  $('#aAgain').onclick = renderAssessIntro;
  $('#aCopy').onclick = () => {
    const txt = `【测评结果】\n听音辨形 ${res.decode}/6\n高频 ${dv}/8 商务 ${db}/8 行业 ${di}/8\n读句 ${readTot}/9（L1 ${r1} L2 ${r2} L3 ${r3}）\n听句 ${lisTot}/9（L1 ${l1} L2 ${l2} L3 ${l3}）\n读听差 ${gap}\n产出 ${pHits}/${pNeed}\n结论：${verdict}`;
    navigator.clipboard.writeText(txt).then(() => toast('已复制，可以直接粘给他'), () => toast('复制失败，手动截图也行'));
  };
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* ==================== 今日配额 ==================== */
const DAILY_GOAL = { t: 1, l: 2, r: 1, s: 3, m: 2, p: 1, a: 1, v: 24 };
function countsToday() { const l = getLog(todayKey()); return (l && l.counts) || {}; }
function bumpCount(k) {
  const d = todayKey(); const l = getLog(d) || {};
  const c = l.counts || {}; c[k] = (c[k] || 0) + 1; setLog(d, { counts: c });
}
function wordsDoneToday() {
  const w = store.get('words', {}), t = todayKey();
  return Object.keys(w).filter(k => w[k].last === t).length;
}
/** 今天该复习的全部词数 = 今天已复习的 ∪ 现在还到期的（去重） */
function wordsTodayTotal() {
  const w = wordsGet(), t = todayKey();
  const s = new Set();
  Object.keys(w).forEach(k => { if (w[k].last === t || !w[k].due || w[k].due <= t) s.add(k); });
  return s.size;
}

/* ==================== 生词本 ==================== */
function wordsGet() { return store.get('words', {}); }
function wordAdd(w, sent) {
  const d = wordsGet(), k = String(w).toLowerCase();
  if (!d[k]) d[k] = { w: w, sent: sent || '', add: todayKey(), seen: 0, ok: 0, bad: 0, stage: 0, due: todayKey() };
  else if (sent && !d[k].sent) d[k].sent = sent;
  store.set('words', d); return d[k];
}
function wordHas(w) { return !!wordsGet()[String(w).toLowerCase()]; }
function wordDel(w) { const d = wordsGet(); delete d[String(w).toLowerCase()]; store.set('words', d); }
function enToZh(sent) { for (const g of DATA.listen) for (const it of g.items) if (it[0] === sent) return it[1]; return ''; }
/** 单词的中文释义：先查词典，再退回它所在句子的中文 */
function wordZh(w, sent) {
  const m = (DATA.wordZh || {})[String(w || '').toLowerCase()];
  if (m) return m;
  const p = (DATA.preheat || []).find(x => x[0].toLowerCase() === String(w || '').toLowerCase());
  if (p) return p[1];
  return enToZh(sent || '');
}
function wordsDue() { const d = wordsGet(), t = todayKey(); return Object.keys(d).filter(k => !d[k].due || d[k].due <= t); }
const WORD_IV = [1, 2, 4, 7, 15, 30, 60];
function wordGrade(k, ok) {
  const d = wordsGet(), it = d[k]; if (!it) return;
  it.stage = it.stage || 0; it.seen = (it.seen || 0) + 1; it.last = todayKey();
  if (ok) { it.stage = Math.min(it.stage + 1, WORD_IV.length - 1); it.ok = (it.ok || 0) + 1; it.due = addDays(todayKey(), WORD_IV[it.stage]); }
  else { it.stage = Math.max(0, it.stage - 1); it.bad = (it.bad || 0) + 1; it.due = todayKey(); }
  store.set('words', d);
}
function wordsHtml(s) {
  return String(s).split(/([A-Za-z][A-Za-z'’\-]*)/).map((p, i) =>
    (i % 2 === 1) ? `<span class="w" data-w="${esc(p)}">${esc(p)}</span>` : esc(p)).join('');
}
function renderWords() {
  const d = wordsGet();
  const keys = Object.keys(d).sort((a, b) => (d[b].add > d[a].add ? 1 : -1));
  const v = $('#v-words');
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <div><h1 style="margin:0">生词本</h1><small>${keys.length} 个词。点一下就读给你听。</small></div>
      <div class="row">
        <button class="btn sm" id="wPlayAll" ${keys.length ? '' : 'disabled'}>全部朗读</button>
        <button class="btn sm primary" id="wReview" ${keys.length ? '' : 'disabled'}>开始复习（到期 ${wordsDue().length}）</button>
        <button class="btn sm ghost" id="wClear" ${keys.length ? '' : 'disabled'}>清空</button>
      </div>
    </div>
    ${keys.length ? `<div class="card"><table><tbody>
      ${keys.map(k => { const it = d[k]; const m = wordZh(it.w || k, it.sent); return `<tr>
        <td style="width:22%"><button class="btn sm" data-say="${esc(k)}" style="font-family:var(--mono)">${esc(k)}</button></td>
        <td style="width:26%;color:var(--fg);font-size:13px">${esc(m || '—')}</td>
        <td style="width:34%;color:var(--dim);font-size:12.5px">${esc(it.sent || '')}</td>
        <td class="num"><span class="pill">${esc(it.add)}</span><button class="btn sm ghost" data-del="${esc(k)}">删</button></td>
      </tr>`; }).join('')}
    </tbody></table></div>` : `<div class="card"><p><small>还没有词。在「精读」里点一个词，就能加进来。</small></p></div>`}`;
  $$('[data-say]').forEach(b => b.onclick = () => TTS.speak(b.dataset.say, { rate: 0.9 }));
  $$('[data-del]').forEach(b => b.onclick = () => { wordDel(b.dataset.del); renderWords(); });
  const pa = $('#wPlayAll');
  if (pa) pa.onclick = async () => { for (const k of keys) { await TTS.speak(d[k].w, { rate: 0.9 }); await new Promise(r => setTimeout(r, 700)); } };
  const rv = $('#wReview'); if (rv) rv.onclick = () => drillV();
  const cl = $('#wClear');
  if (cl) cl.onclick = () => { if (confirm('清空生词本？')) { store.set('words', {}); renderWords(); } };
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 生词复习（句子挖空） ==================== */
function drillV() {
  const dueAll = wordsDue();
  const due = dueAll.slice(0, 12);
  const body = drillShell('生词复习', `到期 ${dueAll.length} 个 · 本轮 ${due.length} 个`);
  if (!due.length) {
    body.innerHTML = `<div class="card"><p><small>今天没有到期的词。生词本会按 1 / 2 / 4 / 7 / 15 / 30 天自己排期。</small></p>
      <div class="row"><button class="btn primary" data-go="words">回生词本</button>
      <button class="btn ghost" data-go="today">回今日</button></div></div>`;
    stopFn = () => {}; return;
  }
  let i = 0, ok = 0, bad = 0;
  function blankify(sent, word) {
    const escW = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp('\\b' + escW + '\\b', 'i');
    return re.test(sent) ? sent.replace(re, '______') : sent.replace(new RegExp(escW, 'i'), '______');
  }
  function render() {
    if (i >= due.length) return finish();
    const k = due[i], it = wordsGet()[k];
    const zh = enToZh(it.sent), cloze = it.sent ? blankify(it.sent, it.w) : '';
    body.innerHTML = `
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <small>第 ${i + 1} / ${due.length}</small><small style="color:var(--dim)">${it.stage || 0} 级</small>
        </div>
        <div class="bar" style="margin-bottom:14px"><i style="width:${i / due.length * 100}%"></i></div>
        ${zh ? `<div class="stage" style="min-height:120px">
          <div class="en" style="font-size:19px">${esc(zh)}</div>
          <div class="hint">这个词是什么？</div>
        </div>
        <div class="card tight" style="margin-top:12px;background:var(--bg)">
          <div style="font-size:16px;font-family:var(--mono);line-height:1.6">${esc(cloze)}</div>
        </div>` : `<div class="stage" style="min-height:120px">
          <div class="en" style="font-size:26px">${esc(it.w)}</div>
          <div class="hint">它是什么意思？（想不起来就点「不会」）</div>
        </div>`}
        <div class="row" style="margin-top:12px">
          <button class="btn sm ghost" id="vSay">🔊 听这句</button>
          <button class="btn sm ghost" id="vSayW">🔊 听这个词</button>
        </div>
        ${zh ? `<div class="row" style="margin-top:12px">
          <input id="vIn" placeholder="敲那个英文单词，回车" autocomplete="off" autocapitalize="off" spellcheck="false">
          <button class="btn primary" id="vGo">确认</button>
        </div>` : `<div class="keys" style="margin-top:12px">
          <button class="btn ok" id="vKnow">想起来了</button>
          <button class="btn bad" id="vNo">不会</button>
        </div>`}
        <div id="vAfter" class="hidden" style="margin-top:14px"></div>
      </div>`;
    $('#vSay').onclick = () => TTS.speak(it.sent || it.w, { rate: settings.rate });
    $('#vSayW').onclick = () => TTS.speak(it.w, { rate: 0.9 });
    const reveal = (good) => {
      wordGrade(k, good);
      if (good) ok++; else bad++;
      const after = $('#vAfter'); after.classList.remove('hidden');
      const meaning = wordZh(it.w, it.sent);
      after.innerHTML = `<div class="${good ? 'okbox' : 'warnbox'}">
          <b>${esc(it.w)}</b>${meaning ? ' —— ' + esc(meaning) : ''}
          ${it.sent ? `<div style="margin-top:6px;color:var(--dim);font-size:13px">${esc(it.sent)}</div>` : ''}
        </div>
        <div class="keys" style="margin-top:10px"><button class="btn primary" id="vNext">下一个</button></div>`;
      $('#vNext').onclick = () => { i++; render(); };
      if (!good) TTS.speak(it.w, { rate: 0.9 });
    };
    if (zh) {
      const inp = $('#vIn');
      const go = () => { const v = (inp.value || '').trim().toLowerCase().replace(/[.,;:!?]+$/, ''); reveal(v === it.w.toLowerCase()); };
      $('#vGo').onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') go(); };
      inp.focus();
    } else { $('#vKnow').onclick = () => reveal(true); $('#vNo').onclick = () => reveal(false); }
  }
  function finish() {
    body.innerHTML = `<div class="card"><h3>本轮复习完成</h3>
      <p>记得 <b style="color:var(--ok)">${ok}</b> · 没记住 <b style="color:var(--bad)">${bad}</b></p>
      <p><small>没记住的已经打回，明天还会出现；记住的排期往后推。</small></p>
      <div class="row" style="margin-top:12px"><button class="btn primary" data-go="words">回生词本</button>
      <button class="btn ghost" data-go="today">回今日</button></div></div>`;
    bumpCount('v');
    markDone('a', { vocabReview: { ok, bad } });
    stopFn = () => { TTS.cancel(); };
  }
  render();
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 听 R：听短段（2–3 句连听，B 段前一级） ==================== */
function drillR() {
  const chunks = (DATA.chunks || []).map(c => ({ en: 'chunk:' + c.id, c }));
  const picked = leastSeen(chunks, 5).map(x => x.c);
  let i = 0, hit = 0, passed = false, gen = 0;
  const body = drillShell('听 · 听短段', '2–3 句连起来听，然后回答一个关于「意思」的问题');

  function linesOf(c) {
    const out = [];
    (c.from || []).forEach(([id, a, b]) => {
      const d = DATA.dialogues.find(x => x.id === id);
      if (d) for (let k = a; k <= b && k < d.lines.length; k++) out.push(d.lines[k]);
    });
    return out;
  }

  function render() {
    if (i >= picked.length) return finish();
    const c = picked[i], lines = linesOf(c);
    body.innerHTML = `
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <small>第 ${i + 1} / ${picked.length} · ${esc(c.tag || '')}</small>
          <small style="color:var(--dim)">连听一遍</small>
        </div>
        <div class="bar" style="margin-bottom:14px"><i style="width:${i / picked.length * 100}%"></i></div>
        <div class="stage" style="min-height:110px">
          <div class="big pulse" id="rMain">🔊 听…</div>
          <div class="hint" id="rHint">听完再回答</div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn sm" id="rAgain">🔊 再听一遍</button>
          <button class="btn sm ghost" id="rSlow">🐢 慢速</button>
        </div>
        <div id="rQ" class="hidden" style="margin-top:12px">
          <div style="font-size:15px;margin-bottom:8px">${esc(c.q)}</div>
          <div class="grid" id="rOpts"></div>
          <div id="rVerdict" class="hidden" style="margin-top:12px"></div>
          <div id="rText" class="card tight hidden" style="margin-top:12px;background:var(--bg)"></div>
          <div class="row" style="margin-top:12px">
            <button class="btn primary hidden" id="rNextQ">下一题 →</button>
          </div>
        </div>
      </div>`;
    const play = async (rate) => {
      TTS.cancel();
      const my = ++gen;
      const r = rate != null ? rate : settings.rate;
      for (const l of lines) {
        if (my !== gen) return;
        const how = await TTS.speak(l[1], { alt: l[0] === 'A', rate: r });
        if (my !== gen || how === 'cancelled') return;
        await new Promise(res => setTimeout(res, 240));
      }
      if (my !== gen) return;
      const q = $('#rQ'); if (!q) return;
      q.classList.remove('hidden');
      const m = $('#rMain'); if (m) { m.textContent = '？'; m.className = 'big'; }
      const h = $('#rHint'); if (h) h.textContent = '回答这个问题';
    };
    play();
    $('#rAgain').onclick = () => play();
    $('#rSlow').onclick = () => play(0.72);

    const opts = $('#rOpts');
    opts.innerHTML = c.opts.map((o, k) => `<button class="btn" data-k="${k}" style="text-align:left">${esc(o)}</button>`).join('');
    $$('#rOpts [data-k]').forEach(b => b.onclick = () => {
      const right = +b.dataset.k === c.a;
      if (right) hit++;
      $$('#rOpts [data-k]').forEach(x => { x.disabled = true; x.style.opacity = .75; });
      // 正确项永久标绿；选错的话把你那条标红
      const optBtns = $$('#rOpts [data-k]');
      if (optBtns[c.a]) { optBtns[c.a].style.borderColor = 'var(--ok)'; optBtns[c.a].style.opacity = 1; }
      if (!right) { b.style.borderColor = 'var(--bad)'; b.style.opacity = 1; }

      const v = $('#rVerdict');
      v.classList.remove('hidden');
      v.innerHTML = right
        ? `<div class="okbox"><b>✓ 选对了</b></div>`
        : `<div class="warnbox"><b>✗ 选错了</b> —— 正确答案是：<b>${esc(c.opts[c.a])}</b></div>`;

      // 原文常驻显示，可以点每一句重听
      const tl = $('#rText');
      tl.classList.remove('hidden');
      tl.innerHTML = `<div class="row between" style="margin-bottom:6px">
          <h3 style="margin:0">原文（点句子重听）</h3>
          <button class="btn sm ghost" id="rReplayAll">🔊 整段重听</button>
        </div>
        ${lines.map((l, k) => `<p class="rline" data-k="${k}" style="margin:4px 0;font-size:13.5px;cursor:pointer">
          <span class="pill ${l[0] === 'C' ? '' : 'key'}">${l[0] === 'C' ? '客' : '我'}</span> ${esc(l[1])}</p>`).join('')}`;
      $$('#rText .rline').forEach(p => p.onclick = () => {
        const l = lines[+p.dataset.k];
        if (l) TTS.speak(l[1], { alt: l[0] === 'A', rate: settings.rate });
      });
      const ra = $('#rReplayAll');
      if (ra) ra.onclick = () => play();

      const nx = $('#rNextQ');
      nx.classList.remove('hidden');
      nx.onclick = () => { i++; render(); };
    });
  }

  function finish() {
    passed = hit >= 4;
    body.innerHTML = `
      <div class="card hi">
        <h3>听短段 <span class="pill ${passed ? 'ok' : 'warn'}">${passed ? '过' : '偏弱'}</span></h3>
        <div class="bignum">${hit}<span class="unit">/ 5</span></div>
        <p style="margin-top:10px"><small>${passed
          ? '这一级也稳了。下一步可以试着把 B 段的「三点复述」改成中文复述，再不行就继续练短段。'
          : '先别上 B 段。回到「听句选义」把 8/8 稳定住，再来。'}</small></p>
        <div class="row" style="margin-top:12px">
          <button class="btn primary" id="rNext">再来一组</button>
          <button class="btn ghost" data-go="today">回今日</button>
        </div>
      </div>`;
    bumpCount('r');
    seenTouch(chunks.map(x => x.en));
    markDone('a', { listenChunk: { hit, total: 5, pass: passed } });
    $('#rNext').onclick = () => drillR();
  }

  render();
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 听 L：听句选义（B 段的下面一级） ==================== */
function drillL() {
  const pool = [];
  DATA.listen.forEach(g => g.items.forEach(it => pool.push({ en: it[0], zh: it[1], g: g.g })));
  const gg = glossGet();
  const studied = pool.filter(p => (gg[p.en] || 0) >= 1);
  const src = studied.length >= 8 ? studied : pool;

  const arr = leastSeen(src, 8);
  const qs = arr.map(q => {
    const others = pool.filter(p => p.zh !== q.zh).map(p => p.zh);
    const wrong = [];
    while (wrong.length < 3 && others.length) {
      const x = others.splice(Math.floor(Math.random() * others.length), 1)[0];
      if (!wrong.includes(x)) wrong.push(x);
    }
    const opts = [q.zh].concat(wrong);
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    return { en: q.en, opts, a: opts.indexOf(q.zh) };
  });

  let i = 0, hit = 0, passed;

  const body = drillShell('听 · 听句选义', '只播英文，选意思。比 B 段低一级，比 A 段难一级');

  function render() {
    if (i >= qs.length) return finish();
    const q = qs[i];
    body.innerHTML = `
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <small>第 ${i + 1} / ${qs.length}</small><small style="color:var(--dim)">播完选意思</small>
        </div>
        <div class="bar" style="margin-bottom:14px"><i style="width:${i / qs.length * 100}%"></i></div>
        <div class="stage" style="min-height:110px">
          <div class="big" id="lMain">🔊 听</div>
          <div class="hint">这句是什么意思？</div>
        </div>
        <div class="row" style="margin-top:12px">
          <button class="btn sm" id="lSay">🔊 再听</button>
          <button class="btn sm ghost" id="lSlow">🐢 慢速</button>
        </div>
        <div class="grid" style="margin-top:12px" id="lOpts"></div>
      </div>`;
    const play = () => TTS.speak(q.en, { rate: settings.rate });
    $('#lSay').onclick = play;
    $('#lSlow').onclick = () => TTS.speak(q.en, { rate: 0.72 });
    play();
    $('#lOpts').innerHTML = q.opts.map((o, k) => `<button class="btn" data-k="${k}" style="text-align:left">${esc(o)}</button>`).join('');
    $$('#lOpts [data-k]').forEach(b => b.onclick = () => {
      const right = +b.dataset.k === q.a;
      if (right) hit++;
      $$('#lOpts [data-k]').forEach(x => x.disabled = true);
      b.style.borderColor = right ? 'var(--ok)' : 'var(--bad)';
      const main = $('#lMain');
      if (main) { main.textContent = q.en; main.className = 'en'; main.style.fontSize = '18px'; }
      setTimeout(() => { i++; render(); }, 420);
    });
  }

  function finish() {
    passed = hit >= 6;
    body.innerHTML = `
      <div class="card hi">
        <h3>听句选义 <span class="pill ${passed ? 'ok' : 'warn'}">${passed ? '过' : '偏弱'}</span></h3>
        <div class="bignum">${hit}<span class="unit">/ 8</span></div>
        <p style="margin-top:10px"><small>${passed
          ? '这一级稳了。下一步是「听两句、三句」，再往后才是 B 段整段。'
          : '先别上 B 段。回「精读」把没读熟的句子再看一遍，明天再来。'}</small></p>
        <div class="row" style="margin-top:12px">
          <button class="btn primary" id="lNext">再来一组</button>
          <button class="btn ghost" data-go="today">回今日</button>
        </div>
      </div>`;
    bumpCount('l');
    seenTouch(qs);
    markDone('a', { listenTest: { hit, total: 8, pass: passed } });
    $('#lNext').onclick = () => drillL();
  }

  render();
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 精读验收（12 题，自动判分） ==================== */
function drillT() {
  const pool = [];
  DATA.listen.forEach(g => g.items.forEach(it => pool.push({ en: it[0], zh: it[1] })));
  // 按「最久没做过」轮转，而不是每次重新随机
  const arr = leastSeen(pool, 12);
  const qs = arr.map(q => {
    const others = pool.filter(p => p.zh !== q.zh).map(p => p.zh);
    const wrong = [];
    while (wrong.length < 3 && others.length) {
      const x = others.splice(Math.floor(Math.random() * others.length), 1)[0];
      if (!wrong.includes(x)) wrong.push(x);
    }
    const opts = [q.zh].concat(wrong);
    for (let i = opts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [opts[i], opts[j]] = [opts[j], opts[i]]; }
    return { en: q.en, opts, a: opts.indexOf(q.zh) };
  });
  let i = 0, hit = 0;
  const body = drillShell('精读验收', '可听英文，选意思。通过线 10 / 12');
  function render() {
    if (i >= qs.length) return finish();
    const q = qs[i];
    body.innerHTML = `<div class="card">
      <div class="row between" style="margin-bottom:10px"><small>第 ${i + 1} / ${qs.length}</small><small id="tLive"></small></div>
      <div class="bar" style="margin-bottom:14px"><i style="width:${i / qs.length * 100}%"></i></div>
      <div class="stage" style="min-height:120px"><div class="en" style="font-size:20px">${esc(q.en)}</div>
      <div class="hint">这句是什么意思？</div></div>
      <div class="row" style="justify-content:center;margin-top:10px">
        <button class="btn sm ghost" id="tSay">🔊 读这句</button>
      </div>
      <div class="grid" style="margin-top:12px" id="tOpts"></div></div>`;
    $('#tSay').onclick = () => TTS.speak(q.en, { rate: settings.rate });
    $('#tOpts').innerHTML = q.opts.map((o, k) => `<button class="btn" data-k="${k}" style="text-align:left">${esc(o)}</button>`).join('');
    $$('#tOpts [data-k]').forEach(b => b.onclick = () => {
      if (+b.dataset.k === q.a) hit++;
      $$('#tOpts [data-k]').forEach(x => x.disabled = true);
      b.style.borderColor = (+b.dataset.k === q.a) ? 'var(--ok)' : 'var(--bad)';
      setTimeout(() => { i++; render(); }, 320);
    });
    TTS.speak(q.en, { rate: settings.rate });
  }
  function finish() {
    const pass = hit >= 10;
    body.innerHTML = `<div class="card hi"><h3>验收结果 <span class="pill ${pass ? 'ok' : 'bad'}">${pass ? '通过' : '没过'}</span></h3>
      <div class="bignum">${hit}<span class="unit">/ 12</span></div>
      <p style="margin-top:10px"><small>${pass ? '这 60 句你确实读懂了。下一步进「说 · 中译英」。' : '没过线。把错的句子回到精读里再看一遍，明天再测。'}</small></p>
      <div class="row" style="margin-top:12px"><button class="btn primary" id="tAgain">再测一次</button>
      <button class="btn ghost" data-go="today">回今日</button></div></div>`;
    bumpCount('t');
    seenTouch(qs);
    markDone('a', { glossTest: { hit, total: 12, pass } });
    $('#tAgain').onclick = () => drillT();
  }
  render();
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 精读（读懂优先） ==================== */
function glossGet() { return store.get('gloss', {}); }
function renderRead() {
  const g = glossGet();
  const allEn = [];
  DATA.listen.forEach(gr => gr.items.forEach(it => allEn.push(it[0])));
  const done = allEn.filter(e => (g[e] || 0) >= 1).length;
  const v = $('#v-read');
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <div><h1 style="margin:0">精读 · 读懂优先</h1>
      <small>60 句，分 6 组。每组 10 句，约 6 分钟。把「读都读不懂」这一关先过掉。</small></div>
      <span class="pill ${done >= 60 ? 'ok' : ''}">${done} / 60 已读</span>
    </div>
    <div class="card tight">
      <div class="bar"><i style="width:${done / 60 * 100}%"></i></div>
      <p style="margin-top:8px"><small>每句只标<b>真正卡人的那一处</b>：熟词的生义、固定搭配、行业术语。不是逐词翻译。</small></p>
    </div>
    ${DATA.listen.map((gr, i) => {
      const n = gr.items.length;
      const d = gr.items.filter(it => (g[it[0]] || 0) >= 1).length;
      const bad = gr.items.filter(it => (g[it[0]] || 0) === 2).length;
      return `<div class="card tight">
        <div class="row between">
          <div>
            <b>${esc(gr.g)}</b>
            <div><small style="color:var(--dim)">${d}/${n} 已读${bad ? ' · <span style="color:var(--bad)">' + bad + ' 句还不懂</span>' : ''}</small></div>
          </div>
          <button class="btn sm ${d >= n ? 'ghost' : 'primary'}" data-g="${i}">${d >= n ? '重读' : '开始'}</button>
        </div>
        <div class="bar" style="margin-top:8px"><i style="width:${n ? d / n * 100 : 0}%"></i></div>
      </div>`;
    }).join('')}`;
  $$('[data-g]').forEach(b => b.onclick = () => drillG(+b.dataset.g));
}

function drillG(gi) {
  const gr = DATA.listen[gi];
  const items = gr.items.map(it => ({ en: it[0], zh: it[1], note: DATA.gloss[it[0]] || '（无注解）' }));
  let i = 0, revealed = false, marks = { ok: 0, bad: 0 };

  const body = drillShell('精读 · ' + gr.g, '先自己读一遍。翻得出来就点「我懂了」，翻不出来就「看注解」');
  body.innerHTML = `
    <div class="card">
      <div class="row between" style="margin-bottom:10px">
        <small id="gProg"></small><small id="gLive"></small>
      </div>
      <div class="bar" style="margin-bottom:14px"><i id="gBar" style="width:0%"></i></div>
      <div class="stage" style="min-height:150px">
        <div class="en" id="gEn" style="font-size:23px"></div>
        <div class="hint" id="gHint">先读一遍，能翻成中文吗？</div>
      </div>
      <div class="row" style="margin:12px 0 0">
        <button class="btn sm" id="gSay">🔊 读这句</button>
        <button class="btn sm ghost" id="gSlow">🐢 慢速</button>
        <span class="pill" style="margin-left:auto">点词 → 听读音 / 加生词本</span>
      </div>
      <div class="card tight hidden" id="wBar" style="margin:10px 0 0;background:var(--bg)">
        <div class="row between">
          <b id="wWord" style="font-family:var(--mono);font-size:16px"></b>
          <div class="row">
            <button class="btn sm ghost" id="wSay">🔊 再听</button>
            <button class="btn sm primary" id="wAdd">＋ 生词本</button>
          </div>
        </div>
      </div>
      <div class="card hidden" id="gAns" style="margin:14px 0 0;background:var(--bg)">
        <div style="font-size:16px;margin-bottom:8px" id="gZh"></div>
        <div style="color:var(--warn);font-size:13.5px" id="gNote"></div>
      </div>
      <div class="keys" id="gK1">
        <button class="btn primary" id="gShow">看注解</button>
        <button class="btn ghost" id="gKnow">我懂了（跳过注解）</button>
      </div>
      <div class="keys hidden" id="gK2">
        <button class="btn ok" id="gOk">懂了</button>
        <button class="btn bad" id="gBad">还是不懂</button>
      </div>
    </div>`;

  function render() {
    const it = items[i];
    if (!it) return finish();
    revealed = false;
    $('#gProg').textContent = `${i + 1} / ${items.length}`;
    $('#gBar').style.width = (i / items.length * 100) + '%';
    $('#gEn').innerHTML = wordsHtml(it.en);
    $('#gHint').textContent = '先读一遍，能翻成中文吗？';
    $('#wBar').classList.add('hidden');
    $('#gAns').classList.add('hidden');
    $('#gK1').classList.remove('hidden');
    $('#gK2').classList.add('hidden');
    $('#gZh').textContent = it.zh;
    $('#gNote').textContent = '卡点：' + it.note;
  }

  function next(mark) {
    const g = glossGet();
    const it = items[i];
    g[it.en] = mark;      // 1=懂了 2=还是不懂
    store.set('gloss', g);
    if (mark === 1) marks.ok++; else marks.bad++;
    i++;
    render();
  }

  function finish() {
    $('#gBar').style.width = '100%';
    $('#gEn').textContent = '这一组读完';
    $('#gHint').textContent = `懂 ${marks.ok} · 还是不懂 ${marks.bad}`;
    $('#gAns').classList.add('hidden');
    $('#gK1').classList.add('hidden');
    $('#gK2').classList.add('hidden');
    markDone('a', { read: { group: gr.g, ok: marks.ok, bad: marks.bad } });
    const d = document.createElement('div');
    d.className = 'card';
    d.innerHTML = `
      <h3>这一组完成</h3>
      <p>懂 <b style="color:var(--ok)">${marks.ok}</b> · 还是不懂 <b style="color:var(--bad)">${marks.bad}</b></p>
      <p><small>${marks.bad > 4
        ? '不懂的偏多。别急着往下读——先把这组里标了「还是不懂」的再过一遍，或者问我。'
        : '这一组够了。可以去速记把对应的词块接上，或者读下一组。'}</small></p>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" data-go="read">回精读目录</button>
        ${gi + 1 < DATA.listen.length ? `<button class="btn ghost" id="gNextGrp">读下一组</button>` : ''}
      </div>`;
    $('#drillBody').appendChild(d);
    const nb = $('#gNextGrp');
    if (nb) nb.onclick = () => drillG(gi + 1);
  }

  $('#gShow').onclick = () => {
    revealed = true;
    $('#gAns').classList.remove('hidden');
    $('#gK1').classList.add('hidden');
    $('#gK2').classList.remove('hidden');
    $('#gHint').textContent = '看完了，判断：这次真的懂了没有？';
  };
  $('#gKnow').onclick = () => next(1);
  $('#gOk').onclick = () => next(1);
  $('#gBad').onclick = () => next(2);

  const curSentence = () => (items[i] ? items[i].en : '');
  const gSay = $('#gSay'), gSlow = $('#gSlow');
  if (gSay) gSay.onclick = () => TTS.speak(curSentence(), { rate: settings.rate });
  if (gSlow) gSlow.onclick = () => TTS.speak(curSentence(), { rate: 0.72 });

  let picked = '';
  $('#gEn').onclick = e => {
    const sp = e.target.closest('.w');
    if (!sp) return;
    picked = sp.dataset.w;
    TTS.speak(picked, { rate: 0.9 });
    const bar = $('#wBar');
    bar.classList.remove('hidden');
    $('#wWord').textContent = picked;
    const inList = wordHas(picked);
    const addBtn = $('#wAdd');
    addBtn.textContent = inList ? '✓ 已在生词本' : '＋ 生词本';
    addBtn.classList.toggle('primary', !inList);
    addBtn.onclick = () => {
      if (wordHas(picked)) { toast('已经在生词本里了'); return; }
      wordAdd(picked, curSentence());
      addBtn.textContent = '✓ 已加入';
      addBtn.classList.remove('primary');
      toast('已加入生词本');
    };
  };
  const wSay = $('#wSay');
  if (wSay) wSay.onclick = () => { if (picked) TTS.speak(picked, { rate: 0.9 }); };

  render();
  stopFn = () => { TTS.cancel(); };
}

/* ==================== 速记 M：声音优先 ==================== */
function drillM() {
  const vocab = store.get('vocab', {});
  const pool = DATA.preheat.map(p => ({ en: p[0], zh: p[1] }));
  const score = it => {
    const v = vocab[it.en];
    if (!v || (v.k + v.u) === 0) return 1000;      // 没见过的优先
    return v.u * 2 - v.k;                          // 老忘的其次
  };
  const group = pool.slice().sort((a, b) => score(b) - score(a)).slice(0, 6);

  let ai = 0, queue = [], cur = null, running = false, t0 = 0, timer = null;
  const stats = {};
  group.forEach(g => { stats[g.en] = { miss: 0, n: 0 }; });

  const body = drillShell('速记 · 声音优先', `${group.length} 个一组 · 词块库共 ${DATA.preheat.length} 个`);
  body.innerHTML = `
    <div class="card">
      <div class="row between" style="margin-bottom:10px">
        <small id="mPhase"></small><small id="mCount"></small>
      </div>
      <div class="stage" id="mStage" style="min-height:170px">
        <div class="en" id="mEn" style="font-size:26px">点开始</div>
        <div class="hint" id="mZh"></div>
      </div>
      <div class="keys" id="mKeys"><button class="btn primary lg" id="mStart">开始（约 6 分钟一组）</button></div>
      <div class="keys hidden" id="mKeysA"><button class="btn primary lg" id="mNext">下一个</button></div>
      <div class="keys hidden" id="mKeysB">
        <div class="k j" id="mYes"><span class="cap">J</span> 想起来了</div>
        <div class="k k" id="mNo"><span class="cap">K</span> 没想起</div>
        <div class="k" id="mAgain"><span class="cap">R</span> 再听</div>
      </div>
    </div>
    <div class="warnbox">第一遍<b>看+听</b>（建立连接）；第二遍<b>只听不看</b>（这才是你要练的那一跳）。没想起就按 K，它会排到队尾再来。</div>
    <div class="card hidden" id="mRes"></div>`;

  const $en = () => $('#mEn'), $zh = () => $('#mZh');
  const setStage = (en, zh, cls) => {
    const a = $en(), b = $zh();
    if (!a) return;
    a.textContent = en; a.className = 'en' + (cls ? ' ' + cls : '');
    b.textContent = zh || '';
  };

  async function phaseA() {
    if (!running) return;
    if (ai >= group.length) return phaseB();
    const it = group[ai];
    $('#mPhase').textContent = '第一步 · 看+听（建立连接）';
    $('#mCount').textContent = `${ai + 1}/${group.length}`;
    setStage(it.en, it.zh);
    TTS.speak(it.en, { rate: settings.rate });
    ai++;
  }

  function phaseB() {
    queue = group.slice();
    $('#mKeysA').classList.add('hidden');
    $('#mKeysB').classList.remove('hidden');
    $('#mPhase').textContent = '第二步 · 只听不看';
    nextB();
  }

  async function nextB() {
    if (!running) return;
    if (!queue.length) return finish();
    cur = queue[0];
    $('#mCount').textContent = `剩 ${queue.length}`;
    setStage('🔊', '听声音，想中文');
    const how = await TTS.speak(cur.en, { rate: settings.rate });
    if (!running || how === 'cancelled') return;
    t0 = performance.now();
    setStage('？', '想起来了按 J，没想起按 K');
    clearTimeout(timer);
    timer = setTimeout(() => answerB(false), 7000);
  }

  function answerB(ok) {
    if (!running || !cur) return;
    clearTimeout(timer);
    const it = cur;
    stats[it.en].n++;
    const v = store.get('vocab', {});
    const rec = v[it.en] || { k: 0, u: 0 };
    if (ok) { rec.k++; queue.shift(); } else { rec.u++; stats[it.en].miss++; queue.shift(); queue.push(it); }
    v[it.en] = rec;
    store.set('vocab', v);
    setStage(it.en, it.zh);
    setTimeout(() => { if (running) nextB(); }, ok ? 700 : 2200);
    cur = null;
  }

  function finish() {
    running = false;
    $('#mKeysB').classList.add('hidden');
    setStage('这一组过了', '看下面的统计');
    bumpCount('m');
    const hard = group.filter(g => stats[g.en].miss > 0).sort((a, b) => stats[b.en].miss - stats[a.en].miss);
    const totalMiss = group.reduce((a, g) => a + stats[g.en].miss, 0);
    const doneAll = Object.keys(store.get('vocab', {})).filter(k => (store.get('vocab', {})[k].k || 0) >= 2).length;
    const r = $('#mRes');
    r.classList.remove('hidden');
    r.innerHTML = `
      <h3>这一组 <span class="pill ${totalMiss <= 3 ? 'ok' : 'warn'}">总卡 ${totalMiss} 次</span></h3>
      <table><tbody>
        ${group.map(g => `<tr><td style="width:46%">${esc(g.en)}</td><td style="color:var(--dim)">${esc(g.zh)}</td>
          <td class="num">${stats[g.en].miss ? '<span class="pill bad">卡 ' + stats[g.en].miss + '</span>' : '<span class="pill ok">一次过</span>'}</td></tr>`).join('')}
      </tbody></table>
      ${hard.length ? `<p style="margin-top:10px"><small>卡过的这些，明天速记会<b>优先再端出来</b>（不是从第 1 组重新开始）。</small></p>` : ''}
      <p style="margin-top:8px"><small>全库进度：<b>${doneAll} / ${DATA.preheat.length}</b> 个已达到「连续两次想得起」。</small></p>
      <div class="row" style="margin-top:12px">
        <button class="btn primary" id="mNextGroup">再来一组（下一批新词）</button>
        <button class="btn ghost" data-go="today">回今日</button>
      </div>`;
    $('#mNextGroup').onclick = () => drillM();
  }

  $('#mStart').onclick = () => {
    running = true; ai = 0;
    $('#mStart').classList.add('hidden');
    $('#mKeysA').classList.remove('hidden');
    phaseA();
  };
  $('#mNext').onclick = () => { if (running) phaseA(); };
  $('#mYes').onclick = () => answerB(true);
  $('#mNo').onclick = () => answerB(false);
  $('#mAgain').onclick = () => { if (cur) TTS.speak(cur.en, { rate: settings.rate }); };

  const onKey = e => {
    if (!running) return;
    const k = e.key.toLowerCase();
    if (!$('#mKeysB').classList.contains('hidden')) {
      if (k === 'j') { e.preventDefault(); answerB(true); }
      if (k === 'k') { e.preventDefault(); answerB(false); }
      if (k === 'r') { e.preventDefault(); if (cur) TTS.speak(cur.en, { rate: settings.rate }); }
    } else if (k === 'enter' || k === ' ') { e.preventDefault(); phaseA(); }
  };
  document.addEventListener('keydown', onKey);
  stopFn = () => { running = false; clearTimeout(timer); cur = null; TTS.cancel(); document.removeEventListener('keydown', onKey); };
}

/* ==================== 素材库 ==================== */
function renderLib() {
  let tab = renderLib.tab || 'listen';
  const v = $('#v-lib');
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <h1 style="margin:0">素材库</h1>
      <small>听块 60 · 表达块 60 · 对话 6</small>
    </div>
    <div class="row" style="margin-bottom:14px">
      ${[['pre', '预热词块 36'], ['listen', '客户会说的（听）'], ['speak', '你要说的（说）'], ['dlg', '会议对话 6 段']].map(([k, n]) =>
        `<button class="btn sm ${tab === k ? 'primary' : 'ghost'}" data-tab="${k}">${n}</button>`).join('')}
    </div>
    <div id="libBody"></div>`;
  $$('[data-tab]').forEach(b => b.onclick = () => { renderLib.tab = b.dataset.tab; renderLib(); });

  const body = $('#libBody');
  if (tab === 'pre') {
    body.innerHTML = `
      <div class="card">
        <h3>预热词块 · 售前的最小砖块</h3>
        <p><small>不是句子，是块。先把这些块的声音和意思接上，再去碰整句。每条给 4 秒以上都算正常。</small></p>
        <div class="row" style="margin-bottom:10px">
          <button class="btn sm primary" data-drill="m">用「速记」模式过这批（声音优先，一次 6 个）</button>
        </div>
        <table><tbody>
          ${DATA.preheat.map((p, i) => `<tr>
            <td style="width:44%">${esc(p[0])}</td>
            <td style="width:40%;color:var(--dim)">${esc(p[1])}</td>
            <td class="num"><button class="btn sm ghost" data-pre="${i}">▶</button></td>
          </tr>`).join('')}
        </tbody></table>
        <div class="row" style="margin-top:10px"><button class="btn sm ghost" id="preAll">全部连播</button></div>
      </div>`;
    $$('[data-pre]').forEach(b => b.onclick = () => TTS.speak(DATA.preheat[+b.dataset.pre][0], { rate: settings.rate }));
    const pa = $('#preAll');
    if (pa) pa.onclick = async () => { for (const p of DATA.preheat) { await TTS.speak(p[0], { rate: settings.rate }); await new Promise(r => setTimeout(r, 700)); } };
    return;
  }
  if (tab === 'listen' || tab === 'speak') {
    const groups = tab === 'listen' ? DATA.listen : DATA.speak;
    body.innerHTML = groups.map((g, gi) => `
      <div class="card">
        <div class="row between" style="margin-bottom:8px">
          <h3 style="margin:0">${esc(tab === 'listen' ? g.g : g.c)}</h3>
          <button class="btn sm ghost" data-playall="${gi}">全部连播</button>
        </div>
        <table><tbody>
          ${g.items.map((it, ii) => `<tr>
            <td style="width:56%">${esc(it[0])}</td>
            <td style="width:32%;color:var(--dim)">${esc(it[1])}</td>
            <td class="num"><button class="btn sm ghost" data-say="${gi}:${ii}">▶</button></td>
          </tr>`).join('')}
        </tbody></table>
      </div>`).join('');
    $$('[data-say]').forEach(b => b.onclick = () => {
      const [gi, ii] = b.dataset.say.split(':').map(Number);
      TTS.speak(groups[gi].items[ii][0], { rate: settings.rate });
    });
    $$('[data-playall]').forEach(b => b.onclick = async () => {
      const g = groups[+b.dataset.playall];
      for (const it of g.items) { await TTS.speak(it[0], { rate: settings.rate }); await new Promise(r => setTimeout(r, 500)); }
    });
  } else {
    body.innerHTML = DATA.dialogues.map(d => `
      <div class="card">
        <div class="row between">
          <div><h3 style="margin:0">${esc(d.title)} <span class="pill">${esc(d.tag)}</span></h3>
          <small>${d.lines.length} 句</small></div>
          <div class="row"><button class="btn sm" data-dlgplay="${d.id}">▶ 播一遍</button>
          <button class="btn sm ghost" data-dlgtog="${d.id}">看稿</button></div>
        </div>
        <div class="hidden" data-dlgtxt="${d.id}" style="margin-top:10px">
          ${d.lines.map(l => `<p style="font-size:13.5px;margin:4px 0"><span class="pill ${l[0] === 'C' ? '' : 'key'}">${l[0] === 'C' ? '客' : '我'}</span> ${esc(l[1])}</p>`).join('')}
          <hr><h3>三点标准答案</h3><ol style="margin:0;padding-left:20px;font-size:13.5px">${d.points.map(p => `<li>${esc(p)}</li>`).join('')}</ol>
        </div>
      </div>`).join('');
    $$('[data-dlgplay]').forEach(b => b.onclick = () => {
      const d = DATA.dialogues.find(x => x.id === b.dataset.dlgplay);
      playDialogue(d, {});
    });
    $$('[data-dlgtog]').forEach(b => b.onclick = () => {
      const el = $(`[data-dlgtxt="${b.dataset.dlgtog}"]`);
      el.classList.toggle('hidden');
    });
  }
}

/* ==================== LLM ==================== */
async function llm(messages, opt) {
  opt = opt || {};
  if (!settings.key) throw new Error('没有填 API key（去「设置」）');
  const url = settings.baseUrl.replace(/\/+$/, '') + '/chat/completions';
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + settings.key },
      body: JSON.stringify({
        model: settings.model,
        messages,
        temperature: opt.temperature != null ? opt.temperature : 0.8,
        max_tokens: opt.max_tokens || 400,
      }),
    });
  } catch (e) {
    throw new Error('请求发不出去：请检查网络、API Key 或接口地址（CORS/网络问题）。');
  }
  if (!res.ok) {
    const t = await res.text();
    throw new Error('接口返回 ' + res.status + '：' + t.slice(0, 220));
  }
  const j = await res.json();
  const msg = j.choices && j.choices[0] && j.choices[0].message;
  return msg ? msg.content : '';
}

/* ==================== 对话 ==================== */
let chatState = null;

function renderChat() {
  const el = $('#v-chat');
  el.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <h1 style="margin:0">AI 客户对练</h1>
      <small>${settings.key ? '<span class="pill ok">已配置 key</span>' : '<span class="pill bad">未配置 key</span>'}</small>
    </div>
    <div class="card" id="pick">
      ${location.protocol === 'file:' ? `
      <div class="warnbox" style="margin-bottom:14px;border-left-color:var(--bad);background:#2b1417">
        <b>你现在是用 file:// 直接打开的，语音识别在这下面基本不能用。</b><br>
        关掉这个标签页，双击 <b>启动.cmd</b>，从 <b>http://localhost:8787</b> 打开，麦克风才会放行。
      </div>` : ''}
      ${settings.key ? '' : `
      <div class="warnbox" style="margin-bottom:14px">
        没有 key，对话会走剧本模式（客户只念固定台词）。<button class="btn sm primary" data-go="setup" style="margin-left:8px">去填 key</button>
      </div>`}
      <h3>选一个客户</h3>
      <div class="grid" style="grid-template-columns:1fr 1fr">
        ${DATA.scenarios.map(s => `<button class="btn" data-sc="${s.id}" style="text-align:left;padding:12px">
          <b>${esc(s.name)}</b><br><small style="color:var(--dim)">${esc(s.who)}</small></button>`).join('')}
      </div>
    </div>
    <div class="card hidden" id="room">
      <div class="row between" style="margin-bottom:8px">
        <div><b id="roomName"></b> <small id="roomWho" style="color:var(--dim)"></small></div>
        <div class="row">
          <small id="turnInfo" style="color:var(--dim)"></small>
          <button class="btn sm ghost" id="endBtn">结束并评价</button>
          <button class="btn sm ghost" data-go="today">退出</button>
        </div>
      </div>
      <div class="warnbox" style="margin-bottom:10px;font-size:12.5px">
        <b>四件事别忘了：</b>复述确认 → 问代价 → 说不／要时间 → 定下一步（谁·做什么·什么时候）
      </div>
      <div class="msgs" id="msgs"></div>
      <hr>
      <div class="row">
        <button class="btn primary" id="talkBtn">点一下开始说（或按住空格）</button>
        <button class="btn ghost sm" id="replayBtn" disabled>重播客户</button>
        <span id="recBadge" class="pill" style="display:none">● 正在录音</span>
      </div>
      <div class="row" style="margin-top:8px">
        <input id="typeIn" placeholder="也可以直接打字说（说完回车）">
      </div>
      <div id="interim" style="min-height:20px;color:var(--dim);font-size:13px;margin-top:6px"></div>
    </div>
    <div class="card hidden" id="report"></div>`;

  $$('[data-sc]').forEach(b => b.onclick = () => startChat(b.dataset.sc));
  $('#endBtn').onclick = endChat;
  $('#talkBtn').onclick = toggleTalk;
  $('#replayBtn').onclick = () => { if (chatState && chatState.last) TTS.speak(chatState.last); };
  $('#typeIn').onkeydown = e => {
    if (e.key === 'Enter' && e.target.value.trim()) { const t = e.target.value.trim(); e.target.value = ''; userSaid(t); }
  };
}

let talking = false;
function talkLabel(txt) { const b = $('#talkBtn'); if (b) b.textContent = txt; }

function startTalk() {
  if (!chatState || talking) return;
  if (SR.listening || SR.uploading) { toast('正在识别上一句，稍等'); return; }
  if (TTS.speaking) { toast('客户还在说话，等它说完再说'); return; }
  if (!SR.ok) { toast('语音输入不可用：请检查 DeepSeek key 与麦克风权限，或直接打字'); return; }
  talking = true;
  talkLabel('在听…（说完/再点一下结束）');
  const status = s => {
    const i = $('#interim'); if (i) i.textContent = s;
    talkLabel(s.indexOf('识别') >= 0 ? '识别中…' : '在听…（说完/再点一下结束）');
  };
  SR.start({
    onInterim: t => { const i = $('#interim'); if (i) i.textContent = t; },
    onStatus: status,
    onEnd: txt => {
      talking = false;
      talkLabel('点一下开始说（或按住空格）');
      const i = $('#interim'); if (i) i.textContent = '';
      if (txt && txt.trim()) userSaid(txt.trim());
      else toast('没听清，再说一次或直接打字');
    },
    onError: e => {
      talking = false;
      talkLabel('点一下开始说（或按住空格）');
      const i = $('#interim'); if (i) i.textContent = '';
      toast('识别失败：' + srErrText(e));
    },
  });
}
function stopTalk() {
  if (talking) {
    talking = false;
    talkLabel('识别中…');
    SR.stop();
  }
}
function toggleTalk() { if (talking) stopTalk(); else startTalk(); }

/* 按住空格说话 */
document.addEventListener('keydown', e => {
  if (e.code !== 'Space' || e.repeat || !chatState) return;
  const t = e.target;
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  if ($('#room') && !$('#room').classList.contains('hidden')) { e.preventDefault(); startTalk(); }
});
document.addEventListener('keyup', e => {
  if (e.code !== 'Space' || !chatState) return;
  const t = e.target;
  if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
  stopTalk();
});

function refreshRoom() {
  const ti = $('#turnInfo');
  if (ti && chatState) ti.textContent = `第 ${chatState.turns} 轮`;
}

function startChat(scId) {
  const sc = DATA.scenarios.find(s => s.id === scId);
  chatState = { sc, msgs: [], last: '', turns: 0, t0: Date.now() };
  $('#pick').classList.add('hidden');
  $('#room').classList.remove('hidden');
  $('#roomName').textContent = sc.name;
  $('#roomWho').textContent = '· ' + sc.who;
  $('#msgs').innerHTML = '';
  addMsg('them', sc.name, sc.open);
  chatState.last = sc.open;
  $('#replayBtn').disabled = false;
  refreshRoom();
  // 整场录音：这就是这一段的物证，结束后可下载
  Rec.start().then(() => {
    chatState.recOk = true;
    const b = $('#recBadge'); if (b) b.style.display = '';
  }).catch(() => { toast('录音没开（不影响对话）'); });
  stopFn = () => { TTS.cancel(); SR.stop(); if (chatState && chatState.recOk) Rec.stop(true); };
  TTS.speak(sc.open);
}

function addMsg(cls, who, text) {
  const d = document.createElement('div');
  d.className = 'msg ' + cls;
  d.innerHTML = (who ? `<div class="who">${esc(who)}</div>` : '') + esc(text);
  $('#msgs').appendChild(d);
  $('#msgs').scrollTop = $('#msgs').scrollHeight;
}

async function userSaid(text) {
  if (!chatState) return;
  addMsg('me', '我', text);
  chatState.msgs.push({ role: 'user', content: text });
  chatState.turns++;

  if (!settings.key) {
    // 剧本模式：给一个通用追问
    const fallback = ['Can you put a number on that?', "That's not enough for me. What else?", 'And who pays for that?'];
    const line = fallback[Math.min(chatState.turns - 1, fallback.length - 1)];
    setTimeout(() => { addMsg('them', chatState.sc.name, line); TTS.speak(line); chatState.last = line; refreshRoom(); }, 300);
    refreshRoom();
    return;
  }

  const sys = `你在扮演一位客户，和一位中国供应商的技术型售前对话。全程只用英语，口语化，句子短。
客户设定：${chatState.sc.who}。${chatState.sc.brief}
规则：
- 你只说自己作为客户关心的事，不要替对方说话，不要给建议，不要替对方总结。
- 每次回复 1-2 句，最多 35 个词。可以有口头填充词（well, honestly, look）。
- 如果对方说得含糊，就追问具体数字、日期、谁负责。
- 如果对方说没听懂、要求重复（could you repeat / sorry / I didn't catch that），你要换一种更简单的说法重说一遍，不要原句照搬。
- 如果对方连续两轮没给出数字、时间或负责人，你就直接逼问：So what's the number? / When exactly? / Who signs off on that?
- 如果对方明显答不上来，你会不耐烦但不侮辱人。
- 不要输出任何解释、旁白、括号说明。只输出你要说的英语。`;

  try {
    const reply = await llm([{ role: 'system', content: sys }].concat(chatState.msgs), { max_tokens: 160 });
    const clean = reply.trim().replace(/^["']|["']$/g, '');
    chatState.msgs.push({ role: 'assistant', content: clean });
    chatState.last = clean;
    addMsg('them', chatState.sc.name, clean);
    TTS.speak(clean);
  } catch (e) {
    addMsg('sys', '', '接口错误：' + e.message);
  }
  refreshRoom();
}

async function endChat() {
  if (!chatState) return;
  TTS.cancel(); SR.stop(); stopTalk();
  const st = chatState;
  if (st.ended) return;
  st.ended = true;

  let audioUrl = null;
  if (st.recOk) {
    try { const r = await Rec.stop(); audioUrl = r && r.url; } catch (e) {}
    const b = $('#recBadge'); if (b) b.style.display = 'none';
  }
  st.audioUrl = audioUrl;

  const rep = $('#report');
  rep.classList.remove('hidden');
  rep.innerHTML = `<h3>评价</h3><p><small>正在评估…（几秒钟）</small></p>`;
  rep.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const transcript = () => {
    const out = [`客户档案：${st.sc.who}`, `${st.sc.brief}`, '', `日期 ${todayKey()} · Day ${dayIndex()} · ${st.turns} 轮`, '',
      '客户: ' + st.sc.open];
    st.msgs.forEach(m => out.push((m.role === 'user' ? '我  : ' : '客户: ') + m.content));
    return out.join('\n');
  };
  const dl = (url, name) => { const a = document.createElement('a'); a.href = url; a.download = name; a.click(); };

  const footBar = `
    <div class="row" style="margin-top:14px">
      <button class="btn primary" id="saveChat">存进今天日志</button>
      <button class="btn sm ghost" id="dlTxt">下载对话文字</button>
      ${audioUrl ? '<button class="btn sm ghost" id="dlAud">下载录音</button>' : ''}
      <button class="btn sm ghost" id="again">再练一次</button>
    </div>`;
  const wireFoot = (saveFn) => {
    $('#saveChat').onclick = saveFn;
    $('#dlTxt').onclick = () => dl(URL.createObjectURL(new Blob([transcript()], { type: 'text/plain;charset=utf-8' })), `chat-${todayKey()}-${st.sc.id}.txt`);
    const da = $('#dlAud'); if (da) da.onclick = () => dl(audioUrl, `chat-${todayKey()}-${st.sc.id}.webm`);
    $('#again').onclick = () => { $('#report').classList.add('hidden'); $('#room').classList.add('hidden'); $('#pick').classList.remove('hidden'); stopFn = null; };
  };

  if (!st.msgs.length) {
    rep.innerHTML = `<h3>评价</h3><p><small>一句话都没说。这不是失败，是今天还不该练这个——先回去做 A 段。</small></p>${footBar}`;
    wireFoot(() => nav('today'));
    return;
  }
  if (!settings.key) {
    rep.innerHTML = `<h3>评价</h3><p><small>没配 key，无法自动评价。回听录音即可。</small></p>${footBar}`;
    wireFoot(() => nav('today'));
    return;
  }

  const mine = st.msgs.filter(m => m.role === 'user').map(m => m.content).join('\n');
  const sys = `你是售前会议教练，评估一位中国供应商售前在英文客户会议上的表现。

只输出一个 JSON 对象，不要 markdown 代码块，不要任何多余文字：
{
 "moves":[
  {"k":"复述确认","done":true或false,"why":"用他的英文原句或指出缺失，20字内"},
  {"k":"问代价","done":true或false,"why":"..."},
  {"k":"说不/要时间","done":true或false,"why":"..."},
  {"k":"定下一步","done":true或false,"why":"..."}
 ],
 "oneline":"一句话说最该改的地方，直接、具体",
 "rewrite":[{"said":"他说的原句","better":"更好的英文说法"}],
 "risky":["他说了但会给自己挖坑的话"]
}

判定标准（严格）：
- 复述确认：他必须把客户的需求用自己话复述回来（So just to confirm... / If I understand correctly...）。没复述就是 false。
- 问代价：必须问到代价类问题（target price / MOQ / lead time / certification / 能做到做不到）。只回答不反问是 false。
- 说不/要时间：明确表达做不到、或明确说不知道并给出回来时间。含糊答应（let me see / maybe）是 false。
- 定下一步：明确谁、做什么、什么时候。只写 yes 或 ok 是 false。
- rewrite 最多 3 条，只挑最值得改的；如果他一句英语都没说，rewrite 给 3 句这场会他本该说的。
- 不要编造他说过的话。全部基于原文。`;

  try {
    const out = await llm([{ role: 'system', content: sys }, { role: 'user', content: mine }], { temperature: 0.2, max_tokens: 900 });
    let obj = null;
    try { obj = JSON.parse(out); } catch (e) {
      const m = out.match(/\{[\s\S]*\}/);
      if (m) { try { obj = JSON.parse(m[0]); } catch (e2) {} }
    }
    if (!obj || !obj.moves) {
      rep.innerHTML = `<h3>评价</h3><pre style="white-space:pre-wrap;font-size:13px">${esc(out || '(空回复)')}</pre>${footBar}`;
      wireFoot(() => nav('today'));
      return;
    }
    const moves = obj.moves.map(m => `
      <tr>
        <td class="nowrap">${m.done ? '<span class="pill ok">✓</span>' : '<span class="pill bad">✗</span>'} ${esc(m.k)}</td>
        <td style="color:${m.done ? 'var(--dim)' : 'var(--warn)'}">${esc(m.why || '')}</td>
      </tr>`).join('');
    const hit = obj.moves.filter(m => m.done).length;
    const rw = (obj.rewrite && obj.rewrite.length) ? obj.rewrite.map(r => `
      <tr><td style="width:44%;color:var(--dim)">${esc(r.said)}</td><td>${esc(r.better)}</td></tr>`).join('') : '';
    const risky = (obj.risky && obj.risky.length) ? `<div style="margin-top:12px"><h3 style="color:var(--bad)">有坑</h3><ul style="margin:0;padding-left:18px;font-size:13.5px">${obj.risky.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : '';

    rep.innerHTML = `
      <h3>评价 <span class="pill ${hit >= 3 ? 'ok' : hit >= 2 ? 'warn' : 'bad'}">四件事做到 ${hit}/4</span></h3>
      <p style="font-size:16px;margin:10px 0"><b>${esc(obj.oneline || '')}</b></p>
      <table><tbody>${moves}</tbody></table>
      ${rw ? `<div style="margin-top:14px"><h3>换成这样说</h3><table><tbody>${rw}</tbody></table></div>` : ''}
      ${risky}
      ${footBar}`;
    wireFoot(() => {
      const d = todayKey(), log = getLog(d) || {};
      log.chat = (log.chat || []).concat([{ sc: st.sc.id, turns: st.turns, hit, oneline: obj.oneline || '' }]);
      setLog(d, { chat: log.chat });
      toast('已存'); nav('today');
    });
  } catch (e) {
    rep.innerHTML = `<h3>评价</h3><div class="warnbox">${esc(e.message)}</div>${footBar}`;
    wireFoot(() => nav('today'));
  }
}

/* ==================== 日志 ==================== */
function renderLog() {
  const all = store.get('logs', {});
  const keys = Object.keys(all).sort().reverse();
  const rows = keys.map(k => {
    const L = all[k], a = L.a, b = L.b;
    return `<tr>
      <td class="nowrap">${k}</td>
      <td class="num">${L.day || ''}</td>
      <td class="num">${a ? a.rate.toFixed(1) : '—'}</td>
      <td class="num">${a ? a.instant + '/' + a.total : '—'}</td>
      <td class="num">${a ? a.median : '—'}</td>
      <td class="num">${b ? b.hit + '/3' : '—'}</td>
      <td>${(L.done ? Object.keys(L.done).filter(x => L.done[x]).join('').toUpperCase() : '')}</td>
    </tr>`;
  }).join('');

  const withA = keys.filter(k => all[k].a).sort();
  const rates = withA.map(k => all[k].a.rate);
  const max = Math.max.apply(null, rates.concat([1]));
  const spark = withA.slice(-14).map(k => {
    const h = Math.round(all[k].a.rate / max * 100);
    return `<div title="${k}: ${all[k].a.rate.toFixed(1)}" style="flex:1;display:flex;align-items:flex-end;height:70px">
      <div style="width:100%;height:${h}%;background:var(--key);border-radius:3px 3px 0 0"></div></div>`;
  }).join('');

  const v = $('#v-log');
  const allRv = reviewAll();
  const dueRv = reviewDue(99);
  v.innerHTML = `
    <div class="row between" style="margin-bottom:12px">
      <h1 style="margin:0">日志</h1>
      <div class="row"><button class="btn sm" id="exp">导出 Markdown</button>
      <button class="btn sm ghost" id="clr">清空</button></div>
    </div>
    <div class="card">
      <div class="row between">
        <h3 style="margin:0">卡点本 <span class="pill">${allRv.length} 条</span> <span class="pill warn">今天到期 ${dueRv.length}</span></h3>
        <button class="btn sm ghost" data-drill="p">练到期这批</button>
      </div>
      ${dueRv.length ? `<div style="margin-top:8px"><table><tbody>
        ${dueRv.slice(0, 12).map(x => `<tr><td>${esc(x.en)}</td><td style="color:var(--dim)">${esc(x.zh || '')}</td>
        <td class="num" style="font-size:12px">卡x${x.miss} 过x${x.pass}</td></tr>`).join('')}
      </tbody></table></div>` : '<p style="margin-top:6px"><small>今天没有到期的。A 段和加练里卡的句子会自动进来。</small></p>'}
      <p style="margin-top:8px"><small>复习节奏：卡一次 → 明天再来；连过 2 次 → 隔 3 天；连过 3 次 → 隔 7 天。</small></p>
    </div>
    ${(() => {
      const items = [];
      keys.forEach(k => { (all[k].speakItems || []).forEach(x => items.push(Object.assign({ date: k }, x))); });
      const recent = items.slice(-20).reverse();
      return `<div class="card">
        <h3 style="margin:0 0 8px">我的说法记录 <span class="pill">${items.length} 条</span></h3>
        ${recent.length ? `<div class="scroll"><table>
          <thead><tr><th>日期</th><th>中文</th><th>我的说法</th><th>标准</th><th>漏词</th></tr></thead>
          <tbody>${recent.map(x => `<tr>
            <td class="nowrap" style="font-size:12px;color:var(--dim)">${esc(x.date)}</td>
            <td style="font-size:12px">${esc(x.zh)}</td>
            <td style="font-size:12px">${esc(x.mine || '（没录）')} ${x.good ? '<span class="pill ok">对</span>' : '<span class="pill bad">错</span>'}</td>
            <td style="font-size:12px;color:var(--dim)">${esc(x.std)}</td>
            <td style="font-size:12px">${(x.missing || []).join(' ') || '—'}</td>
          </tr>`).join('')}</tbody></table></div>`
        : '<p><small>还没有记录。在「说 · 中译英」里说完一句就会存一条。</small></p>'}
      </div>`;
    })()}
    ${withA.length ? `<div class="card"><h3>A 段速率（最近 ${Math.min(14, withA.length)} 次）</h3>
      <div class="row" style="gap:4px;align-items:flex-end">${spark}</div>
      <small>${withA[0]} ${rates[0].toFixed(1)} → ${withA[withA.length - 1]} ${rates[rates.length - 1].toFixed(1)}</small></div>` : ''}
    <div class="card"><div class="scroll"><table>
      <thead><tr><th>日期</th><th>Day</th><th>块/分</th><th>秒出</th><th>中位ms</th><th>B</th><th>完成</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="7" style="color:var(--dim)">还没有记录</td></tr>'}</tbody>
    </table></div></div>`;

  $('#exp').onclick = () => {
    let md = '# EN90 日志\n\n| 日期 | Day | 块/分 | 秒出 | 中位ms | B | 卡点 |\n|---|---|---|---|---|---|---|\n';
    keys.sort().forEach(k => {
      const L = all[k], a = L.a, b = L.b;
      md += `| ${k} | ${L.day || ''} | ${a ? a.rate.toFixed(1) : ''} | ${a ? a.instant + '/' + a.total : ''} | ${a ? a.median : ''} | ${b ? b.hit + '/3' : ''} | ${a && a.stuck ? a.stuck.slice(0, 4).join(' / ') : ''} |\n`;
    });
    const blob = new Blob([md], { type: 'text/markdown' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'en90-log-' + todayKey() + '.md';
    a.click();
  };
  $('#clr').onclick = () => {
    if (confirm('清空所有日志？不可恢复。')) { store.set('logs', {}); renderLog(); }
  };
}

/* ==================== 设置 ==================== */
/** 合并一份备份（文件或云端种子）到本机，返回合并后的数量 */
function mergeBackup(j) {
  if (!j || typeof j !== 'object') throw new Error('备份格式不对');
  const cur0 = snapshotState();
  const pick = (a, b) => Object.assign({}, a || {}, b || {});
  store.set('logs', pick(j.logs, cur0.logs));
  store.set('review', pick(j.review, cur0.review));
  store.set('vocab', pick(j.vocab, cur0.vocab));
  store.set('gloss', pick(j.gloss, cur0.gloss));
  store.set('words', pick(j.words, cur0.words));
  store.set('seen', pick(j.seen, cur0.seen));
  if (Array.isArray(j.feedback)) {
    const merged = j.feedback.concat(feedbackList())
      .filter((x, idx, arr) => x && arr.findIndex(y => y && y.id === x.id) === idx);
    store.set('feedback', merged);
  }
  const aA = j.assess, bA = cur0.assess;
  if (aA && bA) store.set('assess', (aA.at || '') > (bA.at || '') ? aA : bA);
  else if (aA || bA) store.set('assess', aA || bA);
  if (j.settings && j.settings.level != null && settings.level == null) settings.level = j.settings.level;
  if (j.settings && j.settings.mode) settings.mode = j.settings.mode;
  store.set('settings', settings);
  store.set('syncAt', new Date().toISOString());
  return {
    words: Object.keys(wordsGet()).length,
    review: Object.keys(reviewGet()).length,
    gloss: Object.keys(glossGet()).length,
    logs: Object.keys(store.get('logs', {})).length,
    feedback: feedbackList().length,
  };
}

function importUrlFromHash() {
  const h = location.hash || '';
  if (!h.startsWith('#import=')) return '';
  try { return decodeURIComponent(h.slice(8)); } catch (e) { return ''; }
}

/** 支持 #import=<备份 JSON 的 HTTPS 链接> 一键迁移（用完即清 hash） */
async function consumeImportLink() {
  const url = importUrlFromHash();
  if (!url) return false;
  history.replaceState(null, '', location.pathname + location.search);
  if (!/^https:\/\//i.test(url)) { toast('导入链接必须是 HTTPS 地址'); return false; }
  try {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const c = mergeBackup(await res.json());
    toast('已导入电脑进度：生词 ' + c.words + ' · 日志 ' + c.logs + ' 天');
    nav('today');
    return true;
  } catch (e) {
    toast('链接导入失败：' + ((e && e.message) || e));
    return false;
  }
}

function renderSetup() {
  const v = $('#v-setup');
  const hosted = !isLocalSyncHost();
  const swReady = 'serviceWorker' in navigator;
  const standalone = window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  const canRecord = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder);
  const voiceOpts = [
    ['auto', '自动（优先 DeepSeek；没 Key 或失败时用手机系统声音）'],
    ['system', '手机系统声音'],
    ['deepseek', 'DeepSeek 朗读（stella / tide）'],
  ];
  const asrOpts = [
    ['auto', '自动（优先 DeepSeek；没 Key 时用浏览器识别）'],
    ['browser', '浏览器实时语音识别'],
    ['deepseek', 'DeepSeek 语音识别（说完出整段文字）'],
  ];
  v.innerHTML = `
    <h1>设置 <small style="font-weight:400">v${esc(APP_VERSION)}</small></h1>
    <div class="card">
      <h3>DeepSeek / OpenAI 兼容接口</h3>
      <label class="fld"><span>Base URL</span><input id="sBase" value="${esc(settings.baseUrl)}" placeholder="https://api.deepseek.com"></label>
      <label class="fld"><span>模型</span><input id="sModel" value="${esc(settings.model)}" placeholder="deepseek-chat"></label>
      <label class="fld"><span>API Key（只存这台手机的浏览器里，不会上传到托管网页）</span><input id="sKey" type="password" value="${esc(settings.key)}" placeholder="sk-..." autocomplete="off"></label>
      <div class="row"><button class="btn primary" id="sSave">保存</button>
      <button class="btn ghost" id="sTest">测试对话连接</button>
      <span id="sTestOut"><small></small></span></div>
      <p style="margin-top:10px"><small>用 DeepSeek 就填 <code>https://api.deepseek.com</code> + <code>deepseek-chat</code>。朗读和语音识别也走同一个 DeepSeek Key；如果换成别家接口，语音功能会自动退回浏览器能力。</small></p>
    </div>

    <div class="card">
      <h3>朗读与语音输入</h3>
      <p style="margin-bottom:10px"><small><b>固定训练句子</b>会优先播放内置 Microsoft Natural 语音（和电脑版同源、稳定连贯）；下面的“朗读引擎”只决定 AI 自由回复等没有内置音频的内容怎么读。</small></p>
      <label class="fld"><span>AI 回复 / 兜底朗读引擎</span><select id="sTts">${voiceOpts.map(([k, t]) => `<option value="${k}" ${settings.ttsEngine === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="fld"><span>语音输入引擎</span><select id="sAsr">${asrOpts.map(([k, t]) => `<option value="${k}" ${settings.asrEngine === k ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="fld"><span>朗读语速（1.0 = 正常速度，不要调慢）</span>
        <input id="sRate" type="range" min="0.7" max="1.3" step="0.05" value="${settings.rate}">
        <small id="rateVal">${Number(settings.rate).toFixed(2)}</small></label>
      <label class="fld"><span>系统声音（用系统朗读时生效）</span><select id="sVoice"></select></label>
      <div class="row" style="margin-bottom:8px">
        <button class="btn sm" id="sSayBundle">试听内置自然语音</button>
        <button class="btn sm" id="sSaySys">试听系统声音</button>
        <button class="btn sm" id="sSayDS">试听 DeepSeek 女声</button>
        <button class="btn sm" id="sSayDSM">试听 DeepSeek 男声</button>
      </div>
      <div id="sTtsOut" style="min-height:20px"><small></small></div>
      <hr>
      <p><small><b>语音输入自检</b>：首次会请求麦克风权限。说完自动停止/识别，不需要一直按着。</small></p>
      <div class="row" style="margin-bottom:8px">
        <button class="btn sm" id="sAsrBrowser" ${SR.browserOK ? '' : 'disabled'}>测试浏览器识别</button>
        <button class="btn sm" id="sAsrDS" ${(settings.key && navigator.mediaDevices) ? '' : 'disabled'}>测试 DeepSeek 识别</button>
        <button class="btn sm ghost" id="sRecTest" ${navigator.mediaDevices ? '' : 'disabled'}>测试麦克风录音</button>
      </div>
      <div id="sAsrOut" style="min-height:20px"><small></small></div>
      <div id="sRecOut" style="min-height:20px"><small></small></div>
      <p><small>系统声音和浏览器识别的效果取决于手机系统/浏览器；不稳就切到 DeepSeek。DeepSeek 识别/朗读会按用量产生少量 API 费用。</small></p>
    </div>

    <div class="card">
      <h3>数据与备份</h3>
      <p><small>${hosted
        ? '当前是线上 PWA：学习数据全部保存在这台手机的浏览器里，不依赖电脑。换手机/清浏览器数据前请导出备份。'
        : '当前是通过本机/局域网服务打开：学习数据会同时写入电脑的 data/progress.json；PWA 托管版的数据则只在本机。'}</small></p>
      <div class="row">
        <button class="btn sm" id="sExport">导出备份 JSON</button>
        <button class="btn sm ghost" id="sImport">导入备份</button>
        <button class="btn sm ghost" data-go="feedback">打开意见反馈本</button>
        <input type="file" id="sFile" accept="application/json,.json" class="hidden">
      </div>
      <p style="margin-top:8px"><small>导入是<b>按条目合并</b>，不会把手机现有记录冲掉。意见反馈也会随备份一起导出。</small></p>
    </div>

    <div class="card">
      <h3>手机使用 / 安装到桌面</h3>
      <p><small><b>华为浏览器：</b>打开本页 → 菜单（右下角 <b>∷</b>）→ <b>添加至</b> → <b>桌面</b>。不同系统版本菜单名称可能略有差异。<br>
      桌面图标是否以独立窗口打开由浏览器决定；如果打开后仍带地址栏/底栏，功能不受影响。</small></p>
      <div class="row">
        <button class="btn sm" id="sInstall" ${deferredInstallPrompt ? '' : 'disabled'}>安装到桌面</button>
        <button class="btn sm ghost" id="sReload">刷新页面</button>
        <span class="pill ${standalone ? 'ok' : ''}">${standalone ? '当前独立窗口' : '当前浏览器窗口'}</span>
      </div>
    </div>

    <div class="card">
      <h3>环境自检</h3>
      <table><tbody>
        <tr><td style="color:var(--dim)">数据存储</td><td><span id="syncBadge"></span></td></tr>
        <tr><td style="color:var(--dim)">页面</td><td>${location.protocol === 'file:' ? '<span class="pill warn">file://</span>' : '<span class="pill ok">' + esc(location.host) + '</span>'}</td></tr>
        <tr><td style="color:var(--dim)">系统朗读 TTS</td><td>${window.speechSynthesis ? '<span class="pill ok">可用</span>' : '<span class="pill bad">不可用</span>'} ${TTS.voices.length ? '<small>' + TTS.voices.length + ' 个声音</small>' : '<small style="color:var(--bad)">没检测到英文声音</small>'}</td></tr>
        <tr><td style="color:var(--dim)">内置自然语音</td><td>${window.EN90_AUDIO ? '<span class="pill ok">已加载</span> <small>固定句子优先播放</small>' : '<span class="pill warn">未加载 audio-map.js</span>'}</td></tr>
        <tr><td style="color:var(--dim)">DeepSeek 朗读</td><td>${settings.key ? '<span class="pill ok">已配置 Key</span>' : '<span class="pill warn">未配置 Key</span>'}</td></tr>
        <tr><td style="color:var(--dim)">浏览器语音识别</td><td>${SR.browserOK ? '<span class="pill ok">支持</span>' : '<span class="pill bad">不支持</span>'}</td></tr>
        <tr><td style="color:var(--dim)">DeepSeek 语音识别</td><td>${settings.key && navigator.mediaDevices ? '<span class="pill ok">可用</span>' : '<span class="pill warn">需要 Key + 麦克风</span>'}</td></tr>
        <tr><td style="color:var(--dim)">麦克风 / 录音</td><td>${canRecord ? '<span class="pill ok">API 可用</span>' : '<span class="pill bad">API 不可用</span>'}</td></tr>
        <tr><td style="color:var(--dim)">Service Worker</td><td>${swReady ? '<span class="pill ok">支持</span>' : '<span class="pill warn">不支持</span>'}</td></tr>
      </tbody></table>
      <p style="margin-top:10px"><small>手机建议用 <b>HTTPS 地址</b> 打开，麦克风和离线缓存才可用。本地电脑版仍可用 <b>启动.cmd</b>（Windows）打开。</small></p>
    </div>`;

  const sel = $('#sVoice');
  const fill = () => {
    sel.innerHTML = TTS.voices.map(v => `<option value="${esc(v.voiceURI)}" ${TTS.picked && v.voiceURI === TTS.picked.voiceURI ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('') || '<option value="">没有检测到英文声音</option>';
  };
  fill();
  document.addEventListener('voices', fill, { once: true });

  $('#sRate').oninput = e => { settings.rate = +e.target.value; $('#rateVal').textContent = settings.rate.toFixed(2); };
  $('#sRate').onchange = () => { try { store.set('settings', settings); } catch (e) {} };
  updateSyncBadge();

  function applyForm(persist) {
    const old = Object.assign({}, settings);
    settings.baseUrl = ($('#sBase').value || '').trim() || DEFAULTS.baseUrl;
    settings.model = ($('#sModel').value || '').trim() || DEFAULTS.model;
    settings.key = ($('#sKey').value || '').trim();
    settings.voiceURI = sel.value || '';
    settings.ttsEngine = $('#sTts').value || 'auto';
    settings.asrEngine = $('#sAsr').value || 'auto';
    settings.rate = Number($('#sRate').value) || 1;
    TTS.picked = TTS.voices.find(v => v.voiceURI === settings.voiceURI) || TTS.pickBest();
    if (persist) store.set('settings', settings);
    return old;
  }

  $('#sSave').onclick = () => { applyForm(true); toast('已保存'); renderSetup(); };
  $('#sTest').onclick = async () => {
    $('#sTestOut').innerHTML = '<small>测试中…</small>';
    const bak = applyForm(false);
    try {
      const r = await llm([{ role: 'user', content: 'Reply with exactly: OK' }], { max_tokens: 10, temperature: 0 });
      store.set('settings', settings);
      $('#sTestOut').innerHTML = `<small style="color:var(--ok)">通了：${esc(r.trim().slice(0, 40))} · 已保存</small>`;
    } catch (e) {
      Object.assign(settings, bak);
      $('#sTestOut').innerHTML = `<small style="color:var(--bad)">${esc(e.message)}</small>`;
    }
  };

  const say = (engine, alt) => async () => {
    applyForm(false);
    const out = $('#sTtsOut');
    out.innerHTML = '<small>合成/播放中…</small>';
    const how = await TTS.speak('So just to confirm — you need the first batch in store by the first week of March.', { engine, alt, quiet: true, noBundle: true });
    const label = engine === 'system' ? '系统声音' : (alt ? 'DeepSeek 男声 tide' : 'DeepSeek 女声 stella');
    out.innerHTML = how === 'end'
      ? `<small style="color:var(--ok)">${label} 播放完成</small>`
      : `<small style="color:var(--bad)">${label} 播放失败（${how || 'error'}）——检查 Key/余额/网络，或换另一个引擎</small>`;
  };
  $('#sSayBundle').onclick = async () => {
    const out = $('#sTtsOut');
    out.innerHTML = '<small>播放内置自然语音中…</small>';
    const how = await TTS.speak('The lead time depends on the color', { quiet: true, onlyBundle: true });
    out.innerHTML = how === 'end'
      ? '<small style="color:var(--ok)">内置自然语音播放完成（固定训练句子用这个）</small>'
      : '<small style="color:var(--bad)">内置自然语音未命中（检查 audio-map.js 是否加载）</small>';
  };
  $('#sSaySys').onclick = say('system', false);
  $('#sSayDS').onclick = say('deepseek', false);
  $('#sSayDSM').onclick = say('deepseek', true);

  const testAsr = engine => {
    const out = $('#sAsrOut');
    if (engine === 'browser' && !SR.browserOK) { out.innerHTML = '<small style="color:var(--bad)">浏览器不支持 Web Speech 识别</small>'; return; }
    if (engine === 'deepseek' && !settings.key) { out.innerHTML = '<small style="color:var(--bad)">请先填写并保存 DeepSeek Key</small>'; return; }
    applyForm(true);
    out.innerHTML = '<small>开始录音…请说一句英文（约 6 秒后自动停止）</small>';
    SR.start({
      engine,
      onStatus: s => { out.innerHTML = `<small>${esc(s)}</small>`; },
      onInterim: t => { if (t) out.innerHTML = `<small>${esc(t)}</small>`; },
      onEnd: txt => { out.innerHTML = txt ? `<small style="color:var(--ok)">识别结果：${esc(txt)}</small>` : '<small style="color:var(--warn)">没有识别到内容</small>'; },
      onError: e => { out.innerHTML = `<small style="color:var(--bad)">识别失败：${esc(srErrText(e))}</small>`; },
    });
    setTimeout(() => { if (SR.listening) SR.stop(); }, 6000);
  };
  $('#sAsrBrowser').onclick = () => testAsr('browser');
  $('#sAsrDS').onclick = () => testAsr('deepseek');

  $('#sRecTest').onclick = async () => {
    const out = $('#sRecOut');
    out.innerHTML = '<small>录音中…（3 秒）</small>';
    try {
      if (SR.listening) SR.cancel();
      await Rec.start();
      setTimeout(async () => {
        try {
          const r = await Rec.stop();
          const kb = r && r.blob ? (r.blob.size / 1024).toFixed(0) : 0;
          out.innerHTML = kb ? `<small style="color:var(--ok)">录音成功：${kb} KB，时长 ${((r.ms || 0) / 1000).toFixed(1)} 秒</small>` : '<small style="color:var(--warn)">没有录到声音</small>';
        } catch (e) { out.innerHTML = `<small style="color:var(--bad)">录音失败：${esc(e.message || e)}</small>`; }
      }, 3000);
    } catch (e) {
      out.innerHTML = `<small style="color:var(--bad)">无法录音：${esc(e.message || e)}（需要 HTTPS 与麦克风权限）</small>`;
    }
  };

  const pushBtn = $('#sPush');
  if (pushBtn) pushBtn.onclick = () => { pushState().then(() => toast(syncState === 'ok' ? '已写入 data/progress.json' : '同步失败，检查本机服务是否还在')); };
  const warm = $('#sWarm');
  if (warm) warm.onclick = () => TTS.speak('So just to confirm — you need the first batch in store by March.');

  const ex = $('#sExport');
  if (ex) ex.onclick = () => {
    downloadTextFile('en90-backup-' + todayKey() + '.json', JSON.stringify(snapshotState(), null, 2), 'application/json;charset=utf-8');
    toast('已导出备份');
  };
  const im = $('#sImport'), fi = $('#sFile');
  if (im && fi) {
    im.onclick = () => fi.click();
    fi.onchange = () => {
      const f = fi.files && fi.files[0];
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          const c = mergeBackup(JSON.parse(rd.result));
          toast('已合并导入：生词 ' + c.words + ' · 日志 ' + c.logs + ' 天'); nav('setup');
        } catch (e) { toast('导入失败：文件不是有效 JSON'); }
      };
      rd.readAsText(f);
      fi.value = '';
    };
  }

  const inst = $('#sInstall');
  if (inst) inst.onclick = async () => {
    if (deferredInstallPrompt) {
      try { deferredInstallPrompt.prompt(); await deferredInstallPrompt.userChoice; deferredInstallPrompt = null; renderSetup(); }
      catch (e) { toast('安装提示失败，请用浏览器菜单添加到桌面'); }
    } else {
      toast('请用浏览器菜单 → 添加至 → 桌面');
    }
  };
  const rel = $('#sReload');
  if (rel) rel.onclick = () => location.reload();
}

/* ==================== PWA 启动 ==================== */
let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferredInstallPrompt = e;
  const b = $('#sInstall');
  if (b) b.disabled = false;
});

async function initPWA() {
  if ('serviceWorker' in navigator) {
    try {
      await navigator.serviceWorker.register('./sw.js', { scope: './' });
    } catch (e) {
      console.warn('SW 注册失败（可能是 http 非安全上下文）', e);
    }
  }
  try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
}

/* ==================== 启动 ==================== */
window.addEventListener('load', async () => {
  TTS.init();
  installWarmup();
  const h0 = (location.hash || '').replace('#', '');
  nav(h0 in VIEWS ? h0 : 'today');
  if (isLocalSyncHost()) {
    await pullState();
    syncReady = true;
  } else {
    syncState = location.protocol === 'file:' ? 'file' : 'local';
    syncReady = false;
  }
  const h1 = (location.hash || '').replace('#', '');
  nav(h1 in VIEWS ? h1 : 'today');
  updateSyncBadge();
  initPWA();
  if (importUrlFromHash()) consumeImportLink();
  window.addEventListener('beforeunload', () => { TTS.cancel(); Rec.stop(true); SR.cancel(); });
});
