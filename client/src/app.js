// 学习页前端：数据读仓库里 data/learning.json 与 data/vocab.json 快照；
// 单词本同步名单读写共享接口（见下面共享同步），点读发音调有道云端
// 美音（失败退回设备朗读）。不登录、不付款。
// 数据结构（见仓库 README）：
//   deadlines: [{title, subject, dueDate: "YYYY-MM-DD", status: "todo"|"done", note}]
//   mistakes:  [{title, subject, topic, count, lastWrongDate, note}]
//   vocabMistakes: [{word, meaning, confusion, count, note}]
//   mockExams: [{name, date, modules: [{name, score, total}]}]
// 现在四组都是空数组，页面只显示诚实的空状态，绝不编示例数据。
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let data = { deadlines: [], mistakes: [], vocabMistakes: [], mockExams: [], updatedAt: null, priorityRetest: [] };
let quizList = [];
let quizIdx = 0;
let quizCorrect = 0;
let quizAnswered = 0;

// 日期只按本地日历天数算，不涉及时区换算。
function daysUntil(dateStr) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  const due = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((due - today) / 86400000);
}

function emptyBox(text) {
  return `<p class="empty">${esc(text)}</p>`;
}

function renderStats() {
  const todo = data.deadlines.filter((x) => x.status !== "done");
  $("stat-due").textContent = todo.length;
  $("stat-mistakes").textContent = data.mistakes.length;
  $("stat-vocab").textContent = data.vocabMistakes.length;
  $("stat-mocks").textContent = data.mockExams.length;
  $("updated").textContent = data.updatedAt
    ? `数据更新时间：${data.updatedAt}`
    : "数据更新时间：暂无数据";
}

function renderDeadlines() {
  const el = $("deadlines");
  const todo = data.deadlines
    .filter((x) => x.status !== "done")
    .slice()
    .sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
  const done = data.deadlines.filter((x) => x.status === "done");
  if (!todo.length && !done.length) {
    el.innerHTML = emptyBox("暂无作业截止日，发给我就记上");
    return;
  }
  let html = "";
  if (todo.length) {
    html += todo.map((x) => {
      const n = daysUntil(x.dueDate);
      let tag = "", cls = "";
      if (n === null) { tag = "日期未填"; }
      else if (n < 0) { tag = `已逾期 ${-n} 天`; cls = "overdue"; }
      else if (n === 0) { tag = "今天到期"; cls = "soon"; }
      else if (n <= 3) { tag = `还剩 ${n} 天`; cls = "soon"; }
      else { tag = `还剩 ${n} 天`; }
      return `<article class="card">
        <div class="card-top"><b>${esc(x.title)}</b><span class="badge ${cls}">${esc(tag)}</span></div>
        <p class="meta">${esc(x.subject || "")}${x.subject ? " · " : ""}截止 ${esc(x.dueDate || "未填")}</p>
        ${x.note ? `<p class="note">${esc(x.note)}</p>` : ""}
      </article>`;
    }).join("");
  }
  if (done.length) {
    html += `<p class="muted">已交完 ${done.length} 项：${done.map((x) => esc(x.title)).join("、")}</p>`;
  }
  el.innerHTML = html;
}

function renderMistakes() {
  const el = $("mistakes");
  if (!data.mistakes.length) {
    el.innerHTML = emptyBox("暂无错题，把错题照片发给我");
    return;
  }
  // 按知识点分组；组内按错的次数从多到少排；错两次以上标高频。
  const groups = new Map();
  for (const m of data.mistakes) {
    const key = m.topic || "未分类";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(m);
  }
  const sorted = [...groups.entries()].sort(
    (a, b) => b[1].reduce((s, x) => s + (x.count || 1), 0) - a[1].reduce((s, x) => s + (x.count || 1), 0),
  );
  el.innerHTML = sorted.map(([topic, items]) => {
    const total = items.reduce((s, x) => s + (x.count || 1), 0);
    const rows = items.slice().sort((a, b) => (b.count || 1) - (a.count || 1)).map((m) => {
      const c = m.count || 1;
      return `<article class="card">
        <div class="card-top"><b>${esc(m.title)}</b>${c >= 2 ? `<span class="badge hot">高频错题 · 错了 ${c} 次</span>` : `<span class="badge">错了 ${c} 次</span>`}</div>
        <p class="meta">${esc(m.subject || "")}${m.lastWrongDate ? ` · 最近错于 ${esc(m.lastWrongDate)}` : ""}</p>
        ${m.note ? `<p class="note">${esc(m.note)}</p>` : ""}
      </article>`;
    }).join("");
    return `<h3>${esc(topic)}（${total} 次）</h3>${rows}`;
  }).join("");
}

