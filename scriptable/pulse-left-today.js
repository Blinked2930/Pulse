// Pulse: left today. For the Scriptable app on iPhone.
// Copy this from Pulse, Settings, iPhone widget: that fills in the two addresses below.
const API = "__PULSE_API__";
const APP = "__PULSE_APP__";
const KEY = "pulse-widget-key", CACHE = "pulse-widget-last";
const SYMBOLS = { EUR: "€", USD: "$", GBP: "£", CHF: "CHF ", CAD: "CA$", AUD: "A$", JPY: "¥" };

const dayNumber = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 86400000; };
const dayString = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Today's numbers from the last ones Pulse saved, by the same rules as Pulse (src/utils/budget.ts). */
function leftToday(s, now) {
  const today = dayString(now);
  const spent = s.day === today ? s.consumedTodayALL : 0; // A new day starts with nothing spent
  const days = dayNumber(s.endDate) - dayNumber(today);
  const allowance = Math.min(s.cycleBudgetALL / s.totalDays, (s.remainingALL + spent) / Math.max(1, days));
  return { left: allowance - spent, allowance, spent, days };
}

function money(all, s) {
  if (s.currency === "ALL") return `${Math.round(all).toLocaleString("en-US")} L`;
  const n = all / s.rate, text = Math.abs(n).toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) < 100 && s.currency !== "JPY" ? 2 : 0 });
  return `${n < 0 ? "-" : ""}${SYMBOLS[s.currency] ?? s.currency + " "}${text}`;
}

async function askForKey() {
  const alert = new Alert();
  alert.title = "Pulse widget key";
  alert.message = "Paste the key from Pulse, Settings, iPhone widget.";
  alert.addSecureTextField("Key");
  alert.addAction("Save");
  alert.addCancelAction("Cancel");
  if ((await alert.present()) === 0) {
    const key = alert.textFieldValue(0).trim();
    if (key) Keychain.set(KEY, key);
  }
}

/** The saved numbers, or a short reason there are none. Offline, it falls back to the last good ones. */
async function load() {
  if (!Keychain.contains(KEY)) return { problem: "Open Scriptable to add your key" };
  try {
    const request = new Request(API + "/widget");
    request.headers = { "X-Widget-Key": Keychain.get(KEY) };
    request.timeoutInterval = 15;
    const body = await request.loadJSON();
    const status = request.response.statusCode;
    if (status === 401) return { problem: "Key not accepted", badKey: true };
    if (status !== 200) throw new Error("HTTP " + status);
    if (!body.snapshot) return { problem: "Open Pulse once to fill this in" };
    Keychain.set(CACHE, JSON.stringify(body)); // Keychain, not a file: these are your finances
    return body;
  } catch (e) {
    return Keychain.contains(CACHE) ? JSON.parse(Keychain.get(CACHE)) : { problem: "Can't reach Pulse" };
  }
}

function build(data, family) {
  const w = new ListWidget(), lock = family.startsWith("accessory");
  const ink = Color.dynamic(new Color("#0f172a"), new Color("#f1f5f9")), soft = Color.dynamic(new Color("#64748b"), new Color("#94a3b8"));
  const green = Color.dynamic(new Color("#059669"), new Color("#34d399")), red = Color.dynamic(new Color("#e11d48"), new Color("#fb7185"));
  const add = (to, text, font, color) => { const t = to.addText(text); t.font = font; if (!lock) t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = 0.5; return t; };
  if (APP.startsWith("https")) w.url = APP;
  if (!lock) { w.backgroundColor = Color.dynamic(new Color("#ffffff"), new Color("#0f172a")); w.setPadding(16, 16, 16, 16); }

  if (data.problem) {
    const t = add(w, lock ? "Pulse" : data.problem, Font.mediumSystemFont(lock ? 13 : 15), ink);
    t.lineLimit = 3;
    return w;
  }

  const s = data.snapshot, now = new Date(), n = leftToday(s, now), over = n.left < 0, tone = over ? red : green;
  const payday = n.days <= 0 ? "Payday" : n.days === 1 ? "Payday tomorrow" : `Payday in ${n.days} days`;
  const label = over ? "Over today" : "Left today", amount = money(Math.abs(n.left), s);

  if (family === "accessoryInline") { add(w, `${amount} ${over ? "over" : "left"} today`, Font.systemFont(13)); return w; }
  if (family === "accessoryCircular") {
    w.addAccessoryWidgetBackground = true;
    const a = add(w, amount.replace(" L", ""), Font.boldSystemFont(16)), b = add(w, over ? "over" : "left", Font.systemFont(11));
    a.centerAlignText(); b.centerAlignText();
    return w;
  }
  if (family === "accessoryRectangular") {
    add(w, label, Font.systemFont(13)); add(w, amount, Font.boldSystemFont(20)); add(w, payday, Font.systemFont(13));
    return w;
  }

  add(w, label, Font.mediumSystemFont(15), soft);
  w.addSpacer(2);
  add(w, amount, Font.boldSystemFont(family === "small" ? 32 : 44), tone);
  w.addSpacer();
  const width = family === "small" ? 126 : 300, share = n.allowance > 0 ? Math.max(0, Math.min(1, n.left / n.allowance)) : 0;
  const bar = new DrawContext();
  bar.size = new Size(width, 8); bar.opaque = false; bar.respectScreenScale = true;
  for (const [size, color] of [[width, new Color("#94a3b8", 0.3)], [share * width, new Color(over ? "#fb7185" : "#10b981")]]) {
    if (size < 1) continue;
    const path = new Path(), wide = Math.max(8, size);
    path.addRoundedRect(new Rect(0, 0, wide, 8), 4, 4);
    bar.addPath(path); bar.setFillColor(color); bar.fillPath();
  }
  w.addImage(bar.getImage()).imageSize = new Size(width, 8);
  w.addSpacer(8);
  if (family === "small") add(w, payday, Font.systemFont(13), soft);
  else {
    const row = w.addStack();
    add(row, `${money(n.spent, s)} spent of ${money(n.allowance, s)}`, Font.systemFont(13), ink);
    row.addSpacer();
    add(row, payday, Font.systemFont(13), soft);
  }
  // Pulse only saves new numbers while it's open, so say so when they're getting old.
  if (data.savedAt && now - data.savedAt > 2 * 86400000) add(w, `Last synced ${Math.floor((now - data.savedAt) / 86400000)} days ago`, Font.systemFont(11), soft);
  return w;
}

if (config.runsInApp && !Keychain.contains(KEY)) await askForKey();
let data = await load();
if (config.runsInApp && data.badKey) { await askForKey(); data = await load(); }
const widget = build(data, config.widgetFamily ?? "small");
const midnight = new Date(); midnight.setHours(24, 0, 5, 0);
widget.refreshAfterDate = new Date(Math.min(Date.now() + 30 * 60000, midnight.getTime()));
if (config.runsInApp) await widget.presentSmall();
else Script.setWidget(widget);
Script.complete();
