import { test, expect, type Page } from "@playwright/test";
test("mobile trip survives airplane mode and settles", async ({
  page,
  context,
}) => {
  page.on("pageerror", (e) => console.error(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await mockGoogle(page, "You");
  await page.goto("http://localhost:4191");
  const click = async (name: string) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  await click("Continue with Google");
  await expect(page.getByRole("heading", { name: "My trips" })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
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
  await page.getByRole("button", { name: /Ella/ }).click();
  await click("Settle");
  const amount = page.getByLabel("Amount (Rs.)");
  await expect(amount).toHaveValue("500");
  await amount.fill("500.25");
  await click("Record payment");
  await expect(page.getByRole("alert")).toContainText("0.25 more");
  await click("Cancel");
  await page.getByLabel("Paid by").selectOption({ label: "You (you)" });
  await page.getByLabel("Paid to").selectOption({ label: "Alex" });
  await amount.fill("12");
  await click("Record payment");
  await expect(page.getByRole("alert")).toContainText("No payment");
  await click("Cancel");
  await page.getByLabel("Paid by").selectOption({ label: "Alex (guest)" });
  await amount.fill("120.50");
  await click("Record payment");
  await expect(page.getByText("Confirm receipt")).toHaveCount(1);
  await click("Confirm receipt");
  await expect(amount).toHaveValue("379.5");
  await click("Record payment");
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

test("Home Screen metadata and install icons identify SplitMate", async ({
  page,
}) => {
  await page.goto("http://localhost:4191");
  await expect(page).toHaveTitle("SplitMate");
  await expect(
    page.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute("content", "SplitMate");
  const apple = await page
    .locator('link[rel="apple-touch-icon"]')
    .getAttribute("href");
  const manifest = await page.evaluate(async () =>
    (await fetch("/app.webmanifest")).json(),
  );
  expect(manifest.name).toBe("SplitMate");
  expect(manifest.short_name).toBe("SplitMate");
  expect(manifest.icons).toEqual(
    expect.arrayContaining(
      ["192x192", "512x512"].map((sizes) =>
        expect.objectContaining({ sizes, purpose: "any" }),
      ),
    ),
  );
  for (const { src, sizes } of [
    ...manifest.icons,
    { src: apple, sizes: "180x180" },
  ]) {
    const actual = await page.evaluate(async (url: string) => {
      const icon = new Image();
      icon.src = url;
      await icon.decode();
      const canvas = document.createElement("canvas");
      canvas.width = icon.naturalWidth;
      canvas.height = icon.naturalHeight;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw Error("No canvas");
      ctx.drawImage(icon, 0, 0);
      const colorAt = (x: number, y: number) =>
        Array.from(
          ctx.getImageData(x * canvas.width, y * canvas.height, 1, 1).data,
        );
      return {
        size: [icon.naturalWidth, icon.naturalHeight].join("x"),
        background: colorAt(0.1, 0.5),
        dot: colorAt(0.725, 0.275),
      };
    }, src);
    expect(actual).toEqual({
      size: sizes,
      background: [11, 165, 116, 255],
      dot: [255, 255, 255, 255],
    });
  }
});

test.describe("English sign-in", () => {
  test.use({ locale: "si-LK" });
  test("requests English Google controls on a Sinhala phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 660 });
    await page.route("**/api/sync", (route) =>
      route.fulfill({ json: { client: "test-client" } }),
    );
    await page.route("https://accounts.google.com/gsi/client**", (route) =>
      route.fulfill({
        contentType: "application/javascript",
        body: `const language=new URL(document.currentScript.src).searchParams.get('hl');
window.google={accounts:{id:{initialize(){},renderButton(host,options){
host.dataset.languages=language+','+options.locale
host.dataset.label=options.text
host.style.minWidth=options.width+'px'
}}}}`,
      }),
    );
    await page.goto("http://localhost:4191");
    const button = page.locator(".google-login");
    await expect(button).toHaveAttribute("data-languages", "en,en");
    await expect(button).toHaveAttribute("data-label", "continue_with");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(320);
  });
});

test("Google account name survives reload and clears on sign-out", async ({
  page,
}) => {
  const name = "Alexandra Wijesinghe";
  await page.setViewportSize({ width: 320, height: 660 });
  await mockGoogle(page, name);
  await page.goto("http://localhost:4191");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const account = page.getByText(name, { exact: true });
  await expect(account).toBeVisible();
  await expect(page.getByRole("heading", { name: "My trips" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  await page.reload();
  await expect(account).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(account).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(page.getByText("Start on this device")).toHaveCount(0);
  await page.reload();
  await expect(account).toHaveCount(0);
});

async function mockGoogle(page: Page, name: string) {
  await page.route("**/api/sync", (route) =>
    route.fulfill({
      json:
        route.request().method() === "GET"
          ? { client: "test-client" }
          : { subject: "account-1", name, trips: [], admitted: true },
    }),
  );
  await page.route("https://accounts.google.com/gsi/client**", (route) =>
    route.fulfill({
      contentType: "application/javascript",
      body: `window.google={accounts:{id:{
      initialize({callback}){this.signIn=callback},
      renderButton(host){
        const button=document.createElement("button");
        button.textContent="Continue with Google";
        button.onclick=()=>this.signIn({credential:"test"});
        host.append(button);
      }
    }}}`,
    }),
  );
}

test("previous device mode cannot open the ledger without Google", async ({
  page,
}) => {
  await mockGoogle(page, "Test User");
  await page.addInitScript(() => localStorage.setItem("account", "device"));
  await page.goto("http://localhost:4191");
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(page.getByText("New trip")).toHaveCount(0);
  await expect(page.getByText("Start on this device")).toHaveCount(0);
});

test("old device trips are imported only after Google sign-in and confirmation", async ({
  page,
  context,
}) => {
  await mockGoogle(page, "Me");
  await page.goto("http://localhost:4191");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open("splitra", 10);
      req.onupgradeneeded = () => {
        req.result.createObjectStore("profiles", { keyPath: "subject" });
        req.result
          .createObjectStore("queue", {
            keyPath: "sequence",
            autoIncrement: true,
          })
          .createIndex("subject", "subject");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const trip = crypto.randomUUID();
    const tx = db.transaction("profiles", "readwrite");
    tx.objectStore("profiles").put({
      subject: "device",
      trips: [
        {
          trip,
          me: trip,
          revision: 1,
          entries: [
            {
              id: crypto.randomUUID(),
              actor: trip,
              c: {
                type: "create",
                label: "Previous trip",
                name: "You",
                date: "2026-12-27",
              },
            },
          ],
        },
      ],
    });
    await new Promise<void>((r) => {
      tx.oncomplete = () => r();
    });
    db.close();
  });
  await page.getByRole("button", { name: "Continue with Google" }).click();
  const button = page.getByRole("button", { name: /Previous trip/ });
  await expect(page.getByText("Import my trips")).toBeVisible();
  await expect(button).toHaveCount(0);
  await context.setOffline(true);
  page.once("dialog", (d) => d.accept());
  await page.getByText("Import my trips").click();
  await expect(button).toBeVisible();
  await page.reload();
  await expect(button).toBeVisible();
  await expect(page.getByText("Import my trips")).toHaveCount(0);
});

test("an installed update preserves an open trip form until confirmed", async ({
  page,
}) => {
  await mockGoogle(page, "Taylor");
  await page.goto("http://localhost:4191");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page.getByRole("button", { name: "New trip" }).click();
  await page.getByLabel("Trip name").fill("Ella");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    await navigator.serviceWorker.register("/sw.js?next-release");
  });
  const upgrade = page.getByRole("button", { name: "Update now" });
  await expect(upgrade).toBeVisible();
  await expect(page.getByLabel("Trip name")).toHaveValue("Ella");
  await upgrade.click();
  await expect(page.getByRole("heading", { name: "My trips" })).toBeVisible();
  await expect(page.getByText("Taylor", { exact: true })).toBeVisible();
});

test("compact actions and custom transfers on narrow phones", async ({
  page,
  context,
}) => {
  await mockGoogle(page, "Taylor");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 4000 });
  const fits = async () => {
    for (const width of [320, 390, 430]) {
      await page.setViewportSize({ width, height: 740 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBe(width);
      const actions = page.locator(".quick-actions button");
      if (await actions.count()) {
        const positions = await actions.evaluateAll((nodes) =>
          nodes.map((n) => n.getBoundingClientRect().top),
        );
        expect(new Set(positions).size).toBe(1);
      }
      const clipped = await page
        .locator("button:visible")
        .evaluateAll((nodes) =>
          nodes
            .filter(
              (n) =>
                n.clientWidth < n.scrollWidth - 1 ||
                n.getBoundingClientRect().height < 44,
            )
            .map((n) => n.textContent),
        );
      expect(clipped).toEqual([]);
    }
  };
  await page.goto("http://localhost:4191");
  await click("Continue with Google");
  await page.getByText("My trips").waitFor();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await context.setOffline(true);
  await fits();
  await click("New trip");
  await page.getByLabel("Trip name").fill("Ella and Nuwara Eliya weekend");
  await click("Create trip");
  await click("People");
  for (const name of ["Alex", "Sam"]) {
    await page.getByLabel("Guest name").fill(name);
    await click("Add guest");
  }
  await fits();
  await click("Overview");
  await click("Add expense");
  await page.getByLabel("Description").fill("Train tickets");
  await page.getByLabel("Taylor", { exact: true }).first().fill("3000");
  await fits();
  await click("Save expense · Rs. 3,000");
  await expect(page.locator(".hero")).toContainText("2,000");
  await fits();
  const buttons = await page
    .locator(".quick-actions button")
    .evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect().width));
  expect(buttons).toHaveLength(3);
  expect(Math.max(...buttons)).toBeLessThan(150);
  await click("Settle up");
  await fits();
  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 640 });
    const controls = await page
      .locator(".transfer select, .amount-field input, .payment button")
      .evaluateAll((nodes) =>
        nodes.map((n) => {
          const box = n.getBoundingClientRect();
          return (
            box.width >= 44 &&
            box.height >= 44 &&
            box.top >= 0 &&
            document.elementFromPoint(
              box.left + box.width / 2,
              box.top + box.height / 2,
            ) === n
          );
        }),
      );
    expect(controls).toEqual([true, true, true, true]);
  }
  const paidBy = page.getByLabel("Paid by");
  await paidBy.selectOption({ label: "Alex (guest)" });
  const paidTo = page.getByLabel("Paid to");
  await expect(paidTo.locator("option").nth(1)).toHaveText(
    "Taylor · Suggested",
  );
  await paidTo.selectOption({ label: "Sam" });
  const amount = page.getByLabel("Amount (Rs.)");
  await expect(amount).toHaveValue("");
  await amount.fill("0");
  await click("Record payment");
  await expect(page.getByRole("alert")).toContainText("positive");
  await amount.fill("100.25");
  await click("Record payment");
  await expect(page.getByRole("alert")).toContainText("Sam");
  await click("Record anyway");
  await expect(page.locator(".receipt")).toHaveCount(1);
  await page.reload();
  await page.locator(".card").click();
  await click("Settle");
  await click("Confirm receipt");
  await expect(
    page.locator(".member-balance summary").filter({ hasText: "Alex" }),
  ).toContainText("899.75");
  await expect(
    page.locator(".member-balance summary").filter({ hasText: "Sam" }),
  ).toContainText("1,100.25");
  await paidBy.selectOption({ label: "Alex (guest)" });
  await amount.fill("900");
  await click("Record payment");
  await expect(page.getByRole("alert")).toContainText("0.25 more");
  await page
    .getByRole("button", { name: "Record anyway" })
    .evaluate((button) => {
      const target = button as HTMLButtonElement;
      target.click();
      target.click();
    });
  await expect(page.locator(".receipt")).toHaveCount(1);
  await click("Confirm receipt");
  await expect(
    page.locator(".member-balance summary").filter({ hasText: "Alex" }),
  ).toContainText("Gets Rs. 0.25");
  await click("Fund");
  await fits();
});

