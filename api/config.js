// Supabase ochiq sozlamalarini brauzerga beradi (URL va "publishable" kalit — ular ochiq bo'lishi uchun mo'ljallangan).
// Vercel'da SUPABASE_URL va SUPABASE_ANON_KEY muhit o'zgaruvchilarini o'rnating.
module.exports = (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.status(200).json({
    url: process.env.SUPABASE_URL || "",
    key: process.env.SUPABASE_ANON_KEY || ""
  });
};
