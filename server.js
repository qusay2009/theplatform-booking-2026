/**
 * The Platform – المنصة | Consultation Booking Server + SQLite Database
 * Zero external npm dependencies (uses Node.js built-in http, fs, crypto, and node:sqlite)
 */

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { DatabaseSync } = require("node:sqlite");

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "0.0.0.0";
const EXHIBITION_DATE = "12/12/2026";

// Hashed Admin Credentials (SHA-256)
const ADMIN_EMAIL_HASH = "40d1694ef76496ccb3e806a10244af08d74008bb47b4963fcd30095a62ef0d09";
const ADMIN_PASS_HASH  = "7b227299368fe1fced1b2c5da9cabc7cd024913c75c07bfbecf5a561ed5743fc";

// Canonical 5 Consultants & 25 Time Slots (Server-side validation)
const BOOTHS = {
  c1: "م. وسام مرعي",
  c2: "د. موسى صالح",
  c3: "أ. خضر عباسي",
  c4: "م. احمد غباري",
  c5: "أ. وائل عياد"
};

const TIME_SLOTS = {
  s01: { start: "10:00", end: "10:15", period: "صباحاً" },
  s02: { start: "10:15", end: "10:30", period: "صباحاً" },
  s03: { start: "10:30", end: "10:45", period: "صباحاً" },
  s04: { start: "10:45", end: "11:00", period: "صباحاً" },
  s05: { start: "11:15", end: "11:30", period: "صباحاً" },
  s06: { start: "11:30", end: "11:45", period: "صباحاً" },
  s07: { start: "11:45", end: "12:00", period: "صباحاً" },
  s08: { start: "12:00", end: "12:15", period: "مساءً" },
  s09: { start: "12:30", end: "12:45", period: "مساءً" },
  s10: { start: "12:45", end: "1:00",  period: "مساءً" },
  s11: { start: "1:00",  end: "1:15",  period: "مساءً" },
  s12: { start: "1:15",  end: "1:30",  period: "مساءً" },
  s13: { start: "1:30",  end: "1:45",  period: "مساءً" },
  s14: { start: "1:45",  end: "2:00",  period: "مساءً" },
  s15: { start: "2:30",  end: "2:45",  period: "مساءً" },
  s16: { start: "2:45",  end: "3:00",  period: "مساءً" },
  s17: { start: "3:00",  end: "3:15",  period: "مساءً" },
  s18: { start: "3:15",  end: "3:30",  period: "مساءً" },
  s19: { start: "3:45",  end: "4:00",  period: "مساءً" },
  s20: { start: "4:00",  end: "4:15",  period: "مساءً" },
  s21: { start: "4:15",  end: "4:30",  period: "مساءً" },
  s22: { start: "4:30",  end: "4:45",  period: "مساءً" },
  s23: { start: "5:00",  end: "5:15",  period: "مساءً" },
  s24: { start: "5:15",  end: "5:30",  period: "مساءً" },
  s25: { start: "5:30",  end: "5:45",  period: "مساءً" }
};

// Initialize SQLite Database
const DB_PATH = path.join(__dirname, "exhibition.db");
const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS consultation_bookings (
    id TEXT PRIMARY KEY,
    service_name TEXT NOT NULL DEFAULT 'موعد زيارة الاستشارات',
    booth_id TEXT NOT NULL,
    booth_name TEXT NOT NULL,
    slot_id TEXT NOT NULL,
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    period TEXT NOT NULL,
    slot_range TEXT NOT NULL,
    appointment_date TEXT NOT NULL DEFAULT '12/12/2026',
    visitor_name TEXT NOT NULL,
    visitor_phone TEXT NOT NULL,
    clean_phone TEXT NOT NULL,
    registered_at TEXT NOT NULL,
    registered_at_sql TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    UNIQUE(booth_id, slot_id),
    UNIQUE(clean_phone, slot_id)
  );
  CREATE INDEX IF NOT EXISTS idx_booth_slot ON consultation_bookings(booth_id, slot_id);
  CREATE INDEX IF NOT EXISTS idx_phone_slot ON consultation_bookings(clean_phone, slot_id);
