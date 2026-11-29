require('./env'); // يقرأ .env
const fs = require('fs');

/* حفظ مؤجّل وآمن: يجمّع الكتابات (مرة كل 3 ثواني كحد أقصى) بدل إعادة كتابة الملف كاملاً مع كل حدث، ويحفظ فوراً عند الإغلاق */
const saveLater = (() => {
  const timers = new Map(), pend = new Map();
  const flush = f => { const g = pend.get(f); if (!g) return; pend.delete(f); try { fs.writeFileSync(f + '.tmp', JSON.stringify(g())); fs.renameSync(f + '.tmp', f); } catch (e) { console.error('save failed:', e.message); } };
  process.on('exit', () => { for (const f of [...pend.keys()]) flush(f); });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => process.exit(0));
  return (f, get, ms = 3000) => { pend.set(f, get); if (!timers.has(f)) timers.set(f, setTimeout(() => { timers.delete(f); flush(f); }, ms).unref()); };
})();

const path = require('path');
const {
  Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle,
  SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType, AttachmentBuilder, Options
} = require('discord.js');

/* تقليل استهلاك الذاكرة: ما نخزّن إلا اللي يحتاجه البوت فعلاً */
const LEAN = {
  makeCache: Options.cacheWithLimits({ MessageManager: 0, GuildEmojiManager: 0, GuildStickerManager: 0, StageInstanceManager: 0, GuildScheduledEventManager: 0, GuildInviteManager: 0, GuildBanManager: 0, PresenceManager: 0, ReactionManager: 0, ReactionUserManager: 0, GuildMemberManager: { maxSize: 100, keepOverLimit: m => m.id === m.client.user?.id } }),
  sweepers: { users: { interval: 3600, filter: () => u => u.id !== u.client.user?.id } },
};


const TOKEN = process.env.DISCORD_TOKEN;
const DEFAULT_CHANNEL = process.env.SUGGEST_CHANNEL_ID || ''; // اختياري: روم افتراضي قبل ما تستخدم /suggest-setup
if (!TOKEN) {
  console.error('❌ لازم تعيّن DISCORD_TOKEN');
  process.exit(1);
}

// MessageContent لازم يكون مفعّل من Developer Portal > Bot > Privileged Gateway Intents
// (يحتاجه وضع "الروم التلقائي": أي رسالة تنكتب بالروم تتحول لاقتراح)
const client = new Client({ ...LEAN,
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent],
});

// ---- تخزين الأصوات والاقتراحات وإعدادات كل سيرفر في ملف JSON ----
const FILE = path.join(__dirname, 'votes.json');
// votes[messageId] = {up:[ids],down:[ids]} — ids[number] = {m: messageId, c: channelId, g: guildId} — guilds[guildId] = إعدادات
let db = { counter: 0, votes: {}, ids: {}, guilds: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
db.guilds ||= {};
const save = () => saveLater(FILE, () => db);

const DEFAULTS = { channel: '', auto: false, up: '👍', down: '👎', cooldown: 30 };
const cfgOf = (gid) => {
  const c = { ...DEFAULTS, ...(db.guilds[gid] || {}) };
  if (!c.channel) c.channel = DEFAULT_CHANNEL;
  return c;
};

const COLORS = { pending: 0x2b2d31, approve: 0x23a55a, deny: 0xda373c, consider: 0xf0b232 };
const LABELS = { approve: '✅ مقبول', deny: '❌ مرفوض', consider: '🕒 قيد الدراسة' };

// ---- الإيموجي: يدعم العادي والمخصص <:name:id> / <a:name:id> ----
const CUSTOM_EMOJI = /^<(a?):(\w{2,32}):(\d{17,20})>$/;
const UNICODE_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*$/u;
const parseEmoji = (s) => {
  s = String(s || '').trim();
  if (CUSTOM_EMOJI.test(s)) return s;
  return UNICODE_EMOJI.test(s) ? s : null;
};
const toButtonEmoji = (s) => {
  const m = CUSTOM_EMOJI.exec(s);
  return m ? { id: m[3], name: m[2], animated: !!m[1] } : s;
};

const buttons = (cfg, up, down, disabled = false) =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('sg_up').setEmoji(toButtonEmoji(cfg.up)).setLabel(String(up)).setStyle(ButtonStyle.Success).setDisabled(disabled),
    new ButtonBuilder().setCustomId('sg_down').setEmoji(toButtonEmoji(cfg.down)).setLabel(String(down)).setStyle(ButtonStyle.Danger).setDisabled(disabled),
  );

