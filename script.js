/**
 * The Platform – المنصة | Consultation Clinics Booking System 2026
 * 5 Consultation Clinics with exact time-slot ordering matching clinic-schedule-empty.pdf
 * Breaks omitted from public booking slots as requested
 * SQL Database synchronization + Amman Timezone Recording
 */

// إعدادات Supabase (تُفعّل المزامنة السحابية بين جميع الأجهزة)
const SUPABASE_URL = "https://egvsmivbbouhbcepvxaw.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVndnNtaXZiYm91aGJjZXB2eGF3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY1MDE3MTMsImV4cCI6MjExMjA3NzcxM30.xGbdCB-Ck6aNcza63KTCp3k08juKSWiAiNlv2bXr6JI";

// أو ضع رابط Google Apps Script Web App هنا كبديل
const CLOUD_API_URL = "";

const EXHIBITION_DATE = "12/12/2026";
const ADMIN_EMAIL_HASH = "40d1694ef76496ccb3e806a10244af08d74008bb47b4963fcd30095a62ef0d09";
const ADMIN_PASS_HASH  = "7b227299368fe1fced1b2c5da9cabc7cd024913c75c07bfbecf5a561ed5743fc";
let isAdminAuthenticated = false;
let adminSessionCreds = null;

// Pure-JS SHA-256 helper (works over HTTPS and local file://)
function sha256Hex(ascii) {
  function rightRotate(value, amount) { return (value >>> amount) | (value << (32 - amount)); }
  const maxWord = Math.pow(2, 32);
  let i, j, result = "";
  const words = [];
  const bytes = unescape(encodeURIComponent(ascii));
  const asciiBitLength = bytes.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) isComposite[i] = candidate;
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  let msg = bytes + "\x80";
  while ((msg.length % 64) - 56) msg += "\x00";
  for (i = 0; i < msg.length; i++) {
    j = msg.charCodeAt(i);
    if (j >> 8) return "";
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (j = 0; j < words.length;) {
    const w = words.slice(j, j += 16);
    const oldHash = hash.slice(0);
    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 = hash[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & hash[5]) ^ ((~e) & hash[6])) + k[i] + (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
      const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }
    for (i = 0; i < 8; i++) hash[i] = (hash[i] + oldHash[i]) | 0;
  }
  for (i = 0; i < 8; i++) {
    for (j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += ((b < 16) ? 0 : "") + b.toString(16);
    }
  }
  return result;
}

// The 5 Consultants in exact order
const BOOTHS = [
  { id: "c1", name: "م. وسام مرعي",  icon: "👨‍💼", color: "#2980b9" },
  { id: "c2", name: "د. موسى صالح",  icon: "👨‍🏫", color: "#e67e22" },
  { id: "c3", name: "أ. خضر عباسي",  icon: "👨‍💻", color: "#c0392b" },
  { id: "c4", name: "م. احمد غباري", icon: "👨‍💼", color: "#27ae60" },
  { id: "c5", name: "أ. وائل عياد",   icon: "👨‍💼", color: "#8e44ad" }
];

// Exact 25 ordered time slots matching clinic-schedule-empty.pdf (breaks omitted from bookings)
const TIME_SLOTS = [
  { id: "s01", start: "10:00", end: "10:15", period: "صباحاً" },
  { id: "s02", start: "10:15", end: "10:30", period: "صباحاً" },
  { id: "s03", start: "10:30", end: "10:45", period: "صباحاً" },
  { id: "s04", start: "10:45", end: "11:00", period: "صباحاً" },
  // (11:00 - 11:15 internal break omitted)
  { id: "s05", start: "11:15", end: "11:30", period: "صباحاً" },
  { id: "s06", start: "11:30", end: "11:45", period: "صباحاً" },
  { id: "s07", start: "11:45", end: "12:00", period: "صباحاً" },
  { id: "s08", start: "12:00", end: "12:15", period: "مساءً" },
  // (12:15 - 12:30 internal break omitted)
  { id: "s09", start: "12:30", end: "12:45", period: "مساءً" },
  { id: "s10", start: "12:45", end: "1:00",  period: "مساءً" },
  { id: "s11", start: "1:00",  end: "1:15",  period: "مساءً" },
  { id: "s12", start: "1:15",  end: "1:30",  period: "مساءً" },
  { id: "s13", start: "1:30",  end: "1:45",  period: "مساءً" },
  { id: "s14", start: "1:45",  end: "2:00",  period: "مساءً" },
  // (2:00 - 2:30 internal lunch break omitted)
  { id: "s15", start: "2:30",  end: "2:45",  period: "مساءً" },
  { id: "s16", start: "2:45",  end: "3:00",  period: "مساءً" },
  { id: "s17", start: "3:00",  end: "3:15",  period: "مساءً" },
  { id: "s18", start: "3:15",  end: "3:30",  period: "مساءً" },
  // (3:30 - 3:45 internal break omitted)
  { id: "s19", start: "3:45",  end: "4:00",  period: "مساءً" },
  { id: "s20", start: "4:00",  end: "4:15",  period: "مساءً" },
  { id: "s21", start: "4:15",  end: "4:30",  period: "مساءً" },
  { id: "s22", start: "4:30",  end: "4:45",  period: "مساءً" },
  // (4:45 - 5:00 internal break omitted)
  { id: "s23", start: "5:00",  end: "5:15",  period: "مساءً" },
  { id: "s24", start: "5:15",  end: "5:30",  period: "مساءً" },
  { id: "s25", start: "5:30",  end: "5:45",  period: "مساءً" }
];

const TOTAL_BOOKABLE = TIME_SLOTS.length; // 25

// Storage (Cloud API when CLOUD_API_URL is set, otherwise localStorage fallback)
const DB_KEY = "clinic_bookings_2026_v2";
let bookings = [];
let publicBookedSlots = [];

function isSupabaseMode() {
  return Boolean(SUPABASE_URL && SUPABASE_URL.trim() && SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.trim());
}

