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
const reportsStore = new Map();
let reportCounter = 100;

function isAdmin(msg) {
  return String(msg.chat.id) === String(ADMIN_CHAT_ID) || String(msg.from?.id) === String(ADMIN_CHAT_ID);
}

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

function sendAdminPanel(chatId) {
  const recent = Array.from(reportsStore.values()).slice(-5).reverse();
  const listText = recent.length
    ? recent
        .map(
          (r) =>
            `• ID \`#${r.id}\` | ${r.reporterName} (\`${r.reporterId}\`) — ${r.updateArea} [${r.status}]`
        )
        .join("\n")
    : "এখনো কোনো সাজেশন আসেনি।";

  return bot.sendMessage(
    chatId,
    `🛠️ *LA CONNECT LN — Admin Panel*\n\n` +
      `মোট সাজেশন: *${totalReports}*\n\n` +
      `*সাম্প্রতিক সাজেশন:*\n${listText}\n\n` +
      `*রিপ্লাই কমান্ড:*\n` +
      `• \`/reply <reportId> <message>\` — সরাসরি ইউজারকে রিপ্লাই দিন\n` +
      `• অথবা বাটন চেপে ID সিলেক্ট করুন`,
    {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: [
          [{ text: "📋 সব রিপোর্ট লিস্ট", callback_data: "admin_list" }],
          [{ text: "✉️ রিপ্লাই মোড চালু করুন", callback_data: "admin_reply_help" }]
        ]
      }
    }
  );
}

bot.onText(/\/admin/, (msg) => {
  if (!isAdmin(msg)) {
    return bot.sendMessage(msg.chat.id, "⛔ এই কমান্ডটি শুধু অ্যাডমিনের জন্য।");
  }
  sendAdminPanel(msg.chat.id);
});

bot.onText(/\/reports/, (msg) => {
  if (!isAdmin(msg)) {
    return bot.sendMessage(msg.chat.id, "⛔ এই কমান্ডটি শুধু অ্যাডমিনের জন্য।");
  }
  const all = Array.from(reportsStore.values()).slice(-10).reverse();
  if (!all.length) {
    return bot.sendMessage(msg.chat.id, "কোনো রিপোর্ট/সাজেশন পাওয়া যায়নি।");
  }
  const text = all
    .map(
      (r) =>
        `#${r.id} | ${r.reporterName} (\`${r.reporterId}\`)\n` +
        `আপডেট: ${r.updateArea}\n` +
        `বিস্তারিত: ${r.suggestion}\n` +
        `স্ট্যাটাস: ${r.status}`
    )
    .join("\n\n");
  bot.sendMessage(msg.chat.id, `📋 *সর্বশেষ রিপোর্টসমূহ:*\n\n${text}`, { parse_mode: "Markdown" });
});

bot.onText(/\/reply(?:\s+(\d+)\s+([\s\S]+))?/, async (msg, match) => {
  if (!isAdmin(msg)) {
    return bot.sendMessage(msg.chat.id, "⛔ এই কমান্ডটি শুধু অ্যাডমিনের জন্য।");
  }

  const reportId = match && match[1] ? Number(match[1]) : null;
  const replyText = match && match[2] ? match[2].trim() : "";

  if (!reportId || !replyText) {
    return bot.sendMessage(
      msg.chat.id,
      "ব্যবহার: `/reply <reportId> <আপনার মেসেজ>`\nউদাহরণ: `/reply 101 ধন্যবাদ, পরবর্তী আপডেটে এটি যুক্ত করা হবে।`",
      { parse_mode: "Markdown" }
    );
  }

  const report = reportsStore.get(reportId);
  if (!report) {
    return bot.sendMessage(msg.chat.id, `❌ Report #${reportId} খুঁজে পাওয়া যায়নি।`);
  }

  try {
    await bot.sendMessage(
      report.reporterId,
      `📩 *LA CONNECT LN Admin Reply (Report #${reportId})*\n\n${replyText}`,
      { parse_mode: "Markdown" }
    );
    report.status = "Replied";
    reportsStore.set(reportId, report);

    if (FIREBASE_DB_URL) {
      fetch(`${FIREBASE_DB_URL}/reports/${report.firebaseKey || reportId}.json`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "Replied", lastReply: replyText, repliedAt: new Date().toISOString() })
      }).catch(() => {});
    }

    return bot.sendMessage(msg.chat.id, `✅ Report #${reportId}-এর ইউজারকে রিপ্লাই পাঠানো হয়েছে।`);
  } catch (err) {
    return bot.sendMessage(msg.chat.id, `❌ রিপ্লাই পাঠানো যায়নি: ${err.message}`);
  }
});

