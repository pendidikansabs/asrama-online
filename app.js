(() => {
const $ = s => document.querySelector(s);
const WIB = 7 * 3600e3;
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const QLABEL = { highres: "4320p", hd2880: "2880p", hd2160: "2160p", hd1440: "1440p", hd1080: "1080p", hd720: "720p", large: "480p", medium: "360p", small: "240p", tiny: "144p" };
const QDEFAULT = ["hd1080", "hd720", "large", "medium", "small", "tiny"];
const fmtRate = r => String(r).replace(".", ",") + "x";
const svg = (d, n = 22) => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="currentColor" aria-hidden="true">${d}</svg>`;
const IC = {
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  back: '<path d="M12 5V2L7 6.5 12 11V8a6 6 0 1 1-6 6H4a8 8 0 1 0 8-9z"/><text x="12" y="17.2" text-anchor="middle" font-size="7.5" font-weight="700" font-family="Inter,sans-serif">10</text>',
  vol: '<path d="M3 10v4h4l5 4V6L7 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/>',
  mute: '<path d="M3 10v4h4l5 4V6L7 10H3zm14.6 2 2.4-2.4-1.4-1.4-2.4 2.4-2.4-2.4-1.4 1.4 2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4z"/>',
  full: '<path d="M5 5h5v2H7v3H5zm9 0h5v5h-2V7h-3zM5 14h2v3h3v2H5zm12 0h2v5h-5v-2h3z"/>',
  theater: '<path fill-rule="evenodd" d="M3 5h18v14H3zm2 2v10h9V7z"/>',
  lock: '<path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z"/>'
};

let DATA = DEFAULT, offset = 0, player = null, cur = null, lastSig = "", endedNote = "";
let ytState = -1;
let last = { t: 0, w: Date.now() };
let maxT = 0;              // posisi terjauh yang sudah ditonton
let dragging = false;
let volume = 80, muted = false, speedIdx = 3;
let quality = "auto", qApplied = false;
let kelasSel = "";         // kelas yang dipilih peserta
let warned = {}, lastSave = 0, lastOpen = "";

/* Pilihan kelas hanya tampil bila diaktifkan admin dan ada kelas aktif */
const kelasOn = () => DATA.tampilkanKelas === true && kelasAktif(DATA).length > 0;
/* Sesi yang boleh dilihat peserta: bila kelas aktif, sesi untuk kelas terpilih + sesi umum;
   bila tidak, hanya sesi umum (tanpa kelas) */
const sOk = s => kelasOn() ? sShow(s, kelasSel) : !s.kelas;
const vOk = v => !kelasOn() || vShow(v, kelasSel);

try {
  const v = parseInt(localStorage.getItem("ao_vol"), 10);
  if (v >= 0 && v <= 100) volume = v;
  muted = localStorage.getItem("ao_muted") === "1";
  kelasSel = localStorage.getItem("ao_kelas") || "";
  const sp = SPEEDS.indexOf(parseFloat(localStorage.getItem("ao_speed")));
  if (sp >= 0) speedIdx = sp;
  quality = localStorage.getItem("ao_quality") || "auto";
} catch (e) {}

/* ---------- posisi terakhir ditonton (lanjutkan menonton) ---------- */
const getPos = () => { try { return JSON.parse(localStorage.getItem("ao_pos")) || {}; } catch (e) { return {}; } };
function setPos(id, t) {
  try {
    const p = getPos();
    if (t == null) delete p[id]; else p[id] = Math.floor(t);
    const k = Object.keys(p);
    if (k.length > 60) delete p[k[0]];
    localStorage.setItem("ao_pos", JSON.stringify(p));
  } catch (e) {}
}

/* ---------- waktu (WIB, disinkronkan dengan jam server) ---------- */
const now = () => Date.now() + offset;
async function syncTime() {
  try {
    const a = Date.now();
    const r = await fetch(location.pathname + "?sync=" + a, { method: "HEAD", cache: "no-store" });
    const d = r.headers.get("Date");
    if (d) offset = new Date(d).getTime() - (a + Date.now()) / 2;
  } catch (e) {}
}
function parts(ms) {
  const d = new Date(ms + WIB);
  return { day: d.getUTCDay(), mid: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - WIB, d };
}
const toMin = t => { const [h, m] = String(t).split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const hm = t => String(t).replace(":", ".");

function status(s, T) {
  if (s.aktif === false) return { open: false, off: true };
  const p = parts(T), m1 = toMin(s.mulai), dur = (toMin(s.selesai) - m1 + 1440) % 1440;
  const hari = s.hari || [];
  if (!dur) return { open: false, off: true };
  for (const k of [0, -1]) {
    const start = p.mid + k * 864e5 + m1 * 6e4;
    if (hari.includes((p.day + k + 7) % 7) && T >= start && T < start + dur * 6e4)
      return { open: true, end: start + dur * 6e4 };
  }
  for (let k = 0; k <= 7; k++) {
    const start = p.mid + k * 864e5 + m1 * 6e4;
    if (hari.includes((p.day + k) % 7) && start > T) return { open: false, next: start };
  }
  return { open: false, off: true };
}
function fmtDur(ms) {
  const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  if (h >= 24) return `${Math.floor(h / 24)} hari ${h % 24} jam`;
  if (h) return `${h} jam ${m} menit`;
  if (m) return `${m} menit ${String(x).padStart(2, "0")} detik`;
  return `${x} detik`;
}
function fmtClock(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
}
function fmtNext(ms, T) {
  const diff = Math.round((parts(ms).mid - parts(T).mid) / 864e5), d = new Date(ms + WIB);
  const label = diff === 0 ? "hari ini" : diff === 1 ? "besok" : HARI[d.getUTCDay()];
  return `${label} pukul ${String(d.getUTCHours()).padStart(2, "0")}.${String(d.getUTCMinutes()).padStart(2, "0")} WIB`;
}
function daysLabel(h) {
  h = h || [];
  return h.length === 7 ? "Setiap hari" : h.length ? h.map(i => HARI[i]).join(", ") : "Tidak ada hari aktif";
}

/* Tanggal Hijriah (kalender Umm al-Qura; bisa berbeda satu hari dari penetapan Kemenag) */
const HJ = (() => {
  try { return new Intl.DateTimeFormat("id-u-ca-islamic-umalqura", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Jakarta" }); }
  catch (e) { return null; }
})();

function updateClock(T) {
  const d = new Date(T + WIB), z = n => String(n).padStart(2, "0"), h = d.getUTCHours();
  $("#clock").textContent = `${z(h)}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())} WIB`;
  $("#date").textContent = `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  try { $("#hijri").textContent = HJ ? HJ.format(T) : ""; } catch (e) {}
  document.body.classList.toggle("dark", h >= 18 || h < 5);   // mode gelap otomatis malam hari
}

