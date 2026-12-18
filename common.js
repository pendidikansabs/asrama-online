/* Data bawaan (dipakai bila data.json gagal dimuat) dan fungsi bersama */
const DEFAULT = {
  judul: "Asrama Online Al-Qur'an Sulthon Aulia Boarding School",
  subjudul: "Belajar dan mengaji bersama, sesuai jadwal sesi",
  pengumuman: "",
  tampilkanKelas: false,
  kelas: [
    { id: "lambatan", nama: "Lambatan", aktif: true },
    { id: "cepatan", nama: "Cepatan", aktif: true },
    { id: "hadits-besar", nama: "Hadits Besar", aktif: true }
  ],
  sesi: [
    { id: "pagi",  nama: "Sesi Pagi",  kelas: "", mulai: "05:00", selesai: "07:00", hari: [0,1,2,3,4,5,6], aktif: true, video: [] },
    { id: "siang", nama: "Sesi Siang", kelas: "", mulai: "13:00", selesai: "15:00", hari: [0,1,2,3,4,5,6], aktif: true, video: [] },
    { id: "malam", nama: "Sesi Malam", kelas: "", mulai: "19:30", selesai: "21:30", hari: [0,1,2,3,4,5,6], aktif: true, video: [] }
  ]
};
const HARI = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
const BULAN = ["Januari","Februari","Maret","April","Mei","Juni","Juli","Agustus","September","Oktober","November","Desember"];

function esc(s){ return String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }

/* Nama kelas dari id-nya (kosong bila tidak ditemukan) */
const kelasNama = (list, id) => ((list || []).find(k => k.id === id) || {}).nama || "";

/* Apakah video tampil untuk kelas yang dipilih? Video tanpa kelas tampil di semua kelas. */
const vShow = (v, sel) => sel === "semua" || !v.kelas || v.kelas === "semua" || v.kelas === sel;

/* Sesi tampil untuk kelas terpilih? Sesi tanpa kelas tampil di semua kelas. */
const sShow = (s, sel) => sel === "semua" || !s.kelas || s.kelas === sel;

/* Daftar kelas yang diaktifkan admin */
const kelasAktif = d => (d.kelas || []).filter(k => k.aktif !== false);

/* Ambil ID video dari link YouTube (watch, youtu.be, embed, live, shorts) atau ID langsung */
function ytId(u){
  u = String(u || "").trim();
  if (/^[\w-]{11}$/.test(u)) return u;
  try {
    const x = new URL(u);
    const h = x.hostname.replace(/^www\.|^m\./, "");
    let id = null;
    if (h === "youtu.be") id = x.pathname.slice(1, 12);
    else if (h.endsWith("youtube.com") || h.endsWith("youtube-nocookie.com")) {
      id = x.searchParams.get("v");
      if (!id) { const m = x.pathname.match(/^\/(embed|live|shorts|v)\/([\w-]{11})/); if (m) id = m[2]; }
    }
    return id && /^[\w-]{11}$/.test(id) ? id : null;
  } catch (e) { return null; }
}