// ---- كولداون لكل عضو (الإدارة Manage Server تتخطاه) ----
const lastUse = new Map(); // "guildId:userId" -> وقت آخر اقتراح
const isStaff = (member) => !!member?.permissions?.has(PermissionFlagsBits.ManageGuild);
const waitLeft = (gid, uid, cfg, member) => {
  if (!cfg.cooldown || isStaff(member)) return 0;
  const t = lastUse.get(`${gid}:${uid}`) || 0;
  return Math.max(0, Math.ceil((t + cfg.cooldown * 1000 - Date.now()) / 1000));
};
setInterval(() => { // تنظيف دوري عشان الذاكرة ما تكبر
  const old = Date.now() - 86400e3;
  for (const [k, t] of lastUse) if (t < old) lastUse.delete(k);
}, 600e3).unref();

const needPerms = (channel, auto) => {
  const P = PermissionFlagsBits;
  const need = [[P.ViewChannel, 'View Channel'], [P.SendMessages, 'Send Messages'], [P.EmbedLinks, 'Embed Links']];
  if (auto) need.push([P.ManageMessages, 'Manage Messages'], [P.ReadMessageHistory, 'Read Message History'], [P.AttachFiles, 'Attach Files']);
  const perms = channel.permissionsFor(channel.guild.members.me);
  return perms ? need.filter(([p]) => !perms.has(p)).map(([, n]) => n) : need.map(([, n]) => n);
};

// ---- إنشاء اقتراح (يستخدمه /suggest والروم التلقائي) ----
async function publish({ channel, cfg, user, text, image }) {
  db.counter += 1;
  const n = db.counter;
  const embed = new EmbedBuilder()
    .setColor(COLORS.pending)
    .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() })
    .setTitle(`اقتراح #${n}`)
    .setTimestamp();
  if (text) embed.setDescription(text.slice(0, 4000));
  const files = [];
  if (image) {
    const ext = (/\.(png|jpe?g|gif|webp)$/i.exec(image.name || '') || ['', 'png'])[1].toLowerCase();
    const name = `suggestion-${n}.${ext}`;
    files.push(new AttachmentBuilder(image.url, { name })); // نعيد رفع الصورة عشان ما تضيع لما نحذف رسالة العضو
    embed.setImage(`attachment://${name}`);
  }
  const msg = await channel.send({ embeds: [embed], components: [buttons(cfg, 0, 0)], files });
  db.votes[msg.id] = { up: [], down: [] };
  db.ids[n] = { m: msg.id, c: channel.id, g: channel.guildId };
  if (n % 200 === 0) for (const [k, ref] of Object.entries(db.ids)) if (Number(k) < n - 5000) { delete db.votes[typeof ref === 'string' ? ref : ref.m]; delete db.ids[k]; } // تنظيف الاقتراحات القديمة جداً
  save();
  return { msg, n };
}

const commands = [
  new SlashCommandBuilder()
    .setName('suggest')
    .setDescription('أرسل اقتراحاً للسيرفر')
    .setDMPermission(false)
    .addStringOption((o) => o.setName('text').setDescription('اقتراحك').setRequired(true).setMaxLength(1000)),
  new SlashCommandBuilder()
    .setName('suggestion')
    .setDescription('الرد على اقتراح (للإدارة)')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addIntegerOption((o) => o.setName('id').setDescription('رقم الاقتراح').setRequired(true).setMinValue(1))
    .addStringOption((o) =>
      o.setName('status').setDescription('القرار').setRequired(true).addChoices(
        { name: 'قبول', value: 'approve' }, { name: 'رفض', value: 'deny' }, { name: 'قيد الدراسة', value: 'consider' }))
    .addStringOption((o) => o.setName('reason').setDescription('السبب (اختياري)').setMaxLength(500)),
  new SlashCommandBuilder()
    .setName('suggest-setup')
    .setDescription('إعدادات بوت الاقتراحات (للإدارة) — بدون خيارات يعرض الإعدادات الحالية')
    .setDMPermission(false)
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName('room').setDescription('روم الاقتراحات').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement))
    .addBooleanOption((o) => o.setName('auto').setDescription('أي رسالة تنكتب بالروم تتحول لاقتراح بامبيد تلقائياً'))
    .addStringOption((o) => o.setName('up_emoji').setDescription('إيموجي زر الموافقة (عادي أو مخصص)').setMaxLength(60))
    .addStringOption((o) => o.setName('down_emoji').setDescription('إيموجي زر الرفض (عادي أو مخصص)').setMaxLength(60))
    .addIntegerOption((o) => o.setName('cooldown').setDescription('الكولداون بين اقتراح واقتراح بالثواني (0 = بدون)').setMinValue(0).setMaxValue(86400)),
].map((c) => c.toJSON());

