const puppeteer = require("puppeteer");
const TelegramBot = require("node-telegram-bot-api");
const fs = require("fs");

// ====== ENV (diisi di Railway nanti) ======
const BOT_TOKEN     = process.env.BOT_TOKEN;
const NOMOR_CABANG  = process.env.NOMOR_CABANG;
const USERNAME      = process.env.USERNAME;
const PASSWORD      = process.env.PASSWORD;
const LOGIN_URL     = process.env.LOGIN_URL || "https://courier.idexpress.com/";
const HEADLESS      = (process.env.HEADLESS || "true").toLowerCase() !== "false";

if (!BOT_TOKEN || !NOMOR_CABANG || !USERNAME || !PASSWORD) {
  console.error("❌ Set ENV: BOT_TOKEN, NOMOR_CABANG, USERNAME, PASSWORD");
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });

async function getJumlahBelumDisetor() {
  const browser = await puppeteer.launch({
    headless: HEADLESS,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--no-zygote",
      "--single-process",
    ],
  });
  const page = await browser.newPage();
  await page.goto(LOGIN_URL, { waitUntil: "networkidle2", timeout: 0 });

  try {
    await page.waitForSelector("#loginForm_branchNo", { timeout: 20000 });
    await page.type("#loginForm_branchNo", NOMOR_CABANG);
    await page.waitForSelector("#loginForm_username", { timeout: 20000 });
    await page.type("#loginForm_username", USERNAME);
    await page.waitForSelector("#loginForm_password", { timeout: 20000 });
    await page.type("#loginForm_password", PASSWORD);

    await Promise.all([
      page.click("button[type=submit]"),
      page.waitForNavigation({ waitUntil: "networkidle2", timeout: 60000 }),
    ]);

    const nilai = await page.evaluate(() => {
      const CURRENCY_RE = /^Rp\s?[\d.]+(?:,\d{2})?$/;

      function findElementWithLabel(label) {
        return Array.from(document.querySelectorAll("div,span,p,strong"))
          .find(el => (el.innerText || "").trim().includes(label)) || null;
      }

      function findCurrencyWithinCard(fromEl) {
        let node = fromEl;
        while (node && node !== document.body) {
          const hits = Array.from(node.querySelectorAll("div,span,p,strong"))
            .map(x => (x.innerText || "").trim())
            .filter(t => CURRENCY_RE.test(t));
          if (hits.length) return hits[0];
          node = node.parentElement;
        }
        return "";
      }

      const labelEl = findElementWithLabel("Jumlah Belum Disetor");
      if (!labelEl) return "";

      if (labelEl.nextElementSibling) {
        const t = (labelEl.nextElementSibling.innerText || "").trim();
        if (CURRENCY_RE.test(t)) return t;
      }
      return findCurrencyWithinCard(labelEl) || "";
    });

    await page.screenshot({ path: "dashboard.png", fullPage: true });
    await browser.close();
    return nilai;
  } catch (e) {
    try { await page.screenshot({ path: "error.png", fullPage: true }); } catch {}
    await browser.close();
    return null;
  }
}

bot.onText(/\/start/, (msg) => {
  bot.sendMessage(msg.chat.id, "👋 Kirim /totalcod untuk cek *Jumlah Belum Disetor*.", { parse_mode: "Markdown" });
});

bot.onText(/\/totalcod/, async (msg) => {
  const chatId = msg.chat.id;
  await bot.sendMessage(chatId, "⏳ Ambil data...");
  const nilai = await getJumlahBelumDisetor();

  if (nilai) {
    await bot.sendMessage(chatId, `✅ *Jumlah Belum Disetor:* ${nilai}`, { parse_mode: "Markdown" });
    if (fs.existsSync("dashboard.png")) await bot.sendPhoto(chatId, "dashboard.png", { caption: "📸 Dashboard" });
  } else {
    await bot.sendMessage(chatId, "❌ Gagal login / ambil data.");
    if (fs.existsSync("error.png")) await bot.sendPhoto(chatId, "error.png", { caption: "⚠️ Screenshot Error" });
  }
});

console.log("🤖 Bot siap. Kirim /totalcod di Telegram!");