/* Pengumuman dengan jadwal tampil (WIB), opsional */
function updateNotice(T) {
  const n = $("#notice"), a = DATA.pengumuman;
  const t = s => s ? Date.parse(s + ":00+07:00") : NaN;
  const m = t(DATA.pengumumanMulai), e = t(DATA.pengumumanSelesai);
  const show = !!a && !(m > T) && !(e <= T);
  n.hidden = !show;
  n.textContent = show ? a : "";
}

/* ---------- data ---------- */
async function loadData() {
  try {
    const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw 0;
    DATA = await r.json();
  } catch (e) { DATA = DEFAULT; }
  DATA.sesi = (DATA.sesi || []).map(s => ({ ...s, kelas: s.kelas || "", video: s.video || [], hari: s.hari || [0,1,2,3,4,5,6] }));
  DATA.kelas = Array.isArray(DATA.kelas) ? DATA.kelas : DEFAULT.kelas;
  const ak = kelasAktif(DATA);
  if (!ak.some(k => k.id === kelasSel)) kelasSel = ak.length ? ak[0].id : "";
  document.title = DATA.judul || DEFAULT.judul;
  updateNotice(now());
  renderKelas();
}

/* ---------- pilihan kelas ---------- */
function renderKelas() {
  const box = $("#kelas");
  box.replaceChildren();
  box.hidden = !kelasOn();
  if (!kelasOn()) return;
  kelasAktif(DATA).forEach(k => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "kchip";
    b.textContent = k.nama;
    b.setAttribute("aria-pressed", k.id === kelasSel);
    b.onclick = () => {
      if (k.id === kelasSel) return;
      kelasSel = k.id;
      try { localStorage.setItem("ao_kelas", k.id); } catch (e) {}
      if (cur) stopPlayback("Kelas diganti, video dihentikan.");
      renderKelas();
      lastSig = "";
    };
    box.appendChild(b);
  });
}

