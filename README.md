# Suggestions Bot — Vote Buttons & Staff Decisions

> A Discord suggestions bot: members send an idea with /suggest or just type it in the suggestions room and it's turned into an embed with live vote buttons automatically. Use /suggest-setup to pick the room, custom emojis for the approve/deny buttons and the cooldown between suggestions; staff can approve, deny or mark a suggestion as under review with /suggestion and a reason, which recolors the message.

[🌐 Live page / صفحة المشروع](https://ahmadds.qzz.io/w/suggestions-bot) · [⬇️ Download / تحميل](https://ahmadds.qzz.io/files/suggest_bot.zip)

**Version:** 1.2.0  
**Language:** JavaScript  
`Discord` `Bot` `JavaScript` `Node.js` `Suggestions` `Slash Commands` `Buttons` `discord.js` `Dark Studio` `Auto Suggestions` `Custom Emojis` `Cooldown`

## 🚀 Setup
1. Download the project and extract it, then install Node.js (18 or newer) on your PC, or make sure it's on your hosting
2. Create a bot in the Discord Developer Portal and enable «Message Content Intent» under Bot (required for the auto room)
3. Invite it to your server with the `bot` and `applications.commands` scopes plus Send Messages, Embed Links, Manage Messages, Read Message History and Attach Files
4. Set the token in `DISCORD_TOKEN` (`SUGGEST_CHANNEL_ID` is optional as a default room)
5. Open a terminal in the project folder, then install the packages with the {{Install packages command}}
6. Start it with the {{Run command}}
7. Staff (Manage Server): run `/suggest-setup` and set `room` for the suggestions room, `auto` to turn every message there into a suggestion, `up_emoji` / `down_emoji` for the button emojis and `cooldown` in seconds
8. Members type their idea in the room or use `/suggest`, and vote buttons appear (votes and settings are saved in votes.json)
9. For staff: `/suggestion` with the suggestion number and a decision (approve / deny / under review) plus an optional reason

```bash
# Install packages command
npm install
# Run command
node index.js
```

## 🚀 طريقة التشغيل
1. نزّل المشروع وفك الضغط عنه، وثبّت Node.js (الإصدار 18 أو أحدث) على جهازك أو تأكد إنه مثبت على الاستضافة
2. أنشئ بوتًا من Discord Developer Portal، وفعّل «Message Content Intent» من قسم Bot (مطلوب للروم التلقائي)
3. ادعُ البوت للسيرفر بصلاحيتي `bot` و`applications.commands` مع صلاحيات Send Messages وEmbed Links وManage Messages وRead Message History وAttach Files
4. أضف التوكن إلى `DISCORD_TOKEN` (و`SUGGEST_CHANNEL_ID` اختياري كروم افتراضي)
5. افتح الـ cmd داخل مجلد المشروع، ثم نزّل الحزم عن طريق {{أمر تثبيت الحزم}}
6. شغّل المشروع عن طريق {{أمر التشغيل}}
7. للإدارة (صلاحية Manage Server) اكتب `/suggest-setup` وحدد `room` روم الاقتراحات، و`auto` لتحويل أي رسالة بالروم لاقتراح، و`up_emoji` و`down_emoji` لإيموجي الأزرار، و`cooldown` بالثواني
8. العضو يكتب اقتراحه بالروم مباشرة أو بأمر `/suggest`، وتظهر أزرار التصويت (الأصوات والإعدادات تُحفظ في votes.json)
9. للإدارة: `/suggestion` مع رقم الاقتراح والقرار (قبول / رفض / قيد الدراسة) وسبب اختياري

## 📝 بالعربي

**بوت اقتراحات**

بوت ديسكورد للاقتراحات: الأعضاء يرسلون فكرتهم بأمر /suggest أو يكتبونها مباشرة في روم الاقتراحات فتتحول تلقائياً لامبيد مع زري تصويت بعداد حي. تحدد من أمر /suggest-setup الروم والإيموجي المخصص لزر الموافقة والرفض والكولداون بين الاقتراحات، وتقدر الإدارة تقبل أو ترفض الاقتراح بأمر /suggestion مع سبب فيتغيّر لون الرسالة.

---
Made with ❤️ — more projects at https://ahmadds.qzz.io

📦 [All versions / كل الإصدارات](https://github.com/lnmx7/suggestions-bot/releases)
