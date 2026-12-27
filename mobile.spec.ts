import { test, expect } from "@playwright/test";
test("mobile trip survives airplane mode and settles", async ({
  page,
  context,
}) => {
  page.on("pageerror", (e) => console.error(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("http://localhost:4191");
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  await click("Start on this device");
  await click("New trip");
  await page.getByLabel("Trip name").fill("Ella");
  await click("Create trip");
  await click("People");
  await page.getByLabel("Guest name").fill("Alex");
  await click("Add guest");
  await click("Overview");
  await click("Add expense");
  await page.getByLabel("Description").fill("Lunch");
  await page.getByLabel("You", { exact: true }).first().fill("1000");
  await click("Save expense · Rs. 1,000");
  await expect(page.locator(".hero")).toContainText("Rs. 500");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await page.reload();
  await page.getByText("Ella", { exact: false }).first().click();
  await click("Settle");
  page.on("dialog", (d) => d.accept(d.defaultValue()));
  await click("Mark paid");
  await click("Confirm receipt");
  await expect(page.getByText("All settled.")).toBeVisible();
  for (const [width, height] of [
    [375, 812],
    [812, 375],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
});
