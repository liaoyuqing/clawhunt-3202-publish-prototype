#!/usr/bin/env python
"""AC1 真实浏览器录屏（rework-1 第 1 项）：分流弹层 → 供给资源占位页 → 返回 → 需求资源占位页。

用 Playwright Chromium 的 recordVideo 录真实浏览器画面（非手绘、非合成），同时在每一步做 DOM/URL 断言。
用法：python tools/record-flow.py
依赖：Python 3.11+、playwright、chromium（与 capture.py 同一可选档）；ffprobe/ffmpeg 可选，
      有则记录时长并额外转码一份 mp4（无剪辑，仅容器/编码转码）。
输出：docs/evidence/publish-sheet-flow.webm（Playwright 原始录屏）
      docs/evidence/publish-sheet-flow.mp4（若本机有 ffmpeg）
      docs/checks/record-flow.log（逐步断言 + 视频字节数/sha256/探测信息）
退出码：0 全部断言通过且录屏文件已落盘；1 有断言失败或录屏缺失。
"""
import datetime
import hashlib
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
PROTO = REPO / "proto" / "publish"
EVIDENCE = REPO / "docs" / "evidence"
LOGS = REPO / "docs" / "checks"
VIDEO_NAME = "publish-sheet-flow.webm"
MP4_NAME = "publish-sheet-flow.mp4"
BASE = PROTO.as_uri() + "/"

results = []
logs = []


def emit(line):
    print(line)
    logs.append(line)


def check(name, ok, detail=""):
    ok = bool(ok)
    results.append((ok, name, detail))
    emit(("[PASS] " if ok else "[FAIL] ") + name + (("  ->  " + str(detail)) if detail != "" else ""))


def url(name):
    return BASE + name


def now():
    return datetime.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def probe(path):
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return "ffprobe=not_found"
    try:
        r = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0",
                            "-show_entries", "stream=codec_name,width,height:format=duration,size",
                            "-of", "default=noprint_wrappers=1", str(path)],
                           capture_output=True, text=True, timeout=30)
        if r.returncode == 0:
            return " ".join(x.strip() for x in r.stdout.strip().splitlines() if x.strip())
        return "ffprobe_rc=" + str(r.returncode)
    except Exception as exc:
        return "ffprobe_error=" + str(exc)[:120]