/* ---------- daftar sesi (sesi yang berlangsung ditaruh paling atas) ---------- */
function renderSessions(sts) {
  const box = $("#sessions");
  const list = DATA.sesi.filter(sOk)
    .sort((a, b) => ((sts[b.id] || {}).open ? 1 : 0) - ((sts[a.id] || {}).open ? 1 : 0));
  const openNow = list.filter(s => (sts[s.id] || {}).open).map(s => s.id).join();
  const keep = openNow === lastOpen ? box.scrollTop : 0;
  lastOpen = openNow;
  box.innerHTML = "";
  if (!list.length) box.innerHTML = '<p class="empty">Belum ada sesi untuk kelas ini.</p>';
  list.forEach(s => {
    const st = sts[s.id] || {};
    const card = document.createElement("article");
    card.className = "session" + (st.open ? " is-open" : "");
    card.innerHTML = `<div class="s-head"><div><h3>${esc(s.nama)}</h3>
      <p class="s-time">${hm(s.mulai)} sampai ${hm(s.selesai)} WIB</p>
      <p class="s-days">${esc(daysLabel(s.hari))}</p></div>
      <span class="pill" data-pill="${esc(s.id)}"></span></div><ul class="vlist"></ul>`;
    const ul = card.querySelector(".vlist");
    const vis = s.video.map((v, i) => ({ v, i })).filter(x => vOk(x.v));
    if (!vis.length) ul.innerHTML = `<li class="empty">${s.video.length ? "Belum ada video untuk kelas ini." : "Belum ada video untuk sesi ini."}</li>`;
    vis.forEach(({ v, i }) => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.className = "vitem" + (cur && cur.sid === s.id && cur.idx === i ? " playing" : "");
      b.disabled = !st.open;
      const meta = v.pemateri || "";
      b.innerHTML = `${svg(st.open ? IC.play : IC.lock, 18)}<span>${esc(v.judul || "Video")}${meta ? `<small>${esc(meta)}</small>` : ""}</span>`;
      b.onclick = () => play(s.id, i);
      li.appendChild(b);
      ul.appendChild(li);
    });
    box.appendChild(card);
  });
  box.scrollTop = keep;
}
function updatePills(sts, T) {
  DATA.sesi.forEach(s => {
    const el = document.querySelector(`[data-pill="${CSS.escape(s.id)}"]`), st = sts[s.id];
    if (!el || !st) return;
    el.textContent = st.open ? `Berlangsung, sisa ${fmtDur(st.end - T)}`
      : st.off ? "Tidak ada sesi" : `Mulai ${fmtNext(st.next, T)}`;
  });
}

/* ---------- kontrol UI ---------- */
function setRange(el, pct) { el.style.setProperty("--p", pct + "%"); }
function setPlayIcon(playing) { $("#btnPlay").innerHTML = svg(playing ? IC.pause : IC.play); }
function setMuteIcon() {
  $("#btnMute").innerHTML = svg(muted || volume === 0 ? IC.mute : IC.vol);
  $("#btnMute").setAttribute("aria-label", muted ? "Aktifkan suara" : "Bisukan suara");
  $("#vol").value = muted ? 0 : volume;
  setRange($("#vol"), muted ? 0 : volume);
}
function enableControls(on) {
  ["#btnPlay", "#btnBack", "#btnSpeed", "#btnQual", "#seek"].forEach(id => { $(id).disabled = !on; });
  if (!on) closeMenu();
}
function applyAudio() {
  if (!player || !player.setVolume) return;
  try {
    player.setVolume(volume);
    muted ? player.mute() : player.unMute();
  } catch (e) {}
}
function saveAudio() {
  try { localStorage.setItem("ao_vol", String(volume)); localStorage.setItem("ao_muted", muted ? "1" : "0"); } catch (e) {}
}
function resetSeekUI() {
  $("#seek").value = 0; setRange($("#seek"), 0);
  $("#tCur").textContent = "0:00"; $("#tDur").textContent = "0:00";
}

