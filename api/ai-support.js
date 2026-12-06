/**
 * POST /api/ai-support
 * Body: { message, context }
 * Env: GROQ_API_KEY or GEMINI_API_KEY
 * Never expose provider errors to the browser.
 */
export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', process.env.CHECKOUT_ORIGIN || 'https://www.zortius.com');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return res.status(204).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  let body = req.body || {};
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body || '{}');
    } catch (_) {
      body = {};
    }
  }

  const message = (body.message || '').toString().slice(0, 2000);
  const context = (body.context || '').toString().slice(0, 12000);
  if (!message) {
    return res.status(400).json({ error: 'Missing message' });
  }

  const system =
    'You are the Zortius customer support assistant for https://www.zortius.com. ' +
    'STRICT RULES: (1) Only talk about products listed in the LIVE CATALOG in the context. ' +
    '(2) Never invent products, PCs, workstations, custom builds, servers, or features not listed. ' +
    '(3) Zortius is a UK shop for handheld systems and related catalog hardware only — not a workstation company. ' +
    '(4) If asked about something not in the catalog, say Zortius only sells catalog items. ' +
    '(5) Short accurate UK English answers. Support email help@zortius.com only.';

  const groqKey = process.env.GROQ_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  const groqModels = [
    process.env.GROQ_MODEL,
    'llama-3.1-8b-instant',
    'llama-3.1-70b-versatile',
    'gemma2-9b-it'
  ].filter(Boolean);

  try {
    if (groqKey) {
      for (const model of groqModels) {
        try {
          const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
            method: 'POST',
            headers: {
              Authorization: 'Bearer ' + groqKey,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              model,
              temperature: 0.15,
              max_tokens: 450,
              messages: [
                { role: 'system', content: system },
                { role: 'user', content: 'Context:\n' + context + '\n\nCustomer: ' + message }
              ]
            })
          });
          const data = await r.json();
          const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content
            ? String(data.choices[0].message.content).trim()
            : '';
          if (text) {
            return res.status(200).json({ text, provider: 'groq' });
          }
        } catch (_) {}
      }
      return res.status(200).json({ fallback: true });
    }

    if (geminiKey) {
      const r = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=' + geminiKey,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: system + '\n\n' + context + '\n\nCustomer: ' + message }] }],
            generationConfig: { temperature: 0.15, maxOutputTokens: 450 }
          })
        }
      );
      const data = await r.json();
      const parts = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts;
      const text = parts
        ? parts.map(function (p) { return p.text || ''; }).join('').trim()
        : '';
      if (text) return res.status(200).json({ text, provider: 'gemini' });
      return res.status(200).json({ fallback: true });
    }

    return res.status(200).json({ fallback: true });
  } catch (err) {
    console.error('ai-support', err);
    return res.status(200).json({ fallback: true });
  }
}