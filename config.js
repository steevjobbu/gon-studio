// Supabase 공개(publishable) 키는 브라우저에 노출돼도 되는 키입니다.
// 데이터 보호는 supabase.sql의 권한 설정(방문자는 문의 '추가'만 가능)으로 합니다.
window.GON_CONFIG = {
  SUPABASE_URL: "https://znprpfvzdgwyebiuzlug.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_RADOzl8w-RGGXTkjXEQqAQ_TAeSP3Hd",
  // 블로그 주소가 생기면 여기에 넣으면 페이지에 자동으로 표시됩니다. 예: "https://blog.naver.com/아이디"
  BLOG_URL: "https://blog.naver.com/surinam3721",
  // AI 상담 챗봇 (Supabase Edge Function). 비워 두면 챗봇 버튼이 숨겨집니다.
  CHAT_URL: ""
};
