(() => {
const $ = s => document.querySelector(s);
const WIB = 7 * 3600e3;
const svg = (d, n = 20) => `<svg viewBox="0 0 24 24" width="${n}" height="${n}" fill="currentColor" aria-hidden="true">${d}</svg>`;
const IC = {
  play: '<path d="M8 5v14l11-7z"/>',
  pause: '<path d="M6 5h4v14H6zM14 5h4v14h-4z"/>',
  vol: '<path d="M3 10v4h4l5 4V6L7 10H3zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/>',
  mute: '<path d="M3 10v4h4l5 4V6L7 10H3zm14.6 2 2.4-2.4-1.4-1.4-2.4 2.4-2.4-2.4-1.4 1.4 2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4z"/>',
  full: '<path d="M5 5h5v2H7v3H5zm9 0h5v5h-2V7h-3zM5 14h2v3h3v2H5zm12 0h2v5h-5v-2h3z"/>',
  lock: '<path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5zm-3 8V7a3 3 0 0 1 6 0v3z"/>'
};

let DATA = DEFAULT, offset = 0, player = null, cur = null, lastSig = "", endedNote = "";
let ytState = -1, last = { t: 0, w: Date.now() };

/* ---------- waktu (WIB, disinkronkan dengan jam server agar tidak bisa dicurangi lewat jam perangkat) ---------- */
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
function fmtNext(ms, T) {
  const diff = Math.round((parts(ms).mid - parts(T).mid) / 864e5), d = new Date(ms + WIB);
  const label = diff === 0 ? "hari ini" : diff === 1 ? "besok" : HARI[d.getUTCDay()];
  return `${label} pukul ${String(d.getUTCHours()).padStart(2, "0")}.${String(d.getUTCMinutes()).padStart(2, "0")} WIB`;
}
function daysLabel(h) {
  h = h || [];
  return h.length === 7 ? "Setiap hari" : h.length ? h.map(i => HARI[i]).join(", ") : "Tidak ada hari aktif";
}
function updateClock(T) {
  const d = new Date(T + WIB), z = n => String(n).padStart(2, "0");
  $("#clock").textContent = `${z(d.getUTCHours())}:${z(d.getUTCMinutes())}:${z(d.getUTCSeconds())}`;
  $("#date").textContent = `${HARI[d.getUTCDay()]}, ${d.getUTCDate()} ${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/* ---------- data ---------- */
async function loadData() {
  try {
    const r = await fetch("data.json?t=" + Date.now(), { cache: "no-store" });
    if (!r.ok) throw 0;
    DATA = await r.json();
  } catch (e) { DATA = DEFAULT; }
  DATA.sesi = (DATA.sesi || []).map(s => ({ ...s, video: s.video || [], hari: s.hari || [0,1,2,3,4,5,6] }));
  document.title = DATA.judul || DEFAULT.judul;
  $("#judul").textContent = DATA.judul || DEFAULT.judul;
  $("#subjudul").textContent = DATA.subjudul || "";
  const n = $("#notice");
  n.hidden = !DATA.pengumuman;
  n.textContent = DATA.pengumuman || "";
}

/* ---------- daftar sesi ---------- */
function renderSessions(sts) {
  const box = $("#sessions");
  box.innerHTML = "";
  DATA.sesi.forEach(s => {
    const st = sts[s.id] || {};
    const card = document.createElement("article");
    card.className = "session" + (st.open ? " is-open" : "");
    card.innerHTML = `<div class="s-head"><div><h3>${esc(s.nama)}</h3>
      <p class="s-time">${hm(s.mulai)} sampai ${hm(s.selesai)} WIB</p>
      <p class="s-days">${esc(daysLabel(s.hari))}</p></div>
      <span class="pill" data-pill="${esc(s.id)}"></span></div><ul class="vlist"></ul>`;
    const ul = card.querySelector(".vlist");
    if (!s.video.length) ul.innerHTML = '<li class="empty">Belum ada video untuk sesi ini.</li>';
    s.video.forEach((v, i) => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.className = "vitem" + (cur && cur.sid === s.id && cur.idx === i ? " playing" : "");
      b.disabled = !st.open;
      b.innerHTML = `${svg(st.open ? IC.play : IC.lock, 18)}<span>${esc(v.judul || "Video")}${v.pemateri ? `<small>${esc(v.pemateri)}</small>` : ""}</span>`;
      b.onclick = () => play(s.id, i);
      li.appendChild(b);
      ul.appendChild(li);
    });
    box.appendChild(card);
  });
}
function updatePills(sts, T) {
  DATA.sesi.forEach(s => {
    const el = document.querySelector(`[data-pill="${CSS.escape(s.id)}"]`), st = sts[s.id];
    if (!el) return;
    el.textContent = st.open ? `Berlangsung, sisa ${fmtDur(st.end - T)}`
      : st.off ? "Tidak ada sesi" : `Mulai ${fmtNext(st.next, T)}`;
  });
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
  $("#prog").style.width = "0";
  $("#nowTitle").textContent = "Belum ada video diputar";
  $("#left").textContent = "";
  $("#btnPlay").disabled = true;
  $("#btnMute").disabled = true;
}
function stopPlayback(note) {
  destroyPlayer();
  cur = null;
  endedNote = note || "";
  lastSig = "";
}
async function play(sid, idx) {
  const T = now(), s = DATA.sesi.find(x => x.id === sid);
  if (!s || !status(s, T).open) return;
  const v = s.video[idx], id = v && ytId(v.url);
  if (!id) return toast("Link video ini tidak valid. Hubungi admin.");
  await ensureAPI();
  if (!status(s, now()).open) return;
  cur = { sid, idx };
  endedNote = "";
  last = { t: 0, w: Date.now() };
  lastSig = "";
  $("#nowTitle").textContent = v.judul || "Video";
  $("#btnPlay").disabled = false;
  $("#btnMute").disabled = false;
  if (player && player.loadVideoById) player.loadVideoById(id);
  else player = new YT.Player("yt", {
    videoId: id,
    host: "https://www.youtube-nocookie.com",
    playerVars: { autoplay: 1, controls: 0, disablekb: 1, rel: 0, modestbranding: 1, fs: 0, iv_load_policy: 3, playsinline: 1 },
    events: {
      onReady: e => e.target.playVideo(),
      onStateChange: onState,
      onError: () => { toast("Video tidak dapat diputar. Hubungi admin."); }
    }
  });
}
function onState(e) {
  ytState = e.data;
  setPlayIcon(ytState === 1 || ytState === 3);
  if (ytState === 0 && cur) {
    const s = DATA.sesi.find(x => x.id === cur.sid);
    if (s && s.video[cur.idx + 1]) play(cur.sid, cur.idx + 1);
    else stopPlayback("Semua video sesi ini sudah selesai diputar.");
  }
}
function setPlayIcon(playing) { $("#btnPlay").innerHTML = svg(playing ? IC.pause : IC.play); }
function togglePlay() {
  if (!player || !player.getPlayerState) return;
  const st = player.getPlayerState();
  st === 1 || st === 3 ? player.pauseVideo() : player.playVideo();
}
/* Cegah geser maju: bila posisi melonjak melebihi waktu nyata, kembalikan */
setInterval(() => {
  if (!player || !player.getCurrentTime || !cur) return;
  const t = player.getCurrentTime() || 0, w = Date.now(), dur = player.getDuration() || 0;
  if (ytState === 1 && t > last.t + (w - last.w) / 1000 + 3) player.seekTo(last.t, true);
  else last.t = t;
  last.w = w;
  $("#prog").style.width = dur ? Math.min(100, t / dur * 100) + "%" : "0";
}, 500);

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
    $("#btnStart").hidden = !os.video.length;
    if (!os.video.length) $("#idleNote").textContent = "Belum ada video untuk sesi ini.";
    return;
  }
  let best = null;
  DATA.sesi.forEach(s => { const st = sts[s.id]; if (st.next && (!best || st.next < sts[best.id].next)) best = s; });
  $("#lockNext").textContent = best ? `Sesi berikutnya: ${best.nama}, ${fmtNext(sts[best.id].next, T)}` : "Belum ada sesi terjadwal.";
  $("#lockCount").textContent = best ? `Dimulai dalam ${fmtDur(sts[best.id].next - T)}` : "";
  $("#lockNote").textContent = endedNote;
}
function tick() {
  const T = now();
  updateClock(T);
  const sts = {};
  let os = null;
  DATA.sesi.forEach(s => { sts[s.id] = status(s, T); if (sts[s.id].open && !os) os = s; });
  if (cur) {
    const cs = sts[cur.sid];
    if (!cs || !cs.open) stopPlayback("Waktu sesi telah habis dan video dihentikan. Sampai jumpa di sesi berikutnya.");
    else $("#left").textContent = "Sisa sesi " + fmtDur(cs.end - T);
  }
  const sig = DATA.sesi.map(s => sts[s.id].open ? 1 : 0).join("") + (cur ? cur.sid + cur.idx : "");
  if (sig !== lastSig) { lastSig = sig; renderSessions(sts); }
  updatePills(sts, T);
  updatePanel(sts, os, T);
}

function toast(msg) {
  const t = document.createElement("div");
  t.className = "toast";
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 3500);
}

/* ---------- mulai ---------- */
async function init() {
  $("#lockIcon").innerHTML = svg(IC.lock, 44);
  $("#btnMute").innerHTML = svg(IC.vol);
  $("#btnFull").innerHTML = svg(IC.full);
  setPlayIcon(false);
  $("#shield").onclick = togglePlay;
  $("#shield").oncontextmenu = e => e.preventDefault();
  $("#btnPlay").onclick = togglePlay;
  $("#btnMute").onclick = () => {
    if (!player || !player.isMuted) return;
    if (player.isMuted()) { player.unMute(); $("#btnMute").innerHTML = svg(IC.vol); }
    else { player.mute(); $("#btnMute").innerHTML = svg(IC.mute); }
  };
  $("#btnFull").onclick = () => {
    const st = $("#stage");
    if (document.fullscreenElement) document.exitFullscreen();
    else if (st.requestFullscreen) st.requestFullscreen().catch(() => {});
  };
  $("#btnStart").onclick = () => {
    const os = DATA.sesi.find(s => status(s, now()).open);
    if (os && os.video.length) play(os.id, 0);
  };
  await loadData();
  await syncTime();
  tick();
  setInterval(tick, 1000);
  setInterval(syncTime, 10 * 60e3);
  setInterval(async () => { await loadData(); lastSig = ""; }, 5 * 60e3);
}
init();
})();
