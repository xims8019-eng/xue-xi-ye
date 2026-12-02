# 学习页（Vercel 版）

个人学习页，和新闻页 [xin-wen-ye](https://github.com/xims8019-eng/xin-wen-ye) 同一套做法：
GitHub 仓库 + Vercel 部署，`vercel.json`、`sin1` 区域、纯静态前端。
没有服务端、没有数据库、没有 API key、不抓任何外部数据。

## 四个栏目（只做这四条，来自 jasonbitsmith/muse-skills）

| 栏目 | 内容 |
|---|---|
| 233 学生党 DDL 盯防 | 作业、论文、小组汇报的截止日，按截止日排序，显示还剩几天 / 今天到期 / 已逾期几天，交完划掉 |
| 234 学生党错题本 | 错题按知识点归类，同一类错两次以上标为高频错题，考前只看高频那几类 |
| 36 背单词错词本 | 错词按易混点和词根分组，页面里能当场小测：显示单词 → 显示释义 → 自己判对错 |
| 37 粉笔模考估分 | 模考按模块算丢分率，丢分最狠的模块排在前面，先补那两块 |

## 数据怎么来（现在是空的，这是对的）

数据只存在仓库里的 `data/learning.json`，用户目前还没给过任何
截止日、错题照片、错词截图或模考成绩，所以四个栏目目前全部是空的，
页面只显示诚实的空状态，不编示例数据：

- `deadlines`：`[]`
- `mistakes`：`[]`
- `vocabMistakes`：`[]`
- `mockExams`：`[]`

想加数据，在 Muse 聊天里发给我就行，页面上也写了这四种发法：

- 作业截止日：发一句话，比如“高数作业 12 月 10 日交”，我就记上盯着。
- 错题：错题照片发我，我按知识点归类放进错题本。
- 背单词错词：错词页截图发我，我按易混点分组，还能出小测验。
- 模考：成绩单和错题截图发我，我按模块算丢分率，排好放进模考估分。

交完一项作业，在聊天里说一声，我就把它划掉。

## 数据格式（往 `data/learning.json` 里填时按这个来）

```json
{
  "updatedAt": "2026-12-02",
  "deadlines": [
    { "title": "作业名", "subject": "科目", "dueDate": "2026-12-10", "status": "todo", "note": "" }
  ],
  "mistakes": [
    { "title": "题目或错点", "subject": "科目", "topic": "知识点", "count": 2, "lastWrongDate": "2026-12-02", "note": "" }
  ],
  "vocabMistakes": [
    { "word": "单词", "meaning": "中文意思", "confusion": "易混点或词根", "count": 2, "note": "" }
  ],
  "mockExams": [
    { "name": "模考名", "date": "2026-12-02", "modules": [{ "name": "模块名", "score": 70, "total": 100 }] }
  ]
}
```

- `deadlines[].status`：`todo` 未交，`done` 已交完（已交的只在页尾列一行名字）。
- `mistakes[].count`：这道题错了几次，≥ 2 次标为高频错题。
- `mockExams[].modules` 的丢分率由页面自己算（`(total - score) / total`），
  按丢分率从高到低排，不用手动排。
- 小测只测 `vocabMistakes` 里已有的错词，不编新词；测完的分数只留在
  当前页面，不上传、不保存。

## 结构（对照新闻页 / AI 订阅比价站）

| 新闻页 / 比价站 | 本仓库 |
|---|---|
| `vercel.json`（build + sin1） | 一样，见 `vercel.json`（只有构建和输出目录，没有 cron、没有 API 函数） |
| `client/`（`build.mjs` → `client/dist`） | 一样，纯 HTML/CSS/JS（不用 React，构建更轻）；`app.js` / `styles.css` 按内容哈希改名，防 CDN 缓存旧版 |
| `data/*.json` 快照，前端直接读 | 一样，`data/learning.json` 构建时拷进 `client/dist/data/`，前端 `fetch("./data/learning.json")` |

## 部署（Vercel，需要在浏览器里点几下，Muse 不能代点）

1. 在 GitHub 新建一个公开空仓库，名字就叫 `xue-xi-ye`
   （仓库创建这一步 GitHub App 没权限代办，只能人点：github.com/new）。
2. 把本仓库的文件推上去（Muse 的 GitHub 推送可以做）。
3. 打开 Vercel → Add New → Project → Import Git Repository，
   选 `xims8019-eng/xue-xi-ye` → Import。
   Vercel 会自动读 `vercel.json`（构建命令、输出目录、sin1 区域）。
4. 点 Deploy。部署成功后的地址一般是
   `https://xue-xi-ye.vercel.app`，在浏览器里打开核对：
   顶部四格统计全是 0，四个栏目都显示空状态。
5. 以后每次加数据：改 `data/learning.json` 后提交到 GitHub，
   Vercel 自动重新部署。不用配环境变量，没有数据库可配。

## 本地开发

```bash
bun install
bun run build        # 生成 client/dist
# 本地看效果：进 client/dist 起一个静态服务器，例如
# python3 -m http.server -d client/dist 8000
# 然后打开 http://localhost:8000/
```