/* ---------- pemutar YouTube ---------- */
function ensureAPI() {
  return new Promise(res => {
    if (window.YT && YT.Player) return res();
    window.onYouTubeIframeAPIReady = res;
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    document.head.appendChild(s);
  });
}
function destroyPlayer() {
  try { player && player.destroy(); } catch (e) {}
  player = null;
  $("#ytwrap").innerHTML = '<div id="yt"></div>';
  setPlayIcon(false);
  resetSeekUI();
  enableControls(false);
  $("#nowTitle").textContent = "Belum ada video diputar";
  $("#left").textContent = "";
  $("#left").classList.remove("warn");
  maxT = 0;
}
function stopPlayback(note) {
  destroyPlayer();
  cur = null;
  endedNote = note || "";
  lastSig = "";
}
async function play(sid, idx) {
  const T = now(), s = DATA.sesi.find(x => x.id === sid);
  if (!s || !sOk(s) || !status(s, T).open) return;
  const v = s.video[idx], id = v && ytId(v.url);
  if (!id) return toast("Link video ini tidak valid. Hubungi admin.");
  await ensureAPI();
  if (!status(s, now()).open) return;
  const saved = getPos()[id] || 0, st = saved > 5 ? saved : 0;   // lanjut dari posisi terakhir
  cur = { sid, idx, id };
  endedNote = "";
  last = { t: st, w: Date.now() };
  maxT = st;
  lastSig = "";
  qApplied = false;
  resetSeekUI();
  $("#nowTitle").textContent = v.judul || "Video";
  enableControls(true);
  if (st) toast(`Dilanjutkan dari menit ${fmtClock(st)}`);
  const sq = quality !== "auto" ? quality : undefined;
  if (player && player.loadVideoById) player.loadVideoById({ videoId: id, startSeconds: st, suggestedQuality: sq });
  else player = new YT.Player("yt", {
    videoId: id,
    host: "https://www.youtube-nocookie.com",
    playerVars: { autoplay: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, fs: 0, iv_load_policy: 3, playsinline: 1, start: Math.floor(st) },
    events: {
      onReady: e => { applyAudio(); e.target.setPlaybackRate(SPEEDS[speedIdx]); e.target.playVideo(); },
      onStateChange: onState,
      onError: () => toast("Video tidak dapat diputar. Hubungi admin.")
    }
  });
}
function onState(e) {
  ytState = e.data;
  setPlayIcon(ytState === 1 || ytState === 3);
  if (ytState === 1) {
    const d = player.getDuration() || 0;
    $("#tDur").textContent = fmtClock(d);
    applyAudio();
    applyRate();
    if (quality !== "auto" && !qApplied) { qApplied = true; pushQuality(quality); }
  }
  if (ytState === 0 && cur) {
    setPos(cur.id, null);   // video selesai: hapus posisi tersimpan
    const s = DATA.sesi.find(x => x.id === cur.sid);
    let n = cur.idx + 1;
    // lewati video yang bukan untuk kelas yang dipilih
    while (s && s.video[n] && !vOk(s.video[n])) n++;
    if (s && s.video[n]) play(cur.sid, n);
    else stopPlayback("Semua video sesi ini sudah selesai diputar.");
  }
}
function togglePlay() {
  if (!player || !player.getPlayerState) return;
  const st = player.getPlayerState();
  st === 1 || st === 3 ? player.pauseVideo() : player.playVideo();
}
function seekBy(sec) {
  if (!player || !player.getCurrentTime || !cur) return;
  const t = Math.max(0, (player.getCurrentTime() || 0) + sec);
  // hanya boleh mundur, atau maju sampai batas yang sudah ditonton
  const target = Math.min(t, Math.max(maxT, 0));
  player.seekTo(target, true);
  last = { t: target, w: Date.now() };
}
function setVolume(v) {
  volume = Math.max(0, Math.min(100, v));
  muted = volume === 0;
  applyAudio(); setMuteIcon(); saveAudio();
}
function toggleMute() {
  muted = !muted;
  if (!muted && volume === 0) volume = 50;
  applyAudio(); setMuteIcon(); saveAudio();
}

