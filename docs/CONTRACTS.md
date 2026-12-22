# lazuli core module contracts

Read before writing: T01's `main.js`, `sys/state.js`, `sys/store.js`, `sys/bus.js`, `core/i18n.js`, `core/catalog/index.js`. Nothing here changes those files.

## Conventions (all `core/*.js`)

- ES modules, named exports only. Imports: relative `core/` files only; `md-tree.js` also imports `../vendor/marked.esm.js`.
- **No function throws for JSON-like input.** Bad data returns the documented `null`, `{error}` or unchanged value.
- Inputs are never mutated; results are new objects.
- **Time:** `now` is always an argument (epoch ms). Local-time rules use `Date` local getters. Tests write `L(y,m,d,h,mi) = new Date(y, m-1, d, h, mi).getTime()` on both sides.
- **Random and hashing** are passed in (`fid`, `hash`). `Date.now`, `Math.random` and `crypto` never appear in `core/`.
- **User-facing text is never produced in `core/`**: functions return codes; views map them to catalog keys.
- `Tokens = {input, output, cacheRead, cacheWrite, cacheWrite1h}` (numbers; missing = 0).

## Changes from ARCHITECTURE §1–§9

| # | Change | Where |
|---|---|---|
| C1 | PR rows gain `slug` (owner/name) and `body`; the image-job field (`dockerTag`) is dropped; one failed-state list of 6 serves both rows and runs. | §4.1 |
| C2 | Stage precedence is fixed: blocked > working > PR needs a fix > ready > done; an active snooze gives `done`. | §4.2 |
| C3 | Queue and routine results carry codes (`note`, `error`) and a structured `why`, not English sentences. | §4.6, §4.7 |
| C4 | Headless omp is `omp -p --session-dir <dir> -- <prompt>`; its cost is read from that session file with `spend.ompUsage`, not from `--mode json`. | §4.8 |
| C5 | Run files gain `<base>.pid`; `<base>.exit` has two more fields (`timedOut`, `error`). | §4.6, §4.8 |
| C6 | Resume record field `tried` is `{pid, at, failed}`; the record's `pid` stays the old shell's until the tool runs again. | §7 |
| C7 | `drafts.js` and `tabs-reg.js` take hashes and ids as arguments; `sys/filetabs.js` computes sha1 with the `crypto` module. | §6 |
| C8 | `proto.js` frames bytes (`Uint8Array`) and ships its own UTF-8 decoder. | §5 |
| C9 | Codex spend is counted as deltas between successive `token_count` totals, each dated by its own record. | §4.3 |

## gh-map.js

```js
export const FAILED: readonly string[]  // FAILURE ERROR TIMED_OUT CANCELLED STARTUP_FAILURE ACTION_REQUIRED
export function mergedSince(now: number, days = 30): string                    // "YYYY-MM-DD", UTC
export function buildQuery(o: {orgs?: string[], mergedSince: string}): string  // orgs from settings().gh.org
export function mapGithub(data: object|null): Github
export function mapRuns(mineNodes: object[], prev?: Run[]|null): Run[]
export function diffEvents(before: Github|null, after: Github): GhEvent[]
export function failedTests(log: string): string[]                             // unique, in order, at most 50
export function tailLines(text: string, n = 200): string[]
export function ghError(r: {code: number, stderr: string}): null | {kind: "auth"|"rate"|"relay"|"other", message: string}
```
- `Pr = {repo, slug, number, title, url, author, authorName, updatedAt, isDraft, isDirect, review, ci, failedChecks: string[], threads?, threadsPartial?, branch?, base?, body?}`. `threads` = unresolved count; `threads`, `branch`, `base`, `body` are present only when the node has them. `threadsPartial: true` (review fix r5) only when thread pages remain unread; `threads` is then a lower bound.
- `Github = {direct: Pr[], team: Pr[], botRepos: string[], mine: Pr[], merged: Merged[], mineNodes: object[], rateLimit: {remaining, resetAt, cost}|null}`; `Merged = {repo, slug, url, number, branch, mergeSha, mergedAt, createdAt?}`. `mapGithub(null)` gives all lists empty.
- `Run = {repo, slug, branch, runId, createdAt, isRunning, outcome: "running"|"failed"|"succeeded", done, total, pr, workflowId?, failed?: {job, jobId, step?, tests: [], logs}}`. `pr` (review fix r5) = the PR URL the run belongs to; `gh.runOf(pr)` matches by it (slug + branch only for an old Run without `pr`, and only when exactly one matches). `step` is copied from `prev` when repo, branch, runId, jobId and job all match; otherwise absent (`sys/gh.js` fills it).
- `GhEvent = {kind, key, title, url}`, `key` = PR URL. Kinds: `review_requested pr_opened approved changes_requested merged ci_failed ci_passed`. `before === null` → `[]`.
- `buildQuery` keeps only `[A-Za-z0-9_.-]` in each org, adds one ` org:<name>` per org to the `mine` and `merged` searches, and asks for `body` on `mine` and for `rateLimit{remaining resetAt cost}`. Review fix r4 (additive): `mine`'s `contexts(first: 30)` also asks for `totalCount pageInfo{hasNextPage endCursor}`; `sys/gh.js` pages in the remaining contexts by commit oid (≤ 3 pages of 100 per PR) before `mapGithub`. Review fix r5 (additive): `mine` also asks for `id`, `headRepository{nameWithOwner}` and `reviewThreads(first: 50){totalCount pageInfo{hasNextPage endCursor} …}`; remaining threads are paged by PR id (≤ 5 pages of 100).
- Review fix (focused review): the review search also asks for `headRefOid headRepository { nameWithOwner }`, kept by `sys/gh.js` per section, so `gh.headOf`/`gh.ciArgs` cover review rows; without a job id, workflow id or sha, CI details come back `source: "unavailable"` with no gh call (no branch-wide fallback). `gh.detail("diff", {slug, number})` → `{title, body, head, base, branch, files, diff, size, truncated}` (diff cut at a line end within 200,000 characters); all of it is untrusted PR data. `mapGithub` output is unchanged.
- `mapRuns` reads `statusCheckRollup.state`: PENDING/EXPECTED → running; FAILURE/ERROR → `outcome: "failed"` even when no listed check failed (then `failed`/`workflowId` are absent). `total` = `totalCount` when larger than the listed nodes; a settled partial list reports `done = total`.
- `failedTests` reads the text after the last tab of each line and matches: `not ok N - <name>`, `FAILED <id> - …`, `--- FAIL: <name> (`, `test <name> ... FAILED`.
- `ghError`: code 0 → `null`; stderr with `gh auth login` → `auth`; `rate limit` → `rate`; code 126 and stderr starting `herdr-relay:` → `relay`.

```js
const node = {__typename:"PullRequest",number:4,title:"Google sign-in",url:"https://github.com/acme/api/pull/4",isDraft:false,updatedAt:"2026-10-27T15:53:26Z",headRefName:"me/eng-401-login",baseRefName:"main",body:"Fixes https://linear.app/acme/issue/ENG-401/x",repository:{name:"api",nameWithOwner:"acme/api"},author:{__typename:"User",login:"me",name:"Me Too"},reviewDecision:"CHANGES_REQUESTED",reviewThreads:{nodes:[{isResolved:false},{isResolved:true}]},commits:{nodes:[{commit:{oid:"c0ffee4",committedDate:"2026-10-27T15:50:00Z",statusCheckRollup:{state:"FAILURE",contexts:{nodes:[{databaseId:111,name:"lint",status:"COMPLETED",conclusion:"FAILURE",detailsUrl:"https://x/1",checkSuite:{workflowRun:{databaseId:900}}},{context:"ci/circleci: test",state:"ERROR",targetUrl:"https://x/2"},{databaseId:112,name:"build",status:"COMPLETED",conclusion:"SUCCESS",checkSuite:{workflowRun:{databaseId:900}}}]}}}}]}};
mapGithub({review:{nodes:[]},direct:{nodes:[]},mine:{nodes:[node]},merged:{nodes:[]}}).mine[0]
// → {repo:"api",slug:"acme/api",number:4,title:"Google sign-in",url:"https://github.com/acme/api/pull/4",author:"me",authorName:"Me Too",updatedAt:"2026-10-27T15:53:26Z",isDraft:false,isDirect:false,review:"CHANGES_REQUESTED",ci:"FAILURE",failedChecks:["lint","ci/circleci: test"],threads:1,branch:"me/eng-401-login",base:"main",body:"Fixes https://linear.app/acme/issue/ENG-401/x"}
mapRuns([node]) // → [{repo:"api",slug:"acme/api",branch:"me/eng-401-login",runId:"c0ffee4",createdAt:"2026-10-27T15:50:00Z",isRunning:false,outcome:"failed",done:3,total:3,pr:"https://github.com/acme/api/pull/4",workflowId:"900",failed:{job:"lint",jobId:"111",tests:[],logs:"gh run view --job 111 --log-failed -R acme/api"}}]
buildQuery({orgs:['acme" evil'],mergedSince:"2026-09-28"}) // contains 'author:@me org:acmeevil"' and 'merged:>=2026-09-28'; with orgs:[] it contains no "org:"
failedTests("b\tTest\t2026-01-01T00:00:00Z not ok 3 - parses cron\nb\tTest\t2026-01-01T00:00:01Z FAILED tests/test_a.py::test_x - AssertionError\nb\tTest\t2026-01-01T00:00:02Z --- FAIL: TestSum (0.00s)") // → ["parses cron","tests/test_a.py::test_x","TestSum"]
```

## ticket.js

```js
export function ticketOf(o: {body?: string|null, branch?: string|null}): {key: string, url: string|null} | null
```
First match in `body` wins: Linear `https://linear.app/<ws>/issue/<KEY-n>[/…]`, Jira `https://<host>/browse/<KEY-n>`, GitHub `https://github.com/<o>/<r>/issues/<n>` (key `o/r#n`). Trailing `.,)` is cut from the URL. Otherwise the branch: `(?:^|[/_-])([A-Za-z]{2,10}-\d+)(?=$|[/_-])`, upper-cased, `url: null`.

```js
ticketOf({body:"Fixes https://linear.app/acme/issue/ENG-401/sign-in",branch:"me/x"}) // → {key:"ENG-401",url:"https://linear.app/acme/issue/ENG-401/sign-in"}
ticketOf({body:"see https://acme.atlassian.net/browse/OPS-7.",branch:"main"})       // → {key:"OPS-7",url:"https://acme.atlassian.net/browse/OPS-7"}
ticketOf({body:"",branch:"me/eng-401-login"})                                        // → {key:"ENG-401",url:null}
ticketOf({body:null,branch:"main"})                                                  // → null
```

## stage.js

```js
export const STAGES: readonly ["needs","working","ready","done"]
export function stageOf(a: {status, pr?: {review, ci, isDraft, threads, threadsPartial?}|null, subagents?: number, snoozedUntil?: number|null}, now = 0): Stage
export function counts(list: {stage: Stage}[]): {needs: number, working: number, ready: number, done: number}
export function nextInStage(list: {address: string, stage: Stage}[], stage: Stage, current: string|null): string|null
```
Order of rules:
1. `snoozedUntil > now` → `done`.
2. status `blocked` → `needs`.
3. status `working`, or `subagents > 0` → `working`.
4. PR with `review === "CHANGES_REQUESTED"`, `ci` in `FAILURE|ERROR`, or `threads > 0` → `needs`.
5. PR `APPROVED`, `ci === "SUCCESS"`, not draft, and `threadsPartial !== true` → `ready` (review fix: unread thread pages never make a PR ready).
6. Otherwise `done`.

`nextInStage` returns the first address of that stage after `current` in list order, wrapping; `null` when none.

```js
const ok = {review:"APPROVED",ci:"SUCCESS",isDraft:false,threads:0};
stageOf({status:"blocked",pr:ok}) // → "needs"      stageOf({status:"idle",pr:ok}) // → "ready"
stageOf({status:"working",pr:{...ok,review:"CHANGES_REQUESTED"}}) // → "working"     stageOf({status:"done",pr:null,subagents:2}) // → "working"
stageOf({status:"idle",pr:{...ok,ci:"FAILURE"},snoozedUntil:2000},1000) // → "done"; with now 3000 → "needs"
nextInStage([{address:"t1",stage:"needs"},{address:"t2",stage:"done"},{address:"t3",stage:"needs"}],"needs","t3") // → "t1"
```

## ledger.js

```js
export const CHECKPOINT_MS = 60000, KEEP_MS = 35 * 86400000
export function tick(open: {[terminal]: {start, ticket}}, working: {terminal, ticket}[], now): {open, done: Stretch[]}
export function parseLedger(text: string, since = 0): Stretch[]   // keeps end > since; bad lines skipped
export function formatStretches(list: Stretch[]): string          // JSON lines, "\n"-terminated; end <= start skipped
export function covered(intervals: [number, number][], from: number, to: number): number   // seconds, overlaps once
export function dayAndWeekStart(now): {day: number, week: number}  // local midnight; Monday local midnight
export function totals(list: Stretch[], now): {tickets: {[k]: {today, week}}, agents: {[terminal]: number}, days: string[], week: {[k]: number[]}}
export function mergeStretches(list: Stretch[]): Stretch[]       // review fix: touching stretches of one terminal + ticket become one; invalid entries dropped; totals unchanged
```
`Stretch = {start, end, ticket, terminal}`. A terminal whose ticket changed closes its stretch and opens a new one. Empty tickets count for `agents` only. `sys/fleet.js` writes the ledger only by compare-and-write; past 900,000 characters (or at the daily trim) it compacts with `mergeStretches`, then 35 days, then 2 weeks, then this week.

```js
tick({},[{terminal:"t1",ticket:"ENG-1"}],1000)   // → {open:{t1:{start:1000,ticket:"ENG-1"}},done:[]}
tick({t1:{start:1000,ticket:"ENG-1"}},[{terminal:"t1",ticket:"ENG-1"}],61000) // → {open:{t1:{start:61000,ticket:"ENG-1"}},done:[{start:1000,end:61000,ticket:"ENG-1",terminal:"t1"}]}
covered([[0,10000],[5000,15000],[20000,21000]],0,100000) // → 16        covered([[0,10000]],4000,6000) // → 2
// N=L(2026,11,4,12,0), h=3600000: totals([{start:N-2*h,end:N-h,ticket:"ENG-1",terminal:"a"},{start:N-2*h,end:N-h,ticket:"ENG-1",terminal:"b"},{start:N-30*h,end:N-29*h,ticket:"ENG-1",terminal:"a"}],N)
//   .tickets["ENG-1"] → {today:3600,week:7200}; .agents.a → 3600; .days[0] → "2026-11-02"; .week["ENG-1"].slice(1,3) → [3600,3600]
```

## todo-doc.js

```js
export const NEW_FILE = "# To-do\n\n"
export function parse(text: string): Doc              // Doc = {lines: string[]}
export function text(doc): string
export function items(doc): {line: number, done: boolean, text: string}[]
export function add(doc, text: string): Doc           // newlines → one space; empty after trim → same doc
export function set(doc, line, done, text): Doc       // rewrites the line as "- [ ] text" (indentation lost, as upstream)
export function remove(doc, line): Doc
export function place(doc, from, to): Doc
export function order(doc): Doc
export function toggle(doc, line, today: string): Doc // today "YYYY-MM-DD"
export function undated(text: string): string
export function links(text: string, o?: {repo?: string}): {kind: "url"|"ref", label: string, url: string}[]
```
A line index out of range, or one that is not an item for `toggle`, returns the same doc. `links`: `https?://…`; `owner/repo#n` and (with `repo`) `#n` → `https://github.com/<slug>/issues/<n>`.

```js
text(add(parse(NEW_FILE),"first")) // → "# To-do\n\n- [ ] first\n"; adding "second" after it → "# To-do\n\n- [ ] second\n- [ ] first\n"
items(parse("# To-do\n\n- [ ] one\n  - [x] two (done 2026-10-27)\nnotes\n"))[1] // → {line:3,done:true,text:"two (done 2026-10-27)"}
text(toggle(parse("# To-do\n\n- [ ] a\n- [ ] b\n- [x] c (done 2026-10-01)\n"),2,"2026-10-28")) // → "# To-do\n\n- [ ] b\n- [x] a (done 2026-10-28)\n- [x] c (done 2026-10-01)\n"
links("review acme/api#4 and #7",{repo:"acme/web"}) // → [{kind:"ref",label:"acme/api#4",url:"https://github.com/acme/api/issues/4"},{kind:"ref",label:"#7",url:"https://github.com/acme/web/issues/7"}]
```

## queue-doc.js

```js
export function emptyDoc(): QueueDoc                          // {version: 1, queues: {}}
export function normalize(raw: unknown): QueueDoc             // drops what is not {id: string, text: string, at: number}
export function count(doc): number
export function prompt(texts: string[]): string
export function edit(doc, action: string, args: unknown[], now: number): {doc, note, texts: string[]} | {error}
```
- Actions and args as upstream: `add [h, text]`, `edit [h, id, text]`, `remove [h, id]`, `move [h, id, to]`, `clear [h]`, `send [h, id|"all"]`.
- `note`: `"queued" | "nothing-to-add" | "sent" | "nothing-queued" | ""`. `error`: `"no-agent" | "not-in-queue" | "unknown-action"`.
- New id: `q<now>-<length before the add>`. Empty queues are removed from the doc.
- `send` returns the doc without the sent items; the caller restores the previous doc when `hc send` fails.

```js
let r = edit(emptyDoc(),"add",["t3","run the tests"],1);  // r.note "queued"; r.doc.queues.t3 → [{id:"q1-0",text:"run the tests",at:1}]
r = edit(r.doc,"add",["t3","then push"],2);               // second id "q2-1";   edit(r.doc,"add",["t3","  "],3).note → "nothing-to-add"
r = edit(r.doc,"move",["t3","q2-1",0],4); r = edit(r.doc,"send",["t3","all"],5); // → {note:"sent",texts:["then push","run the tests"],doc:{version:1,queues:{}}}
prompt(r.texts) // → "1. then push\n2. run the tests"     prompt(["one"]) // → "one"     edit(r.doc,"remove",["t3","q9"],6) // → {error:"not-in-queue"}
```

## pricing.js and spend.js

```js
// pricing.js: USD per million tokens
export const RATES: {[modelPrefix: string]: Rate}   // Rate = {input, output, cacheRead, cacheWrite, cacheWrite1h?}
export function rateFor(model: string|null, rates = RATES): Rate|null   // lower-cased; exact key, else the longest key that prefixes it
export function cost(tokens: Tokens, rate: Rate): number                // cacheWrite1h rate defaults to cacheWrite
// spend.js
export function ompUsage(record: object): Entry|null
export function claudeUsage(record: object): Entry|null
export function codexTotal(record: object): Tokens|null
export function codexDelta(prev: Tokens|null, total: Tokens): Tokens    // per field max(0, total - prev); total below prev → total
export function price(entry: Entry, rates = RATES): Entry               // keeps a non-null usd, else cost() or null
export function summarize(entries: Entry[], now: number): Report
```
- `Entry = {tool: "omp"|"claude"|"codex", model: string|null, at: number|null, tokens: Tokens, usd: number|null, key: string|null}`. Callers count each non-null `key` once per file.
- `ompUsage`: `type:"message"` with `message.role === "assistant"` and an object `message.usage`, or `type:"model_usage"` with `usage`. `usd = usage.cost.total ?? null`. `at` = `Date.parse(record.timestamp)` for a string, else `message.timestamp` when a number.
- `claudeUsage`: `type:"assistant"` with `message.usage`, sidechain records included (review fix: Claude Code 2.1.311 writes subagent replies only to `<session>/subagents/agent-<id>.jsonl`, so skipping `isSidechain` dropped subagent spend). `key = message.id ?? null`. `cacheWrite1h = cache_creation.ephemeral_1h_input_tokens ?? 0`; `cacheWrite = cache_creation.ephemeral_5m_input_tokens ?? cache_creation_input_tokens`. Side calls listed only in `cost-state` records (e.g. small-model helpers, ~0.3% of a session) are not counted.
- `codexTotal`: `type:"event_msg"`, `payload.type === "token_count"` → `input = input_tokens − cached_input_tokens`, `cacheRead = cached_input_tokens`, `output = output_tokens`.
- `Report = {today: Sum, week: Sum, days: ({date} & Sum)[7], byTool: {omp: Sum, claude: Sum, codex: Sum}, byModel: ({model} & Sum)[], unpriced: {model, tokens}[]}`. `Sum = {usd, tokens}`; `tokens` is the sum of all five fields. The week is Monday to Sunday local, holding `now`; entries with `at === null` are left out.
- Seed rows of `RATES`, taken from OMP's own cost fields on this Mac: `"claude-opus-5-5": {input:4, output:20, cacheRead:0.2, cacheWrite:5, cacheWrite1h:8}` and `"gpt-6.2-astra": {input:8, output:40}`. The `cacheWrite: 5` value is [INFERENCE]. T13 completes the table. Tests always pass their own `rates`.

```js
const R = {"claude-opus-5":{input:1,output:1,cacheRead:1,cacheWrite:1},"claude-opus-5-5":{input:4,output:20,cacheRead:0.2,cacheWrite:5,cacheWrite1h:8}};
rateFor("claude-opus-5-5-20261001",R) // → R["claude-opus-5-5"]          rateFor("mystery",R) // → null
cost({input:4,output:659,cacheRead:0,cacheWrite:0,cacheWrite1h:139830},R["claude-opus-5-5"]) // ≈ 1.131836 (within 1e-9)
ompUsage({type:"model_usage",timestamp:"2026-11-18T06:09:11.820Z",model:"claude-opus-5-5",usage:{input:1055,output:32,cacheRead:139830,cacheWrite:0,cost:{total:0.032826}}})
// → {tool:"omp",model:"claude-opus-5-5",at:Date.parse("2026-11-18T06:09:11.820Z"),tokens:{input:1055,output:32,cacheRead:139830,cacheWrite:0,cacheWrite1h:0},usd:0.032826,key:null}
price(claudeUsage({type:"assistant",timestamp:"2026-11-17T01:00:00.000Z",message:{id:"msg_1",model:"claude-opus-5-5",usage:{input_tokens:2,output_tokens:293,cache_read_input_tokens:13157,cache_creation_input_tokens:26058,cache_creation:{ephemeral_1h_input_tokens:26058,ephemeral_5m_input_tokens:0}}}}),R)
// → key "msg_1", tokens {input:2,output:293,cacheRead:13157,cacheWrite:0,cacheWrite1h:26058}, usd ≈ 0.2169634
codexTotal({type:"event_msg",payload:{type:"token_count",info:{total_token_usage:{input_tokens:1000,cached_input_tokens:400,output_tokens:50}}}}) // → {input:600,output:50,cacheRead:400,cacheWrite:0,cacheWrite1h:0}
```

## routine-file.js

```js
export const TRIGGERS: {[word: string]: string[]}   // review→[review_requested] approved changes→[changes_requested] opened→[pr_opened] merged ci-failed→[ci_failed] ci-passed→[ci_passed]
export function frontMatter(text: string): {fields: [string, string][], body: string}
export function setField(text: string, key: string, value: string): string   // review fix: in place — sets the key's last line (spelling and colon spacing kept), "" removes every line with the key, a new key goes before the closing `---` with the file's line ending; comments, blanks, unknown keys, CRLF and the body stay byte-for-byte; multi-line values are joined onto one line
export function parseWhen(text: string): When | {error: string, detail?: string}
export function nextAfter(when: When, after: number): number|null     // cron only; strictly after; local time
export function lastDue(when: When, after: number, now: number): number|null   // last due time in (after, now], searched backward from now (no step cap)
// DST (review fix): results always keep after < t ≤ now in real time; a skipped wall-clock minute runs once at the first minute after the gap; a repeated hour runs once, at its first occurrence.
export function setsOff(when: When, event: {kind: string, title: string}): boolean
export function describeWhen(when: When | {error}, text: string): {code: string, vars: object}
export function parseRoutine(slug: string, path: string, text: string, o: {home: string}): Routine
export function slugFor(name: string, taken: string[]): string
export function newFile(o: {name: string, when: string, cwd?: string, body: string}): string
```
- `When = {kind:"manual"} | {kind:"every", secs} | {kind:"cron", crons} | {kind:"on", trigger, kinds, words}`; `crons` is opaque to callers.
- `parseWhen` errors: `when-unknown`, `when-duration` (under a minute or unparsable), `when-time`, `cron-fields`, `cron-field`, `on-unknown`, `on-unavailable` (an upstream trigger that needs cockpit: `ticket assigned live release release-ok release-moved release-failed alert error`).
- `on any` covers every kind of `TRIGGERS`.
- `describeWhen` codes: `manual every-min every-hour every-day cron daily weekdays weekends days on error`; `vars` carries `n`, `times`, `days`, `expr`, `trigger`, `words`, `error`.
- `Routine = {slug, path, name, whenText, when, run: "agent"|"shell", agent, body, cwd, model, tools: string[], mode, budget: number|null, timeout, notify: "always"|"failed"|"never", paused, worktree, catchUp}`. Defaults: `timeout` 30 (minutes), `catchUp` 720 (minutes). `cwd` has a leading `~` replaced by `home`. Field parsing follows upstream `Routine::parse`.
- `slugFor`: up to 6 words split on `/[^\p{L}\p{N}]+/u`, lower-cased, joined with `-`; no words → `routine`; taken → `-2`, `-3`, …

```js
nextAfter(parseWhen("daily 09:00"),L(2026,10,29,8,59)) // → L(2026,10,29,9,0);  after L(2026,10,29,9,0) → L(2026,10,30,9,0)
nextAfter(parseWhen("weekdays 9:00, 17:30"),L(2026,10,30,18,0)) // → L(2026,11,2,9,0)    nextAfter(parseWhen("cron */15 9-17 * * 1-5"),L(2026,10,29,17,50)) // → L(2026,10,30,9,0)
nextAfter(parseWhen("cron 30 6 13 * 5"),L(2026,10,29,12,0)) // → L(2026,10,30,6,30)      nextAfter(parseWhen("every 30m"),L(2026,10,29,12,0)) // → null
lastDue(parseWhen("daily 09:00"),L(2026,10,27,10,0),L(2026,10,29,12,0)) // → L(2026,10,29,9,0);  with after L(2026,10,29,9,0) → null
parseWhen("every 10s") // → {error:"when-duration",…}   parseWhen("cron 0 9 * *") // → {error:"cron-fields"}   parseWhen("on alert") // → {error:"on-unavailable",…}   parseWhen("") // → {kind:"manual"}
setField("---\nname: x\nwhen: hourly\n---\n\nDo it.\n","paused","true") // → "---\nname: x\nwhen: hourly\npaused: true\n---\n\nDo it.\n";  setField("Do it.","when","hourly") → "---\nwhen: hourly\n---\n\nDo it.\n"
const r = parseRoutine("morning-sweep","/r/morning-sweep.md","---\nname: Morning sweep\nwhen: weekdays 09:00\ncwd: ~/work\ntools: Read, Bash(gh pr list:*)\nmodel: sonnet\nbudget: $0.50/week\nnotify: failed\n---\n\nSum up my PRs.\n",{home:"/Users/u"});
// r.name "Morning sweep", r.body "Sum up my PRs.", r.cwd "/Users/u/work", r.tools ["Read","Bash(gh pr list:*)"], r.budget 0.5, r.timeout 30, r.notify "failed", r.run "agent", r.catchUp 720
slugFor("Sum up my PRs!",[]) // → "sum-up-my-prs";  with taken ["sum-up-my-prs"] → "sum-up-my-prs-2"
```

