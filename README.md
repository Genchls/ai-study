# 背单词 · ai-study

给孩子用的英语单词卡 PWA，可在 iPad 上「添加到主屏幕」当独立 App 用。

- **随机单词卡** —— 大字英文 + 音标 + 中文释义，点一下就发音
- **随机字母卡** —— 随机 A–Z，点击朗读该字母，并给一个以它开头的例词
- **拼写挑战** —— 四档难度：填空（1/2/3 个空）或用自绘 26 字母键盘全拼，答错进错词本
- **词库可替换** —— 内置 10 套分级词库，也能导入自己的 JSON / CSV / 纯文本词表
- **学习记录** —— 每个词库单独记录练习次数与错词，存本地
- **答题音效** —— 答对/答错/按键都有反馈音，用 Web Audio 实时合成（不占体积、无素材版权问题）

发音用系统自带的语音合成（`speechSynthesis`），不需要联网、不需要音频文件。

## 内置词库

| id | 名称 | 词数 | 来源 |
|---|---|---|---|
| `primary` | 小学词汇 | 439 | 小学英语大纲词汇表 |
| `junior` | 中考词汇 | 2085 | 中考词表 ∪ ECDICT `zk` |
| `senior` | 高中词汇 | 6390 | 台湾高中词表 ∪ ECDICT `gk` |
| `cet4` | 大学英语四级 | 3846 | ECDICT `cet4` |
| `cet6` | 大学英语六级 | 5406 | ECDICT `cet6` |
| `kaoyan` | 考研词汇 | 4801 | ECDICT `ky` |
| `toefl` | 托福词汇 | 6974 | ECDICT `toefl` |
| `ielts` | 雅思词汇 | 5040 | ECDICT `ielts` |
| `gre` | GRE 词汇 | 7506 | ECDICT `gre` ∪ 红宝书 |
| `common` | 常用词汇 | 10105 | 按词频取前一万 |

全部词条都有中文释义，95% 以上带音标，总体积 5.3 MB，随应用打包，离线可用。

---

## 快速开始

```bash
npm install

# 1. 下载词库原始数据（ECDICT 主词典 + 分级教材词表，约 210MB，只需一次）
python3 tools/fetch_sources.py

# 2. 生成内置词库 JSON 到 public/lexicons/
python3 tools/build_lexicons.py

# 3. 生成图标（可选，仓库里已有生成结果）
python3 tools/gen_icons.py

# 4. 起开发服务器
npm run dev
```

打开终端里打印的地址即可。局域网调试时用 `http://<你的 Mac 局域网 IP>:5173`，
iPad 上直接用 Safari 打开就能操作（此时没有离线缓存，属正常）。

生产构建：

```bash
npm run build        # 类型检查 + 打包到 dist/
npm run preview      # 本地预览 dist/
```

## 目录结构

```
.
├── public/
│   ├── icons/            # PWA 图标（tools/gen_icons.py 生成）
│   └── lexicons/         # 内置词库 JSON（tools/build_lexicons.py 生成）
├── src/
│   ├── components/       # WordCard / LetterCard / SpellingGame
│   ├── composables/      # useSpeech —— 语音合成封装
│   ├── stores/           # lexicon / progress / settings
│   ├── views/            # Learn / Game / Lexicon / Stats
│   ├── router/           # hash 路由
│   └── styles/
├── tools/
│   ├── fetch_sources.py  # 下载原始数据
│   ├── build_lexicons.py # 生成词库
│   ├── gen_icons.py      # 生成图标
│   ├── serve_local.py    # 局域网 HTTPS 服务
│   └── verify.py         # 词库产物校验
└── data/cache/           # 原始数据缓存（不进版本库）
```

## 词库数据来源

