# lazuli

[English](README.md)

코딩 에이전트와 함께 일하기 위한 [Herdr 앱](https://herdr.dev) 레이아웃입니다. 에이전트와 그 풀 리퀘스트를 한 보드에
모아 보여 주고, 나를 기다리는 순서로 에이전트와 그 작업 목록을 보여 주는 사이드바, 머신 상태, 에이전트 비용과 구독
한도(이 Mac의 파일에서만 읽습니다), GitHub 인박스, 할 일 목록, 예약 루틴, 줄마다 댓글을 달아 에이전트에게 보내는 리뷰
패널, Markdown·HTML·PDF·그림을 미리 보는 파일 탭, 그리고 내가 고른 폴더에서
[Hermes Agent](https://hermes-agent.nousresearch.com)와 대화하는 비서 화면을 갖췄습니다. 이 모두를 손으로 쓴 모드 하나,
`lazuli`가 그립니다. Herdr, Node.js, GitHub CLI 말고는 필요한 것이 없고, 비서에는 Hermes Agent가 더 필요합니다.

![lazuli](docs/mockups/overview/shots/overview-ko-dark.png)

*Lapis 다크 테마로 그린 레이아웃 목업: 스페이스(색상·아이콘 마크)·탭·에이전트가 있는 사이드바, 활성 탭이 시트에 붙은 탭
줄과 벨, 헤더(프로그램, `~/폴더 · 브랜치`) 아래 에이전트 패널과 종류 아이콘이 붙은 Files 패널을 담은 시트, 액티비티 레일,
상태 표시줄. 내용은 지어낸 것이고, 모드의 문구와 아이콘 규칙으로 `docs/mockups/overview/build.py`가 그립니다. 레이아웃
선택기의 미리보기는 `layouts/lazuli.svg`입니다.*

lazuli는 [cockpit](https://github.com/quaresc/cockpit)에서 생성한 포크였던 `lstack-herdr`를 대신합니다. 그 레이아웃이
하던 일은 그대로 하되 cockpit에 기대지 않습니다. cockpit의 Runbook, Documents, Meetings, Monitor, Mail은 들어 있지
않습니다. 처음 한 번 실행되는 마이그레이션이 할 일 목록, 루틴, 사이드바 고정 항목, 대기 중인 프롬프트를 옮겨 옵니다
([lstack-herdr과 cockpit에서 옮겨 오기](#lstack-herdr과-cockpit에서-옮겨-오기)).

## 기능

**가운데 화면** (⌥⌘0~⌥⌘5)

- **Home.** 지금 손봐야 할 일을 맨 위에 두고, 에이전트를 단계별 보드(내 차례, 작업 중, 준비됨, 완료)에 풀 리퀘스트와
  CI 상태와 함께 보여 줍니다. Inbox·To-do·Routines 요약, 이번 주 사용 금액, 최근 GitHub 이벤트, 세션 복원이 대기 중이거나
  실패한 터미널도 여기 나옵니다. 기다리는 에이전트에게는 카드에서 바로 답할 수 있습니다(답장, 번호 선택, 미루기).
- **Inbox.** `gh`로 가져온 GitHub 소식입니다. 나에게 온 리뷰 요청(내 것 먼저, 그다음 내 팀, 봇은 따로), 내 풀 리퀘스트의
  CI 실패, 열려 있는 내 풀 리퀘스트, 최근 30일 동안 병합한 것이 나뉘어 나옵니다. 항목을 고르면 실패한 잡과 실패한 테스트,
  로그 끝부분, 해결되지 않은 리뷰 스레드, 바뀐 파일을 보여 줍니다. GitHub에서 열기, 병합, 실패한 잡 다시 실행, AI 계획,
  "새 에이전트로 시작", 에이전트에게 보내기를 할 수 있습니다.
- **To-do.** 추가, 수정, 체크, 순서 바꾸기, 삭제, 되돌리기를 모두 키보드로 합니다. 항목 안의 URL, `owner/repo#12`,
  `#12`는 눌러서 엽니다. 목록은 평범한 Markdown 파일 `data/lazuli/todo.md`입니다.
- **Routines.** 헤드리스 에이전트에게 줄 프롬프트나 셸 스크립트를 일정(`every 30m`, `daily 09:00`,
  `weekdays 9:00,17:30`, cron)이나 GitHub 이벤트(`on review`, `on ci-failed` 등)에 맞춰, 또는 손으로 실행합니다. 루틴마다
  다음·지난 실행, 출력, 비용, 기록이 보이고, 자기만의 git worktree에서 돌릴 수도 있습니다. 바로 실행, 중지, 일시 정지,
  수정, 삭제를 할 수 있습니다.
- **비서** (Assistant). 폴더 하나에서 Hermes Agent와 대화합니다. 왼쪽에는 Hermes 프로필별로 묶은 대화 목록, 가운데에는
  Markdown으로 흘러나오는 답, 카드로 보이는 도구 호출(파일 수정은 diff), 허가 카드, 중지, Enter로 진행 중인 답의 방향
  바꾸기, ⌥Enter나 ⌘Enter로 다음 메시지 대기열에 넣기가 있고, 오른쪽에는 폴더의 파일과 대화의 모델·컨텍스트·토큰·비용이
  나옵니다([비서](#비서)).
- **에이전트 사용량** (⌥⌘5). 에이전트에 든 비용과, 구독 한도에 얼마나 가까운지를 이 Mac의 파일에서 읽어 보여 줍니다.
  비용은 오늘이나 이번 주를 골라 달러와 토큰으로 보여 주고, 이번 주의 날짜별 막대와 누적 선, 도구별(OMP, Claude Code,
  Codex, agy)·모델별 합계가 이어집니다. 가격을 모르는 토큰은 따로 표시합니다. 한도는 도구마다 5시간·주간·월간 창을
  막대 하나로 그려 지금까지 쓴 양, 초기화까지의 예상, 균등 속도 표시를 보여 주고, 예측(이대로면 몇 %, 빠듯함, 몇 시에
  바닥남, 모두 사용함)과 초기화 시각을 말로 적습니다. 온라인으로 조회하지 않고 로그인을 요구하지도 않습니다
  ([실행하고 읽고 쓰는 것](#실행하고-읽고-쓰는-것)).

**사이드 패널** (⌘1~⌘4). 오른쪽 끝의 액티비티 레일은 가운데에 어떤 화면이 있든 늘 보입니다.

- **Review.** 포커스한 에이전트의 저장소를 diff로 봅니다. 범위는 커밋하지 않은 변경, 기준 브랜치와 비교한 이 브랜치,
  그리고 풀 리퀘스트 중에서 고릅니다. 줄마다 댓글을 달아 메시지 하나로 에이전트에게 보내거나, 변경을 단계별로 풀어 주는
  AI 워크스루를 읽습니다.
- **Files.** 포커스한 패널의 폴더를 git 표시와 함께 트리로 보여 주고, 줄마다 종류 아이콘을 붙입니다. 파일은 이름이나
  확장자로(모르면 빈 문서 모양), 폴더는 안에 든 것(저장소, Java·Node·Rust·Go·Python·Swift 등의 프로젝트)이나 잘 알려진
  이름(`src`, `tests`, `docs` 등)으로 정합니다. 새 파일, 새 폴더, 이름 바꾸기, 확인을 거치는 삭제가 있고, 줄을 끌어
  폴더에 놓으면 그 폴더로 옮깁니다(이미 있는 것을 덮어쓰지 않음). Finder나 다른 앱에서 끌어 온 파일과 폴더는 놓은
  폴더로 복사합니다(파일 줄에 놓으면 그 파일의 폴더, 루트 줄이나 줄 아래 빈 곳에 놓으면 맨 위). 원본은 그대로 남고
  이미 있는 것을 덮어쓰지 않습니다. 파일을 누르면 가운데 탭으로 열립니다.
- **Changes.** Herdr에 들어 있는 `changes` 모드입니다.
- **호출 트리.** 누가 누구를 시작했는지 실시간으로 보여 줍니다. OMP 세션마다 그 아래에 작업 하위 에이전트가, 터미널 아래에는
  그 터미널이 연 `hc` 자식 터미널이 붙습니다. 행을 열면 작업, 공유 컨텍스트, 결과가 나오고, "기록 열기"로 하위 에이전트의
  대화 기록을 읽기 전용으로 따라갑니다. 실행 보기는 한 번의 실행을 카드로 보여 주고, 따로 창을 띄워 볼 수도 있습니다.

**다른 모드가 더하는 사이드 패널 탭.** 다른 모드도 사이드 패널에 자기 탭을 더할 수 있습니다. 그 모드의 설치 프로그램이
설치된 `layouts/lazuli.json`의 `panel-body` 스택에 `props.panel = {icon, label, key}`를 단 블록을 넣으면 됩니다
(`icon`은 lazuli 아이콘 이름, `label`은 문자열이나 `{"en": …, "ko": …}`, `key`는 함께 보여 줄 단축키이며 생략할 수
있습니다). 블록 id(영문 소문자·숫자·`-`, 영문자로 시작, lazuli 자체 탭과 겹치지 않는 이름)로 탭을 가리킵니다. 레일은 이
탭을 lazuli 탭들 뒤에 보여 주고, 팔레트에도 나오며, `lazuli.panel:<id>`로 열고 닫고, 스페이스마다 다른 탭처럼
기억합니다. 단축키 자체는 `keys.json`의 `layout:lazuli` 섹션에 키로 넣습니다. lazuli 설치 스크립트는 lazuli를 업데이트할
때 이런 블록과, 다른 모드가 그 섹션에 넣은 키를 그대로 둡니다. 규칙은 [docs/CONTRACTS.md](docs/CONTRACTS.md)의
"Panel extensions"에 있습니다.

[lazuli-office](#크레딧)(별도 저장소 herdr-lazuli-office)가 이런 모드입니다. 에이전트들을 픽셀 사무실로 그리는 사이드
패널 탭(⌘6)을 더합니다. lazuli는 에이전트마다의 컨텍스트 사용량과 구독 한도를 Herdr 공유 상태의 `lazuli.vitals`,
`lazuli.limits`로 넘겨 주고, 사무실이 패널에 붙인 역할을 그 패널 머리에 배지로 보여 줍니다. 사무실이 없어도 lazuli는
그대로입니다.

**파일 탭.** 파일은 가운데의 Herdr 탭으로 열립니다. 한 번 누르면 스페이스마다 하나뿐인 미리보기 탭(탭 줄에서는 눈 모양,
Herdr 탭 이름은 `◦`로 시작)으로 열리고, 다음 파일도 그 탭을 다시 씁니다. 두 번 누르거나 처음 수정하면 탭이 고정됩니다.
이미 열린 파일은 그 탭으로 포커스가 옮겨 갑니다. 저장하지 않은 수정이 있으면 탭 줄에는 고리가, 다른 곳에는 이름 앞에
`●`가 붙습니다. ⌘⇧V로 모드를 바꾸고, ⌘⇧O로 퍼지 검색해 파일을 엽니다.

| 파일 | 처음 모드 | 모드 |
|---|---|---|
| `.md`, `.markdown` | Split | Edit, Split, Preview |
| `.html`, `.htm` | Preview | Edit, Split, Preview |
| `.svg` | Split | Edit, Split, Preview |
| `.pdf` | Preview | Preview |
| PNG, JPEG, GIF, WebP | Preview(확대·축소 가능) | Preview |
| 그 밖의 텍스트 | Edit | Edit |
| 바이너리 | 정보 카드: 크기, 종류, "기본 앱으로 열기" | 없음 |

- Edit는 구문 강조가 되는 Herdr 기본 편집기이고, ⌘S로 저장합니다. 읽은 뒤 디스크에서 파일이 바뀌었다면 다시 불러올지
  덮어쓸지 묻습니다. 저장하지 않은 수정이 없으면, 에이전트가 파일을 고쳤을 때처럼 알아서 다시 불러옵니다.
- 저장하지 않은 수정은 1초마다 초안으로 남습니다. 파일을 다시 열면 복원할지 버릴지 고를 수 있습니다.
- Markdown 미리보기는 네이티브로 그리며 입력을 바로 따라갑니다. 제목, 할 일 항목이 있는 목록, 표, 인용, 구문 강조된 코드
  블록, 로컬 그림, 링크를 그립니다. "Chrome으로 보기"를 누르면 저장된 파일을 mermaid 다이어그램과 수식까지 그린 웹 페이지로
  엽니다.
- HTML 미리보기는 편집기 옆 터미널 패널에 그려지는 헤드리스 Chrome의 실제 페이지입니다. 누르고, 스크롤하고, 입력할 수
  있습니다. 저장된 파일을 보여 주고, 저장할 때마다 스크롤 위치를 지킨 채 다시 불러옵니다. 다른 사이트로 가는 링크는
  기본 브라우저에서 열립니다.
- PDF: 이어지는 스크롤, 단계별 확대(폭 맞춤, 50~200%), 페이지 이동, 목차, 결과를 강조하는 검색, 링크, "이 페이지 텍스트 복사".

**창 전체**

- **탭 줄과 시트.** 작업 화면은 모서리가 둥근 한 장의 시트이고, 활성 탭은 그 시트와 이어져 있습니다. 배경을 직접 칠하는
  전체 화면 프로그램(btop, Vim)을 띄우면 탭, 창 머리, 시트가 같은 색이 되고, 머리 글자는 검정이나 흰색으로 바뀝니다. 창
  머리에는 프로그램, 이어서 폴더와 브랜치가 나옵니다. 탭은 끌어서 순서를 바꾸고(끄는 동안 다른 탭들이 자리를 비켜 줍니다),
  두 번 눌러 이름을 바꾸고, 휠로 하나씩 넘깁니다. 스페이스마다 마지막에 열어 둔 사이드 패널이 다시 열립니다.
- **스페이스 색상과 아이콘.** 스페이스마다 그 색의 타일이 붙고, 타일에는 고른 아이콘, 없으면 이름 앞의 이모지, 그것도
  없으면 첫 글자가 들어갑니다. 스페이스 우클릭 › "색상과 아이콘…" 또는 팔레트 명령 "스페이스: 색상과 아이콘"에서 여섯
  가지 색과 아이콘 36개 중에 고릅니다. 색은 Herdr 자체의 것을 쓰므로 Herdr 기본 레이아웃에서도 같은 색이 보입니다.
- **에이전트 목록.** 사이드바 머리에서 스페이스(지금까지의 트리)와 에이전트를 오갈 수 있습니다. 에이전트 보기는 응답
  필요(가장 오래 기다린 것부터), 완료, 작업 중, 대기의 네 구역으로 나눈 목록이고, 에이전트마다 스페이스가 붙습니다. 바뀐
  뒤로 아직 보지 않은 에이전트는 진하게 그리고, 미뤄 둔 에이전트는 대기에서 기다립니다. 팔레트 명령 "에이전트: 정렬
  바꾸기"로도 바꾸며, ⌘J는 화면에 보이는 순서를 따릅니다.
- **작업과 컨텍스트.** 두 보기 모두 에이전트 행에 컨텍스트 사용량(statusline이 단 `agent.context` 라벨, 없으면 세션
  파일에서 계산합니다. 80%부터 경고 색, 95%부터 오류 색)과 작업 목록(OMP의 todo 도구, Claude Code의 TodoWrite나 Tasks,
  Codex의 plan)을 보여 줍니다. 앞에 있는 에이전트와 응답이 필요한 에이전트는 지금 단계 앞뒤를, 작업 중인 에이전트는 지금
  단계 하나를, 나머지는 펼칠 수 있는 완료/전체 개수를 보여 줍니다.
- **머신 상태.** 사이드바의 머신마다 CPU, GPU, 메모리, 디스크를 작은 막대와 함께 보여 주고, 전력과 온도는 머신 이름 옆에
  붙습니다(macOS에서는 [macmon](https://github.com/vladkens/macmon)이 있을 때). 누르면 자세한 카드가 열립니다. 창과
  사이드바가 보일 때 10·30·60초마다 읽습니다. 창이 활성이 아니면 1분에 한 번까지만, 창이 숨어 있으면 읽지 않습니다. 다른
  머신은 설정에서 켰을 때만 읽습니다.
- **상태 표시줄과 Home의 사용량.** 상태 표시줄에는 가장 급한 구독 한도(도구, 창, 예측 색의 퍼센트)가 나오고, Home의
  사용량에는 agy와 도구마다 가장 급한 한도 막대가 더해집니다. 둘 다 누르면 에이전트 사용량 화면이 열립니다.
- **세션 복원.** Herdr가 터미널에 새 셸을 줄 때(재부팅, 로그아웃, 크래시) 그 터미널에서 돌던 Claude Code, Codex, OMP
  세션을 되살립니다. lazuli가 처음 실행할 때의 플래그 그대로 도구의 재개 명령을 입력합니다. 복원이 대기 중이거나 실패한
  터미널은 Home에 나오고, ⌥⌘R로 다시 시도합니다.
- **팔레트** (⇧⌘P). lazuli와 Herdr의 명령과 단축키, 레이아웃, 언어, 스페이스, 탭, 에이전트, 풀 리퀘스트, 할 일, 루틴,
  비서의 대화, OMP·Claude Code·Codex의 지난 세션(Enter는 새 탭에서 재개, ⌘Enter는 포크), lazuli 설정을 찾습니다.
- **프롬프트 대기열** (⌥⌘Q). 에이전트가 일하는 동안 후속 지시를 적어 두었다가 하나씩, 또는 번호를 붙인 프롬프트 하나로
  모두 보냅니다. 오른쪽 가장자리의 서랍에 앞에 있는 에이전트의 대기열이 보입니다.
- **요약** (⌘R). 모든 에이전트를 단계별로 보여 주며, 무엇을 했는지 AI가 요약하고, 기다리는 질문에 그 자리에서 답하고,
  미루기·새 탭으로 포크하기를 할 수 있습니다. Time 탭에는 이번 주 티켓별 에이전트 작업 시간이 나옵니다.
- **이동.** ⌘J는 나를 기다리는 다음 에이전트, ⇧⌘J는 막힌 다음 에이전트, ⇧⌘U는 끝난 다음 에이전트로 갑니다. ⌘G와 ⌘L은
  포커스한 에이전트의 풀 리퀘스트와 티켓을 엽니다.
- **알림.** 에이전트가 막히거나 끝났을 때, 루틴이 끝났을 때, GitHub 이벤트가 생겼을 때, 비서가 허가를 구하거나 답을
  마쳤을 때 알립니다. Herdr가 앞에 있으면 창 안에 띄우고, 뒤에 있으면 `terminal-notifier`로 macOS 알림을 보냅니다.
  에이전트에 관한 알림을 누르면 그 에이전트로 포커스가 가고, 비서 대화에 관한 알림을 누르면 그 대화가 열립니다.
  `terminal-notifier`가 없으면 창 안 토스트와 Dock 배지로 대신합니다.
- **한국어와 영어.** 처음에는 macOS 언어를 따릅니다(한국어면 한국어, 그 밖에는 영어). lazuli 설정이나 팔레트의 "언어"
  명령으로 바꾸면 바로 적용되고, AI가 쓰는 요약과 워크스루도 같은 언어를 씁니다.

## 필요한 것

| | |
|---|---|
| macOS | macOS 27, Apple 실리콘에서 만들고 써 왔습니다 |
| [Herdr 앱](https://herdr.dev) | 0.1.19 이상(0.1.20으로 만들었습니다. 시트 모서리 자르기, 프로그램 색을 따르는 창 머리, 테두리 없는 Changes 패널이 이 버전부터 됩니다)과 함께 들어 있는 `changes`, `new-menu` 모드. 설치 단계에서는 `PATH`에 `herdr-app`이 있어야 합니다 |
| [Node.js](https://nodejs.org) | `PATH`의 `node`, 22 이상(HTML 뷰어가 Node 내장 WebSocket을 씁니다). 26.13으로 만들었습니다 |
| [GitHub CLI](https://cli.github.com) | `gh auth login`으로 로그인한 `gh`: Inbox, 풀 리퀘스트, CI, Review의 PR 범위 |
| 에이전트 CLI | AI 기능(요약, 워크스루, AI 계획, 에이전트 루틴)용. 기본은 [OMP](https://omp.sh)(`omp`)이고, 설정에서 Claude Code(`claude`)나 Codex(`codex`)로 바꿀 수 있습니다 |

선택:

| | 없으면 |
|---|---|
| Google Chrome, Chromium, Microsoft Edge, Brave(이 순서로 찾습니다) | HTML 탭은 CSS와 스크립트 없이 그린 화면과 "브라우저로 열기"만 보여 줍니다 |
| Xcode 명령줄 도구(`xcode-select --install`), `swiftc`용 | PDF 렌더러를 빌드하지 못합니다. 그러면 Poppler의 `pdftocairo`(`brew install poppler`)로 그리는데 검색·링크·목차가 없고, Poppler도 없으면 "미리보기 앱으로 열기"만 남습니다 |
| [`terminal-notifier`](https://github.com/julienXX/terminal-notifier)(`brew install terminal-notifier`) | macOS 알림 대신 창 안 토스트와 Dock 배지를 씁니다 |
| `zstd`(`brew install zstd`) | 압축된 Codex 대화 기록(`.jsonl.zst`)을 사용 금액, 지난 세션, 작업 목록, 컨텍스트 사용량, 한도에서 건너뜁니다 |
| [`macmon`](https://github.com/vladkens/macmon)(`brew install macmon`) | Mac의 머신 상태에 온도와 전력이 나오지 않습니다 |
| OMP 확장 `lazuli-tree.ts`(설치 4단계) | 호출 트리가 OMP 자체 파일로 세션을 찾고, 상태에 추정 표시를 붙입니다 |
| [Hermes Agent](https://hermes-agent.nousresearch.com)(`hermes`), 0.17.0으로 테스트 | 비서 화면은 설치 방법만 보여 줍니다 |

## 설치

아래 경로는 Herdr 앱 홈이 `~/.config/herdr-app`이라고 가정합니다(아니면 `HERDR_APP_HOME`). 이름은 바꿀 수 없습니다.
모드는 반드시 `mods/lazuli`에 있어야 합니다. 설치하기 전에 Herdr 앱을 한 번 실행해서, 설치 스크립트가 합칠 `keys.json`을
Herdr가 기본 단축키와 함께 먼저 쓰게 하세요. `keys.json`이 없으면 설치 스크립트는 단축키를 더하지 않고 그렇다고 알려
줍니다. 나머지는 모두 설치되며, Herdr를 한 번 실행한 뒤 다시 실행하면 단축키가 더해집니다.

1. 파일을 받습니다.

   ```sh
   git clone https://github.com/Lapis0875/herdr-lazuli.git
   cd herdr-lazuli
   ```

2. 설치 스크립트가 무엇을 바꿀지 봅니다. 아무것도 쓰지 않습니다.

   ```sh
   node scripts/install.mjs --dry-run
   ```

3. 설치합니다.

   ```sh
   node scripts/install.mjs
   ```

   모드, 레이아웃, 레이아웃 그림, 테마 두 개를 복사하고, 단축키를 합치고, 바꾸는 것의 백업을 남긴 뒤
   `herdr-app check ~/.config/herdr-app/mods/lazuli`를 실행합니다([설치 스크립트가 하는 일](#설치-스크립트가-하는-일)).

4. 선택: OMP에서 호출 트리를 실시간으로 보려면 확장을 링크하고, 예전 lstack-herdr 확장이 있다면 지웁니다.

   ```sh
   mkdir -p ~/.omp/agent/extensions
   rm -f ~/.omp/agent/extensions/lstack-herdr-tree.ts
   ln -s ~/.config/herdr-app/mods/lazuli/omp/lazuli-tree.ts ~/.omp/agent/extensions/
   ```

   그다음 omp를 다시 시작합니다.

5. 레이아웃을 바꿉니다.

   ```sh
   herdr-app do layout.switch '{"name":"lazuli"}'
   ```

   `ctrl-shift-l`을 누르면 다른 레이아웃으로 돌아갑니다.

처음 시작할 때 lazuli는 마이그레이션을 한 번 실행하고([lstack-herdr과 cockpit에서 옮겨 오기](#lstack-herdr과-cockpit에서-옮겨-오기)),
`swiftc`가 있으면 백그라운드에서 PDF 렌더러를 빌드합니다. macOS 알림을 쓰려면 lazuli 설정(사이드바 아래 → 설정)에서
"알림 허용"을 누르세요. macOS가 한 번 묻습니다.

### 설치 스크립트가 하는 일

`scripts/install.mjs`에는 Node.js와 `git`, 검사에 쓰는 `herdr-app`이 필요합니다.

- **원본.** 지금 체크아웃한 커밋(`HEAD`)의 파일을 `git archive`로 읽습니다. 커밋하지 않은 변경은 빠집니다.
  `--ref <git ref>`는 다른 커밋을 설치합니다. `--worktree`는 작업 트리를 그대로 설치합니다. 이때 커밋하지 않은 파일과
  추적하지 않는 파일은 들어가고, 무시하는 파일(`gpui-kit.d.ts`, `jsconfig.json`, `*.error`, `.DS_Store`)은 빠집니다.
- **모드와 파일.** 새 `mods/lazuli`는 앱 홈의 임시 폴더(`.lazuli-install-…`)에서 만든 뒤 이름 바꾸기로 바꿔 넣습니다.
  `layouts/lazuli.svg`와 테마 두 개는 복사합니다. 내용이 그대로인 파일은 건드리지 않습니다.
- **레이아웃.** `layouts/lazuli.json`은 이 저장소의 것에, 설치된 레이아웃에 다른 모드가 더한 것을 얹습니다. 이 저장소
  레이아웃에 없는 id 가운데, 다른 모드가 띄우거나 `props.panel`로 탭을 선언한 사이드 패널 탭(`panel-body` 스택의
  자식)([다른 모드가 더하는 사이드 패널 탭](#기능))과, 다른 모드가 띄우는 떠 있는 항목(루트 `floating` 목록)입니다.
  남긴 탭은 원래 바로 앞에 있던 탭 뒤에 둡니다. 그 밖에 lazuli 자신을 띄우는 노드는 이 저장소 레이아웃을 따릅니다.
  예전 lazuli에 있었고 이번 lazuli에는 없는 노드는 지우고, 지운 것을 출력합니다.
- **단축키.** `keys.json`에서는 `layout:lazuli` 섹션만 키 단위로 바뀝니다. lazuli의 키를 넣고, 내가 또는 다른 모드가 그
  섹션에 더한 키는 남기며, 다른 섹션은 그대로 둡니다. 동작이 바뀐 키는 모두 출력합니다. Herdr는 한 번 고친
  `keys.json`을 그때부터 사용자 파일로 다룹니다. 이후 Herdr 릴리스의 새 기본 단축키는 손으로 더해야 합니다. 앱 홈에
  `keys.json`이 없으면 만들지 않습니다. Herdr는 처음 시작할 때 기본 단축키를 담은 자기 `keys.json`을 쓰는데, 설치
  스크립트가 먼저 쓴 파일이 있으면 그것을 사용자 파일로 보고 기본 단축키를 넣지 않기 때문입니다.
- **백업.** 무엇이든 바꾸기 전에 이전 `mods/lazuli`와 설치 스크립트가 바꾸는 파일을 모두
  `~/.cache/herdr-lazuli/backups/<YYYYMMDD-HHMMSS>/`에 앱 홈에서의 경로 그대로 옮겨 둡니다. `mods/` 아래에는 두지
  않습니다(Herdr가 그곳의 것을 불러옵니다). `LAZULI_BACKUP_DIR`로 이 백업들을 둘 다른 폴더를 정할 수 있습니다. 설치
  스크립트는 백업을 지우지 않습니다.
- **검사.** 그다음 설치한 모드에 `herdr-app check`를 실행합니다. 실패하면 설치는 그대로 두고, 백업 폴더와 이전 파일을
  되돌리는 명령을 출력합니다.
- **거부.** 다음 경우에는 아무것도 쓰지 않고 멈춥니다: 앱 홈이 폴더가 아닐 때, 설치된 레이아웃이나 `keys.json`이
  올바른 JSON이 아닐 때, 설치된 `mods/lazuli`, 레이아웃, 레이아웃 그림, 테마, `keys.json` 중
  하나가 심볼릭 링크일 때(먼저 다른 곳으로 옮기세요), 앞선 실행이 중간에 끊겨 앱 홈에 `.lazuli-install-…` 폴더가 남아
  있을 때(필요한 것을 되돌린 뒤 그 폴더를 지우세요).

| 옵션 | 하는 일 |
|---|---|
| `--ref <git ref>` | `HEAD` 대신 그 커밋을 설치 |
| `--worktree` | 커밋하지 않은 파일과 추적하지 않는 파일까지 작업 트리를 설치 |
| `--app <dir>` | 다른 Herdr 앱 홈에 설치(기본은 `HERDR_APP_HOME`, 없으면 `~/.config/herdr-app`) |
| `--dry-run` | 바뀔 것을 출력만 하고 아무것도 쓰지 않음 |
| `--no-check` | `herdr-app check`를 건너뜀 |

종료 코드: 0 완료(또는 시험 실행), 1 거부되었거나 중간에 멈춤, 2 잘못된 인자, 3 설치는 했지만 `herdr-app check` 실패.

### 설치 스크립트 없이

손으로 하면 백업 폴더가 없고, 레이아웃은 복사하면 통째로 바뀝니다. 설치된 `layouts/lazuli.json`에 다른 모드가 더한
것(그 모드의 사이드 패널 탭, herdr-relay의 떠 있는 항목)은 다시 넣어야 합니다.

1. 덮어쓸 것이 없는지 확인합니다.

   ```sh
   APP=~/.config/herdr-app
   for p in mods/lazuli layouts/lazuli.json layouts/lazuli.svg themes/lazuli-light.json themes/lazuli-dark.json; do
     [ -e "$APP/$p" ] && echo "already there: $APP/$p"
   done
   ```

   무언가 출력되면 멈추세요. 이미 다른 사본이 설치되어 있습니다.

2. 모드, 레이아웃, 테마 두 개를 복사합니다.

   ```sh
   mkdir -p "$APP/themes"
   cp -R mods/lazuli "$APP/mods/"
   cp layouts/lazuli.json layouts/lazuli.svg "$APP/layouts/"
   cp themes/lazuli-light.json themes/lazuli-dark.json "$APP/themes/"
   ```

3. 이 저장소의 `keys.json`(섹션 하나, `layout:lazuli`)을 내 파일에 합칩니다. `jq`로 하면서 백업을 남기려면 다음과
   같이 합니다. `*`는 섹션을 키 단위로 합치므로 내가 그 섹션에 더한 키는 남습니다.

   ```sh
   cp "$APP/keys.json" "$APP/keys.json.before-lazuli"
   jq -s '.[0] * .[1]' "$APP/keys.json.before-lazuli" keys.json > "$APP/keys.json"
   ```

4. `herdr-app check ~/.config/herdr-app/mods/lazuli`로 모드를 검사하고, 위의 4·5단계로 이어 갑니다.

## 업데이트

```sh
cd herdr-lazuli
git pull
node scripts/install.mjs --dry-run   # 선택: 바뀔 것 미리 보기
node scripts/install.mjs
```

설치 스크립트는 모드와 복사하는 파일을 바꾸고, 다른 모드가 레이아웃과 `layout:lazuli` 단축키에 더한 것은
남깁니다([설치 스크립트가 하는 일](#설치-스크립트가-하는-일)). 동작이 바뀐 키와 만든 백업 폴더를 출력합니다. 되돌리려면
`--ref <commit>`으로 예전 커밋을 설치하거나, 백업의 `mods/lazuli`와 파일을 앱 홈으로 다시 옮깁니다. 백업은 지울 때까지
`~/.cache/herdr-lazuli/backups`에 남습니다.

설치 스크립트 없이 하려면 설치된 `mods/lazuli`를 `mods/` 밖으로 옮긴 뒤
[설치 스크립트 없이](#설치-스크립트-없이)의 2~4단계를 다시 합니다. `layouts/lazuli.json`을 다시 복사하면 설치된
레이아웃에 다른 모드가 더한 것이 빠지므로, 그 부분을 다시 넣으세요.

## lstack-herdr과 cockpit에서 옮겨 오기

lazuli는 처음 시작할 때 cockpit과 lstack-herdr에서 쓸 수 있는 것을 복사합니다. 한 번만 실행됩니다. 모든 단계가 끝나면
Herdr 앱 홈의 `data/lazuli/migrated.json`을 쓰고, 옮긴 개수를 토스트 하나로 알려 줍니다. 실패한 단계가 있으면 표시 파일을
쓰지 않고 다음 시작 때 다시 실행합니다. 어느 단계든 여러 번 실행해도 안전합니다.

1. **할 일:** `~/.config/cockpit/todo.md`를 `data/lazuli/todo.md`로 복사합니다. lazuli 목록에 이미 무언가 있으면
   복사하지 않습니다.
2. **루틴:** `~/.config/cockpit/routines/*.md`(점으로 시작하는 파일 제외)를 `data/lazuli/routines/`로 복사합니다.
   lazuli에 이미 있는 루틴은 그대로 둡니다.
3. **사이드바 고정 항목:** `~/.config/cockpit/config.json`의 `.spaces` 중 Inbox, To-do, Routines 항목을 lazuli의 고정 앱으로
   가져옵니다. 이 파일에는 토큰이 들어 있어서 `.spaces` 값만 메모리로 읽고, 나머지는 남기지도 기록하지도 않습니다.
4. **프롬프트 대기열:** `~/.cache/cockpit/queue.json`에서 Herdr 앱 터미널의 대기열을 `data/lazuli/queue.json`으로
   복사합니다. lazuli 대기열에 이미 프롬프트가 있으면 복사하지 않습니다. 다른 프런트엔드의 대기열은 빠집니다.
5. **세션 복원 기록:** `lstack-herdr.resume` 라벨이 붙은 터미널을 모두 `lazuli.resume`으로 바꿉니다. 아직 불러오는 중인
   머신의 터미널은 준비되면 바꿉니다.
6. **캐시:** `~/.cache/lstack-herdr`를 지웁니다. 마이그레이션이 지우는 것은 이것뿐입니다.

복사한 파일은 cockpit 형식을 그대로 쓰므로 고치지 않아도 동작합니다. `~/.config/cockpit`과 `~/.cache/cockpit`은 바꾸거나
지우지 않으며, cockpit도 설치된 채로 남습니다.

cockpit 허브만 만들던 루틴 트리거(`on ticket`, `on assigned`, `on live`, `on release…`, `on alert`, `on error`)는
lazuli에서 쓸 수 없다고 표시됩니다. 셸 루틴의 환경 변수는 cockpit의 `COCKPIT_*`가 아니라 `LAZULI_ROUTINE`,
`LAZULI_ROUTINE_WHY`, `LAZULI_EVENT`, `LAZULI_EVENT_KEY`, `LAZULI_EVENT_KIND`입니다.

**lstack-herdr 지우기.** lazuli를 한 번 시작해서 마이그레이션이 끝난 뒤에 하세요.

```sh
APP=~/.config/herdr-app
rm -r "$APP/mods/lstack-herdr" "$APP/mods/lstack-herdr-cockpit" "$APP/layouts/lstack-herdr.json" "$APP/layouts/lstack-herdr.svg"
cp "$APP/keys.json" "$APP/keys.json.before-lstack-removal"
jq 'del(.["layout:lstack-herdr"])' "$APP/keys.json.before-lstack-removal" > "$APP/keys.json"
rm -f ~/.omp/agent/extensions/lstack-herdr-tree.ts
```

**cockpit 지우기**는 선택이며, lazuli가 대신 하지 않습니다. cockpit 0.38.5에는 Herdr 앱 쪽을 걷어 내는 명령이 있습니다.
`cockpit app uninstall`은 레이아웃, 모드, `cockpit.json`을 지우고 단축키는 남깁니다(`cockpit app` 도움말에 그렇게 나옵니다).
`keys.json`의 `layout:cockpit` 섹션은 손으로 지우세요. cockpit의 나머지(명령, 허브, 폴더)는
[cockpit README](https://github.com/quaresc/cockpit)를 따르세요.

## 단축키

`keys.json`의 `layout:lazuli` 섹션은 이 레이아웃이 보일 때만 적용됩니다. 사이드 패널 키는 그 탭이 이미 보이면 패널을
닫습니다.

| 키 | 동작 | 하는 일 |
|---|---|---|
| ⇧⌘P `cmd-shift-p` | `lazuli.palette` | 팔레트 |
| ⌥⌘0 `cmd-alt-0` | `lazuli.home` | Home, 또는 작업 화면으로 돌아가기 |
| ⌥⌘1 `cmd-alt-1` | `lazuli.go:inbox` | 가운데에 Inbox |
| ⌥⌘2 `cmd-alt-2` | `lazuli.go:todo` | 가운데에 To-do |
| ⌥⌘3 `cmd-alt-3` | `lazuli.go:routines` | 가운데에 Routines |
| ⌥⌘4 `cmd-alt-4` | `lazuli.go:assistant` | 가운데에 비서 |
| ⌥⌘5 `cmd-alt-5` | `lazuli.go:usage` | 가운데에 에이전트 사용량 |
| ⌥⌘A `cmd-alt-a` | `lazuli.agent-view` | 작업 화면을 패널 보기와 포커스한 에이전트 보기 사이에서 전환 |
| ⌥⌘B `cmd-alt-b` | `lazuli.panel` | 사이드 패널 보이기·숨기기 |
| ⌘1 `cmd-1` | `lazuli.panel:review` | 사이드 패널 Review 탭 |
| ⌘2 `cmd-2` | `lazuli.panel:files` | 사이드 패널 Files 탭 |
| ⌘3 `cmd-3` | `lazuli.panel:changes` | 사이드 패널 Changes 탭 |
| ⌘4 `cmd-4` | `lazuli.panel:tree` | 사이드 패널 호출 트리 탭 |
| ⇧⌘V `cmd-shift-v` | `lazuli.file-mode` | 포커스한 파일 탭의 다음 모드: Edit → Split → Preview |
| ⇧⌘O `cmd-shift-o` | `lazuli.quickopen` | 포커스한 폴더 아래에서 빠르게 열기 |
| ⌘J `cmd-j` | `lazuli.next-waiting` | 나를 기다리는 다음 에이전트, 없으면 끝난 다음 에이전트 |
| ⇧⌘J `cmd-shift-j` | `lazuli.next:blocked` | 나를 기다리는 다음 에이전트 |
| ⇧⌘U `cmd-shift-u` | `lazuli.next:done` | 끝난 다음 에이전트 |
| ⌥⌘Q `cmd-alt-q` | `lazuli.queue` | 앞에 있는 에이전트의 프롬프트 대기열 |
| ⌥⌘R `cmd-alt-r` | `lazuli.resume` | 대기 중이거나 실패한 세션 복원을 모두 다시 시도 |
| ⌘R `cmd-r` | `lazuli.recap` | 요약 |
| ⌘G `cmd-g` | `lazuli.pr` | 포커스한 에이전트의 풀 리퀘스트 열기 |
| ⌘L `cmd-l` | `lazuli.ticket` | 포커스한 에이전트의 티켓 열기: PR 본문의 첫 트래커 링크, 없으면 브랜치 이름의 `KEY-123` |

lazuli 레이아웃이 보이는 동안 ⌘1~⌘4는 Herdr의 탭 선택 키를 대신합니다. ⌘5~⌘9는 그대로 탭을 선택합니다. 팔레트 명령
"에이전트: 정렬 바꾸기"(`lazuli.agents.sort`)는 사이드바를 스페이스와 에이전트 보기 사이에서 바꾸며, 단축키는 없습니다.
비서나 에이전트 사용량이 없던 lazuli에서 업데이트한다면 그 화면들과 ⌥⌘4, ⌥⌘5를 위해 설치 스크립트를 다시 실행합니다
([업데이트](#업데이트)).

## 설정

lazuli 설정 화면(사이드바 아래 → 설정, 또는 팔레트)은 Herdr 앱 홈의 `data/lazuli/settings.json`에 씁니다. 바꾼 값은 바로
적용됩니다. 빠졌거나 잘못된 필드는 기본값을 쓰고, lazuli가 모르는 필드는 그대로 둡니다.

| 필드 | 기본값 | 뜻 |
|---|---|---|
| `language` | `"system"` | `"system"`, `"ko"`, `"en"`. `system`은 macOS 선호 언어의 첫 번째를 따릅니다 |
| `agent.command` | `["omp"]` | 요약, 워크스루, AI 계획, 에이전트 루틴에 쓰는 헤드리스 에이전트 명령이자, Inbox의 "새 에이전트로 시작"이 새 탭에서 여는 명령. 단어 안의 `{prompt}`가 프롬프트 자리입니다. 없으면 `omp`, `claude`, `codex`에 각자의 플래그를 붙입니다(`omp -p`, `claude -p … --output-format stream-json --verbose`, `codex exec --skip-git-repo-check`) |
| `agent.model` | 없음 | 모델을 받는 도구에 넘길 모델 |
| `notifications.system` | `true` | Herdr가 뒤에 있을 때 `terminal-notifier`로 보내는 macOS 알림 |
| `gh.org` | `[]` | 이 GitHub 조직의 풀 리퀘스트만 봅니다. 비우면 전부 |
| `gh.pollSec` | `120` | 창이 활성일 때 GitHub를 새로 읽는 간격(초, 30 이상). 뒤에 있을 때는 600초 |
| `routines.maxParallel` | `3` | 동시에 실행하는 루틴 수 |
| `pins` | `["inbox", "todo", "routines", "assistant"]` | 사이드바에 고정한 앱과 그 순서. `"usage"`(에이전트 사용량)도 고정할 수 있습니다. 비서가 생기기 전의 설정에는 `"assistant"`가 한 번 붙습니다 |
| `pdf.zoom` | `"fit"` | PDF를 열 때의 확대: `"fit"`, `50`, `75`, `100`, `125`, `150`, `200` |
| `editor` | `"code"` | "편집기에서 열기"에 쓰는 외부 편집기 명령(`code`, `cursor`, `zed` 등). 원격 폴더는 `--folder-uri vscode-remote://ssh-remote+<host><path>`로 엽니다 |
| `assistant.folder` | `null` | 비서가 일하는 이 Mac의 폴더. 정하지 않았으면 화면이 폴더를 고르라고 합니다. 폴더 선택 창이 `/private` 아래로 알려 주는 폴더(`/tmp/x`를 `/private/tmp/x`로)는 짧은 형태로 저장합니다 |
| `features.agentTasks` | `true` | 사이드바의 에이전트 아래 작업 목록. 사이드바가 보일 때 5초마다 읽습니다 |
| `features.machineStats` | `true` | 사이드바의 머신마다 보여 주는 머신 상태 |
| `stats.interval` | `10` | 머신 상태를 읽는 간격(초): `10`, `30`, `60` |
| `stats.remote` | `false` | 연결된 다른 머신(레이아웃이 준비된 곳)도 읽습니다. 그 머신에서 읽기 전용 상태 스크립트를 실행합니다. 끄면 이 Mac만 읽습니다 |
| `features.usage` | `true` | 에이전트 사용량: 화면의 비용과 한도, 상태 표시줄 칩, Home의 한도 막대(Home의 사용 금액은 그대로) |
| `usage.sources` | 모든 도구 `true` | `omp`, `claude`, `codex`, `agy`: 비용과 한도를 읽을 도구 |

## 비서

비서 화면(⌥⌘4, 또는 사이드바의 "비서")은 이 Mac의 폴더 하나에서 [Hermes Agent](https://hermes-agent.nousresearch.com)와
나누는 대화입니다. Hermes Agent **0.17.0**으로 테스트했습니다. 다른 버전에서는 바뀔 수 있는 Hermes의 일부를 읽습니다(아래).

1. Hermes를 설치하고 모델을 설정합니다:
   `curl -fsSL https://hermes-agent.nousresearch.com/install.sh | bash`, 그다음 `hermes setup`. `hermes`가 없으면 화면에도
   이 두 명령이 나오고, `hermes acp --check`가 실패하면 그 출력이 나옵니다.
2. 비서를 열고 폴더를 고릅니다. 나중에는 설정 화면의 비서 항목에서 바꿉니다. Hermes는 이 폴더에서 일하고, 목록에는 이
   폴더에서 나눈 대화만 나옵니다.

쓰는 법:

- **대화.** Hermes 프로필별로 묶입니다. `default`는 늘 맨 위에 있고, 다른 프로필은 이 폴더에 대화가 있을 때만 나오며,
  "Nod · Planned"는 맨 아래에 비활성으로 나옵니다. "+"는 그 프로필로 새 대화를 시작하고, 대화 행은 기록과 함께 열거나
  포크합니다. 고른 대화와 접은 묶음은 기억합니다.
- **입력창.** Enter는 보내기, ⇧Enter는 줄바꿈, `@`는 폴더의 파일 첨부(그림 제외), `/`는 Hermes 명령 목록입니다. Hermes가
  답하는 동안 Enter는 진행 중인 답의 방향을 바꾸고(Hermes의 `/steer`), ⌥Enter나 ⌘Enter는 답이 끝나면 보낼 칩으로 메시지를
  남깁니다. ⌘Enter가 있는 것은 한국어 입력기가 ⌥Enter를 가져가기 때문입니다. 한국어로 입력할 때 Enter는 조합 중인 글자까지
  포함해 전체를 보냅니다. 중지는 답을 끝내고 칩을 멈춰 둡니다.
- **허가.** Hermes가 무언가를 실행해도 되는지 물으면 카드에 한 번 허용, 항상 허용, 거부가 나오고, Hermes의 다른 선택지는
  더 보기에 있으며, Hermes가 기다리는 60초를 셉니다. 그 뒤의 답은 늦었다며 거부됩니다.
- **모델.** 대화 머리에 그 대화의 모델이 나오고, 그 대화에서만 바꿉니다. Hermes 자체의 기본 모델은 그대로입니다.
- **오른쪽 열.** 대화의 모델, 모드, 사용한 컨텍스트, 마지막 답의 토큰, Hermes가 기록한 합계와 비용이 나오고, 그 아래에
  폴더의 파일이 있습니다. 파일을 누르면 작업 화면에서 열리고, 첨부를 누르면 메시지에 붙습니다.
- **알림.** 비서가 앞에 없을 때 허가 요청, 끝난 답, 실패한 답을 알리고, 알림을 누르면 그 대화가 열립니다.
- **Hermes가 실패할 때.** Hermes는 답하지 못한 응답(제공자가 거부하는 모델, 만료된 로그인)을 메시지 없이 끝내고 이유를
  오류 출력에 씁니다. 그러면 대화에 Hermes의 오류 줄을 담은 실패 안내가 나오고(긴 내용은 모두 보기로 펼침), 그런 줄이
  없으면 Hermes가 답 없이 응답을 끝냈다고 알립니다. 자세한 내용은 브리지 로그
  `~/.cache/lazuli/assistant/<home8>/<profile>.log`에 있습니다.

동작 방식: 쓰는 Hermes 프로필마다 lazuli가 작은 브리지 `mods/lazuli/bin/acp-bridge.mjs`를 `hc run --bg`로 폴더에서
시작합니다. 브리지는 `hermes -p <profile> acp`를 실행하고, 127.0.0.1로 lazuli와 통신하며, discovery 파일의 토큰을 가진
클라이언트에만 답합니다. 파일은 `~/.cache/lazuli/assistant/<home8>/`에 있습니다(폴더 0700, `<profile>.json`과
`<profile>.log` 0600, `<home8>`은 Herdr 앱 홈을 가리킴). 로그에는 메서드 이름과 크기만 남고, 토큰이나 내가 쓴 내용은
남지 않습니다(프롬프트를 옮겨 적은 Hermes의 줄은 잘라 냅니다). 브리지는 다른 화면을 보거나 모드를 다시 불러와도 계속
돌고, 실행 중이거나 나를 기다리는 것 없이 30분이 지나거나 Herdr가 끝나면 종료합니다. 다시 불러올 때는 같은 `hermes`를
실행하는 브리지만 다시 쓰고, 진행 중이던 응답은 한 번, 온전히 보입니다. 끝난 브리지의 터미널은 lazuli가 1분마다 지웁니다.

## 실행하고 읽고 쓰는 것

아래 목록은 소스에서 뽑았습니다. `mods/lazuli/`의 모든 `exec`·`hc` 호출, 그 호출이 실행하는 `sh -c` 스크립트 안의
프로그램(`[`, `printf`, `command` 같은 셸 내장 명령은 뺐습니다), `mods/lazuli/bin/`의 Node 스크립트가 띄우는 자식
프로세스입니다. 다른 머신의 스페이스에서는 파일과 저장소를 읽는 명령(Files 패널 목록, 파일 읽기, 빠르게 열기, `git`,
Review의 `gh`, 세션 찾기)이 그 머신에서 실행됩니다.

**프로그램**

- `gh`: Inbox 쿼리(`gh api graphql`), 리뷰 스레드(`gh api graphql`), 실패한 잡의 단계
  (`gh api repos/<repo>/actions/jobs/<id>`), 허용된 병합 방식(`gh api repos/<repo>`), PR 파일
  (`gh pr view <n> --json files`), CI 로그(`gh run list` 다음 `gh run view <id> --log-failed`), Review의 PR 범위
  (`gh pr view --json …`, `gh pr diff --color never`). GitHub에 쓰는 것은 두 가지이고, 버튼을 눌렀을 때만 실행합니다.
  병합(`gh pr merge <n> -R <repo> --squash|--merge|--rebase`)과 실패한 잡 다시 실행(`gh run rerun <id> --failed`)입니다.
- `git` 읽기: `rev-parse`, `config --get remote.origin.url`, `remote -v`(에이전트·스페이스·할 일 링크의 브랜치와 저장소),
  `status --porcelain=v1`(Files 표시), `diff`, `ls-files`, `symbolic-ref`, `merge-base`, `rev-list --count`(Review),
  `ls-files`(빠르게 열기). 쓰기는 `worktree: true`인 루틴에서만 합니다. 실행 전에
  `git worktree add -q -b auto/<slug>-<id>`, 실행 뒤나 Routines에서 남은 worktree를 지울 때 `git worktree remove`(강제하지
  않음)와 `git branch -d`, 브랜치에 자기 커밋이 없으면 `-D`.
- `node`: `bin/scan.mjs`(호출 트리, 대화 기록, 사용 금액, 지난 세션, 에이전트의 작업 목록·컨텍스트 사용량·한도),
  `bin/run-agent.mjs`(헤드리스 실행, `hc run --bg`로 분리해 시작), `bin/html-view.mjs`(파일 탭에 나눠 붙인 터미널 패널의
  HTML 뷰어). `hc run`에 넘길 node 경로는 `/usr/bin/which node`로 찾습니다.
- 머신 상태(이 Mac, 그리고 `stats.remote`를 켰을 때만 다른 머신): 처음 한 번 `uname -s`, 그다음 읽을 때마다
  `sh -c <script>`. macOS에서는 스크립트가 `sysctl`, `date`, `mount`, `df`, `awk`를, 처음 읽을 때 `diskutil`을 실행하고,
  `macmon`이 있으면 `macmon pipe -s 1`을, 없으면 `iostat`, `ioreg`, `sed`, `head`, `vm_stat`을 실행합니다. Linux에서는
  `cat`과 `awk`로 `/proc`과 `/sys`를 읽고 `df`, `sleep 1`, `grep`, `readlink`, `basename`을, `nvidia-smi`가 있으면 그것도
  실행합니다. 아무것도 바꾸지 않습니다.
- 헤드리스 실행에는 내 에이전트 명령(`agent.command`, 기본 `omp`)을, 셸 루틴에는 `/bin/sh -c <script>`를 쓰고, 둘 다
  `run-agent.mjs` 아래에서 돕니다. Herdr를 통해 새 탭에서 여는 것: 내 에이전트 명령("새 에이전트로 시작"), 지난 세션의
  재개·포크 명령(팔레트, 요약).
- `hc`: `send`(대기열 프롬프트, 리뷰 댓글, 답장, 재개 명령), `keys`(번호 선택 답), `read`(답장과 요약에 쓸 에이전트
  화면), `label`(복원 기록, 마이그레이션, HTML 뷰어 패널), `run --bg`(헤드리스 실행, PDF 렌더러), `kill`과 `rm`(이것들을
  멈추고 치우기), `machine ls --json`(외부 편집기에 넘길 원격 머신 호스트).
- PDF: `swiftc -O`(`bin/pdfd.swift`를 소스가 바뀔 때마다 한 번 빌드), 빌드한 `pdfd-<hash>`(`hc run --bg`로 시작), `mkdir`,
  `mv`, `rm`, `find … -delete`(30일 넘은 빌드). 대체 경로: Poppler의 `pdftocairo`, `pdfinfo`, `pdftotext`, `stat`(PDF의
  크기와 시각), 페이지 캐시를 300 MB 아래로 유지하는 `find`, `stat`, `rm`. "미리보기 앱으로 열기"에는 `open -a Preview`.
- Files 패널(`sh -c`): 새 폴더 `mkdir`, 이름 바꾸기 `mkdir`, `rmdir`, `mv`(`mv --version`이 되면 `mv -T`, 아니면 `perl`),
  `link`, `readlink`, `ln -s`, `rm`, 옮기기는 같은 명령에 `cd -P`/`pwd -P`(폴더를 자기 안으로 옮기지 않게)와 `stat`(다른
  파일 시스템으로 옮기지 않게), 삭제 `/usr/bin/trash -s`(있을 때), 없으면 `rm`, 폴더 안 개수 세기 `find`, `head`, `wc`.
  목록(프로젝트 폴더를 알아보는 표지 파일 확인 포함)과 새 파일은 셸만 씁니다. 그 밖에 `test -x /usr/bin/trash`,
  Windows 폴더 목록에는 `powershell`.
- 파일 탭: `test -w`(쓰기 가능 여부), `head -c`(1 MiB가 넘는 파일의 앞부분), `wc`, `tr`, `file -b`(정보 카드),
  `sips -g pixelWidth -g pixelHeight`(그림 크기), 그림을 이미지 캐시로 복사할 때 `wc`, `tr`, `shasum -a 1`, `cut`, `mkdir`,
  `cp`, `mv`, 빠르게 열기에 `git ls-files`나 `find`와 `head`, "기본 앱으로 열기"에 `open <file>`.
- 세션 복원과 요약(`sh -c`): `pgrep`, 그다음 `/proc/<pid>/fd`가 있으면 그 위의 `readlink`, 없으면 `lsof`와 `sed`, 이어서
  `grep`과 `head`(Codex나 OMP 프로세스가 열어 둔 세션), `sed`와 `head`(Claude Code 세션 파일), `find`, `head`, `wc`, `tr`
  (요약이 낡았는지 알기 위한 대화 기록 크기).
- 알림: `sh -c 'command -v terminal-notifier; command -v herdr-app'`, `terminal-notifier -diagnose`,
  `terminal-notifier -title lazuli … -activate dev.herdr.app`. 에이전트에 관한 알림이면
  `-execute "env HERDR_APP_HOME=… herdr-app do agent.focus --terminal <address>"`를 붙입니다.
- 그 밖에: `defaults read -g AppleLanguages`(시스템 언어), `open <url>`(링크, 풀 리퀘스트, 티켓), 내 편집기 명령(기본
  `code`, 안 되면 `open -a <app>`), `tail -c 65536`(실행 출력), `/bin/kill -0`과 `/bin/kill -KILL`(실행의 프로세스 그룹),
  `mkdir`, `dirname`, `mv`를 쓰는 `/bin/sh -c`(실행 파일 쓰기), `mkdir -p`, `test -d`, `rm -rf`(실행 파일),
  `find ~/.cache/lazuli/runs … -mtime +7 -exec rm -rf`(7일 넘은 헤드리스 실행), 그리고 마이그레이션에서 한 번
  `rm -rf ~/.cache/lstack-herdr`.
- Node 스크립트가 띄우는 것: `scan.mjs`는 `ps -o tty= -p <pid>`, `ps -t <tty> -o comm=`, `zstd -dc`, 그리고 실행 중인
  agy에 `lsof -Fn -p <pid>`를 실행합니다(agy가 열어 둔 `presence/<id>.lock`의 이름만 씁니다).
  `run-agent.mjs`는 실행할 명령을 자기 프로세스 그룹에서 돌리며 `PATH`에 `/opt/homebrew/bin`, `/usr/local/bin`,
  `~/.local/bin`, `~/.claude/local`을 더합니다. `html-view.mjs`는 `hc label`, `git rev-parse --show-toplevel`,
  `open <url>`, `pbpaste`, `pbcopy`를 실행하고 node로 `chrome-broker.mjs`를 띄웁니다. 브로커는 브라우저
  (`--headless=new --remote-debugging-port=0 --user-data-dir=~/.cache/lazuli/chrome-profile --no-first-run
  --no-default-browser-check`)와 `ps -o command= -p <pid>`를 실행합니다.
- 비서: `hermes`와 `node`를 찾는 `/bin/sh -c`의 `command -v`와 로그인 셸의 `command -v`, `tail`, `hermes acp --check`(시작할
  때마다 한 번), `/bin/sh -c 'echo "$PPID"'`(Herdr의 pid), `/usr/bin/sqlite3 -readonly -json`(Hermes `state.db`에서 읽는
  대화 목록), `/usr/bin/find`(Hermes 프로필과 @에 쓰는 폴더 파일), `/bin/sh -c`의 `cd -P`와 `pwd -P`(폴더의 실제 위치:
  `/tmp/x`에서 만든 대화는 `/private/tmp/x`의 것), `/bin/test`, `/bin/ls`, `/bin/kill -0`,
  `/bin/rm -f`(낡은 discovery 파일), `/bin/ps -o command=`와 `kill -s KILL`(죽은 브리지가 남긴 에이전트에만, 그 프로필의
  `hermes … acp`임을 `ps`로 확인한 뒤), 그리고 `hc run --bg`, `hc kill`, `hc rm`, `hc ls --all --json`(브리지와 끝난 브리지
  터미널). node로 도는 브리지 `bin/acp-bridge.mjs`는 `hermes -p <profile> acp`를 자기 프로세스 그룹에서, 폴더 안에서,
  `run-agent.mjs`와 같은 `PATH` 추가로 실행합니다.
- 상태 표시줄의 herdr-relay 스위치(Mac에서만): 창이 보이는 동안 약 10초마다 `hc get herdr-relay --json`, Herdr가 띄운
  브리지가 살아 있지 않을 때는 `mirror-endpoint.json`에 적힌 pid로 `/bin/ps -p <pid> -o pid=`. 끌 때는
  `/usr/bin/env PATH=<path> /bin/sh <launcher> autostart off` 다음 `hc kill herdr-relay`, 켤 때는 같은 방식으로
  `… autostart on` 다음 `… autostart run`. `<launcher>`와 `<path>`는 herdr-relay의 `autostart.json`에서, 없으면 lazuli가
  끌 때 저장해 둔 사본에서 가져옵니다.

**읽는 것** (자기 폴더 밖)

- `~/.omp/agent/sessions/`, `~/.omp/agent/terminal-sessions/<tty>`, `~/.claude/projects/`, `~/.claude/sessions/<pid>.json`,
  `~/.codex/sessions/`: 호출 트리, 대화 기록, 사용 금액, 지난 세션, 세션 복원, 에이전트의 작업 목록과 컨텍스트 사용량에
  씁니다. 실행 중인 Codex나 확장 없이 도는 OMP에서는 열어 둔 세션 파일의 이름만 읽습니다.
- 에이전트와 에이전트 사용량: `~/.claude/tasks/<session>/*.json`(Claude Code의 작업),
  `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl`(agy의 단계), 그리고 있을 때만
  `~/.claude/statusline/.usage-cache.json`(Claude Code statusline 스크립트의 캐시)과
  `~/.local/state/herdr-usage/quotas/*.json`. Codex의 한도는 Codex 세션 파일에서 읽습니다. 터미널 라벨(`agent.context`,
  `agent.model`, `agent.effort`, `agent.quota`, 또는 같은 이름의 `claude.`·`agy.` 라벨, 한도에는 `codex.quota`나
  `omp.quota`)은 Herdr가 넘겨 줍니다. 이름에 `token`이 들어간 파일, `auth.json`, `.credentials.json`, `.key` 파일(agy의
  `antigravity-oauth-token`, Claude Code의 `sessions/*.key`)과 키체인은 열지 않고, `agy usage`와 `codex app-server`는
  실행하지 않으며, 온라인으로 조회하는 것도 없습니다.
- 내가 연 파일과 폴더, Files 패널의 폴더, 스페이스와 에이전트의 저장소.
- 마이그레이션에서 한 번: `~/.config/cockpit/todo.md`, `~/.config/cockpit/routines/*.md`,
  `~/.config/cockpit/config.json`의 `.spaces` 값, `~/.cache/cockpit/queue.json`.
- 비서: `~/.hermes/state.db`와 `~/.hermes/profiles/<profile>/state.db`를 읽기 전용으로(대화 목록, 토큰, 비용),
  `~/.hermes/profiles` 아래 폴더 이름, 비서 폴더의 파일. lazuli는 `~/.hermes` 아래에 아무것도 쓰지 않습니다. 쓰는 것은
  Hermes 자신입니다(대화, 그리고 제공자 로그인을 새로 고칠 때).
- herdr-relay 상태 폴더 `~/.herdr/herdr-relay/`: 폴더가 있는지, `autostart.json`, `mirror-endpoint.json`(토큰은 읽지
  않습니다).

**쓰는 것**

- Herdr 앱 홈의 `data/lazuli/`: `settings.json`, `todo.md`, `queue.json`, `routines/<slug>.md`, `routines-state.json`
  (일정 상태와 루틴마다 최근 20번의 실행), `ledger.jsonl`(에이전트 작업 시간), `migrated.json`, `snap/<name>.json`(빠른
  시작과 herdr-relay에 쓰는 저장소별 스냅숏), `drafts/`(저장하지 않은 수정), `cache/img/`(미리보기용 그림, 하나에 20 MB,
  모두 합쳐 200 MB까지), `cache/pdf/`(그린 페이지, 300 MB까지), `cache/walkthrough/`(끝난 워크스루), `tmp/`(제자리로 옮기기 전의 텍스트 파일),
  `relay.json`(상태 표시줄에서 herdr-relay 자동 시작을 끄기 전에 저장하는 실행기 경로와 `PATH`).
- `~/.cache/lazuli/`: `scan-cache.json`, `run-cache.json`, `usage-cache.json`, `sessions-index.json`, `tasks-cache.json`,
  `vitals-cache.json`(대화 기록 리더의 캐시), `recaps/`, `routines/<slug>/<id>.*`와 `runs/<id>.*`(실행 파일: 명령, pid,
  출력, 종료 상태), `bin/pdfd-<hash>`, `pdfd-<home>.json`(Herdr 앱 홈마다 하나), `chrome.json`(둘 다 0600), `broker.lock`,
  `chrome-profile/`, `chrome.log`, `broker.log`, `assistant/<home8>/<profile>.json`과 `<profile>.log`(비서 브리지: 폴더
  0700, 파일 0600, 로그는 5 MiB에서 교체).
- `~/.herdr/worktrees/<repo>/auto/<slug>-<id>`: 루틴의 worktree. 실행이 아무것도 남기지 않았으면 실행 뒤에 지웁니다.
- Herdr 공유 상태(`shared.json`): `lazuli.*` 키. 열린 파일 탭 목록, 비서에서 고른 대화·접은 묶음(`lazuli.assistant.ui`),
  스페이스별 아이콘(`lazuli.space.icons`)과 사이드 패널(`lazuli.panels`), 사이드바 보기 방식(`lazuli.agents.sort`),
  에이전트를 마지막으로 본 시각(`lazuli.seen`), 마지막 머신 상태(`lazuli.stats`), lazuli-office에 넘기는 에이전트별
  컨텍스트 사용량과 한도(`lazuli.vitals`, `lazuli.limits`)가 여기 있습니다. 스페이스 색은 Herdr 자체 키인
  `space.colors`에 쓰며, Herdr 기본 레이아웃과 일부러 함께 씁니다.
- 터미널 라벨: `lazuli.resume`(복원할 내용), `lazuli.run`, `lazuli.sidecar`, `lazuli.view`, `lazuli.assistant`(브리지의
  프로필).
- 내가 저장하고, 만들고, 이름을 바꾸고, 지운 것. `/usr/bin/trash`가 있으면 삭제한 것은 휴지통으로 갑니다.
- OMP 확장은 OMP가 도는 터미널에 OSC 7501 기록을 씁니다.

**네트워크**

- `gh`는 내 `gh` 로그인으로 GitHub와 통신하고, 에이전트 CLI와 Hermes는 각자의 제공자와 통신합니다.
- HTML 뷰어의 헤드리스 브라우저는 `~/.cache/lazuli/chrome-profile`의 별도 프로필로, 페이지가 불러오는 것을 그대로
  불러옵니다. Markdown을 그린 페이지("Chrome으로 보기")는 다이어그램이나 수식이 있을 때만 `cdn.jsdelivr.net`에서
  mermaid 12.3.0과 KaTeX 0.19.1을 하위 리소스 무결성(SRI)으로 고정해 불러옵니다.
- 루프백(`127.0.0.1`, 임의 포트)만 쓰는 것: 뷰어의 파일 서버, 브라우저의 DevTools 포트, Chrome 브로커의 임대 포트, PDF
  렌더러, 비서 브리지. PDF 렌더러와 브리지는 0600 권한의 discovery 파일에 든 토큰을 가진 클라이언트에만 답합니다. 모드
  자체가 쓰는 네트워크는 PDF 렌더러, 브리지와의 연결, 그리고 herdr-relay 포트에 붙었다가 요청 없이 바로 끊는 연결(Herdr
  밖에서 띄운 브리지가 떠 있는지 확인)뿐입니다.
- 링크는 기본 브라우저에서 열립니다.

## 휴대폰과 태블릿에서: herdr-relay

[herdr-relay](https://github.com/Lapis0875/herdr-relay)는 Herdr 창을 휴대폰과 태블릿으로 옮겨 줍니다. Mac에서 Herdr 옆에
돌면서 같은 레이아웃과 모드를 그리고, Tailscale 네트워크를 거쳐 홈 화면에 추가하는 웹 앱으로 보냅니다. 버전은 0.1.0이고,
macOS와 Tailscale만 지원하며, [Deno](https://deno.com) 2.9 이상이 필요하고, Herdr 0.1.14~0.1.16에서 테스트했습니다.

기기에서 lazuli는 읽기 전용입니다. 모드가 기기에서 무엇을 할 수 있는지는 herdr-relay 정책 프로필이 정하는데, 어떤
프로필로도 `gh`, `omp`, `sh` 실행, 파일 저장, 탭 열기는 허용할 수 없습니다(herdr-relay의 `docs/PROFILES.md` §1·§6,
`docs/POLICY.md` §2.4). 이 저장소는 `relay/lazuli.profile.json` 프로필을 함께 제공합니다.

| 기기에서 | 결과 |
|---|---|
| Home, Inbox, To-do, Routines, 사이드바, 상태 표시줄 | Mac이 `data/lazuli/` 아래에 쓰는 스냅숏으로 그립니다 |
| git 표시, 브랜치 | 동작(읽기 전용 `git`) |
| 호출 트리, 사용 금액 | 동작. `scan.mjs`는 herdr-relay 샌드박스 안에서 홈 폴더 읽기, `~/.cache/lazuli` 쓰기, `ps`만 허락받고 돕니다 |
| 이미 열려 있는 Markdown 파일 탭 | 미리보기 |
| 링크 | 기기에서 열립니다 |
| `gh`, 에이전트 실행, HTML 뷰어, 에이전트에게 보내기 | 거부 |
| 저장, 할 일 목록 수정, 파일 탭 열기 | 거부 |
| Markdown 속 그림, PDF 페이지 | 그리지 않음 |
| 비서 | 데스크톱 전용 안내. 어떤 스냅숏에도 비서의 폴더, 대화, 브리지 토큰이 없고, 브리지 실행은 거부됩니다 |

설치 방법:

1. herdr-relay README대로 설치한 뒤 미러 모드를 설치합니다(`herdr-relay install-mod`). 이 명령이 출력하는 항목을
   `~/.config/herdr-app/layouts/lazuli.json` 루트의 `floating` 목록에서 `queue` 다음에 넣고(lazuli 설치 스크립트는
   레이아웃을 업데이트할 때 이 항목을 그대로 둡니다), `herdr-app check ~/.config/herdr-app/mods/herdr-relay-mirror`로
   검사합니다.
2. 프로필을 설치합니다. herdr-relay는 권한이 0600인 일반 파일만 받습니다.

   ```sh
   mkdir -p ~/.herdr/herdr-relay/profiles
   cp relay/lazuli.profile.json ~/.herdr/herdr-relay/profiles/lazuli.json
   chmod 600 ~/.herdr/herdr-relay/profiles/lazuli.json
   ```

3. 브리지를 다시 시작합니다. 프로필은 시작할 때 읽고, 불러오거나 무시한 사용자 프로필을 로그에 남깁니다. 브리지를 켜지 않고
   프로필을 검사하는 방법은 herdr-relay의 `docs/PROFILES.md` §9에 있습니다.

**켜고 끄기.** Mac에서는 `~/.herdr/herdr-relay/`가 있으면 상태 표시줄에 herdr-relay 칩이 보입니다. Herdr가 띄운 브리지가
돌 때는 강조 색의 "Relay 켜짐", 꺼져 있을 때는 흐린 아이콘, 터미널이나 launchd 에이전트로 띄운 브리지가 돌 때는
"Relay(외부)"(보여 주기만 하고 lazuli가 끄지 않습니다), 켜거나 끄는 동안은 스피너입니다. 칩을 클릭하면 메뉴가 열립니다.
끄기는 `herdr-relay autostart off`(안 그러면 미러 모드가 브리지를 다시 띄웁니다)와 `hc kill herdr-relay`를 실행하고, 켜기는
자동 시작이 기록한 실행기와 `PATH`로 `herdr-relay autostart on`과 `autostart run`을 실행합니다. lazuli는 자동 시작을 끄기
전에 이 실행기와 `PATH`를 `data/lazuli/relay.json`에 저장합니다. 둘 다 상태를 다시 읽어 확인하고, 실패하면 "Relay 실패"와
이유를 보여 줍니다. 팔레트에도 같은 명령("Relay: 켜기", "Relay: 끄기")이 있고, `herdr-app do lazuli.relay:on`,
`relay:off`, `relay:status`로도 실행할 수 있습니다. 자동 시작은 처음 한 번 `herdr-relay autostart on`으로 설정해야
합니다(herdr-relay의 `docs/INSTALL.md` §9). 그전에는 칩이 그렇게 알려 줍니다. 기기에는 칩이 보이지 않습니다.

## 한계

- **macOS 전용.** PDF 렌더러는 PDFKit이고, 알림·그림 크기·시스템 언어도 macOS 프로그램을 씁니다. Herdr 0.1.20에서
  만들었습니다. 0.1.19보다 앞선 버전은 이 레이아웃을 그리지 못하고, 다른 버전은 테스트하지 않았습니다.
- **Herdr 앱 홈마다 한 벌**, `mods/lazuli`에만 둘 수 있습니다. 스크립트 경로와 명령이 이 이름을 씁니다.
- **GitHub만.** Inbox, 풀 리퀘스트, CI는 `gh`에서 옵니다. Linear나 Jira 인박스는 없습니다. ⌘L은 PR 본문이나 브랜치
  이름에서만 티켓을 찾습니다.
- **루틴은 Herdr가 켜져 있을 때만 돕니다.** 다시 시작했을 때 놓친 실행이 있으면, 마지막으로 놓친 시각이 `catch-up`
  범위(기본 12시간) 안일 때 한 번 실행하고, 그보다 늦으면 실행 대신 "놓침" 기록을 남깁니다. 이벤트 트리거는 GitHub
  것뿐입니다: `review`, `approved`, `changes`, `opened`, `merged`, `ci-failed`, `ci-passed`, `any`.
- **사용 금액.** OMP는 달러를 기록합니다. Claude Code, Codex, agy는 토큰만 기록하므로 손으로 고치는 `core/pricing.js`의
  가격표로 계산합니다. 표에 없는 모델은 가격 없음 표시와 함께 토큰으로 보여 주고(agy의 Gemini 모델은 가격을 알려 주는
  로컬 파일이 없어 여기에 해당합니다), 긴 컨텍스트 할증은 계산하지 않습니다.
- **에이전트 사용량의 한도**는 로컬 파일에 있는 것만 보여 줍니다. Codex 세션 파일, Claude Code statusline 스크립트의
  캐시, herdr-usage의 쿼터 파일, `agent.quota` 라벨입니다. 이것들이 없으면 그 도구의 한도는 비어 있고, lazuli가 서비스에
  묻는 일은 없습니다. 30분이 지난 값은 흐리게 보입니다.
- **에이전트 목록.** 작업 목록은 OMP, Claude Code, Codex에서만 읽고(agy는 아님), 이 Mac의 에이전트만 대상입니다.
  컨텍스트 사용량에는 모델의 컨텍스트 창 크기가 필요한데, lazuli의 표(OMP 모델 목록에서 가져옴)나 Codex의 세션 파일에서
  얻습니다. Gemini 모델은 표에 없어서, agy의 Gemini 세션은 statusline이 `agent.context`를 달 때만 보입니다. Codex의
  수치는 Codex 자체 표시보다 몇 포인트 높게 나올 수 있습니다.
- **머신 상태**는 macOS와 Linux 머신만 읽고 Windows는 읽지 않습니다. Mac의 온도와 전력에는 `macmon`이 필요하고, Linux의
  CPU 전력은 계정이 RAPL 카운터를 읽을 수 있을 때만 나옵니다.
- **호출 트리는 OMP만 읽습니다.** Claude Code와 Codex의 하위 에이전트는 나오지 않습니다. OMP 확장이 없으면 상태를 대화
  기록에서 추정하고 그렇게 표시합니다. Herdr는 터미널마다 기록을 255개까지 두므로, 확장은 하위 에이전트 보고 64개마다 세션
  기록을 다시 보냅니다.
- **세션 복원**은 각 도구의 플래그를 다음 버전 기준으로 읽습니다: Claude Code 2.1.311, Codex 0.167.0, OMP 18.20.3. Herdr가
  패널로 유지하는 터미널만 대상입니다.
- **편집.** 400,000자가 넘는 파일은 잘린 채 읽기 전용으로 열립니다. NUL이 든 파일, 쓰기 권한이 없는 파일, 다른 머신
  스페이스의 모든 파일도 읽기 전용입니다.
- **원격 스페이스.** Markdown과 텍스트만 됩니다. Markdown은 미리보기가 되고, HTML과 SVG는 소스만, PDF와 그림은 정보
  카드만 보입니다.
- **HTML 미리보기**는 저장된 파일만 보여 주고 저장하지 않은 수정은 보여 주지 않으며, 네 브라우저 중 하나가 있어야
  합니다. **Markdown 미리보기**에는 기울임꼴이 없고(Pretendard에 이탤릭 서체가 없어 강조는 굵기나 색으로 합니다)
  다이어그램과 수식도 없습니다. 이 둘은 "Chrome으로 보기"에서만 보이고, CDN 스크립트를 받으려면 네트워크가 필요합니다.
- **PDF.** 드래그로 고를 수 없고 대신 "이 페이지 텍스트 복사"가 있습니다. `pdftocairo` 대체 경로에는 검색, 링크, 목차가
  없습니다.
- **비서.** Hermes Agent만 되고, 0.17.0으로 테스트했습니다. Nod는 예정으로만 나옵니다. 대화 목록과 합계·비용은 Hermes의
  `state.db`에서 읽는데, 이것은 공개되지 않은 스키마를 Hermes 0.17.0의 쿼리로 읽는 것이라 다른 버전에서는 실패할 수
  있습니다. 그러면 목록은 Hermes ACP의 `session/list`로 가져오고, 토큰과 비용은 없습니다. Hermes가 압축한 대화의 합계는
  일부만 셀 수 있습니다. 파일 수정은 대화가 진행 중일 때만 diff로 보입니다(Hermes의 기록 재생에는 diff가 없습니다).
  그림은 첨부할 수 없고, 대화 보관·삭제·이름 바꾸기와 Hermes의 자동 허용 모드도 없습니다. 폴더는 한 번에 하나, 이
  Mac에 있는 것만 됩니다. 실패한 답의 이유는 Hermes가 그것을 `❌` 줄이나 `[ERROR]` 기록으로 남길 때만 보이고, 그렇지 않으면
  대화에는 답 없이 응답이 끝났다고만 나옵니다.
- **Files 패널:** 폴더마다 500개, 모두 합쳐 5,000개까지 보여 줍니다. `/usr/bin/trash`가 없으면 삭제는 되돌릴 수 없고,
  확인 창에도 그렇게 나옵니다. 옮기기는 마우스로 끌어서(또는 `files:move`) 하며 키보드로 옮기는 방법은 없고, 다른
  파일 시스템으로는 링크만 옮길 수 있습니다(파일과 폴더는 거부). 밖에서 끌어 놓은 파일은 옮기지 않고 복사만 하며, 이
  컴퓨터의 스페이스에서만 됩니다(다른 머신의 스페이스에서는 읽기 전용이라고 알려 줍니다). 같은 이름이 이미 있으면 이름을
  바꾸지 않고 거부합니다. 끌고 있는 동안에는 아무것도 강조하지 않고, 복사하는 동안 그 폴더만 강조합니다. 복사에는 크기
  제한도 취소도 없고(항목마다 최대 10분), 복사하는 동안 `.lazuli-copy-…` 임시 폴더가 줄로 보일 수 있습니다(시간이 다 되어
  남으면 거기서 지우면 됩니다). `files:copy`도 놓기와 똑같이 동작합니다. macOS에서는 시스템이 권한을 묻는 폴더(홈의
  Desktop, Documents, Downloads, Pictures, Movies, Music, Library, `~/Library` 안의 모든 것, `/Volumes`의 볼륨) 안을
  들여다보지 않으므로, 이 폴더들은 프로젝트 아이콘 없이 기본 또는 이름별 폴더 아이콘으로 보입니다. **빠르게 열기**는
  파일을 20,000개까지(git 밖에서는 `find`로 깊이 6까지) 모아 가장 잘 맞는 50개를 보여 줍니다.
- **herdr-relay 기기**에서는 읽기 전용입니다(위 참고).

## 제거

1. 실행 중인 루틴을 멈추고, `ctrl-shift-l`로 다른 레이아웃으로 바꾼 뒤 5분 기다립니다. PDF 렌더러와 공유 Chrome은 마지막으로
   쓰고 5분 뒤에 종료됩니다. 비서 브리지는 Herdr가 끝날 때, 또는 마지막으로 쓰고 30분 뒤에 종료됩니다.
2. 파일을 지웁니다.

   ```sh
   APP=~/.config/herdr-app
   rm -r "$APP/mods/lazuli" "$APP/layouts/lazuli.json" "$APP/layouts/lazuli.svg"
   rm "$APP/themes/lazuli-light.json" "$APP/themes/lazuli-dark.json"
   rm -rf ~/.cache/lazuli
   rm -f ~/.omp/agent/extensions/lazuli-tree.ts ~/.herdr/herdr-relay/profiles/lazuli.json
   ```

3. `keys.json`의 `layout:lazuli` 섹션을 손으로, 또는 `jq 'del(.["layout:lazuli"])'`로 지웁니다.
4. Herdr 앱 홈의 `data/lazuli/`에는 할 일 목록, 루틴, 대기열, 설정이 있습니다. 더 필요 없으면
   `rm -r ~/.config/herdr-app/data/lazuli`로 지우세요. 루틴이 남겨 둔 worktree는 `git worktree remove`로 지울 때까지
   `~/.herdr/worktrees/` 아래에 남습니다.

터미널의 `lazuli.resume` 라벨은 터미널을 닫을 때까지 남지만, lazuli가 없으면 아무도 읽지 않습니다.

## 개발

lazuli의 구조와 작업 방법(구조, 테스트, 화면 미리보기, 문구와 아이콘 추가)은 [RECIPE.md](RECIPE.md)(영어)에 있습니다.
설계 결정은 [docs/DESIGN.md](docs/DESIGN.md), 아키텍처는 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.

## 크레딧

- quaresc의 [cockpit](https://github.com/quaresc/cockpit): 리뷰 diff, 워크스루, GitHub 쿼리, 할 일·대기열·루틴 형식을
  lazuli로 옮겨 왔습니다. lazuli의 전신인 lstack-herdr도 cockpit 위에 만들었습니다.
- Devrim Mazlum의 [herdr-walkthrough](https://github.com/dmazlum/herdr-walkthrough): cockpit의 워크스루를 거쳐 들어왔습니다.
- [Herdr 앱](https://herdr.dev): Files 패널 트리의 출처인 `files` 모드와 사이드바 글리프.
- Stefano Ginella의 [herdr-powertools](https://github.com/stefanoginella/herdr-powertools): 머신 상태 스크립트를 복사해
  고쳐 썼고, 에이전트 목록, 작업 목록, 머신 상태 카드, 사용량 한도는 그 모드들을 따라 lazuli에 맞게 다시 만들었습니다.
- lazuli-office(herdr-lazuli-office): 에이전트를 사이드 패널의 픽셀 사무실로 그리는 선택 동반 모드.
- [Lucide](https://github.com/lucide-icons/lucide)와 Feather: 아이콘.
- [marked](https://github.com/markedjs/marked): Markdown 파서.
- 길형진의 [Pretendard](https://github.com/orioncactus/pretendard): UI 글꼴.
- Nous Research의 [Hermes Agent](https://hermes-agent.nousresearch.com): 비서가 대화하는 에이전트(함께 배포하지 않음).
  비서의 프로토콜 세부 사항은 그 어댑터 소스에서 왔습니다.

## 라이선스

MIT © 2026 Lapis0875, [LICENSE](LICENSE)를 보세요. 다른 프로젝트에서 온 부분은 각자의 라이선스를 따릅니다.
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)에 정리했고, Apache License 2.0 전문은
[LICENSES/Apache-2.0.txt](LICENSES/Apache-2.0.txt), Lucide 라이선스는 [LICENSES/Lucide.txt](LICENSES/Lucide.txt)에
있습니다. Pretendard 라이선스는 글꼴 옆에, marked 라이선스는 `mods/lazuli/vendor/`에 있습니다.
