// 고니는 수리 중: 새 문의 알림 (이메일 + 카카오톡 나에게 보내기)
// 경로
//   POST /notify-inquiry                 DB 트리거가 호출 (x-webhook-secret 필요)
//   GET  /notify-inquiry/kakao/login?key=WEBHOOK_SECRET   카카오 연결 시작
//   GET  /notify-inquiry/kakao/callback  카카오 로그인 후 돌아오는 곳
//   POST /notify-inquiry/refresh         매일 카카오 토큰 갱신 (x-webhook-secret 필요)
import { createClient } from "npm:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const SECRET = env("WEBHOOK_SECRET");
const RESEND_API_KEY = env("RESEND_API_KEY");
const NOTIFY_EMAIL = env("NOTIFY_EMAIL");
const KAKAO_REST_KEY = env("KAKAO_REST_KEY");
const KAKAO_CLIENT_SECRET = env("KAKAO_CLIENT_SECRET");
const SITE_URL = env("SITE_URL") || "https://surigon.vercel.app";
const FN_BASE = `${env("SUPABASE_URL")}/functions/v1/notify-inquiry`;
const REDIRECT_URI = `${FN_BASE}/kakao/callback`;

const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY") || (() => {
  try { return String(Object.values(JSON.parse(env("SUPABASE_SECRET_KEYS") || "{}"))[0] ?? ""); } catch { return ""; }
})();
const db = createClient(env("SUPABASE_URL"), SERVICE_KEY, { auth: { persistSession: false } });

const html = (body: string, status = 200) =>
  new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:-apple-system,sans-serif;padding:40px;line-height:1.6;text-align:center">${body}</body>`, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { "Content-Type": "application/json" } });
const esc = (s: string) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));

type Inquiry = { id: number; name: string; phone: string; area?: string | null; category?: string | null; message: string; created_at?: string };

// ---------- 이메일 ----------
async function sendEmail(r: Inquiry) {
  if (!RESEND_API_KEY || !NOTIFY_EMAIL) return "email: not configured";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: "일로 머스트 THE GON <onboarding@resend.dev>",
      to: NOTIFY_EMAIL.split(",").map((s) => s.trim()),
      subject: `[새 문의] ${r.name}님 · ${r.category ?? "문의"}`,
      html: `<div style="font-family:-apple-system,sans-serif;max-width:560px">
        <h2 style="margin:0 0 16px">새 수리 문의가 들어왔어요</h2>
        <table style="border-collapse:collapse;width:100%;font-size:15px">
          <tr><td style="padding:8px;color:#888;width:90px">이름</td><td style="padding:8px"><b>${esc(r.name)}</b></td></tr>
          <tr><td style="padding:8px;color:#888">연락처</td><td style="padding:8px"><a href="tel:${esc(r.phone)}">${esc(r.phone)}</a></td></tr>
          <tr><td style="padding:8px;color:#888">지역</td><td style="padding:8px">${esc(r.area ?? "-")}</td></tr>
          <tr><td style="padding:8px;color:#888">유형</td><td style="padding:8px">${esc(r.category ?? "-")}</td></tr>
        </table>
        <div style="margin-top:12px;padding:16px;background:#f4efe6;border-radius:12px;white-space:pre-wrap">${esc(r.message)}</div>
        <p style="color:#888;font-size:13px;margin-top:20px">surigon.vercel.app 문의 폼에서 보낸 알림입니다.</p></div>`,
    }),
  });
  return `email: ${res.status} ${res.ok ? "" : await res.text()}`;
}

