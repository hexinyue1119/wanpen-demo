# 走进磕学 · 在线预览 Demo

非官方合作舞台与剧情短片互动唱片架档案站（公开静态预览版）。

- 在线访问：https://hexinyue1119.github.io/wanpen-demo/

本地预览：运行 `node scripts/preview.cjs`，打开 http://127.0.0.1:4320/ 。该预览包含当前工作分支，线上仍以合并发布后的版本为准。

检查：`node scripts/check-playback.cjs`、`node scripts/check-record-motion.cjs`。播放源仅使用明确的素材来源及审核过的备用源，与热度统计数据独立。

工作步骤见 `WORKLOG.md`，问题与修复见 `MISTAKES.md`。先在任务分支修改，准备预览与PR；合并main和发布分别等待用户明确同意。