function renderVocab() {
  const el = $("vocab");
  // 每日优先复测：词库里待复测已逾期的最优先 3 个词，置顶醒目显示；
  // 不计入错词总数（vocabMistakes 仍是 32 个）。
  const prio = Array.isArray(data.priorityRetest) ? data.priorityRetest : [];
  let prioHtml = "";
  if (prio.length) {
    const rows = prio.map((w) => {
      const n = daysUntil(w.dueDate);
      const tag = n === null ? `应复测 ${esc(w.dueDate || "")}` : n < 0 ? `应复测 ${esc(w.dueDate)} · 已逾期 ${-n} 天` : `应复测 ${esc(w.dueDate)}`;
      return `<article class="card priority-card">
        <div class="card-top"><b>${esc(w.word)}${w.phonetic ? ` <span class="muted">${esc(w.phonetic)}</span>` : ""}</b><span class="badge overdue">${esc(tag)}</span></div>
        <p class="meta">${esc(w.meaning || "")}${w.vocabRow ? ` · 词库第 ${esc(String(w.vocabRow))} 行` : ""}</p>
        ${w.note ? `<p class="note">${esc(w.note)}</p>` : ""}
      </article>`;
    }).join("");
    prioHtml = `<div class="priority-panel"><h3>⭐ 每日优先复测（${prio.length} 个 · 先背这 3 个）</h3>${rows}</div>`;
  }
  if (!data.vocabMistakes.length) {
    el.innerHTML = prioHtml + emptyBox("暂无错词，把错词页截图发给我");
    $("quiz-start").disabled = true;
    return;
  }
  const active = data.vocabMistakes.filter((w) => !w.mastered);
  const mastered = data.vocabMistakes.filter((w) => w.mastered);
  const groups = new Map();
  for (const w of active) {
    const key = w.confusion || "未分类";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(w);
  }
  // 分类隐藏用箭头做：先按分类（词根/易混/词形/拼写/谐音/象形助记/不规则动词…）
  // 分组，每类一行带 › 箭头，默认收着，点一下展开看到里面的分组，
  // 分组本身也是点标题展开收起。这样页面很短，不用一直往下翻。
  const catOf = (conf) => (conf.split("：")[0] || "其他").trim() || "其他";
  const cats = new Map();
  for (const [conf, items] of groups) {
    const c = catOf(conf);
    if (!cats.has(c)) cats.set(c, []);
    cats.get(c).push([conf, items]);
  }
  const masteredHtml = mastered.length ? `<details class="vocab-cat"><summary>✅ 已掌握（${mastered.length} 个）</summary>${mastered.map((w) => `<article class="card">
        <div class="card-top"><b>${esc(w.word)}</b><span class="badge">已掌握</span></div>
        <p class="meta">${esc(w.meaning || "")}</p>
        ${w.note ? `<p class="note">${esc(w.note)}</p>` : ""}
      </article>`).join("")}</details>` : "";
  el.innerHTML = prioHtml + `<p class="meta">待复习 ${active.length} 个 · 已掌握 ${mastered.length} 个</p>` + [...cats.entries()].map(([c, catGroups]) => {
    const total = catGroups.reduce((s, [, items]) => s + items.length, 0);
    const groupHtml = catGroups.map(([conf, items]) => {
      const rows = items.map((w) => `<article class="card">
        <div class="card-top"><b>${esc(w.word)}</b><span class="badge">错了 ${w.count || 1} 次</span></div>
        <p class="meta">${esc(w.meaning || "")}</p>
        ${w.note ? `<p class="note">${esc(w.note)}</p>` : ""}
      </article>`).join("");
      return `<details class="vocab-group"><summary>${esc(conf)}（${items.length} 个）</summary>${rows}</details>`;
    }).join("");
    return `<details class="vocab-cat"><summary>${esc(c)}（${total} 个）</summary>${groupHtml}</details>`;
  }).join("") + masteredHtml;
  $("quiz-start").disabled = false;
}

function renderMocks() {
  const el = $("mocks");
  if (!data.mockExams.length) {
    el.innerHTML = emptyBox("暂无模考成绩，把成绩单截图发给我");
    return;
  }
  el.innerHTML = data.mockExams.map((exam) => {
    const mods = (exam.modules || []).map((m) => {
      const total = Number(m.total) || 0;
      const score = Number(m.score) || 0;
      const lost = total - score;
      const rate = total > 0 ? (lost / total) * 100 : 0;
      return { name: m.name, score, total, lost, rate };
    }).sort((a, b) => b.rate - a.rate); // 丢分率从高到低，最该补的排前面
    const sumScore = mods.reduce((s, m) => s + m.score, 0);
    const sumTotal = mods.reduce((s, m) => s + m.total, 0);
    const rows = mods.map((m) => `<article class="card">
      <div class="card-top"><b>${esc(m.name)}</b><span class="badge ${m.rate >= 30 ? "overdue" : ""}">丢分 ${m.lost} 分 · ${m.rate.toFixed(1)}%</span></div>
      <p class="meta">得分 ${m.score} / ${m.total}</p>
      <div class="bar"><i style="width:${Math.min(100, Math.max(0, m.rate))}%"></i></div>
    </article>`).join("");
    return `<h3>${esc(exam.name)}${exam.date ? ` · ${esc(exam.date)}` : ""}</h3>
      <p class="meta">总分 ${sumScore} / ${sumTotal}</p>${rows}`;
  }).join("");
}