const registerFor = (guild) => guild.commands.set(commands).catch((e) => console.warn('فشل تسجيل الأوامر:', guild.id, e.message));
client.once('ready', async () => {
  for (const guild of client.guilds.cache.values()) await registerFor(guild);
  console.log(`✅ تم تسجيل الدخول: ${client.user.tag}`);
});
client.on('guildCreate', registerFor);

const summary = (cfg) => [
  `📍 الروم: ${cfg.channel ? `<#${cfg.channel}>` : 'غير محدد'}`,
  `⚡ الروم التلقائي: ${cfg.auto ? 'مفعّل (أي رسالة = اقتراح)' : 'متوقف'}`,
  `🔘 الأزرار: ${cfg.up} / ${cfg.down}`,
  `⏳ الكولداون: ${cfg.cooldown ? `${cfg.cooldown} ثانية` : 'بدون'}`,
].join('\n');

client.on('interactionCreate', async (i) => {
  const hidden = MessageFlags.Ephemeral;
  if (!i.guild) return;

  // /suggest-setup
  if (i.isChatInputCommand() && i.commandName === 'suggest-setup') {
    const room = i.options.getChannel('room');
    const auto = i.options.getBoolean('auto');
    const up = i.options.getString('up_emoji');
    const down = i.options.getString('down_emoji');
    const cd = i.options.getInteger('cooldown');

    // تحقق من كل شي قبل ما نحفظ أي تغيير
    const upE = up === null ? null : parseEmoji(up);
    const downE = down === null ? null : parseEmoji(down);
    if (up !== null && !upE) return i.reply({ content: '❌ إيموجي الموافقة غير صالح. استخدم إيموجي عادي مثل 👍 أو مخصص بصيغة <:name:id>.', flags: hidden });
    if (down !== null && !downE) return i.reply({ content: '❌ إيموجي الرفض غير صالح. استخدم إيموجي عادي مثل 👎 أو مخصص بصيغة <:name:id>.', flags: hidden });

    const next = { ...cfgOf(i.guildId) };
    if (room) next.channel = room.id;
    if (auto !== null) next.auto = auto;
    if (upE) next.up = upE;
    if (downE) next.down = downE;
    if (cd !== null) next.cooldown = cd;
    if (next.auto && !next.channel) return i.reply({ content: '❌ حدد الروم أول (خيار room) قبل تفعيل الروم التلقائي.', flags: hidden });

    const changed = room || auto !== null || upE || downE || cd !== null;
    if (changed) { db.guilds[i.guildId] = next; save(); }

    let warn = '';
    if (next.channel) {
      const ch = await i.guild.channels.fetch(next.channel).catch(() => null);
      if (!ch) warn += '\n⚠️ الروم المحدد غير موجود أو البوت ما يشوفه.';
      else {
        const miss = needPerms(ch, next.auto);
        if (miss.length) warn += `\n⚠️ ينقص البوت صلاحيات بالروم: ${miss.join('، ')}`;
      }
    }
    if (next.auto) warn += '\nℹ️ لازم تفعّل «Message Content Intent» من Developer Portal عشان الروم التلقائي يشتغل.';
    return i.reply({ content: `${changed ? '✅ تم حفظ الإعدادات' : '⚙️ الإعدادات الحالية'}\n${summary(next)}${warn}`, flags: hidden });
  }

  // /suggest
  if (i.isChatInputCommand() && i.commandName === 'suggest') {
    const cfg = cfgOf(i.guildId);
    const channel = cfg.channel ? await i.guild.channels.fetch(cfg.channel).catch(() => null) : null;
    if (!channel || !channel.isTextBased()) return i.reply({ content: 'روم الاقتراحات غير محدد. اطلب من الإدارة تستخدم /suggest-setup.', flags: hidden });
    const wait = waitLeft(i.guildId, i.user.id, cfg, i.member);
    if (wait > 0) return i.reply({ content: `⏳ لازم تنتظر ${wait} ثانية قبل اقتراحك التالي.`, flags: hidden });
    const miss = needPerms(channel, false);
    if (miss.length) return i.reply({ content: `البوت ينقصه صلاحيات بالروم: ${miss.join('، ')}`, flags: hidden });
    const key = `${i.guildId}:${i.user.id}`;
    lastUse.set(key, Date.now());
    try {
      const { n } = await publish({ channel, cfg, user: i.user, text: i.options.getString('text') });
      return i.reply({ content: `✅ تم إرسال اقتراحك #${n} في ${channel}`, flags: hidden });
    } catch (e) {
      lastUse.delete(key);
      console.error('suggest failed:', e);
      return i.reply({ content: 'صار خطأ وما انرسل الاقتراح، جرّب مرة ثانية.', flags: hidden });
    }
  }

  // /suggestion  (قبول / رفض / دراسة)
  if (i.isChatInputCommand() && i.commandName === 'suggestion') {
    const id = i.options.getInteger('id');
    const status = i.options.getString('status');
    const reason = i.options.getString('reason');
    const cfg = cfgOf(i.guildId);
    const ref = db.ids[id];
    const entry = typeof ref === 'string' ? { m: ref, c: cfg.channel } : ref; // يدعم الصيغة القديمة
    if (!entry || (entry.g && entry.g !== i.guildId)) return i.reply({ content: `ما لقيت الاقتراح #${id}.`, flags: hidden });
    const channel = await i.guild.channels.fetch(entry.c).catch(() => null);
    const msg = channel ? await channel.messages.fetch(entry.m).catch(() => null) : null;
    if (!msg) return i.reply({ content: `ما لقيت الاقتراح #${id}.`, flags: hidden });
    const v = db.votes[msg.id] || { up: [], down: [] };
    const embed = EmbedBuilder.from(msg.embeds[0])
      .setColor(COLORS[status])
      .setFields({ name: `${LABELS[status]} — بواسطة ${i.user.username}`, value: reason || 'بدون سبب' });
    await msg.edit({ embeds: [embed], components: [buttons(cfg, v.up.length, v.down.length, status !== 'consider')] });
    return i.reply({ content: `تم تحديث الاقتراح #${id}.`, flags: hidden });
  }

  // أزرار التصويت
  if (i.isButton() && (i.customId === 'sg_up' || i.customId === 'sg_down')) {
    const v = (db.votes[i.message.id] ||= { up: [], down: [] });
    const mine = i.customId === 'sg_up' ? 'up' : 'down';
    const other = mine === 'up' ? 'down' : 'up';
    v[other] = v[other].filter((x) => x !== i.user.id);           // شيل صوته من الجهة الثانية
    v[mine] = v[mine].includes(i.user.id)
      ? v[mine].filter((x) => x !== i.user.id)                    // ضغط مرتين = إلغاء التصويت
      : [...v[mine], i.user.id];
    save();
    return i.update({ components: [buttons(cfgOf(i.guildId), v.up.length, v.down.length)] });
  }
});