/* ---------- menu kecepatan dan resolusi ---------- */
function closeMenu() {
  const m = $("#menu");
  if (m) { m.hidden = true; m.dataset.kind = ""; }
}
function openMenu(kind) {
  const m = $("#menu");
  if (!player) return;
  if (!m.hidden && m.dataset.kind === kind) return closeMenu();
  let items = [], current;
  if (kind === "speed") {
    items = SPEEDS.map(r => ({ v: r, t: fmtRate(r) }));
    current = SPEEDS[speedIdx];
  } else {
    let av = [];
    try { av = (player.getAvailableQualityLevels() || []).filter(q => QLABEL[q]); } catch (e) {}
    if (!av.length) av = QDEFAULT;
    items = [{ v: "auto", t: "Otomatis" }, ...av.map(q => ({ v: q, t: QLABEL[q] }))];
    current = quality;
  }
  m.replaceChildren(...items.map(it => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", it.v === current);
    b.textContent = it.t;
    b.onclick = () => { kind === "speed" ? setSpeed(it.v) : setQuality(it.v); closeMenu(); };
    return b;
  }));
  m.dataset.kind = kind;
  m.hidden = false;
}
function applyRate() {
  if (!player || !player.setPlaybackRate) return;
  try { if (player.getPlaybackRate() !== SPEEDS[speedIdx]) player.setPlaybackRate(SPEEDS[speedIdx]); } catch (e) {}
}
function setSpeed(r) {
  speedIdx = Math.max(0, SPEEDS.indexOf(r));
  $("#btnSpeed").textContent = fmtRate(SPEEDS[speedIdx]);
  try { localStorage.setItem("ao_speed", String(SPEEDS[speedIdx])); } catch (e) {}
  applyRate();
}
function pushQuality(q) {
  if (!player) return;
  try {
    if (q === "auto") { player.setPlaybackQuality("default"); return; }
    if (player.setPlaybackQualityRange) player.setPlaybackQualityRange(q, q);
    player.setPlaybackQuality(q);
  } catch (e) {}
}
function setQuality(q) {
  quality = q;
  $("#btnQual").textContent = q === "auto" ? "Auto" : (QLABEL[q] || q);
  try { localStorage.setItem("ao_quality", q); } catch (e) {}
  if (!player || !cur) return;
  pushQuality(q);
  if (q === "auto") return;
  // YouTube sering mengabaikan perintah kualitas; bila belum berubah, muat ulang di posisi yang sama
  setTimeout(() => {
    if (!player || !cur || quality !== q) return;
    let got = "";
    try { got = player.getPlaybackQuality(); } catch (e) {}
    if (got === q) return;
    const t = player.getCurrentTime() || 0;
    last = { t, w: Date.now() };
    player.loadVideoById({ videoId: cur.id, startSeconds: t, suggestedQuality: q });
  }, 2000);
}

function toggleFull() {
  const st = $("#stage");
  if (document.fullscreenElement) document.exitFullscreen();
  else if (st.requestFullscreen) st.requestFullscreen().catch(() => {});
}
function toggleTheater() {
  const on = document.body.classList.toggle("theater");
  const b = $("#btnTheater");
  b.setAttribute("aria-pressed", on);
  b.title = on ? "Keluar mode teater (T)" : "Mode teater (T)";
  b.setAttribute("aria-label", on ? "Keluar mode teater" : "Mode teater");
  closeMenu();
  if (on) $("#stage").scrollIntoView({ behavior: "smooth", block: "start" });
}

