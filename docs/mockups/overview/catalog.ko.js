// Text the overview pictures show that lazuli's catalogs do not hold, Korean. Every UI string of lazuli itself comes
// from mods/lazuli/core/catalog/ (i18n.js reads it); here are only the made-up scenario's words (tab titles the
// agents chose, the coding agent's conversation) and Herdr's own tab bar, which Herdr draws in English in every
// language. build.py checks that catalog.en.js has the same keys.

export default {
  "overview.herdr.files": "Files",
  "overview.herdr.changes": "Changes",

  "overview.tab.outbox": "아웃박스 백오프",
  "overview.tab.retryTests": "재시도 정책 테스트",
  "overview.tab.rateLimit": "레이트 리미터 리뷰",
  "overview.tab.searchIndex": "검색 색인 튜닝",
  "overview.tab.changelog": "변경 기록 초안",
  "overview.tab.backfill": "3월 이벤트 백필",

  "overview.term.prompt": "재연결 직후 아웃박스가 쌓인 쓰기를 한꺼번에 재시도해서 서버에 부하가 몰립니다. 지터를 넣은 백오프를 추가하고, 동기화 배지에 대기 중인 쓰기 수도 보여 주세요.",
  "overview.term.earlier": "동기화 URL은 이제 SYNC_URL에서 읽고, .env.example에 설명과 함께 적어 두었습니다.",
  "overview.term.intro": "지금 아웃박스가 어떻게 비워지는지부터 확인하겠습니다.",
  "overview.term.finding": "drain()이 재시도마다 500 ms를 고정으로 기다려서, 재연결되면 쌓여 있던 쓰기 40개가 한꺼번에 나갑니다. 지연 계산을 backoff.rs로 옮기고 full jitter를 넣어 최대 30초로 제한하겠습니다.",
  "overview.term.todo.backoff": "아웃박스 재시도에 지터 백오프 넣기",
  "overview.term.todo.tests": "백오프 테스트 추가",
  "overview.term.todo.badge": "SyncBadge에 대기 수 표시",
  "overview.term.spinner": "배지에 대기 수 연결 중…",
};
