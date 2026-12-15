// Keeps the API key server-side. Vercel body limit ~4.5MB per request.
export default async function handler(req, res) {
  const { prompt, parts = [], json } = req.body || {};
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...parts] }], generationConfig: { maxOutputTokens: 16384, ...(json ? { responseMimeType: 'application/json' } : {}) } })
  });
  const d = await r.json();
  res.status(200).json({ text: d.candidates?.[0]?.content?.parts?.[0]?.text || '', error: d.error?.message });
}
