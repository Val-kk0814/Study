export default async function handler(req, res) {
  try {
    const { prompt, parts = [], json, think } = req.body || {};
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${process.env.GEMINI_API_KEY}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, ...parts] }], generationConfig: { maxOutputTokens: 16384, thinkingConfig: { thinkingLevel: think ? 'HIGH' : 'MINIMAL' }, ...(json ? { responseMimeType: 'application/json' } : {}) } })
    });
    const d = await r.json();
    res.status(200).json({ text: d.candidates?.[0]?.content?.parts?.map(p => p.text || '').join('') || '', error: d.error?.message });
  } catch (err) { res.status(200).json({ text: '', error: String(err.message || err) }) }
}