// 小测：只测已有的错词，不编新词。点“显示释义”后自己判对错，本页不记分、不上传。
function startQuiz() {
  // 已掌握的词不再进小测，只测待复习的。
  quizList = data.vocabMistakes.filter((w) => !w.mastered);
  if (!quizList.length) return;
  quizIdx = 0; quizCorrect = 0; quizAnswered = 0;
  $("quiz").classList.remove("hidden");
  showQuizWord();
}
function showQuizWord() {
  const w = quizList[quizIdx];
  $("quiz-score").textContent = quizAnswered ? `已测 ${quizAnswered} 个 · 答对 ${quizCorrect} 个` : "";
  $("quiz").innerHTML = `<p class="quiz-word">${esc(w.word)}</p>
    <p class="muted">这个词是什么意思？想好了再点。</p>
    <p><button id="quiz-reveal" type="button">显示释义</button></p>
    <p id="quiz-answer" class="quiz-answer hidden">${esc(w.meaning || "")}${w.confusion ? `<br><span class="muted">易混点：${esc(w.confusion)}</span>` : ""}</p>
    <p class="quiz-btns hidden" id="quiz-judge">
      <button id="quiz-right" type="button">我答对了</button>
      <button id="quiz-wrong" type="button">我答错了</button>
    </p>`;
  $("quiz-reveal").addEventListener("click", () => {
    $("quiz-answer").classList.remove("hidden");
    $("quiz-judge").classList.remove("hidden");
  });
  $("quiz-right").addEventListener("click", () => nextQuiz(true));
  $("quiz-wrong").addEventListener("click", () => nextQuiz(false));
}
function nextQuiz(right) {
  quizAnswered++;
  if (right) quizCorrect++;
  quizIdx++;
  if (quizIdx >= quizList.length) {
    $("quiz-score").textContent = `测完 ${quizAnswered} 个 · 答对 ${quizCorrect} 个`;
    $("quiz").innerHTML = `<p>小测完成：答对 ${quizCorrect} / ${quizAnswered} 个。答错的词还在错词本里，下次再测。</p>
      <p><button id="quiz-again" type="button">再测一遍</button></p>`;
    $("quiz-again").addEventListener("click", startQuiz);
    return;
  }
  showQuizWord();
}

// 刷单词：词库全部单词，随机洗牌后一张一张过。卡片点一下翻转显示
// 音标、词性、中文意思和例句（有例句才显示），手机上左滑切下一个。
// 不记分、不记录对错、不上传任何东西。刷完一整副自动重新洗牌。
// 筛选只换出词范围（全部 / 只刷新词 / 只刷熟悉的），词库和错词本
// 不联系在一起，刷单词里没有任何加进错词本的入口。
let flashAll = [];
let flashDeck = [];
let flashIdx = 0;
let flashLoading = false;
let flashFilter = "all";

