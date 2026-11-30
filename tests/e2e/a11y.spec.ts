import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Offerprint@Demo2026";

const USERS = {
  hr: "tara.joshi@nimbusledger.example",
  candidate: "riya.verma@inbox.example",
  coordinator: "meera.rao@riverbendit.example",
  admin: "admin@offerprint.example",
} as const;

type Role = keyof typeof USERS;

async function expectNoViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const summary = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.help} -> ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`,
  );
  expect(summary, `Accessibility violations on ${label}`).toEqual([]);
}

async function checkRoute(page: Page, path: string) {
  const response = await page.goto(path);
  expect(response?.status(), `${path} should render`).toBeLessThan(400);
  await page.locator("main").first().waitFor();
  await expectNoViolations(page, path);
}

async function logIn(page: Page, email: string) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(DEMO_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((url) => url.pathname !== "/login");
}

/** Reads the first link under a list page that points inside the given path prefix. */
async function firstLinkHref(page: Page, listPath: string, prefix: string): Promise<string | null> {
  await page.goto(listPath);
  const link = page.locator(`main a[href^="${prefix}"]`).first();
  if ((await link.count()) === 0) {
    return null;
  }
  return link.getAttribute("href");
}

test.describe("public pages", () => {
  for (const path of ["/", "/login", "/signup", "/register-company", "/reset-password", "/verify"]) {
    test(`${path} has no WCAG A or AA violations`, async ({ page }) => {
      await checkRoute(page, path);
    });
  }

  test("the verify lookup with no match has no violations", async ({ page }) => {
    await checkRoute(page, "/verify?code=OP-0000-000000&email=nobody%40inbox.example");
  });

  test("the signup form with the hiring option has no violations", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "I hire for a company" }).click();
    await expectNoViolations(page, "/signup (company flow)");
  });

  test("a login error state has no violations", async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email address").fill("nobody@inbox.example");
    await page.getByLabel("Password").fill("not-the-password");
    await page.getByRole("button", { name: "Log in" }).click();
    await page.getByRole("alert").first().waitFor();
    await expectNoViolations(page, "/login (error)");
  });
});

/** Logs in once per describe block and hands the logged-in page to each test. */
function useLoggedInPage(role: Role): PageGetter {
  let context: BrowserContext | undefined;
  let page: Page | undefined;

  test.beforeAll(async ({ browser }) => {
    context = await browser.newContext();
    page = await context.newPage();
    await logIn(page, USERS[role]);
  });

  test.afterAll(async () => {
    await context?.close();
  });

  return () => {
    if (!page) {
      throw new Error(`The ${role} session did not start.`);
    }
    return page;
  };
}

type PageGetter = () => Page;

/** One login per role (login is rate limited): list routes, then optional detail pages found by links. */
function describeRole(role: Role, routes: string[], details?: (getPage: PageGetter) => void) {
  test.describe(`${role} pages`, () => {
    const getPage = useLoggedInPage(role);
    for (const path of routes) {
      test(`${path} has no WCAG A or AA violations`, async () => {
        await checkRoute(getPage(), path);
      });
    }
    details?.(getPage);
  });
}

/** Opens the first detail link found on a list page and checks it. */
async function checkFirstLinkedPage(page: Page, listPath: string, prefix: string, what: string) {
  const href = await firstLinkHref(page, listPath, prefix);
  expect(href, `${what} is linked from ${listPath}`).not.toBeNull();
  await checkRoute(page, href ?? listPath);
}

describeRole(
  "hr",
  [
    "/hr",
    "/hr/issue",
    "/hr/checks",
    "/hr/queue",
    "/org/team",
    "/org/settings",
    "/staff/status",
    "/notifications",
    "/report",
  ],
  (getPage) => {
    test("an issued offer page has no violations", async () => {
      await checkFirstLinkedPage(getPage(), "/hr", "/offers/", "an issued offer");
    });

    test("the public verify page for that offer has no violations", async () => {
      const page = getPage();
      await checkFirstLinkedPage(page, "/hr", "/offers/", "an issued offer");
      const verifyHref = await page.locator('main a[href^="/verify/"]').first().getAttribute("href");
      expect(verifyHref, "the offer page links to its public verify page").not.toBeNull();
      await checkRoute(page, verifyHref ?? "/verify");
    });

    test("an offer batch page has no violations", async () => {
      await checkFirstLinkedPage(getPage(), "/hr", "/hr/batches/", "an offer batch");
    });
  },
);

describeRole(
  "candidate",
  [
    "/candidate",
    "/candidate?tab=requests",
    "/candidate?tab=shared",
    "/candidate?tab=activity",
    "/candidate/upload",
    "/settings",
    "/insights",
    "/notifications",
    "/report",
    "/share/not-a-real-token",
  ],
  (getPage) => {
    test("an uploaded letter result page has no violations", async () => {
      await checkFirstLinkedPage(getPage(), "/candidate", "/submissions/", "an uploaded letter");
    });

    test("an issued offer page has no violations", async () => {
      await checkFirstLinkedPage(getPage(), "/candidate", "/offers/", "an issued offer");
    });
  },
);

describeRole("coordinator", ["/coordinator", "/org/team", "/org/settings", "/notifications"]);

describeRole("admin", ["/admin", "/admin/audit", "/notifications"], (getPage) => {
  test("a case review page has no violations", async () => {
    await checkFirstLinkedPage(getPage(), "/admin", "/admin/cases/", "an open case");
  });

  test("the participant view of the same case has no violations", async () => {
    const page = getPage();
    const href = await firstLinkHref(page, "/admin", "/admin/cases/");
    expect(href, "an open case is linked from /admin").not.toBeNull();
    await checkRoute(page, (href ?? "").replace("/admin/cases/", "/cases/"));
  });
});