function getApiUrl() {
  if (CLOUD_API_URL && CLOUD_API_URL.trim()) return CLOUD_API_URL.trim();
  if (window.location.protocol.startsWith("http") && !window.location.hostname.endsWith("github.io")) {
    return "/api";
  }
  return "";
}

function isCloudMode() {
  return isSupabaseMode() || Boolean(getApiUrl());
}

function isSlotBooked(boothId, slotId) {
  const source = isCloudMode() ? publicBookedSlots : bookings;
  return source.some(b => b.boothId === boothId && b.slotId === slotId);
}

function getBookedCount(boothId) {
  const source = isCloudMode() ? publicBookedSlots : bookings;
  return source.filter(b => b.boothId === boothId).length;
}

const DB = {
  load() { try { bookings = JSON.parse(localStorage.getItem(DB_KEY)) || []; } catch { bookings = []; } },
  save() { try { localStorage.setItem(DB_KEY, JSON.stringify(bookings)); } catch(e) { console.error(e); } },
  add(b) { bookings.push(b); this.save(); },
  remove(id) { bookings = bookings.filter(b => b.id !== id); this.save(); },
  reset() { bookings = []; this.save(); }
};

async function supabaseRpc(fnName, params = {}) {
  const base = SUPABASE_URL.trim().replace(/\/+$/, "");
  const key = SUPABASE_ANON_KEY.trim();
  const res = await fetch(`${base}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "apikey": key,
      "Authorization": `Bearer ${key}`
    },
    body: JSON.stringify(params)
  });
  return res.json();
}

async function syncPublicSlots(silent = true) {
  try {
    if (isSupabaseMode()) {
      const data = await supabaseRpc("get_booked_slots", {});
      if (data && data.ok && Array.isArray(data.booked)) {
        publicBookedSlots = data.booked;
        renderAllBooths();
      }
      return;
    }
    const apiUrl = getApiUrl();
    if (!apiUrl) return;
    const sep = apiUrl.includes("?") ? "&" : "?";
    const res = await fetch(`${apiUrl}${sep}action=slots&t=${Date.now()}`);
    const data = await res.json();
    if (data && data.ok && Array.isArray(data.booked)) {
      publicBookedSlots = data.booked;
      renderAllBooths();
    }
  } catch (err) {
    if (!silent) console.error("Cloud sync error:", err);
  }
}

async function cloudPost(payload) {
  if (isSupabaseMode()) {
    if (payload.action === "book") {
      return supabaseRpc("book_consultation", {
        p_booth_id: payload.boothId,
        p_slot_id: payload.slotId,
        p_visitor_name: payload.visitorName,
        p_phone: payload.phone
      });
    }
    if (payload.action === "admin_list") {
      return supabaseRpc("admin_get_bookings", {
        p_email: payload.email,
        p_password: payload.password
      });
    }
    if (payload.action === "admin_delete") {
      return supabaseRpc("admin_delete_booking", {
        p_email: payload.email,
        p_password: payload.password,
        p_id: payload.id
      });
    }
    if (payload.action === "admin_reset") {
      return supabaseRpc("admin_reset_bookings", {
        p_email: payload.email,
        p_password: payload.password
      });
    }
  }
  const apiUrl = getApiUrl();
  const res = await fetch(apiUrl, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(payload)
  });
  return res.json();
}

// December 2026 Calendar HTML
function decCalendarHTML() {
  const offset = 3; // Dec 1 2026 is Tuesday (Sat=0)
  let wk = '<div class="cal-weekdays"><span>سبت</span><span>أحد</span><span>اثن</span><span>ثلا</span><span>أربع</span><span>خمس</span><span>جمع</span></div>';
  let g = '<div class="cal-grid">';
  for (let i = 0; i < offset; i++) g += '<span class="cal-cell empty"></span>';
  for (let d = 1; d <= 31; d++) g += `<span class="cal-cell ${d===12?'today':''}">${d}</span>`;
  g += '</div>';
  return `
    <div class="cal-top">
      <div class="cal-date-badge"><span>📅</span> 12/12/2026</div>
    </div>
    <div class="cal-month-row"><span>ديسمبر</span><span>2026</span></div>
    ${wk}${g}
    <div class="cal-footnote">
      <img src="logo.jpg" alt="">
      <span>🔵 السبت 12 ديسمبر 2026</span>
    </div>`;
}

// Active Mobile Selected Clinic
let activeMobileBoothId = BOOTHS[0].id;

// Render for Desktop View
function renderDesktopBooths() {
  const c = document.getElementById("desktopBoothsSection");
  if (!c) return;
  c.innerHTML = "";
  buildTabs();

  BOOTHS.forEach(booth => {
    const avail = TOTAL_BOOKABLE - getBookedCount(booth.id);

    let slotsHTML = '';
    TIME_SLOTS.forEach(slot => {
      const taken = isSlotBooked(booth.id, slot.id);
      if (taken) {
        slotsHTML += `
          <div class="slot-btn booked">
            <span class="slot-from-to">من ${slot.start} إلى ${slot.end}</span>
            <span class="slot-tag-sub">${slot.period} (محجوز)</span>
          </div>`;
      } else {
        slotsHTML += `
          <button class="slot-btn" onclick="openBooking('${booth.id}','${slot.id}')">
            <span class="slot-from-to">من ${slot.start} إلى ${slot.end}</span>
            <span class="slot-tag-sub">${slot.period}</span>
          </button>`;
      }
    });

    const card = document.createElement("div");
    card.className = "booth-card";
    card.id = `card-${booth.id}`;
    card.innerHTML = `
      <div class="booth-banner">
        <div class="booth-id-row">
          <div class="booth-avatar" style="background:${booth.color}15;border-color:${booth.color}50;color:${booth.color}">${booth.icon}</div>
          <div class="booth-name-col">
            <h2>${booth.name}</h2>
            <span class="booth-sub">12/12/2026 – 15 دقيقة لكل استشارة</span>
          </div>
        </div>
        <div class="booth-avail-pill" style="color:${booth.color};border-color:${booth.color}50;background:${booth.color}10">${avail} موعد متاح</div>
      </div>
      <div class="booth-widget">
        <div class="cal-side">${decCalendarHTML()}</div>
        <div class="slots-side">
          <div class="slots-top-row">
            <span class="slots-day-title">السبت, ديسمبر 12</span>
            <span class="tz-pill">🕐 Asia/Amman</span>
          </div>
          <div class="slots-scroll"><div class="slots-grid">${slotsHTML}</div></div>
          <div class="slots-tz-footer">مدة الاستشارة: 15 دقيقة • يُسمح بحجز موعد واحد فقط في نفس الوقت</div>
        </div>
      </div>`;
    c.appendChild(card);
  });
}

// Render dedicated Native-App style Mobile Experience
function renderMobileBooths() {
  const container = document.getElementById("mobileBoothsSection");
  if (!container) return;

  const currentBooth = BOOTHS.find(b => b.id === activeMobileBoothId) || BOOTHS[0];
  const currentIdx = BOOTHS.findIndex(b => b.id === currentBooth.id);
  const prevBooth = BOOTHS[(currentIdx - 1 + BOOTHS.length) % BOOTHS.length];
  const nextBooth = BOOTHS[(currentIdx + 1) % BOOTHS.length];

  const currentAvail = TOTAL_BOOKABLE - getBookedCount(currentBooth.id);

  // 1. Horizontal Clinic Track
  let avatarBarHTML = '<div class="mobile-consultant-track">';
  BOOTHS.forEach(b => {
    const isAct = b.id === activeMobileBoothId;
    const bAvail = TOTAL_BOOKABLE - getBookedCount(b.id);
    avatarBarHTML += `
      <div class="mobile-consultant-pill ${isAct ? 'active' : ''}" onclick="switchMobileConsultant('${b.id}')">
        <div class="m-avatar-circle" style="background:${b.color}18;border-color:${isAct ? b.color : '#e2e8f0'};color:${b.color}">
          <span>${b.icon}</span>
          ${isAct ? '<span class="m-check-badge">✓</span>' : ''}
        </div>
        <span class="m-consultant-name">${b.name}</span>
        <span class="m-consultant-count">${bAvail} متاح</span>
      </div>
    `;
  });
  avatarBarHTML += '</div>';

  // 2. Separate cleanly into Morning (10:00–12:00) and Afternoon/Evening (12:00–5:45) without break cards
  const morningSlots = TIME_SLOTS.filter(s => s.period === "صباحاً");
  const eveningSlots = TIME_SLOTS.filter(s => s.period === "مساءً");

  function renderMobileSlotCards(slotsList) {
    let out = '<div class="m-slots-grid">';
    slotsList.forEach(slot => {
      const taken = isSlotBooked(currentBooth.id, slot.id);
      if (taken) {
        out += `
          <div class="m-slot-card booked">
            <span class="m-slot-time">${slot.start}</span>
            <span class="m-slot-sub">من ${slot.start} إلى ${slot.end}</span>
            <span class="m-slot-badge booked-badge">محجوز ✕</span>
          </div>
        `;
      } else {
        out += `
          <button type="button" class="m-slot-card" onclick="openBooking('${currentBooth.id}','${slot.id}')">
            <span class="m-slot-time">${slot.start}</span>
            <span class="m-slot-sub">من ${slot.start} إلى ${slot.end}</span>
            <span class="m-slot-badge avail-badge">متاح للحجز 🟢</span>
          </button>
        `;
      }
    });
    out += '</div>';
    return out;
  }

  // 3. Assemble Mobile View HTML
  container.innerHTML = `
    <!-- Mobile App Section Label -->
    <div class="mobile-app-header">
      <div class="m-app-label">
        <span class="m-pulse-dot"></span>
        <span>اختر المستشار لتصفح مواعيد الاستشارة:</span>
      </div>
    </div>

    <!-- Horizontal Stories Track -->
    ${avatarBarHTML}

    <!-- Spotlight Card for Active Consultant -->
    <div class="mobile-spotlight-card">
      
      <!-- Top Banner -->
      <div class="m-card-banner">
        <div class="m-banner-right">
          <div class="m-banner-avatar" style="background:${currentBooth.color}20;border-color:${currentBooth.color}60;color:${currentBooth.color}">
            ${currentBooth.icon}
          </div>
          <div class="m-banner-titles">
            <h2>${currentBooth.name}</h2>
            <span class="m-banner-subtitle">استشارة 15 دقيقة</span>
          </div>
        </div>
        <div class="m-banner-avail" style="background:${currentBooth.color}15;color:${currentBooth.color};border-color:${currentBooth.color}50">
          ${currentAvail} موعد متاح
        </div>
      </div>

      <!-- Quick Date Strip -->
      <div class="m-date-strip">
        <span>📅 السبت 12 ديسمبر 2026</span>
        <span class="m-ds-dot">•</span>
        <span>توقيت عمّان</span>
      </div>

      <!-- Sessions Container (No breaks displayed) -->
      <div class="m-sessions-container">
        
        <!-- Morning Session -->
        <div class="m-session-block">
          <div class="m-session-title">
            <span class="m-st-icon">🌅</span>
            <span>الفترة الصباحية</span>
            <span class="m-st-badge">10:00 ص – 12:00 م</span>
          </div>
          ${renderMobileSlotCards(morningSlots)}
        </div>

        <!-- Evening Session -->
        <div class="m-session-block">
          <div class="m-session-title">
            <span class="m-st-icon">🌇</span>
            <span>فترة الظهيرة والمساء</span>
            <span class="m-st-badge">12:00 م – 5:45 م</span>
          </div>
          ${renderMobileSlotCards(eveningSlots)}
        </div>

      </div>

      <!-- Clinic Quick Switcher Bottom -->
      <div class="m-consultant-switcher">
        <button type="button" class="m-nav-btn" onclick="switchMobileConsultant('${prevBooth.id}')">
          <span>⬅️</span>
          <span>السابق: ${prevBooth.name}</span>
        </button>
        <button type="button" class="m-nav-btn" onclick="switchMobileConsultant('${nextBooth.id}')">
          <span>التالي: ${nextBooth.name}</span>
          <span>➡️</span>
        </button>
      </div>

    </div>
  `;
}

function switchMobileConsultant(boothId) {
  activeMobileBoothId = boothId;
  renderMobileBooths();
}

// Master Render: updates both desktop and mobile
function renderAllBooths() {
  renderDesktopBooths();
  renderMobileBooths();
}

function buildTabs() {
  const t = document.getElementById("boothQuickTabs");
  if (!t) return;
  t.innerHTML = "";
  BOOTHS.forEach(b => {
    const p = document.createElement("button");
    p.className = "tab-pill";
    p.textContent = b.name;
    p.onclick = () => document.getElementById(`card-${b.id}`)?.scrollIntoView({behavior:'smooth',block:'start'});
    t.appendChild(p);
  });
}

// Booking flow
function openBooking(boothId, slotId) {
  const booth = BOOTHS.find(b => b.id === boothId);
  const slot = TIME_SLOTS.find(s => s.id === slotId);
  if (!booth || !slot) return;
  window._pending = { booth, slot };
  document.getElementById("summaryBoothName").textContent = booth.name;
  document.getElementById("summarySlotTime").textContent = `من ${slot.start} إلى ${slot.end} (${slot.period})`;
  document.getElementById("modalBoothTitle").textContent = booth.name;
  document.getElementById("inputVisitorName").value = "";
  document.getElementById("inputVisitorPhone").value = "";
  document.getElementById("bookingModal").classList.remove("hidden");
  document.getElementById("inputVisitorName").focus();
}

function closeBookingModal() {
  document.getElementById("bookingModal").classList.add("hidden");
  window._pending = null;
}

async function submitBooking(e) {
  e.preventDefault();
  if (!window._pending) return;
  const { booth, slot } = window._pending;
  const name = document.getElementById("inputVisitorName").value.trim();
  const rawPhone = document.getElementById("inputVisitorPhone").value.trim();
  const cleanPhone = rawPhone.replace(/\D/g, "");

  if (!name || name.length < 2) { alert("يرجى إدخال الاسم بشكل صحيح."); return; }
  if (!cleanPhone || cleanPhone.length < 8) { alert("يرجى إدخال رقم هاتف صحيح."); return; }

  const submitBtn = e.target.querySelector('button[type="submit"]');
  const origText = submitBtn ? submitBtn.textContent : "";

  if (isCloudMode()) {
    try {
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "جاري تأكيد الحجز..."; }
      const resp = await cloudPost({
        action: "book",
        boothId: booth.id,
        boothName: booth.name,
        slotId: slot.id,
        startTime: slot.start,
        endTime: slot.end,
        period: slot.period,
        visitorName: name,
        phone: rawPhone
      });
      if (!resp.ok) {
        if (resp.errorCode === "SLOT_TAKEN") {
          alert(`عذراً! تم حجز موعد (من ${slot.start} إلى ${slot.end}) لدى ${booth.name} للتو.`);
          closeBookingModal();
          await syncPublicSlots();
          return;
        }
        if (resp.errorCode === "TIME_CLASH") {
          alert(`⚠️ تعارض في المواعيد!\n\nلديك حجز بالفعل في نفس التوقيت (من ${slot.start} إلى ${slot.end}) لدى: ${resp.clashBoothName || "مستشار آخر"}.\n\nيرجى اختيار وقت مختلف لزيارة ${booth.name}.`);
          return;
        }
        alert("تعذر إتمام الحجز حالياً، يرجى المحاولة مرة أخرى.");
        return;
      }
      publicBookedSlots.push({ boothId: booth.id, slotId: slot.id });
      closeBookingModal();
      renderAllBooths();
      showSuccess(resp.booking);
      return;
    } catch (err) {
      console.error(err);
      alert("حدث خطأ في الاتصال بقاعدة البيانات، يرجى المحاولة مرة أخرى.");
      return;
    } finally {
      if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origText; }
    }
  }

  // Local fallback mode
  if (bookings.some(b => b.boothId === booth.id && b.slotId === slot.id)) {
    alert(`عذراً! تم حجز موعد (من ${slot.start} إلى ${slot.end}) لدى ${booth.name} للتو.`);
    closeBookingModal(); renderAllBooths(); return;
  }

  const clash = bookings.find(b => b.phone.replace(/\D/g,"") === cleanPhone && b.slotId === slot.id);
  if (clash) {
    const cb = BOOTHS.find(b => b.id === clash.boothId) || {name:"مستشار آخر"};
    alert(`⚠️ تعارض في المواعيد!\n\nلديك حجز بالفعل في نفس التوقيت (من ${slot.start} إلى ${slot.end}) لدى: ${cb.name}.\n\nيرجى اختيار وقت مختلف لزيارة ${booth.name}.`);
    return;
  }

  const now = new Date();
  const ammanFormatted = now.toLocaleString("ar-JO", {
    timeZone: "Asia/Amman",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: true
  });
  
  const pad = n => String(n).padStart(2, '0');
  const sqlDate = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;

  const slotRangeStr = `من ${slot.start} إلى ${slot.end}`;

  const bk = {
    id: "BK" + Date.now() + Math.floor(Math.random()*999),
    service: "موعد زيارة الاستشارات",
    boothId: booth.id,
    boothName: booth.name,
    slotId: slot.id,
    startTime: slot.start,
    endTime: slot.end,
    period: slot.period,
    slotRange: slotRangeStr,
    slotTime: `${slot.start}–${slot.end}`,
    visitorName: name,
    phone: rawPhone,
    date: EXHIBITION_DATE,
    registeredAt: ammanFormatted,
    registeredAtSql: sqlDate,
    timestamp: Date.now()
  };

  DB.add(bk);
  closeBookingModal();
  renderAllBooths();
  showSuccess(bk);
}

function showSuccess(bk) {
  document.getElementById("successDesc").textContent = `تم تأكيد موعد الاستشارة بنجاح مع ${bk.boothName}.`;
  document.getElementById("successTicket").innerHTML = `
    <div class="bs-row"><span>الاسم:</span><strong>${bk.visitorName}</strong></div>
    <div class="bs-row"><span>الهاتف:</span><strong dir="ltr">${bk.phone}</strong></div>
    <div class="bs-row"><span>المستشار:</span><strong class="text-brand">${bk.boothName}</strong></div>
    <div class="bs-row"><span>الموعد:</span><strong class="text-orange">${bk.slotRange} (${bk.period || ''})</strong></div>
    <div class="bs-row"><span>التاريخ:</span><strong>${bk.date} (توقيت عمّان)</strong></div>
    <div class="bs-row"><span>وقت تسجيل الحجز:</span><strong style="font-size:0.85rem;color:#7f8c8d;">${bk.registeredAt}</strong></div>`;
  document.getElementById("successModal").classList.remove("hidden");
}

function closeSuccessModal() { document.getElementById("successModal").classList.add("hidden"); }

// Services
function selectService(which) {
  const cp = document.getElementById("chipThePlatform");
  const cb = document.getElementById("chipBooth");
  const dSec = document.getElementById("desktopBoothsSection");
  const mSec = document.getElementById("mobileBoothsSection");
  const pv = document.getElementById("thePlatformView");
  const sn = document.querySelector(".sticky-nav");
  if (which === "the-platform") {
    cp.classList.add("active"); cb.classList.remove("active");
    if (dSec) dSec.classList.add("hidden");
    if (mSec) mSec.classList.add("hidden");
    pv.classList.remove("hidden");
    if (sn) sn.classList.add("hidden");
  } else {
    cp.classList.remove("active"); cb.classList.add("active");
    if (dSec) dSec.classList.remove("hidden");
    if (mSec) mSec.classList.remove("hidden");
    pv.classList.add("hidden");
    if (sn) sn.classList.remove("hidden");
  }
}

// Admin
function openAdminModal() {
  document.getElementById("adminLoginModal").classList.remove("hidden");
  document.getElementById("adminEmailInput").value = "";
  document.getElementById("adminPasswordInput").value = "";
  document.getElementById("adminEmailInput").focus();
}
function closeAdminLoginModal() { document.getElementById("adminLoginModal").classList.add("hidden"); }

async function handleAdminAuth(e) {
  e.preventDefault();
  const email = document.getElementById("adminEmailInput").value.trim().toLowerCase();
  const pass = document.getElementById("adminPasswordInput").value;
  if (sha256Hex(email) !== ADMIN_EMAIL_HASH || sha256Hex(pass) !== ADMIN_PASS_HASH) {
    alert("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
    return;
  }

  if (isCloudMode()) {
    const loginBtn = e.target.querySelector('button[type="submit"]');
    const orig = loginBtn ? loginBtn.textContent : "";
    try {
      if (loginBtn) { loginBtn.disabled = true; loginBtn.textContent = "جاري التحميل..."; }
      const resp = await cloudPost({ action: "admin_list", email, password: pass });
      if (!resp.ok) {
        alert("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
        return;
      }
      bookings = resp.bookings || [];
      adminSessionCreds = { email, password: pass };
    } catch (err) {
      console.error(err);
      alert("تعذر جلب البيانات من السحابة.");
      return;
    } finally {
      if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = orig; }
    }
  }

  isAdminAuthenticated = true;
  closeAdminLoginModal();
  document.getElementById("publicView").classList.add("hidden");
  document.getElementById("adminView").classList.remove("hidden");
  populateFilter();
  renderAdminTable();
}

function closeAdminView() {
  isAdminAuthenticated = false;
  adminSessionCreds = null;
  document.getElementById("adminView").classList.add("hidden");
  document.getElementById("publicView").classList.remove("hidden");
  if (isCloudMode()) syncPublicSlots();
  renderAllBooths();
}

function populateFilter() {
  const s = document.getElementById("adminBoothFilter");
  s.innerHTML = '<option value="all">جميع المستشارين</option>';
  BOOTHS.forEach(b => s.innerHTML += `<option value="${b.id}">${b.name}</option>`);
}

function renderAdminTable() {
  if (!isAdminAuthenticated) return;
  const tbody = document.getElementById("adminTableBody");
  const f = document.getElementById("adminBoothFilter").value;
  const q = document.getElementById("adminSearchInput").value.trim().toLowerCase();
  let list = [...bookings];
  if (f !== "all") list = list.filter(b => b.boothId === f);
  if (q) list = list.filter(b => (b.visitorName||"").toLowerCase().includes(q) || (b.phone||"").includes(q) || (b.boothName||"").toLowerCase().includes(q));

  list.sort((a,b) => {
    const ba = BOOTHS.findIndex(x=>x.id===a.boothId), bb = BOOTHS.findIndex(x=>x.id===b.boothId);
    if (ba !== bb) return ba - bb;
    return TIME_SLOTS.findIndex(x=>x.id===a.slotId) - TIME_SLOTS.findIndex(x=>x.id===b.slotId);
  });

  document.getElementById("adminBookingsCount").textContent = `${list.length} حجز`;
  tbody.innerHTML = "";
  if (!list.length) { tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:24px;color:#7f8c8d;">لا توجد حجوزات مسجلة حتى الآن</td></tr>'; return; }
  
  list.forEach((b,i) => {
    const sFrom = b.startTime || (b.slotTime ? b.slotTime.split('–')[0].trim() : '');
    const sTo = b.endTime || (b.slotTime ? b.slotTime.split('–')[1].trim() : '');
    const sRange = b.slotRange || `من ${sFrom} إلى ${sTo}`;
    const regTime = b.registeredAt || b.createdAt || '-';
    const clinicTxt = b.boothName;

    tbody.innerHTML += `<tr>
      <td>${i+1}</td>
      <td><strong>${clinicTxt}</strong></td>
      <td>
        <div class="time-range-cell">
          <span class="range-badge">${sRange}</span>
          ${b.period ? `<span class="period-sub">(${b.period})</span>` : ''}
        </div>
      </td>
      <td><strong>${b.visitorName}</strong></td>
      <td dir="ltr" class="phone-cell">${b.phone}</td>
      <td>
        <div class="reg-time-cell">
          <span class="reg-time-badge">${regTime}</span>
        </div>
      </td>
      <td><button class="tp-btn tp-btn-danger btn-sm" onclick="adminDel('${b.id}')">إلغاء</button></td>
    </tr>`;
  });
}

async function adminDel(id) {
  if (!isAdminAuthenticated) return;
  const b = bookings.find(x=>x.id===id);
  if (!b || !confirm(`إلغاء حجز ${b.visitorName} (${b.boothName} - ${b.slotRange || b.slotTime})؟`)) return;
  if (isCloudMode() && adminSessionCreds) {
    try {
      const resp = await cloudPost({ action: "admin_delete", id, ...adminSessionCreds });
      if (!resp.ok) { alert("تعذر إلغاء الحجز."); return; }
      bookings = bookings.filter(x => x.id !== id);
      publicBookedSlots = publicBookedSlots.filter(x => !(x.boothId === b.boothId && x.slotId === b.slotId));
      renderAdminTable();
    } catch { alert("تعذر الاتصال بالخادم."); }
    return;
  }
  DB.remove(id);
  renderAdminTable();
}

async function confirmResetAll() {
  if (!isAdminAuthenticated) return;
  if (!confirm("هل أنت متأكد من تفريغ جميع الحجوزات بالكامل؟ لا يمكن التراجع عن هذه الخطوة.")) return;
  if (isCloudMode() && adminSessionCreds) {
    try {
      const resp = await cloudPost({ action: "admin_reset", ...adminSessionCreds });
      if (!resp.ok) { alert("تعذر تفريغ الحجوزات."); return; }
      bookings = [];
      publicBookedSlots = [];
      renderAdminTable();
    } catch { alert("تعذر الاتصال بالخادم."); }
    return;
  }
  DB.reset();
  renderAdminTable();
}

// Export as Organized Styled Excel Workbook (.xlsx)
async function exportDataToExcel() {
  if (!isAdminAuthenticated) return;
  if (!bookings.length) { alert("لا توجد حجوزات لتصديرها حالياً."); return; }

  // Sort copy by Consultant then Slot order
  const sorted = [...bookings].sort((a, b) => {
    const ba = BOOTHS.findIndex(x => x.id === a.boothId);
    const bb = BOOTHS.findIndex(x => x.id === b.boothId);
    if (ba !== bb) return ba - bb;
    return TIME_SLOTS.findIndex(x => x.id === a.slotId) - TIME_SLOTS.findIndex(x => x.id === b.slotId);
  });

  const exportTime = new Date().toLocaleString("ar-JO", { timeZone: "Asia/Amman" });
  const dateSlug = new Date().toISOString().slice(0, 10);

  if (typeof window.ExcelJS === "undefined") {
    exportStyledExcelFallback(sorted, exportTime, dateSlug);
    return;
  }

  try {
    const wb = new window.ExcelJS.Workbook();
    wb.creator = "The Platform – المنصة";
    wb.created = new Date();

    const thinBorder = {
      top: { style: "thin", color: { argb: "FFD1D9E0" } },
      left: { style: "thin", color: { argb: "FFD1D9E0" } },
      bottom: { style: "thin", color: { argb: "FFD1D9E0" } },
      right: { style: "thin", color: { argb: "FFD1D9E0" } }
    };

    const styleTitleBanner = (ws, lastColLetter, titleText, subText) => {
      ws.mergeCells(`A1:${lastColLetter}1`);
      const tCell = ws.getCell("A1");
      tCell.value = titleText;
      tCell.font = { name: "Cairo", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      tCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2C3E50" } };
      tCell.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(1).height = 34;

      ws.mergeCells(`A2:${lastColLetter}2`);
      const sCell = ws.getCell("A2");
      sCell.value = subText;
      sCell.font = { name: "Cairo", size: 10, bold: true, color: { argb: "FF1B4F72" } };
      sCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEBF5FB" } };
      sCell.alignment = { horizontal: "center", vertical: "middle" };
      ws.getRow(2).height = 22;
    };

    // =========================================================
    // Sheet 1: الجدول الشامل (مصفوفة الأوقات والمستشارين)
    // =========================================================
    const wsMatrix = wb.addWorksheet("الجدول الشامل", {
      views: [{ rightToLeft: true, state: "frozen", ySplit: 3 }]
    });

    styleTitleBanner(
      wsMatrix, "F",
      "The Platform – المنصة | الجدول الشامل لمواعيد الاستشارات (12/12/2026)",
      `توقيت عمّان • تاريخ التصدير: ${exportTime} • إجمالي الحجوزات: ${sorted.length}`
    );

    const matrixHeaders = ["الوقت", ...BOOTHS.map(b => b.name)];
    const mHeaderRow = wsMatrix.addRow(matrixHeaders);
    mHeaderRow.height = 28;
    mHeaderRow.eachCell((cell) => {
      cell.font = { name: "Cairo", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2980B9" } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = thinBorder;
    });

    const bookingLookup = {};
    sorted.forEach(b => { bookingLookup[`${b.boothId}_${b.slotId}`] = b; });

    TIME_SLOTS.forEach((slot, idx) => {
      const timeLabel = `${slot.start} – ${slot.end} (${slot.period})`;
      const rowValues = [timeLabel];
      BOOTHS.forEach(b => {
        const hit = bookingLookup[`${b.id}_${slot.id}`];
        rowValues.push(hit ? `${hit.visitorName}\n${hit.phone}` : "—");
      });
      const r = wsMatrix.addRow(rowValues);
      r.height = 34;

      r.eachCell((cell, colNum) => {
        cell.border = thinBorder;
        if (colNum === 1) {
          cell.font = { name: "Cairo", size: 10, bold: true, color: { argb: "FF1E293B" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          cell.alignment = { horizontal: "center", vertical: "middle" };
        } else {
          const booth = BOOTHS[colNum - 2];
          const hit = bookingLookup[`${booth.id}_${slot.id}`];
          if (hit) {
            cell.font = { name: "Cairo", size: 10, bold: true, color: { argb: "FF0E6251" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8F8F5" } };
            cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
          } else {
            cell.font = { name: "Cairo", size: 10, color: { argb: "FF94A3B8" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: idx % 2 === 0 ? "FFFFFFFF" : "FFFAFBFC" } };
            cell.alignment = { horizontal: "center", vertical: "middle" };
          }
        }
      });
    });

    const totalRowValues = ["الإجمالي", ...BOOTHS.map(b => sorted.filter(x => x.boothId === b.id).length)];
    const mTotalRow = wsMatrix.addRow(totalRowValues);
    mTotalRow.height = 26;
    mTotalRow.eachCell((cell) => {
      cell.font = { name: "Cairo", size: 11, bold: true, color: { argb: "FF2C3E50" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF5E7" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = thinBorder;
    });

    wsMatrix.columns = [
      { width: 24 },
      { width: 24 },
      { width: 24 },
      { width: 24 },
      { width: 24 },
      { width: 24 }
    ];

    // =========================================================
    // Sheet 2: سجل الحجوزات التفصيلي
    // =========================================================
    const wsList = wb.addWorksheet("سجل الحجوزات التفصيلي", {
      views: [{ rightToLeft: true, state: "frozen", ySplit: 3 }]
    });

    styleTitleBanner(
      wsList, "I",
      "The Platform – المنصة | السجل التفصيلي لحجوزات الاستشارات",
      `تاريخ الحدث: 12/12/2026 • تاريخ التصدير: ${exportTime} • العدد: ${sorted.length}`
    );

    const listHeaders = ["#", "المستشار", "الموعد (من - إلى)", "الفترة", "اسم الزائر", "رقم الهاتف", "تاريخ الحدث", "توقيت التسجيل الفعلي", "رقم الحجز"];
    const lHeaderRow = wsList.addRow(listHeaders);
    lHeaderRow.height = 28;
    lHeaderRow.eachCell((cell) => {
      cell.font = { name: "Cairo", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2980B9" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = thinBorder;
    });

    wsList.autoFilter = "A3:I3";

    sorted.forEach((b, i) => {
      const sFrom = b.startTime || (b.slotTime ? b.slotTime.split("–")[0].trim() : "");
      const sTo = b.endTime || (b.slotTime ? b.slotTime.split("–")[1].trim() : "");
      const sRange = b.slotRange || `من ${sFrom} إلى ${sTo}`;
      const row = wsList.addRow([
        i + 1,
        b.boothName,
        sRange,
        b.period || "-",
        b.visitorName,
        String(b.phone || ""),
        b.date || EXHIBITION_DATE,
        b.registeredAt || b.createdAt || "-",
        b.id
      ]);
      row.height = 24;
      const rowFill = i % 2 === 0 ? "FFFFFFFF" : "FFF8FAFC";
      row.eachCell((cell, colNum) => {
        cell.font = { name: "Cairo", size: 10, bold: (colNum === 2 || colNum === 5), color: { argb: "FF1E293B" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: rowFill } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = thinBorder;
        if (colNum === 6) {
          cell.numFmt = "@";
        }
      });
    });

    wsList.columns = [
      { width: 7 },
      { width: 22 },
      { width: 22 },
      { width: 12 },
      { width: 24 },
      { width: 18 },
      { width: 14 },
      { width: 26 },
      { width: 24 }
    ];

    // =========================================================
    // Sheet 3: ملخص الإحصائيات
    // =========================================================
    const wsStats = wb.addWorksheet("ملخص الإحصائيات", {
      views: [{ rightToLeft: true }]
    });

    styleTitleBanner(
      wsStats, "E",
      "The Platform – المنصة | إحصائيات الحجز للمستشارين",
      `إجمالي المواعيد المتاحة لكل مستشار: ${TOTAL_BOOKABLE} موعداً`
    );

    const sHeaderRow = wsStats.addRow(["#", "المستشار", "المحجوز", "المتاح", "نسبة الإشغال"]);
    sHeaderRow.height = 28;
    sHeaderRow.eachCell((cell) => {
      cell.font = { name: "Cairo", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF2C3E50" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = thinBorder;
    });

    BOOTHS.forEach((b, idx) => {
      const bookedCount = sorted.filter(x => x.boothId === b.id).length;
      const availCount = TOTAL_BOOKABLE - bookedCount;
      const pct = Math.round((bookedCount / TOTAL_BOOKABLE) * 100) + "%";
      const r = wsStats.addRow([idx + 1, b.name, bookedCount, availCount, pct]);
      r.height = 24;
      r.eachCell((cell) => {
        cell.font = { name: "Cairo", size: 10, bold: true, color: { argb: "FF1E293B" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: idx % 2 === 0 ? "FFFFFFFF" : "FFF8FAFC" } };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = thinBorder;
      });
    });

    const totalAll = BOOTHS.length * TOTAL_BOOKABLE;
    const grandRow = wsStats.addRow([
      "",
      "المجموع الكلي",
      sorted.length,
      totalAll - sorted.length,
      Math.round((sorted.length / totalAll) * 100) + "%"
    ]);
    grandRow.height = 26;
    grandRow.eachCell((cell) => {
      cell.font = { name: "Cairo", size: 11, bold: true, color: { argb: "FF1B4F72" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEBF5FB" } };
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = thinBorder;
    });

    wsStats.columns = [
      { width: 8 },
      { width: 24 },
      { width: 14 },
      { width: 14 },
      { width: 16 }
    ];

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `حجوزات_الاستشارات_2026_${dateSlug}.xlsx`;
    link.click();
  } catch (err) {
    console.error("ExcelJS export failed, using fallback:", err);
    exportStyledExcelFallback(sorted, exportTime, dateSlug);
  }
}

function exportStyledExcelFallback(sorted, exportTime, dateSlug) {
  const esc = s => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  let html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" dir="rtl"><head><meta charset="UTF-8"><style>table{border-collapse:collapse;font-family:Arial,sans-serif}th{background:#2980b9;color:#fff;font-weight:bold;padding:8px;border:1px solid #cbd5e1}td{padding:7px;border:1px solid #cbd5e1;text-align:center}</style></head><body>`;
  html += `<h3>سجل حجوزات الاستشارات — 12/12/2026 (${esc(exportTime)})</h3><table><tr><th>#</th><th>المستشار</th><th>الموعد</th><th>الفترة</th><th>اسم الزائر</th><th>رقم الهاتف</th><th>توقيت التسجيل</th></tr>`;
  sorted.forEach((b, i) => {
    const sRange = b.slotRange || b.slotTime;
    html += `<tr><td>${i + 1}</td><td>${esc(b.boothName)}</td><td>${esc(sRange)}</td><td>${esc(b.period)}</td><td>${esc(b.visitorName)}</td><td style="mso-number-format:'\\@'">${esc(b.phone)}</td><td>${esc(b.registeredAt || "-")}</td></tr>`;
  });
  html += `</table></body></html>`;
  const blob = new Blob(["\uFEFF" + html], { type: "application/vnd.ms-excel;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `حجوزات_الاستشارات_2026_${dateSlug}.xls`;
  a.click();
}

// Export as Real SQL Dump
function exportDataToSQL() {
  if (!isAdminAuthenticated) return;
  if (!bookings.length) { alert("لا توجد حجوزات لتصديرها."); return; }
  let sql = "-- ============================================================\n";
  sql += `-- The Platform - تفريغ بيانات حجوزات الاستشارات (SQL Database Dump)\n`;
  sql += `-- تاريخ وتوقيت التصدير: ${new Date().toLocaleString("ar-JO", {timeZone:"Asia/Amman"})}\n`;
  sql += "-- ============================================================\n\n";
  sql += "USE `exhibition_db`;\n\n";
  sql += "INSERT INTO `consultation_bookings` \n";
  sql += "(`id`, `service_name`, `booth_id`, `booth_name`, `slot_id`, `start_time`, `end_time`, `slot_range`, `appointment_date`, `visitor_name`, `visitor_phone`, `registered_at`, `registered_at_formatted`, `status`, `created_timestamp`) VALUES\n";

  const rows = bookings.map(b => {
    const esc = s => (s || '').replace(/'/g, "''");
    const sFrom = esc(b.startTime || (b.slotTime ? b.slotTime.split('–')[0].trim() : ''));
    const sTo = esc(b.endTime || (b.slotTime ? b.slotTime.split('–')[1].trim() : ''));
    const sRange = esc(b.slotRange || `من ${sFrom} إلى ${sTo}`);
    const regSql = esc(b.registeredAtSql || new Date().toISOString().slice(0, 19).replace('T', ' '));
    const regFmt = esc(b.registeredAt || b.createdAt || '');
    const ts = b.timestamp || Date.now();
    const clinicName = esc(b.boothName);
    return `('${esc(b.id)}', 'موعد زيارة الاستشارات', '${esc(b.boothId)}', '${clinicName}', '${esc(b.slotId)}', '${sFrom}', '${sTo}', '${sRange}', '2026-12-12', '${esc(b.visitorName)}', '${esc(b.phone)}', '${regSql}', '${regFmt}', 'confirmed', ${ts})`;
  });

  sql += rows.join(",\n") + ";\n";

  const blob = new Blob([sql], { type: "application/sql;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `consultations_sql_backup_${Date.now()}.sql`;
  a.click();
}

// Export as CSV
function exportDataToCSV() {
  if (!isAdminAuthenticated) return;
  if (!bookings.length) { alert("لا توجد حجوزات."); return; }
  let csv = "\uFEFF" + "رقم الحجز,المستشار,الموعد (من - إلى),اسم الزائر,رقم الهاتف,التاريخ,توقيت التسجيل الفعلي\n";
  bookings.forEach(b => {
    const sRange = b.slotRange || b.slotTime;
    const regTime = b.registeredAt || b.createdAt || '';
    const clinicName = b.boothName;
    csv += `"${b.id}","${clinicName}","${sRange}","${b.visitorName}","${b.phone}","${b.date}","${regTime}"\n`;
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], {type:"text/csv;charset=utf-8;"}));
  a.download = `حجوزات_الاستشارات_2026_${Date.now()}.csv`;
  a.click();
}

// Triple-click / Triple-tap on "بوابة" to access admin
(function setupGateTrigger() {
  let clicks = 0, timer = null;
  window.addEventListener("DOMContentLoaded", () => {
    const el = document.getElementById("gateTrigger");
    if (!el) return;
    const handleTrigger = (e) => {
      clicks++;
      if (timer) clearTimeout(timer);
      if (clicks >= 3) {
        clicks = 0;
        openAdminModal();
      } else {
        timer = setTimeout(() => clicks = 0, 600);
      }
    };
    el.addEventListener("click", handleTrigger);
    el.addEventListener("touchend", handleTrigger);
  });
})();

// Init
window.addEventListener("DOMContentLoaded", () => {
  DB.load();
  renderAllBooths();
  if (isCloudMode()) {
    syncPublicSlots();
    setInterval(() => {
      if (!isAdminAuthenticated) syncPublicSlots();
    }, 15000);
  }
});