// ---------- 카카오 토큰 ----------
async function getTokens() {
  const { data } = await db.from("kakao_tokens").select("*").eq("id", 1).maybeSingle();
  return data as { access_token: string; refresh_token: string; expires_at: string } | null;
}
async function saveTokens(t: { access_token: string; refresh_token?: string; expires_in: number; refresh_token_expires_in?: number }) {
  const row: Record<string, unknown> = { id: 1, access_token: t.access_token, expires_at: new Date(Date.now() + (t.expires_in - 60) * 1000).toISOString(), updated_at: new Date().toISOString() };
  if (t.refresh_token) row.refresh_token = t.refresh_token;
  if (t.refresh_token_expires_in) row.refresh_expires_at = new Date(Date.now() + t.refresh_token_expires_in * 1000).toISOString();
  // 갱신 시에는 refresh_token이 안 올 수 있어서 기존 행을 update
  const { error } = t.refresh_token
    ? await db.from("kakao_tokens").upsert(row)
    : await db.from("kakao_tokens").update(row).eq("id", 1);
  if (error) throw new Error("save token: " + error.message);
}
async function kakaoToken(params: Record<string, string>) {
  const body = new URLSearchParams({ client_id: KAKAO_REST_KEY, ...params });
  if (KAKAO_CLIENT_SECRET) body.set("client_secret", KAKAO_CLIENT_SECRET);
  const res = await fetch("https://kauth.kakao.com/oauth/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" }, body });
  const j = await res.json();
  if (!res.ok) throw new Error("kakao token: " + JSON.stringify(j));
  return j;
}
async function refreshKakao() {
  const t = await getTokens();
  if (!t?.refresh_token) throw new Error("kakao not connected");
  const j = await kakaoToken({ grant_type: "refresh_token", refresh_token: t.refresh_token });
  await saveTokens(j);
  return j.access_token as string;
}
async function validAccessToken() {
  const t = await getTokens();
  if (!t) return null;
  if (new Date(t.expires_at).getTime() > Date.now()) return t.access_token;
  return await refreshKakao();
}

// ---------- 카카오톡 나에게 보내기 ----------
async function sendKakao(r: Inquiry) {
  if (!KAKAO_REST_KEY) return "kakao: not configured";
  const token = await validAccessToken();
  if (!token) return "kakao: not connected";
  let text = `[새 수리 문의]\n${r.name} / ${r.phone}\n${r.area ? r.area + " / " : ""}${r.category ?? ""}\n\n${r.message}`;
  if (text.length > 195) text = text.slice(0, 192) + "...";
  const template = { object_type: "text", text, link: { web_url: SITE_URL, mobile_web_url: SITE_URL }, button_title: "사이트 열기" };
  const res = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: new URLSearchParams({ template_object: JSON.stringify(template) }),
  });
  return `kakao: ${res.status} ${res.ok ? "" : await res.text()}`;
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*\/notify-inquiry/, "") || "/";

  try {
    // 카카오 연결 시작
    if (req.method === "GET" && path === "/kakao/login") {
      if (!SECRET || url.searchParams.get("key") !== SECRET) return html("<h2>접근 권한이 없어요</h2>", 403);
      const auth = new URL("https://kauth.kakao.com/oauth/authorize");
      auth.search = new URLSearchParams({ client_id: KAKAO_REST_KEY, redirect_uri: REDIRECT_URI, response_type: "code", scope: "talk_message", state: SECRET }).toString();
      return Response.redirect(auth.toString(), 302);
    }
    // 카카오 로그인 콜백
    if (req.method === "GET" && path === "/kakao/callback") {
      if (url.searchParams.get("state") !== SECRET) return html("<h2>잘못된 요청이에요</h2>", 403);
      const code = url.searchParams.get("code");
      if (!code) return html(`<h2>카카오 연결이 취소됐어요</h2><p>${esc(url.searchParams.get("error_description") ?? "")}</p>`, 400);
      const j = await kakaoToken({ grant_type: "authorization_code", redirect_uri: REDIRECT_URI, code });
      await saveTokens(j);
      // Supabase 기본 도메인은 HTML을 보여주지 않아서 사이트로 돌려보냄
      return Response.redirect(`${SITE_URL}/?kakao=connected`, 302);
    }

    // 이하 내부 호출 전용
    if (!SECRET || req.headers.get("x-webhook-secret") !== SECRET) return json({ error: "unauthorized" }, 401);

    if (req.method === "POST" && path === "/refresh") {
      await refreshKakao();
      return json({ ok: true });
    }
    if (req.method === "POST" && path === "/") {
      const payload = await req.json();
      const r: Inquiry = payload.record ?? payload;
      const results = await Promise.allSettled([sendEmail(r), sendKakao(r)]);
      const out = results.map((x) => (x.status === "fulfilled" ? x.value : "error: " + (x.reason?.message ?? x.reason)));
      console.log(out);
      return json({ ok: true, results: out });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
