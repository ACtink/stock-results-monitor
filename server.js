require("dotenv").config();
const express = require("express");
const cron = require("node-cron");
const path = require("path");
const { checkFeed } = require("./services/rssService");
const { read } = require("./utils/json");
const app = express();

const DB = path.join(__dirname, "data", "announcements.json");

app.use(express.static(path.join(__dirname, "public")));

app.get("/scan", async (req, res) => {
  const data = await checkFeed();
  res.json(data);
});

app.get("/api/announcements", (req, res) => {
  const data = read(DB);
  const sorted = [...data].sort(
    (a, b) => new Date(b.pubDate) - new Date(a.pubDate),
  );
  res.json(sorted);
});

cron.schedule("*/10 * * * * *", async () => {
  console.log("Checking NSE...");
  await checkFeed();
});

app.listen(process.env.PORT, () => console.log("Server running"));