def main():
    EVIDENCE.mkdir(parents=True, exist_ok=True)
    LOGS.mkdir(parents=True, exist_ok=True)
    tmp = Path(tempfile.mkdtemp(prefix="publish-record-"))
    dest = EVIDENCE / VIDEO_NAME
    mp4 = EVIDENCE / MP4_NAME
    video_bytes = 0
    page_errors = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        emit("publish prototype AC1 screen recording (real Chromium via Playwright recordVideo)")
        emit("time=" + now())
        emit("chromium=" + browser.version)
        emit("viewport=420x900 video=420x900 (Playwright recordVideo; mp4 upscaled 2x to 840x1800 for viewing)")
        emit("")
        ctx = browser.new_context(viewport={"width": 420, "height": 900},
                                 record_video_dir=str(tmp), record_video_size={"width": 420, "height": 900})
        page = ctx.new_page()
        page.set_default_timeout(8000)
        page.on("pageerror", lambda exc: page_errors.append(str(exc)))

        # 01 打开 sheet.html：弹层默认展开；先取消，便于演示“点底部发布再次唤起”
        page.goto(url("sheet.html"))
        page.wait_for_timeout(900)
        check("01 录屏开始：sheet.html 已加载，分流弹层默认展开", page.locator("[data-sheet]").is_visible(), "sheet visible")
        check("02 底部「发布」按钮可见可点", page.locator("[data-open-sheet]").is_visible() and page.locator("[data-open-sheet]").is_enabled(), "publish button visible")
        page.click("[data-sheet-cancel]")
        page.wait_for_timeout(700)
        check("03 点「取消」收起弹层（为演示再次唤起）", (not page.locator("[data-sheet]").is_visible()) and page.locator("[data-open-sheet]").is_visible(), "sheet closed")

        emit("  step: click bottom [data-open-sheet] -> sheet reopens")
        page.click("[data-open-sheet]")
        page.wait_for_timeout(1100)
        items = page.locator("[data-sheet-item]")
        labels = page.eval_on_selector_all("[data-sheet-item] .t", "els => els.map(e => e.childNodes[0].textContent.trim())")
        visible_all = items.count() == 3 and all(items.nth(i).is_visible() and items.nth(i).bounding_box()["height"] > 30 for i in range(3))
        check("04 点底部「发布」唤起弹层，三个选项可见", visible_all, "items=" + "|".join(labels))
        check("05 三个选项文案与顺序正确", labels == ["发布动态", "发布供给资源", "发布需求资源"], "labels=" + "|".join(labels))
        check("06 弹层锚点 #sheet-options 与取消按钮可见", page.locator("#sheet-options").is_visible() and page.locator("[data-sheet-cancel]").is_visible(), "anchor=#sheet-options")

        emit("  step: click [data-sheet-item=supply] -> resource-supply.html")
        page.click('[data-sheet-item="supply"]')
        page.wait_for_load_state("load")
        page.wait_for_timeout(1600)
        check("07 点「发布供给资源」进入 resource-supply.html 占位页",
              page.url.endswith("/resource-supply.html") and page.locator("#placeholder").is_visible()
              and "发布供给资源" in page.locator("#placeholder").inner_text() and page.locator(".form-row").count() == 6,
              "url=" + page.url.split("/")[-1] + " placeholder=visible rows=" + str(page.locator(".form-row").count()))

        emit("  step: browser Back -> sheet.html")
        page.go_back()
        page.wait_for_load_state("load")
        page.wait_for_timeout(900)
        check("08 浏览器返回 sheet.html", page.url.endswith("/sheet.html"), "url=" + page.url.split("/")[-1])
        if not page.locator("[data-sheet]").is_visible():
            page.click("[data-open-sheet]")
            page.wait_for_timeout(900)
        check("09 返回后分流弹层可见（如未恢复则再次点「发布」唤起）",
              page.locator("[data-sheet]").is_visible() and page.locator('[data-sheet-item="demand"]').is_visible(), "sheet visible")

        emit("  step: click [data-sheet-item=demand] -> resource-demand.html")
        page.click('[data-sheet-item="demand"]')
        page.wait_for_load_state("load")
        page.wait_for_timeout(1600)
        check("10 点「发布需求资源」进入 resource-demand.html 占位页",
              page.url.endswith("/resource-demand.html") and page.locator("#placeholder").is_visible()
              and "发布需求资源" in page.locator("#placeholder").inner_text() and page.locator(".form-row").count() == 6,
              "url=" + page.url.split("/")[-1] + " placeholder=visible rows=" + str(page.locator(".form-row").count()))
        check("11 两个资源占位页不同且都有 6 行字段骨架", page.url.endswith("/resource-demand.html") and page.locator("#placeholder").count() == 1 and page.locator(".form-row").count() == 6, "rows=6")

        emit("  step: browser Back -> sheet.html final frame")
        page.go_back()
        page.wait_for_load_state("load")
        page.wait_for_timeout(900)
        if not page.locator("[data-sheet]").is_visible():
            page.click("[data-open-sheet]")
            page.wait_for_timeout(900)
        check("12 录屏收尾：返回分流弹层且三个选项仍可见", page.locator("[data-sheet]").is_visible() and page.locator("[data-sheet-item]").count() == 3, "items=" + str(page.locator("[data-sheet-item]").count()))
        check("13 全程无未捕获 JS 异常", len(page_errors) == 0, "pageerrors=" + str(len(page_errors)) + (" " + "|".join(page_errors[:3]) if page_errors else ""))

        video = page.video
        ctx.close()
        if video is None:
            check("14 录屏文件已由 Playwright 保存", False, "video=missing")
        else:
            src = Path(video.path())
            if dest.exists():
                dest.unlink()
            shutil.copyfile(src, dest)
            video_bytes = dest.stat().st_size
            head = dest.read_bytes()[:4]
            is_ebml = head == bytes([0x1A, 0x45, 0xDF, 0xA3])
            check("14 录屏文件已由 Playwright 保存为 WebM（EBML 头、非空）", dest.exists() and is_ebml and video_bytes > 10000,
                  "file=docs/evidence/" + VIDEO_NAME + " bytes=" + str(video_bytes) + " magic=" + head.hex())
        browser.close()

    emit("")
    if dest.exists() and video_bytes > 0:
        emit("video=docs/evidence/" + VIDEO_NAME + " bytes=" + str(video_bytes) + " sha256=" + sha256(dest))
        emit("probe(webm): " + probe(dest))
        ffmpeg = shutil.which("ffmpeg")
        if ffmpeg:
            if mp4.exists():
                mp4.unlink()
            r = subprocess.run([ffmpeg, "-y", "-v", "error", "-i", str(dest), "-vf", "scale=840:1800:flags=lanczos",
                                "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
                                "-movflags", "+faststart", "-an", str(mp4)],
                               capture_output=True, text=True, timeout=300)
            if r.returncode == 0 and mp4.exists() and mp4.stat().st_size > 10000:
                emit("mp4=docs/evidence/" + MP4_NAME + " bytes=" + str(mp4.stat().st_size) + " sha256=" + sha256(mp4) + " derived_from=webm upscale_2x_no_edit")
                emit("probe(mp4): " + probe(mp4))
            else:
                emit("mp4=skipped ffmpeg_rc=" + str(r.returncode) + " " + (r.stderr or "").strip()[:200])
        else:
            emit("mp4=skipped ffmpeg_not_found")
    shutil.rmtree(tmp, ignore_errors=True)

    total = len(results)
    failed = len([r for r in results if not r[0]])
    emit("")
    for ok, name, detail in results:
        if not ok:
            emit("FAILED: " + name)
    emit("TOTAL " + str(total) + " PASS " + str(total - failed) + " FAIL " + str(failed) + " EXIT " + ("0" if failed == 0 else "1"))
    emit("log=docs/checks/record-flow.log")
    LOGS.joinpath("record-flow.log").write_text("\n".join(logs) + "\n", encoding="utf-8")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
