# 证据目录说明（AC1 录屏 / 画板截图）

本目录保存 AC1 返修补录的**真实浏览器录屏**；截图仍在仓库根目录 `screenshots/`，断言日志在 `docs/checks/`。

| 文件 | 说明 |
| --- | --- |
| `publish-sheet-flow.webm` | Playwright `recordVideo` 原始录屏：Chromium 156.0.8078.4，viewport 420×900，VP9，420×900、约 9.28 秒、708,564 字节 |
| `publish-sheet-flow.mp4` | 同一段 webm 的 H.264 转码（ffmpeg 仅等比放大 2 倍到 840×1800 便于查看，未剪辑、未加旁白/字幕），约 9.28 秒、621,021 字节 |

## 录的是什么

1. 打开 `proto/publish/sheet.html`：分流弹层默认展开，先点「取消」收起，再点页面底部「发布」重新唤起弹层——三个选项（发布动态 / 发布供给资源 / 发布需求资源）与「取消」均可见。
2. 点「发布供给资源」→ 真实跳转到 `resource-supply.html` 占位页（6 行字段骨架）。
3. 浏览器后退回 `sheet.html`（弹层仍在/必要时再次点「发布」唤起）。
4. 点「发布需求资源」→ 真实跳转到 `resource-demand.html` 占位页（6 行字段骨架）。
5. 浏览器后退回 `sheet.html`，收尾帧三个选项仍可见。

每一步都有对应的 DOM/URL 断言，共 14 条，写入 `docs/checks/record-flow.log`（TOTAL 14 · PASS 14 · FAIL 0 · EXIT 0）。

## 如何复跑

```bash
python -m pip install playwright
python -m playwright install chromium
python tools/record-flow.py
```

- 脚本：`tools/record-flow.py`（已入库）。依赖 Python 3.11+、playwright、chromium；与 `tools/capture.py` 同一可选档。
- 本机有 ffmpeg/ffprobe 时，脚本会记录视频时长/分辨率，并额外生成 `publish-sheet-flow.mp4`（`-vf scale=840:1800:flags=lanczos` + libx264，无剪辑）；没有 ffmpeg 时只产 webm，主证据不受影响。
- 直接双击 webm/mp4 即可播放；录屏是浏览器真实渲染帧，不是手绘、合成或截图拼接。
- 原截图与断言日志保留：`screenshots/01-sheet.png`、`03-resource-supply.png`、`04-resource-demand.png` 及 `docs/checks/{check-all,check-groups,browser-check,file-protocol}.log` 对应 AC1/回归断言仍由 `tools/check.mjs`、`tools/capture.py` 校验。
- 录屏与截图均为虚构演示数据，不含任何密钥、口令、连接串或真实用户信息。
