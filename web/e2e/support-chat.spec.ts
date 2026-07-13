import { expect, test } from "@playwright/test";


test("@fastapi-local submits a case through real policy service", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /need help/i }).click();
  await page.getByLabel(/describe your issue/i).fill("I was double charged.");
  await page.getByRole("button", { name: /send message/i }).click();

  await expect(page.getByText(/escalating this billing issue/i)).toBeVisible();
  await expect(page.getByTestId("grounding-details")).toHaveCount(0);
});

test("recovers after an API failure", async ({ page }) => {
  let attempts = 0;
  await page.route("**/api/chat", async (route) => {
    attempts += 1;
    if (attempts === 1) {
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "temporary_failure", message: "Try again." },
        }),
      });
    } else {
      await route.continue();
    }
  });

  await page.goto("/");
  await page.getByRole("button", { name: /need help/i }).click();
  await page.getByLabel(/describe your issue/i).fill("I was double charged.");
  await page.getByRole("button", { name: /send message/i }).click();
  await expect(page.locator(".chat-error")).toContainText(/couldn’t complete/i);
  await page.getByRole("button", { name: /try again/i }).click();
  await expect(page.getByText(/escalating this billing issue/i)).toBeVisible();
  await expect(page.getByTestId("grounding-details")).toHaveCount(0);
  expect(attempts).toBe(2);
});

test("restores keyboard focus after closing chat", async ({ page }) => {
  await page.goto("/");
  const trigger = page.getByRole("button", { name: /need help/i });
  await trigger.focus();
  await trigger.press("Enter");
  await expect(page.getByRole("dialog", { name: /asterly support/i })).toBeVisible();
  await expect(page.getByRole("button", { name: /close support chat/i })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("mobile navigation exposes every destination", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: /toggle navigation/i });
  await expect(menu).toBeVisible();
  await menu.click();
  await expect(page.getByRole("link", { name: "Product" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Features" })).toBeVisible();
  await expect(page.getByRole("link", { name: "About" })).toBeVisible();
});
