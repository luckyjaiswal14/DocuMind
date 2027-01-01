const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME });
  try {
    for (const width of [1360, 390]) {
      const film = width === 1360 && !!process.env.FILM;
      const pause = async () => {
        if (film) await p.waitForTimeout(1450);
      };
      const p = await browser.newPage({
        ...(film
          ? {
              recordVideo: {
                dir: "/tmp/dm-film",
                size: { width, height: 850 },
              },
            }
          : {}),
        viewport: { width, height: 850 },
      });
      p.setDefaultTimeout(4500);
      p.on("pageerror", console.error);
      const shot = async (name) => {
        assert(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        await p.screenshot({
          path: "docs/" + name + width + ".png",
          fullPage: true,
        });
      };
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      await p.goto(process.env.BASE_URL || "http://localhost:3197");
      await p.getByText("Explore with synthetic demo data").waitFor();
      await shot("entry");
      await pause();
      await p.getByText("Explore with synthetic demo data").click();
      await p.getByLabel("Appearance").selectOption("Dark");
      await click("Effective date · v2");
      await p.locator("mark:focus").waitFor();
      assert.equal(await p.locator("mark").innerText(), "Effective 2026-04-01");
      console.log(
        width,
        await p.evaluate(
          () => performance.getEntriesByName("first-evidence")[0].duration,
        ),
      );
      await shot("source");
      await pause();
      await click("Close sources");
      await click("Library");
      await shot("library");
      await click("Research");
      await shot("research");
      await click("Compare");
      await shot("compare");
      await pause();
      await click("Review decision");
      await p.getByLabel("Rationale").fill("Verified effective date");
      await click("Save review");
      await p.reload();
      await click("Review");
      await p.getByText("Export review").waitFor();
      await shot("review");
      await pause();
      await click("Simulate v2 revocation");
      await pause();
      await p.reload();
      await click("Review");
      await p.getByText(/Withheld/).waitFor();
      assert.equal(await p.getByText("Export review").count(), 0);
      await click("Library");
      assert.equal(await p.getByText("Ready · v2").count(), 0);
      if (film) {
        await p.close();
        await p.video().saveAs("docs/walkthrough.webm");
        continue;
      }
      await p.getByText("Sign in", { exact: true }).first().click();
      await p.locator(".private").waitFor();
      await shot("auth");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
