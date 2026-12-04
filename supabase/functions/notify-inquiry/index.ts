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
type Brief = { summary: string; work: string; checks: string; reply: string };

// ---------- GPT 정리 (OPENAI_API_KEY가 있을 때만) ----------
const OPENAI_API_KEY = env("OPENAI_API_KEY");
const OPENAI_MODEL = env("OPENAI_MODEL") || "gpt-4.1-mini";
async function aiBrief(r: Inquiry): Promise<Brief | null> {
  if (!OPENAI_API_KEY) return null;
  try {
    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OPENAI_MODEL,
        max_output_tokens: 700,
        instructions:
          "너는 충북혁신도시(진천·음성)에서 집수리·시공을 하는 1인 사업자 '고니(THE GON STUDIO)'의 비서야. 고객 문의를 읽고 한국어로 정리해. " +
          "summary: 문의 핵심 한 줄(40자 이내). work: 예상되는 작업(짧게). checks: 전화로 확인할 것/챙겨 갈 것(짧게). " +
          "reply: 고니가 고객에게 보낼 문자 답장 초안(따뜻하고 담백한 존댓말, 150자 이내, 가격 단정 금지, 사진 요청이나 방문 일정 제안).",
        input: `이름: ${r.name}\n지역: ${r.area ?? "-"}\n유형: ${r.category ?? "-"}\n내용: ${r.message}`,
        text: {
          format: {
            type: "json_schema",
            name: "brief",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              properties: { summary: { type: "string" }, work: { type: "string" }, checks: { type: "string" }, reply: { type: "string" } },
              required: ["summary", "work", "checks", "reply"],
            },
          },
        },
      }),
    });
    const j = await res.json();
    if (!res.ok) { console.error("openai", res.status, JSON.stringify(j)); return null; }
    const txt = (j.output || []).filter((o: any) => o.type === "message").flatMap((o: any) => o.content || []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("");
    return JSON.parse(txt) as Brief;
  } catch (e) {
    console.error("aiBrief", e);
    return null;
  }
}

// ---------- 이메일 ----------
async function sendEmail(r: Inquiry, b: Brief | null) {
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
        ${b ? `<div style="margin-top:20px;padding:16px;border:1px solid #e2591f33;border-radius:12px">
          <div style="font-weight:700;color:#e2591f;margin-bottom:8px">GPT 정리</div>
          <p style="margin:4px 0"><b>요약</b> ${esc(b.summary)}</p>
          <p style="margin:4px 0"><b>예상 작업</b> ${esc(b.work)}</p>
          <p style="margin:4px 0"><b>확인할 것</b> ${esc(b.checks)}</p>
          <p style="margin:12px 0 4px"><b>답장 초안</b></p>
          <div style="padding:12px;background:#f7f7f7;border-radius:8px;white-space:pre-wrap">${esc(b.reply)}</div>
          <p style="margin:8px 0 0;font-size:12px;color:#888">AI가 쓴 초안이에요. 보내기 전에 한 번 확인해 주세요.</p>
        </div>` : ""}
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
async function kakaoMemo(token: string, text: string, button = "사이트 열기") {
  if (text.length > 198) text = text.slice(0, 195) + "...";
  const template = { object_type: "text", text, link: { web_url: SITE_URL, mobile_web_url: SITE_URL }, button_title: button };
  const res = await fetch("https://kapi.kakao.com/v2/api/talk/memo/default/send", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: new URLSearchParams({ template_object: JSON.stringify(template) }),
  });
  return res.ok ? "200" : `${res.status} ${await res.text()}`;
}
async function sendKakao(r: Inquiry, b: Brief | null) {
  if (!KAKAO_REST_KEY) return "kakao: not configured";
  const token = await validAccessToken();
  if (!token) return "kakao: not connected";
  const head = `[새 수리 문의]\n${r.name} / ${r.phone}\n${r.area ? r.area + " / " : ""}${r.category ?? ""}`;
  const first = b ? `${head}\n\n📌 ${b.summary}\n\n${r.message}` : `${head}\n\n${r.message}`;
  const out = [await kakaoMemo(token, first)];
  if (b) out.push(await kakaoMemo(token, `[GPT 답장 초안] ${r.name}님께\n\n${b.reply}`, "문의 확인"));
  return `kakao: ${out.join(", ")}`;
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
      const brief = await aiBrief(r);
      const results = await Promise.allSettled([sendEmail(r, brief), sendKakao(r, brief)]);
      const out = results.map((x) => (x.status === "fulfilled" ? x.value : "error: " + (x.reason?.message ?? x.reason)));
      console.log(out);
      return json({ ok: true, ai: !!brief, results: out });
    }
    return json({ error: "not found" }, 404);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