`);

// Prepared SQL Statements
const stmtPublicSlots = db.prepare(`SELECT booth_id AS boothId, slot_id AS slotId FROM consultation_bookings`);
const stmtSlotTaken   = db.prepare(`SELECT id FROM consultation_bookings WHERE booth_id = ? AND slot_id = ?`);
const stmtPhoneClash  = db.prepare(`SELECT booth_name AS boothName FROM consultation_bookings WHERE clean_phone = ? AND slot_id = ?`);
const stmtInsertBook  = db.prepare(`
  INSERT INTO consultation_bookings (
    id, service_name, booth_id, booth_name, slot_id, start_time, end_time, period,
    slot_range, appointment_date, visitor_name, visitor_phone, clean_phone,
    registered_at, registered_at_sql, timestamp
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const stmtAdminList   = db.prepare(`
  SELECT
    id, booth_id AS boothId, booth_name AS boothName, slot_id AS slotId,
    start_time AS startTime, end_time AS endTime, period, slot_range AS slotRange,
    (start_time || '–' || end_time) AS slotTime,
    visitor_name AS visitorName, visitor_phone AS phone,
    appointment_date AS date, registered_at AS registeredAt,
    registered_at_sql AS registeredAtSql, timestamp
  FROM consultation_bookings
  ORDER BY timestamp DESC
`);
const stmtAdminDel    = db.prepare(`DELETE FROM consultation_bookings WHERE id = ?`);
const stmtAdminReset  = db.prepare(`DELETE FROM consultation_bookings`);

// Security helpers
function sha256(val) {
  return crypto.createHash("sha256").update(String(val), "utf8").digest("hex");
}

function safeEqualHex(a, b) {
  const bufA = Buffer.from(String(a), "utf8");
  const bufB = Buffer.from(String(b), "utf8");
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

function isAdminAuthorized(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const rawPass = String(password || "");
  return safeEqualHex(sha256(cleanEmail), ADMIN_EMAIL_HASH) && safeEqualHex(sha256(rawPass), ADMIN_PASS_HASH);
}

// Amman Time formatting
function getAmmanTimestamps() {
  const now = new Date();
  const ammanFormatted = now.toLocaleString("ar-JO", {
    timeZone: "Asia/Amman",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: true
  });
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Amman",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false
  }).formatToParts(now).reduce((acc, p) => { acc[p.type] = p.value; return acc; }, {});
  const sqlDate = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  return { ammanFormatted, sqlDate, ts: now.getTime() };
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", chunk => {
      raw += chunk;
      if (raw.length > 64 * 1024) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

// Whitelisted static assets ONLY (never expose exhibition.db or server.js)
const STATIC_FILES = {
  "/":           { file: "index.html", type: "text/html; charset=utf-8" },
  "/index.html": { file: "index.html", type: "text/html; charset=utf-8" },
  "/style.css":  { file: "style.css",  type: "text/css; charset=utf-8" },
  "/script.js":  { file: "script.js",  type: "application/javascript; charset=utf-8" },
  "/logo.jpg":   { file: "logo.jpg",   type: "image/jpeg" }
};

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    });
    res.end();
    return;
  }

  // Public GET: returns ONLY booked { boothId, slotId } pairs (no visitor data!)
  if (req.method === "GET" && (pathname === "/api" || pathname === "/api/slots")) {
    try {
      const booked = stmtPublicSlots.all();
      sendJson(res, 200, { ok: true, booked });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: "Database error" });
    }
    return;
  }

  // Unified POST endpoint (/api)
  if (req.method === "POST" && pathname === "/api") {
    try {
      const body = await readJsonBody(req);
      const action = body.action;

      if (action === "book") {
        const boothId = String(body.boothId || "").trim();
        const slotId  = String(body.slotId  || "").trim();
        const visitorName = String(body.visitorName || "").trim();
        const phone   = String(body.phone || "").trim();
        const cleanPhone = phone.replace(/\D/g, "");

        const canonicalBoothName = BOOTHS[boothId];
        const canonicalSlot = TIME_SLOTS[slotId];

        if (!canonicalBoothName || !canonicalSlot || visitorName.length < 2 || cleanPhone.length < 8) {
          sendJson(res, 400, { ok: false, errorCode: "INVALID_INPUT" });
          return;
        }

        // 1. Check if this consultant's slot is already booked
        if (stmtSlotTaken.get(boothId, slotId)) {
          sendJson(res, 409, { ok: false, errorCode: "SLOT_TAKEN" });
          return;
        }

        // 2. Check if this visitor (clean_phone) already booked ANY consultant at the same slot
        const clash = stmtPhoneClash.get(cleanPhone, slotId);
        if (clash) {
          sendJson(res, 409, {
            ok: false,
            errorCode: "TIME_CLASH",
            clashBoothName: clash.boothName
          });
          return;
        }

        const { ammanFormatted, sqlDate, ts } = getAmmanTimestamps();
        const id = "BK" + ts + Math.floor(Math.random() * 999);
        const slotRange = `من ${canonicalSlot.start} إلى ${canonicalSlot.end}`;

        try {
          stmtInsertBook.run(
            id,
            "موعد زيارة الاستشارات",
            boothId,
            canonicalBoothName,
            slotId,
            canonicalSlot.start,
            canonicalSlot.end,
            canonicalSlot.period,
            slotRange,
            EXHIBITION_DATE,
            visitorName,
            phone,
            cleanPhone,
            ammanFormatted,
            sqlDate,
            ts
          );
        } catch (dbErr) {
          // Race-condition safety net via SQL UNIQUE constraints
          const msg = String(dbErr.message || "");
          if (msg.includes("clean_phone")) {
            const clashNow = stmtPhoneClash.get(cleanPhone, slotId);
            sendJson(res, 409, {
              ok: false,
              errorCode: "TIME_CLASH",
              clashBoothName: clashNow ? clashNow.boothName : "مستشار آخر"
            });
            return;
          }
          sendJson(res, 409, { ok: false, errorCode: "SLOT_TAKEN" });
          return;
        }

        sendJson(res, 201, {
          ok: true,
          booking: {
            id,
            boothId,
            boothName: canonicalBoothName,
            slotId,
            startTime: canonicalSlot.start,
            endTime: canonicalSlot.end,
            period: canonicalSlot.period,
            slotRange,
            slotTime: `${canonicalSlot.start}–${canonicalSlot.end}`,
            visitorName,
            phone,
            date: EXHIBITION_DATE,
            registeredAt: ammanFormatted,
            registeredAtSql: sqlDate,
            timestamp: ts
          }
        });
        return;
      }

      if (action === "admin_list") {
        if (!isAdminAuthorized(body.email, body.password)) {
          sendJson(res, 401, { ok: false, errorCode: "UNAUTHORIZED" });
          return;
        }
        const rows = stmtAdminList.all();
        sendJson(res, 200, { ok: true, bookings: rows });
        return;
      }

      if (action === "admin_delete") {
        if (!isAdminAuthorized(body.email, body.password)) {
          sendJson(res, 401, { ok: false, errorCode: "UNAUTHORIZED" });
          return;
        }
        stmtAdminDel.run(String(body.id || ""));
        sendJson(res, 200, { ok: true });
        return;
      }

      if (action === "admin_reset") {
        if (!isAdminAuthorized(body.email, body.password)) {
          sendJson(res, 401, { ok: false, errorCode: "UNAUTHORIZED" });
          return;
        }
        stmtAdminReset.run();
        sendJson(res, 200, { ok: true });
        return;
      }

      sendJson(res, 400, { ok: false, errorCode: "UNKNOWN_ACTION" });
    } catch (err) {
      sendJson(res, 400, { ok: false, error: err.message });
    }
    return;
  }

  // Static files
  if (req.method === "GET" && STATIC_FILES[pathname]) {
    const asset = STATIC_FILES[pathname];
    const filePath = path.join(__dirname, asset.file);
    fs.readFile(filePath, (err, content) => {
      if (err) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Not Found");
        return;
      }
      res.writeHead(200, {
        "Content-Type": asset.type,
        "Cache-Control": "no-cache"
      });
      res.end(content);
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not Found");
});

server.listen(PORT, HOST, () => {
  console.log(`Server running at http://localhost:${PORT}`);
  console.log(`SQLite DB active at ${DB_PATH}`);
});
