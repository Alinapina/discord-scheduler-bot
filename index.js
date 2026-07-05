require("dotenv").config();

const {
  Client,
  GatewayIntentBits,
  Partials,
} = require("discord.js");

const chrono = require("chrono-node");
const db = require("./db");

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
  partials: [Partials.Channel],
});

// stores active user conversations
const sessions = {};

client.once("ready", () => {
  console.log(`Logged in as ${client.user.tag}`);
});

// ---------------- COMMAND HANDLER ----------------

client.on("messageCreate", async (message) => {
  if (message.author.bot) return;

  const userId = message.author.id;
  const session = sessions[userId];

  // START SCHEDULE
  if (message.content === "/schedule") {
    sessions[userId] = { step: "message" };
    return message.reply("What would you like to post?");
  }

  // UPCOMING POSTS
  if (message.content === "/upcoming") {
    db.all(
      "SELECT * FROM schedules WHERE status='scheduled' ORDER BY time ASC",
      [],
      (err, rows) => {
        if (err) {
          console.error(err);
          return message.reply("Error fetching schedules.");
        }

        if (!rows || rows.length === 0) {
          return message.reply("No scheduled posts.");
        }

        const list = rows
          .map(
            (r) =>
              `#${r.id} — <t:${Math.floor(r.time / 1000)}:F> in <#${r.channel_id}>`
          )
          .join("\n");

        message.reply("📅 Upcoming posts:\n" + list);
      }
    );
    return;
  }

  // CANCEL POST
  if (message.content.startsWith("/cancel")) {
    const id = message.content.split(" ")[1];

    if (!id) return message.reply("Usage: /cancel <id>");

    db.run(
      "UPDATE schedules SET status='cancelled' WHERE id=?",
      [id],
      () => message.reply("❌ Cancelled.")
    );

    return;
  }

  // ---------------- CONVERSATION FLOW ----------------

  if (!session) return;

  // STEP 1: message
  if (session.step === "message") {
    session.message = message.content;
    session.attachment = message.attachments.first()?.url || null;
    session.step = "time";

    return message.reply("⏰ When should I post this?");
  }

  // STEP 2: time
  if (session.step === "time") {
    const parsed = chrono.parseDate(message.content);

    if (!parsed) {
      return message.reply("I couldn't understand that time. Try again.");
    }

    session.time = parsed.getTime();
    session.step = "channel";

    return message.reply("📢 Which channel should I post it in?");
  }

  // STEP 3: channel
  if (session.step === "channel") {
    const channel =
      message.mentions.channels.first() || message.channel;

    db.run(
      `INSERT INTO schedules (user_id, channel_id, message, attachment, time)
       VALUES (?, ?, ?, ?, ?)`,
      [
        userId,
        channel.id,
        session.message,
        session.attachment,
        session.time,
      ],
      function () {
        message.reply(`✅ Scheduled! ID: #${this.lastID}`);
      }
    );

    delete sessions[userId];
  }
});

// ---------------- SCHEDULER LOOP ----------------

setInterval(() => {
  const now = Date.now();

  db.all(
    "SELECT * FROM schedules WHERE status='scheduled' AND time <= ?",
    [now],
    (err, rows) => {
      if (err) {
        console.error(err);
        return;
      }

      if (!rows) return;

      rows.forEach((post) => {
        const channel = client.channels.cache.get(post.channel_id);
        if (!channel) return;

        channel.send({
          content: post.message,
          files: post.attachment ? [post.attachment] : [],
        });

        db.run(
          "UPDATE schedules SET status='posted' WHERE id=?",
          [post.id]
        );
      });
    }
  );
}, 10000);

client.login(process.env.DISCORD_TOKEN);