test("one sign-in download, local edits during a slow upload and cached startup", async ({
  page,
}) => {
  await mockGoogle(page, "Taylor");
  let lists = 0;
  const saves: number[] = [];
  let release!: () => void;
  const slow = new Promise<void>((resolve) => {
    release = resolve;
  });
  let resume!: () => void;
  const slowRefresh = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const entries: unknown[] = [];
  let trip = "";
  await page.route("**/api/sync", async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fallback();
    const body = req.postDataJSON();
    if (body.action === "list") {
      lists++;
      if (lists > 1) await slowRefresh;
      return route.fulfill({
        json: {
          subject: "account-1",
          name: "Taylor",
          admitted: true,
          trips: trip
            ? [{ trip, me: trip, entries, revision: entries.length }]
            : [],
        },
      });
    }
    saves.push(body.base);
    if (!body.base) await slow;
    trip = body.trip;
    entries.push({ id: body.id, c: body.c, actor: body.actor });
    return route.fulfill({ json: { revision: entries.length } });
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click({ timeout: 2500 });
  await page.goto("http://localhost:4191");
  await click("Continue with Google");
  await click("New trip");
  await page.getByLabel("Trip name").fill("Haputale");
  await click("Create trip");
  await expect.poll(() => saves).toEqual([0]);
  await click("People");
  await page.getByLabel("Guest name").fill("Alex");
  await click("Add guest");
  await page
    .locator("summary")
    .filter({ hasText: "Alex" })
    .waitFor({ timeout: 2500 });
  await click("Invite a friend");
  await expect(
    page.getByRole("button", { name: "Invite a friend" }),
  ).toBeDisabled();
  await click("Overview");
  await click("Add expense");
  await page.getByLabel("Description").fill("Lunch");
  await page.getByLabel("Taylor", { exact: true }).first().fill("200");
  await click("Save expense · Rs. 200");
  await expect(page.locator(".hero")).toContainText("Rs. 100");
  await expect(page.locator(".sync-review > summary")).toContainText(
    "3 pending",
  );
  await expect(page.locator(".upload-status")).toBeVisible();
  await expect(page.locator(".sync-review")).toBeHidden();
  expect(saves).toEqual([0]);
  release();
  await expect(page.locator(".sync-review")).toHaveCount(0);
  expect(saves).toEqual([0, 1, 2]);
  expect(lists).toBe(1);
  await page.reload();
  await expect.poll(() => lists).toBe(2);
  await page.locator(".card").click({ timeout: 2500 });
  await expect(page.locator(".hero")).toContainText("Rs. 100");
  await click("Add expense");
  await page.getByLabel("Description").fill("Next lunch");
  const loaded = page.waitForResponse(
    (r) => r.url().endsWith("/api/sync") && r.request().method() === "POST",
  );
  resume();
  await loaded;
  await expect(page.getByLabel("Description")).toHaveValue("Next lunch");
});

test("a remote edit preserves the queued change for explicit review", async ({
  page,
}) => {
  await mockGoogle(page, "Taylor");
  const trip = crypto.randomUUID();
  const entries = [
    {
      id: crypto.randomUUID(),
      actor: trip,
      c: { type: "create", name: "Taylor", label: "Ella", date: "2026-12-29" },
    },
  ];
  const requests: string[] = [];
  await page.route("**/api/sync", async (route) => {
    const req = route.request();
    if (req.method() === "GET") return route.fallback();
    const body = req.postDataJSON();
    if (body.action === "list")
      return route.fulfill({
        json: {
          subject: "account-1",
          name: "Taylor",
          admitted: true,
          trips: [{ trip, me: trip, revision: entries.length, entries }],
        },
      });
    requests.push(body.id);
    if (requests.length === 1) {
      entries.push({
        id: crypto.randomUUID(),
        actor: trip,
        c: { ...body.c, name: "Sam" },
      });
      return route.fulfill({
        status: 409,
        json: { error: "Revision changed. Review your edit." },
      });
    }
    expect(body.base).toBe(2);
    entries.push({ id: body.id, actor: trip, c: body.c });
    return route.fulfill({ json: { revision: 3 } });
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("http://localhost:4191");
  await click("Continue with Google");
  await page.locator(".card").click();
  await click("People");
  await page.getByLabel("Guest name").fill("Alex");
  await click("Add guest");
  await expect(page.locator(".sync-review > summary")).toContainText(
    "Review conflict",
  );
  await expect(
    page.locator("summary").filter({ hasText: "Sam" }),
  ).toBeVisible();
  await expect(page.locator(".pending-line")).toContainText("Alex");
  page.once("dialog", (dialog) => dialog.accept());
  await click("Retry on latest version");
  await expect(page.locator(".sync-review")).toHaveCount(0);
  await expect(
    page.locator("summary").filter({ hasText: "Alex" }),
  ).toBeVisible();
  expect(requests).toEqual([requests[0], requests[0]]);
});