| 来源 | 用途 | 许可 |
|---|---|---|
| [ECDICT](https://github.com/skywind3000/ECDICT) | 释义、音标、词频、柯林斯星级、分级 tag | MIT |
| [mahavivo/english-wordlists](https://github.com/mahavivo/english-wordlists) | 小学 / 中考 / 高中教材词表、红宝书 GRE | 见仓库说明 |

构建策略：**ECDICT 作释义与属性的权威来源，教材词表只用来划定「分级边界」**。
这样不管词表格式怎么变，解析逻辑都只需一套。各表自带的释义在 ECDICT 缺词时兜底。

`fetch_sources.py` 通过 GitHub API 下载：小文件走 `contents`（base64），
ECDICT 主词典（63MB CSV）走 `git/blobs` 端点并分段并行 —— 该端点支持 `Range`。
结果缓存在 `data/cache/`，重复执行不会重新下载；词典中断后会按已完成段落续传。

> 注意：未认证的 GitHub API 每小时只有 60 次请求，所以词典只切成 6 段，
> 不是切得越碎越快 —— 切太碎会直接触发 403 限流。

## 装到 iPad

**线上地址：https://genchls.github.io/ai-study/**

iPad 用 **Safari** 打开上面的地址 → 分享按钮 → **添加到主屏幕** → 从主屏幕图标打开，
就是全屏无地址栏的独立 App。装完之后**完全离线**：飞行模式可用、Mac 关掉也可用。

（必须是 Safari，Chrome 不支持「添加到主屏幕」的 standalone 模式。）

### 为什么装完就能离线

Service Worker 把 app shell 预缓存到设备本地（约 200KB / 实际传输 44KB），
词库走 CacheFirst 规则按需下载并长期缓存：

- **当前词库** 立即下载（小学词汇只要 14KB）
- **其余词库** 在后台逐个静默补齐，补完后完全离线
- 词库页底部有「离线包」面板，能看到「已缓存 X / 10 套」

这样首次安装不再被 4.7MB 的词库拖慢（弱网下差别很大），
而装好之后的效果和全量预缓存一样：**飞行模式可用、Mac 关掉也可用、离线切换词库也能用**。

> ⚠️ iOS 大约 7 天不访问会清理 PWA 的本地存储。被清理后需要重新联网下载
> （首屏 44KB 很快，词库在后台补齐）。**孩子每天用就不会触发**；
> 如果用得稀疏，建议每周在联网状态下打开一次，把「离线包」补到 11/11。
> 自定义导入的词库请用「导出当前词库」备份 —— 它存在 IndexedDB 里，同样会被清理。

这也是为什么**必须走 https**：Service Worker 只在 secure context 注册，
局域网 `http://192.168.x.x` 下不会注册，也就没有离线能力。

### 部署

仓库带 GitHub Pages 工作流（`.github/workflows/deploy.yml`），推到 `main` 即自动部署：

```bash
git push
```

想换平台也可以，`dist/` 是纯静态产物，base 用相对路径 + hash 路由，
**丢到任意子路径都能跑**，不需要服务端 rewrite 配置 —— Cloudflare Pages /
Vercel / Netlify 都可直接使用。

### 局域网直连（备用，完全不上公网）

Mac 和 iPad 在同一网络时可以不经过任何公网服务：

```bash
brew install mkcert
npm run build
python3 tools/serve_local.py
```

脚本会自动获取局域网 IP、生成证书（有效期 3 年），并打印访问地址。
Mac 端**不需要** `mkcert -install`（那要 sudo）；需要手动信任证书的是 iPad：

1. 把 `data/certs/rootCA.cer`（或 `rootCA.pem`）AirDrop / 邮件发到 iPad 并安装描述文件
   - iPad：**设置 → 通用 → VPN 与设备管理** → 找到「mkcert development CA」→ 安装
2. iPad：**设置 → 通用 → 关于本机 → 证书信任设置** → 打开该根证书的信任开关
   （iOS 13.3 之后必须手动打开，否则证书不会被信任）
3. Safari 打开 `https://<Mac IP>:8443/`（脚本会打印实际地址），此时不再提示证书问题
4. 分享 → **添加到主屏幕**

> ⚠️ 局域网方案只在设备处于同一网段时可用。若 Mac 在内网而 iPad 在外网，此路不通。
>
> 另外 iPad Safari 对「添加到主屏幕」的站点有一套存储清理策略（约 7 天不访问会清掉本地数据）。
> 内置词库打包在资源里不受影响，但**自定义导入的词库请用「导出当前词库」备份**。
> 走公网托管时 origin 始终存活，即便被清理也能重新下载自愈。

## 开发中的一些坑（已在代码里处理）

- **iOS 首次发声必须在用户手势的同步调用栈里**，否则静默失败 —— 所以所有朗读都由点击触发，
  「换词后自动朗读」开关只在页面发生过交互后才生效。
- `speechSynthesis.getVoices()` 在 iOS 上首次返回空数组，要等 `voiceschanged` 事件。
- `cancel()` 之后 iOS 的合成器会进入暂停态，必须紧跟一次 `resume()`。
- iOS 对长文本会截断，中文释义只朗读第一条。
- Service Worker 需要 secure context，局域网 `http://` 下不会注册（属预期行为）。

## 接入教材词表（Power Up 等）

App 支持导入自己的词表，所以任何教材的词汇表都能接进来。

### ⚠️ 版权

Power Up 是剑桥大学出版社的商业教材，教材正文、插图、音频受版权保护。
词汇表用于**自己孩子学习**属于个人使用，但：

> **不要把教材内容提交到公开仓库。** 本仓库是公开的，
> 把提取出的词表 commit 上去等于公开分发受版权材料。

所以生成的词库文件放在 `data/local/`（已 gitignore），通过 App 的导入功能加载到设备。

### 提取工具

`tools/extract_wordlist.py` 是**通用**的，不绑定任何一本教材的版式：

```bash
# 依赖 poppler
brew install poppler

# 整册合成一套
python3 tools/extract_wordlist.py textbook.pdf \
    --name "Power Up Level 1" \
    --out data/local/powerup-l1.json

# 按 Unit 拆成多套（配合孩子当前进度切换）
python3 tools/extract_wordlist.py textbook.pdf \
    --name "Power Up Level 1" \
    --out-dir data/local/powerup-l1 \
    --unit-pattern '^\s*Unit\s+(\d+)'
```

工作方式：

1. `pdftotext -layout` 提取文本层（**扫描版 PDF 没有文本层，需要先 OCR**）
2. 识别「序号 + 单词 + 词性 + 释义」的行，按序号连续性切分出各个词表区块
3. 释义优先用**教材自己的中文**（双语版）；纯英文教材则用 ECDICT 主词典补中文
4. 音标、词频一律从 ECDICT 补齐

产出格式与内置词库一致，直接可导入。

### 导入到设备

把生成的 JSON 传到设备（AirDrop / 邮件 / 网盘都行），然后在 App 里：

**词库 → 自定义词库 → 点文件选择 → 选 JSON → 导入**

导入后词库会出现在「自定义词库」列表里，可随时切换。导入的数据存在设备本地
（IndexedDB），同样受 iOS 存储清理策略影响，**记得用「导出当前词库」备份**。

---

## 拼写挑战的难度

| 难度 | 挖空 | 作答方式 |
|---|---|---|
| 简单 | 1 个 | 从 3 块字母砖里选 |
| 中等 | 2 个 | 从 4 块字母砖里选 |
| 困难 | 3 个 | 从 5 块字母砖里选 |
| 挑战 | 全部 | 用自绘的 26 字母键盘把整个单词拼出来 |

挑战模式刻意不用系统键盘 —— 系统键盘会联想提示，等于泄题。自绘键盘是 QWERTY 布局，
带退格键；槽位只读，只能顺序输入，保持难度。

填空模式下可以点字母砖改选（点错了不用提交重来），点字母框可以切换要改的位置，
另有「清空」一键重置。

### 连对鼓励语

连续答对到里程碑时会弹一句鼓励（英文大字 + 中文），并放一段更隆重的上行琶音：

| 连对 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11+ |
|---|---|---|---|---|---|---|---|---|---|---|
| | Good | Excellent | Great | Amazing | Superb | Brilliant | Outstanding | Incredible | Perfect | Unstoppable |

只在跨过门槛的那一题出现 —— 每题都显示会变成噪音。答错会清零。

达到最高一级（11 连对 Unstoppable）后会**一直保持**这一档的鼓励语，档位徽章
继续跟着连对数走，直到答错才重来。同一句鼓励语不会反复朗读，只有新达成的
那一档才播一次。

横幅可以点一下重听这句鼓励语。

音效不是简单的音阶跳动 —— 每个音的音高在内部继续上滑（`exponentialRampToValueAtTime`），
再叠一层泛音让声音不单薄，末音加颤音。鼓励语的朗读也会抬高音调、放慢一点点语速
（pitch 1.12 / rate 0.95），比平时念课文更有精神。

> 底部导航栏是固定定位的，内容较短时页面底部的「提交」按钮会落在它下面，
> 点下去就变成点导航链接（跳到别的页面）。两道保险：导航栏容器不吃点击事件
> （`pointer-events: none`），以及填空模式的操作区用 `position: sticky` 吸附在
> 导航栏上方，无论上方内容怎么增删都不会被遮住。

## 常用命令

```bash
npm run dev          # 开发服务器
npm run build        # 类型检查 + 打包
npm run preview      # 预览打包产物
npm run typecheck    # 只做类型检查
npm run lexicons     # 重新生成词库
npm run fetch:sources # 重新下载原始数据
npm run verify       # 校验词库产物
```
