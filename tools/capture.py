#!/usr/bin/env python
"""真实浏览器复核 + 截图：python playwright(chromium) 打开 file:// 原型，逐条断言并落图。

用法：python tools/capture.py
输出：screenshots/*.png，docs/checks/browser-check.log，退出码 0/1
"""
import sys
import datetime
from pathlib import Path
from playwright.sync_api import sync_playwright

REPO = Path(__file__).resolve().parent.parent
PROTO = REPO / "proto" / "publish"
SHOTS = REPO / "screenshots"
LOGS = REPO / "docs" / "checks"
SHOTS.mkdir(exist_ok=True)
LOGS.mkdir(parents=True, exist_ok=True)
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


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    ctx = browser.new_context(viewport={"width": 420, "height": 900}, device_scale_factor=2)
    page = ctx.new_page()
    page.set_default_timeout(8000)
    page_errors = []
    page.on("pageerror", lambda exc: page_errors.append(str(exc)))

    emit("publish prototype browser check")
    emit("time=" + now())
    emit("chromium=" + browser.version)
    emit("viewport=420x900 dpr=2 base=proto/publish/ (file://)")
    emit("")

    def shot(name):
        page.locator(".app").screenshot(path=str(SHOTS / name))

    # ---------- 画板 01：分流弹层 ----------
    page.goto(url("sheet.html"))
    page.wait_for_timeout(250)
    check("01 分流弹层默认打开", page.locator("[data-sheet]").is_visible(), "sheet visible")
    check("02 三个选项都渲染且有高度", page.locator("[data-sheet-item]").count() == 3 and all(
        page.locator("[data-sheet-item]").nth(i).bounding_box()["height"] > 30 for i in range(3)),
        "items=" + str(page.locator("[data-sheet-item]").count()))
    shot("01-sheet.png")
    page.click("[data-sheet-cancel]")
    page.wait_for_timeout(150)
    check("03 取消后弹层关闭、遮罩隐藏", (not page.locator("[data-sheet]").is_visible()) and (not page.locator("[data-sheet-mask]").is_visible()), "closed")
    page.click("[data-open-sheet]")
    page.wait_for_timeout(150)
    check("04 再次点发布可唤回弹层", page.locator("[data-sheet]").is_visible(), "reopened")

    page.click('[data-sheet-item="supply"]')
    page.wait_for_load_state("load")
    check("05 供给资源跳到 resource-supply.html", page.url.endswith("resource-supply.html"), page.url.split("/")[-1])
    check("06 供给占位页有占位标识与字段骨架", page.locator("#placeholder").is_visible() and page.locator(".form-row").count() == 6,
          "rows=" + str(page.locator(".form-row").count()))
    shot("03-resource-supply.png")

    page.goto(url("sheet.html"))
    page.wait_for_timeout(200)
    page.click('[data-sheet-item="demand"]')
    page.wait_for_load_state("load")
    check("07 需求资源跳到 resource-demand.html", page.url.endswith("resource-demand.html"), page.url.split("/")[-1])
    shot("04-resource-demand.png")

    page.goto(url("sheet.html"))
    page.wait_for_timeout(200)
    page.click('[data-sheet-item="feed"]')
    page.wait_for_load_state("load")
    check("08 发布动态跳到 publish.html", page.url.endswith("publish.html"), page.url.split("/")[-1])

    # ---------- 画板 02：编辑页正文边界 ----------
    page.wait_for_timeout(200)
    check("09 初始计数 0/1000", page.locator("[data-counter]").inner_text() == "0/1000", page.locator("[data-counter]").inner_text())
    check("10 初始发布按钮置灰", page.locator("[data-submit]").is_disabled(), "disabled=true")
    check("11 空正文画板同款锚点存在", page.locator("[data-body-warn]").is_visible() is False, "warn hidden")
    shot("02-publish.png")

    page.fill("[data-body]", "你好世界")
    page.wait_for_timeout(150)
    check("12 输入 4 字计数 4/1000", page.locator("[data-counter]").inner_text() == "4/1000", page.locator("[data-counter]").inner_text())
    check("13 4 字时按钮仍置灰", page.locator("[data-submit]").is_disabled(), "disabled=true")
    check("14 4 字时提示「正文至少 5 个字，当前 4 字」", page.locator("[data-body-warn]").inner_text().strip() == "正文至少 5 个字，当前 4 字",
          page.locator("[data-body-warn]").inner_text().strip())
    shot("12-body-4-disabled.png")

    page.click("[data-body]")
    page.keyboard.type("呀")
    page.wait_for_timeout(150)
    check("15 第 5 个字后计数 5/1000", page.locator("[data-counter]").inner_text() == "5/1000", page.locator("[data-counter]").inner_text())
    check("16 第 5 个字后按钮可用", page.locator("[data-submit]").is_enabled(), "enabled=true")
    shot("13-body-5-enabled.png")

    page.evaluate("""() => { var t = document.querySelector('[data-body]'); t.value = '字'.repeat(1001); t.dispatchEvent(new Event('input', { bubbles: true })); }""")
    page.wait_for_timeout(150)
    remained = page.locator("[data-body]").input_value()
    check("17 输入 1001 字被截断为 1000 字且计数 1000/1000",
          len(remained) == 1000 and page.locator("[data-counter]").inner_text() == "1000/1000",
          "len=" + str(len(remained)) + " counter=" + page.locator("[data-counter]").inner_text())

    # ---------- 图片：9 张、进度、拖动排序、删除 ----------
    page.fill("[data-body]", "你好世界呀")
    page.wait_for_timeout(100)
    for _ in range(9):
        page.click("[data-add-image]")
    page.wait_for_timeout(1400)
    check("18 加满 9 张后图片数 == 9", page.locator("[data-image]").count() == 9, "count=" + str(page.locator("[data-image]").count()))
    check("19 加满 9 张后添加入口隐藏", not page.locator("[data-add-image]").is_visible(), "add hidden")
    check("20 9 张全部上传完成（进度 100%）", page.locator('[data-image][data-status="done"]').count() == 9,
          "done=" + str(page.locator('[data-image][data-status="done"]').count()))
    check("21 已上传计数文案为 9", page.locator("[data-image-count]").inner_text().strip() == "9", page.locator("[data-image-count]").inner_text().strip())
    page.locator("#images").scroll_into_view_if_needed()
    page.wait_for_timeout(150)
    shot("14-images-9.png")

    ids_before = page.eval_on_selector_all("[data-image]", "els => els.map(e => e.dataset.id)")
    figs = page.locator("[data-image]")
    figs.nth(2).scroll_into_view_if_needed()
    page.wait_for_timeout(120)
    b0 = figs.nth(0).bounding_box()
    b2 = figs.nth(2).bounding_box()
    page.mouse.move(b0["x"] + b0["width"] / 2, b0["y"] + b0["height"] / 2)
    page.mouse.down()
    page.mouse.move(b2["x"] + b2["width"] / 2, b2["y"] + b2["height"] / 2, steps=12)
    page.wait_for_timeout(120)
    page.mouse.up()
    page.wait_for_timeout(250)
    ids_after = page.eval_on_selector_all("[data-image]", "els => els.map(e => e.dataset.id)")
    expected = [ids_before[1], ids_before[2], ids_before[0]] + ids_before[3:]
    check("22 拖动第 1 张到第 3 位后顺序真实改变", ids_after == expected,
          "after=" + ">".join(ids_after[:4]) + " expected=" + ">".join(expected[:4]))
    check("23 拖动后重新编号 1..9", page.eval_on_selector_all("[data-order]", "els => els.map(e => e.textContent).join(',')") == "1,2,3,4,5,6,7,8,9",
          "orders=" + page.eval_on_selector_all("[data-order]", "els => els.map(e => e.textContent).join(',')"))
    shot("15-reorder-after-drag.png")

    page.locator("[data-image] .del").first.click()
    page.wait_for_timeout(200)
    check("24 删除一张后剩 8 张且添加入口恢复", page.locator("[data-image]").count() == 8 and page.locator("[data-add-image]").is_visible(),
          "count=" + str(page.locator("[data-image]").count()))

    # ---------- 话题 / 可见范围 / 身份 ----------
    for i in range(3):
        page.locator("[data-topic]").nth(i).click()
    page.wait_for_timeout(120)
    check("25 选满 3 个话题后已选 3/3", page.locator("[data-topic-hint]").inner_text().strip() == "已选 3/3",
          page.locator("[data-topic-hint]").inner_text().strip())
    check("26 其余 5 个话题被禁用", page.locator('[data-topic][aria-disabled="true"]').count() == 5,
          "disabled=" + str(page.locator('[data-topic][aria-disabled="true"]').count()))
    page.locator("[data-topic]").nth(3).dispatch_event("click")
    page.wait_for_timeout(120)
    check("27 点第 4 个话题无效（仍为 3/3）", page.locator("[data-topic-hint]").inner_text().strip() == "已选 3/3",
          page.locator("[data-topic-hint]").inner_text().strip())
    check("28 可见范围 3 项且默认选中全部认证会员",
          page.locator("[data-visibility]").count() == 3 and page.locator('[data-visibility="all"]').is_checked(), "visibility=3")
    check("29 企业身份置灰并显示授权说明",
          page.locator('[data-identity="enterprise"]').is_disabled() and page.locator("[data-enterprise-hint]").is_visible(), "disabled+note")

    # ---------- 提交成功（审核提示） ----------
    page.locator("[data-submit]").click()
    page.wait_for_timeout(600)
    check("30 提交后出现「已提交，审核通过后可见」",
          page.locator("[data-submit-success]").is_visible() and "已提交，审核通过后可见" in page.locator("[data-submit-success]").inner_text(),
          "review notice visible")
    shot("16-submitted-review.png")

    # ---------- 退出编辑：草稿询问（真实交互） ----------
    page.goto(url("publish.html"))
    page.wait_for_timeout(200)
    page.fill("[data-body]", "这条内容还没有提交，直接返回应该先问一句。")
    page.wait_for_timeout(150)
    page.click("[data-back]")
    page.wait_for_timeout(200)
    check("31 有未提交内容时点返回弹出草稿询问", page.locator("[data-draft-dialog]").is_visible(), "dialog visible")
    check("32 弹窗两个按钮为「放弃 / 保存草稿」",
          page.locator("[data-draft-discard]").inner_text().strip() == "放弃" and page.locator("[data-draft-save]").inner_text().strip() == "保存草稿", "labels ok")
    shot("17-draft-dialog-live.png")
    page.click("[data-draft-save]")
    page.wait_for_timeout(250)
    check("33 选保存后弹窗关闭并提示草稿已保存",
          (not page.locator("[data-draft-dialog]").is_visible()) and page.evaluate("() => document.querySelector('[data-toast]') ? document.querySelector('[data-toast]').textContent : ''") == "草稿已保存",
          page.evaluate("() => document.querySelector('[data-toast]') ? document.querySelector('[data-toast]').textContent : ''"))

    # ---------- 五帧状态 ----------
    state_files = [
        ("state-empty-body.html", "empty-body", "05-state-empty-body.png"),
        ("state-upload-fail.html", "upload-fail", "06-state-upload-fail.png"),
        ("state-submit-fail.html", "submit-fail", "07-state-submit-fail.png"),
        ("state-draft-dialog.html", "draft-dialog", "08-state-draft-dialog.png"),
        ("state-network.html", "network", "09-state-network.png"),
    ]
    for fname, state, png in state_files:
        page.goto(url(fname))
        page.wait_for_timeout(220)
        check("34 状态帧 " + state + " 带 data-state 且渲染",
              page.locator('[data-state="' + state + '"]').count() == 1, fname)
        shot(png)

    page.goto(url("state-empty-body.html"))
    page.wait_for_timeout(150)
    check("35 空正文帧：计数 0/1000 且按钮置灰",
          page.locator("[data-counter]").inner_text() == "0/1000" and page.locator("[data-submit]").is_disabled(), "0/1000 disabled")

    page.goto(url("state-upload-fail.html"))
    page.wait_for_timeout(200)
    check("36 上传失败帧：8 成功 + 1 失败 + 1 个重试按钮",
          page.locator('[data-image][data-status="done"]').count() == 8 and page.locator('[data-image][data-status="failed"]').count() == 1 and page.locator("[data-retry]").count() == 1,
          "done=8 failed=1")
    page.click("[data-retry]")
    page.wait_for_timeout(900)
    check("37 点重试后该项转为完成（9/9）",
          page.locator('[data-image][data-status="failed"]').count() == 0 and page.locator('[data-image][data-status="done"]').count() == 9,
          "done=" + str(page.locator('[data-image][data-status="done"]').count()))
    shot("18-upload-retry-ok.png")

    page.goto(url("state-submit-fail.html"))
    page.wait_for_timeout(200)
    body_len = page.locator("[data-body-text]").inner_text().strip()
    check("38 提交失败帧：正文保留且长度 == 标记值", len(body_len) == int(page.get_attribute("[data-body-text]", "data-body-length")),
          "len=" + str(len(body_len)))
    check("39 提交失败帧：错误条 + 重新提交按钮", page.locator("[data-submit-error]").is_visible() and page.locator("[data-retry-submit]").count() == 1, "banner+retry")
    page.click("[data-retry-submit]")
    page.wait_for_timeout(800)
    check("40 重新提交后出现审核提示且正文未被清空",
          page.locator("[data-submit-success]").is_visible() and len(page.locator("[data-body-text]").inner_text().strip()) == len(body_len),
          "len=" + str(len(page.locator("[data-body-text]").inner_text().strip())))

    page.goto(url("state-draft-dialog.html"))
    page.wait_for_timeout(200)
    check("41 草稿询问帧：弹窗默认可见", page.locator("[data-draft-dialog]").is_visible(), "visible")

    page.goto(url("state-network.html"))
    page.wait_for_timeout(200)
    check("42 网络异常帧：提示 + 重试按钮", page.locator("[data-submit-error]").is_visible() and page.locator("[data-retry-submit]").count() == 1, "network+retry")

    # ---------- 新增画板：提交成功 / 企业身份置灰 ----------
    page.goto(url("state-submitted.html"))
    page.wait_for_timeout(220)
    check("43 提交成功画板：data-state=submitted 且文案可见",
          page.locator('[data-state="submitted"]').count() == 1
          and "已提交，审核通过后可见" in page.locator("[data-submitted-board]").inner_text(),
          "notice visible")
    check("44 提交成功画板：两个入口可见",
          page.locator("[data-view-posts]").is_visible() and page.locator("[data-publish-again]").is_visible(), "2 actions")
    shot("19-state-submitted.png")

    page.goto(url("state-identity-disabled.html"))
    page.wait_for_timeout(220)
    check("45 身份置灰画板：data-state 与置灰项",
          page.locator('[data-state="identity-disabled"]').count() == 1
          and page.locator('[data-identity="enterprise"]').is_disabled(), "enterprise disabled")
    check("46 身份置灰画板：原因文案与去认证链接可见",
          "企业认证未通过，暂不可用企业身份发布" in page.locator("[data-enterprise-hint]").inner_text()
          and page.locator("[data-enterprise-action]").is_visible(), "reason+action")
    shot("20-state-identity-disabled.png")
    page.locator('[data-identity="enterprise"]').dispatch_event("click")
    page.wait_for_timeout(150)
    check("47 点击置灰企业身份无效，仍为个人身份",
          page.locator('[data-identity="enterprise"]').get_attribute("aria-pressed") is None
          and page.locator('[data-identity="personal"]').get_attribute("aria-pressed") == "true", "unchanged")

    # ---------- 新增画板 14：企业身份已授权，可切换并以企业身份发布 ----------
    page.goto(url("state-identity-authorized.html"))
    page.wait_for_timeout(220)
    check("48 已授权画板：data-state=identity-authorized，个人默认选中且企业身份可点",
          page.locator('[data-state="identity-authorized"]').count() == 1
          and page.locator('[data-identity="personal"]').get_attribute("aria-pressed") == "true"
          and page.locator('[data-identity="enterprise"]').is_enabled(), "personal selected, enterprise enabled")
    check("49 已授权画板：展示授权账号「云栖智造」、已授权徽标与授权说明",
          "云栖智造" in page.locator("[data-authorized-note]").inner_text()
          and "企业管理员" in page.locator("[data-authorized-note]").inner_text()
          and page.locator("[data-auth-chip]").inner_text().strip() == "已授权", "account=云栖智造 badge=已授权")
    page.locator('[data-identity="enterprise"]').click()
    page.wait_for_timeout(180)
    check("50 已授权画板：点企业身份后切换成功，状态文案与发布按钮同步",
          page.locator('[data-identity="enterprise"]').get_attribute("aria-pressed") == "true"
          and page.locator('[data-identity="personal"]').get_attribute("aria-pressed") == "false"
          and page.locator("[data-identity-status]").inner_text().strip() == "当前以企业身份发布：云栖智造"
          and page.locator("[data-submit]").inner_text().strip() == "以企业身份发布",
          "status=当前以企业身份发布：云栖智造 label=以企业身份发布")
    shot("21-state-identity-authorized.png")
    page.locator("[data-submit]").click()
    page.wait_for_timeout(600)
    check("51 以企业身份发布：出现「已提交，审核通过后可见」并回显发布身份",
          page.locator("[data-submit-success]").is_visible()
          and "已提交，审核通过后可见" in page.locator("[data-submit-success]").inner_text()
          and page.locator("[data-submit-identity]").is_visible()
          and "企业身份 · 云栖智造（已授权）" in page.locator("[data-submit-identity]").inner_text()
          and page.locator("[data-submit-identity]").get_attribute("data-identity-used") == "enterprise",
          "published=企业身份 · 云栖智造（已授权）")
    shot("22-identity-authorized-submitted.png")

    # ---------- 弹层画板 ----------
    page.goto(url("modal-sensitive.html"))
    page.wait_for_timeout(220)
    marks = page.eval_on_selector_all("mark.mark", "els => els.map(e => e.textContent + '@' + e.dataset.start)")
    check("52 敏感词画板：两处高亮且位置为 15/33", marks == ["第一@15", "顶级@33"], "marks=" + "|".join(marks))
    check("53 敏感词画板：提示语与位置说明可见",
          "内容包含不适宜词语，请修改后提交" in page.locator("[data-submit-error]").inner_text()
          and "第 15-16 字" in page.locator("[data-error-labels]").inner_text(), "hint+labels")
    shot("10-modal-sensitive.png")

    page.goto(url("modal-draft.html"))
    page.wait_for_timeout(220)
    check("54 草稿弹层画板：两个按钮可见", page.locator("[data-draft-save]").is_visible() and page.locator("[data-draft-discard]").is_visible(), "2 buttons")
    shot("11-modal-draft.png")
    page.click("[data-draft-save]")
    page.wait_for_timeout(250)
    check("55 草稿弹层画板：保存后提示草稿已保存",
          page.evaluate("() => document.querySelector('[data-toast]') ? document.querySelector('[data-toast]').textContent : ''") == "草稿已保存", "toast ok")

    check("56 全流程无未捕获 JS 异常", len(page_errors) == 0, "pageerrors=" + str(len(page_errors)) + (" " + "|".join(page_errors[:3]) if page_errors else ""))

    browser.close()

total = len(results)
failed = len([r for r in results if not r[0]])
emit("")
for ok, name, detail in results:
    if not ok:
        emit("FAILED: " + name)
emit("TOTAL " + str(total) + " PASS " + str(total - failed) + " FAIL " + str(failed) + " EXIT " + ("0" if failed == 0 else "1"))
emit("screenshots=" + str(len(list(SHOTS.glob("*.png")))))

LOGS.joinpath("browser-check.log").write_text(chr(10).join(logs) + chr(10), encoding="utf-8")
sys.exit(0 if failed == 0 else 1)