function shuffleDeck(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function flashFiltered() {
  if (flashFilter === "new") return flashAll.filter((w) => w.status === "0-新词");
  if (flashFilter === "familiar") return flashAll.filter((w) => w.status === "2-熟悉");
  return flashAll;
}

function flashCounts() {
  const n = flashAll.filter((w) => w.status === "0-新词").length;
  const f = flashAll.filter((w) => w.status === "2-熟悉").length;
  $("flash-filter-all").textContent = `全部（${flashAll.length}）`;
  $("flash-filter-new").textContent = `只刷新词（${n}）`;
  $("flash-filter-familiar").textContent = `只刷熟悉的（${f}）`;
}

function setFlashFilter(f) {
  flashFilter = f;
  clearReverseResume(); // 换范围就新开一轮，不恢复旧进度
  for (const [id, v] of [["flash-filter-all", "all"], ["flash-filter-new", "new"], ["flash-filter-familiar", "familiar"]]) {
    $(id).classList.toggle("active", v === f);
  }
  if (flashAll.length) {
    flashDeck = shuffleDeck(flashFiltered());
    flashIdx = 0;
    reverseAnswered = 0;
    reverseCorrect = 0;
    if (!$("flash").classList.contains("hidden") || !$("reverse").classList.contains("hidden")) showCurrentWordbookMode();
  }
}

async function ensureFlashDeck() {
  if (flashAll.length) return true;
  if (flashLoading) return false;
  const btn = $("flash-start");
  flashLoading = true;
  btn.disabled = true;
  btn.textContent = "正在加载词库…";
  try {
    const r = await fetch("./data/vocab.json", { cache: "no-store" });
    if (!r.ok) throw new Error("data " + r.status);
    const list = await r.json();
    if (!Array.isArray(list) || !list.length) throw new Error("empty vocab");
    flashAll = list;
    flashCounts();
    flashDeck = shuffleDeck(flashFiltered());
    flashIdx = 0;
  } catch (e) {
    $("flash").classList.remove("hidden");
    $("flash").innerHTML = `<p>词库没加载出来，刷新页面再试一次。</p>`;
    btn.disabled = false;
    btn.textContent = "开始刷单词";
    flashLoading = false;
    return false;
  }
  flashLoading = false;
  btn.disabled = false;
  btn.textContent = "重新开始刷单词";
  return true;
}

async function startFlash() {
  if (!(await ensureFlashDeck())) return;
  clearReverseResume(); // 重新开始：小测进度也一并清掉
  flashDeck = shuffleDeck(flashFiltered());
  flashIdx = 0;
  showCurrentWordbookMode();
}

// 单词本第二种练法：看中文猜英文，按错词本小测验的样子——一轮 30 题选择题。
// 答对的词记到待同步清单（复习记录同步），不传到错词本；换个范围或
// 重新洗牌就新开一轮。
// 同一天答对过的词，当天不再出题：答对一次记一次复习，同一天反复刷到
// 同一个词会重复记。答对的词记到当天的名单里，新开一轮先跳过这些词；
// 答错的词不记，第二天名单自动清空。清单清零不影响这张名单——已经
// 答对过的词当天仍不再出。名单和待同步清单两边共用一份（见下面共享
// 同步），换设备练也不会重复出；本机 localStorage 只作离线兜底。
const TODAY_KEY = "xuexiye_reverse_correct_today";
function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function loadTodayCorrect() {
  try {
    const o = JSON.parse(localStorage.getItem(TODAY_KEY) || "null");
    if (o && o.date === todayStr() && Array.isArray(o.words)) return new Set(o.words);
  } catch (e) {}
  return new Set();
}
function saveTodayCorrect(set) {
  try { localStorage.setItem(TODAY_KEY, JSON.stringify({ date: todayStr(), words: [...set] })); } catch (e) {}
}
let todayCorrect = loadTodayCorrect();
let wordbookMode = "flash";
let reverseRound = [];
let reverseQIdx = 0;
let reverseAnswered = 0;
let reverseCorrect = 0;

function showCurrentWordbookMode() {
  if (wordbookMode === "reverse") {
    $("flash").classList.add("hidden");
    $("flash-bar").classList.add("hidden");
    $("reverse").classList.remove("hidden");
    startReverseRound();
  } else {
    $("reverse").classList.add("hidden");
    $("flash").classList.remove("hidden");
    $("flash-bar").classList.remove("hidden");
    showFlashWord();
  }
}

async function setWordbookMode(m) {
  wordbookMode = m;
  $("mode-flash").classList.toggle("active", m === "flash");
  $("mode-reverse").classList.toggle("active", m === "reverse");
  if (!(await ensureFlashDeck())) return;
  // 开小测前先拉一次共享名单，另一边今天答对过的词这边也不再出。
  if (m === "reverse") await refreshSharedSync();
  showCurrentWordbookMode();
}

// 断点续刷：一轮没做完关掉页面，当天再进来接着做。进度存本机
// （题目顺序、下一题下标、已答/答对数、范围）；跨天不恢复，换范围
// 或点“再来一轮”/“重新开始”也不恢复。恢复时把后来已在别处答对的
// 词从剩余题目里去掉，免得同一天重复记。
const REVERSE_RESUME_KEY = "xuexiye_reverse_resume";
function saveReverseResume(nextIdx) {
  try {
    localStorage.setItem(REVERSE_RESUME_KEY, JSON.stringify({
      date: todayStr(),
      filter: flashFilter,
      words: reverseRound.map((x) => x.word),
      idx: nextIdx,
      answered: reverseAnswered,
      correct: reverseCorrect,
    }));
  } catch (e) {}
}
function clearReverseResume() {
  try { localStorage.removeItem(REVERSE_RESUME_KEY); } catch (e) {}
}
function loadReverseResume() {
  try {
    const o = JSON.parse(localStorage.getItem(REVERSE_RESUME_KEY) || "null");
    if (!o || o.date !== todayStr() || o.filter !== flashFilter) return null;
    if (!Array.isArray(o.words) || !o.words.length) return null;
    if (typeof o.idx !== "number" || o.idx < 0 || o.idx >= o.words.length) return null;
    const byWord = new Map(flashAll.map((x) => [x.word, x]));
    const round = o.words.map((w) => byWord.get(w));
    if (round.some((x) => !x)) return null;
    const remaining = round.slice(o.idx).filter((x) => !todayCorrect.has(x.word));
    if (!remaining.length) return null;
    return {
      round: round.slice(0, o.idx).concat(remaining),
      idx: o.idx,
      answered: o.answered || 0,
      correct: o.correct || 0,
    };
  } catch (e) { return null; }
}

function startReverseRound(fresh) {
  if (!flashDeck.length) {
    $("reverse").innerHTML = `<p>这个范围里没有词。</p>`;
    return;
  }
  if (!fresh) {
    const resume = loadReverseResume();
    if (resume) {
      reverseRound = resume.round;
      reverseQIdx = resume.idx;
      reverseAnswered = resume.answered;
      reverseCorrect = resume.correct;
      showReverseQuestion();
      return;
    }
  }
  const pool = flashDeck.filter((x) => !todayCorrect.has(x.word));
  if (!pool.length) {
    clearReverseResume();
    $("reverse").innerHTML = `<p>这个范围的词今天都答对过了，明天再来。</p>
      <p><button id="reverse-again" type="button">再来一轮</button></p>`;
    $("reverse-again").addEventListener("click", () => startReverseRound(true));
    return;
  }
  reverseRound = shuffleDeck(pool).slice(0, Math.min(30, pool.length));
  reverseQIdx = 0;
  reverseAnswered = 0;
  reverseCorrect = 0;
  saveReverseResume(0);
  showReverseQuestion();
}

function showReverseQuestion() {
  const w = reverseRound[reverseQIdx];
  // 干扰项既不能是本题词，也不能是意思完全相同的同义词（词库里有 25 组，
  // 如 send/dispatch；during/while 的意思只差省略号写法不同，也算同义），
  // 也不能是显式同义词表里的同义词（措辞不同但意思相同，用户 2026-12-09
  // 确认的三组：remote/far/distant、fear/afraid、reward/prize），
  // 否则用户选了对的同义词也会被判错。意思不同的不够 3 个时再用同词
  // 不同义的补齐。
  const normMeaning = (s) => (s || "").replace(/[\s，。、；：…\.·,;:\(\)（）]+/g, "");
  const synonymGroups = [["remote", "far", "distant"], ["fear", "afraid"], ["reward", "prize"]];
  const isSynonym = (a, b) => synonymGroups.some((g) => g.includes(a) && g.includes(b));
  const okDistractor = (x) => x.word !== w.word && normMeaning(x.meaning) !== normMeaning(w.meaning) && !isSynonym(x.word, w.word);
  // 今天答对过的词连干扰项也不出；池子实在不够时才放宽这一条。
  let distractors = shuffleDeck(flashDeck.filter((x) => okDistractor(x) && !todayCorrect.has(x.word))).slice(0, 3);
  if (distractors.length < 3) {
    const extra = shuffleDeck(flashDeck.filter((x) => okDistractor(x) && !distractors.includes(x))).slice(0, 3 - distractors.length);
    distractors = distractors.concat(extra);
  }
  const options = shuffleDeck([w, ...distractors]);
  $("reverse").innerHTML = `<p class="muted">小测验 · 第 ${reverseQIdx + 1} / ${reverseRound.length} 题 · 已答对 ${reverseCorrect} 个</p>
    <p class="flash-answer">选出这个中文意思对应的英文单词</p>
    <p class="flash-word" style="font-size: 30px;">${esc(w.pos || "")} ${esc(w.meaning || "")}</p>
    <div class="reverse-opts">${options.map((o) => `<button type="button" class="quiz-option" data-word="${esc(o.word)}">${esc(o.word)}</button>`).join("")}</div>
    <p id="reverse-feedback" class="quiz-answer hidden"></p>
    <p class="quiz-btns hidden" id="reverse-next"><button id="reverse-next-btn" type="button">下一题</button></p>`;
  $("reverse").querySelectorAll(".quiz-option").forEach((btn) => {
    btn.addEventListener("click", () => {
      const right = btn.dataset.word === w.word;
      if (right) {
        reverseCorrect++;
        todayCorrect.add(w.word);
        saveTodayCorrect(todayCorrect);
        // 先记进本机发件箱，共享名单确认收到才移出；断网或关页面也不会丢，
        // 下次联网自动补送（见下面 flushOutbox）。
        syncOutbox.push({ w: w.word, d: todayStr() });
        saveOutbox();
        renderSyncPanel();
        // 同步到共享名单：另一边当天就不会再出这个词，待同步也共用一份。
        syncCall("correct", { word: w.word })
          .then(() => { removeOutboxEntry(w.word); renderSyncPanel(); flushOutbox(); })
          .catch(() => { /* 留在发件箱，下次联网自动补送 */ });
      }
      reverseAnswered++;
      saveReverseResume(reverseQIdx + 1);
      $("reverse").querySelectorAll(".quiz-option").forEach((b) => {
        b.disabled = true;
        if (b.dataset.word === w.word) b.classList.add("correct");
        else if (b === btn) b.classList.add("wrong");
      });
      const fb = $("reverse-feedback");
      fb.classList.remove("hidden");
      fb.innerHTML = `${right ? "答对了！" : "答错了，正确答案是"} <span class="flash-word answer${wordSizeClass(w.word)}">${esc(w.word)}</span><button type="button" class="speak-btn" data-speak="${esc(w.word)}" aria-label="朗读 ${esc(w.word)}">🔊</button>${w.phonetic ? ` <span class="flash-phonetic">${esc(w.phonetic)}</span>` : ""}${w.example ? `<br><span class="muted">${boldExample(w.example, w.word)}</span>` : ""}`;
      bindSpeakButtons(fb);
      $("reverse-next").classList.remove("hidden");
    });
  });
  $("reverse-next-btn").addEventListener("click", nextReverse);
}

function nextReverse() {
  reverseQIdx++;
  if (reverseQIdx >= reverseRound.length) {
    clearReverseResume();
    $("reverse").innerHTML = `<p>小测完成：答对 ${reverseCorrect} / ${reverseAnswered} 个。</p>
      <p><button id="reverse-again" type="button">再来一轮</button></p>`;
    $("reverse-again").addEventListener("click", () => startReverseRound(true));
    return;
  }
  showReverseQuestion();
}

// 复习记录同步：选择题答对一次，就给这个词记一次复习（词库复习次数 +1，
// 下次复测日期按公式顺延）；答错不记，翻卡片不记。复制清单发给 Muse
// 写回词库，用户自己过目，不自动写。
// 清单不会再忘清：点“复制同步清单”只复制这次新答对的词，复制成功就
// 自动清空这份清单；复制过的词会留一份备份（backup）以备找回，但备份
// 不再跟着下次复制一起发，界面上也不再设重新复制/导入入口（2026-12-11
// 用户嫌多余）——清单丢了找 Muse 从共享备份里找回，旧清单直接发给
// Muse；同步完点“已同步，清零”，待同步和备份一起清掉。
// 名单两边共用一份：今天答对过的词、待同步、备份都存在共享接口后面
// （见下面共享同步），侧边栏和独立网站、电脑和手机读写同一份；本机
// localStorage 是镜像，接口连不上时退回本机名单，练词不受影响。
const SYNC_KEY = "xuexiye_pending_sync";
const SYNC_BACKUP_KEY = "xuexiye_pending_sync_backup";
const SYNC_OUTBOX_KEY = "xuexiye_sync_outbox";
let pendingSync = [];
try { pendingSync = JSON.parse(localStorage.getItem(SYNC_KEY) || "[]"); } catch (e) { pendingSync = []; }
if (!Array.isArray(pendingSync)) pendingSync = [];
let syncBackup = [];
try { syncBackup = JSON.parse(localStorage.getItem(SYNC_BACKUP_KEY) || "[]"); } catch (e) { syncBackup = []; }
if (!Array.isArray(syncBackup)) syncBackup = [];
// 发件箱：答对了但共享名单还没确认收到的词（断网、关页面太快等）。
// 每条带答对日期；联网后自动补送，今天的走 correct（顺带进今天名单），
// 昨天的走 import（只进待同步，不占用今天的防重复名单）。
let syncOutbox = [];
try { syncOutbox = JSON.parse(localStorage.getItem(SYNC_OUTBOX_KEY) || "[]"); } catch (e) { syncOutbox = []; }
if (!Array.isArray(syncOutbox)) syncOutbox = [];
syncOutbox = syncOutbox.filter((e) => e && typeof e.w === "string" && typeof e.d === "string");
function savePendingSync() {
  try { localStorage.setItem(SYNC_KEY, JSON.stringify(pendingSync)); } catch (e) {}
}
function saveSyncBackup() {
  try { localStorage.setItem(SYNC_BACKUP_KEY, JSON.stringify(syncBackup)); } catch (e) {}
}
function saveOutbox() {
  try { localStorage.setItem(SYNC_OUTBOX_KEY, JSON.stringify(syncOutbox)); } catch (e) {}
}
function removeOutboxEntry(word) {
  let idx = syncOutbox.findIndex((e) => e.w === word && e.d === todayStr());
  if (idx < 0) idx = syncOutbox.findIndex((e) => e.w === word);
  if (idx >= 0) { syncOutbox.splice(idx, 1); saveOutbox(); }
}
// 共享同步只在机主设备启用：独立网站是公开的，室友也会打开练，不能
// 让访客答对的词混进机主的共享名单。用带标记链接打开一次的浏览器记为
// 机主设备，之后照常共享；未标记访客只存本机名单，练词照常，复制和
// 清零只影响他自己那份。标记只是挡误串的口令，写在代码里，不是真安全。
const OWNER_KEY = "xuexiye_owner";
const OWNER_MARKER = "4d751a8461";
let isOwner = false;
try {
  const params = new URLSearchParams(location.search);
  if (params.get("me") === OWNER_MARKER) {
    if (localStorage.getItem(OWNER_KEY) !== "1") {
      // 刚标记：本机模式下还没复制的待同步词转进发件箱，联网后补送进
      // 共享名单，别被共享状态覆盖丢掉。
      for (const w of pendingSync) syncOutbox.push({ w, d: todayStr() });
      pendingSync = [];
      savePendingSync();
      saveOutbox();
    }
    localStorage.setItem(OWNER_KEY, "1");
    params.delete("me");
    const qs = params.toString();
    history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + location.hash);
  }
  isOwner = localStorage.getItem(OWNER_KEY) === "1";
} catch (e) { isOwner = false; }
// 面板上显示的待同步 = 共享名单已确认的 + 发件箱里还没送出去的。
function displayPending() {
  return [...pendingSync, ...syncOutbox.map((e) => e.w)];
}
// 备份 = 到目前为止复制过的所有词（只用来找回，不跟着复制一起发）。
function syncCombined() {
  return [...syncBackup, ...displayPending()];
}
function syncGroupedOf(list) {
  const m = new Map();
  for (const w of list) m.set(w, (m.get(w) || 0) + 1);
  return [...m.entries()];
}
function syncCopyTextOf(list) {
  const grouped = syncGroupedOf(list);
  return `单词本同步：答对 ${list.length} 次，记一次复习的词：${grouped.map(([w, n]) => (n > 1 ? `${w}×${n}` : w)).join("、")}`;
}
function syncGrouped() {
  return syncGroupedOf(displayPending());
}
function renderSyncPanel() {
  const grouped = syncGrouped();
  const total = displayPending().length;
  $("sync-count").textContent = `待同步 ${total} 次`;
  $("sync-mode").textContent = isOwner
    ? "共享模式：和侧边栏共用一份名单，换设备练不重复。"
    : "本机模式：名单只存在这个浏览器里，不和任何人共用。";
  $("sync-desc").textContent = isOwner
    ? "只有选择题答对才记一次复习，答错不记，翻卡片也不记。答对的词先记在这里，复制清单发给我，我写回词库（复习次数 +1，下次复测日期按公式顺延），再重新导给单词本。清单两边共用一份：侧边栏和独立网站、电脑和手机答对的词都记在同一份里，今天答对过的词换个地方练也不会再出。"
    : "只有选择题答对才记一次复习，答错不记，翻卡片也不记。答对的词记在下面清单里，今天答对过的词当天不再出。";
  $("sync-list").textContent = total ? grouped.map(([w, n]) => (n > 1 ? `${w}×${n}` : w)).join("、") : "还没有待同步的词。";
  $("sync-backup").textContent = syncBackup.length
    ? (isOwner
      ? `已复制的清单还有 ${syncBackup.length} 次没确认同步：发给 Muse 同步完点“已同步，清零”；没发出去跟 Muse 说一声，能从备份找回。`
      : `已复制的清单还有 ${syncBackup.length} 次：确认不用了就点“已同步，清零”。`)
    : "";
}
// 共享同步：接口挂在新闻页项目上（复用它的 Turso 数据库），两版学习页
// 读写同一份名单。请求带个简单口令挡盲扫。接口连不上（离线/挂了）就
// 退回本机 localStorage 名单，练词不受影响，只是防重复暂时各记各的。
const SYNC_API = "https://xin-wen-ye.vercel.app/api/wordbook-sync";
const SYNC_TOKEN = "c08ff19106d3bc36de4f738e295d0fa6";
let syncSentSeq = 0;
async function syncApi(action, extra) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000);
  try {
    const r = await fetch(SYNC_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Sync-Token": SYNC_TOKEN },
      body: JSON.stringify({ action, ...(extra || {}) }),
      signal: ctrl.signal,
    });
    if (!r.ok) throw new Error("sync " + r.status);
    return await r.json();
  } finally {
    clearTimeout(timer);
  }
}
function applySharedState(state) {
  if (!state || !Array.isArray(state.pending)) return;
  pendingSync = state.pending.slice();
  syncBackup = Array.isArray(state.backup) ? state.backup.slice() : [];
  if (Array.isArray(state.todayCorrect)) {
    // 发件箱里今天答对的词共享名单可能还没收到，本地先算上，免得当天再出。
    todayCorrect = new Set([
      ...state.todayCorrect,
      ...syncOutbox.filter((e) => e.d === todayStr()).map((e) => e.w),
    ]);
    saveTodayCorrect(todayCorrect);
  }
  savePendingSync();
  saveSyncBackup();
  renderSyncPanel();
}
// 本机模式（未标记访客）：同步动作只在本机名单上做，不调共享接口，
// 返回和服务端一样形状的状态，上层逻辑不用区分。
function localSyncState(copied) {
  const state = {
    date: todayStr(),
    todayCorrect: [...todayCorrect],
    pending: pendingSync.slice(),
    backup: syncBackup.slice(),
  };
  if (copied) state.copied = copied;
  return state;
}
function localSync(action, extra) {
  switch (action) {
    case "correct":
      pendingSync.push(extra.word);
      savePendingSync();
      break;
    case "copy": {
      const copied = pendingSync.slice();
      syncBackup = [...syncBackup, ...pendingSync];
      pendingSync = [];
      savePendingSync();
      saveSyncBackup();
      return localSyncState(copied);
    }
    case "clear":
      pendingSync = [];
      syncBackup = [];
      savePendingSync();
      saveSyncBackup();
      break;
    case "import":
      pendingSync.push(...extra.words);
      savePendingSync();
      break;
  }
  return localSyncState();
}
// 发一个共享同步请求；只有最新发出的那个请求的响应才用来更新界面，
// 免得慢响应把新状态盖回去。返回服务端状态（copy 时带 copied）。
// 未标记访客不发请求，直接在本机名单上做（见 localSync）。
async function syncCall(action, extra) {
  if (!isOwner) {
    const state = localSync(action, extra);
    applySharedState(state);
    return state;
  }
  const seq = ++syncSentSeq;
  const state = await syncApi(action, extra);
  if (seq === syncSentSeq) applySharedState(state);
  return state;
}
async function refreshSharedSync() {
  try { await syncCall("get"); } catch (e) { return; /* 用本机名单 */ }
  // 接口通着，顺手把发件箱里没送出去的词补送了。
  await flushOutbox();
}
// 补送发件箱：昨天的词一次 import 进待同步，今天的逐个 correct
// （同时进今天名单）。中途断网就停下，剩下的下次再补。
let flushingOutbox = false;
async function flushOutbox() {
  if (flushingOutbox || !syncOutbox.length) return;
  flushingOutbox = true;
  try {
    const today = todayStr();
    const old = syncOutbox.filter((e) => e.d !== today);
    if (old.length) {
      await syncCall("import", { words: old.map((e) => e.w) });
      syncOutbox = syncOutbox.filter((e) => e.d === today);
      saveOutbox();
    }
    while (syncOutbox.length) {
      const entry = syncOutbox[0];
      await syncCall("correct", { word: entry.w });
      syncOutbox.shift();
      saveOutbox();
    }
  } catch (e) { /* 还没送出去的留在发件箱 */ }
  flushingOutbox = false;
  renderSyncPanel();
}
async function copyTextToClipboard(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { document.execCommand("copy"); ok = true; } catch (e2) {}
    document.body.removeChild(ta);
    return ok;
  }
}
// 点读发音：优先有道云端美音真人发音（词库指南里写的点读机制），
// 接口不通时退回设备自带英文朗读，保证总有声音。
let pronAudio = null;
function speakWord(word) {
  if (!word) return;
  let fellBack = false;
  const fallback = () => { if (!fellBack) { fellBack = true; ttsWord(word); } };
  try {
    if (pronAudio) pronAudio.pause();
    pronAudio = new Audio("https://dict.youdao.com/dictvoice?audio=" + encodeURIComponent(word) + "&type=2");
    pronAudio.onerror = fallback;
    const p = pronAudio.play();
    if (p && p.catch) p.catch(fallback);
  } catch (e) { fallback(); }
}
function ttsWord(word) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    speechSynthesis.speak(u);
  } catch (e) {}
}
function bindSpeakButtons(root) {
  root.querySelectorAll(".speak-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation(); // 点喇叭只发音，不翻卡
      speakWord(btn.dataset.speak);
    });
  });
}
// 例句里把目标词加粗（含常见词形变化 s/es/ed/ing/ly/er/est；
// 不规则变化如 go→went 认不出，就不加粗）。
function boldExample(example, word) {
  const text = esc(example || "");
  if (!word) return text;
  const w = esc(word).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`\\b(${w}(?:s|es|ed|d|ing|ly|er|est)?)\\b`, "gi");
  return text.replace(re, "<b>$1</b>");
}