// ---- الروم التلقائي: أي رسالة بالروم تتحول لاقتراح بامبيد ----
client.on('messageCreate', async (m) => {
  if (!m.guild || m.author.bot || m.system || m.webhookId) return;
  const cfg = cfgOf(m.guildId);
  if (!cfg.auto || !cfg.channel || m.channelId !== cfg.channel) return;

  const text = m.content.trim();
  const image = [...m.attachments.values()].find((a) => a.contentType?.startsWith('image/') && a.size <= 8 * 1024 * 1024);
  if (!text && !image) return; // ما فيه شي نحوّله

  const miss = needPerms(m.channel, true);
  if (miss.length) return console.warn(`الروم التلقائي: ينقص البوت صلاحيات (${miss.join(', ')}) في ${m.guildId}`);

  const wait = waitLeft(m.guildId, m.author.id, cfg, m.member);
  if (wait > 0) {
    await m.delete().catch(() => {});
    const note = await m.channel.send(`⏳ ${m.author}، انتظر ${wait} ثانية قبل اقتراحك التالي.`).catch(() => null);
    if (note) setTimeout(() => note.delete().catch(() => {}), 6000).unref();
    return;
  }

  const key = `${m.guildId}:${m.author.id}`;
  lastUse.set(key, Date.now()); // نسجّله قبل النشر عشان رسالتين سريعتين ما يعدّون
  try {
    await publish({ channel: m.channel, cfg, user: m.author, text, image });
    await m.delete().catch(() => {}); // نحذف الأصلية بعد ما ينشر الامبيد بنجاح
  } catch (e) {
    lastUse.delete(key);
    console.error('auto-suggest failed:', e);
  }
});

process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
client.login(TOKEN);