/* Cegah geser maju: bila posisi melonjak melebihi waktu nyata, kembalikan; perbarui progress */
setInterval(() => {
  if (!player || !player.getCurrentTime || !cur) return;
  const t = player.getCurrentTime() || 0, w = Date.now(), dur = player.getDuration() || 0;
  const rate = SPEEDS[speedIdx];
  if (ytState === 1 && t > last.t + ((w - last.w) / 1000) * rate + 3) {
    player.seekTo(last.t, true);
  } else {
    last.t = t;
    if (t > maxT) maxT = t;
  }
  last.w = w;
  if (ytState === 1 && cur.id && t > 5 && w - lastSave > 5000) {   // simpan posisi tiap 5 detik
    lastSave = w;
    dur && dur - t < 10 ? setPos(cur.id, null) : setPos(cur.id, t);
  }
  if (!dragging && dur) {
    const pct = Math.min(100, t / dur * 100);
    $("#seek").value = Math.round(pct * 10);
    setRange($("#seek"), pct);
    $("#tCur").textContent = fmtClock(t);
    $("#tDur").textContent = fmtClock(dur);
  }
}, 250);

/* ---------- panel & siklus per detik ---------- */
function updatePanel(sts, os, T) {
  const panel = $("#panel");
  if (cur) { panel.hidden = true; return; }
  panel.hidden = false;
  $("#pLock").hidden = !!os;
  $("#pIdle").hidden = !os;
  if (os) {
    $("#idleTitle").textContent = `${os.nama} sedang berlangsung`;
    $("#idleSub").textContent = `Sisa waktu ${fmtDur(sts[os.id].end - T)}`;
    $("#idleNote").textContent = endedNote;
    const has = os.video.some(vOk);
    $("#btnStart").hidden = !has;
    if (!has) $("#idleNote").textContent = os.video.length ? "Belum ada video untuk kelas ini." : "Belum ada video untuk sesi ini.";
    return;
  }
  let best = null;
  DATA.sesi.forEach(s => {
    if (!sOk(s)) return;
    const st = sts[s.id];
    if (st.next && (!best || st.next < sts[best.id].next)) best = s;
  });
  $("#lockNext").textContent = best ? `Sesi berikutnya: ${best.nama}, ${fmtNext(sts[best.id].next, T)}` : "Belum ada sesi terjadwal.";
  $("#lockCount").textContent = best ? `Dimulai dalam ${fmtDur(sts[best.id].next - T)}` : "";
  $("#lockNote").textContent = endedNote;
}
function tick() {
  const T = now();
  updateClock(T);
  updateNotice(T);
  const sts = {};
  let os = null;
  DATA.sesi.forEach(s => { sts[s.id] = status(s, T); if (sts[s.id].open && !os && sOk(s)) os = s; });
  if (cur) {
    const cs0 = DATA.sesi.find(x => x.id === cur.sid);
    if (!cs0 || !sOk(cs0)) stopPlayback("Sesi ini tidak lagi tersedia untuk kelas Anda.");
  }
  if (cur) {
    const cs = sts[cur.sid];
    if (!cs || !cs.open) stopPlayback("Waktu sesi telah habis dan video dihentikan. Sampai jumpa di sesi berikutnya.");
    else {
      const rem = cs.end - T, key = cur.sid + cs.end, lf = $("#left");
      lf.textContent = "Sisa sesi " + fmtDur(rem);
      lf.classList.toggle("warn", rem <= 300e3);
      if (rem <= 300e3 && !warned[key + "a"]) { warned[key + "a"] = 1; toast("Sesi berakhir dalam 5 menit. Video akan berhenti otomatis.", 7000); }
      if (rem <= 60e3 && !warned[key + "b"]) { warned[key + "b"] = 1; toast("Sesi berakhir dalam 1 menit.", 7000); }
    }
  }
  document.body.classList.toggle("playing", !!cur);
  const sig = DATA.sesi.map(s => (sOk(s) ? "v" : "x") + (sts[s.id].open ? 1 : 0)).join("") + (cur ? cur.sid + cur.idx : "") + "|" + (kelasOn() ? kelasSel : "") + (kelasOn() ? 1 : 0);
  if (sig !== lastSig) { lastSig = sig; renderSessions(sts); }
  updatePills(sts, T);
  updatePanel(sts, os, T);
}

