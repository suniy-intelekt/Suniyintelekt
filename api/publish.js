// Tayyor saytni GitHub'ga (private repo) saqlaydi va Vercel'ga joylaydi.
// Tokenlar brauzerdan keladi va serverda saqlanmaydi.
function slug(s) {
  const base = String(s || "sayt").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "sayt";
  return base;
}

async function gh(token, method, path, body) {
  const r = await fetch("https://api.github.com" + path, {
    method,
    headers: {
      authorization: "Bearer " + token,
      accept: "application/vnd.github+json",
      "user-agent": "sayt-quruvchi",
      "content-type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await r.text();
  let data = {};
  try { data = JSON.parse(text); } catch (e) {}
  return { status: r.status, data };
}

async function publish(body) {
  const { githubToken, vercelToken, html } = body;
  const name = slug(body.name);
  if (!html) return { status: 400, json: { error: "Joylash uchun sayt yo'q" } };
  if (!githubToken) return { status: 400, json: { error: "GitHub token kiritilmagan (Ulanishlar bo'limi)" } };
  if (!vercelToken) return { status: 400, json: { error: "Vercel token kiritilmagan (Ulanishlar bo'limi)" } };

  // 1) GitHub
  const me = await gh(githubToken, "GET", "/user");
  if (me.status !== 200) return { status: 400, json: { error: "GitHub token yaroqsiz: " + (me.data.message || me.status) } };
  const owner = me.data.login;

  const made = await gh(githubToken, "POST", "/user/repos", { name, private: true, description: "Sayt Quruvchi yaratdi" });
  if (made.status !== 201 && made.status !== 422) {
    return { status: 400, json: { error: "GitHub repo ochilmadi: " + (made.data.message || made.status) } };
  }
  const path = "/repos/" + owner + "/" + name + "/contents/index.html";
  const old = await gh(githubToken, "GET", path);
  const put = await gh(githubToken, "PUT", path, {
    message: "Sayt yangilandi",
    content: Buffer.from(html, "utf8").toString("base64"),
    sha: old.status === 200 ? old.data.sha : undefined
  });
  if (put.status !== 200 && put.status !== 201) {
    return { status: 400, json: { error: "GitHub'ga fayl yozilmadi: " + (put.data.message || put.status) } };
  }
  const repoUrl = "https://github.com/" + owner + "/" + name;

  // 2) Vercel
  const v = await fetch("https://api.vercel.com/v13/deployments?skipAutoDetectionConfirmation=1", {
    method: "POST",
    headers: { authorization: "Bearer " + vercelToken, "content-type": "application/json" },
    body: JSON.stringify({
      name,
      target: "production",
      files: [{ file: "index.html", data: html }],
      projectSettings: { framework: null }
    })
  });
  const vt = await v.text();
  let vd = {};
  try { vd = JSON.parse(vt); } catch (e) {}
  if (!v.ok) {
    return { status: 400, json: { error: "Vercel xatosi: " + ((vd.error && vd.error.message) || vt.slice(0, 200)), repoUrl } };
  }
  const alias = (vd.alias && vd.alias[0]) || vd.url;
  return { status: 200, json: { repoUrl, url: "https://" + alias } };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") return res.status(405).json({ error: "Faqat POST" });
  const need = process.env.APP_PASSWORD;
  if (need && req.headers["x-access"] !== need) return res.status(401).json({ error: "Parol noto'g'ri" });
  const out = await publish(req.body || {}).catch(e => ({ status: 500, json: { error: "Server xatosi: " + e.message } }));
  res.status(out.status).json(out.json);
};
