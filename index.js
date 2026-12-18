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
    "LA CONNECT LN — Report Center\nনিচের বাটনে চাপ দিয়ে রিপোর্ট বা নিয়মাবলি দেখুন:",
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: "📢 নতুন রিপোর্ট জমা দিন", callback_data: "new_report" }],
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
      "১. মিথ্যা বা স্প্যাম রিপোর্ট করলে ব্লক করা হবে।\n২. টার্গেট ইউজারনেম/UID এবং পরিষ্কার প্রমাণ দিন।",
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
    userState.set(chatId, { step: "target" });
    return bot.sendMessage(
      chatId,
      "কার বা কোন আইডির বিরুদ্ধে রিপোর্ট করতে চান? (Username, UID বা লিংক লিখুন)"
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

  if (state.step === "target") {
    state.target = msg.text.trim();
    state.step = "reason";
    userState.set(chatId, state);
    return bot.sendMessage(chatId, "রিপোর্টের কারণ সংক্ষেপে লিখুন:");
  }

  if (state.step === "reason") {
    const reportData = {
      app: "LA CONNECT LN",
      reporterId: msg.from.id,
      reporterName: msg.from.username ? `@${msg.from.username}` : msg.from.first_name,
      target: state.target,
      reason: msg.text.trim(),
      createdAt: new Date().toISOString()
    };

    userState.delete(chatId);
    totalReports += 1;

    await bot.sendMessage(
      ADMIN_CHAT_ID,
      `🚨 *LA CONNECT LN — নতুন রিপোর্ট*\n\n` +
        `• রিপোর্টার: ${reportData.reporterName} (\`${reportData.reporterId}\`)\n` +
        `• টার্গেট: \`${reportData.target}\`\n` +
        `• কারণ: ${reportData.reason}\n` +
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
      "✅ আপনার রিপোর্ট LA CONNECT LN অ্যাডমিনের কাছে পাঠানো হয়েছে।",
      {
        reply_markup: {
          inline_keyboard: [[{ text: "🏠 আবার মেনুতে যান", callback_data: "back_menu" }]]
        }
      }
    );
  }
});