function toast(msg, ms = 3500) {
  const t = document.createElement("div");
  t.className = "toast";
  t.setAttribute("role", "status");
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/* ---------- mulai ---------- */
async function init() {
  $("#lockIcon").innerHTML = svg(IC.lock, 44);
  $("#btnBack").innerHTML = svg(IC.back);
  $("#btnFull").innerHTML = svg(IC.full);
  $("#btnTheater").innerHTML = svg(IC.theater);
  $("#vol").value = muted ? 0 : volume;
  setPlayIcon(false);
  setMuteIcon();
  $("#btnSpeed").textContent = fmtRate(SPEEDS[speedIdx]);
  $("#btnQual").textContent = quality === "auto" ? "Auto" : (QLABEL[quality] || "Auto");

  $("#shield").onclick = togglePlay;
  $("#shield").oncontextmenu = e => e.preventDefault();
  $("#btnPlay").onclick = togglePlay;
  $("#btnBack").onclick = () => seekBy(-10);
  $("#btnMute").onclick = toggleMute;
  $("#vol").oninput = e => { setVolume(+e.target.value); };
  $("#btnSpeed").onclick = e => { e.stopPropagation(); openMenu("speed"); };
  $("#btnQual").onclick = e => { e.stopPropagation(); openMenu("quality"); };
  $("#btnFull").onclick = toggleFull;
  $("#btnTheater").onclick = toggleTheater;
  document.addEventListener("click", e => { if (!e.target.closest("#menu")) closeMenu(); });

  const seek = $("#seek");
  seek.addEventListener("pointerdown", () => { dragging = true; });
  seek.addEventListener("input", () => {
    if (!player || !player.getDuration) return;
    const dur = player.getDuration() || 0;
    let t = seek.value / 1000 * dur;
    if (t > maxT) { t = maxT; const p = dur ? t / dur * 100 : 0; seek.value = Math.round(p * 10); }
    setRange(seek, dur ? t / dur * 100 : 0);
    $("#tCur").textContent = fmtClock(t);
  });
  seek.addEventListener("change", () => {
    if (player && player.getDuration) {
      const dur = player.getDuration() || 0;
      const t = Math.min(seek.value / 1000 * dur, maxT);
      player.seekTo(t, true);
      last = { t, w: Date.now() };
    }
    dragging = false;
  });
  seek.addEventListener("pointercancel", () => { dragging = false; });

  $("#btnStart").onclick = () => {
    const os = DATA.sesi.find(s => sOk(s) && status(s, now()).open);
    const i = os ? os.video.findIndex(vOk) : -1;
    if (os && i >= 0) play(os.id, i);
  };

  /* Escape: tutup menu, lalu keluar dari mode teater (berlaku kapan saja) */
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    const m = $("#menu");
    if (m && !m.hidden) closeMenu();
    else if (document.body.classList.contains("theater")) toggleTheater();
  });

  document.addEventListener("keydown", e => {
    if (!cur || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target.tagName;
    if (tag === "INPUT" || tag === "BUTTON") return;
    const k = e.key.toLowerCase();
    if (e.key === " ") { e.preventDefault(); togglePlay(); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); seekBy(-10); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setVolume((muted ? 0 : volume) + 5); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setVolume((muted ? 0 : volume) - 5); }
    else if (k === "m") toggleMute();
    else if (k === "f") toggleFull();
    else if (k === "t") toggleTheater();
  });

  await loadData();
  await syncTime();
  tick();
  setInterval(tick, 1000);
  setInterval(syncTime, 10 * 60e3);
  setInterval(async () => { await loadData(); lastSig = ""; }, 5 * 60e3);
}
init();
})();
