const http = require("http");
const fs = require("fs");
const path = require("path");
const TelegramBot = require("node-telegram-bot-api");

const PORT = process.env.PORT || 3000;
const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID;
const FIREBASE_DB_URL = process.env.FIREBASE_DB_URL || "";

if (!BOT_TOKEN || !ADMIN_CHAT_ID) {
  console.error("BOT_TOKEN এবং ADMIN_CHAT_ID Environment Variable সেট করুন।");
  process.exit(1);
}

const startedAt = Date.now();
let botInfo = { username: "Checking...", first_name: "LA CONNECT LN" };
let totalReports = 0;
let isBotOnline = false;

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const userState = new Map();

bot.getMe()
  .then((me) => {
    botInfo = me;
    isBotOnline = true;
    console.log(`Bot online: @${me.username}`);
  })
  .catch((err) => {
    isBotOnline = false;
    console.error("Bot getMe error:", err.message);
  });

bot.on("polling_error", (err) => {
  console.error("Polling error:", err.message);
});

const server = http.createServer((req, res) => {
  if (req.url === "/status") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    return res.end(
      JSON.stringify({
        online: isBotOnline,
        botName: botInfo.first_name,
        username: botInfo.username,
        uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
        totalReports,
        timestamp: new Date().toISOString()
      })
    );
  }

  const htmlPath = path.join(__dirname, "index.html");
  fs.readFile(htmlPath, (err, data) => {
    if (err) {
      res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
      return res.end("index.html not found");
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(data);
  });
});

server.listen(PORT, () => {
  console.log(`Status server running on port ${PORT}`);
});

function sendStartMenu(chatId) {
  return bot.sendMessage(
    chatId,
    "LA CONNECT LN — Feedback & Report Center\nঅ্যাপে কী আপডেট করলে বা কীভাবে করলে ভালো হবে, নিচের বাটনে চাপ দিয়ে জানান:",
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: "💡 আপডেট / উন্নতির আইডিয়া দিন", callback_data: "new_report" }],
          [{ text: "ℹ️ নিয়মাবলি", callback_data: "rules" }]
        ]
      }
    }
  );
}

bot.onText(/\/start/, (msg) => {
  sendStartMenu(msg.chat.id);
});

bot.on("callback_query", async (query) => {
  const chatId = query.message.chat.id;
  await bot.answerCallbackQuery(query.id);

  if (query.data === "rules") {
    return bot.sendMessage(
      chatId,
      "১. LA CONNECT LN অ্যাপের কোন অংশে আপডেট চান তা পরিষ্কারভাবে লিখুন।\n২. স্প্যাম বা অপ্রাসঙ্গিক মেসেজ এড়িয়ে চলুন।",
      {
        reply_markup: {
          inline_keyboard: [[{ text: "🏠 মেনুতে ফিরুন", callback_data: "back_menu" }]]
        }
      }
    );
  }

  if (query.data === "back_menu") {
    userState.delete(chatId);
    return sendStartMenu(chatId);
  }

  if (query.data === "new_report") {
    userState.set(chatId, { step: "area" });
    return bot.sendMessage(
      chatId,
      "অ্যাপে কী আপডেট করলে ভালো হবে? (কোন ফিচার, UI/ডিজাইন বা সেকশনে পরিবর্তন চান তা লিখুন)"
    );
  }
});

bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;
  const chatId = msg.chat.id;
  const state = userState.get(chatId);

  if (!state) {
    return sendStartMenu(chatId);
  }

  if (state.step === "area") {
    state.area = msg.text.trim();
    state.step = "details";
    userState.set(chatId, state);
    return bot.sendMessage(
      chatId,
      "কীভাবে করলে সবচেয়ে ভালো হবে তা বিস্তারিত লিখুন:"
    );
  }

  if (state.step === "details") {
    const reportData = {
      app: "LA CONNECT LN",
      type: "app_update_suggestion",
      reporterId: msg.from.id,
      reporterName: msg.from.username ? `@${msg.from.username}` : msg.from.first_name,
      updateArea: state.area,
      suggestion: msg.text.trim(),
      createdAt: new Date().toISOString()
    };

    userState.delete(chatId);
    totalReports += 1;

    await bot.sendMessage(
      ADMIN_CHAT_ID,
      `💡 *LA CONNECT LN — নতুন আপডেট সাজেশন*\n\n` +
        `• পাঠানো ব্যক্তি: ${reportData.reporterName} (\`${reportData.reporterId}\`)\n` +
        `• কী আপডেট চান: ${reportData.updateArea}\n` +
        `• কীভাবে করলে ভালো হবে: ${reportData.suggestion}\n` +
        `• সময়: ${reportData.createdAt}`,
      { parse_mode: "Markdown" }
    );

    if (FIREBASE_DB_URL) {
      try {
        await fetch(`${FIREBASE_DB_URL}/reports.json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(reportData)
        });
      } catch (err) {
        console.error("Firebase save error:", err.message);
      }
    }

    return bot.sendMessage(
      chatId,
      "✅ ধন্যবাদ! আপনার আপডেট আইডিয়া LA CONNECT LN অ্যাডমিনের কাছে পাঠানো হয়েছে।",
      {
        reply_markup: {
          inline_keyboard: [[{ text: "🏠 আবার মেনুতে যান", callback_data: "back_menu" }]]
        }
      }
    );
  }
});
