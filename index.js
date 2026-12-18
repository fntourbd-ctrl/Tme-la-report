const TelegramBot = require("node-telegram-bot-api");

const BOT_TOKEN = process.env.BOT_TOKEN;
const ADMIN_CHAT_ID = process.env.ADMIN_CHAT_ID; // আপনার অ্যাডমিন গ্রুপ বা চ্যাট ID
const FIREBASE_DB_URL = process.env.FIREBASE_DB_URL || ""; // ঐচ্ছিক: https://xxx.firebaseio.com

if (!BOT_TOKEN || !ADMIN_CHAT_ID) {
  console.error("BOT_TOKEN এবং ADMIN_CHAT_ID Environment Variable সেট করুন।");
  process.exit(1);
}

const bot = new TelegramBot(BOT_TOKEN, { polling: true });
const userState = new Map();

bot.onText(/\/start/, (msg) => {
  const chatId = msg.chat.id;
  bot.sendMessage(
    chatId,
    "স্বাগতম! সমস্যা বা স্ক্যাম/রুল ভায়োলেশন জানাতে নিচের বাটনে চাপ দিন:",
    {
      reply_markup: {
        inline_keyboard: [
          [{ text: "📢 নতুন রিপোর্ট জমা দিন", callback_data: "new_report" }],
          [{ text: "ℹ️ নিয়মাবলি", callback_data: "rules" }]
        ]
      }
    }
  );
});

bot.on("callback_query", async (query) => {
  const chatId = query.message.chat.id;
  if (query.data === "rules") {
    await bot.answerCallbackQuery(query.id);
    return bot.sendMessage(
      chatId,
      "১. মিথ্যা বা স্প্যাম রিপোর্ট করলে ব্লক করা হবে।\n২. টার্গেট ইউজারনেম/UID এবং পরিষ্কার প্রমাণ দিন।"
    );
  }
  if (query.data === "new_report") {
    await bot.answerCallbackQuery(query.id);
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
  if (!state) return;

  if (state.step === "target") {
    state.target = msg.text.trim();
    state.step = "reason";
    userState.set(chatId, state);
    return bot.sendMessage(chatId, "রিপোর্টের কারণ সংক্ষেপে লিখুন:");
  }

  if (state.step === "reason") {
    const reportData = {
      reporterId: msg.from.id,
      reporterName: msg.from.username ? `@${msg.from.username}` : msg.from.first_name,
      target: state.target,
      reason: msg.text.trim(),
      createdAt: new Date().toISOString()
    };

    userState.delete(chatId);

    // অ্যাডমিন চ্যানেল/গ্রুপে রিপোর্ট পাঠানো
    await bot.sendMessage(
      ADMIN_CHAT_ID,
      `🚨 *নতুন রিপোর্ট এসেছে*\n\n` +
        `• রিপোর্টার: ${reportData.reporterName} (\`${reportData.reporterId}\`)\n` +
        `• টার্গেট: \`${reportData.target}\`\n` +
        `• কারণ: ${reportData.reason}\n` +
        `• সময়: ${reportData.createdAt}`,
      { parse_mode: "Markdown" }
    );

    // ঐচ্ছিক: Firebase Realtime Database-এ সংরক্ষণ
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

    return bot.sendMessage(chatId, "✅ আপনার রিপোর্ট অ্যাডমিনের কাছে পাঠানো হয়েছে।");
  }
});
