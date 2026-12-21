// Threads 팔로워 수를 읽어 오는 Vercel 서버리스 함수
// 결과는 Vercel CDN에 1시간 캐시됩니다. 실패하면 사이트는 원래 적힌 숫자를 그대로 보여 줍니다.
const USERNAME = "iam_thegon";

export default async function handler(req, res) {
  try {
    const r = await fetch("https://www.threads.com/@" + USERNAME, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
        "Accept-Language": "ko-KR,ko;q=0.9",
      },
    });
    const html = await r.text();
    let m = null;
    const i = html.indexOf('"username":"' + USERNAME + '"');
    if (i >= 0) m = html.slice(i, i + 3000).match(/"follower_count":(\d+)/);
    if (!m) m = html.match(/"follower_count":(\d+)/);
    if (!m) throw new Error("follower_count not found (status " + r.status + ")");
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    res.status(200).json({ username: USERNAME, followers: Number(m[1]), fetchedAt: new Date().toISOString() });
  } catch (e) {
    res.setHeader("Cache-Control", "public, s-maxage=300");
    res.status(502).json({ error: String((e && e.message) || e) });
  }
}