// 长词自动缩小字号，免得在手机上超出卡片（词库里 13 个词 ≥12 字母）。
function wordSizeClass(word) {
  const n = (word || "").length;
  if (n >= 14) return " xlong";
  if (n >= 12) return " long";
  return "";
}

function showFlashWord() {
  if (!flashDeck.length) {
    $("flash").innerHTML = `<p>这个范围里没有词。</p>`;
    return;
  }
  if (flashIdx >= flashDeck.length) {
    flashDeck = shuffleDeck(flashDeck);
    flashIdx = 0;
  }
  const w = flashDeck[flashIdx];
  $("flash-progress").textContent = `第 ${flashIdx + 1} / ${flashDeck.length} 个，还剩 ${flashDeck.length - flashIdx - 1} 个`;
  $("flash-bar-fill").style.width = `${Math.round(((flashIdx + 1) / flashDeck.length) * 100)}%`;
  $("flash").innerHTML = `<div class="flash-card" id="flash-card">
      <div class="flash-inner" id="flash-inner">
        <div class="flash-face flash-front">
          <p class="flash-word${wordSizeClass(w.word)}">${esc(w.word)}<button type="button" class="speak-btn" data-speak="${esc(w.word)}" aria-label="朗读 ${esc(w.word)}">🔊</button></p>
          ${w.phonetic ? `<p class="flash-phonetic">${esc(w.phonetic)}</p>` : ""}
          <p class="flash-hint">点卡片看释义，左滑换下一个，点 🔊 听发音</p>
        </div>
        <div class="flash-face flash-back">
          ${w.phonetic ? `<p class="flash-phonetic">${esc(w.phonetic)}<button type="button" class="speak-btn" data-speak="${esc(w.word)}" aria-label="朗读 ${esc(w.word)}">🔊</button></p>` : ""}
          <p class="flash-answer">${esc(w.pos || "")} ${esc(w.meaning || "")}</p>
          ${w.example ? `<p class="flash-example">${boldExample(w.example, w.word)}</p>` : ""}
        </div>
      </div>
    </div>
    <p class="quiz-btns" style="margin-top: 12px;">
      <button id="flash-next" type="button">下一个</button>
    </p>`;
  bindSpeakButtons($("flash"));
  const inner = $("flash-inner");
  $("flash-card").addEventListener("click", () => inner.classList.toggle("flipped"));
  let touchX = null;
  $("flash-card").addEventListener("touchstart", (e) => { touchX = e.changedTouches[0].clientX; }, { passive: true });
  $("flash-card").addEventListener("touchend", (e) => {
    if (touchX === null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (dx < -50) { flashIdx++; showFlashWord(); }
  }, { passive: true });
  $("flash-next").addEventListener("click", () => {
    flashIdx++;
    showFlashWord();
  });
}

async function load() {
  try {
    const r = await fetch("./data/learning.json", { cache: "no-store" });
    if (!r.ok) throw new Error("data " + r.status);
    const d = await r.json();
    data = {
      deadlines: Array.isArray(d.deadlines) ? d.deadlines : [],
      mistakes: Array.isArray(d.mistakes) ? d.mistakes : [],
      vocabMistakes: Array.isArray(d.vocabMistakes) ? d.vocabMistakes : [],
      mockExams: Array.isArray(d.mockExams) ? d.mockExams : [],
      priorityRetest: Array.isArray(d.priorityRetest) ? d.priorityRetest : [],
      updatedAt: d.updatedAt || null,
    };
  } catch (e) {
    // 数据文件读不到时也只显示空状态，不编数据。
    data = { deadlines: [], mistakes: [], vocabMistakes: [], mockExams: [], updatedAt: null, priorityRetest: [] };
  }
  renderStats();
  renderDeadlines();
  renderMistakes();
  renderVocab();
  renderMocks();
  $("quiz-start").addEventListener("click", startQuiz);
  $("flash-start").addEventListener("click", startFlash);
  $("mode-flash").addEventListener("click", () => setWordbookMode("flash"));
  $("mode-reverse").addEventListener("click", () => setWordbookMode("reverse"));
  renderSyncPanel();
  refreshSharedSync();
  $("sync-copy").addEventListener("click", async () => {
    const btn = $("sync-copy");
    // 先把发件箱补送了，复制的清单才全；再向共享名单要这次新答对的词
    // （另一边答对的也算在内）；接口连不上就退回本机这份。只复制新答对
    // 的词，备份不跟着发。
    await flushOutbox();
    let copied = null;
    try {
      const state = await syncCall("copy");
      copied = Array.isArray(state.copied) ? state.copied : [];
    } catch (e) { copied = null; }
    if (copied === null) {
      const local = displayPending();
      if (!local.length) { btn.textContent = "没有待同步的词"; setTimeout(() => { btn.textContent = "复制同步清单"; }, 1500); return; }
      const okLocal = await copyTextToClipboard(syncCopyTextOf(local));
      if (okLocal) {
        // 复制成功就自动清空待同步（含发件箱，词都在这份清单里了）；
        // 备份记下这份已复制的清单（只用来找回）。
        syncBackup = syncCombined();
        saveSyncBackup();
        pendingSync = [];
        syncOutbox = [];
        savePendingSync();
        saveOutbox();
        renderSyncPanel();
        btn.textContent = "已复制，清单已清空";
      } else {
        btn.textContent = "复制失败，手动抄一下";
      }
      setTimeout(() => { btn.textContent = "复制同步清单"; }, 2000);
      return;
    }
    if (!copied.length) { btn.textContent = "没有待同步的词"; setTimeout(() => { btn.textContent = "复制同步清单"; }, 1500); return; }
    const ok = await copyTextToClipboard(syncCopyTextOf(copied));
    // 词已经进备份了，剪贴板没写上也能让 Muse 从备份里找回。
    btn.textContent = ok ? "已复制，清单已清空" : "复制失败，跟 Muse 说一声找回";
    setTimeout(() => { btn.textContent = "复制同步清单"; }, 2000);
  });
  $("sync-clear").addEventListener("click", async () => {
    pendingSync = [];
    syncBackup = [];
    syncOutbox = [];
    savePendingSync();
    saveSyncBackup();
    saveOutbox();
    renderSyncPanel();
    try { await syncCall("clear"); } catch (e) { /* 接口连不上时只清了本机 */ }
  });
  $("flash-filter-all").addEventListener("click", () => setFlashFilter("all"));
  $("flash-filter-new").addEventListener("click", () => setFlashFilter("new"));
  $("flash-filter-familiar").addEventListener("click", () => setFlashFilter("familiar"));
}

load();
