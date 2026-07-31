const axios = require("axios");
const { XMLParser } = require("fast-xml-parser");
const path = require("path");
const { read, write } = require("../utils/json");

const DB = path.join(__dirname, "..", "data", "announcements.json");

const KEYWORDS = [
  "financial result",
  "financial results",
  "unaudited financial results",
  "audited financial results",
  "quarterly results",
];

function isFinancial(item) {
  const txt = (
    (item.title || "") +
    " " +
    (item.description || "")
  ).toLowerCase();

  const hasFinancialKeyword = KEYWORDS.some((k) => txt.includes(k));
  if (hasFinancialKeyword) return true;

  // "board meeting outcome" alone is too broad (dividends, buybacks, appointments, etc.)
  // only count it when "financial result" is also mentioned
  const hasBoardMeetingOutcome = txt.includes("board meeting outcome");
  const hasFinancialResult = txt.includes("financial result");
  return hasBoardMeetingOutcome && hasFinancialResult;
}

// Pull the actual PDF URL out of an RSS item instead of using the generic
// announcement-page link. Tries a few known shapes NSE-style feeds use;
// falls back through each until one matches.
function extractPdfLink(item) {
  // 1) Standard RSS <enclosure url="....pdf" .../> — only accept if it's actually a PDF
  if (item.enclosure) {
    const url = item.enclosure["@_url"] || item.enclosure.url;
    if (url && /\.pdf(\?|$)/i.test(url)) return url;
  }

  const desc = item.description || "";

  // 2) An <a href="....pdf"> inside the description HTML
  const hrefMatch = desc.match(/href=["']([^"']+\.pdf[^"']*)["']/i);
  if (hrefMatch) return hrefMatch[1];

  // 3) A bare ....pdf URL sitting in the description text
  const urlMatch = desc.match(/https?:\/\/[^\s"'<>]+\.pdf/i);
  if (urlMatch) return urlMatch[0];

  // 4) The <link> itself happens to point straight at a PDF
  if (item.link && /\.pdf(\?|$)/i.test(item.link)) return item.link;

  // No PDF found in this item (e.g. it's an XBRL/.xml attachment instead)
  return null;
}

async function checkFeed() {
  const res = await axios.get(process.env.RSS_URL, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
      Accept: "application/rss+xml, application/xml, text/xml, */*",
    },
  });

  const parser = new XMLParser({ ignoreAttributes: false });
  const xml = parser.parse(res.data);

  const items = xml.rss.channel.item || [];
  let saved = read(DB);
  let added = [];

  for (const item of items) {
    if (!isFinancial(item)) continue;

    const pdfLink = extractPdfLink(item);
    if (!pdfLink) continue; // skip items without a PDF attachment (e.g. XBRL/.xml only)

    // dedupe on title+pubDate since we no longer store the raw XML link
    const isDuplicate = saved.find(
      (x) => x.title === item.title && x.pubDate === item.pubDate,
    );
    if (isDuplicate) continue;

    const row = {
      title: item.title,
      description: item.description,
      pdfLink: pdfLink,
      pubDate: item.pubDate,
      processed: false,
    };

    saved.push(row);
    added.push(row);
  }

  write(DB, saved);

  return {
    total: items.length,
    newFinancialResults: added.length,
    results: added,
  };
}

module.exports = { checkFeed };
