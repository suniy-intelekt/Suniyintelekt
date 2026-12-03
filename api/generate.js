// Vercel serverless funksiyasi
const SYSTEM = [
  "You are an expert front-end web developer.",
  "Produce ONE complete, self-contained HTML file: inline CSS and JavaScript, no external libraries or remote images.",
  "The site must be responsive, modern and polished, with realistic sample content and working interactions",
  "(for a shop: product grid, search, cart with totals, checkout form).",
  "Keep state in JS variables; if you use localStorage, wrap it in try/catch.",
  "Write all visible text in the language of the user's request (default: Uzbek).",
  "Return ONLY the code in a single ```html block, with no explanation."
].join(" ");

async function callProvider(p, system, user) {
  let res;
  if (p.type === "anthropic") {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": p.key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: p.model, max_tokens: 16000, system, messages: [{ role: "user", content: user }] })
    });
  } else if (p.type === "gemini") {
    res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(p.model) + ":generateContent",
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": p.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }]
        })
      }
    );
  } else {
    const base = (p.baseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
    res = await fetch(base + "/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + p.key },
      body: JSON.stringify({
        model: p.model,
        messages: [{ role: "system", content: system }, { role: "user", content: user }]
      })
    });
  }
  const raw = await res.text();
  let data = {};
  try { data = JSON.parse(raw); } catch (e) {}
  if (!res.ok) {
    const e = data.error;
    const err = new Error(String((e && (e.message || e)) || raw.slice(0, 200) || "HTTP " + res.status));
    err.status = res.status;
    throw err;
  }
  let text = "";
  if (p.type === "anthropic") text = (data.content || []).map(c => c.text || "").join("");
  else if (p.type === "gemini") text = (((data.candidates || [])[0] || {}).content || {}).parts
    ? data.candidates[0].content.parts.map(x => x.text || "").join("") : "";
  else text = (((data.choices || [])[0] || {}).message || {}).content || "";
  if (!text) throw new Error("Bo’sh javob qaytdi");
  return text;
}

// Limit tugagan yoki kalit yaroqsiz bo’lsa, shu kalit "o’lik" hisoblanadi
function isDead(err) {
  return [401, 402, 429].includes(err.status) || /quota|limit|credit|billing|insufficient|exhaust/i.test(err.message);
}

function extractHtml(t) {
  const m = t.match(/```(?:html)?\s*\n([\s\S]*?)```/i);
  if (m) return m[1].trim();
  const i = t.search(/<!doctype html|<html/i);
  return (i >= 0 ? t.slice(i) : t).trim();
}

async function generate(body) {
  const list = Array.isArray(body.providers) ? body.providers : [];
  const prompt = String(body.prompt || "").trim();
  if (!prompt) return { status: 400, json: { error: "So’rov bo’sh" } };
  if (!list.length) return { status: 400, json: { error: "Faol AI kaliti yo’q" } };
  const user = body.currentHtml
    ? "Mana joriy sayt kodi:\n```html\n" + body.currentHtml + "\n```\n\nQuyidagi o’zgarishni qil va TO’LIQ yangilangan HTML faylni qaytar:\n" + prompt
    : prompt;
  const failed = [];
  for (const p of list) {
    try {
      const text = await callProvider(p, SYSTEM, user);
      return { status: 200, json: { html: extractHtml(text), used: p.id, failed } };
    } catch (err) {
      failed.push({ id: p.id, reason: err.message.slice(0, 160), dead: isDead(err) });
    }
  }
  return { status: 502, json: { error: "Hamma AI’lar muvaffaqiyatsiz bo’ldi", failed } };
}


// Vercel funksiyasi: POST /api/generate
module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Faqat POST" });
  const need = process.env.APP_PASSWORD;
  if (need && req.headers["x-access"] !== need) return res.status(401).json({ error: "Parol noto’g’ri" });
  const out = await generate(req.body || {}).catch(e => ({ status: 500, json: { error: "Server xatosi: " + e.message } }));
  res.status(out.status).json(out.json);
};
