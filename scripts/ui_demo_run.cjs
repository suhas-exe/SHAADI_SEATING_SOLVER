// Headless click-through of the whole demo flow (TEST_PLAN.md section 9, E2E-01..08)
// in a fresh Chrome profile, with 17 checks.
//
// One-time setup (no change to package.json):  cd scripts && npm i --no-save puppeteer-core
// Run:  node scripts/ui_demo_run.cjs https://main.d22u2xny2qmsek.amplifyapp.com
//       node scripts/ui_demo_run.cjs https://main.d22u2xny2qmsek.amplifyapp.com --offline
//       (or http://localhost:5173 with `npm run dev` against a deployed API; CORS allows it)
// Uses the installed Chrome; set CHROME to another path if needed. Exit code 0 = all passed.
// Live runs create a test wedding through the real API.
const puppeteer = require("puppeteer-core");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const BASE = process.argv[2];
const OFFLINE = process.argv.includes("--offline");
const Q = OFFLINE ? "?demo=offline" : "";
const results = [];
const problems = [];
const check = (id, ok, msg) => {
  results.push(`${ok ? "PASS" : "FAIL"} ${id}  ${msg}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function clickText(page, selector, text) {
  const ok = await page.evaluate(
    (sel, t) => {
      const all = [...document.querySelectorAll(sel)].filter((e) => !e.disabled);
      const el =
        all.find((e) => e.textContent.trim() === t) ?? all.find((e) => e.textContent.includes(t));
      if (el) el.click();
      return Boolean(el);
    },
    selector,
    text,
  );
  if (!ok) throw new Error(`no ${selector} with text "${text}"`);
}
const waitText = (page, text, timeout = 30000) =>
  page.waitForFunction((t) => document.body.innerText.includes(t), { timeout }, text);
const bodyText = (page) => page.evaluate(() => document.body.innerText);

(async () => {
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1366, height: 900 });
  page.on("console", (m) => {
    // Failed responses are tracked with their URL below; skip the browser's generic line.
    if (m.text().startsWith("Failed to load resource")) return;
    if (m.type() === "error" || m.type() === "warning") problems.push(`console ${m.type()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("response", (r) => {
    const u = r.url();
    // A new wedding has no plan yet: GET /plan 404 "No plan yet" is expected.
    if (r.status() >= 400 && !(r.status() === 404 && u.includes("/plan/")))
      problems.push(`HTTP ${r.status()} ${r.request().method()} ${u}`);
  });
  page.on("requestfailed", (r) => problems.push(`request failed: ${r.url()} ${r.failure()?.errorText}`));

  const t0 = Date.now();
  // 1. Guests & hall: lawn tent + sample
  await page.goto(`${BASE}/${Q}`, { waitUntil: "networkidle0" });
  await clickText(page, "button", "Lawn with tent");
  await clickText(page, "button", "Load sample wedding");
  await page.waitForFunction(() => location.pathname.endsWith("/rules"), { timeout: 30000 });
  const wid = (await page.evaluate(() => location.pathname)).split("/")[2];
  check("UI-01", /^w_[a-z0-9]{8}$/.test(wid) || OFFLINE, `sample loaded, Rules tab, wedding ${wid}`);
  await page.evaluate(() => localStorage.setItem("probe", "1"));

  // 2. Rules: plain words, then Add rule on the existing pair
  await page.waitForSelector('input[aria-label="Rule in plain words"]', { timeout: 30000 });
  await page.type('input[aria-label="Rule in plain words"]', "Keep Raju Verma away from Mohan Verma");
  await clickText(page, "button", "Turn into a rule");
  await waitText(page, "(G117)");
  const ruleText = await bodyText(page);
  check("UI-02", ruleText.includes("Raju Verma (G002)") && ruleText.includes("Mohan Verma (G117)"), "rule parsed: Raju Verma (G002) and Mohan Verma (G117)");
  await clickText(page, "button", "Add rule");
  await waitText(page, "already kept apart");
  check("UI-03", (await page.evaluate(() => location.pathname)).includes(wid), "existing pair: 'already kept apart', same wedding kept");

  // 3. Solve
  await clickText(page, "a", "Solve");
  await waitText(page, "Run solver");
  const s0 = Date.now();
  await clickText(page, "button", "Run solver");
  await waitText(page, "Finished in", 60000);
  const solveText = await bodyText(page);
  const fin = (solveText.match(/Finished in [^\n·]+/) || [""])[0];
  check("UI-04", /plan version 1 saved/.test(solveText), `${fin.trim()} (click to result ${((Date.now() - s0) / 1000).toFixed(1)} s), version 1`);
  check("UI-05", solveText.includes("602.4"), "soft score 602.4 on the Solve tab");

  // 4. Hall map: Kamla, then Raju
  await clickText(page, "button, a", "Open the hall map");
  await page.waitForSelector("#guest-search-input", { timeout: 30000 });
  await page.type("#guest-search-input", "Kamla");
  await page.waitForFunction(() => [...document.querySelectorAll(".guest-list button")].some((b) => b.textContent.includes("Kamla Devi Sharma")), { timeout: 15000 });
  await clickText(page, ".guest-list button", "Kamla Devi Sharma");
  await waitText(page, "warmth 0.84");
  check("UI-06", (await bodyText(page)).includes("Warm zone (warmth 0.84)"), "Kamla: Warm zone (warmth 0.84)");
  await page.click("#guest-search-input");
  await page.keyboard.down("Control"); await page.keyboard.press("a"); await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.type("#guest-search-input", "Raju");
  await page.waitForFunction(() => [...document.querySelectorAll(".guest-list button")].some((b) => b.textContent.includes("Raju Verma")), { timeout: 15000 });
  await clickText(page, ".guest-list button", "Raju Verma");
  await waitText(page, "tables away from Mohan Verma");
  check("UI-07", (await bodyText(page)).includes("5 tables away from Mohan Verma"), "Raju: 5 tables away from Mohan Verma");

  // 5. Late RSVP
  await clickText(page, "a", "Late RSVP");
  await waitText(page, "Find seats for 6 guests");
  await clickText(page, "button", "Find seats for 6 guests");
  await waitText(page, "guests moved", 60000);
  const rsvpText = await bodyText(page);
  const banner = (rsvpText.match(/Sharma family \(6\) added\.[^\n]*/) || ["(no banner)"])[0];
  check("UI-08", /4 guests moved\. All rules still met\./.test(banner), banner);
  // The reasons are fetched per moved guest after the banner shows.
  const movedOk = await waitText(page, "Moved from", 20000).then(() => true, () => false);
  const why = ((await bodyText(page)).match(/Moved from [^\n]*/) || ["(none)"])[0];
  check("UI-09", movedOk, `Who moved, and why: "${why}"`);

  // 5b. E2E-06: pin Kamla, solve again, she stays; a move to a full table warns before any API call
  let lockCalls = 0;
  page.on("request", (q) => { if (q.url().endsWith("/lock")) lockCalls += 1; });
  await clickText(page, "a", "Hall map");
  await page.waitForSelector("#guest-search-input", { timeout: 30000 });
  await page.type("#guest-search-input", "Kamla");
  await page.waitForFunction(() => [...document.querySelectorAll(".guest-list button")].some((b) => b.textContent.includes("Kamla Devi Sharma")), { timeout: 15000 });
  await clickText(page, ".guest-list button", "Kamla Devi Sharma");
  await waitText(page, "Pin here");
  await clickText(page, "button", "Pin here");
  await waitText(page, "Unpin");
  if (!OFFLINE) {
  await clickText(page, "a", "Solve");
  await waitText(page, "Run solver again");
  await clickText(page, "button", "Run solver again");
  await page.waitForFunction(() => /plan version [3-9] saved/.test(document.body.innerText), { timeout: 60000 });
  await clickText(page, "a", "Hall map");
  await page.waitForSelector("#guest-search-input", { timeout: 30000 });
  await page.type("#guest-search-input", "Kamla");
  await page.waitForFunction(() => [...document.querySelectorAll(".guest-list button")].some((b) => b.textContent.includes("Kamla Devi Sharma")), { timeout: 15000 });
  await clickText(page, ".guest-list button", "Kamla Devi Sharma");
  await waitText(page, "Table T9 (");
  check("UI-15", (await bodyText(page)).includes("Unpin"), "pinned Kamla is still at T9 (and pinned) after Run solver again");
  } else {
    results.push("SKIP UI-15  offline: Run solver again replays the bundled plan (no solver in the browser), so pins are not kept");
  }
  const full = await page.evaluate(() => {
    const opt = [...document.querySelectorAll("#move-table-select option")].find((o) => {
      const m = o.textContent.match(/^(T\d+) \((\d+)\/(\d+)/);
      return m && m[1] !== "T9" && m[2] === m[3];
    });
    return opt ? opt.value : null;
  });
  const before = lockCalls;
  await page.select("#move-table-select", full);
  await new Promise((r) => setTimeout(r, 500));
  const moveState = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Move & Pin");
    return { disabled: btn ? btn.disabled : null, text: document.querySelector(".move-to-table")?.innerText ?? "" };
  });
  const warn = (moveState.text.match(/[^\n]*full[^\n]*/i) || [""])[0];
  check("UI-16", moveState.disabled === true && /full/i.test(warn) && lockCalls === before, `move to full ${full}: "${warn.trim()}", Move & Pin disabled, no /lock call`);

  // 5c. E2E-08 export: download the plan CSV from the Solve tab
  const dl = require("path").join(require("os").tmpdir(), "shaadi-ui-run-downloads");
  require("fs").rmSync(dl, { recursive: true, force: true });
  require("fs").mkdirSync(dl);
  const cdp = await page.createCDPSession();
  await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: dl });
  await clickText(page, "a", "Solve");
  await waitText(page, "Download plan as CSV");
  await clickText(page, "button", "Download plan as CSV");
  let csvFile = null;
  for (let i = 0; i < 40 && !csvFile; i++) {
    await new Promise((r) => setTimeout(r, 250));
    csvFile = require("fs").readdirSync(dl).find((f) => f.endsWith(".csv"));
  }
  const csv = csvFile ? require("fs").readFileSync(require("path").join(dl, csvFile), "utf8") : "";
  const lines = csv.split(/\r?\n/).filter(Boolean);
  check("UI-17", csv.startsWith("\ufeff") && lines[0].includes("guest_id,name,family_group,table_id,locked") && lines.length >= 395,
        `CSV ${csvFile}: BOM, header ok, ${lines.length - 1} rows`);

  // 6. Find your seat: QR link, then the guest page on a phone
  await clickText(page, "a", "Find your seat");
  await waitText(page, "Copy link");
  const seatHref = await page.evaluate(() => [...document.querySelectorAll("a")].map((a) => a.getAttribute("href")).find((h) => h && h.startsWith("/seat/")));
  check("UI-10", Boolean(seatHref) && seatHref.includes("hall=lawn_tent"), `seat link ${seatHref}`);
  const qrSrc = await page.evaluate(() => [...document.querySelectorAll("img")].map((i) => i.src).find((s) => s.startsWith("data:image")) || "");
  check("UI-11", qrSrc.length > 500, `QR image rendered (${qrSrc.length} chars of data URL)`);

  const phone = await browser.newPage();
  await phone.setViewport({ width: 375, height: 812, isMobile: true, hasTouch: true });
  phone.on("pageerror", (e) => problems.push(`phone page error: ${e.message}`));
  await phone.goto(`${BASE}${seatHref}${OFFLINE ? "&demo=offline" : ""}`, { waitUntil: "networkidle0" });
  // Offline state is per page: a fresh page has the pre-RSVP plan, so look up an original guest.
  const WHO = OFFLINE ? "Kamla Devi Sharma" : "Shanti Devi Sharma";
  await phone.type('input[placeholder="At least 2 letters"]', WHO.split(" ")[0]);
  await phone.waitForFunction((w) => [...document.querySelectorAll("li button")].some((b) => b.innerText.includes(w)), { timeout: 30000 }, WHO);
  await clickText(phone, "li button", WHO);
  await sleep(800);
  const seatText = await bodyText(phone);
  const overflow = await phone.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check("UI-12", /T\d+/.test(seatText) && /Row [A-Z]/.test(seatText), `phone seat page: ${(seatText.match(/Row [A-Z][^\n]*/) || [""])[0]}`);
  check("UI-13", overflow <= 0, `no sideways scroll at 375 px (overflow ${overflow}px)`);

  // 7. Refresh keeps the plan
  await page.goto(`${BASE}/w/${wid}/map${Q}`, { waitUntil: "networkidle0" });
  await waitText(page, "Hall map");
  const mapText = await bodyText(page);
  check("UI-14", !mapText.includes("No plan yet"), "direct /w/<id>/map link after refresh shows the saved plan");

  console.log(results.join("\n"));
  console.log(problems.length ? `\nPROBLEMS (${problems.length}):\n` + problems.join("\n") : "\nNo console errors, page errors or failed requests.");
  console.log(`\nwedding ${wid} · total ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  await browser.close();
  process.exit(results.some((r) => r.startsWith("FAIL")) || problems.length ? 1 : 0);
})().catch(async (e) => {
  console.log(results.join("\n"));
  console.log("ERROR:", e.message);
  if (problems.length) console.log(problems.join("\n"));
  process.exit(2);
});