bot.onText(/\/start/, (msg) => {
  if (isAdmin(msg)) {
    sendAdminPanel(msg.chat.id);
  }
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

  if (query.data === "admin_list") {
    if (!isAdmin(query.message)) return;
    const all = Array.from(reportsStore.values()).slice(-10).reverse();
    if (!all.length) return bot.sendMessage(chatId, "কোনো রিপোর্ট নেই।");
    const text = all
      .map((r) => `#${r.id} | ${r.reporterName} | ${r.updateArea} (${r.status})`)
      .join("\n");
    return bot.sendMessage(chatId, `📋 *রিপোর্ট লিস্ট:*\n${text}`, { parse_mode: "Markdown" });
  }

  if (query.data === "admin_reply_help") {
    if (!isAdmin(query.message)) return;
    userState.set(chatId, { step: "admin_reply_id" });
    return bot.sendMessage(chatId, "কোন Report ID-তে রিপ্লাই দিতে চান? (শুধু সংখ্যা লিখুন, যেমন: 101)");
  }

  if (query.data && query.data.startsWith("reply_")) {
    if (!isAdmin(query.message)) return;
    const reportId = Number(query.data.replace("reply_", ""));
    if (!reportsStore.has(reportId)) {
      return bot.sendMessage(chatId, `❌ Report #${reportId} পাওয়া যায়নি।`);
    }
    userState.set(chatId, { step: "admin_reply_msg", reportId });
    return bot.sendMessage(
      chatId,
      `✉️ Report #${reportId}-এর ইউজারকে কী রিপ্লাই পাঠাতে চান তা লিখুন:`
    );
  }
});

bot.on("message", async (msg) => {
  if (!msg.text || msg.text.startsWith("/")) return;
  const chatId = msg.chat.id;
  const state = userState.get(chatId);

  // Admin interactive reply flow
  if (isAdmin(msg) && state && state.step === "admin_reply_id") {
    const reportId = Number(msg.text.trim());
    if (!reportsStore.has(reportId)) {
      userState.delete(chatId);
      return bot.sendMessage(chatId, `❌ Report #${reportId} পাওয়া যায়নি।`);
    }
    userState.set(chatId, { step: "admin_reply_msg", reportId });
    return bot.sendMessage(chatId, `Report #${reportId}-এর রিপ্লাই মেসেজ লিখুন:`);
  }

  if (isAdmin(msg) && state && state.step === "admin_reply_msg") {
    const reportId = state.reportId;
    const replyText = msg.text.trim();
    userState.delete(chatId);

    const report = reportsStore.get(reportId);
    if (!report) {
      return bot.sendMessage(chatId, `❌ Report #${reportId} পাওয়া যায়নি।`);
    }

    try {
      await bot.sendMessage(
        report.reporterId,
        `📩 *LA CONNECT LN Admin Reply (Report #${reportId})*\n\n${replyText}`,
        { parse_mode: "Markdown" }
      );
      report.status = "Replied";
      reportsStore.set(reportId, report);
      return bot.sendMessage(chatId, `✅ Report #${reportId}-এ রিপ্লাই পাঠানো হয়েছে।`);
    } catch (err) {
      return bot.sendMessage(chatId, `❌ রিপ্লাই ব্যর্থ: ${err.message}`);
    }
  }

  if (!state) {
    if (isAdmin(msg)) return sendAdminPanel(chatId);
    return sendStartMenu(chatId);
  }

  if (state.step === "area") {
    state.area = msg.text.trim();
    state.step = "details";
    userState.set(chatId, state);
    return bot.sendMessage(chatId, "কীভাবে করলে সবচেয়ে ভালো হবে তা বিস্তারিত লিখুন:");
  }

  if (state.step === "details") {
    reportCounter += 1;
    const reportId = reportCounter;

    const reportData = {
      id: reportId,
      app: "LA CONNECT LN",
      type: "app_update_suggestion",
      reporterId: msg.from.id,
      reporterName: msg.from.username ? `@${msg.from.username}` : msg.from.first_name,
      updateArea: state.area,
      suggestion: msg.text.trim(),
      status: "Pending",
      createdAt: new Date().toISOString()
    };

    userState.delete(chatId);
    totalReports += 1;
    reportsStore.set(reportId, reportData);

    await bot.sendMessage(
      ADMIN_CHAT_ID,
      `💡 *LA CONNECT LN — নতুন আপডেট সাজেশন (#${reportId})*\n\n` +
        `• পাঠানো ব্যক্তি: ${reportData.reporterName} (\`${reportData.reporterId}\`)\n` +
        `• কী আপডেট চান: ${reportData.updateArea}\n` +
        `• কীভাবে করলে ভালো হবে: ${reportData.suggestion}\n` +
        `• রিপ্লাই কমান্ড: \`/reply ${reportId} আপনার মেসেজ\``,
      {
        parse_mode: "Markdown",
        reply_markup: {
          inline_keyboard: [[{ text: `✉️ Reply #${reportId}`, callback_data: `reply_${reportId}` }]]
        }
      }
    );

    if (FIREBASE_DB_URL) {
      try {
        const res = await fetch(`${FIREBASE_DB_URL}/reports.json`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(reportData)
        });
        const saved = await res.json();
        if (saved && saved.name) {
          reportData.firebaseKey = saved.name;
          reportsStore.set(reportId, reportData);
        }
      } catch (err) {
        console.error("Firebase save error:", err.message);
      }
    }

    return bot.sendMessage(
      chatId,
      `✅ ধন্যবাদ! আপনার আপডেট আইডিয়া (#${reportId}) LA CONNECT LN অ্যাডমিনের কাছে পাঠানো হয়েছে।`,
      {
        reply_markup: {
          inline_keyboard: [[{ text: "🏠 আবার মেনুতে যান", callback_data: "back_menu" }]]
        }
      }
    );
  }
});
