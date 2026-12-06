# CISP 研习室

面向 2027 年 CISE / CISO 备考的单人应用。读考点、做题、写错因，并在到期后换题复测。内置 82 道原创模拟题，覆盖官方 14 个知识域的 15 个考点，其中 33 道留作复测。

## 本地试用

Node.js 22.12 或更新版本。

```sh
npm ci
npm run build
npm run preview -- --port 4173
```

用普通浏览窗口打开 [本地预览](http://127.0.0.1:4173/)。在出现“可离线练习”后，可断网重开。开发时可运行 `npm run dev`；正式构建才注册离线缓存。测试训练规则运行 `npm test`。

数据保存在当前浏览器与域名的 SQLite 中。用“设备与备份”导出 `.db`；切换域名、端口或设备时，在新入口导入备份。学习库同时只由一个窗口打开。

## 今日计划与 AI 加练

系统在本机根据单题结果、信心和核过的理由安排复习。答错、猜对或理由待核的独立作答安排次日回练。到期后用独立新题答对并核对理由，间隔可按表现从 3 天拉长至 7、14、30 天。缺新题时保留复测任务并安排闭卷回忆。任务优先用当天剩余的学习时长处理到期考点。间隔是产品的初始规则，研究支持主动提取和分散复习，实际间隔会随考点和作答表现调整。[主动提取研究](https://doi.org/10.1111/j.1467-9280.2006.01693.x) · [间隔研究](https://doi.org/10.1111/j.1467-9280.2008.02209.x)

生成错题 AI 分析时，界面会显示考察的知识点、题干线索、可能错因和建议表述。今日任务也可单独生成 AI 加练，返回一项针对该考点的训练行动以及一道新情境题。AI 生成的题标为待核，作为补充练习。

## 导入 2026 年题库

打开“考试地图 → 2026 年题源 → 导入题库”，下载模板，并在窗口查看考点编号。给题源填入实际年份、修订版、来源链接和专用编号。题号和同类题组沿用原始标识，答案用 A–D。常规练习填 `practice`，只有用于到期验证的独立新题才填 `retest`。

导入前核对题目的本机使用权限、映射考点和答案。系统按题源编号和原题号识别重复，遇到冲突会停止整批导入。导入题存入本机 SQLite，随备份迁移。

中国信息安全测评中心的公开目录未列出 2026 年 CISE/CISO 正式题库。机构题集需先取得具体文件及本机使用说明。可在原平台作答后通过“登记外部练习”记录题号和个人笔记。[官方资料目录](https://www.itsec.gov.cn/ryzc/rsqsxz/) · [赛虎 2026 年 12 月模拟题说明](https://www.edusahoo.cn/detail/6546.html)

应用也内置 8 道 OWASP 公开练习，选自 Krishna Vedala 在 2026 年发布的社区题库，覆盖访问授权及配置管理。中文译改题按 CC BY-SA 4.0 分发，题面附原题、作者与许可链接。[原题库固定版本](https://github.com/kvedala/owasp-quiz/blob/c952b9b220be7284bcf2a69663c55e177fcd3f1e/frontend/public/owasp_top10_2025_questions_final.json) · [许可](https://github.com/kvedala/owasp-quiz#license)

## Netlify 部署和手机

在 Netlify 导入 GitHub 仓库，选择 `main` 分支。仓库中的 `netlify.toml` 指定构建命令、发布目录和函数目录。错题分析和加练分别使用同域名的 `/api/feedback` 和 `/api/plan`。项目也保留了 Vercel 部署入口。[Netlify 函数配置](https://docs.netlify.com/build/functions/configuration/)

手机用 Safari 或 Chrome 打开固定的正式 HTTPS 域名，将应用添加到主屏幕。第一次联网加载时等待“可离线练习”。从本地预览或其他域名迁移时，在旧入口导出 SQLite 备份，再从新入口导入。

## 开启 DeepSeek 表达建议

作答、错题和周报可独立使用。本地启用 AI 时，复制 `.env.example` 为 `.env.local` 后填写以下变量。在 Netlify 项目环境变量中设置生产环境的值，确保 Functions 运行时可读取，再重新部署。

| 服务端变量 | 值 |
| --- | --- |
| `DEEPSEEK_API_KEY` | 新建的 DeepSeek 服务端密钥 |
| `DEEPSEEK_BASE_URL` | 默认 `https://api.deepseek.com` |
| `DEEPSEEK_MODEL` | 默认 `deepseek-flash` |
| `TRAINING_ACCESS_TOKEN` | 另生成一个随机个人访问口令，例如用 `openssl rand -hex 24`，至少 32 字节 |

保存一条复盘理由后，点“生成 AI 建议”，填入个人访问口令。自编题的题意、答案依据和本人解释会通过站点的服务端函数发给 DeepSeek，结果只在本机写入学习库。[DeepSeek 接口](https://api-docs.deepseek.com/) · [Netlify 项目环境变量](https://docs.netlify.com/build/environment-variables/overview/)
