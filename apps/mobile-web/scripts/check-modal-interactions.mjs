import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mockLocationServices } from "./location-fixture.mjs";

const browser = await chromium.launch({ channel: "chrome", headless: true });
const base = process.env.MEETPAL_URL || "http://127.0.0.1:4311";
try {
  for (const touch of [true, false]) {
    const context = await browser.newContext({
      viewport: { width: 375, height: 667 },
      isMobile: touch,
      hasTouch: touch,
    });
    await mockLocationServices(context, { ipCity: "海口市" });
    const page = await context.newPage();
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${base}/`);
    await page
      .locator('.city-trigger[aria-busy="false"] .city-name')
      .getByText("海口市", { exact: true })
      .waitFor();
    const activate = async (locator) =>
      touch ? locator.tap() : locator.press("Enter");
    for (const large of [false, true]) {
      if (large)
        await page
          .getByRole("button", { name: "使用大字号", exact: true })
          .click();
      for (const kind of ["login", "city"]) {
        await page.goto(`${base}${kind === "login" ? "/me" : "/"}`);
        const trigger =
          kind === "login"
            ? page.getByRole("button", { name: "登录/注册", exact: true })
            : page.locator(".city-trigger");
        await page.locator(".screen-content").evaluate((el) => {
          el.scrollTop = 70;
        });
        await trigger.scrollIntoViewIfNeeded();
        if (!touch) await trigger.focus();
        const before = await page
          .locator(".screen-content")
          .evaluate((el) => ({ scroll: el.scrollTop, width: el.clientWidth }));
        assert.equal(
          await trigger.evaluate(
            (el) => getComputedStyle(el).webkitTapHighlightColor,
          ),
          "rgba(0, 0, 0, 0)",
        );
        await page.evaluate(() => {
          window.modalFrames = [];
          let frame = 0;
          const capture = () => {
            const dialog = document.querySelector("dialog[open]");
            if (dialog) {
              const { x, y, width, height } = dialog.getBoundingClientRect();
              window.modalFrames.push({
                x,
                y,
                width,
                height,
                scroll: document.querySelector(".screen-content").scrollTop,
              });
            }
            if (++frame < 30) requestAnimationFrame(capture);
          };
          requestAnimationFrame(capture);
        });
        await activate(trigger);
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        assert.equal(
          await dialog
            .locator("h2")
            .evaluate((el) => el === document.activeElement),
          true,
        );
        await page.waitForTimeout(550);
        const frames = await page.evaluate(() => window.modalFrames);
        assert(frames.length > 5);
        for (const frame of frames)
          assert.deepEqual(
            frame,
            frames[0],
            "dialog must not shift between opening frames",
          );
        assert.equal(frames[0].scroll, before.scroll);
        assert.equal(
          await page
            .locator(".screen-content")
            .evaluate((el) => el.clientWidth),
          before.width,
        );
        assert.equal(
          await page
            .locator(".screen-content")
            .evaluate((el) => getComputedStyle(el).overflowY),
          "hidden",
        );
        await page.keyboard.press("Tab");
        assert.equal(
          await page
            .getByRole("button", { name: "关闭弹窗" })
            .evaluate((el) => el === document.activeElement),
          true,
        );
        assert.equal(
          await page
            .getByRole("button", { name: "关闭弹窗" })
            .evaluate((el) => getComputedStyle(el).outlineStyle),
          "solid",
        );
        await page.keyboard.press("Shift+Tab");
        assert(
          await dialog.evaluate(
            (el) =>
              el.contains(document.activeElement) ||
              document.activeElement === document.body,
          ),
          "focus cannot enter background controls",
        );
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "detached" });
        assert.deepEqual(
          await page.locator(".screen-content").evaluate((el) => ({
            scroll: el.scrollTop,
            width: el.clientWidth,
          })),
          before,
        );
        if (!touch)
          assert(await trigger.evaluate((el) => el === document.activeElement));
        await activate(trigger);
        await dialog.waitFor();
        const bounds = await dialog.boundingBox();
        // Dialog padding is inside; a drag ending on the backdrop must not dismiss.
        await page.mouse.click(bounds.x + 3, bounds.y + 3);
        assert.equal(await dialog.count(), 1);
        await page.mouse.move(bounds.x + 3, bounds.y + 3);
        await page.mouse.down();
        await page.mouse.move(2, 2);
        await page.mouse.up();
        assert.equal(await dialog.count(), 1);
        if (touch) await page.touchscreen.tap(2, 2);
        else await page.mouse.click(2, 2);
        await dialog.waitFor({ state: "detached" });
        assert(await trigger.evaluate((el) => el === document.activeElement));
        console.log(
          `PASS ${touch ? "touch" : "keyboard"} / ${large ? "large" : "normal"} / ${kind}: transparent highlight, stable frames, scroll and focus`,
        );
      }
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
} finally {
  await browser.close();
}