## routine-sched.js

```js
export const TICK_MS = 15000, ON_TIME_MS = 120000, KEEP_RUNS = 20, EVENT_GAP_MS = 1200000, KILL_AFTER_MS = 10000, WEEK_MS = 604800000, LEASE_MS = 3 * TICK_MS  // EVENT_GAP_MS > gh MAX_BACKOFF_MS (15 min) + margin; marks[slug].events keys are "<kind> <PR url>" (review fix)
export function emptyState(): State
export function round(state, routines: Routine[], now, o?: {events?: GhEvent[], finished?: Finished[], maxParallel?: number, owner?: string, hold?: boolean}): Round  // owner: this scheduler instance's random token (review fix r4); a finished entry with `id` ends only that run; hold: records finished entries and starts nothing (queued jobs wait)
export function runNow(state, slug): {state, ok: boolean}                 // ok false when it runs or waits already
export function requestStop(state, slug, now): {state, stop: Stop|null}  // marks the run `stopping` only; the leader's next round emits the stop
export function started(state, slug, info: {address: string, worktree?: object}): State
export function startFailed(state, slug, now, error: string): State      // running → a record {ok:false, code:null, summary:"", error}
export function forget(state, slug, now?): State                         // a running run stays as `forgotten` + `stopping`; its finish leaves no record, only `drop`
export function lead(state, owner, now): {state, ok: boolean}           // review fix: takes or renews leader {owner, until: now + LEASE_MS}; ok false while another owner's lease is unexpired; taking over stores leaderBefore {owner, until}
export function resign(state, owner): State
export function offerEvents(state, events, now): State                  // review fix: non-leaders park GitHub events in pendingEvents (one per kind+key within EVENT_GAP_MS, at most MAX_PENDING_EVENTS = 100); round consumes them before o.events and deletes the list
export function spentWeek(state, slug, now): number
export function nextRuns(routine, state, now, n = 3): number[]
export function normalizeState(raw): State  // review fix r5: complete state whose slug tables have no prototype
```
- `State = {version: 1, ticked?: number, tickedBy?: string, leader?: {owner, until}, marks: {[slug]: {seen, fired, over?, events?}}, running: {[slug]: Running}, queued: Queued[], runs: {[slug]: Record[]}, costs: {[slug]: {at, usd}[]}}`. `costs` (review fix, additive) keeps 7 days of run costs per routine, separate from the 20 displayed `runs`; the weekly budget reads it. A state without `costs` rebuilds it from its records; `emptyState()` returns `costs: {}`. `ticked` (review fix r3) is the time of the last round and `tickedBy` (r4) the owner token of the instance that ran it; a round trusts `ticked` only when `tickedBy === o.owner`, so the first round of every instance counts as a restart.
- Lease safety (review fix): every tick first commits `lead(s, owner, Date.now())`; collection and rounds run only after it, and `holdsLease` uses the current clock with a 5 s margin. Right before each launch, and again after `makeWorktree`, a `confirmClaim` op renews the lease and checks the exact claim (id, owner, no address, not stopping); otherwise the launch is skipped and its worktree removed. A recorded run that is still running is stopped through its receipt and kept (files kept, worktree settled when it ends). An address-less claim is not marked `lost` while its owner is the leader, or is `leaderBefore` within `until + LEASE_MS`.
- Leader lease (review fix): only the instance holding `leader` runs rounds, launches, stops and cleans up; each tick commits `lead + round` as one CAS op, so a lost lease makes the round a no-op. Other instances only read and display, and commit user actions (`runNow`, `requestStop`, `forget`) as ops that the leader carries out (it re-ticks within 2 s of a state-file change). `stopService` resigns. A stopping run not yet signalled gets one `stop` (`signalled: true`), then a kill after `KILL_AFTER_MS`; timeouts set `signalled` too. Launch receipts stay in instance memory until a commit settles them: exact claim → attach; claim gone but id in history → completed (files kept, late worktree settled); otherwise orphan (stopped, its own files deleted). Run folders are removed only when empty (`rmdir`).
- Operation replay (review fix, replaces the earlier union merge): every exported function is an operation `state → state`. `sys/routines.js` `commitOp(op)` reads the state file, applies `op`, and compare-and-writes; on a conflict it reads again and re-applies the same op (≤ 5 tries), never merges. A refused write on an unchanged file is a write error: the round fails (no launch, stop or delete); after 3 failures in a row the `routines` store gets `error: {code: "state-write", detail}` plus one toast. The tick round is recomputed on the fresh state, and a start launches only when the committed state still has `running[slug].id === start.id`, `owner === mine` and no address. `why.at` is the occurrence key: an occurrence already queued, running or recorded is never claimed again, whoever owns it.
- Slug tables (`marks`, `running`, `runs`, `costs`, `marks[slug].events`) are prototype-free (`normalizeState`), so slugs such as `constructor` or `__proto__` are plain keys.
- `Running = {id, started, why, event, timeout, owner?, late?, retry?, stopping?, timedOut?, address?, worktree?}`; `id = String(now)` without an owner, `` `${now}-${owner.slice(0,6)}` `` with one (owner tokens are 12 random base36 characters); `owner` = the claiming instance's token.
- `Why = {kind: "schedule"|"interval"|"event"|"manual", at?: number, late?: boolean, title?: string}`. Interval jobs and records carry `at` (on time too). Event prompts carry only the validated event kind and the PR (`owner/repo#n` and URL matching `^https://github.com/<owner>/<repo>/pull/<n>$`), never the title, and say that any GitHub text the agent reads is untrusted data; the routine body decides what to fetch.
- `Finished = {slug, code: number|null, text?: string, usd?: number|null, session?: string|null, isError?: boolean, worktree?: object}`. `sys/routines.js` builds it when `<base>.exit` exists or the run's terminal is gone.
- `Record = {id, started, ended, ok, code, why, summary, cost?, session?, late?, missed?, stopped?, timedOut?, worktree?, error?}`. `ok = code === 0 && !isError && !stopping`. `summary` is the first non-empty line of `text`, at most 160 characters.
- `Round = {state, start: {slug, id, why, event}[], stop: {slug, id, kill: boolean}[], notify: {slug, kind: "ok"|"failed"|"missed"|"over-budget", name, summary}[], drop: {slug, id}[]}`. `drop` lists runs pushed out of the newest 20, whose files the caller deletes.
- Round order: apply `finished`; mark new routines `seen = now`; schedule; listen to `events`; start queued while fewer than `maxParallel` (default 3) run; time out.
- Schedule: the base is `max(seen, fired)`; the latest due time is found backward from `now` (no step cap). A due time is on time when the previous round (`ticked`) came before it and at most `ON_TIME_MS` before `now` (the scheduler kept running). Otherwise (restart, stopped, paused, first round) the routine's catch-up window applies exactly (`never` = 0): within it → one queued run, `late: true` when over 2 min; later → one `missed` record. `every` routines use the same rule with due times `base + k·step`.
- Paused routines and routines whose `when` is an error never queue; a scheduled or event job queued before the pause is dropped without a record when its turn comes; a manual job still starts. A routine marked `unavailable: true` (its file exists but can't be read) neither schedules nor starts and keeps its queued jobs until a read shows the file gone; an unlistable routines folder skips the round entirely.
- A routine with `budget` and `spentWeek ≥ budget − 0.01` drops its queued run and emits `over-budget` once.

```js
const R = (text) => parseRoutine("r","/r/r.md",text,{home:"/h"}), S = (seen) => ({...emptyState(),marks:{r:{seen,fired:0}}});
let a = round(S(L(2026,10,27,10,0)),[R("---\nwhen: daily 09:00\n---\nx")],L(2026,10,29,12,0));
// a.start → [{slug:"r",id:String(L(2026,10,29,12,0)),why:{kind:"schedule",at:L(2026,10,29,9,0),late:true},event:null}]; a.state.marks.r.fired → L(2026,10,29,9,0); a round 15 s later starts nothing
let b = round(S(L(2026,10,27,10,0)),[R("---\nwhen: daily 09:00\ncatch-up: 60\n---\nx")],L(2026,10,29,12,0));
// b.start → []; b.state.runs.r[0] → {id:String(L(2026,10,29,9,0)),started:L(2026,10,29,9,0),ended:L(2026,10,29,9,0),ok:false,missed:true,code:null,why:{kind:"schedule",at:L(2026,10,29,9,0)},summary:""}; b.notify[0].kind → "missed"
round(S(1000),[R("---\nwhen: every 30m\n---\nx")],1000+1799999).start // → [];  at 1000+1800000 → one start with why {kind:"interval"}
// timeout: running.r = {id:"1",started:0,timeout:30,…}; round(…, 30*60000+1).stop → [{slug:"r",id:"1",kill:false}]; a round KILL_AFTER_MS+1 later without finished → [{…,kill:true}]
```

## agent-cmd.js

```js
export function adapterOf(command: string[]): "omp"|"claude"|"codex"|null         // basename of command[0]
export function headlessArgv(command: string[], prompt: string, o?: {model?: string, edits?: boolean, sessionDir?: string, readOnly?: boolean}): string[]|null   // null only with readOnly when the command can't enforce it
export function canReadOnly(command: string[]): boolean                           // review fix: false for `{prompt}` templates and unknown programs
export function forkArgv(tool, base: string[], session: string): string[]         // base from resume-tools.baseArgv
export function parseOutput(tool: string|null, r: {out: string, err: string, code: number|null}): {text: string, usd: number|null, session: string|null, isError: boolean}
export function summaryLine(text: string, max = 160): string                       // first non-empty line, leading "#" and spaces cut
export function routinePrompt(routine, o: {why: string, at: string}): string
```
- A command element containing `{prompt}` is filled and nothing is appended. Otherwise the adapter's form applies; an unknown command gets the prompt as its last word.
- Claude: `parseOutput` reads the last JSON line with `type:"result"` (`result`, `total_cost_usd`, `session_id`, `is_error`).
- Others: `text` = trimmed `out`, else trimmed `err`; `usd: null`; `isError = code !== 0`.
- `routinePrompt` = `<body>\n\n---\nlazuli runs this as the routine "<name>" (<whenText>): <why>, at <at>. Nobody is watching: do what it asks without waiting for answers, then reply with what you did or found, its first line a one-line summary.` The caller appends `promptLanguageLine()`.
- `readOnly` (review fix; Inbox plan, Recap, Review walkthrough): only the executable of `command` is kept (extra words such as `--yolo` would undo it) and `edits` is ignored. omp → `-p --tools=read,grep,glob --approval-mode=always-ask` (print mode refuses every write/exec-tier call, MCP included); claude → `--permission-mode plan --tools Read,Grep,Glob --allowedTools Read,Grep,Glob --strict-mcp-config`; codex → `exec --skip-git-repo-check --ignore-user-config --ignore-rules --sandbox read-only`. `aiRun({readOnly:true})` resolves `{ok:false, error:"read-only-unsupported"}` without running when `headlessArgv` returns null. Prompts still mark PR/review/CI text as untrusted data.

```js
headlessArgv(["omp"],"hi",{sessionDir:"/r/s"}) // → ["omp","-p","--session-dir","/r/s","--","hi"]
headlessArgv(["claude"],"hi",{model:"sonnet",edits:true}) // → ["claude","-p","hi","--output-format","stream-json","--verbose","--model","sonnet","--permission-mode","acceptEdits"]
headlessArgv(["codex"],"hi",{edits:true}) // → ["codex","exec","--skip-git-repo-check","--sandbox","workspace-write","hi"]     headlessArgv(["my-agent","--ask","{prompt}"],"hi") // → ["my-agent","--ask","hi"]
forkArgv("claude",["claude"],"S") // → ["claude","--resume","S","--fork-session"]   forkArgv("codex",["codex","-m","x"],"S") // → ["codex","fork","-m","x","S"]   forkArgv("omp",["omp"],"/a.jsonl") // → ["omp","--fork","/a.jsonl"]
parseOutput("claude",{out:'{"type":"system","subtype":"init"}\n{"type":"result","is_error":false,"result":"Done.\\nDetails","total_cost_usd":0.12,"session_id":"s1"}\n',err:"",code:0}) // → {text:"Done.\nDetails",usd:0.12,session:"s1",isError:false}
```

## resume-tools.js

A port of `mods/lstack-herdr/components/lh-resume-tools.js` with the same bodies, plus:
```js
export const LABEL = "lazuli.resume", OLD_LABEL = "lstack-herdr.resume", SENT_WAIT_MS = 30000
export const TOOLS; export function toolOf(t); export function baseArgv(tool, argv); export function resumeArgv(tool, base, session)
export function sessionFrom(tool, stdout); export const quote; export function shellLine(argv, cd = null)
export function encodeRecord(r): string    // {tool, session, argv, cwd, pid, tried: {pid, at, failed}|null}
export function decodeRecord(text): Record|null   // null unless tool known, session and argv non-empty, pid an integer
export function restoreStatus(t, record: Record|null, now): null | "pending" | "sent" | "failed"
```
`restoreStatus`:
- `null` when there is no record, `toolOf(t)` is set, or `t.pid === record.pid`.
- With `record.tried?.pid === t.pid`: `"failed"` when `tried.failed` or `now − tried.at ≥ SENT_WAIT_MS`, else `"sent"`.
- Otherwise `"pending"`.

```js
baseArgv("claude",["claude","--model","opus","--resume","abc","fix it"]) // → ["claude","--model","opus"]        baseArgv("claude",["claude","-p","hi"]) // → null
baseArgv("codex",["codex","resume","-m","gpt-5","0199"]) // → ["codex","-m","gpt-5"];  resumeArgv("codex",["codex","-m","gpt-5"],"S") // → ["codex","resume","-m","gpt-5","S"]
shellLine(["omp","--resume","/a b/s.jsonl"],"/w") // → "cd /w && omp --resume '/a b/s.jsonl'"
sessionFrom("codex","/x/rollout-2026-11-09T15-51-59-01a1bf13-f7f2-75f1-866c-70931d67a6d4.jsonl\n") // → "01a1bf13-f7f2-75f1-866c-70931d67a6d4"
restoreStatus({pid:9,foreground:{pid:9}},{tool:"omp",session:"/s.jsonl",argv:["omp"],cwd:null,pid:5,tried:{pid:9,at:1000,failed:false}},31000) // → "failed"; at now 2000 → "sent"; with tried:null → "pending"
```

## migrate-plan.js

```js
export function pinsFrom(config: object|null): string[]|null      // .spaces names (strings or {name}) kept if in inbox|todo|routines; .spaces absent or not an array → null (lazuli defaults); a valid list with none kept → [] (review fix: plan emits {op:"pins", pins:[]})
export function queueFrom(doc: object|null): QueueDoc              // "app:<addr>" → "<addr>"; other handles dropped
export function plan(i: Input): {steps: Step[], counts: {todo, routines, pins, queue, labels, cache}}
```
- `Input = {done: boolean, now, home, appHome, todo: {exists, targetExists}, routines: {names: string[], existing: string[]}, config: object|null, queue: {doc: object|null, targetExists}, terminals: {address: string, labels: object}[], cacheExists: boolean, pendingMachines: string[]}`.
- `Step` is one of `{op:"copy", from, to}`, `{op:"write-json", to, value}`, `{op:"pins", pins}`, `{op:"label", address, key, value, clear}`, `{op:"rm", path}`, `{op:"marker", to, value}`.
- Order: to-do, routines (sorted names; dot files and existing targets skipped), pins, queue (only when it has items and the target is absent), labels, rm, marker.
- Paths: `<home>/.config/cockpit/…` → `<appHome>/data/lazuli/…`; rm path is exactly `<home>/.cache/lstack-herdr`.
- Marker value: `{version: 1, at: now, counts, pendingMachines}`.
- `done: true` → `{steps: [], counts: all 0}`. No value from `config` other than the pin names appears anywhere in the plan.

```js
pinsFrom({spaces:["inbox","terminal","todo",{name:"notes"},"meetings","routines"],token:"sekret"}) // → ["inbox","todo","routines"]     pinsFrom({}) // → null
queueFrom({version:1,queues:{"app:t3":[{id:"q1-0",text:"a",at:1}],"w1:p2":[{id:"q2-0",text:"b",at:2}]}}) // → {version:1,queues:{t3:[{id:"q1-0",text:"a",at:1}]}}
plan({done:false,now:5,home:"/h",appHome:"/h/.config/herdr-app",todo:{exists:true,targetExists:false},routines:{names:[],existing:[]},config:null,queue:{doc:null,targetExists:false},terminals:[{address:"t2",labels:{"lstack-herdr.resume":"X"}}],cacheExists:true,pendingMachines:[]}).steps
// → [{op:"copy",from:"/h/.config/cockpit/todo.md",to:"/h/.config/herdr-app/data/lazuli/todo.md"},{op:"label",address:"t2",key:"lazuli.resume",value:"X",clear:"lstack-herdr.resume"},{op:"rm",path:"/h/.cache/lstack-herdr"},{op:"marker",to:"/h/.config/herdr-app/data/lazuli/migrated.json",value:{version:1,at:5,counts:{todo:1,routines:0,pins:0,queue:0,labels:1,cache:1},pendingMachines:[]}}]
```

## paths.js

```js
export const MAX_EDIT = 400000
export function kindOf(name: string): "md"|"html"|"pdf"|"svg"|"image"|"text"   // by extension, case-insensitive
export function modesFor(kind, o?: {remote?: boolean}): ("edit"|"split"|"preview")[]
export function defaultMode(kind, o?): string|null
export function nextMode(kind, mode, o?): string|null       // Edit → Split → Preview → Edit over the available modes
export function normalize(path: string): string              // resolves "." and "..", collapses "//", no trailing "/"
export function fileKey(file: string, on?: string|null): string   // (on ?? "") + ":" + normalize(file)
export function basename(path): string; export function dirname(path): string
export function tilde(path: string, home: string): string
export function tabName(file: string, o: {preview: boolean, dirty: boolean}): string
export function invalidName(name: string, siblings: string[]): null | "empty"|"dots"|"slash"|"taken"
export function editability(o: {text: string, writable: boolean, on?: string|null}): {readOnly: boolean, reason: null|"remote"|"too-large"|"nul"|"not-writable", text: string}
```
- Extensions: `md markdown` → md; `html htm` → html; `pdf`; `svg`; `png jpg jpeg gif webp` → image; anything else → text.
- Remote: md and text keep their modes; html and svg → `["edit"]`; pdf and image → `[]` (info card).
- `editability` reasons are checked in the order listed in the type; `too-large` cuts `text` to `MAX_EDIT` characters.
- A file that cannot be read as text is "binary" for the caller (`file/model.js`), not for `kindOf`.

```js
kindOf("README.MD") // → "md"   kindOf("a.tar.gz") // → "text"   modesFor("pdf") // → ["preview"]   modesFor("html",{remote:true}) // → ["edit"]   defaultMode("md") // → "split"   defaultMode("html") // → "preview"
nextMode("md","preview") // → "edit"   nextMode("text","edit") // → "edit"   fileKey("/a/b/../c.md",null) // → ":/a/c.md"   fileKey("/a/c.md","vps") // → "vps:/a/c.md"
tabName("/a/c.md",{preview:true,dirty:false}) // → "◦ c.md";  dirty:true → "● c.md";  both false → "c.md"
invalidName("a/b",[]) // → "slash"   invalidName("..",[]) // → "dots"   invalidName(" ",[]) // → "empty"   invalidName("x",["x"]) // → "taken"   invalidName("ok.md",["x"]) // → null
```

## files-drop.js

A drop from outside the app (Finder, another app) onto the Files panel copies there (`views/files-tree.js` runs it). Imports `files-drag.js` (`dropInto`, `moveFailure`) and `paths.js` (`basename`) only.

```js
export function dropFolder(place): ""|string|null      // dropInto(null, place): a folder row → it, a file row → its folder, root/end → "", else null (a row without a string path too)
export function dropSources(paths): string[]           // strings only, trailing "/" removed ("/" stays "/"), each once (first kept), order kept; [] for a non-array
export function sourceName(path): string|null          // the last part; null unless absolute and the part is not "", "." or ".."
export function dropRefusal({folder, operable, free}): null|"none"|"readOnly"|"notNow"   // first that applies, in that order; "none" for a non-object
export function copyFailure(r): {key}|{text}           // invalid → files.copy.invalid, inside → files.copy.inside, else moveFailure(r)
export function copyNotice(results): null|{key: "files.failed.copy"|"files.failed.copySome"|"files.failed.copyMore"|"files.copy.writable"|"files.copy.writableMore", vars: {name, done, total, more}, why: {key}|{text}}
export function copyTint(into): null|{into, why: null, droppable: true, refused: false}   // null unless `into` is a string
export function copyArgs(text): [string[], string]|[null, null]   // `files:copy:`'s JSON [paths, into]: paths a non-empty array of strings all starting with "/", into a string; else [null, null]
```
- `dropRefusal`: `"none"` (no folder in view, or a preview copy) is silent; `"readOnly"` (remote, Windows) and `"notNow"` (a name field or an operation open) become `files.copy.<code>` notices, never under an open delete confirm.
- `copyNotice`: null when every item has `ok` and none has a string `writable` (or there is none). `total` = items, `done` = items with `ok`; `name` (the first failure's `from`, last part; "/" as itself) and `why` (`copyFailure`) come from the first failure in input order; `more` = failures − 1. `copy` when `total` is 1, `copySome` for one failure of several, `copyMore` for more. With no failure but items with a string `writable`: `files.copy.writable` when `more` is 0, `files.copy.writableMore` when it is more; `name` the first such item's (same rule), `why` `{text: its writable}`, `more` = such items − 1.
- `copyTint` is drawn as a droppable `dropVerdict`, so `rowTint` and `topTint` tint the folder a copy runs into.
- `views/files-ops.js` `copyEntry(from, intoDir, on)` (both absolute) → `{ok: true, to} | {ok: true, to, writable: why} | {invalid: true} | {taken: true} | {missing: true} | {inside: true} | {failed: why}`; `invalid` runs nothing. `writable`: the copy of a read-only folder is complete under its name but could not be made read-only again (`why`: chmod's first line without the program). It copies into a holding folder `.lazuli-copy-<16 hex>` inside `intoDir` and puts the copy under its name with the rename steps, so nothing is overwritten and no partial copy has the final name. The script works from inside that folder (`cd -P`) and cleans up only what it made there; the folder itself goes by `rmdir` alone. The rename steps (shared with rename and move) put a file there by `link`, or, on a volume without hard links, by renaming it in one rename(2) onto an empty file made under noclobber (O_EXCL), so files copy there as folders do.
- `copyEntries(sources, intoDir, on, each = null)` → `[{from, ...answer}]` in order, going on past failures; `each(item, index)` after every item; never throws.
- Command `lazuli.files:copy:<JSON [paths, into]>` (read by `copyArgs`) does what a drop of `paths` on folder `into` ("" the top level) does. Every path must be absolute: one relative path, malformed JSON or any other shape copies nothing.

```js
dropSources(["/a/", "/a", 2, "/"]) // → ["/a", "/"]   sourceName("/a/b") // → "b"   sourceName("/a/..") // → null   dropFolder({kind: "row"}) // → null
dropRefusal({folder: true, operable: false, free: true}) // → "readOnly"   copyFailure({inside: true}) // → {key: "files.copy.inside"}
copyNotice([{from: "/a", ok: true}, {from: "/b/x", taken: true}]) // → {key: "files.failed.copySome", vars: {name: "x", done: 1, total: 2, more: 0}, why: {key: "files.name.taken"}}
copyArgs('[["/tmp/a"],""]') // → [["/tmp/a"], ""]   copyArgs('[["/tmp/a","relative"],""]') // → [null, null]   copyArgs('[[],"lib"]') // → [null, null]   dropRefusal(null) // → "none"
```

## tab-drag.js

Move by drag in the tab row (`views/tabs.js` runs it; `views/panels/tab-ghost.js` draws the dragged tab, opaque with an accent ring). Imports `files-drag.js` only and re-exports its `DRAG_PX` and `startsDrag`: a left press on a tab arms a drag that starts once the pointer is `DRAG_PX` (4) from the press with the button still down. While it runs the tab's own slot is not drawn: the other tabs make room for it with an empty gap where it would land, and any left release moves it there. Sizes are logical px: event positions, event bounds and `on_size_change` sizes are window px, divided by `zoom()`; layout lengths and the scroll handle's `offset()`/`viewport_size()` are logical already. The ghost's place counts from the tab row's top left corner, the insertion rule from the start of the tab list's content.

```js
export { DRAG_PX, startsDrag } from "./files-drag.js"
export function grabOf(event, zoom): null|{dx, dy, w}                     // where a left press on the tab took it, logical px
export function ghostPlace(point, grab, box: {left, right, height, ghost}, zoom, last = null): null|{x, y}   // the dragged tab's place, whole logical px
export function insertionIndex(center, widths, gap): number|null         // the gap's index among the other tabs, 0..widths.length
export function moveIndex(fromId, k, tabs): number|null                   // 1-based `index` for `tab.move`: k + 1
export function dragOrder(tabs, fromId, k): Array<tab|null>              // the row as drawn during the drag; null is the gap
```
- `grabOf`: `event` is a MouseButtonEvent on the tab element (window px). `dx = local_position.x / zoom`, `dy = local_position.y / zoom`, `w = bounds.width / zoom` (the host's ElementBounds `{x, y, width, height}`; `bounds.size.width` when `bounds` has no `width`). Null when `zoom` is not a finite number > 0, a needed number is missing or not finite, or `w <= 0`.
- `ghostPlace`: `point` is the pointer in window px against the row (the row root's `on_window_mouse_move` `local_position`; only `point.x` is read); `grab` from `grabOf` (`dx` and `w` read); `box`, logical px in row coordinates: `[left, right]` the span the tab may cover (the tab list's visible part: the row's left padding to it plus the list's viewport width), `height` the row's, `ghost` the tab's (`TAB_HEIGHT`). `x = round(point.x / zoom − grab.dx)` clamped to `[box.left, max(box.left, box.right − grab.w)]`; `y = max(0, round(box.height − box.ghost))`, the tab line. Null when `zoom` is not a finite number > 0, `point.x`, `grab.dx`, `grab.w`, `box.left`, `box.right`, `box.height` or `box.ghost` is missing or not finite, or the place equals `last` (`{x, y}`), so the tab gets new props only when it moves a whole pixel.
- `insertionIndex`: `center` (c) is the dragged tab's center in the tab list's content, `pointerX / zoom − grab.dx + grab.w / 2 − left + scroll.offset().x` (`left` the row root's left padding, where the list starts); `widths` the other tabs' slot widths in order; `gap` (G) the dragged tab's slot width. With `p_i = w_0 + … + w_{i−1}`, the count of i with `p_i + w_i / 2 < c − G / 2` (it grows with c, so it is also the first i where that fails; no state). Null when `center` or `gap` is not finite, `gap < 0`, `widths` is not an array, or a width is not a finite number ≥ 0.
- `moveIndex`: `tabs` is the active space's tab list (objects with `id`). An integer `k` is first clamped to `[0, tabs.length − 1]` (the others' count), as `dragOrder` clamps it, so the drop goes where the gap is drawn even after another tab closed mid-drag. Then `k + 1`, the 1-based place the tab ends at; null when `tabs` is not an array, `fromId` is not a non-empty string that is an id in `tabs`, `k` is not an integer, or the clamped `k` is `fromId`'s index (nothing moves).
- `dragOrder`: `tabs` without the `fromId` tab, with `null` inserted at `k` clamped to `[0, others.length]`; the tab objects are `tabs`' own, in order. A copy of `tabs` when `fromId` is not a non-empty string that is an id in `tabs` or `k` is not an integer; `[]` when `tabs` is not an array.

```js
grabOf({local_position: {x: 20, y: 10}, bounds: {x: 5, y: 0, width: 100, height: 35}}, 2) // → {dx: 10, dy: 5, w: 50}
ghostPlace({x: 300}, {dx: 10, w: 50}, {left: 20, right: 420, height: 46, ghost: 35}, 2) // → {x: 140, y: 11}   with last {x: 140, y: 11} → null
insertionIndex(35, [20, 20], 10) // → 1   insertionIndex(35.01, [20, 20], 10) // → 2   insertionIndex(0, [], 10) // → 0
moveIndex("a", 2, [{id: "a"}, {id: "b"}, {id: "c"}]) // → 3   moveIndex("a", 9, [{id: "a"}, {id: "c"}]) // → 2   moveIndex("a", 0, [{id: "a"}, {id: "b"}]) // → null
dragOrder([a, b, c], "a", 1) // → [b, null, c]   dragOrder([a, b, c], "x", 1) // → [a, b, c] (a copy)
```

## tab-swipe.js

The tab row's wheel and swipe steps for pixel deltas (`views/tabs.js` `wheel`; a line delta steps one tab per notch there and does not come here). Imports nothing. The direction comes from the gesture's gathered amount, not the last event's, so a late event without movement never steps back.

```js
export function swipeStep(swipe: {acc, steps, at, last}, dy, phase, now): {swipe: {acc, steps, at, last}, step: -1|0|1}
```
- `swipe` is the previous state: the amount gathered, the steps taken in the gesture, the last event's time and the last step's time; a missing or not finite field counts as 0. The result's `swipe` is a new object; the input is never mutated.
- `dy` not a finite number or 0, or `now` not a finite number: ignored, `{swipe: <the input state, fields normalized>, step: 0}`.
- A new gesture (`acc = 0`, `steps = 0`) when `phase === "started"`, `now − at > 250` or `dy × acc < 0`. Then `at = now`, `acc += dy`, `need = steps ? 60 : 20`.
- `|acc| < need` or `now − last < 100`: `step` 0 (the new `acc` and `at` kept). Else `dir = sign(acc)` (before subtracting), `acc −= dir × need`, `steps += 1`, `last = now`, `step = dir`. `views/tabs.js` runs `tab.prev` for 1 and `tab.next` for −1.

```js
swipeStep({acc: 0, steps: 0, at: 0, last: 0}, 25, "started", 1000) // → {swipe: {acc: 5, steps: 1, at: 1000, last: 1000}, step: 1}
swipeStep({acc: 65, steps: 1, at: 1000, last: 1000}, 0, undefined, 1150) // → {swipe: {acc: 65, steps: 1, at: 1000, last: 1000}, step: 0}
swipeStep({acc: 65, steps: 1, at: 1000, last: 1000}, 1, undefined, 1150) // → {swipe: {acc: 6, steps: 2, at: 1150, last: 1150}, step: 1}
```

## tabs-reg.js

```js
export function findOpen(reg, q: {file, on, space}): string|null          // fid with the same fileKey in that space
export function previewOf(reg, space: string): string|null
export function openPlan(reg, q: {file, on, space, pin: boolean, fid: string, now: number, dirty?: string[]}): Plan
export function pin(reg, fid): Reg; export function setMode(reg, fid, mode): Reg
export function bind(reg, fid, ids: {space, tab, pane}): Reg
export function claim(reg, fid, tabs: string[]): string|null               // first tab no other fid holds
export function sweep(reg, liveTabs: string[], misses: {[fid]: number}, now): {reg, misses}
```
- `Reg = {[fid]: {file, on, preview, mode, space, tab, pane, at}}`, the value of `shared("lazuli.tabs")`.
- `Plan` is one of:
  - `{action: "select", fid}` when the file is open in that space.
  - `{action: "retarget", fid, reg, name}` when `pin` is false and the space has a preview tab that is not in `dirty`.
  - `{action: "new", fid, reg, name, props: {view: "file", fid, file, on, preview}}`.
- New and retargeted entries get `mode: null` (the kind's default) and `at: now`.
- `sweep`: an entry whose `tab` is not live gets one more miss and is removed at 2. An entry with `tab: null` is removed once `now − at > 60000`. A live entry's miss count resets.

```js
const reg = {p1:{file:"/a/x.md",on:null,preview:true,mode:null,space:"s1",tab:"T1",pane:"P1",at:1}};
openPlan(reg,{file:"/a/./x.md",on:null,space:"s1",pin:false,fid:"n",now:9}) // → {action:"select",fid:"p1"}
openPlan(reg,{file:"/a/y.md",on:null,space:"s1",pin:false,fid:"n",now:9}) // → {action:"retarget",fid:"p1",name:"◦ y.md",reg:{p1:{...reg.p1,file:"/a/y.md",at:9}}};  with dirty:["p1"] or pin:true → action "new"
openPlan(reg,{file:"/a/y.md",on:null,space:"s2",pin:true,fid:"n",now:9}).props // → {view:"file",fid:"n",file:"/a/y.md",on:null,preview:false}
sweep(reg,[],{},9) // → {reg, misses:{p1:1}};  sweep(reg,[],{p1:1},9) // → {reg:{}, misses:{}}
```

## drafts.js

```js
export const DRAFT_EVERY_MS = 1000
export function draftFile(dir: string, keyHash: string): string            // `${dir}/${keyHash}.json`
export function makeDraft(o: {file, on, baseHash, text, now}): Draft       // {version: 1, file, on, baseHash, text, at}
export function parseDraft(json: string|null): Draft|null
export function shouldWrite(o: {dirty: boolean, text: string, lastText: string|null, lastAt: number, now: number}): boolean
export function decide(draft: Draft|null, disk: {file, on, text: string, hash: string}): {banner: boolean, remove: boolean, baseChanged: boolean}
```
`decide`: no draft, or a draft for another `fileKey` → all false. Draft text equal to disk text → `remove: true`. Otherwise `banner: true` with `baseChanged = draft.baseHash !== disk.hash`.

```js
const d = makeDraft({file:"/a/x.md",on:null,baseHash:"h1",text:"new",now:5}); // → {version:1,file:"/a/x.md",on:null,baseHash:"h1",text:"new",at:5}
decide(d,{file:"/a/x.md",on:null,text:"old",hash:"h1"}) // → {banner:true,remove:false,baseChanged:false};  with hash "h2" → baseChanged:true;  with text "new" → {banner:false,remove:true,baseChanged:false}
shouldWrite({dirty:true,text:"a",lastText:"a",lastAt:0,now:5000}) // → false;  lastText:"b", lastAt:4500 → false;  lastText:"b", lastAt:4000 → true
parseDraft("{bad") // → null
```

## fuzzy.js

```js
export function score(query: string, path: string): number|null   // null unless query is a case-insensitive subsequence
export function rank(query: string, paths: string[], limit = 50): {path: string, score: number, positions: number[]}[]
```
- Higher is better. Tests assert order, never numbers.
- Guarantees: an exact basename beats a basename prefix; a prefix beats another match inside the basename; that beats a match that needs the folder part; contiguous beats scattered.
- Ties: shorter path, then code-unit order.
- Empty query → the first `limit` paths in input order, score 0.

```js
rank("main",["src/domain/index.js","src/main.js","main.js"]).map((r) => r.path) // → ["main.js","src/main.js","src/domain/index.js"]
rank("xyz",["a.js"]) // → []      score("MD","docs/README.md") !== null // → true      rank("",["b","a"]).map((r) => r.path) // → ["b","a"]
```

## md-tree.js

```js
export function parse(text: string): Block[]            // toTree(lexer(text)) with the vendored marked (gfm)
export function toTree(tokens: object[]): Block[]
export function blockKey(raw: string): string            // djb2 of the token's raw text, hex
export function slug(text: string): string               // lower-case; spaces → "-"; drops all but letters, digits, "-", "_"
export function resolveLink(href: string, baseDir: string): {kind: "url", url} | {kind: "file", path, anchor: string|null} | {kind: "anchor", anchor} | {kind: "other"}
```
- Every block has `key`. Types:
  - `heading {depth, id, inlines}`
  - `paragraph {inlines}`
  - `list {ordered, start: number|null, items: {task, checked, blocks}[]}`
  - `blockquote {blocks}`
  - `code {lang: string|null, text}`
  - `table {align: (string|null)[], header: Inline[][], rows: Inline[][][]}`
  - `hr {}`
  - `html {text}`
- `Inline` is `{type:"text", text, bold?, italic?, strike?, code?}`, `{type:"link", href, title, inlines}`, `{type:"image", src, alt, title}` or `{type:"br"}`. Style flags appear only when true. `space` tokens are dropped.
- `resolveLink`: `http(s)` → url; `#x` → anchor; another scheme → other; anything else → file, normalized against `baseDir`.

```js
parse("# Hi **you**\n\nSee [docs](./a.md).\n\n```js\nlet a\n```\n").map(({key, ...b}) => b)
// → [{type:"heading",depth:1,id:"hi-you",inlines:[{type:"text",text:"Hi "},{type:"text",text:"you",bold:true}]},
//    {type:"paragraph",inlines:[{type:"text",text:"See "},{type:"link",href:"./a.md",title:null,inlines:[{type:"text",text:"docs"}]},{type:"text",text:"."}]},
//    {type:"code",lang:"js",text:"let a"}]
resolveLink("./b/c.md#x","/a") // → {kind:"file",path:"/a/b/c.md",anchor:"x"}   resolveLink("#top","/a") // → {kind:"anchor",anchor:"top"}   resolveLink("mailto:x@y","/a") // → {kind:"other"}
```

## lru.js

```js
export function total(entries: {size: number}[]): number
export function evict(entries: {name: string, size: number, used: number}[], cap: number): string[]   // names to delete: oldest `used` first, ties by name, until total ≤ cap
```
```js
evict([{name:"a",size:60,used:1},{name:"b",size:60,used:3},{name:"c",size:60,used:2}],100) // → ["a","c"];  cap 200 → [];  evict([{name:"x",size:500,used:9}],100) // → ["x"]
```

## proto.js

```js
export const MAX_LINE = 1048576
export function utf8Decode(bytes: Uint8Array): string
export function createFramer(max = MAX_LINE): {push(bytes: Uint8Array): {lines: string[], error: null|"line-too-long"}}
export function encode(msg: object): string                                   // JSON.stringify(msg) + "\n"
export function parseReply(line: string): {id, ok: true, value: object} | {id, ok: false, error: {code, message}} | {event: string, value: object} | {bad: true}
export const PDF_OPS: {[op: string]: string[]}   // hello:[token] open:[path] render:[doc,page,width] search:[doc,query] links:[doc,page] outline:[doc] text:[doc,page] close:[doc] ping:[]
export function checkRequest(msg: object): null | "bad-op" | "missing-field"
```
- The framer holds an unfinished line, also across a split multi-byte character. After an error every later `push` returns the same error.
- `value` is the reply without `id`, `error` and `event`.

```js
const B = (s) => new TextEncoder().encode(s), f = createFramer();
f.push(B('{"id":1,"pa')) // → {lines:[],error:null};   f.push(B('ges":3}\n{"id":2}\n')) // → {lines:['{"id":1,"pages":3}','{"id":2}'],error:null}
// g=createFramer(): g.push(Uint8Array.of(0xED,0x95)) → no lines; g.push(Uint8Array.of(0x9C,0x0A)) → {lines:["한"],error:null};  createFramer(4).push(B("12345")) → {lines:[],error:"line-too-long"}
parseReply('{"id":7,"pages":3}') // → {id:7,ok:true,value:{pages:3}}   parseReply('{"id":7,"error":{"code":"not_found","message":"x"}}') // → {id:7,ok:false,error:{code:"not_found",message:"x"}}   parseReply("nope") // → {bad:true}
checkRequest({op:"render",doc:"d",page:1}) // → "missing-field"    checkRequest({op:"zap"}) // → "bad-op"    checkRequest({op:"ping"}) // → null
```

## CLI: `bin/scan.mjs usage` and `sessions`

Both take one optional JSON argument and print one JSON line. They use only `node:` built-ins, so they also run under the relay's Deno runner.

| Item | `usage` | `sessions` |
|---|---|---|
| argv | `node scan.mjs usage ['{"now":ms,"roots":{…},"cache":"/path","rates":{…}}']` | `node scan.mjs sessions ['{"query":"text","limit":200,"roots":{…},"cache":"/path"}']` |
| Defaults | `now` = current time; roots `~/.omp/agent/sessions`, `~/.claude/projects`, `~/.codex/sessions`; cache `~/.cache/lazuli/usage-cache.json` | same roots; cache `~/.cache/lazuli/sessions-index.json`; `limit` 200 |
| stdout | `{version:1, at, ...Report, skipped:{files, zst, unreadable}}` (`Report` of `spend.summarize`) | `{version:1, at, total, sessions:[{tool, id, path, cwd, title, first, last, model}], skipped}` |
| Order, filter | n/a | newest `last` first; `query` matches `title` or `cwd`, case-insensitive substring |
| Field notes | A `.jsonl.zst` rollout is read through `zstd -dc` when that can be spawned; otherwise counted in `skipped.zst`. Subagent files (`agent-*`, OMP child folders) are counted for spend. | `first`, `last` in ms. `id`: OMP header `id`; Claude file stem; Codex UUID from the file name. Resume takes `path` for OMP and `id` for the others. Subagent files are left out. |

Exit codes for both:
- 0: result printed. A missing root gives zero totals or an empty list.
- 2: unknown subcommand or an argument that is not a JSON object; message on stderr, stdout empty.
- 1: anything else, with stdout `{"error":"<message>"}`.

A `roots` key set to `null` skips that tool. Tests pass `roots` and `cache` pointing at fixtures and a temp file.

## CLI: `bin/run-agent.mjs`

`node run-agent.mjs <base>`, where `<base>` is an absolute path without extension: `~/.cache/lazuli/routines/<slug>/<id>` or `~/.cache/lazuli/runs/<id>`.

| File | Writer | Content |
|---|---|---|
| `<base>.cmd` | mod, before the start | `{"version":1,"argv":["…"],"cwd":"/abs","env":{"set":{"K":"V"},"unset":["K"]},"timeoutMs":1800000}` |
| `<base>.pid` | wrapper, right after spawn | `{"pid":123,"pgid":123,"started":ms}` |
| `<base>.out`, `<base>.err` | the command | raw stdout and stderr; created empty at start |
| `<base>.exit` | wrapper, once, through a temp file and rename | `{"code":0,"signal":null,"ended":ms,"timedOut":false,"error":null}` |
| `<base>.txt` | mod, after the end | the text the views show (`parseOutput(...).text`), bounded: whole up to 256 KiB, else the first 64 KiB + "\n…\n" + the last 192 KiB; written via a temp file + `mv`, never through argv |

- The command runs in its own process group with stdin from `/dev/null`.
- `PATH` gets `:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin:$HOME/.claude/local` appended.
- SIGTERM or SIGHUP to the wrapper, or `timeoutMs` passing, sends SIGTERM to the group and SIGKILL 10 s later. The exit file then has `code: null`, the signal name, and `timedOut` set for a timeout.
- A command that cannot start gives `code: null, error: "spawn: <reason>"`.
- Wrapper exit code: 0 whenever `<base>.exit` was written; 2 for a missing argument or an unreadable or invalid `.cmd` (it still writes `.exit` with `error` when it can).

## Node module: `bin/lib/static-server.mjs` (added by Main, 2026-11-19)

Owned by T16; used by `bin/html-view.mjs`. Plain Node (`node:http`, `node:fs/promises`, `node:path`).

```js
export async function startStaticServer(o: {
  root: string,                       // absolute folder; resolved with fs.realpath once at start
  host?: "127.0.0.1",                 // only this value is accepted
  port?: number,                      // default 0 (random free port)
  renderMarkdown?: (text: string, o: {title: string}) => string,  // default: renderPage from ./md-page.mjs
  blockNetwork?: () => boolean,       // review fix: while true, responses carry `Content-Security-Policy: connect-src 'self' http: https: data: blob:` (refuses WebSockets) and shared-worker scripts get `default-src 'self' data: blob:`
}): Promise<{ port: number, origin: string, url(rel: string): string, close(): Promise<void> }>
```

- `origin` is `http://127.0.0.1:<port>`; `url(rel)` percent-encodes each path segment of a root-relative path.
- Binds `127.0.0.1` only.

| Request | Response |
|---|---|
| `Host` header not exactly `127.0.0.1:<port>` | 403, empty body |
| method other than GET or HEAD | 405, `Allow: GET, HEAD` |
| path that, after percent-decoding and `realpath`, is outside `root` (`..`, `%2e%2e`, a symlink leading out) | 404 |
| any path segment starting with `.` (after percent-decoding, before `realpath`: `.git`, `.env`, `%2egit`), the md route included | 404 (review fix) |
| existing file under `root` | 200, file bytes, `Content-Type` from the extension (`.html` → `text/html; charset=utf-8`, `.css`, `.js`/`.mjs` → `text/javascript`, `.json`, `.svg`, `.png`, `.jpg`, `.gif`, `.webp`, `.woff2`, `.wasm`; other → `application/octet-stream`) |
| a directory, including `/` | 404 (no listing, no index fallback) |
| missing file | 404 |
| `GET /__lazuli/md/<rel>` where `<rel>` is a `.md`/`.markdown` file under `root` | 200 `text/html; charset=utf-8`, the body `renderMarkdown(fileText, {title: basename})`; any other `<rel>` → 404. The default renderer passes marked's output through `sanitizeHtml()` (`bin/lib/html-sanitize.mjs`: allowlisted elements/attributes, URLs limited to relative, http(s), `mailto:` on links and `data:image/` on images) and puts a CSP meta first in `<head>` (`default-src 'none'`, scripts only by hash plus the pinned SRI loaders, `connect-src 'none'`), so Markdown content never runs script (review fix, round 3) |
| HEAD | same status and headers as GET, no body |

- Every response carries `Cache-Control: no-store`.
- The server serves disk content only (DESIGN B7); it never caches file bytes.
- `close()` stops listening and destroys open sockets; it resolves when done.

## Unverified items

| # | Item | Who checks |
|---|---|---|
| V1 | Claude Code records carry `timestamp` and `isSidechain` at the top level; subagent records live only under `<session>/subagents/`. Checked against the 2.1.311 binary; this Mac's transcripts had no sidechain records. | T13, on one real line; FixResumeSpend |
| V2 | Codex takes its model from the latest `turn_context` record's `payload.model`; `null` when absent. | T13 |
| V3 | `omp -p` writes a session file under `--session-dir` (the CLI reference documents the flag, not print mode's persistence). If not, C4 falls back to `usd: null` for omp. | T12 |
| V4 | Codex prints its session id on stderr as `session id: <uuid>`; `parseOutput("codex")` returns `session: null` until this is confirmed. | T12 |
| V5 | The exact tail of the reference `decodeRecord` condition (cut off in my read); the contract above states the intended rule. | T13/T14, from `lh-resume-tools.js:147` |
| V6 | marked 18 token field names used by `toTree` (`strong`, `em`, `del`, `codespan`, list `task`/`checked`); the `parse` example is the acceptance check. | T15 (S7) |

## herdr-caffeinate wiring (herdr-caffeinate plan node L1; its contracts C1, C3, C9, C12; DESIGN D3)

herdr-caffeinate is a separate mod in its own repository. lazuli imports nothing from it: it reads the shared key
`herdr-caffeinate.state` (its C3) and runs that mod's `herdr-caffeinate.<command>`s (its C1). Files (its C12):
`core/caffeinate-chip.js`, `sys/caffeinate.js`, `views/status.js`, `views/shell/services.js`, `sys/search.js`,
`core/catalog/shell.{en,ko}.js`, `ui/icons/coffee.svg`, `tests/caffeinate-chip.test.mjs`. `layouts/lazuli.json` is not
changed.

### core/caffeinate-chip.js — pure

```js
export const MOD = "herdr-caffeinate"
export const STATE_KEY = "herdr-caffeinate.state"
export const HOST = {mod: MOD, props: {view: "host"}, kind: "window", frame: "none", key: "herdr-caffeinate.host", width: 2, height: 2, at: {x: 0, y: 0}}   // C9; no `keep`
export const STATUS: {[status: string]: {icon: string, tone: string}}   // starting, off, waiting, on, agent, timer, trigger
export const LID: {[status: string]: {icon: string, tone: string}}      // engaged, external, blocked, unavailable
export const BLOCKED: string[]       // "ac", "battery", "thermal", "unknown", "other-instance"
export const COMMANDS: string[]      // the C1 commands the palette may offer, in order
export function usable(state, openedAt = null): boolean
export function timeLeft(endsAt: number, now: number): {h: number, m: number} | null
export function chip(state, {openedAt = null, now = null} = {}): {status, icon, tone, active, display, left, lid, install}
export function paletteCommands(chip): string[]
export function commandKey(cmd: string): string   // "mode:on" → "mode.on"
```
- `usable`: an object with `v === 1`, a finite `at`, `mode` in off/on/agent/timer and a boolean `active`, and `at >= openedAt` when `openedAt` is a number. Anything else is `starting`: `active: false`, tone `unknown`, `lid: null`, `install: null`, `left: null`, `display: false`.
- Status: active → `trigger` (reason trigger), `timer` (mode or reason timer), `agent` (mode or reason agent), else `on`; not active → `waiting` (mode agent), else `off`. `active` is true exactly for the accent statuses (on, agent, timer, trigger). Every status uses icon `coffee`; tones: starting `unknown`, off `tertiary`, waiting `secondary`, the rest `accent`.
- `lid`: null unless `closedLid.status` is a LID key; then `{status, icon, tone, blocked}`, `blocked` a BLOCKED code for `blocked` (anything else → `unknown`), else null. Icons: engaged/external `lock` (accent/secondary), blocked/unavailable `triangle-alert` (warning). Shown whatever the mode (C10: `external` is reported with the mode Off).
- `display`: `state.display === true && state.active`. `left`: for `timer` only, `timeLeft(endsAt, now)`: whole minutes rounded up, at least 1, as `{h, m}`; null without a finite `endsAt` or `now`.
- `install`: `{sudo, failsafe}` when both are booleans, else null.
- `paletteCommands`: COMMANDS minus `timer:cancel` unless status `timer`, minus `install` unless the install is known and not both parts, minus `uninstall` unless it is known and either part is installed. Timer minutes are the plan's D1 presets (15, 60, 120); lazuli never reads herdr-caffeinate's settings.

```js
chip(null) // → {status:"starting",icon:"coffee",tone:"unknown",active:false,display:false,left:null,lid:null,install:null}
chip({v:1,at:5,mode:"timer",active:true,reason:"timer",display:true,endsAt:65*60000,closedLid:{status:"engaged",blocked:null},install:{sudo:true,failsafe:true}},{openedAt:1,now:0})
// → {status:"timer",icon:"coffee",tone:"accent",active:true,display:true,left:{h:1,m:5},lid:{status:"engaged",icon:"lock",tone:"accent",blocked:null},install:{sudo:true,failsafe:true}}
chip({v:1,at:5,mode:"on",active:true},{openedAt:6}).status // → "starting" (published before the host opened)
paletteCommands(chip(null)) // → ["menu","toggle","mode:on","mode:agent","mode:off","timer:15","timer:60","timer:120","display:toggle","closed-lid:toggle"]
```

### sys/caffeinate.js — service (the status copy's)
- `start(cx)` (from `views/shell/services.js`, after the sidecars; returns at once under `checking()`): looks for `<app home>/mods/herdr-caffeinate/mod.json` with `fs.exists` (a failure counts as absent). Absent: stops there, writing nothing and logging nothing. Present: takes the time, opens `HOST` with `openOverlay` (a copy, so the same key replaces an open host) and stores that time as `openedAt` only once `openOverlay` returned; a throw is logged, `openedAt` stays null so a host from an earlier start that still publishes is shown as it is (review fix), and the chip still shows; then marks itself present, redraws, and starts a 15 s timer that redraws when a running timer's shown minutes change. Log lines (`[lazuli/caffeinate]`, and `debug.log` area `caffeinate`) only once the mod was found.
- `stop()` (services stop): cancels the timer; the host window stays (a layout switch closes it, the next start replaces it).
- `present()`; `view(now)` → `chip(shared(STATE_KEY), {openedAt, now})`, or null when absent (safe in render); `commands(now)` → `paletteCommands(view(now))`, or `[]` when absent.

### views, palette, catalogs, icon
- `views/status.js`: after the queue item, `.when(view)` one more `item` (`st-caffeinate`): `Icon(icon)` 13 px in `toneColor(tone)`; a label in the same tone (`shell.caffeinate.label.<status>`; the timer's minutes left in the code font through `shell.caffeinate.left.{m,h,hm}`; none for starting and off); the lid mark `Icon(lid.icon)` 12 px in its tone. Tooltip and accessibility label: `tip.<status>` (`tip.timer {left}`, `tip.timerOpen` without minutes), `tip.display`, `tip.lid.<status>` (`tip.lid.blocked {reason}` with `blocked.<code>`), `tip.open`, joined with " · ". Click: `run("herdr-caffeinate.menu")`. Absent: the bar draws exactly what it drew before.
- `sys/search.js`: `caffeinateEntries(bound)` after Herdr's: `{id: "caffeinate:<cmd>", kind: "command", group: "herdr", icon: "command", title: t("shell.caffeinate.cmd.<commandKey>"), hint: "herdr-caffeinate", keys: the binding of "herdr-caffeinate.<cmd>" (for `menu` also "mod.open:herdr-caffeinate"), words: "caffeinate <cmd> awake sleep 잠자기 카페인", action: {kind: "command", run: "herdr-caffeinate.<cmd>"}}`. The group is `herdr` because palette group names live in the `palette` catalog, outside C12; the icon is `command` because `views/palette.js` draws only its own icon set.
- Catalog keys (`shell.caffeinate.*`, en and ko, "Caffeinate" English in both): `label.{on,agent,waiting,timer,trigger}`, `left.{m,h,hm}`, `tip.{starting,off,waiting,on,agent,timer,timerOpen,trigger,display,open}`, `tip.lid.{engaged,external,blocked,unavailable}`, `blocked.{ac,battery,thermal,unknown,other-instance}`, `cmd.<commandKey>` for every COMMANDS entry (titles start with "Caffeinate: ").
- `ui/icons/coffee.svg`: Lucide `coffee` at stroke width 1.75, like the rest of the set (ISC, THIRD_PARTY_NOTICES "Lucide").
- `tests/caffeinate-chip.test.mjs`: invalid, stale and `v: 2` states give `starting` with no active styling; each STATUS and LID entry has one icon (file present) and one tone, and a sample state reaches it; minutes left, lid, install and palette rules; every key above exists in both languages.

## herdr-relay chip (ARCHITECTURE §8.1)

lazuli shows whether herdr-relay runs and turns it on and off; it imports nothing from herdr-relay or its mirror mod and
runs only the commands herdr-relay documents (its `docs/INSTALL.md` §9). Files: `core/relay-chip.js`, `sys/relay.js`,
`views/status.js`, `views/shell/services.js`, `sys/search.js`, `sys/state.js` (`PREFIXED` gains `relay:`),
`core/catalog/shell.{en,ko}.js`, `ui/icons/tablet-smartphone.svg`, `tests/relay-chip.test.mjs`,
`tests/relay-service.test.mjs`. `layouts/lazuli.json` and `keys.json` are not changed.

### core/relay-chip.js — pure

```js
export const TERMINAL = "herdr-relay", STATE_DIR = ".herdr/herdr-relay", AUTOSTART_FILE = "autostart.json"
export const ENDPOINT_FILE = "mirror-endpoint.json", REMEMBER_FILE = "relay.json", LOG_FILE = "Library/Logs/herdr-relay.log"
export const LAUNCHER_SUFFIX = "/packages/bridge/bin/herdr-relay", PATH_MAX = 8192
export const GET_ARGS = ["get", "herdr-relay", "--json"], KILL_ARGS = ["kill", "herdr-relay"]
export const VERBS = ["on", "off", "status"]
export const STATUS: {[status]: {icon, tone}}   // on, off, starting, stopping, external, unset, error, unknown
export const LABELED = ["on", "starting", "stopping", "external", "error"]
export const ERRORS = ["exit", "spawn", "timeout", "remember"]
export function launcherConfig(v): {launcher, path} | null
export function autostartState(text | null): {kind: "absent"} | {kind: "ok", config} | {kind: "invalid"}
export function rememberedConfig(text): config | null;  rememberText(config, at): string
export function endpointOf(text): {port, pid} | null;  pidAlive(psResult, pid): boolean
export function reasonOf(execResult): string           // last stderr line, else stdout's, else "exit <code>"; hc JSON → message; ≤200
export function terminalState(execResult | {error}): {kind: "live", address} | {kind: "none", state} | {kind: "unknown", reason}
export function baseOf(obs): "on" | "external" | "unknown" | "off" | "unset" | null
export function chip(obs, {busy, error, device}): {status, base, icon, tone, busy, actions, error, autostart, address, reason} | null
export function paletteCommands(chip): ("on" | "off")[];  allowed(chip, verb): boolean
export function onPlan(obs): config | null;  offPlan(autostart, remembered): {remember, autostartOff}
export function launcherArgs(config, verb): ["PATH=<path>", "/bin/sh", <launcher>, "autostart", verb]
export function settled(verb, obs): boolean
export function labelKey(chip), tipKey(chip), whyKey(error): string | null
```
- `obs` (what `sys/relay.js` read): `{present, terminal, autostart, endpoint, answering, remembered}`. `present`: the
  state folder exists or a launcher is remembered; false → no chip. `answering`: the endpoint's pid runs and its port
  accepts a connection.
- `launcherConfig`: the mirror mod's rules (an absolute launcher ending in LAUNCHER_SUFFIX; a PATH of 1–8192 characters;
  no C0 control or DEL in either). `autostartState`: `v === 1` with such a launcher and PATH is `ok`, null `absent`,
  anything else `invalid`. `relay.json` = `{v: 1, launcher, path, at}`.
- `terminalState`: exit 0 with JSON `state` `live` → live; another state → none; exit ≠ 0 with a JSON error of kind
  `not_found` (stderr) → none; anything else, or hc not running → unknown with `reasonOf`.
- `baseOf`: live → on; not none → unknown; answering → external; a valid autostart.json or a remembered launcher → off;
  else unset.
- `chip`: null for `device` or no base. `busy` ("starting" | "stopping") wins with no actions. `error`
  `{action: "on"|"off", code: ERRORS, detail, seconds, base}` shows as `error` only while `base` equals the current
  settled status. `actions`: on → ["off"], off → ["on"], every other status → []; an error offers its base's.
  Tones: on accent (the only accent status), off and unset tertiary, starting, stopping and external secondary, error
  error (`triangle-alert`), unknown unknown; the rest draw `tablet-smartphone`.
- `offPlan`: valid file → remember its launcher and run `autostart off` with it; invalid file → `autostart off` with the
  remembered launcher (null: skipped); no file → nothing (only `hc kill`). `onPlan`: the file's launcher, else the
  remembered one.
- `settled`: on → live terminal and answering; off → no live terminal (`none`).

```js
chip({present:true,terminal:{kind:"live",address:"t9c"},autostart:{kind:"ok",config},endpoint:null,answering:false,remembered:null})
// → {status:"on",base:"on",icon:"tablet-smartphone",tone:"accent",busy:false,actions:["off"],error:null,autostart:true,address:"t9c",reason:null}
chip({present:true,terminal:{kind:"none",state:null},autostart:{kind:"absent"},endpoint:{port:7781,pid:1},answering:true,remembered:null}).actions // → []
chip(anyObs, {device: true}) // → null
```

### sys/relay.js — service (the status copy's)
- `start(cx)` (from `views/shell/services.js`, after herdr-caffeinate; returns at once under `checking()`): a 2 s timer.
  Each tick: off the Mac (`hostLocal()` false) only `probeHost(cx)`; else, unless a read or an action runs, the window is
  hidden (`window()?.visible === false`) or the last read is under 10 s old, one read: the remembered launcher (once per
  start), `fs.exists(~/.herdr/herdr-relay)`, then together `readTextFile` of autostart.json and mirror-endpoint.json and
  `hc(GET_ARGS)`; when no terminal is live and an endpoint is named, `exec("/bin/ps", ["-p", pid, "-o", "pid="])` and
  `net.connect("127.0.0.1", port)` raced with 2 s (closed at once). An older read never replaces a newer one. A change
  of the settled status is logged (`[lazuli/relay]`, `debug.log` area `relay`).
- `stop()`: cancels the timer; an action in flight finishes and its result is dropped.
- `view()` → `chip(obs, {busy, error, device: !hostLocal()})`, safe in render; `commands()` → its `paletteCommands`;
  `logPath()` → `~/Library/Logs/herdr-relay.log`.
- `command(cx, verb)` (`relay:<verb>`; nothing without the service, under `checking()` or off the Mac): `status` reads
  now (with the port check) and logs it; `on` / `off`, one at a time, read first and act only when `allowed`:
  - off: `offPlan`; `writeTextFile(data/lazuli/relay.json, rememberText, <its current text>)` (a throw → error
    `remember`, nothing else runs); `exec("/usr/bin/env", launcherArgs(config, "off"), {timeout: 60000})`; `hc(KILL_ARGS)`
    (its result only logged); then reads every 1 s until `settled("off")`, at most 15 s.
  - on: `launcherArgs(onPlan(obs), "on")`, then `"run"`, the same way; then reads with the port check until
    `settled("on")`, at most 30 s.
  - A non-zero exit → `{code: "exit", detail: reasonOf}`; a rejected exec → `spawn`; time up → `timeout` with
    `seconds`. The failure is kept with the settled status read after it.

### views, palette, catalogs, icon
- `views/status.js`: after the queue item and before herdr-caffeinate's, `.when(view)` one `item` (`st-relay`): a
  `Spinner` (busy) or `Icon(icon)` 13 px in `toneColor(tone)`, and on a wide bar (≥ 860 px) the words of `labelKey`.
  Tooltip and accessibility label: `tipKey` (`{reason}`: the error's `why.*`, or the unknown status's reason),
  `tip.autostart` while off with autostart.json present, `tip.open`, joined with " · ". Click: `openMenu` (300 px,
  label `menu.label`): heading `menu.heading {state}` (`state.<status>`); after a failure its reason (disabled) and
  `menu.log` (`{kind: "open", url: logPath()}`); each action `menu.on|off` running `lazuli.relay:<verb>`;
  `menu.setup` (unset) or `menu.external` (external), disabled; a separator and `menu.refresh` (`lazuli.relay:status`).
- `sys/search.js`: `relayEntries(bound)` after lazuli's own: `{id: "relay:<verb>", kind: "command", group: "lazuli",
  icon: "command", title: t("shell.relay.cmd.<verb>"), hint: "herdr-relay", keys: the binding of
  "lazuli.relay:<verb>", words: "relay herdr-relay <verb> ipad iphone phone tablet mirror tailscale 릴레이 아이패드 휴대폰",
  action: {kind: "command", run: "lazuli.relay:<verb>"}}` for each of `relay.commands()`.
- Catalog keys (`shell.relay.*`, en and ko; "herdr-relay" and "Relay" English in both): `label.<LABELED>`,
  `tip.{on,off,starting,stopping,external,unset,unknown,autostart,open}`, `tip.error.{on,off}`,
  `why.{exit,spawn,remember}`, `why.timeout.{on,off}`, `state.<status>`, `menu.{label,heading,on,off,refresh,setup,
  external,log}`, `cmd.{on,off}` (titles start with "Relay: ").
- `ui/icons/tablet-smartphone.svg`: Lucide `tablet-smartphone` (lucide-static 1.82.0) at stroke width 1.75 (ISC,
  THIRD_PARTY_NOTICES "Lucide").
- `tests/relay-chip.test.mjs`: the invocations; autostart.json, relay.json, endpoint, `ps` and `hc get` parsing; every
  status from its source with its icon (file present) and tone; source order; actions per status, none for an outside
  bridge, while busy or on a device; the failure's lifetime; the plans and `settled`; every key in both languages.
- `tests/relay-service.test.mjs`: the real `sys/relay.js` on a fake Mac (herdr, net, fs, store and the host probe
  replaced): nothing at all on a device; the exact call order of off (read, save, `autostart off`, `hc kill`, read) and
  on (read, `autostart on`, `autostart run`, read, `ps`, connect); an outside bridge never touched, a stale endpoint
  not counted; unset, absent and unknown; a failure's reason; the 15 s timeout; a failed save stopping before
  `autostart off`; one action at a time; no reads while the window is hidden.

## Assistant (lazuli-assistant plan, its contracts K1–K9; DESIGN E; ARCHITECTURE §13)

Tested with Hermes Agent 0.17.0. Files: `core/acp-wire.js`, `core/assistant-agents.js`, `core/assistant-chat.js`,
`core/assistant-list.js` (pure, under the conventions above), `bin/acp-bridge.mjs`, `sys/acp-client.js`,
`sys/assistant-bridge.js`, `sys/assistant-sessions.js`, `sys/assistant.js`, `views/assistant.js`,
`views/assistant-list.js`, `views/assistant-info.js`, `views/assistant/*.js`, `core/catalog/assistant.{en,ko}.js`, eight
Lucide icons, `tests/fixtures/fake-acp-agent.mjs` with `tests/fixtures/acp/hermes-0.17.0.json`. Changed for it:
`sys/state.js`, `sys/bus.js`, `sys/store.js`, `main.js`, `core/catalog/index.js`, `views/sidebar.js`,
`views/settings.js`, `views/shell/settings-parts.js`, `views/shell/services.js`, `views/files-tree.js`,
`views/panels/files-rows.js`, `sys/notify.js`, `sys/search.js`, `views/gallery.js`, the catalogs `shell`, `settings`
and `palette`, `layouts/lazuli.json`, `keys.json`, `relay/lazuli.profile.json`.

### Wiring (K2, K7)
- `state.js`: `CENTER` ends with `"assistant"`; `COMMANDS["go:assistant"] = status`; `PREFIXED["assistant:"] = self`
  (parsed as `{name:"assistant", arg}`); `KEY.assistantUi = "lazuli.assistant.ui"`; `KEY.assistantOwned =
  "lazuli.assistant.owned"` (the Hermes local sessions the Assistant made, K6 `normalizeOwned`); `DEFAULT_PINS` ends with
  `"assistant"`; `SETTINGS_VERSION = 2`; settings gain `assistant: {folder: string|null, debugAgent: string[]|null}`
  (`folder`: absolute, trailing slashes dropped, else null; `debugAgent`: a non-empty array of non-empty strings as it
  is, else null: one element of another kind or an empty one makes it null, nothing is dropped from it).
  `migratedSettings(raw)` returns the normalized settings when a file below version 2 has its own `pins` array
  without `"assistant"` (that array then gains it once), else null; `store.js` writes such a file back once, through
  `writeTextFile` with the text it read as `expected`.
- `bus.js`: `go:assistant` → `showCenter("assistant")`; `assistant:<verb>` → every copy's `command("assistant:<verb>")`.
- `main.js` `VIEWS`: `assistant`, `assistant-list`, `assistant-info`. `core/catalog/index.js`: area `assistant`.
- Layout ids (ARCHITECTURE §3): `assistant`, `assistant-list`, `assistant-chat`, `assistant-side`, `assistant-info`,
  `assistant-files`; `keys.json` `"cmd-alt-4": "lazuli.go:assistant"`.
- Store `assistant` (`ASSISTANT_STORE`), always set with `snapshot: false`.

### core/acp-wire.js — pure

```js
export const PROTOCOL_VERSION = 1, DISCOVERY_VERSION = 1
export const MAX_LINE_BYTES = 16 * 1024 * 1024, MAX_WRITE_BYTES = 1048576, PING_MS = 10000, READ_TIMEOUT_MS = 30000
export const LOST_AFTER_TIMEOUTS = 3, MAX_PARALLEL_SENDS = 8, AUTH_MS = 5000, HELLO_MS = 5000
export const DISCOVERY_WAIT_MS = 45000, INIT_TIMEOUT_MS = 40000, RING_RECORDS = 4000, RING_BYTES = 8 * 1024 * 1024, IDLE_MIN = 30
export const METHOD        // initialize, session/new, session/load, session/list, session/fork, session/set_model,
                           // session/set_mode, session/prompt, session/cancel, session/update,
                           // session/request_permission, $/cancel_request
export const BYE_REASONS = ["idle", "herdr-gone", "signal", "agent-exit", "shutdown"]
export const START_ERRORS = ["agent-exit", "init-failed", "init-timeout"]
export const SEND_ERRORS = ["auth", "bad-request", "agent-gone", "too-large"]
export function request(id, method, params?), notification(method, params?), result(id, value), rpcError(id, code, message, data?)
export function initialize(id, version = "1")   // protocol 1; clientCapabilities {fs:{readTextFile:false, writeTextFile:false}, terminal:false}; clientInfo lazuli
export const sessionNew(id, cwd), sessionLoad(id, sessionId, cwd), sessionFork(id, sessionId, cwd)   // mcpServers: []
export const sessionSetModel(id, sessionId, modelId), sessionSetMode(id, sessionId, modeId), sessionPrompt(id, sessionId, prompt)
export const sessionCancel(sessionId)           // a notification
export function sessionList(id, cwd, cursor?)
export const permissionSelected(id, optionId), permissionCancelled(id)
export function createIds(nonce): {next(): string, owns(id): boolean}   // "<nonce>:<n>"; the bridge's nonce is "b"
export function fileUri(path): string | null
export function promptBlocks(text, attachments = []): Block[]   // text (when not empty), then one resource_link per absolute path or {path, name?}
export function promptText(blocks): string
export function promptPaths(blocks): string[]   // the local paths of its file:// resource_link blocks
export function classify(msg)   // {kind:"request", id, method, params, sessionId} | {kind:"update", sessionId, update, updateKind}
                                // | {kind:"notification", method, params, sessionId} | {kind:"result", id, result}
                                // | {kind:"error", id, error:{code, message, data?}} | {kind:"invalid"}
export const streamLine(token, since = null, client = null, turns = false), sendLine(token, msg), shutdownLine(token)   // `turns: true` only with since null
export function encodeLine(value): string        // JSON, every non-ASCII unit as \uXXXX, then "\n"
export function writeChunks(line, max = MAX_WRITE_BYTES): string[]
export function parseRecord(value)   // {kind:"agent", seq, at, msg} | {kind:"event", ev, …} | {kind:"reply", ok, error} | {kind:"invalid"}
export function parseDiscovery(text) // {state:"ready", pid, agentPid, port, token, profile, cwd, herdrPid, startedAt, argv} | {state:"failed", pid, code, detail} | {state:"invalid"}
export function discoveryMatches(d, {profile, cwd, herdrPid, argv}): boolean
export function createTracker(now = 0)   // fromClient(msg, t, seq), fromAgent(msg, t, seq), turnRecord(c), turnStarts(), touch(t), running(), runningSessions(), pending(), busy(), lastActivity(), idleExpired(t, idleMs), clear()
export function createStderrFilter({promptLength})   // push(text) → lines, end() → lines
export const AGENT_ERROR_MAX = 1000
export function agentErrorText(line): string | null
export function agentPath(path, home): string        // the agent's PATH: its own entries, then /opt/homebrew/bin, /usr/local/bin, ~/.local/bin, ~/.claude/local; no empty entry
export const PRE_AUTH_BYTES = 65536                  // a first line may grow past this only with its token at its head
export function leadingToken(head): string | null    // the 64-hex token a first line starts with ({"op":…,"token":…), or null
```
- A ready discovery needs a 64-hex `token`, a port in 1–65535, an absolute `cwd` and positive pids; an unknown start
  error code reads as `init-failed`; `argv` is null in a file without one. `discoveryMatches` needs the profile,
  folder, Herdr pid and the whole agent argv equal, so a file without `argv` never matches.
- Discovery pids are informational and useful for liveness checks; neither they nor `argv` authorize an OS signal.
- `parseDiscovery` preserves an optional `launchId` (32 lowercase hex digits) on ready and failed records.
- Tracker: a `session/prompt` request is running until its answer, kept with the last record seq when it went and its
  prompt blocks (`running()` → `[{id, sessionId, at, seq, prompt}]`); when a session's last prompt ends, that session's
  open agent requests end too (Hermes stops waiting after 60 s without saying so); `$/cancel_request` ends one. A
  `session/load` is open until its answer. `turnRecord(c)` is true for a session update of a session with a prompt in
  flight and no load open (a load's updates replay history); `turnStarts()` maps each running session to its oldest
  running prompt's seq. `idleExpired` is true only with nothing running, nothing pending and no message either way for
  `idleMs`.
- Stderr filter: a line `… Prompt on session <id>: <text>` keeps its prefix and becomes `[<n> chars]` (n from
  `promptLength(id)`) or `[redacted]`; the preview's own continuation lines, within its 100 characters and not
  starting a new log record, are dropped. A `conversation turn: … msg=<text>` line keeps what comes before `msg=` and
  becomes `msg=[redacted]`.
- `agentErrorText(line)`: the text of a Hermes `❌ …` line (after an optional `[…]` prefix) or of an `[ERROR]` or
  `[CRITICAL]` log record (after its time and logger name), cut to 1,000 characters with "…"; null for any other line,
  a prompt-preview or turn line included.

```js
promptBlocks("see", ["/tmp/a b.md"]) // → [{type:"text",text:"see"},{type:"resource_link",uri:"file:///tmp/a%20b.md",name:"a b.md"}]
classify({jsonrpc:"2.0",method:"session/update",params:{sessionId:"s",update:{sessionUpdate:"plan"}}}).kind // → "update"
parseDiscovery('{"version":1,"pid":7,"error":{"code":"zap"}}') // → {state:"failed",pid:7,code:"init-failed",detail:""}
```

### core/assistant-agents.js — pure

```js
export const PERMISSION_TIMEOUT_MS = 60000
export const AGENTS   // {hermes, nod}; nod = {id:"nod", name:"Nod", planned:true}
export const AGENT_IDS = ["hermes", "nod"]
export function agentOf(id), isProfileName(s)                 // ^[a-z0-9][a-z0-9_-]{0,63}$
export function agentArgv({bin | debugAgent, profile})        // [bin, "-p", profile, "acp"] or debugAgent ++ ["-p", profile, "acp"]; null for a bad name or no program
export function checkArgv({bin | debugAgent})                 // [bin, "acp", "--check"] or debugAgent ++ ["acp", "--check"]
export function stateDbPath(home, profile), profilesDir(home) // ~/.hermes/state.db for default, else ~/.hermes/profiles/<p>/state.db
export function steerReply(text, agent = "hermes")            // {code: steer-ack|steer-queued|steer-failed, vars} | null
export function parseSlash(text)                              // {name, args} | null (as Hermes reads it: lowercased, leading "/"s dropped)
export function routeText(text, agent = "hermes")             // {route:"model", model} | {route:"queue", text} | {route:"steer", text} | {route:"command", name, resync} | {route:"prompt"}
export function menuCommands(commands, agent = "hermes")      // advertised commands minus steer and queue
```
- Hermes's adapter: commands it answers itself `help model tools context reset compact steer queue version`; hidden from
  the / menu `steer queue`; reloaded after `reset compact`; buttons `allow_once allow_always deny` in that order;
  `lazuli.assistant:allow` answers `allow_once`, `:deny` answers `deny`. Steer answers are matched on the whole chunk,
  anchored at its start (`acp_adapter/server.py:1956-1973`).
- `routeText`: only a command Hermes knows routes; `/model` and `/queue` need an argument; an unknown `/word` is a
  prompt (the model's).

### core/assistant-chat.js — pure (K5)

```js
export const MAX_ITEMS = 2000, MAX_MESSAGE = 400000, MAX_TOOL_TEXT = 20000, EXPIRY_GRACE_MS = 2000, NO_REPLY = "no-reply"
export function emptyChat(key, meta = {}): ChatState
export function reduce(state, event, now): ChatState   // the same object when nothing changed
export function isRunning(state), queueHead(state), canAnswer(state, requestId, now, optionId?), approvalButtons(options, agent)
export function rows(state)   // items in order, each approval card after the item that was last when it came; tool rows carry duration

ChatState {key, profile, sessionId, agent, loaded, stale, title, updatedAt, items[], inflight{}, queue[], queuePaused,
           permissions{}, plan, commands[], models, modes, usage{context, lastTurn, stats}, lastError,
           turn: {reply, error} | null, loading, seq, dropped, unknown}
Item: user{text, attachments, via: prompt|steer|queue|replay} | assistant{text, streaming} | thought{text, streaming}
    | tool{id, title, kind, status, startedAt, endedAt, content[text|diff], locations, replayed} | notice{code, vars}
Permission {toolCallId, title, kind, content, options[{optionId, name, kind}], at, deadline, state: pending|answered|expired|cancelled}
```
Events: `update {update}` (agent and thought chunks, user chunks on replay, `tool_call`, `tool_call_update`, `plan`,
`available_commands_update`, `usage_update`, `current_mode_update`, `session_info_update`, `config_option_update`),
`permission {requestId, toolCall, options, at}`, `permission-answered {requestId, optionId, sent?}`, `prompt-sent {requestId,
kind: prompt|steer|command, text?, attachments?, via?, again?}` (`again`: only the user item, for a running turn
applied again after its history loaded), `prompt-done {requestId, stopReason, usage}`, `prompt-failed {requestId,
error}`, `queued {text}`, `unqueued {chipId}`, `queue-paused`, `queue-resumed`, `queue-flush {requestId, chipId?}`,
`load-start`, `load-aborted`, `loaded {models, modes}`, `model-set {modelId}`, `stats {stats}`, `gap`, `disconnected`, `tick`,
`agent-error {text}` (the bridge's record), `notice {code, vars?}`. Notice codes (catalog `assistant.event.<code>`):
`steer-ack`, `steer-queued`, `steer-failed`, `cancelled`, `stopped`, `failed`, `too-late`, `dropped`, `model-set`, `gap`,
`busy`.

Rules, one test each (`tests/assistant-chat.test.mjs`):
1. A chunk extends the last streaming assistant or thought item of its kind; any other item ends it.
2. `tool_call_update` replaces the fields it carries; duration = `endedAt − startedAt`, null for replayed items.
3. A permission whose `toolCallId` starts with `edit-approval-` puts its diff on the newest unfinished `edit` tool item
   with the same path.
4. `deadline = at + 60000`, `at` being the bridge's receive time; `tick` expires it; `canAnswer` at or after the deadline,
   or for a card no longer pending, is `too-late`, an unknown request or option `not-found`. When a turn ends
   (`prompt-done`, `prompt-failed`) with nothing else running, a card still pending closes as `expired` when
   `now >= deadline - EXPIRY_GRACE_MS` (the agent gave up at its own 60 s, whose clock starts a moment before the
   bridge's receive time), else as `cancelled`. An answer the service checked and sent while the card was open
   (`sent: true`) is the card's answer even when its send's reply comes at or after the deadline (the card may have
   expired meanwhile): `answered` with that option, no `too-late`; a card its turn's end cancelled stays as it is.
5. While a steer is not acknowledged, a chunk that is one of the adapter's steer answers becomes a notice and
   acknowledges it; it never joins an assistant message.
6. Running = any in-flight request not yet acknowledged; `queueHead` is the first chip once nothing is in flight and the
   queue is not paused.
7. `load-start` clears the items and the plan (open approval cards stay); items are `replayed` until `loaded`.
   `load-aborted` leaves the chat stale and clears `loading` without marking a partial history as loaded.
8. `gap` and `disconnected` set `stale` and end streaming.
9. At most 2,000 items (the oldest dropped behind one `dropped` notice), 400,000 characters a message, 20,000 a tool
   text; diffs are kept whole.
10. Unknown update kinds are ignored and counted.
11. A prompt sent while nothing runs starts a turn (`turn`; a steer or command does not). Assistant text, a tool item or
    a permission marks it replied (not while `loading`: a load's updates are history), and `agent-error` keeps its
    newest text (at most 2,000 characters). When it ends with `end_turn` and nothing else runs, a turn not replied adds
    `failed {detail}` with that text, or `NO_REPLY` (drawn as "Hermes ended the turn without a reply; see the bridge
    log"), and sets `lastError`. An `agent-error` that comes within 5 s after a `NO_REPLY` notice that is still the last
    item fills in its detail (stderr and stdout are separate pipes). Hermes ends a failed turn this way: `end_turn`, no
    message, the cause on stderr. `done()` clears `lastError` when the turn ends with a reply, a cancel or a stop once
    nothing in it runs, so a failed request inside it (a refused steer) no longer marks the turn failed.

`approvalButtons(options)` → `{buttons, more}`: buttons are the adapter's button ids that are present, in its order;
`more` keeps every other option in the order Hermes sent it. Never by kind: Hermes sends `allow_session` with kind
`allow_always`.

### core/assistant-list.js — pure (K6)

```js
export const SESSIONS_SQL      // Hermes 0.17.0's ACP listing (docs/spikes/S9/sessions.sql): id, title, first-user preview,
                               // cwd (model_config.$.cwd), model, message_count, started_at, last_active, token and cost columns
export function ownedSessionsSql(ids)   // the same columns and `archived` for the given local ids only (source='local',
                                        // messages; archived ones flagged); cwd from the `cwd` column; only 0.17.0 columns; null when no id is a local one
export const OWNED_MAX = 200
export function isProfileName(s), isSessionId(s)          // session: ^(?:[0-9a-f-]{36}|local-[0-9a-f]{64})$
export function isLocalSessionId(s)                        // ^local-[0-9a-f]{64}$
export function sessionKey(profile, sessionId), parseKey(key)   // "<profile>/<sessionId>" | null
export function normalizeCwd(p, home)                      // trimmed, ~ expanded, . and .. resolved, no trailing /
export function firmlinkShort(path)                        // "/private/tmp/x" → "/tmp/x" (any /private/… path); null otherwise
export function pathsToResolve({folder, home, profiles, local})   // the folder and every row and local cwd, normalized, each once, sorted
export function mapRows(json)       // sqlite3 -json output → [{id, title, cwd, model, messageCount, startedAt, updatedAt, stats, archived}]; "" → []; not an array → null
export function mapSessionList(result)   // session/list → the same rows with model, count and stats unknown, archived false
export function normalizeUi(raw, folder) // {v:1, folder, selected:{agent, profile, session}|null, collapsed:[profile]}; another folder → fresh
export function normalizeOwned(raw)      // {v:1, sessions:[{profile, folder, session, at}]}: local ids only, newest first,
                                         // each profile/session once, folder normalized, at most OWNED_MAX
export function addOwned(raw, {profile, folder, session, at})   // the key with that entry first, or null: malformed or held
export function ownedIds(raw, folder, profile)                  // that profile's local ids made in that folder
export function dropOwned(raw, profile, session)                // the key without that entry, or null when absent
export function heldSelection(ui, owned, folder)                // {profile, sessionId, at}: the remembered selection when it is
                                                                // a local id `owned` holds for that profile in that folder; else null
export function buildList({folder, home, profiles, local, owned?, running, bridges, ui, real?}): ListModel
export function pruneUi(ui, list)   // the selection cleared once its group loaded without error and has no such row

ListModel = {groups:[{agent, profile, visible, collapsed, bridge, running, rows, loading, error?}],
             planned:[{agent:"nod", name:"Nod", planned:true, disabled:true}], pickable:[profile]}
row = {key, profile, sessionId, title, updatedAt, model, messageCount, running, selected, local, stats}
```
- `default` is always present and first, the rest by name; a group is visible when it is `default` or has rows in the
  folder; rows newest first; sessions made in this run (`local`) show until a stored row has them.
- A cwd is in the folder when, normalized, it is the folder's path, or when `real` (`{[normalized path]: resolved
  path}`, `""` for one that did not resolve) maps both to the same non-empty path: a session made in `/tmp/x` belongs
  to a folder kept as `/private/tmp/x`, and the other way round. Whether a short form is the same folder is the
  caller's to check, by resolving both.
- Titles as Hermes makes them: its title, else the first user message cut to 60 characters with "...", else the cwd's
  last part, else "New thread". The service passes rows and `local` with the titles it shows (K4): the agent's newest
  `session_info_update` of this run over a stored row's, and a local session's first prompt line only while it has no
  other title.
- Hermes local sessions (a gateway Hermes stores an editor's thread as `source='local'`, id `local-<64 hex>`, cwd in
  the `cwd` column, AT-25): a row with a local id shows only when `owned` holds it for that profile and the folder
  (normalized), it is not archived, and its cwd is in the folder. `owned` records only what this Assistant made
  (`session/new`, `session/fork` answered with a local id by that profile's bridge in that folder), so another
  editor's, the CLI's, another folder's and another profile's local chats never show, from the database or from
  `session/list`. Sessions made in this run (`local`) show as before, one with a local id not once the profile's rows
  rule it out (that id archived, or its cwd in another folder). Without `owned` the list is exactly the ACP listing.
- The remembered selection (`heldSelection`): the service passes it in `local` when nothing of this run holds it, so
  after a reload it stays listed and selected (and `pruneUi` keeps it) while its group is loading, failed, or lists
  no row for it yet (AT-25 on la-c12: a reload during the chat's first turn read no row for it); once a row lists it
  the row wins, and once the rows rule it out the selection is cleared.

### CLI: `bin/acp-bridge.mjs` (K3)

`node acp-bridge.mjs --profile <name> --cwd <abs folder> --discovery <abs>.json --log <abs>.log --herdr-pid <pid>
--idle-min 30 --agent -- <agent argv…>`. The manager also passes `--launch-id`, `--previous`, `--legacy`,
and `--legacy-previous`; the previous values are SHA-256 fingerprints or `absent`. The standalone form expects
no previous discovery. `--inspect-discovery <current> <legacy>` reads without taking the lock and reports both
texts (`null` only on ENOENT); read errors return a nonzero exit. Non-Darwin hosts require `flock`.

| First client line (within 5 s) | Answer |
|---|---|
| `{op:"stream", token, since, client, turns?}` | `{ev:"hello", seq, bridge:{pid, agentPid, version, profile, cwd, startedAt}, agent:<initialize result>, running:[{id, sessionId, at, seq, prompt}], pending:[{id, method, sessionId, at, seq, msg}]}`, then the records after `since` (or `{ev:"gap", since, first, last}`); with `since` null and `turns: true`, instead each running session's records since its oldest running prompt went (`running[].seq`; outside its history loads; `gap` when the ring no longer holds them); then every agent line as `{seq, at, msg}` |
| `{op:"send", token, msg}` | `msg` to the agent's stdin; `{ok:true}` or `{ok:false, error:{code: bad-request\|agent-gone\|too-large}}`; close |
| `{op:"shutdown", token}` | cancel running sessions, wait up to 3 s, SIGTERM the owned agent group, SIGKILL 2 s later (5 s after a cancel) if the child has not exited, remove the discovery, `bye shutdown`, exit 0 |
| a missing, wrong or late token | `{ok:false, error:{code:"auth"}}`; close (constant-time compare) |
| 64 KiB of a first line without its token at the head (`leadingToken`) | `{ok:false, error:{code:"auth"}}` at once |

Every reply ends its connection, and the bridge destroys it 1 s later (no half-open socket is kept).

- Stream events: `ping` (after 10 s of silence), `replaced` (to the older subscriber: one stream, the newest wins),
  `{seq, at, ev:"dropped", bytes}` (an agent line over 16 MiB), `{seq, at, ev:"agent-error", text}` (after
  `initialize`, a stderr line `agentErrorText` reads; replayed like an agent line, and with the running turns' records
  to a `turns: true` stream when it came while one ran), `agent-exit {code, signal}`, `bye {reason}` with reason in
  `BYE_REASONS`. A line that is not a JSON object is skipped and logged. The replay ring keeps the last 4,000 records or
  8 MiB.
- The discovery file adds `argv`, the agent argv after `--`.
- Files and timings: ARCHITECTURE §13.1–§13.2. Exit codes: 0 after a shutdown, a signal, Herdr gone or idle; 1 when
  the agent exits or the start fails (the discovery file then holds the error); 2 for bad arguments.

### sys/ modules
- `sys/acp-client.js`: `new AcpClient({profile, discovery, nonce, valid?, onRecord, onEvent, onEnd})`; `connect(cx, since,
  {turns, ready})` → `{ok, hello}` or `{error: auth|disconnected|bridge-timeout}` (no `hello` within 5 s); `ready(hello)`
  runs before the first record is handled (a running turn's records follow its hello at once); a record below the seq
  held does not move it back. `send(cx, msg)` → `{ok}` or `{error}`; `request(cx, method, params, {timeoutMs})` →
  `{ok, result}` or `{error}` (`rpc:<code>` for a JSON-RPC error, `bridge-timeout` past the time); `nextId()`;
  `shutdown(cx)`; `close()`; `pid`, `open`, `seq`; `lastLine` (when the read loop last handled a line, pings included);
  `caughtUp(cx, ms)` (resolves once a stream opened `since` a seq has handled the bridge's replay up to its hello seq,
  or after `ms`). The read loop sleeps 1 ms after every 64 lines or 20 ms of work (Herdr's promise-job drain cap,
  ARCHITECTURE 13.3). `onEvent(ev)` gets `gap`, `dropped`, `agent-error`, `agent-exit`, `bye`; `onEnd({reason,
  detail?, bye, agentExit})` runs once when the stream ends; `shutdownBridge(cx, discovery)` stops a bridge without a
  client. `valid()` gates stream setup and ordinary writes just before sending; explicit authenticated shutdown
  can still use the departing discovery after its generation has been invalidated.
- `sys/assistant.js` (K4) bounds: `session/list` 30 s, `session/load` 45 s, `session/new`/`fork`/`set_model` 60 s. A
  stream with no line for 30 s, or an unanswered list or load, is reopened from the last record held; the load then
  tries once more after the replay (no launch); a failed list keeps the rows it had. On each `hello`, a request held in
  flight that `hello.running` does not list fails and its chat turns stale (the selected one loads again). `start(cx)`
  is a no-op on a herdr-relay device; elsewhere, after reconnecting, the chats of a profile with no bridge that still
  hold requests fail them (stale). `ensureBridge(cx, profile, {launch})`: a launch-wanting caller never gets the
  answer of a reuse-only connect in flight; it waits for it. Replacing a same-folder, same-Herdr bridge after a
  missing `hello` or an argv change requires authenticated shutdown and confirmed exit (or confirmed prior exit).
  When exit is uncertain, keep discovery and return retryable `bridge-timeout` without launching. A launch never
  attaches to a live bridge of this profile for another folder: one of this Herdr (`herdrPid` matches) is retired
  the same way first (authenticated shutdown, confirmed exit; unconfirmed: retryable `bridge-elsewhere`, no launch);
  another Herdr's live bridge (either folder) is left alone and nothing starts (`bridge-foreign`). Reuse-only never
  shuts down a bridge. Attach, recovery, callbacks and `open(cx)` are scoped to the current folder generation.
  A delayed `hello` cannot replace the active client; recovery preserves an identity mismatch as `auth`. A
  `replaced` subscriber relinquishes shutdown authority, settles its in-flight turns locally as disconnected,
  and marks its transcripts stale without sending anything to the bridge. Opening again while that instance
  may still be alive returns `disconnected` with the bridge state `off`, even if discovery is absent. Only confirmed
  PID absence clears this veto for that profile and folder; the remembered PID never authorizes a signal. An approval gets one answer
  per request id in that folder generation (a second click during the send shares the first's
  result). The folder's files are never walked twice at once.
- `sys/assistant-bridge.js`: `runtimeDir()`, `nodePath()`, `hermesPath()`, `hermesLooked()`, `folderExists(path)`,
  `herdrPid()`, `pidAlive(pid)`, `pidState(pid)` (`present`, `gone`, or `unknown` on lookup failure),
  `checkAgent(debugAgent)` → `{ok, bin}` or `{gate, detail}`. `readDiscovery(profile)` reads v2 and legacy paths via a
  Node helper; only ENOENT is `absent`, failed I/O is `unreadable`, and malformed data is `invalid`.
  `discoveredProfiles()`, `bridgeTerminals(profile, label)` (async: `hc ls --all --json --label <label>=<profile>`,
  finished terminals included, since that JSON carries no labels or pids; a live one gets its pid from `terminals()`;
  the live `terminals()` of that label when hc cannot be read), `reap(profiles)` (removes those profiles' ended bridge
  terminals; the service passes `default`, Hermes's profile folders and the listed, connected and discovered profiles
  every 60 s) and `awaitExit(cx, profile, pid)` (true only on confirmed absence). No PID-based fallback kill.
  `launch(cx, {profile, folder, herdrPid, argv, snapshot, valid})` → `{discovery, address}` for its own publication,
  or `{error, detail}`. `valid` identifies the folder generation and is checked immediately before `hc run`
  and again after awaits; `cancelLaunch(address)` uses only the address returned by that `hc run`. The manager
  never removes discovery. The elapsed 45-second budget includes host calls; a late `hc run` receipt is
  cleanup-only. A fast launch failure is confirmed by an exact finished terminal receipt; a missing live terminal
  or a failed listing alone cannot confirm exit. The bridge takes a stable exclusive lock before starting the agent
  and, while holding it, replaces only a matching or absent current file and removes only its own ready publication. Unknown reads
  or reservation failures do not permit launch. Only the bridge signals its agent group, and not after its child
  exits. Callers check `checking()` first. See ARCHITECTURE §13 for legacy migration assumptions.
- `sys/assistant-sessions.js` (takes `run(command, args, options)`, so tests run it on real sqlite3 files):
  `querySessions(run, db, owned = [])` → `{rows, via: readonly|immutable|absent}` or `{error: schema|locked|open|parse|failed,
  detail}`: SESSIONS_SQL's rows, then, only when `owned` holds a local id, `ownedSessionsSql(owned)`'s rows on the same
  target (an id already listed kept once); a failure of either is the result, so a database is read exactly as before
  until a local session is owned and local chats never count against SESSIONS_SQL's `LIMIT 1000`;
  `profileSessions(run, home, profile, owned = [])`; `listProfiles(run, home)`; `listFolderFiles(run, folder)` (at most
  2,000 folder-relative paths to depth 8, no pictures, hidden entries, `node_modules`, `.venv`, `venv`, `__pycache__`;
  one `/bin/sh -c` running `find … -print0 | head -c WALK_BYTES` (512 KiB), so the walk stops at that cap; a path the
  cut ends inside is left out);
  `resolvePaths(run, paths)` → `{[path]: resolved}` (one `/bin/sh -c` with `cd -P` and `pwd -P` per 200 absolute paths;
  `""` for one that is missing, not a folder or unreadable; paths holding a NUL or newline are left out);
  `shortFolder(run, path)` → `firmlinkShort(path)` when both forms resolve to the same folder, else `path`.

### sys/assistant.js — the service (K4)

```js
start(cx); stop()                                  // start reconnects only; stop closes sockets, bridges keep running
snapshot(): AssistantState; session(key): ChatState | null; folderFiles(): string[]
open(cx); recheck(cx); refreshList(cx, profile?)
pickFolder(cx)            // {ok, path} | {error:"busy", path} (ask, then setFolder confirmed) | {error:"cancelled"}
setFolder(cx, path, {confirmed})   // {ok, path} | {error:"busy", path}: `path` is the folder as kept (shortFolder of the given one)
newSession(cx, profile); select(cx, key); fork(cx, key)
send(cx, key, {text, attachments})                 // idle: session/prompt; running: "/steer <text>"
queue(cx, key, text); unqueue(key, chipId); resumeQueue(cx, key)
stopTurn(cx, key); answerPermission(cx, key, requestId, optionId); setModel(cx, key, modelId)
toggleGroup(profile); retryBridge(cx, profile)
openTarget(cx, profile, sessionId); parseTarget(s); onNotice(fn)   // notifications (sys/notify.js)

AssistantState = {gate: ok|checking|no-folder|folder-missing|relay|hermes-missing|hermes-check-failed, gateDetail,
                  folder, hermes:{path, version}|null, bridges:{[profile]:{state: off|starting|ready|error|stopped, error?}},
                  list: ListModel, sessions:{[key]: ChatState}, notices}
```
- Results are `{ok:true, …}` or `{error}`; codes `no-folder relay hermes-missing hermes-check-failed
  bridge-launch-failed bridge-timeout bridge-elsewhere bridge-foreign agent-exit auth disconnected busy not-found too-long too-late rpc:<code>`, and
  `cancelled` for a dismissed picker. `key` is `<profile>/<sessionId>`.
- `open` order, list sources, send routing and notices: ARCHITECTURE §13.4 and §13.6.

### Views (K7, K8)
- Each Assistant view parses `assistant:<verb>[:<arg>]` (`views/assistant/common.js` `verbOf`). The list view takes
  `new[:<profile>]` and `select:<profile>/<session>`; the chat view `focus`, `stop`, `attach:<rel>`, `allow`, `deny`,
  `send:<text>`; every copy `sample:<name>`. Copies with `props.preview` or `props.sample` draw `views/assistant/sample.js`.
- `allow` and `deny` answer with the adapter's quick answers (`allow_once`, `deny`): the selected chat's newest
  pending card, else its newest `expired` or `cancelled` one; that answer still reaches the service, which refuses it
  with `too-late` and puts the notice in the transcript (the transcript follows to show it). Answered cards are not
  asked again.
- Composer keys (`views/assistant/composer.js`) are bindings made once per runtime with `cx.bind_keys`, in contexts
  the composer's frame declares above the textarea (`key_context`), so they win over the textarea's own Enter:

  | Context (`… > Input`, `> TextArea`, `> Textarea`) | Keys → action |
  |---|---|
  | `lz_assistant_composer` | `enter` → `lz_assistant_send`; `alt-enter`, `cmd-enter` → `lz_assistant_queue` |
  | `lz_assistant_list` (the @ or / list open) | `up`, `down` → `lz_assistant_list_up`, `_down`; `tab`, `enter` → `lz_assistant_list_take` (with no rows: send); `escape` → `lz_assistant_list_close`; `alt-enter`, `cmd-enter` → queue |

  `shift-enter` is not bound and stays the textarea's new line. `cmd-enter` is there because the Korean input source
  takes `alt-enter`. The `lazuli.key:<keystroke>` hook maps the same keystrokes to the same actions.
- `views/assistant/menu.js`: `MenuButton(id, label, {open, mono, a11y, tooltip})`, `MenuIconButton(id, icon, label,
  {open})` and `MenuPopover(id, {trigger, open, onOpen, menu, anchor})` (a gpui-base `Popover`, its content built only
  while open) for the More menu, the model menu and the new-chat picker. Their triggers draw like the kit's ghost
  Button and IconButton but do not stop mouse-down, which the Popover needs to open.
- `views/assistant/cards.js` `hardBreaks(item)`: an agent message's text with each single line break kept (two spaces
  before it), because Markdown joins the lines of a paragraph and Hermes's plain replies (`/help`: one command per
  line) would read as one run-on line; fenced and indented code and table rows stay untouched, and blocks that end
  anyway (lists, headings, fences, blank lines) render as before. Memoized per item.
- `noticeBody(item, open)` → `{text, inline, words, more}` or null: a notice's detail up to 60 characters on one line
  stays inline in the code font; a longer one (an agent's error) wraps under the notice, cut to 4 lines or 280
  characters with "…" and a Show all / Show less button (`assistant.event.showAll`, `showLess`; open state per notice
  in the chat view); rule 11's `NO_REPLY` is drawn in words (`assistant.event.noReply`). The transcript's row heights
  follow the same body.
- `files-tree.js` with `props.scope === "assistant"` (and `props.block`): the root is `settings().assistant.folder`
  once the host is known to be this Mac; the refresh timer tests `blockShown(props.block)`; a click opens with
  `filetabs.open(file, {on: null, space})` in the active space, then `showCenter("work")`; no active space shows
  `filetab.quickopen.no-place`. `files-rows.js` adds Attach (`paperclip`, `assistant.files.attach`) to a file row that
  is not a picture; it runs `lazuli.assistant:attach:<rel>`. Without `scope`, the panel is unchanged.
- Catalog keys other areas use: `shell.app.assistant`, `shell.nav.assistant {running, waiting}`,
  `palette.cmd.go.assistant`, `settings.assistant.*`, `assistant.notice.{permission,done,failed} {title}`.

### Fake ACP agent (K9): `tests/fixtures/fake-acp-agent.mjs`

`node fake-acp-agent.mjs [--fail-check] -p <profile> acp` serves ACP on stdio; `… acp --check` prints `Hermes ACP
check OK` and exits 0 (with `--fail-check`, `fake: check failed` on stderr and exit 1). Shapes come from
`tests/fixtures/acp/hermes-0.17.0.json` (copied from `docs/spikes/S9/*.jsonl`). Session ids are UUID v4; sessions persist
as `$FAKE_ACP_HOME/<profile>/<sessionId>.json` (default `/tmp/fake-acp`), so `session/load` replays them after a
restart. It answers `initialize`, `session/new`, `session/load` (`{}` for an unknown id), `session/list {cwd}`,
`session/fork` (`sessionId: ""` for an unknown one), `session/set_model` (`fake:alpha`, `fake:beta`), `session/cancel`
and `session/prompt`, sends `available_commands_update` (help, model, steer, queue, version) and, after the first
turn, `session_info_update {title}`, and logs `Prompt on session <id>: <first 100 chars>` to stderr as Hermes does.

| First word | Behavior |
|---|---|
| (other) | a thought chunk, then "Echo: <text>" in 5 chunks over 1 s, `usage_update`, `stopReason: end_turn` |
| `tool` | a `tool_call` (kind execute) pending → in_progress → completed after 1.5 s with text output, then an answer |
| `edit` | `session/request_permission` with `toolCallId` `edit-approval-1`, a diff and `allow_once`, `deny`; on allow a completed edit tool with the diff |
| `approve` / `approve2` | a permission request with Hermes's five options (`approve2`: without `allow_always`); echoes the chosen option id; cancelled after 60 s without an answer |
| `slow` | one chunk a second for 20 s; a `/steer <x>` meanwhile gets Hermes's acknowledgement and "Steered: <x>" in the stream; `session/cancel` ends it `cancelled` |
| `plan` | a three-entry `plan`, then an answer |
| `burst` / `bigdiff` | 2,100 tool items as fast as possible / an edit permission with a 1 MiB diff |
| `fail` / `crash` | a JSON-RPC error for the prompt / exit 1 |
| `/help`, `/version` | text answers like Hermes's |
| any `resource_link` | each URI echoed in the answer |

Environment knobs for tests: `FAKE_ACP_PERMISSION_MS`, `FAKE_ACP_INIT=fail|hang|exit`, `FAKE_ACP_IGNORE_TERM=1`,
`FAKE_ACP_LOG=<file>`.

## Sheet frame and space marks (DESIGN F; 2026-12-04)

Ported in part from Herdr's `sheet-tabs`, `sheet-pane` and `sheet-side` mods (0.1.20, Apache-2.0; each file says so in
its header). Shared keys: `lazuli.space.icons`, `lazuli.panels` (`KEY.spaceIcons`, `KEY.panels`) and Herdr's own
`space.colors` (`HERDR_KEY.spaceColors`), all in `sys/state.js`.

### core/ink.js — pure

```js
export function luminance(hex): number              // relative luminance; anything not #rrggbb(aa) reads as #000000
export function inkOn(hex): "#000000" | "#ffffff"   // whichever contrasts more
export function mix(bg, fg, weight): "#rrggbb"       // weight clamped to 0..1 (non-number: 0), lowercase output
export function programInk(bg): {primary, secondary, tertiary, hover}
// primary = secondary = inkOn(bg); tertiary = mix(bg, ink, 0.78) (≥ 4.5:1 on black, white, #0e1626, #f6f8fc);
// hover = mix(bg, ink, 0.12)
```

### core/tab-label.js — pure

```js
export function cleanTitle(s): string   // as Herdr's `clean`: drops every leading char that is not a letter, digit, opening
                                        // bracket or opening curly quote (status glyphs, straight quotes, dots, dashes),
                                        // then a "[ ! ] " / "[ . ] " prefix
export function tabLabel(tab /*{name, named}*/, lead /*{title, terminal, program:{name, key, agent}} | null*/, fallback): string
```

A named tab keeps its name. An unnamed tab shows its lead pane's program name, else `fallback`. An agent tab (unnamed,
or named after its program) shows the agent's live title when it says something: not empty, not the terminal's address,
not the program's name or key (case-insensitive), no `@`, not a path (`~/`, `/`, `C:\`).

### core/space-mark.js — pure

```js
export const SPACE_COLORS = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"]   // Herdr's PALETTE order
export const DEFAULT_SPACE_COLOR = "ansi6"
export const STRONG = {ansi6: "#1b8a7e", ansi3: "#c8653a", ansi4: "#3f74d9", ansi5: "#7461e0", ansi2: "#2f8f55", ansi1: "#c24f84"}
export const SPACE_ICONS: string[]        // 36 names of mods/lazuli/ui/icons/*.svg, picker order (6 rows of 6)
export function markFill(color): string   // token → STRONG; #rrggbb → as given; anything else → STRONG.ansi6
export function markInk(fill): "#ffffff" | "#1b1b1b"   // white on STRONG (any case); #1b1b1b on a hex above luminance 0.18
export function leadingEmoji(name): string | null      // sheet-side's rule: keycaps, flags, ZWJ sequences, skin tones, VS16-less pictographs
export function markGlyph(name, icon): {kind: "icon", icon} | {kind: "emoji", text} | {kind: "letter", text}
export function markLabel(name, icon): string          // the name, without the emoji when the emoji is the glyph; never empty ("?")
export function labelPositions(title, label, positions): number[]   // palette hits (UTF-16 indices into title) moved onto
                                                                    // label when label is title minus a prefix; hits in the prefix dropped
export function markOf(space /*{id, name}*/, colors, icons): {fill, ink, glyph, label}
export function machineOfSpaceId(id): string | null    // "machine/…" → "machine"; a local id or an empty machine part → null
export function planMarks({spaces /*[{id, name}]*/, colors, icons, ready /*(machine | null) => boolean*/})
  : {colors, icons, colorsChanged, iconsChanged}
```

- Glyph order: an icon from `SPACE_ICONS` > the leading emoji > the first code point after leading blanks, upper-cased
  (`"?"` for an empty name). An unknown icon name is ignored.
- `planMarks` gives each live space without a color (a falsy value) the least used token in `SPACE_COLORS` order,
  counting only token values; the space named `"~"` gets none; icons are never assigned. It deletes the entries (both
  maps, any value) of ids not among `spaces` only when `spaces` holds at least one id and `ready(machineOfSpaceId(id))`
  is `true`, asking each machine once. It never mutates its inputs, keeps values it does not know, reads a non-object
  map as `{}`, and a second run on its output changes nothing.

### core/panel-memory.js — pure

```js
export function stepPanelMemory(state /*{space, pending, intent}*/, input /*{space, shown, stored, children, now}*/)
  : {state, command: {kind: "show", child} | {kind: "hide"} | null, save: {[spaceId]: child | null} | null}
export function intendPanel(state, child, now): state   // an explicit open: intent = {want: child, until: now + 1000}
export function prunePanels(stored, spaceIds, ready): {map, changed}   // drops gone spaces, planMarks' guard
export function herdrPanels(list, own): string[] | null   // Herdr's workspace.panels without lazuli's own entries; null: no change
```

A fresh state is `{space: null, pending: null, intent: null}` (a missing `intent` reads as null). No space: nothing. The
first space seen: no command. A switch while an explicit open is in time (`intent`, set by `bus.js` `openPanel` and
`togglePanel` through `sys/panel-memory.js` `intend`) restores nothing: it waits for that child instead, then saves it
for the new space, so a call-tree toast that opens the tree on another space's agent keeps the tree. Any other switch
shows the space's stored child when it is in `children`, else hides the panel, then waits until `shown` matches or
1,000 ms pass (`pending = {want, until}`), saving nothing meanwhile. Otherwise `save` is `{...stored, [space]: shown}`
when `shown` differs from the stored value, except that a hidden panel never overwrites a stored child missing from
`children`. `prunePanels` removes the entries of gone spaces with `planMarks`' guard (at least one live id; that id's
machine ready).

### sys/space-marks.js and sys/panel-memory.js

```js
// sys/space-marks.js
export const PICKER = {width: 256, height: 392}
export function colors(): object; export function icons(): object        // shared maps, {} when not objects
export function markOf(space): {fill, ink, glyph, label}                  // reads only; safe in render
export function setColor(spaceId, token): boolean   // a SPACE_COLORS token for a space in spaces(); false under checking()
export function setIcon(spaceId, icon | null): boolean   // a SPACE_ICONS name or null (removes the key); same guards
export function ensure(): void      // planMarks over spaces() with ready = that machine's machines() slot is "ready"; writes only changed maps
export function openPicker(spaceId, {dialog = false} = {}): string | null   // openOverlay {mod: "lazuli", kind: popup|dialog,
                                                                            // frame: "none", ...PICKER, props: {view: "space-mark", space}}
// sys/panel-memory.js
export function sync(now): {pending: boolean}
export function intend(child): void   // an explicit open of the panel on `child` (bus.js openPanel, togglePanel)
// show: layout.select panel-body + layout.show panel, then showCenter(center) if the center moved;
// hide: bus.js hideInCenter("panel"); save: setShared("lazuli.panels", save); then prunePanels with the machines()
// rule of ensure(). Once per load it also removes lazuli's former entries (PANELS and every other child of the shown
// panel-body stack, minus files and changes) from Herdr's `workspace.panels` with herdrPanels. The panel's `children`
// are panelChildIds of the shown panel-body stack ("Panel extensions"). Nothing under checking().
```

### Views and wiring

- `views/tabs.js` (`VIEWS.tabs`, props `{inset, preview?}`): the tab row. Reads `center.active`, `view.active`,
  `work.corners.radii[0]` and the sidebar's width. Calls `sync(Date.now())` on each render unless `preview`, and renders
  again a second later while a restore is pending.
- `views/space-mark.js` (`VIEWS["space-mark"]`, props `{space, overlay, preview?}`): the picker; writes only through
  `setColor`/`setIcon`; `key(event, cx)` serves the `lazuli.key:` hook.
- `ui/space-mark.js` `SpaceMark(mark, {size = 16})`: the tile. `ui/kit.js` `IconButton(…, {ink: {rest, strong, hover}})`
  draws on a program color.
- `views/sidebar.js` calls `ensure()` in the nav copy's render (not the footer, not a preview). The space tree, the rail
  and the palette's space rows (`sys/search.js` space entries carry `space: id`) draw `SpaceMark`.
- `views/shell/menus.js` `spaceItems` adds "Color and icon…" (`{kind: "space-mark", space}`, `actions.js` → popup);
  `views/shell/services.js` handles `lazuli.space-mark` (dialog for the active space, a toast when there is none).

## Panel extensions (2026-12-17)

Another mod can add a tab to lazuli's side panel by adding a child to the `panel-body` stack of the installed
`layouts/lazuli.json`. The data lives in the layout only: nothing registers at run time, and lazuli never writes these
nodes. Whoever installs the other mod adds the node, and its uninstaller removes it. lazuli reads it from `layout()` on
render: the rail, the palette, `lazuli.panel:<id>` and the panel memory each read the shown `panel-body` node.

```json
{ "id": "<child>", "type": "block",
  "content": { "mod": "<any mod>",
    "props": { "...": "the mod's own props",
      "panel": { "icon": "<lazuli icon name>", "label": "Text" | {"en": "…", "ko": "…"}, "key": "⌘5" } } } }
```

- **Valid when:** `id` matches `^[a-z][a-z0-9-]*$` and is not a built-in child (`PANELS`: `review`, `files`,
  `changes`, `tree`); `icon` is a lazuli icon name (a file of `mods/lazuli/ui/icons/` without `.svg`), checked by its
  format `^[a-z0-9-]+$` only: lazuli does not check that the file exists. A name with no file still gives the rail
  button (`ui/kit.js` `IconButton` → `Icon(name)` = `svg("mods/lazuli/ui/icons/<name>.svg")`) with its size, label,
  tooltip, badge and click, but draws no glyph [INFERENCE: `svg()` of a missing file is not documented]. The other
  mod's installer checks that its icon names exist in the installed lazuli. `label` is a non-empty string, or an object
  with a non-empty string `en` (shown as the entry for lazuli's language when that is a non-empty string, else `en`).
  `key` is an optional display string for the tooltip; the binding itself goes in `keys.json` (`"cmd-5":
  "lazuli.panel:<id>"`, section `layout:lazuli`).
- **Effects of a valid declaration:**
  1. A rail entry after the built-ins, in stack order (`views/activity.js`): the declared icon, the label, the tooltip
     `<label>  <key>` (`shell.activity.hide` while shown), and a badge from shared `lazuli.badge.<id>` = {count, tone}
     as for the built-ins. A click runs `togglePanelChild(id)`.
  2. A palette row after the built-in side panel rows (`sys/search.js`): `t("palette.cmd.panel.ext", {name: label})`,
     id `cmd:panel:<id>`, running `lazuli.panel:<id>`, with the key `keys.json` binds to that action.
  3. `lazuli.panel:<id>` toggles it like ⌘1–4.
  4. The panel memory restores it per space.
- `lazuli.panel:<id>` and the panel memory act on **every** child of the shown stack, declared or not: a child with an
  invalid or missing `panel` prop has no rail or palette entry but is selectable by command.

### core/panel-ext.js — pure

```js
// bodyNode: the panel-body stack node as layout() gives it: {id: "panel-body", type: "stack", active, children: [...]},
// each child {id, type, content: {mod, props}}
export function panelChildIds(bodyNode): string[]   // the id of every child with a string id, in stack order; [] otherwise
export function panelExtensions(bodyNode, builtins /*string[]; non-array = none*/, lang /*"en" | "ko"*/)
  : {id, mod: string | null, icon, label, key: string | null}[]   // valid declarations above, in stack order; [] for a non-object bodyNode
export function isPanelChild(arg, ids): boolean     // arg is a non-empty string and ids is an array containing it
```

`mod` is `content.mod` when a string, else null. `key` is the declared string, else null (an invalid `key` does not void
the entry). Invalid or undeclared children are left out; built-in ids are left out even with a valid declaration.

### Wiring

- `sys/state.js` `PREFIXED["panel:"] = OWNER.status`: `parseCommand("panel:x")` → `{name: "panel", arg: "x", owner:
  "status"}`; `"panel:"` → null; the exact built-ins `panel:review` … `panel:tree` still match `COMMANDS` first (`{name:
  "panel:tree", arg: null}`), and `panel` alone stays `{name: "panel", arg: null}`.
- `sys/bus.js` built-in route `panel`: no arg → `togglePanel()`; else `togglePanelChild(arg)` when
  `isPanelChild(arg, panelChildIds(layoutNode("panel-body")))`, else it passes the command on (no handler takes it, so
  nothing happens).
- `views/activity.js` render: `panelExtensions(layoutNode(props.stack ?? "panel-body"), PANELS, language())` after
  `ITEMS`.
- `sys/search.js` `panelEntries`: `panelExtensions(findNode(layout(), "panel-body"), PANELS, language())`.
- `sys/panel-memory.js` `sync`: `children = panelChildIds(findNode(layout(), "panel-body"))`; the once-per-load
  `workspace.panels` cleanup takes `PANELS` plus those ids, minus `files` and `changes`.
- Catalogs: `palette.cmd.panel.ext` ({name}) in `palette.en.js` and `palette.ko.js`.

### Absent or removed

- No extension child in the layout: the rail, the palette, the commands and the panel memory are as before.
- No node with that id: no rail or palette entry, and `lazuli.panel:<id>` does nothing.
- A saved `lazuli.panels` value for a child that is gone: a switch to that space closes the panel, and the entry is kept
  for a layout that has the child (`stepPanelMemory`, "a hidden panel never overwrites a stored child missing from
  `children`").
- Node present with an invalid `panel` prop: selectable by command only.
- Node present but its mod folder deleted: the rail entry stays and Herdr draws its block for a missing mod
  [INFERENCE: not observed]; the other mod's uninstaller removes the node.
- A child of the shown stack that another mod also lists in Herdr's `workspace.panels` loses that entry once per load
  (the cleanup above).

## Agent Sidebar, Machine Stats, Agent Usage and lazuli-office (2026-12-21)

Rebuilt from herdr-powertools 2b4ec19 (Apache-2.0: `mark-agents-unread`, `machine-stats`, `agent-usage`) and wired to
the separate mod `lazuli-office` (herdr-lazuli-office, pixel-hq art). Decisions: no unread marker (the priority list uses
`lazuli.seen`, snooze and stage); the machine stats shell scripts are copied (macOS and Linux) with the Apache-2.0 notice
and "modified"; Usage reads local files only (OMP, Claude Code, Codex and Antigravity `agy`; DESIGN A4 gains agy); lazuli
computes context % from session files and a terminal label `agent.context` wins. Everything below that names a module
in `core/` follows the conventions at the top of this file (pure, no throws for JSON-like input, `now` an argument, codes
not text).

### Names in sys/state.js and the wiring

| Name | Value | Writer | Readers |
|---|---|---|---|
| `KEY.agentsSort` | `"lazuli.agents.sort"`: `"space"` or `"priority"` (`AGENT_SORTS`; absent or anything else reads as `"space"`, the space tree) | `setAgentSort` (`views/shell/agent-list.js`): the sidebar header's Spaces / Agents toggle and the `agents.sort` command | `views/sidebar.js`, `views/shell/agent-list.js` |
| `KEY.stats` | `"lazuli.stats"`: `{v: 1, machines: {[machine \| ""]: Sample}}`, `""` this computer, or null | `sys/machine-stats.js` | `views/shell/machine-stats.js`, `views/machine-card.js` |
| `KEY.vitals` | `"lazuli.vitals"` (cross-mod, below) | `sys/vitals.js` | lazuli-office |
| `KEY.limits` | `"lazuli.limits"` (cross-mod, below) | `sys/limits.js` | lazuli-office |
| `KEY.seen` | `"lazuli.seen"` (declared before, never written until now): `{[address]: ms}`, when the person last looked at that agent | `sys/agent-tasks.js` (`markSeen`) | `core/attention.js` `rank` |
| `PEER_KEY.officeRoles` | `"lazuli-office.roles"` (cross-mod, below); lazuli never writes it | lazuli-office | `views/pane-head.js` (`roleOf`) |
| `lazuli.badge.office` | `{count, tone}` (cross-mod, below); no constant: `views/activity.js` reads `lazuli.badge.<child>` | lazuli-office | `views/activity.js` (unchanged) |
| `STORE.limits` | `"limits"`: `{v: 1, at, list: Limit[], sources, error}`; snapshot on | `sys/limits.js` | `views/usage/**` (the Usage screen, the status bar chip), Home's limit row (`views/apps/home-strip.js`) |
| `STORE.tasks` | `"tasks"`: `{v: 1, at, by: {[address]: {tool, tasks: Task[] \| null}}}`; always `snapshot: false` | `sys/agent-tasks.js` | `views/shell/agent-list.js`, `views/shell/spaces.js` |
| `STATS_INTERVALS` | `[10, 30, 60]` (seconds; first = default) | | settings |
| `USAGE_SOURCES` | `["omp", "claude", "codex", "agy"]` | | settings, `sys/limits.js`, `sys/scan.js`, `views/usage/model.js`, Home's spend strip |
| `AGENT_SORTS` | `["space", "priority"]` | | the sort toggle |

Wiring:
- `CENTER` ends with `"usage"`. `layouts/lazuli.json` has the matching last child of `center`, `{"id": "usage", "type":
  "block", "content": {"mod": "lazuli", "props": {"view": "usage"}}}` (`tests/layout.test.mjs` asserts the `center`
  stack's children equal `CENTER`), and `main.js` registers `VIEWS.usage` (`views/usage.js`).
- `COMMANDS["go:usage"] = OWNER.status` and `COMMANDS["agents.sort"] = OWNER.status`. `sys/search.js` turns them into
  palette rows titled `palette.cmd.go.usage` ("Agent usage") and `palette.cmd.agents.sort` ("Agents: Sort"), en and ko.
- Both routes are registered with `sys/bus.js` `handle()` from outside `bus.js`, which imports no view:
  - `go:usage`: `views/shell/services.js` `startServices` registers `(cx) => openUsage(cx)` (`views/usage/open.js`) and
    drops it with the other services.
  - `agents.sort`: `views/shell/agent-list.js` registers it when the module loads (it runs `toggleAgentSort()`: writes
    `KEY.agentsSort` = the other entry of `AGENT_SORTS`). `bus.js` must never import `agent-list.js`: in that cycle
    `agent-list.js` would call `handle()` before `bus.js`'s handler table exists, and the load throws.
- `keys.json` `layout:lazuli` gains `"cmd-alt-5": "lazuli.go:usage"` (⌥⌘5; ⇧⌘U stays `next:done`, ⌘5 stays free for
  lazuli-plan, ⌘6 for lazuli-office); `tests/layout.test.mjs` checks every binding with `isAction`. `agents.sort` has
  no key: the palette and the sidebar toggle run it.
- `usage` is a pinnable app (`views/sidebar.js` `PLACES` and `APPS`, `views/settings.js` `APPS`: icon `chart-line`,
  ⌥⌘5 in its tooltip; a click on the pin runs `openUsage(cx)`, like the other entry points). `DEFAULT_PINS` is
  unchanged (no settings migration): it shows in the sidebar once the person pins it in Settings.
- `views/shell/services.js` `startServices` starts `sys/agent-tasks.js`, `sys/vitals.js`, `sys/limits.js` and
  `sys/machine-stats.js` (`start(cx)`) after `sys/scan.js` and before `sys/routines.js`; `stopServices` stops them
  (`stop()`).
- `views/status.js` places the usage chip (`views/usage/chip.js`) before the herdr-relay chip; `views/pane-head.js`
  draws the lazuli-office role badge ("Views at contract level" below).

### Settings (data/lazuli/settings.json)

```
features: {agentTasks: boolean = true, machineStats: boolean = true, usage: boolean = true}
stats:    {interval: 10 | 30 | 60 = 10, remote: boolean = false}          // interval in seconds
usage:    {sources: {omp: boolean = true, claude: boolean = true, codex: boolean = true, agy: boolean = true}}
```
- `normalizeSettings`: a known field of another type falls back to its default (`stats.interval` must be one of
  `STATS_INTERVALS`); a non-object `features`, `stats`, `usage` or `usage.sources` reads as `{}`; unknown fields at every
  level are kept. `SETTINGS_VERSION` stays 2 and `migratedSettings` is unchanged: a file without the new fields reads
  them as defaults and is not written.
- `features.agentTasks` false: `sys/agent-tasks.js` runs no scan and sets `STORE.tasks` to `{v: 1, at, by: {}}` once; no
  task rows. The priority order still works (it does not use tasks) and `lazuli.seen` is still kept.
- `features.machineStats` false: no reads; `KEY.stats` set to null once; no stats row or card.
- `features.usage` false: `sys/limits.js` reads nothing and sets `KEY.limits` to null at once (and at start when it is
  already off); the Usage view shows its "off" empty state; no status bar chip and no limit row on Home. Home's spend
  strip is not affected. Turned on again: one limits read at once.
- `stats.remote` true: every connected machine whose layout is ready is read too (`exec(…, {on})`: the read-only stats
  script runs on that machine); false: this computer only.
- `usage.sources.<tool>` false: that tool's transcripts are not read for spend (`sys/scan.js` `refreshUsage` passes
  `roots.<tool>: null`) and its limits are left out of `STORE.limits` and `lazuli.limits` (`scan.mjs limits` `tools`,
  `labelLimit` skipped). Turning a source off drops its entries and republishes `lazuli.limits` at once, without a
  read; turning one on reads once at once ("Collectors", `sys/limits.js`).
- Changes reach the services through `sys/store.js` `onSettingsChange(fn)` (below). The store does not watch
  `settings.json`: a hand edit applies at the next mod reload or the next settings change made in lazuli.
- Settings view (`views/settings.js`, `views/shell/settings-parts.js`, `core/catalog/settings.*`): three sections,
  Agent sidebar (`features.agentTasks`), Machine stats (`features.machineStats`, `stats.interval` 10 / 30 / 60 s,
  `stats.remote`, which says it runs a read-only shell script on the remote machines) and Agent usage
  (`features.usage`, `usage.sources` for OMP, Claude Code, Codex and agy). The views read the settings live.

### core/attention.js — pure

```js
export const SECTIONS = Object.freeze(["needs", "done", "working", "idle"])   // Needs you, Done, Working, Idle
export function sectionOf(row, o = {}): Section          // o = {snooze?: {[address]: untilMs}, now?: number}
export function isSeen(row, seen): boolean
export function rank(rows, o = {}): (row & {section, seen})[]   // o = {seen?, snooze?, now?}
export function markSeen(seen, row, now, live = null): {[address]: number} | null
```
`row` is a `sys/fleet.js` `rows()` row or any `{address, status, stage?, since?, snoozedUntil?}`: `status` is Herdr's
(`working blocked done idle`), `stage` is `core/stage.js`'s, `since` (ms) is when its state last changed.

`sectionOf`, first rule that applies (`now` defaults to 0; a non-object row → `"idle"`):
1. `o.snooze[address] > now` or `row.snoozedUntil > now` (finite numbers) → `"idle"`.
2. `status === "blocked"` or `stage === "needs"` → `"needs"`.
3. `status === "working"` or `stage === "working"` → `"working"`.
4. `status === "done"` (finished while unseen) or `stage === "ready"` → `"done"`.
5. Otherwise `"idle"`.

`isSeen(row, seen)`: `seen[row.address]` is a finite number and, when `row.since` is a finite number, at least `since`
(looked at after its last change). A non-object `seen` → false. Seen never changes a section: it only orders inside one.

`rank`: keeps rows that are objects with a non-empty string `address`, each address once (the first); returns new
objects `{...row, section, seen}` (input not mutated) ordered by:
1. section, in `SECTIONS` order;
2. unseen before seen;
3. rows with a finite `since` before those without; then `"needs"` oldest first (ascending `since`: the longest wait
   first) and every other section newest first (descending);
4. input order.

`markSeen(seen, row, now, live)`: a copy of `seen` (a non-object reads as `{}`) without entries whose value is not a
finite number and, when `live` is an array, without addresses not in it; then, when `row` has a non-empty string
`address` and `!isSeen(row, seen)`, `[address]: now`. Returns null when the result has the same entries as `seen` (no
write needed).

```js
const rows = [{address:"t1",status:"blocked",since:300},{address:"t2",status:"blocked",since:100},{address:"t3",status:"done",since:200},
  {address:"t4",status:"done",since:400},{address:"t5",status:"working",since:50},{address:"t6",status:"blocked",since:10,snoozedUntil:9999},
  {address:"t7",status:"idle",stage:"needs",since:20}];
rank(rows,{now:1000,seen:{t2:150}}).map((r) => `${r.address}:${r.section}:${r.seen}`)
// → ["t7:needs:false","t1:needs:false","t2:needs:true","t4:done:false","t3:done:false","t5:working:false","t6:idle:false"]
sectionOf({address:"t6",status:"blocked"},{snooze:{t6:2000},now:1000}) // → "idle";  with now 3000 → "needs"
markSeen({t1:5,gone:1},{address:"t2",since:10},20,["t1","t2"]) // → {t1:5,t2:20}     markSeen({t2:20},{address:"t2",since:10},30) // → null
```

### core/agent-tasks.js — pure

```js
export const TASK_STATUSES = Object.freeze(["done", "active", "pending", "blocked"])
export const NEEDLES = Object.freeze({
  omp: ['"toolName":"todo"', '"customType":"user_todo_edit"'],
  claude: ['"name":"TodoWrite"', '"name":"TaskUpdate"', '"task":{"id"'],
  codex: ['"name":"update_plan"', 'tools.update_plan'],
})
export function toolOf(app): "omp" | "claude" | "codex" | "agy" | null
export function parseOmp(lines: string[]): Task[] | null
export function parseClaude(lines: string[]): Task[] | null
export function parseCodex(lines: string[]): Task[] | null
export function windowed(tasks, o = {}): {earlier: number, shown: Task[], more: number}   // o = {all = false, max = 8}
export function summary(tasks): {total, done, open, current: Task | null, index: number}
export function drawnStatus(status, agentStatus): "done" | "active" | "pending" | "blocked" | "stopped"
```
- `Task = {text: string, status: "done" | "active" | "pending" | "blocked"}`. A source word maps, case-insensitive:
  `completed done complete` → done; `in_progress active in-progress` → active; `pending todo not_started` and a
  missing status → pending; `blocked` → blocked. Any other word (`abandoned cancelled skipped deleted …`) drops the
  task, as does a text that is not a non-empty string after trimming; texts are trimmed.
- `toolOf(app)` reads `agent.app || agent.program.key`, lower-cased: `omp` or containing `oh-my-pi` → omp; containing
  `claude` → claude; containing `codex` → codex; `agy` or containing `antigravity` → agy; else null (V7).
- Parsers: `lines` are a transcript's lines in log order; a non-array → null. A line that is not JSON or not of the shape
  below is skipped, never thrown on. The result is the newest list the lines hold, null when none does; a matching
  record whose list is empty gives `[]` (the list was cleared). Callers may pass only the lines holding one of the
  tool's `NEEDLES` without changing the result.
- `parseOmp`: the last line that is `{type: "message", message: {role: "toolResult", toolName: "todo", details: {phases}}}`
  or `{type: "custom", customType: "user_todo_edit", data: {phases}}` with `phases` an array: every `phase.tasks[]` item
  `{content, status}` in order, phases flattened. (Checked on this Mac, OMP 19.8: `details` = `{op, phases, storage}`,
  phase `{name, tasks}`, task `{content, status}`.)
- `parseClaude` (powertools `replayClaude`):
  - One line whose first non-blank character is `[`: Claude Code's task files joined as a JSON array of
    `{id, subject, status}` → tasks sorted by `Number(id)`; not an array → null.
  - Otherwise every line in order. A line whose `toolUseResult.task` has a non-null `id` and a string `subject` is a
    TaskCreate result: an id not seen before is added as `{subject, status: "pending"}` (when every known task's raw
    status is `completed`, including when there are none, the known tasks are cleared first: a new list); ids seen once
    (deleted ones too) are never added again. Else each `message.content[]` item with `type: "tool_use"`: `name:
    "TodoWrite"` with an array `input.todos` sets the TodoWrite list (`{content, status}` items); `name: "TaskUpdate"`
    with `String(input.taskId)` a known task: `input.status === "deleted"` removes it, else a string `status` or
    `subject` replaces that field. The result follows whichever of the two kinds came last: the TodoWrite list, or the
    known tasks by `Number(id)` (`[]` when every one was deleted); null when neither came.
- `parseCodex`: the last line whose `payload` is `{name: "update_plan", arguments}` (`arguments` a JSON string or an
  object) with an array `plan` of `{step, status}`, or a code-mode call `{type: "custom_tool_call", name: "exec",
  status: absent | "completed", input}` where `input` is exactly one `await tools.update_plan({…})` (optionally wrapped
  in `text(…)`, optionally after one `// @exec:` comment line, an optional `;` at the end). Its object literal is read
  as JSON from its string literals (only the escapes JavaScript defines; any other escape voids it), bare keys and
  punctuation, trailing commas dropped; it is never evaluated, and anything else in `input` voids it (powertools
  `execPlan`).
- `windowed`: `max` an integer ≥ 3, else 8. Non-array tasks → `{earlier: 0, shown: [], more: 0}`. With `all` or at most
  `max` tasks: all shown. Otherwise, with `here` = the first active or blocked task's index, else the first task not
  done, else the length: when `here + 3 ≤ max − 1` the first `max − 1` tasks and `more` for the rest; else
  `to = min(n, here + 3)`, `from = to − (max − 1 − (to < n ? 1 : 0))`, shown `tasks.slice(from, to)`, `earlier = from`,
  `more = n − to`. Shown tasks plus one line for "N earlier" and one for "N more" never pass `max`.
- `summary`: `index` = the first active or blocked task, else the first pending, else −1; `current = tasks[index] ??
  null`; `done` counts done tasks; `open = total − done`. A non-array → `{total: 0, done: 0, open: 0, current: null,
  index: -1}`.
- `drawnStatus`: a status other than `active` as it is; `active` stays `active` while the agent is `working`, becomes
  `blocked` while it is `blocked`, else `stopped` (the log still says in progress, but the agent stopped).

```js
parseOmp(['{"type":"message","message":{"role":"toolResult","toolName":"todo","details":{"phases":[{"name":"P1","tasks":[{"content":"a","status":"completed"},{"content":"b","status":"in_progress"},{"content":"c","status":"abandoned"}]}]}}}',"{bad"])
// → [{text:"a",status:"done"},{text:"b",status:"active"}]
parseClaude(['{"toolUseResult":{"task":{"id":"1","subject":"a"}}}','{"toolUseResult":{"task":{"id":"2","subject":"b"}}}',
  '{"type":"assistant","message":{"content":[{"type":"tool_use","name":"TaskUpdate","input":{"taskId":"1","status":"completed"}}]}}']) // → [{text:"a",status:"done"},{text:"b",status:"pending"}]
parseCodex(['{"type":"response_item","payload":{"type":"function_call","name":"update_plan","arguments":"{\\"plan\\":[{\\"step\\":\\"read\\",\\"status\\":\\"completed\\"},{\\"step\\":\\"write\\",\\"status\\":\\"in_progress\\"}]}"}}'])
// → [{text:"read",status:"done"},{text:"write",status:"active"}]
// T(n, a): n tasks "t0".."t<n-1">, those before index a done, a active, the rest pending
windowed(T(12,9)) // → {earlier:5, shown:t5..t11, more:0}    windowed(T(12,2)) // → {earlier:0, shown:t0..t6, more:5}
windowed(T(12,5)) // → {earlier:2, shown:t2..t7, more:4}     windowed(T(12,12)) // → {earlier:5, shown:t5..t11, more:0}    windowed(T(9,4),{all:true}).shown.length // → 9
summary(T(5,2)) // → {total:5, done:2, open:3, current:{text:"t2",status:"active"}, index:2}     drawnStatus("active","idle") // → "stopped"
```

### core/machine-stats.js — pure, partly copied

Header: "Portions copied from herdr-powertools (commit 2b4ec19) `packages/machine-stats/mods/machine-stats/parse.js`,
Copyright 2026 Stefano Ginella, Apache License 2.0; modified for lazuli: split into one script per OS, Windows parts left
out, `osFromUname` → `osOf` and `parseSh` → `parse`, a non-string answer and a figure that is not a finite number read
as null, `level`, `fresh` and `same` added." `THIRD_PARTY_NOTICES.md` names herdr-powertools and carries its NOTICE.

```js
export const UNAME = "uname -s"
export const SH_MAC: string, SH_LINUX: string   // POSIX sh; run as sh -c <script> sh [full]
export const LOAD = Object.freeze([70, 85]), FULL = Object.freeze([85, 95])
export const HEARTBEAT_MS = 60000, STALE_MS = 180000
export function osOf(unameText): "mac" | "linux" | null
export function scriptFor(os): string | null
export function parse(text): Stat
export function level(value, kind = "load"): null | "warning" | "error"   // kind "load" | "disk"
export function fresh(sample, now): boolean
export function same(a, b): boolean
```
- `SH_MAC` is the reference `SH`'s prelude (`PATH` export, `full=$1`, `disk()`) and its `Darwin)` branch; `SH_LINUX` its
  prelude, `milli()`, `nv()` and its `*)` branch; neither keeps the `case`. Each prints `os=mac` / `os=linux` first and
  then `key=value` lines: `cpu gpu ram disk` (percent), `ram_used_kb ram_total_kb swap_used_kb swap_total_kb
  disk_total_kb disk_free_kb`, `cpu_name cpu_mhz cores disk_kind uptime`, `cpu_power gpu_power` (W), `cpu_temp zone_temp
  gpu_temp` (°C), `gpu_name gpu_mhz vram_used_mb vram_total_mb`, `macmon=<one JSON line>` (macmon when installed) and
  `vol=<total kB>|<free kB>|<kind>|<mount>`. `$1 = full` (a machine's first read) adds `cpu_name`, `disk_kind` and each
  volume's kind. Windows (`WIN_*`, typeperf, PowerShell) is not copied.
- `osOf`: text starting `Darwin` → mac, `Linux` → linux, else null. `scriptFor("mac" | "linux")` → the script, else null.
- `Stat = {os: "mac"|"linux"|null, cpu, gpu, ram, disk, temp, tempFrom: "CPU"|"GPU"|null, watts, wattsFrom:
  "system"|"chip"|"CPU"|"GPU"|"CPU+GPU"|null, cpuW, gpuW, more}` with `more = {cpuName, cpuMHz, cores: number[]|null,
  clusters: {label, mhz, cores: number[]}[]|null, gpuName, gpuMHz, vramUsed, vramTotal, gpuMem, ramUsed, ramTotal,
  swapUsed, swapTotal, diskTotal, diskFree, diskKind: "SSD"|"HDD"|null, disks: {mount, label: null, kind, total, free,
  system}[]|null, uptime}`; every figure a number or null.
- `parse` = the reference `parseSh`: lines split at the first `=` (no `=`, or an empty key: skipped); value trimmed
  (a `vol` mount is kept as it came); a missing or non-numeric value makes that one figure null and nothing else;
  percentages clamped to 0..100; sizes in bytes (kB × 1024, MB × 1024²); `temp` the first of `cpu_temp`, `zone_temp`
  (`"CPU"`), `gpu_temp` (`"GPU"`); `watts` the sum of `cpuW` and `gpuW` named `"CPU"`, `"GPU"` or `"CPU+GPU"`, null
  with neither; a `macmon` line that is JSON overrides cpu, gpu, ram, temp (cpu/gpu averages), watts (`sys_power`
  `"system"`, else `all_power` `"chip"`), cpuW, gpuW, clusters (`cpu_tiers`, else the P and E fields), gpuMHz, gpuMem,
  RAM, swap and uptime; one that is not JSON leaves the key=value figures; `disks` sorted with the system mount `/`
  first (marked `system: true`), then by mount; `os` is the `os` value or null. A non-string `text` gives every figure
  null.
- `level`: null for a value that is not a finite number; else `n = Math.round(value)` against `LOAD` (kind `"load"`) or
  `FULL` (kind `"disk"`): `n ≥ marks[1]` → `"error"`, `n ≥ marks[0]` → `"warning"`, else null. The codes are
  `tokens().state` keys.
- `Sample = Stat & {at: number, failed: boolean}`: `failed` means the last read failed and the figures are the last good
  read's (drawn dim). `fresh(sample, now)`: `at` is a finite number and `now − at < STALE_MS` (a sample exactly 3
  minutes old is not shown).
- `same(a, b)`: true when `os`, `failed` and `Math.round` of `cpu gpu ram disk temp watts` are equal (what the row
  draws; a figure that is not a finite number reads as null, so a missing one equals null); non-objects are the same
  only as each other.

```js
const s = parse("os=mac\ncpu=12.5\ngpu=\nram=bad\ndisk=86\ndisk_total_kb=1000\nvol=1000|250||/\n");
// s.os "mac", s.cpu 12.5, s.gpu null, s.ram null, s.disk 86, s.temp null, s.watts null, s.wattsFrom null,
// s.more.diskTotal 1024000, s.more.disks → [{mount:"/",label:null,kind:null,total:1024000,free:256000,system:true}]
parse("cpu_power=4.5\ngpu_power=1\n").watts // → 5.5 (wattsFrom "CPU+GPU")       parse(null).cpu // → null
level(69.4) // → null   level(69.5) // → "warning"   level(84.4) // → "warning"   level(85) // → "error"   level(84,"disk") // → null   level(85,"disk") // → "warning"   level(95,"disk") // → "error"   level(null) // → null
fresh({at:1000},180999) // → true   fresh({at:1000},181000) // → false   same({cpu:12.4,failed:false},{cpu:12.2,failed:false}) // → true
```

### core/limits.js — pure

```js
export const TOOLS = Object.freeze(["claude", "codex", "agy", "omp"])
export const WINDOWS = Object.freeze({"5h": 18000000, week: 604800000, month: 2592000000})   // window → ms
export const STALE_MS = 1800000, TIGHT_AT = 85
export function codexLimits(record): Limit[]
export function claudeCacheLimits(cache, at): Limit[]
export function quotaFileLimits(file, now): Limit[]
export function labelLimit(labels, tool, at): Limit | null
export function normalize(list, now): Limit[]
export function forecast(limit, now): {projected: number, runsOutAt: number | null, level: "ok"|"tight"|"over"|"dry"} | null
export function urgent(list, now): Limit[]
export function stale(limit, now): boolean
export function publishable(list, now): {v: 1, at, list: {tool, window, usedPct, resetsAt, at}[]}
export function parseLimits(value, now): {at, list: ({tool, window, usedPct, resetsAt, at} & {stale})[]} | null
```
`Limit = {tool: TOOLS, window: "5h"|"week"|"month", usedPct: 0..100, resetsAt: ms | null, at: ms (when read),
source: "codex-session"|"claude-statusline"|"quota-file"|"label", plan: string | null}`.

- `codexLimits(record)`: a Codex rollout record `{timestamp, type: "event_msg", payload: {type: "token_count",
  rate_limits}}` whose `rate_limits.limit_id` is absent, null or `"codex"` and whose `limit_name` is absent, null or
  `""` (otherwise it is one model's own limit → `[]`). Each of `primary`, `secondary` with a finite `used_percent` in
  0..100, a finite `resets_at` (seconds) and `window_minutes` 300 (`"5h"`) or 10080 (`"week"`) gives `{tool: "codex",
  window, usedPct: used_percent, resetsAt: resets_at × 1000, at: Date.parse(timestamp), source: "codex-session", plan:
  rate_limits.plan_type as a string, else null}`. An unparsable `timestamp` or any other record → `[]`.
- `claudeCacheLimits(cache, at)`: the parsed `~/.claude/statusline/.usage-cache.json` (written by a Claude Code
  statusline script, V13) and its mtime. Times read with `ms(x)`: a finite number as is, a string through `Date.parse`,
  else null. A number `fiveHour` → `"5h"` with `usedPct: fiveHour`, `resetsAt: ms(fiveHourResets)`. A number `sevenDay`
  → `"week"` with `resetsAt: ms(sevenDayResets)` and `usedPct` by powertools `fromCache`: when `week` is an object with
  `ms(week.resets) === resetsAt`, `week.peak` a number and `week.seen` an object, `week.peak`; else the highest of
  `sevenDay`, `week.peak` (a number, same window) and the finite second values of `week.samples` pairs (same window).
  A usedPct outside 0..100 drops that window. `source: "claude-statusline"`, `plan: null`. A non-object → `[]`.
- `quotaFileLimits(file, now)`: one parsed `~/.local/state/herdr-usage/quotas/*.json` (powertools `quotaObservation`):
  `v === 1`; `provider` and `source` match `^[a-z][a-z0-9-]{0,23}$`; `account`, when present, matches
  `^[a-z0-9][a-z0-9-]{0,23}$`; `at` a safe integer with `1e12 ≤ at ≤ now`; each of `week` (168 h) and `fiveHour` (5 h)
  that is present has a finite `pct` in 0..100 and a safe-integer `resets` with `at < resets ≤ at + (hours × 60 + 5) ×
  60000`. Any failure → `[]`. The tool comes from `provider`: `anthropic claude` → claude, `openai codex` → codex,
  `google gemini agy antigravity` → agy; another provider → `[]` (V15). `source: "quota-file"`, `plan: null`.
- `labelLimit(labels, tool, at)`: `tool` in `TOOLS` and the first of `agent.quota`, `<tool>.quota` that
  `core/vitals.js` `percentOf` reads as a number `q` (the percent of the five-hour window LEFT, as pixel-hq's statusline
  writes it) → `{tool, window: "5h", usedPct: 100 − q, resetsAt: null, at, source: "label", plan: null}`; else null.
- `normalize(list, now)`, in this order (a non-array → `[]`; inputs not mutated):
  1. Keeps objects with `tool` in `TOOLS`, `window` a key of `WINDOWS`, a finite `usedPct` (clamped to 0..100) and a
     finite `at`; `resetsAt` other than a finite number reads as null; `source` other than a string reads as
     `"label"`, `plan` other than a string as null.
  2. A `resetsAt ≤ now` makes that entry `usedPct: 0, resetsAt: null` (the window started again; the next reset is not
     known).
  3. One entry per tool and window: the greatest `[resetsAt !== null && now − at < STALE_MS ? 1 : 0, at, usedPct]`
     (compared in that order; a fresh reading with a reset time beats a newer label without one); a full tie keeps the
     first.
  4. Sorted by `TOOLS` order, then `5h`, `week`, `month`.
- `forecast(limit, now)`: null unless `window` is a key of `WINDOWS`, `usedPct` finite and `resetsAt` a finite number
  `> now`. With `W = WINDOWS[window]`, `start = resetsAt − W`, `elapsed` = `now − start` clamped to `[0, W]` and `span =
  max(elapsed, MIN × W)` where `MIN` is `0.2` (one hour) for `5h`, `1/7` (one day) for `week`, `1/30` for `month`:
  `projected = round(usedPct × W / span, 1 decimal)`; `runsOutAt` = `now` when `usedPct ≥ 100`, else when `usedPct > 0`
  `round(now + (100 − usedPct) × span / usedPct)` if that is `< resetsAt`, else null; `level` = `"dry"` (usedPct ≥ 100),
  `"over"` (runsOutAt not null), `"tight"` (projected ≥ `TIGHT_AT`), else `"ok"`.
- `urgent(list, now)`: `normalize(list, now)`, then for each tool (in `TOOLS` order) the entry with the highest level
  (`dry` 3, `over` 2, `tight` 1, `ok` and no forecast 0), then the highest `projected` (its `usedPct` without a
  forecast), then the earlier window in `5h week month` order. Stale entries count (views dim them).
- `stale(limit, now)`: `!(now − at < STALE_MS)` (exactly 30 minutes old is stale; a non-finite `at` is stale).
- `publishable(list, now)` → `{v: 1, at: now, list: normalize(list, now)` cut to `{tool, window, usedPct, resetsAt,
  at}}` (the cross-mod value: no `source`, `plan`).
- `parseLimits(value, now)`: null unless `value` is an object with `v === 1`, a finite `at` and an array `list`; entries
  pass rule 1 of `normalize` (fields cut to the five) and gain `stale: stale(entry, now)`; rules 2–4 do not apply (the
  writer did). Used by `sys/limits.js` to read what it published before.

```js
const now = 1000 * 86400000, D = 86400000;
codexLimits({timestamp:"2026-12-10T12:41:00.000Z",type:"event_msg",payload:{type:"token_count",rate_limits:{limit_id:"codex",limit_name:null,
  primary:{used_percent:10,window_minutes:300,resets_at:1796923247},secondary:{used_percent:2,window_minutes:10080,resets_at:1797510047},plan_type:"plus"}}})
// → [{tool:"codex",window:"5h",usedPct:10,resetsAt:1796923247000,at:Date.parse("2026-12-10T12:41:00.000Z"),source:"codex-session",plan:"plus"},
//    {tool:"codex",window:"week",usedPct:2,resetsAt:1797510047000,at:Date.parse("2026-12-10T12:41:00.000Z"),source:"codex-session",plan:"plus"}]
// the same with rate_limits.limit_name "gpt-6-spark" → []
normalize([{tool:"claude",window:"week",usedPct:80,resetsAt:1000,at:500,source:"claude-statusline",plan:null}],2000) // → [{tool:"claude",window:"week",usedPct:0,resetsAt:null,at:500,source:"claude-statusline",plan:null}]
const a = {tool:"codex",window:"5h",usedPct:10,resetsAt:5000,at:100,source:"codex-session",plan:"plus"}, b = {tool:"codex",window:"5h",usedPct:30,resetsAt:null,at:4000,source:"label",plan:null};
normalize([b,a],4500) // → [a]     normalize([a,b],6000) // → [b] (a's reset passed: 0 %, no reset time, older)
labelLimit({"agent.quota":"75"},"claude",9) // → {tool:"claude",window:"5h",usedPct:25,resetsAt:null,at:9,source:"label",plan:null}     labelLimit({"agent.quota":"n/a"},"claude",9) // → null
forecast({window:"week",usedPct:50,resetsAt:now+3.5*D},now) // → {projected:100,runsOutAt:null,level:"tight"}
forecast({window:"week",usedPct:60,resetsAt:now+3.5*D},now) // → {projected:120,runsOutAt:now+7/3*D (rounded),level:"over"}
forecast({window:"week",usedPct:10,resetsAt:now+6.5*D},now) // → {projected:70,runsOutAt:null,level:"ok"} (one day counted at least)
forecast({window:"5h",usedPct:30,resetsAt:now+4.5*3600000},now) // → {projected:150,runsOutAt:now+8400000,level:"over"}     forecast({window:"week",usedPct:100,resetsAt:now+D},now).level // → "dry"
urgent([{...a,resetsAt:now+4.5*3600000,at:now},{tool:"codex",window:"week",usedPct:60,resetsAt:now+3.5*D,at:now,source:"codex-session",plan:null}],now).map((l) => l.window) // → ["week"]
parseLimits({v:2,at:1,list:[]},5) // → null      parseLimits({v:1,at:1,list:[{tool:"codex",window:"5h",usedPct:10,resetsAt:null,at:1}]},1800001).list[0].stale // → true
```

### core/vitals.js — pure

```js
export const WINDOWS: {[modelPrefix: string]: number}   // context window in tokens
export const ENTRY_MAX_AGE_MS = 300000, HEARTBEAT_MS = 60000
export function percentOf(value): number | null
export function fromLabels(labels): {contextPct, model, effort, quotaLeft}
export function windowFor(model, windows = WINDOWS): number | null
export function contextPct(used, window): number | null
export function transcriptVitals(tool, records, windows = WINDOWS): {contextPct, model, effort, used, window}
export function merge(label, transcript): Vitals          // Vitals = {contextPct, model, effort, source: "label"|"transcript"|null}
export function publishable(by, prev, now): {v: 1, at, by} | null
export function parseVitals(value, now): {[address]: {contextPct, model, effort, at}} | null
export function roleOf(value, pane): string | null
```
- `percentOf(value)`: a finite number, or a string matching `^\s*-?\d+(\.\d+)?\s*%?\s*$`, → that number rounded to an
  integer and clamped to 0..100; anything else (`""`, `"n/a"`, `"12a"`, null, NaN, an object) → null.
- `fromLabels(labels)`: a terminal's `labels` (`terminals()[].labels`). `contextPct`: the first of `agent.context`,
  `claude.context`, `agy.context` that `percentOf` reads as a number; `model`, `effort`: the first non-empty trimmed
  string of `agent.model`, `claude.model`, `agy.model` (and `.effort`); `quotaLeft`: as `contextPct` over `agent.quota`,
  `claude.quota`, `agy.quota`. Missing → null; a non-object → all null. (pixel-hq's `claude-statusline.sh:112-116`
  writes all of them, context and quota as whole percents, quota = percent LEFT of the five-hour window.)
- `windowFor`: `model` lower-cased; its exact key, else the longest key that prefixes it; null when none (or not a
  string). `WINDOWS` seed rows, from OMP's catalog on this Mac (`~/.omp/agent/models.db`, `model_cache.models[].
  contextWindow`, read 2026-12-21; V10): `claude-opus-5`, `claude-opus-4-8`, `claude-opus-4-7`, `claude-opus-4-6`,
  `claude-sonnet-5`, `claude-sonnet-4-6`, `claude-haiku-5-5`, `claude-fable-5`, `claude-mythos-5`: 1000000;
  `claude-opus-4-5`, `claude-sonnet-4-5`, `claude-haiku-4-5`, `codex-mini-latest`: 200000; `gpt-6`, `gpt-5.6`,
  `gpt-5.5`, `gpt-5.4-pro`: 1050000; `gpt-5.4`: 1000000; `gpt-5.4-mini`, `gpt-5.4-nano`: 400000. No Gemini row: no
  local source names a Gemini 4 window (V12). Tests pass their own `windows`.
- `contextPct(used, window)`: both finite, `used ≥ 0`, `window > 0` → `Math.round(100 × used / window)` clamped to
  0..100; else null.
- `transcriptVitals(tool, records, windows)`: `records` are a transcript's parsed JSON lines in log order (non-objects
  skipped). For each fact the last record that carries it wins:
  - `omp`: `{type: "message", message: {role: "assistant"}}`: `used` = `message.contextSnapshot.promptTokens` when
    finite, else `usage.input + usage.cacheRead + usage.cacheWrite` (a missing field 0) when `message.usage` is an
    object; `model` = `message.model`. `{type: "model_change", model}` → model. `{type: "thinking_level_change",
    thinkingLevel}` → effort. Models lose a `provider/` prefix (`"anthropic/claude-mythos-5-2"` → `"claude-mythos-5-2"`).
  - `claude`: `{type: "assistant"}` with `isSidechain !== true`, `message.model !== "<synthetic>"` and an object
    `message.usage`: `used` = `input_tokens + cache_read_input_tokens + cache_creation_input_tokens`; `model` =
    `message.model`. A `"<synthetic>"` record (Claude Code's local stand-in reply, zero usage) changes nothing, so the
    last real reply's context % holds. `{type: "api-request", params: {output_config: {effort}}}` → effort.
  - `codex`: `{type: "turn_context", payload: {model, effort}}` → model, effort. `{type: "event_msg", payload: {type:
    "token_count", info}}` with an object `info`: `used` = `info.last_token_usage.total_tokens` when finite, else its
    `input_tokens + output_tokens`; `window` = `info.model_context_window` when finite and > 0 (it wins over the table;
    V11).
  - `agy`: `{type: "PLANNER_RESPONSE"}`: `used` = `input_tokens + cache_read_tokens + cache_creation_tokens` (a missing
    or non-finite field 0); `model` and `effort` = `core/spend.js` `agyModel(record.model)`.
  - `window` (unless Codex gave one) = `windowFor(model, windows)`; result `{contextPct: contextPct(used, window), model,
    effort, used, window}`, null for anything unknown. An unknown tool or a non-array → all null.
- `merge(label, transcript)` (either may be null): `contextPct` = label's when not null, else transcript's; `model` and
  `effort` likewise; `source` = `"label"` when the label gave `contextPct`, `"transcript"` when only the transcript did,
  else null.
- `publishable(by, prev, now)`: `by` = `{[address]: {contextPct, model, effort}}`, the current values (an entry whose
  three fields are null is left out); `prev` = the value last written (or null). Returns `{v: 1, at: now, by:
  {[address]: {contextPct, model, effort, at: now}}}` when an address was added or removed, a field changed, or `now −
  prev.at ≥ HEARTBEAT_MS` while `by` has an entry; else null (nothing to write). A first call with no entries and no
  `prev` returns null.
- `parseVitals(value, now)`: null unless `value` is an object with `v === 1`, a finite `at` and an object `by`. Keeps each
  entry under a non-empty key that is an object with a finite `at` and `now − at ≤ ENTRY_MAX_AGE_MS` (older is ignored);
  `contextPct` a finite number in 0..100 or null, `model`/`effort` a non-empty string or null; an entry left with three
  nulls is dropped. Returns the map (possibly `{}`).
- `roleOf(value, pane)`: the trimmed `value.by[pane].role` when `value` is an object with `v === 1`, `by` an object and
  that role a non-empty string after trimming, cut to its first 40 Unicode code points
  (`Array.from(trimmed).slice(0, 40).join("")`, lazuli-office's `ROLE_MAX`); else null.

```js
percentOf("42") // → 42   percentOf(" 42.6 % ") // → 43   percentOf(130) // → 100   percentOf("-5") // → 0   percentOf("") // → null   percentOf("12a") // → null
fromLabels({"agent.context":"","claude.context":"40","agent.model":" opus ","agent.quota":"75"}) // → {contextPct:40,model:"opus",effort:null,quotaLeft:75}
transcriptVitals("omp",[{type:"model_change",model:"anthropic/claude-mythos-5-2"},{type:"thinking_level_change",thinkingLevel:"medium"},
  {type:"message",message:{role:"assistant",model:"claude-mythos-5-2",usage:{input:2,output:57,cacheRead:144555,cacheWrite:1370},contextSnapshot:{promptTokens:145927}}}])
// → {contextPct:15,model:"claude-mythos-5-2",effort:"medium",used:145927,window:1000000}
transcriptVitals("claude",[{type:"api-request",params:{model:"claude-opus-5-5",output_config:{effort:"medium"}}},
  {type:"assistant",message:{model:"claude-opus-5-5",usage:{input_tokens:6,cache_read_input_tokens:120000,cache_creation_input_tokens:4000,output_tokens:300}}},
  {type:"assistant",isSidechain:true,message:{model:"claude-haiku-4-5",usage:{input_tokens:9}}}]) // → {contextPct:12,model:"claude-opus-5-5",effort:"medium",used:124006,window:1000000}
transcriptVitals("codex",[{type:"turn_context",payload:{model:"gpt-6.2-sol",effort:"high"}},
  {type:"event_msg",payload:{type:"token_count",info:{last_token_usage:{input_tokens:34432,output_tokens:240,total_tokens:34672},model_context_window:475000}}}])
// → {contextPct:7,model:"gpt-6.2-sol",effort:"high",used:34672,window:475000}
transcriptVitals("agy",[{type:"PLANNER_RESPONSE",model:"gemini-4-neon-high",input_tokens:1200,cache_read_tokens:30000,output_tokens:80}]) // → {contextPct:null,model:"gemini-4-neon",effort:"high",used:31200,window:null}
// with windows {"gemini-4-neon":1000000} → contextPct 3
merge({contextPct:40,model:null,effort:null},{contextPct:12,model:"claude-opus-5-5",effort:"medium"}) // → {contextPct:40,model:"claude-opus-5-5",effort:"medium",source:"label"}     merge(null,null).source // → null
const p = publishable({t3:{contextPct:40,model:"opus",effort:null}},null,1000); // → {v:1,at:1000,by:{t3:{contextPct:40,model:"opus",effort:null,at:1000}}}
publishable({t3:{contextPct:40,model:"opus",effort:null}},p,30000) // → null;  at 61000 → a new value (heartbeat);  with contextPct 41 at 2000 → a new value
parseVitals({...p,v:2},2000) // → null    parseVitals(p,301000) // → {t3:{contextPct:40,model:"opus",effort:null,at:1000}}    parseVitals(p,301001) // → {}
roleOf({v:1,by:{p1:{role:" reviewer "}}},"p1") // → "reviewer"    roleOf({v:2,by:{p1:{role:"x"}}},"p1") // → null
```

### Spend additions for agy (core/spend.js, core/pricing.js)

Supersedes the `Entry.tool` and `Report.byTool` lines of "pricing.js and spend.js" above:

```js
export function agyModel(id): {model: string | null, effort: string | null}
export function agyUsage(record): Entry | null
// Entry.tool: "omp" | "claude" | "codex" | "agy";   Report.byTool: {omp, claude, codex, agy}
```
- `agyModel`: a trailing `-(minimal|low|medium|high|xhigh|max)` (case-insensitive) is the effort: `"gemini-4-neon-high"`
  → `{model: "gemini-4-neon", effort: "high"}`, `"claude-opus-5-5-medium"` → `{model: "claude-opus-5-5", effort:
  "medium"}`; no suffix → `{model: id, effort: null}`; a non-string or empty id → both null.
- `agyUsage`: `{type: "PLANNER_RESPONSE"}` (an agy brain `transcript.jsonl` line) → `{tool: "agy", model:
  agyModel(record.model).model, at: Date.parse(record.created_at) or null, tokens: {input: input_tokens, output:
  output_tokens + thinking_tokens, cacheRead: cache_read_tokens, cacheWrite: cache_creation_tokens, cacheWrite1h: 0},
  usd: null, key: String(step_index) when an integer, else null}`; a missing or non-finite token field counts 0. Any
  other record → null. `input_tokens` excludes cached input (observed: `cache_read_tokens > input_tokens` in 2,389 of
  2,588 records), so the fields are not overlapping.
- `summarize` keeps its rules; `TOOLS` gains `agy`, so `byTool.agy` always exists (zero sums when none).
- `core/pricing.js`: `RATES` gains no row. No local file prices Gemini 4 models (OMP's catalog lists none), so agy's
  Gemini entries are unpriced (`usd: null`, listed in `unpriced`); Claude models used through agy price at the existing
  Claude rows by the model `agyModel` gives. A row may only be added with a source line in `pricing.js`'s header.

```js
agyUsage({type:"PLANNER_RESPONSE",step_index:4,created_at:"2026-12-18T16:34:17Z",model:"gemini-4-neon-high",input_tokens:1200,cache_read_tokens:30000,output_tokens:80,thinking:"…"})
// → {tool:"agy",model:"gemini-4-neon",at:Date.parse("2026-12-18T16:34:17Z"),tokens:{input:1200,output:80,cacheRead:30000,cacheWrite:0,cacheWrite1h:0},usd:null,key:"4"}
price(thatEntry,{}).usd // → null;  summarize([price(thatEntry,{})],Date.parse("2026-12-18T20:00:00Z")).unpriced // → [{model:"gemini-4-neon",tokens:31280}]
agyUsage({type:"USER_INPUT",created_at:"2026-12-18T16:34:17Z"}) // → null
```

### CLI: bin/scan.mjs `tasks`, `vitals`, `limits`, and agy in `usage`

Same frame as `usage` and `sessions`: one optional JSON object argument, one JSON line on stdout, exit codes 0 / 2 (unknown
subcommand or a non-object argument; the message lists every subcommand) / 1 (`{"error": …}`). Node built-ins only, plus
`zstd -dc` for Codex `.jsonl.zst` rollouts and `lsof` for agy's presence lock. Roots (a `roots.<tool>` string replaces
the default, null skips the tool):

| Tool | Default root |
|---|---|
| omp | `~/.omp/agent/sessions` |
| claude | `~/.claude/projects` |
| codex | `~/.codex/sessions` |
| agy | `~/.gemini/antigravity-cli/brain` |

**`usage` with agy.** Files are `<agy root>/<conversation id>/.system_generated/logs/transcript.jsonl` only
(`transcript_full.jsonl` repeats the same steps); lines containing `"PLANNER_RESPONSE"` go to `agyUsage`; a `key`
(`step_index`) counts once per file (kept in the file's `keys`, as Claude's message ids). `USAGE_VERSION` 2 → 3. The
output gains `byTool.agy`.

**`tasks`.** `node scan.mjs tasks '{"agents":[Agent…],"cache":"/path","roots":{…}}'` with `Agent = {key: string, tool:
"omp"|"claude"|"codex", session?: string|null, pid?: number|null, cwd?: string|null, started?: ms|null}` →
`{version: 1, at, agents: {[key]: {tool, file: string|null, tasks: Task[]|null}}}`. Each `key` counts once (the
first); an agent of another tool gets `file: null, tasks: null`. `<claude home>` below is the folder holding
`roots.claude` (`~/.claude` by default), so a root given for tests brings its own `sessions/` and `tasks/`.
- The session file, first rule that applies:
  - omp: `session`, an absolute path of an existing `.jsonl` (the lazuli-tree record); else `pid` → OMP's tty
    breadcrumb, as `tree` (`sessionOfPid`).
  - claude: `session`, a UUID → `<claude root>/*/<session>.jsonl`; else `pid` → `<claude home>/sessions/<pid>.json` (a
    regular file of at most 64 KiB) field `sessionId` (V9); else the cwd rule.
  - codex: `session`, a UUID → in the day folders `<codex root>/YYYY/MM/DD/`, newest first,
    `rollout-*-<session>.jsonl`, else `rollout-*-<session>.jsonl.zst` of the same folder; else the cwd rule.
  - cwd rule, only when exactly one agent of that tool in the input has that `cwd` (two agents in one folder: `file:
    null` for both; nothing is guessed): claude → the newest `.jsonl` not named `agent-*` in `<claude root>/<cwd with
    every character other than an ASCII letter or digit made "-">/` (Claude Code's folder names, V9); codex → the newest
    `rollout-*.jsonl` or `rollout-*.jsonl.zst` in the two newest day folders whose first record (the first whole line
    within 2 MiB of a plain file, the first line through `zstd -dc` of a `.zst`; kept in the head cache below) is
    `{type: "session_meta", payload: {cwd}}` with that `cwd`; in both, modified at or after `started` when given (V9).
    Herdr exposes no agent or terminal start time, so neither collector passes `started`: the cwd rule runs without
    that guard and may pick an older session file left in the folder (V9).
- Claude: when the session id is known and `<claude home>/tasks/<session id>/*.json` exist (each a regular file of at
  most 256 KiB, in name order), those files joined into one JSON array line go to `parseClaude([line])`; else the
  transcript's matching lines.
- Reading: only lines holding one of the tool's `NEEDLES`. omp and plain codex files are read from the cached byte
  offset on (a new path, a smaller file or another inode reads from 0), and a read that finds no list keeps the cached
  one; claude replays all its matching lines (cached plus appended); a codex `.jsonl.zst` is read whole through
  `zstd -dc` when its inode, size or mtime changed, else its cached list stands (zstd missing, or bytes that are not
  zstd data: `tasks: null`). A file that cannot be read → `tasks: null`.
- Cache `~/.cache/lazuli/tasks-cache.json` (`cache` replaces the path) `{version: 1, files, heads}`; entries not asked
  about for a day are dropped from both.
  - `files[path]`: the read state above (offset, inode, size, mtime, the list or Claude's matching lines).
  - `heads[path] = {ino, size, mtime, cwd, asked}`: a Codex rollout's first-record `session_meta.payload.cwd` (or null)
    for the cwd rule, reused while the inode is the same and, for a `.jsonl.zst`, the size and mtime are the same, for
    a `.jsonl`, the size has not shrunk; stored only when a line could be read.

**`vitals`.** `node scan.mjs vitals '{"agents":[Agent…],"cache":"/path","roots":{…}}'`, `Agent.tool` also `"agy"`
(`session` = its conversation id) → `{version: 1, at, agents: {[key]: {tool, file, contextPct, model, effort, used,
window}}}`.
- Files as `tasks`, plus agy: `session` (a UUID) → `<agy root>/<session>/.system_generated/logs/transcript.jsonl`;
  else `pid` → `lsof -Fn -p <pid>` naming `<agy home>/presence/<uuid>.lock` (V8), `<agy home>` being the folder holding
  `roots.agy` (`~/.gemini/antigravity-cli` by default; the path or its real path); else null (no cwd rule for agy).
- A plain file: the whole lines of its last 256 KiB, parsed and passed to `transcriptVitals(tool, records)`; the last
  2 MiB instead when those give no `used`, `model` or `effort`.
- Earlier lines, when `model` or `effort` is still null, the file is over 2 MiB and the tool is omp, codex or claude:
  the lines before the 2 MiB tail (cut at the first line start inside it) are searched backwards, newest first, at
  most 64 MiB, reading only lines that hold one of the tool's needles: omp `thinking_level_change` and
  `model_change`, codex `turn_context` (plain rollouts only), claude `api-request`. The newest record of each type,
  cut to the fields `transcriptVitals` reads, goes before the tail's records, so the tail's records win.
- A codex `.jsonl.zst`: the whole stream through `zstd -dc`; its last `turn_context` and its last `token_count` record
  with an object `info` go to `transcriptVitals` in log order (zstd missing: all null).
- Cache `~/.cache/lazuli/vitals-cache.json` (`cache` replaces the path) `{version: 1, earlier, heads}`; entries not
  asked about for a day are dropped from both.
  - `earlier[file] = {ino, tool, upTo, recs, asked}`: the earlier-lines search covered the file up to `upTo`, and
    `recs` holds the newest record found of each type. The next search reads only `[max(upTo, cut − 64 MiB), cut)`,
    and a record found there replaces the cached one of its type. Another inode or tool, or a cut before `upTo` (the
    file shrank), starts the entry again.
  - `heads`: the Codex rollout head cache, as `tasks` keeps it, in this file.

**`limits`.** `node scan.mjs limits '{"now":ms,"tools":[…],"roots":{"codex":…,"claudeCache":…,"quotas":…}}'` →
`{version: 1, at, limits: Limit[], sources: {codex, claude, quotas}}`, each source `"ok" | "absent" | "unreadable"`.
- `tools` defaults to `TOOLS` (unknown names dropped). Defaults: codex `~/.codex/sessions`, claudeCache
  `~/.claude/statusline/.usage-cache.json`, quotas `~/.local/state/herdr-usage/quotas`; null skips one. A skipped
  source (its root null, or codex / claude not in `tools`) reports `"absent"`. The quota files are read whatever
  `tools` holds (one file may name any tool); after `normalize(all, now)` the entries of tools not in `tools` are
  dropped.
- codex: the 3 newest `rollout-*.jsonl` or `rollout-*.jsonl.zst` files modified in the last 8 days (looked for in the
  day folders of the last 9 days); a plain file's last 512 KiB, a `.zst` whole through `zstd -dc`; of each file the
  last record per window, through `codexLimits`. `ok` when a file was read, `unreadable` when none of the chosen ones
  could be (zstd missing, for one), `absent` with none to choose.
- claude: the cache file (a regular file of at most 64 KiB) with its mtime through `claudeCacheLimits`; missing:
  `absent`; too big, not a file or not JSON: `unreadable`.
- quotas: at most 32 `*.json` files in name order, each a regular file (opened with `O_NOFOLLOW`) of at most 8 KiB,
  through `quotaFileLimits(parsed, now)`; `ok` when the folder holds one, `absent` when it holds none or is missing.

**Never opened or run by `tasks`, `vitals` or `limits`:** a file whose name (case-insensitive) contains `token`, is
`auth.json` or `.credentials.json`, or ends `.key`: each checks the name before it reads (agy's
`antigravity-oauth-token` and Claude Code's `sessions/*.key` among them); the keychain, `agy usage`, `codex app-server`,
a network address. Remote agents (`<machine>/…` addresses) are never passed.

### Collectors (sys/)

Each is started by the `status` copy (`views/shell/services.js`: `start(cx)` after `sys/scan.js`, `stop()` on
close) and does nothing under `checking()`. All four read only while the window shows: `windowShows()` (in
`sys/machine-stats.js`, `canRead()`) = `window()` present and `visible !== false`; no window or a hidden one reads
nothing. Values change only through `store.set` / `setShared`, never from `render()`.

| Service | Timer | Also needs | Reads | Publishes |
|---|---|---|---|---|
| `sys/machine-stats.js` | `settings().stats.interval` s (re-armed when the setting changes); while the window is not the active one, each machine at most every `max(60 s, interval)` (`INACTIVE_MS`, `gapMs()`) | `features.machineStats`; for every exec a window that shows (`window()` present, `visible !== false`) and `blockShown("nav")` (`canRead()`); the window need not be active | per machine: `exec("uname", ["-s"], {on, timeout: 15000})` once → `osOf`, then `exec("sh", ["-c", scriptFor(os), "sh", …(no good read yet ? ["full"] : [])], {on, timeout: 15000})`; this computer unless `window().platform` is `"windows"`; other machines only with `stats.remote` and their layout `"ready"` | `KEY.stats` |
| `sys/agent-tasks.js` | 5 s | the scan: `features.agentTasks` and `blockShown("nav")`; the seen upkeep: `window().active === true`, whatever the feature and the nav block | one `scan.mjs tasks` at a time (`timeout: 30000`) for the local agents whose `toolOf` is omp, claude or codex | `STORE.tasks`, `KEY.seen` |
| `sys/vitals.js` | 15 s | — | labels of every agent's terminal each tick; one `scan.mjs vitals` at a time (`timeout: 30000`), only when a local omp, claude, codex or agy agent has no label context %, with the input rule below | `KEY.vitals` |
| `sys/limits.js` | first read 10 s after start, then every 5 min (`USAGE_MS`), both with `maxAgeMs: 0`; `refresh(cx, {maxAgeMs = 60000})` when the Usage screen opens; one read at once when Usage or a source is turned on (`onSettingsChange`) | `features.usage` | `scan.mjs limits '{"tools": […]}'` (`timeout: 120000`) with `tools` = the enabled `usage.sources`; `labelLimit` for every agent's terminal, local and remote | `STORE.limits`, `KEY.limits` |

- `sys/machine-stats.js`:
  - Herdr can report `window().active === false` while the person works in the window from another macOS Space or
    display, so reads do not wait for `active`: with active-only reads the row emptied and samples went stale after 3
    minutes. While `active !== true`, a machine's next read waits until `max(INACTIVE_MS = 60000, interval)` after its
    last read started; while active, the timer sets the pace.
  - The script runs with `full` until a machine's first good read, which brings the CPU name, the disk kind and each
    volume's kind; later reads leave them out and the service fills them back in (volumes matched by mount).
  - A read that fails (exit ≠ 0, a throw, the timeout) keeps the last sample with `failed: true` (none: nothing), and
    the next read waits until the failed read's start + `min(300000, interval × 2^fails)`. An OS not known is asked
    again the next interval and publishes nothing.
  - `at` is the time of the last good read, on a failed sample too, so a machine whose reads keep failing stops being
    fresh 3 minutes after its last good read and its row goes away.
  - A machine gone from `machines()`, not ready, or remote while `stats.remote` is off loses its sample at once, even
    while reading is paused.
  - `KEY.stats` is written when a machine came or went, `same()` is false for one, or `HEARTBEAT_MS` passed since the
    last write when a read ends. With the feature off: no reads, `KEY.stats` set to null once.
  - `start` keeps the fresh samples a previous run left in `KEY.stats` (a reload, a switch back to the layout); `stop`
    cancels the timer and leaves `KEY.stats` as it is (samples go stale on their own); a read still running drops its
    result.
  - Exports `start`, `stop`, `sampleOf(machine | null, now = Date.now())` → the fresh sample or null (null too with the
    feature off, or for a remote machine while `stats.remote` is off or its layout not ready; safe in render). Exec
    count is 0 with no window, a hidden window, or the nav block hidden (`tests/stats-service.test.mjs`).
- `sys/agent-tasks.js`: agents from `agents()` without `/` in the address; `session` for omp = the lazuli-tree record
  `terminals()[…].records[SESSION_RECORD].msg` (`sys/scan.js` exports `SESSION_RECORD`), `pid` = `foreground.pid`,
  `cwd` = `foreground.cwd ?? cwd`. `STORE.tasks` is set (`snapshot: false`) only when `by` changed (JSON compare); no
  local agent of those tools gives `by: {}`; a failed scan changes nothing, and a scan that finishes after `stop()`
  publishes nothing. With `features.agentTasks` false it is set once to `{v: 1, at, by: {}}`. Exports `start`, `stop`,
  `tasksOf(address)` → `Task[] | null` (safe in render).
  - Seen upkeep, every tick while the window shows and `active === true`, whatever the feature and the nav block:
    `next = markSeen(shared(KEY.seen), fleet.current(), Date.now(), live)`, written when not null. `live` = the
    addresses of `agents()` plus the entries of `lazuli.seen` on a machine (`<machine>/…`) that is not present and
    ready in `machines()`, so a machine that is away keeps its agents' marks until it is back.
- `sys/vitals.js`: per agent `merge(fromLabels(term.labels), transcript result or null)`, so a terminal label
  `agent.context` wins over the transcript; `vitalsOf(address)` → Vitals or null (safe in render); after each tick
  `publishable(by, last written, now)` and `setShared(KEY.vitals, value)` when not null (a change, or the 60 s
  heartbeat). At start the last value is `parseVitals(shared(KEY.vitals), now)` rebuilt into a value (or null), so a
  reload does not rewrite an unchanged value. Remote agents get label values only; a failed scan leaves the label
  values, and a scan that finishes after `stop()` publishes nothing.
  - Scan input: eligible agents are local (no `/` in the address) with `toolOf` omp, claude, codex or agy (`session`,
    `pid`, `cwd` as for `sys/agent-tasks.js`). The scan runs only when an eligible agent has no label context %. Its
    input is every such unlabeled agent, plus every labeled eligible agent with the same tool and the same non-empty
    `cwd` as one of them, so the scanner's cwd rule sees every agent of that tool in the folder and picks nothing when
    there are two. Only the unlabeled agents' scan results are used; the labeled ones' are dropped (labels win).
- `sys/store.js` `onSettingsChange(fn)` → a function that unsubscribes. `publishSettings` calls every listener with
  `(next, prev)`, both normalized, when the live settings changed (a write, or a load that differs). It runs in the
  copy that changed them, with no `cx` to keep; a listener's error is logged and the others still run.
- `sys/limits.js`:
  - `start` warm-loads `STORE.limits` from its snapshot, subscribes with `onSettingsChange` (`stop` unsubscribes), and
    sets `KEY.limits` to null when Usage is already off.
  - A read with `features.usage` false sets `KEY.limits` to null once and reads nothing; otherwise it waits while the
    window does not show, while a read runs (one started under 130 s ago), or while the last read is younger than
    `maxAgeMs` with the same enabled tools.
  - Settings changes, at once:
    - Usage turned off → `KEY.limits` null, no read.
    - A source turned off → its entries are dropped from `STORE.limits` (Codex or Claude's `sources` entry becomes
      `"absent"`) and `KEY.limits` is republished, no read.
    - Usage or a source turned on → one read with `maxAgeMs: 0`, under the window rule; with a read in flight, one
      more read right after it.
  - `STORE.limits` = `{v: 1, at, list: normalize(fileLimits + labelLimits, now), sources, error: string | null}`, set
    when the list, the sources or the error changed. A read's results are filtered to the tools enabled when it
    returns. A failed scan keeps the last list (entries of tools still on) with the fresh label limits and the last
    `sources`, and sets `error`.
  - After every read `setShared(KEY.limits, publishable(list, now))`. A timer or settings read that ends after
    `stop()` is dropped; a view's `refresh()` still lands. Exports `start`, `stop`, `refresh`, `limits()` → the store
    value or null (safe in render).
- `sys/scan.js` exports `runScan(args, timeout)`, which these collectors use: `node scan.mjs <args>`, its JSON line
  parsed, an error thrown with its message. `refreshUsage(cx, {maxAgeMs})` passes `roots.<tool>: null` for each tool
  off in `usage.sources`; a change of that set reads at once whatever `maxAgeMs` says.

### Views at contract level

- **Agent Sidebar** (`views/sidebar.js`, `views/shell/spaces.js`, `views/shell/agent-list.js`). The spaces header's
  title is a Spaces / Agents tab pair (`sortToggle`) that calls `setAgentSort`; the fold-all button shows with Spaces
  only. `views/shell/agent-list.js` exports `agentSort()` (the shared value read as above), `setAgentSort(sort)` (one
  of `AGENT_SORTS`; anything else changes nothing), `toggleAgentSort()`, the row parts both sorts share
  (`tasksEnabled`, `contextBadge`, `taskParts`, `subRows`) and `class AgentList`, whose `build({k, preview, now})`
  returns `{rows, order}` like the tree's. `"space"`: the tree. `"priority"`: `rank(fleet.rows(now), {seen:
  shared(KEY.seen), snooze: shared(KEY.snooze), now})` under one header per non-empty section (`SECTIONS` order) with
  its count; a click on a header folds that section until the view reloads, and its agents leave `order`. A row is the
  tree's agent row plus its space's mark and name, the time since its state changed, an alarm-clock mark while
  snoozed, and full ink while it is unseen in Needs you or Done. `setAgentOrder` keeps exactly one call site,
  `views/sidebar.js` render, fed with the `order` of the sort shown (a preview copy does not call it).
- **Tasks** under an agent row, in both sorts (`features.agentTasks`, `tasksOf`): the agent the person looks at
  (`fleet.current`) and agents in `needs` show `windowed(tasks)` with its "N earlier" / "N more" lines; another agent
  in `working` shows its current task (`summary(tasks).current`) on one line; every agent whose list is not shown whole
  carries a `done/total` count, and a click on it unfolds the list (and folds it again) until the mod reloads. The tree
  takes an agent's section from `sectionOf(row, {snooze, now})`. Each task is drawn by `drawnStatus(task.status,
  agent.status)`; a click on one brings its agent in front. No list, or an empty one: nothing.
- **Context %** on an agent row (`contextBadge`): `vitalsOf(address).contextPct` in the code font when not null,
  `state.warning` from 80 and `state.error` from 95.
- **Machine Stats** (`views/shell/machine-stats.js` `StatsRow`, `StatsSide`; `views/machine-card.js` `MachineCard`):
  under each machine header with a fresh `sampleOf(machine)`, a row of CPU (`cpu`), GPU (`layout-grid`, only when
  read), RAM (`memory-stick`) and disk (`hard-drive`): icon, figure in D2Coding, a 2 px bar colored by `level`
  (`"disk"` marks for the disk), dim when `failed`; with a GPU the figures go in two pairs that wrap. Power (`flame`)
  and temperature (`thermometer`) go on the header line when known (`StatsSide`). A click, Enter or Space on the row
  opens the card in a gpui-base `Popover` (`views/shell/spaces.js` keeps which machine's card is open); a click outside
  or Escape closes it. The card shows what the sample holds: CPU name, load, per-core boxes and clock, GPU, RAM and
  swap, the disks, power and temperature, uptime and the read's age; a failed read's figures dim and it says so. The
  folded rail draws neither.
- **Usage** (`views/usage.js`, `VIEWS.usage`, center child `usage`; `views/usage/*.js`). Opened by ⌥⌘5, the palette
  ("Agent usage"), Home's spend heading and limit bars, the status bar chip and a sidebar pin when there is one, each
  through `views/usage/open.js`:
  - `openUsage(cx)` = `showCenter("usage")`, then `refreshUsage(cx)`.
  - `refreshUsage(cx, {force = false})` runs `scan.refreshUsage(cx, {maxAgeMs})` and `limits.refresh(cx, {maxAgeMs})`
    with `maxAgeMs` 60000 (0 with `force`); nothing while Agent Usage is off, nor on a herdr-relay device (it draws the
    Mac's saved values).
  - No timer of its own; a copy that comes back with Usage in front reads once in `init`. Keys while it has the
    keyboard: R reads again (`force`), T today, W this week.
  - Range: Today | This week (this week first). The `usage` Report holds today, this week and its 7 days, and
    `byTool`, `byModel` and `unpriced` for the week only, so the range changes the total (USD and tokens) and the day
    chart's marking, and the by-tool and by-model lists are always this week's totals and say so. Tools off in
    `usage.sources` are left out and named ("Not read: …").
  - Limits: one card per tool with a bar per window (used, the projection to the reset, the even-pace mark), the
    forecast in words, the reset time, the reading's age (dim when `stale`) and the pace chart of its most urgent
    window. With none: the local sources (`STORE.limits` `sources` plus the `agent.quota` label), each found, not found
    or unreadable; never a sign-in.
  - Empty states: Agent Usage off and every source off (both with "Open settings", `openSettings()`), nothing used this
    week or today, reading, a failed read (an earlier read stays, with the error above it).
  - `views/usage/model.js` is pure (no herdr or gpui imports, `now` an argument; Node tests load it): `RANGES`,
    `LEVELS`, `usageOn`, `sourceOn`, `toolsOn`, `toolsOff`, `dayText`, `limitView`, `limitViews`, `limitGroups`,
    `moreUrgent`, `urgentViews`, `mostUrgent`, `paceLine`, `spendView`. `views/usage/parts.js` holds the pieces the
    screen, Home and the chip share (`ToolMark`, `LimitBar`, `PaceChart`, `SpendChart`, `MiniLimit`, …); agy's mark is
    Herdr's own `icons/antigravity.svg`, referenced at run time.
- **Status bar chip** (`views/usage/chip.js`; `views/status.js` places it before the herdr-relay chip): `chipLimit(now)`
  = `mostUrgent(limits(), settings(), now)`; `UsageChip({wide, preview, now})` → null when there is none, else the
  tool's mark, the window's short name when `wide`, the used percent in the level's color (plus `triangle-alert` when
  over or dry), dim when stale. Id `st-usage`, the status bar's item shape; it stops the mouse-down, so a press never
  drags the window; a click opens Usage (not in a preview copy).
- **Home** (`views/apps/home-strip.js`): the spend heading shows ⌥⌘5 and opens Usage; the tool row has agy (a tool with
  tokens and no USD shows its tokens); under it the limit row, one `MiniLimit` per `urgentViews(limits(), settings(),
  now)` entry, a click opening Usage; no row while Agent Usage is off or no limit is known. There is no sidebar usage
  widget.
- **Pane header role** (`views/pane-head.js`): `roleOf(shared(PEER_KEY.officeRoles), props().pane)` → one badge after
  the program, before the pane's title: a kit `Badge`, or on a program-colored header a badge in the program's ink;
  null → the header draws exactly what it drew before.
- Catalog areas `agents`, `stats` and `usage` (en, ko) are new; `palette.cmd.go.usage`, `palette.cmd.agents.sort` and
  the `shell` / `home` / `settings` keys the views use follow the existing key rules.

### Cross-mod contract: lazuli-office

lazuli-office lives in `/Users/lapis0875/Agent-Tools/herdr-lazuli-office` and plugs into the side panel as a Panel
extension (`office`, icon `armchair`, ⌘6 → `lazuli.panel:office`). Neither mod imports the other's files; both
`docs/CONTRACTS.md` carry this table, and lazuli's is the original (owner: lazuli L-T0).

| Key | Owner | Shape | Rule |
|---|---|---|---|
| `lazuli.vitals` | lazuli (`sys/vitals.js`) | `{v: 1, at, by: {[address]: {contextPct: number\|null, model: string\|null, effort: string\|null, at}}}` | written when a value or the set of agents changes, and at least every 60 s while it has an entry (`HEARTBEAT_MS`, so live entries never age out); a reader ignores an entry with `now − at > 300000` |
| `lazuli.limits` | lazuli (`sys/limits.js`) | `{v: 1, at, list: [{tool, window: "5h"\|"week"\|"month", usedPct, resetsAt, at}]}` | written after every read while Usage is on (10 s after start, every 5 minutes, when the Usage screen opens on data over a minute old, and when Usage or a source is turned on), and at once without a source that was turned off; null when Usage is turned off or starts off; an entry with `now − at ≥ 1800000` is stale (drawn dim) |
| `lazuli-office.roles` | lazuli-office | `{v: 1, by: {[pane]: {role: string}}}` | written on edit; lazuli's `views/pane-head.js` shows one role badge (`roleOf`: the trimmed role, at most 40 Unicode code points) |
| `lazuli.badge.office` | lazuli-office | `{count: number, tone: "warning"}` (the Panel extensions badge shape; `count` = agents that need you, 0 or absent = no badge) | written when the count changes; lazuli's rail draws it (`views/activity.js`). Not a number string: the rail ignores anything but an object with a number `count > 0` |

- `address` is Herdr's terminal address (`agents()[].address`, `<machine>/<id>` for another machine); `pane` is
  Herdr's pane id. `tool` is one of `claude codex agy omp`; `usedPct` 0..100; `resetsAt` ms or null; `at` ms.
- Readers treat a different `v`, a missing key or a malformed shape as absent (lazuli: `parseVitals`, `parseLimits`,
  `roleOf`; office: its `core/contract.js`), and work without the key.
- Also shared by lazuli and read by the office as it is: `lazuli.language` (`"en" | "ko"`).
- Also read by the office: `terminals()[].records`, the lazuli-tree OMP extension's live subagent records
  (`mods/lazuli/omp/lazuli-tree.ts`; format in its header), which the office draws as interns at the parent's desk
  (its `core/subagents.js`). Changing that record format changes the office too.
- Also run by the office: `lazuli.tree:open:<root>:<id>` (`sys/scan.js` `command()` → `openTreeOn`), when an OMP
  subagent intern is clicked: the call tree side panel on that node. Keep the command's form; record ids never hold
  `:`.

### Local data checked on this Mac (2026-12-21; field names and counts only, no content read out)

| Tool | File | Facts used | Found |
|---|---|---|---|
| OMP 19.8 | `~/.omp/agent/sessions/<cwd slug>/<time>_<id>.jsonl` | assistant `message.usage {input, output, cacheRead, cacheWrite, totalTokens, cost, cttl}`, `message.contextSnapshot {promptTokens, nonMessageTokens, toolSchemaTokens, compactionEpoch}`, `model_change.model` (`provider/model`), `thinking_level_change.thinkingLevel`, todo tool results | yes |
| Claude Code 2.1.311 | `~/.claude/projects/<cwd slug>/<session>.jsonl` | `assistant.message.usage {input_tokens, cache_read_input_tokens, cache_creation_input_tokens, output_tokens, …}`, `message.model`, `api-request.params.output_config.effort`; no context window recorded | yes; no TodoWrite/Task tools in the sampled file |
| Claude Code | `~/.claude/sessions/<pid>.json`, `~/.claude/tasks/<id>/`, `~/.claude/statusline/.usage-cache.json` | — | not present (only a `.key` file in `sessions/`, not read) |
| Codex | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl[.zst]` | `turn_context.payload {model, effort}`, `token_count.info {total_token_usage, last_token_usage {input_tokens, cached_input_tokens, cache_write_input_tokens, output_tokens, reasoning_output_tokens, total_tokens}, model_context_window}`, `token_count.rate_limits {limit_id, limit_name, primary, secondary {used_percent, window_minutes, resets_at}, plan_type}` | yes (the newest is `.zst`) |
| agy | `~/.gemini/antigravity-cli/brain/<conversation id>/.system_generated/logs/transcript.jsonl` | `PLANNER_RESPONSE {step_index, created_at, model, input_tokens, cache_read_tokens, output_tokens, status}` in 2,588 records of 127 files, every one with token counts, none with `thinking_tokens` or `cache_creation_tokens`; models carry an effort suffix (`gemini-4-neon-high`, `claude-opus-5-5-medium`) | yes |
| agy | `history.jsonl {display, timestamp, workspace, type, conversationId}`, `conversations/<id>.db` (SQLite), `presence/<id>.lock` (empty) | not used for tokens; no context window or limit anywhere local | — |
| herdr-usage | `~/.local/state/herdr-usage/quotas/` | — | not present |

### Unverified items

| # | Item | Who checks |
|---|---|---|
| V7 | What Herdr reports as an agy agent's `app` / `program.key` (`toolOf` assumes `agy` or a name containing `antigravity`). | L-T6, with agy running in a pane |
| V8 | A running agy holds `presence/<conversation id>.lock` open, so `lsof` names its conversation. No agy ran during the check. | L-T6 |
| V9 | Claude Code writes `~/.claude/sessions/<pid>.json` with `sessionId` (powertools); the Claude and Codex cwd rules pick the right file. No live Claude session during the check. Herdr gives no agent start time, so the collectors pass no `started` and the cwd rule runs without its "modified at or after `started`" guard. | L-T6 |
| V10 | Claude Code runs Claude models at the API catalog window (1M for `claude-opus-5-5`); a 200k session would read 5× low. | L-T6 against Claude Code's own `/context` |
| V11 | Codex context % as `last_token_usage.total_tokens / model_context_window`; Codex's own meter subtracts a fixed baseline [INFERENCE], so lazuli may read a few points higher. | L-T6 |
| V12 | Gemini 4 windows and prices: no local source, so agy Gemini context % is null unless labelled and its spend is unpriced. | — (add rows only with a source) |
| V13 | Claude statusline cache and quota file shapes come from powertools 2b4ec19 (absent on this Mac). | L-T6 |
| V14 | Codex `update_plan` and Claude `TodoWrite` / `TaskCreate` / `TaskUpdate` record shapes come from powertools (not in the sampled files). | L-T1 fixtures, L-T6 |
| V15 | Quota-file `provider` names and their tool mapping. | L-T6 |
