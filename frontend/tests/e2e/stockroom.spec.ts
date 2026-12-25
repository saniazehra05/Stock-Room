import { test, expect, Page } from "@playwright/test";

async function signIn(page: Page, username: string, password: string = "StockRoom#2026") {
  await page.goto("/login");
  await page.fill("#username", username);
  await page.fill("#password", password);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test.describe("StockRoom End-to-End Acceptance Suite", () => {
  test("1. Login error state & Admin dashboard figures match seed", async ({ page }) => {
    await page.goto("/login");
    await page.fill("#username", "meera");
    await page.fill("#password", "wrongpass");
    await page.click('button[type="submit"]');
    await expect(page.getByText("Wrong username or password.")).toBeVisible();

    await signIn(page, "meera");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(page.getByText("Paracetamol 500 mg by site")).toBeVisible();
    await expect(page.getByText("2,400")).toBeVisible();
    await expect(page.getByText("TR-0087 not yet received")).toBeVisible();
    await expect(page.getByText("PO-0142 part delivered")).toBeVisible();
  });

  test("2. Find stock works & shows no-match state", async ({ page }) => {
    await signIn(page, "meera");
    await page.goto("/stock/find");
    await expect(
      page.getByText("Total in stores and warehouse: 3,220 tablets. On the van: 200 more.")
    ).toBeVisible();

    await page.fill("#find-stock-query", "NonExistentMedicineXYZ");
    await page.click('button:has-text("Search")');
    await expect(page.getByText("No medicine matches")).toBeVisible();
  });

  test("3. Store staff RBAC, Schedule H block, and blind count hides expected qty", async ({
    page,
  }) => {
    await signIn(page, "staff");
    await expect(page).toHaveURL(/\/stock\/find/);

    // Direct URL access to restricted Setup page shows Forbidden
    await page.goto("/setup/users");
    await expect(page.getByText("You cannot do this")).toBeVisible();

    // Schedule H medicine blocked for Store Staff
    await page.goto("/movement/issue");
    await expect(
      page.getByText("Schedule H medicine. Please call the pharmacist. You cannot issue it.")
    ).toBeVisible();

    // Blind stock count NEVER reveals expected quantities
    await page.goto("/control/count");
    await expect(page.getByText("Count rack R2")).toBeVisible();
    await expect(
      page.getByText("The computer figure is hidden on purpose.")
    ).toBeVisible();
    await expect(page.locator("th:has-text('Expected')")).toHaveCount(0);
  });

  test("4. Pharmacist FEFO issue updates stock and Schedule H register", async ({
    page,
  }) => {
    await signIn(page, "anita");
    await expect(page).toHaveURL(/\/movement\/issue/);

    await expect(page.getByText("A101 (use first)")).toBeVisible();
    await expect(page.getByText("A145")).toBeVisible();
    await expect(page.getByRole("button", { name: "Use another batch" })).toHaveCount(0);

    await page.fill("#rx-doctor", "Dr. Verification");
    await page.fill("#rx-reg", "MH-99111");
    await page.fill("#rx-date", "2026-12-16");
    await page.click('button:has-text("Issue 10")');

    await expect(page.getByText("Issue 10 capsules?")).toBeVisible();
    await page.click('button:has-text("Yes, issue")');
    await expect(page.getByText("10 capsules issued")).toBeVisible();

    await page.click('button:has-text("View register")');
    await expect(page).toHaveURL(/\/control\/schedule-h/);
    await expect(page.getByText("Dr. Verification").first()).toBeVisible();
    await expect(page.getByText("MH-99111").first()).toBeVisible();
  });

  test("5. Warehouse manager PO total & Receive validation & Transfer Note", async ({
    page,
  }) => {
    await signIn(page, "suresh");
    await expect(page).toHaveURL(/\/movement\/orders/);
    await expect(page.getByText("Order total: Rs. 7,570.00")).toBeVisible();

    await page.goto("/movement/receive");
    await expect(page.getByText("Receive delivery")).toBeVisible();
    const arrivedInputs = page.locator('tbody input[type="number"]');
    await arrivedInputs.nth(2).fill("250");
    await page.click('button:has-text("Save delivery")');
    await expect(
      page.getByText("ORS sachet: 250 is more than the 200 ordered. Change it to save.")
    ).toBeVisible();

    await page.goto("/movement/dispatch");
    await expect(page.getByText("Automatic FEFO batch allocation")).toBeVisible();
    await expect(page.getByRole("button", { name: "Use another batch" })).toHaveCount(0);

    // Transfer Note printable document
    await page.goto("/movement/transfers");
    await expect(page.getByText("TR-0087")).toBeVisible();
    await page.locator('a:has-text("Transfer note")').first().click();
    await expect(page.getByText("STOCK TRANSFER NOTE")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "GREENKETTLE PHARMACY GROUP" })
    ).toBeVisible();
  });

  test("6. Store manager van arrival enforces >2% shortage note & updates store stock", async ({
    page,
  }) => {
    await signIn(page, "nashikmgr");
    await page.goto("/movement/van-arrivals");
    await expect(page.locator("#van-tr-num")).toHaveValue("TR-0087");

    const arrivedInputs = page.locator('tbody input[type="number"]');
    await arrivedInputs.first().fill("190");
    await expect(
      page.getByText("Paracetamol is short by 10 (5%). Above 2%, so the manager must add a note.")
    ).toBeVisible();

    await page.fill("#van-note", "1 strip missing in outer carton");
    await page.click('button:has-text("Confirm received")');
    await expect(page.getByText("TR-0087 received")).toBeVisible();
  });

  test("7. Store manager count approvals threshold & adjustment >50 admin rule", async ({
    page,
  }) => {
    await signIn(page, "storemgr");
    await page.goto("/control/approvals");
    await expect(page.getByText("Paracetamol 500 mg, P2403")).toBeVisible();
    await expect(page.getByText("Amoxicillin 500 mg, A101")).toBeVisible();
    await expect(page.getByText("Warehouse manager or admin")).toBeVisible();

    // Approve eligible 2-short Paracetamol difference
    await page.click('button:has-text("Approve")');
    await expect(page.getByText("Difference approved")).toBeVisible();

    // Adjustment > 50 units shows admin warning and sends to administrator
    await page.goto("/control/adjust");
    await expect(
      page.getByText("More than 50 units. An administrator must approve this.")
    ).toBeVisible();
    await page.click('button:has-text("Send for approval")');
    await expect(page.getByText("Sent to administrator")).toBeVisible();
  });

  test("8. Admin user creation forces first-time password change", async ({ page }) => {
    await signIn(page, "meera");
    await page.goto("/setup/users");
    await page.click('button:has-text("Add user")');
    await page.fill("#u-fullname", "Neha Verma");
    await page.fill("#u-username", "nehaverma");
    await page.fill("#u-temp-pass", "TempPass#1");
    await page.click('button:has-text("Create user")');
    await expect(page.getByText("User created")).toBeVisible();

    // Sign out via sidebar button
    await page.click('button[aria-label="Sign out"]');
    await expect(page).toHaveURL(/\/login/);

    // Sign in as new user -> redirected to /set-password
    await page.fill("#username", "nehaverma");
    await page.fill("#password", "TempPass#1");
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/set-password/);
    await expect(page.getByText("Set a new password")).toBeVisible();

    await page.fill("#newPassword", "KettleSafe#2027");
    await page.fill("#confirmPassword", "KettleSafe#2027");
    await page.click('button:has-text("Save password")');
    await expect(page).toHaveURL(/\/stock\/find/);
  });

  test("9. Public Sign up creates Store Staff account and can sign back in", async ({
    page,
  }) => {
    await page.goto("/login");
    await page.click('a:has-text("Sign up")');
    await expect(page).toHaveURL(/\/signup/);

    await page.fill("#signup-fullname", "Rohan Kulkarni");
    await page.fill("#signup-username", "rohan_k");
    await page.fill("#signup-password", "GreenKettle#88");
    await page.fill("#signup-confirm", "GreenKettle#88");
    await page.click('button:has-text("Create account")');

    await expect(page).toHaveURL(/\/stock\/find/);
    await expect(page.getByText("Store Staff").first()).toBeVisible();

    // Sign out and sign back in with the new credentials
    await page.click('button[aria-label="Sign out"]');
    await expect(page).toHaveURL(/\/login/);
    await signIn(page, "rohan_k", "GreenKettle#88");
    await expect(page).toHaveURL(/\/stock\/find/);
  });
});
