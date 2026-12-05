/**
 * The Platform – المنصة | Google Apps Script Backend (Google Sheets Database)
 * ---------------------------------------------------------------------------
 * طريقة التفعيل في دقيقتين بدون أي برمجة أو سطر أوامر:
 * 1. افتح https://sheets.new لإنشاء جدول Google Sheets جديد.
 * 2. من القائمة العلوية اختر: الإضافات (Extensions) -> Apps Script.
 * 3. امسح أي كود موجود والصق هذا الملف كاملاً ثم اضغط حفظ (Ctrl+S).
 * 4. اضغط: نشر (Deploy) -> نشر جديد (New deployment).
 * 5. اختر النوع: تطبيق ويب (Web app).
 *    - Execute as (التنفيذ باسم): Me (أنا)
 *    - Who has access (من لديه حق الوصول): Anyone (أي شخص)
 * 6. اضغط Deploy وانسخ رابط (Web app URL) الذي ينتهي بـ /exec.
 * 7. ضع هذا الرابط في متغير CLOUD_API_URL داخل ملف script.js (أو أرسله لي لأضعه وأرفع التحديث فوراً).
 */

const SHEET_NAME = "Bookings";
const ADMIN_EMAIL_HASH = "40d1694ef76496ccb3e806a10244af08d74008bb47b4963fcd30095a62ef0d09";
const ADMIN_PASS_HASH  = "7b227299368fe1fced1b2c5da9cabc7cd024913c75c07bfbecf5a561ed5743fc";

function sha256Hex_(input) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    const v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? "0" + v : v;
  }).join("");
}

function isAdminValid_(email, password) {
  const cleanEmail = String(email || "").trim().toLowerCase();
  const rawPass = String(password || "");
  return sha256Hex_(cleanEmail) === ADMIN_EMAIL_HASH && sha256Hex_(rawPass) === ADMIN_PASS_HASH;
}

function getOrCreateSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = ss.insertSheet(SHEET_NAME);
    sheet.appendRow([
      "id", "boothId", "boothName", "slotId", "startTime", "endTime",
      "period", "slotRange", "visitorName", "phone", "date",
      "registeredAt", "registeredAtSql", "timestamp"
    ]);
    sheet.getRange(1, 1, 1, 14).setFontWeight("bold");
  }
  return sheet;
}

function readAllRows_(sheet) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, 14).getValues();
  return values.filter(function (r) { return r[0] !== ""; }).map(function (r) {
    return {
      id: String(r[0]),
      boothId: String(r[1]),
      boothName: String(r[2]),
      slotId: String(r[3]),
      startTime: String(r[4]),
      endTime: String(r[5]),
      period: String(r[6]),
      slotRange: String(r[7]),
      visitorName: String(r[8]),
      phone: String(r[9]),
      date: String(r[10]),
      registeredAt: String(r[11]),
      registeredAtSql: String(r[12]),
      timestamp: Number(r[13]) || 0
    };
  });
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

// Public GET: returns ONLY booked slot IDs (visitor names & phones remain 100% hidden)
function doGet(e) {
  try {
    const sheet = getOrCreateSheet_();
    const rows = readAllRows_(sheet);
    const booked = rows.map(function (r) {
      return { boothId: r.boothId, slotId: r.slotId };
    });
    return jsonResponse_({ ok: true, booked: booked });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  }
}

// POST: handles booking (with lock & conflict checks) and authenticated admin actions
function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const body = JSON.parse(e.postData.contents || "{}");
    const action = body.action;
    const sheet = getOrCreateSheet_();

    if (action === "book") {
      const boothId = String(body.boothId || "").trim();
      const boothName = String(body.boothName || "").trim();
      const slotId = String(body.slotId || "").trim();
      const startTime = String(body.startTime || "").trim();
      const endTime = String(body.endTime || "").trim();
      const period = String(body.period || "").trim();
      const visitorName = String(body.visitorName || "").trim();
      const phone = String(body.phone || "").trim();
      const cleanPhone = phone.replace(/\D/g, "");

      if (!boothId || !slotId || visitorName.length < 2 || cleanPhone.length < 8) {
        return jsonResponse_({ ok: false, errorCode: "INVALID_INPUT" });
      }

      const rows = readAllRows_(sheet);

      // 1. Check if this slot at this consultant is already booked
      const taken = rows.some(function (r) {
        return r.boothId === boothId && r.slotId === slotId;
      });
      if (taken) {
        return jsonResponse_({ ok: false, errorCode: "SLOT_TAKEN" });
      }

      // 2. Check if this phone number already has a booking at the same slot with another consultant
      const clash = rows.find(function (r) {
        return String(r.phone).replace(/\D/g, "") === cleanPhone && r.slotId === slotId;
      });
      if (clash) {
        return jsonResponse_({
          ok: false,
          errorCode: "TIME_CLASH",
          clashBoothName: clash.boothName
        });
      }

      const now = new Date();
      const ammanFormatted = Utilities.formatDate(now, "Asia/Amman", "yyyy/MM/dd hh:mm:ss a");
      const sqlDate = Utilities.formatDate(now, "Asia/Amman", "yyyy-MM-dd HH:mm:ss");
      const slotRange = "من " + startTime + " إلى " + endTime;
      const id = "BK" + now.getTime() + Math.floor(Math.random() * 999);
      const ts = now.getTime();

      sheet.appendRow([
        id, boothId, boothName, slotId, startTime, endTime,
        period, slotRange, visitorName, "'" + phone, "12/12/2026",
        ammanFormatted, sqlDate, ts
      ]);

      return jsonResponse_({
        ok: true,
        booking: {
          id: id,
          boothId: boothId,
          boothName: boothName,
          slotId: slotId,
          startTime: startTime,
          endTime: endTime,
          period: period,
          slotRange: slotRange,
          slotTime: startTime + "–" + endTime,
          visitorName: visitorName,
          phone: phone,
          date: "12/12/2026",
          registeredAt: ammanFormatted,
          registeredAtSql: sqlDate,
          timestamp: ts
        }
      });
    }

    if (action === "admin_list") {
      if (!isAdminValid_(body.email, body.password)) {
        return jsonResponse_({ ok: false, errorCode: "UNAUTHORIZED" });
      }
      const rows = readAllRows_(sheet);
      return jsonResponse_({ ok: true, bookings: rows });
    }

    if (action === "admin_delete") {
      if (!isAdminValid_(body.email, body.password)) {
        return jsonResponse_({ ok: false, errorCode: "UNAUTHORIZED" });
      }
      const targetId = String(body.id || "");
      const lastRow = sheet.getLastRow();
      if (lastRow >= 2) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]) === targetId) {
            sheet.deleteRow(i + 2);
            break;
          }
        }
      }
      return jsonResponse_({ ok: true });
    }

    if (action === "admin_reset") {
      if (!isAdminValid_(body.email, body.password)) {
        return jsonResponse_({ ok: false, errorCode: "UNAUTHORIZED" });
      }
      const lastRow = sheet.getLastRow();
      if (lastRow >= 2) {
        sheet.deleteRows(2, lastRow - 1);
      }
      return jsonResponse_({ ok: true });
    }

    return jsonResponse_({ ok: false, errorCode: "UNKNOWN_ACTION" });
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message });
  } finally {
    lock.releaseLock();
  }
}
