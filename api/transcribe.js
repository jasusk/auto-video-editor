// Fungsi server Vercel: menerima potongan audio WAV, meneruskannya ke Groq Whisper,
// dan mengembalikan daftar kata beserta waktunya. Kunci GROQ_API_KEY tidak pernah sampai ke browser.
module.exports = async (req, res) => {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Metode tidak didukung" });
    return;
  }

  const key = process.env.GROQ_API_KEY;
  if (!key) {
    res.status(500).json({ error: "Kunci AI belum diatur di Vercel" });
    return;
  }

  // Hanya terima permintaan dari website ini sendiri.
  const origin = req.headers.origin || req.headers.referer || "";
  try {
    if (!origin || new URL(origin).host !== req.headers.host) {
      res.status(403).json({ error: "Permintaan ditolak" });
      return;
    }
  } catch (e) {
    res.status(403).json({ error: "Permintaan ditolak" });
    return;
  }

  // Baca isi audio langsung dari aliran data.
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > 4.4e6) {
      res.status(413).json({ error: "Potongan audio terlalu besar" });
      return;
    }
    chunks.push(c);
  }
  const audio = Buffer.concat(chunks);
  if (audio.length < 1000) {
    res.status(400).json({ error: "Audio kosong" });
    return;
  }

  const form = new FormData();
  form.append("file", new Blob([audio], { type: "audio/wav" }), "audio.wav");
  form.append("model", "whisper-large-v3");
  form.append("language", "id");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");

  try {
    const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: "Bearer " + key },
      body: form,
    });
    const j = await r.json();
    if (!r.ok) {
      const msg = (j && j.error && j.error.message) || "AI gagal memproses audio";
      res.status(r.status === 429 ? 429 : 502).json({ error: msg });
      return;
    }
    const words = (j.words || []).map((w) => ({ word: w.word, start: w.start, end: w.end }));
    res.status(200).json({ words });
  } catch (e) {
    res.status(502).json({ error: "Tidak bisa menghubungi layanan AI" });
  }
};
