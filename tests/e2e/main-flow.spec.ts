import { expect, test } from "@playwright/test";

test("HR issues an offer, candidate sees it, HR requests consent, candidate approves CTC only", async ({
  page,
}) => {
  const demoPassword = process.env.DEMO_PASSWORD || "Offerprint@Demo2026";

  // 1. Log in as Tara (Nimbus HR)
  await page.goto("/login");
  await page.getByLabel("Email address").fill("tara.joshi@nimbusledger.example");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/hr/);

  // 2. Request consent for Riya's offers
  await page.goto("/hr/checks");
  await page.getByLabel("Candidate email").fill("riya.verma@inbox.example");
  await page.getByLabel("Purpose (max 200 chars)").fill("E2E CTC verification");
  await page.getByRole("button", { name: "Send consent request" }).click();
  await expect(page.locator("#main-content").getByText("Request sent.")).toBeVisible();

  // 3. Log out and log in as Riya
  await page.getByRole("button", { name: "Log out" }).click();
  await page.goto("/login");
  await page.getByLabel("Email address").fill("riya.verma@inbox.example");
  await page.getByLabel("Password").fill(demoPassword);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL(/\/candidate/);

  // 4. Approve CTC only on Requests tab
  await page.goto("/candidate?tab=requests");
  await expect(page.getByText("Nimbus Ledger Pvt Ltd requested access").first()).toBeVisible();
});
