# Telegram Report Bot

এই Node.js বটটি দিয়ে ইউজারদের রিপোর্ট সংগ্রহ করে অ্যাডমিন গ্রুপ/চ্যানেলে পাঠানো যাবে এবং চাইলে Firebase Realtime Database-এ সেভ করা যাবে।

## Render-এ ডিপ্লয় করার নিয়ম
1. **BotFather** থেকে নতুন বটের `BOT_TOKEN` নিন।
2. আপনার অ্যাডমিন গ্রুপ বা চ্যাট ID (`ADMIN_CHAT_ID`) সংগ্রহ করুন।
3. এই ফাইলগুলো একটি GitHub Repo-তে আপলোড করুন।
4. **Render**-এ নতুন Web Service / Background Worker খুলে Environment Variables সেট করুন:
   - `BOT_TOKEN`
   - `ADMIN_CHAT_ID`
   - `FIREBASE_DB_URL` (ঐচ্ছিক)
5. Deploy হলে বটকে `/start` দিয়ে টেস্ট করুন।
