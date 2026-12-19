// Book My Function website (customer side). Uses the same Firebase data as the Android app.
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, RecaptchaVerifier, signInWithPhoneNumber, onAuthStateChanged, signOut,
  signInWithEmailAndPassword, EmailAuthProvider, linkWithCredential, updatePassword, updateProfile, deleteUser }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getFirestore, collection, onSnapshot, query, where, writeBatch, doc, getDocs }
  from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";
import { firebaseConfig, WHATSAPP, PHONES, FACEBOOK, INSTAGRAM } from "./config.js";

const BASE_COUNT = 17;
const SERVICES = [
  ["Tent", "Tents, stage, chairs and lighting"], ["Catering", "Food and service for your guests"],
  ["DJ & Music", "DJ, sound system and band"], ["Decoration", "Flowers, themes and stage decoration"],
  ["Photography", "Photos and video"], ["Venue", "Banquet halls and marriage gardens"],
  ["Jewellery", "Gold, silver and one gram gold ornaments"], ["Designer Dresses", "Outfits for bride, groom and family"],
  ["Makeup & Salon", "Get ready for your function"], ["Mehndi", "Mehndi artists"],
  ["Wedding Car", "Cars for your function"], ["Transportation", "Bus, tempo and other vehicles"],
  ["Invitation Cards", "Printed and digital invitations"], ["Sweets", "Sweets for your function"],
  ["Return Gifts", "Gifts for your guests"], ["Event Planner", "Planning and coordination"],
  ["Cake & Bakery", "Cakes and bakery items"]
];
const ICONS = ["⛺", "🍽️", "🎧", "💐", "📷", "🏛️", "💍", "👗", "💄", "🌿", "🚗", "🚌", "💌", "🍬", "🎁", "📋", "🎂"];
const VENUE = SERVICES.findIndex(s => s[0] === "Venue");
const TRANSPORT = SERVICES.findIndex(s => s[0] === "Transportation");
const OCCASIONS = [["Marriage", "💍"], ["Engagement", "💞"], ["Birthday", "🎂"], ["Anniversary", "🥂"], ["Other function", "✨"]];

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } }
};

const S = { user: null, vendors: [], reviews: [], slots: [], subs: [], catalog: [], bookings: [], settings: [], err: "" };
// owner-managed settings (App settings in the admin panel) override config.js
const cfg = (k, d) => { const s = S.settings.find(x => x.id === "app"); const v = s && s[k]; return v === undefined || v === "" || v === null ? d : v; };
const waNumber = () => String(cfg("whatsapp", WHATSAPP)).replace(/[^0-9]/g, "");
const phoneList = () => [cfg("phone1", PHONES[0]), cfg("phone2", PHONES[1])].filter((p, i, l) => p && l.indexOf(p) === i);
let unsubs = [];
let auth, db;
let holdRoute = false;
const configured = !String(firebaseConfig.apiKey).includes("PASTE");

// ---------- helpers ----------
const vName = v => String(v.pubInfo || "").split("\n")[0] || "Vendor";
const vFrom = v => { const l = String(v.pubInfo || "").split("\n").find(x => x.startsWith("From Rs")); return l ? "Starting " + l.slice(5) : ""; };
const vendorsOf = i => S.vendors.filter(v => Number(v.service) === i);
function rating(v) {
  const r = S.reviews.filter(x => x.vendorId === v.id);
  return { n: r.length, avg: r.length ? r.reduce((a, x) => a + (Number(x.stars) || 0), 0) / r.length : 0 };
}
function stars(v) { const r = rating(v); return r.n ? `★ ${r.avg.toFixed(1)} (${r.n})` : "New"; }
function score(v) { const r = rating(v); return (v.verified ? 100 : 0) + r.avg * 10 + Math.min(r.n, 20); }
const sortedVendors = list => [...list].sort((a, b) => score(b) - score(a));
const slotInfo = (vid, key, slot) => S.slots.find(s => s.vendorId === vid && s.date === key && s.slot === slot);
const slotTaken = (vid, key, slot) => !!slotInfo(vid, key, slot);
function dateKey(text) { const p = String(text).trim().split("/"); if (p.length !== 3) return ""; return p[2].padStart(4, "0") + p[1].padStart(2, "0") + p[0].padStart(2, "0"); }
const cartIds = () => new Set(store.get("bmf_cart", []));
const saveCart = set => store.set("bmf_cart", [...set]);
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => t.hidden = true, 3500); }
const money = p => p ? ` (Rs ${esc(p)})` : "";

// ---------- start ----------
if (!configured) {
  $("#view").innerHTML = `<div class="card"><h2>Setup needed</h2><p>Open <b>config.js</b> and paste your Firebase web app settings, then reload this page.</p></div>`;
} else {
  const app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  auth.languageCode = "en";
  db = getFirestore(app);
  onAuthStateChanged(auth, user => {
    S.user = user && user.phoneNumber ? user : null;
    stopData();
    if (S.user) startData();
    $("#top").hidden = !S.user;
    if (S.user && S.user.displayName) store.set("bmf_name", S.user.displayName);
    if (!holdRoute) route();
  });
  window.addEventListener("hashchange", () => { window.scrollTo(0, 0); route(); });
}

function stopData() { unsubs.forEach(u => u()); unsubs = []; S.vendors = []; S.reviews = []; S.slots = []; S.subs = []; S.catalog = []; S.bookings = []; S.settings = []; S.err = ""; }
function startData() {
  const watch = (q, key) => unsubs.push(onSnapshot(q, snap => {
    S[key] = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    S.err = ""; setBanner(); softRender();
  }, e => { S.err = "Could not load some data (" + (e.code || "error") + "). Please log in again or contact us."; setBanner(); }));
  watch(collection(db, "vendors"), "vendors");
  watch(collection(db, "reviews"), "reviews");
  watch(collection(db, "venueSlots"), "slots");
  watch(collection(db, "subsections"), "subs");
  watch(collection(db, "catalog"), "catalog");
  watch(collection(db, "settings"), "settings");
  unsubs.push(onSnapshot(collection(db, "services"), snap => {
    SERVICES.length = BASE_COUNT; ICONS.length = BASE_COUNT;
    snap.docs.map(d => d.data()).filter(o => o.index >= BASE_COUNT).sort((a, b) => a.index - b.index).forEach(o => {
      SERVICES[o.index] = [o.name, o.description || ""]; ICONS[o.index] = o.icon || "⭐";
    });
    softRender();
  }, () => {}));
  watch(query(collection(db, "bookings"), where("phoneFull", "==", S.user.phoneNumber)), "bookings");
}
function setBanner() { const b = $("#banner"); b.hidden = !S.err; b.textContent = S.err; }
function softRender() {
  const a = document.activeElement;
  if (a && ["INPUT", "SELECT", "TEXTAREA"].includes(a.tagName)) return; // do not disturb typing
  const r = (location.hash.slice(2).split("/")[0] || "home");
  if (r === "book") return;
  route();
}

// ---------- router ----------
function route() {
  const view = $("#view");
  if (!configured) return;
  if (!S.user) { viewLogin(view); return; }
  const [name, arg] = (location.hash.slice(2).split("?")[0] || "home").split("/");
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.r === name));
  const pages = { home: viewHome, service: viewService, venue: viewVenue, book: viewBook, bookings: viewBookings, contact: viewProfile, profile: viewProfile };
  (pages[name] || viewHome)(view, arg, params);
}

// ---------- login ----------
let confirmation = null;
let verifier = null;
const emailFor = phone => phone + "@customers.bookmyfunction.app";
const authError = e => ({
  "auth/too-many-requests": "Too many tries. Please wait and try again.",
  "auth/requires-recent-login": "For safety, please log out, log in again and then retry.",
  "auth/invalid-credential": "Wrong mobile number or password.",
  "auth/invalid-login-credentials": "Wrong mobile number or password.",
  "auth/user-not-found": "Wrong mobile number or password.",
  "auth/wrong-password": "Wrong mobile number or password.",
  "auth/network-request-failed": "No internet. Please check and retry."
}[e && e.code] || "Something went wrong (" + ((e && e.code) || "error") + ").");

async function savePassword(user, pw, name) {
  const phone = String(user.phoneNumber || "").replace("+91", "");
  const has = user.providerData.some(p => p.providerId === "password");
  if (has) await updatePassword(user, pw);
  else await linkWithCredential(user, EmailAuthProvider.credential(emailFor(phone), pw));
  if (name) { try { await updateProfile(user, { displayName: name }); } catch (e) { /* ignore */ } store.set("bmf_name", name); }
}

function viewLogin(view, mode) {
  mode = mode || window.__loginMode || "choose";
  window.__loginMode = mode;
  const head = `<img src="assets/logo.png" alt="Book My Function"><h1>${mode === "signup" ? "Create your account" : mode === "reset" ? "Reset password" : mode === "choose" ? "Welcome" : mode === "otp" ? "Log in with OTP" : "Welcome back"}</h1>`;
  if (mode === "choose") {
    view.innerHTML = `<div class="login">${head}<p class="small">${esc(cfg("tagline", "Shaadi se party tak, sab ek jagah"))}</p>
      <div class="card"><button class="btn" id="goLogin">Log in</button>
      <button class="btn line" id="goSignup">Sign up - I am new</button></div>
      <p class="small">Vendors and staff: please use the Book My Function app.</p></div>`;
    $("#goLogin").onclick = () => viewLogin(view, "login");
    $("#goSignup").onclick = () => viewLogin(view, "signup");
    return;
  }
  const needName = mode === "signup" || mode === "otp";
  const needPw = mode === "signup" || mode === "reset";
  view.innerHTML = `<div class="login">${head}
    <div class="card" style="text-align:left">
      <div id="step1">
        ${needName ? `<label>Your name</label><input id="lname" placeholder="Your name" autocomplete="name" value="${esc(store.get("bmf_name", ""))}">` : ""}
        <label>Mobile number</label><input id="lphone" type="tel" inputmode="numeric" maxlength="10" placeholder="10 digit mobile number" autocomplete="tel-national">
        ${mode === "login" ? `<label>Password</label><input id="lpw" type="password" placeholder="Password" autocomplete="current-password">` : ""}
        ${needPw ? `<label>${mode === "reset" ? "New password" : "Create a password"} (6 or more characters)</label><input id="lpw" type="password" autocomplete="new-password">
        <label>Type the password again</label><input id="lpw2" type="password" autocomplete="new-password">` : ""}
        <button class="btn" id="send">${mode === "login" ? "Log in" : "Send OTP"}</button>
      </div>
      <div id="step2" hidden>
        <label>Enter the OTP we sent by SMS</label><input id="lcode" inputmode="numeric" maxlength="6" placeholder="6 digit code">
        <button class="btn" id="verify">${mode === "reset" ? "Save new password" : mode === "signup" ? "Create my account" : "Log in"}</button>
        <button class="btn line" id="back">Change number</button>
      </div>
      <p id="lnote" class="small"></p>
    </div>
    ${mode === "login" ? `<button class="btn line" id="forgot">Forgot password?</button><button class="btn line" id="viaOtp">Log in with an OTP instead</button>` : ""}
    <button class="btn line" id="swap">${mode === "signup" ? "I already have an account - Log in" : mode === "login" ? "New here? Sign up" : "Back to Log in"}</button>
    <button class="btn line" id="toChoose">Back</button>
  </div>`;
  const note = $("#lnote");
  const val = id => ($("#" + id) ? $("#" + id).value.trim() : "");
  $("#toChoose").onclick = () => viewLogin(view, "choose");
  $("#swap").onclick = () => viewLogin(view, mode === "login" ? "signup" : "login");
  if ($("#forgot")) $("#forgot").onclick = () => viewLogin(view, "reset");
  if ($("#viaOtp")) $("#viaOtp").onclick = () => viewLogin(view, "otp");
  $("#send").onclick = async () => {
    const name = val("lname"), phone = val("lphone");
    if (needName && name.length < 2) { note.textContent = "Please enter your name."; return; }
    if (!/^[6-9][0-9]{9}$/.test(phone)) { note.textContent = "Enter a valid 10 digit mobile number."; return; }
    if (mode === "login") {
      if (!val("lpw")) { note.textContent = "Enter your password."; return; }
      $("#send").disabled = true; note.textContent = "Checking...";
      try { await signInWithEmailAndPassword(auth, emailFor(phone), val("lpw")); location.hash = "#/home"; }
      catch (e) { note.textContent = authError(e) + " If you never set a password, tap Forgot password."; $("#send").disabled = false; }
      return;
    }
    if (needPw) {
      if (val("lpw").length < 6) { note.textContent = "Password needs at least 6 characters."; return; }
      if (val("lpw") !== val("lpw2")) { note.textContent = "The two passwords do not match."; return; }
    }
    if (name) store.set("bmf_name", name);
    $("#send").disabled = true; note.textContent = "Sending...";
    try {
      if (!verifier) verifier = new RecaptchaVerifier(auth, "recaptcha", { size: "invisible" });
      confirmation = await signInWithPhoneNumber(auth, "+91" + phone, verifier);
      $("#step1").hidden = true; $("#step2").hidden = false; note.textContent = "OTP sent to +91 " + phone;
    } catch (e) {
      note.textContent = e.code === "auth/too-many-requests" ? authError(e) : "Could not send the OTP (" + (e.code || "error") + ").";
      try { verifier && verifier.clear(); } catch (x) { /* ignore */ }
      verifier = null;
    }
    $("#send").disabled = false;
  };
  $("#verify").onclick = async () => {
    const code = val("lcode");
    if (!/^[0-9]{6}$/.test(code)) { note.textContent = "Enter the 6 digit code."; return; }
    $("#verify").disabled = true; note.textContent = "Checking...";
    holdRoute = needPw;
    try {
      const res = await confirmation.confirm(code);
      if (needPw) {
        try { await savePassword(res.user, val("lpw"), val("lname")); toast(mode === "reset" ? "Password changed" : "Account created"); }
        catch (e) { toast("Logged in, but the password was not saved. Try again from Profile."); }
        holdRoute = false;
      }
      location.hash = "#/home"; route();
    } catch (e) { holdRoute = false; note.textContent = "Wrong code. Please try again."; $("#verify").disabled = false; }
  };
  $("#back").onclick = () => { $("#step1").hidden = false; $("#step2").hidden = true; note.textContent = ""; };
}

// ---------- home ----------
function viewHome(view) {
  const name = store.get("bmf_name", "");
  const top = S.vendors.map(v => ({ v, i: Number(v.service) })).filter(x => x.i >= 0 && x.i < SERVICES.length)
    .sort((a, b) => score(b.v) - score(a.v)).slice(0, 10);
  view.innerHTML = `
    <h1>Namaste${name ? ", " + esc(name) : ""}</h1>
    <div class="search"><input id="q" placeholder="🔍 Search services or vendors" autocomplete="off"></div>
    <div id="results"></div>
    <div class="banner"><h2>Book My Function</h2><p>${esc(cfg("tagline", "Shaadi se party tak, sab ek jagah"))}</p>
      <a class="btn gold" href="#/book">Plan my function</a></div>
    ${cfg("notice", "") ? `<div class="card">📢 ${esc(cfg("notice", ""))}</div>` : ""}
    <h2>Top categories</h2>
    <div class="hscroll">${SERVICES.map((s, i) => !s ? "" : `<a class="circle" href="#/service/${i}"><b>${ICONS[i]}</b>${esc(s[0])}</a>`).join("")}</div>
    <h2>What are you celebrating?</h2>
    <div class="hscroll">${OCCASIONS.map(o => `<a class="occ" href="#/book?type=${encodeURIComponent(o[0])}"><b>${o[1]}</b>${o[0]}</a>`).join("")}</div>
    ${top.length ? `<h2>Top vendors</h2><div class="hscroll">${top.map(x => `
      <a class="vcard" href="#/service/${x.i}"><div class="ic">${ICONS[x.i]}</div><strong>${esc(vName(x.v))}</strong>
      <div class="small">${esc(SERVICES[x.i][0])}</div><div class="stars">${stars(x.v)}</div>
      <div class="small">${esc(vFrom(x.v))}</div>${x.v.verified ? '<div class="verified">✔ Verified</div>' : ""}</a>`).join("")}</div>` : ""}
    <h2>Quick tools</h2>
    <a class="btn line" href="#/venue">📅 Check venue availability</a>
    <h2>All services</h2>
    <div class="grid">${SERVICES.map((s, i) => !s ? "" : `<a class="tile" href="#/service/${i}"><b>${ICONS[i]}</b>${esc(s[0])}<span>${vendorsOf(i).length ? vendorsOf(i).length + " vendor(s)" : ""}</span></a>`).join("")}</div>`;
  $("#q").oninput = e => {
    const q = e.target.value.trim().toLowerCase(); const out = $("#results");
    if (!q) { out.innerHTML = ""; return; }
    const hits = [];
    SERVICES.forEach((s, i) => {
      if (s[0].toLowerCase().includes(q)) hits.push(`<a class="btn line" href="#/service/${i}">${ICONS[i]} ${esc(s[0])}</a>`);
    });
    S.vendors.forEach(v => {
      const i = Number(v.service);
      if (vName(v).toLowerCase().includes(q) && SERVICES[i]) hits.push(`<a class="btn line" href="#/service/${i}">${esc(vName(v))} (${esc(SERVICES[i][0])})</a>`);
    });
    out.innerHTML = hits.length ? `<div class="card">${hits.slice(0, 10).join("")}</div>` : `<div class="card small">Nothing found</div>`;
  };
}

// ---------- service page with menu ----------
function menuHtml(i, cart) {
  const items = S.catalog.filter(c => Number(c.service) === i);
  const subs = S.subs.filter(s => Number(s.service) === i);
  const row = it => `<label class="row indent"><input type="checkbox" class="pick" value="${esc(it.id)}" ${cart.has(it.id) ? "checked" : ""}>
    <span>${esc(it.name)}${it.price ? " - Rs " + esc(it.price) : ""}${it.description ? `<br><span class="small">${esc(it.description)}</span>` : ""}</span></label>`;
  let html = "";
  const direct = items.filter(c => !c.subId);
  if (direct.length) html += direct.map(row).join("");
  subs.forEach(s => {
    const mine = items.filter(c => c.subId === s.id);
    if (mine.length) html += `<div class="menuhead">${esc(s.name)}</div>` + mine.map(row).join("");
  });
  return html;
}
function viewService(view, arg) {
  const i = Number(arg);
  if (!SERVICES[i]) { location.hash = "#/home"; return; }
  const cart = cartIds();
  const all = sortedVendors(vendorsOf(i));
  const forSel = store.get("bmf_for", "All");
  const gendered = all.some(v => v.forWhom === "Female" || v.forWhom === "Male");
  const list = all.filter(v => forSel === "All" || !gendered || v.forWhom === forSel || v.forWhom === "Both");
  const menu = menuHtml(i, cart);
  view.innerHTML = `<a href="#/home">← Home</a>
    <h1>${ICONS[i]} ${esc(SERVICES[i][0])}</h1><p class="small">${esc(SERVICES[i][1])}</p>
    ${menu ? `<h2>Choose items</h2><div class="card">${menu}</div>` : ""}
    <h2>Vendors</h2>
    ${gendered ? `<select id="forsel" style="max-width:220px">${["All", "Female", "Male"].map(o => `<option ${o === forSel ? "selected" : ""}>${o}</option>`).join("")}</select>` : ""}
    ${list.length ? list.map(v => `<div class="card"><h3>${esc(vName(v))}</h3>
      <div class="stars">${stars(v)}</div>${v.verified ? '<div class="verified">✔ Verified by Book My Function</div>' : ""}
      ${v.area ? `<div class="small">Service area: ${esc(v.area)}</div>` : ""}
      ${vFrom(v) ? `<div class="small">${esc(vFrom(v))}</div>` : ""}
      ${v.discount ? `<div style="color:var(--burgundy);font-weight:600">Offer: ${esc(v.discount)}</div>` : ""}
      ${i === VENUE ? `<a class="btn line" href="#/venue/${esc(v.id)}">📅 Check availability</a>` : ""}
      <a class="btn" href="#/book?service=${i}&vendor=${esc(v.id)}">Book this vendor</a></div>`).join("") : `<p>No vendors added yet.</p>`}
    <div class="bar"><a class="btn" id="booknow" href="#/book?service=${i}">Book now</a></div>`;
  const update = () => {
    const c = cartIds();
    $$(".pick").forEach(b => b.checked ? c.add(b.value) : c.delete(b.value));
    saveCart(c);
    const n = S.catalog.filter(x => c.has(x.id)).length;
    $("#booknow").textContent = n ? `Book now (${n} selected)` : "Book now";
  };
  $$(".pick").forEach(b => b.onchange = update);
  update();
  // small pictures of menu items (added by staff in the app)
  getDocs(query(collection(db, "catalogPhotos"), where("service", "==", i))).then(snap => {
    snap.docs.forEach(d => {
      const data = d.data().data;
      const box = $$(".pick").find(b => b.value === d.id);
      if (!box || typeof data !== "string" || !/^[A-Za-z0-9+/=]+$/.test(data)) return;
      const img = document.createElement("img");
      img.src = "data:image/jpeg;base64," + data; img.alt = "";
      img.style.cssText = "width:64px;height:64px;object-fit:cover;border-radius:10px;margin:0 8px";
      box.parentElement.insertBefore(img, box.nextSibling);
    });
  }).catch(() => { /* pictures are optional */ });
  const sel = $("#forsel"); if (sel) sel.onchange = () => { store.set("bmf_for", sel.value); route(); };
}

// ---------- venue calendar ----------
let cal = (() => { const d = new Date(); return { y: d.getFullYear(), m: d.getMonth(), venue: "" }; })();
function grid(vid, slot) {
  const first = new Date(cal.y, cal.m, 1), days = new Date(cal.y, cal.m + 1, 0).getDate();
  const today = new Date(); const tk = today.getFullYear() * 10000 + (today.getMonth() + 1) * 100 + today.getDate();
  let h = ["S", "M", "T", "W", "T", "F", "S"].map(d => `<div class="h">${d}</div>`).join("");
  for (let k = 0; k < first.getDay(); k++) h += "<div></div>";
  for (let d = 1; d <= days; d++) {
    const key = `${cal.y}${String(cal.m + 1).padStart(2, "0")}${String(d).padStart(2, "0")}`;
    const cls = Number(key) < tk ? "past" : slotTaken(vid, key, slot) ? "taken" : "free";
    h += `<div class="${cls}">${d}</div>`;
  }
  return `<div class="cal">${h}</div>`;
}
function viewVenue(view, arg) {
  const venues = sortedVendors(vendorsOf(VENUE));
  if (!venues.length) { view.innerHTML = `<h1>Venue availability</h1><p>No venues added yet.</p>`; return; }
  if (arg) cal.venue = arg;
  if (!venues.some(v => v.id === cal.venue)) cal.venue = venues[0].id;
  const months = new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric" }).format(new Date(cal.y, cal.m, 1));
  view.innerHTML = `<h1>Venue availability</h1>
    <select id="vsel">${venues.map(v => `<option value="${esc(v.id)}" ${v.id === cal.venue ? "selected" : ""}>${esc(vName(v))}</option>`).join("")}</select>
    <div class="nav2"><button class="btn line" id="prev">◀</button><b>${esc(months)}</b><button class="btn line" id="next">▶</button></div>
    <p class="small">🟩 Available &nbsp; 🟥 Not available</p>
    <h3>☀ Day calendar (9 AM - 4 PM)</h3>${grid(cal.venue, "D")}
    <h3>🌙 Night calendar (6 PM - 12 AM)</h3>${grid(cal.venue, "N")}
    <p><a class="btn" href="#/book?service=${VENUE}&vendor=${esc(cal.venue)}">Book this venue</a></p>`;
  $("#vsel").onchange = e => { cal.venue = e.target.value; route(); };
  $("#prev").onclick = () => { cal.m--; if (cal.m < 0) { cal.m = 11; cal.y--; } route(); };
  $("#next").onclick = () => { cal.m++; if (cal.m > 11) { cal.m = 0; cal.y++; } route(); };
}

// ---------- booking form ----------
function viewBook(view, arg, params) {
  if (cfg("bookingsOpen", true) === false) {
    view.innerHTML = `<a href="#/home">← Home</a><h1>Book a function</h1><div class="card"><p>${esc(cfg("closedMessage", "New bookings are paused for now. Please call us."))}</p>${phoneList().map(p => `<a class="btn" href="tel:${esc(p)}">Call ${esc(p)}</a>`).join("")}</div>`;
    return;
  }
  const cart = cartIds();
  const wantService = params.has("service") ? Number(params.get("service")) : -1;
  const wantVendor = params.get("vendor") || "";
  const cartServices = new Set(S.catalog.filter(c => cart.has(c.id)).map(c => Number(c.service)));
  const today = new Date(); today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
  view.innerHTML = `<a href="#/home">← Home</a><h1>Book a function</h1>
    <form id="bf" class="card">
      <label>Function</label><input id="ftype" placeholder="Marriage, birthday..." value="${esc(params.get("type") || "")}">
      <label>Date</label><input id="fdate" type="date" min="${today.toISOString().slice(0, 10)}">
      <label>Venue address or landmark</label><input id="fplace" placeholder="Where is the function?">
      <h3>Services needed</h3>
      ${SERVICES.map((s, i) => {
        const on = i === wantService || cartServices.has(i);
        const vs = sortedVendors(vendorsOf(i));
        return `<div><label class="row"><input type="checkbox" class="svc" data-i="${i}" ${on ? "checked" : ""}> <b>${ICONS[i]} ${esc(s[0])}</b></label>
          <div class="indent" id="box${i}" ${on ? "" : "hidden"}>
            ${vs.length ? `<select id="vend${i}"><option value="">Any vendor</option>${vs.map(v => `<option value="${esc(v.id)}" ${v.id === wantVendor && i === wantService ? "selected" : ""}>${esc(vName(v))}</option>`).join("")}</select>` : ""}
            ${menuHtml(i, cart)}
            ${i === TRANSPORT ? `<input id="vehicles" placeholder="Vehicles needed (example: 2 buses, 1 tempo)">` : ""}
            ${i === VENUE ? `<label>Venue time</label><select id="vslot"><option value="D">Day (9 AM - 4 PM)</option><option value="N">Night (6 PM - 12 AM)</option></select>` : ""}
          </div></div>`;
      }).join("")}
      <p id="ferr" class="err"></p>
      <button class="btn" type="submit" id="fsend">Send booking request</button>
    </form>`;
  $$(".svc").forEach(c => c.onchange = () => { $("#box" + c.dataset.i).hidden = !c.checked; });
  $("#bf").onsubmit = async e => { e.preventDefault(); await sendBooking(view); };
}

async function sendBooking(view) {
  const err = m => { $("#ferr").textContent = m; };
  const ftype = $("#ftype").value.trim(), fdate = $("#fdate").value, fplace = $("#fplace").value.trim();
  const chosen = $$(".svc").filter(c => c.checked).map(c => Number(c.dataset.i));
  if (!ftype) return err("Enter the function.");
  if (!fdate) return err("Select a date.");
  if (!fplace) return err("Enter the location.");
  if (!chosen.length) return err("Select at least one service.");
  const [y, m, d] = fdate.split("-").map(Number);
  const dateText = `${d}/${m}/${y}`;
  if (chosen.includes(TRANSPORT) && !$("#vehicles").value.trim()) return err("Enter the vehicles needed.");
  const slot = chosen.includes(VENUE) ? $("#vslot").value : "";
  const venueVendor = chosen.includes(VENUE) ? ($("#vend" + VENUE)?.value || "") : "";
  if (venueVendor && slotTaken(venueVendor, dateKey(dateText), slot)) return err("This venue is not available for that date and time. Please choose another.");
  const services = [], itemLines = [], targets = [];
  chosen.forEach(i => {
    const sel = $("#vend" + i); const vid = sel ? sel.value : "";
    const vname = vid ? sel.options[sel.selectedIndex].text : "";
    services.push(SERVICES[i][0] + (vid ? ` (${vname})` : ""));
    if (vid) targets.push([vid, i]);
    const names = $$(".pick", $("#box" + i)).filter(b => b.checked).map(b => {
      const it = S.catalog.find(c => c.id === b.value);
      return it ? it.name + (it.price ? ` (Rs ${it.price})` : "") : "";
    }).filter(Boolean);
    if (names.length) itemLines.push(`Items (${SERVICES[i][0]}): ${names.join(", ")}`);
  });
  const lines = [`Customer: ${store.get("bmf_name", "") || "Customer"}`, `Function: ${ftype}`, `Date: ${dateText}`, `Location: ${fplace}`, `Services: ${services.join(", ")}`, ...itemLines];
  if (chosen.includes(TRANSPORT)) lines.push(`Vehicles: ${$("#vehicles").value.trim()}`);
  if (slot) lines.push(`Venue slot: ${slot === "N" ? "Night (6 PM - 12 AM)" : "Day (9 AM - 4 PM)"}`);
  const request = lines.join("\n");
  const phoneFull = S.user.phoneNumber, phone = phoneFull.replace("+91", "");
  const now = Date.now();
  const shown = request.split("\n").filter(l => l && !l.startsWith("Customer: ") && !l.startsWith("Map: ") && !l.startsWith("Accuracy: ")).join("\n");
  $("#fsend").disabled = true; err("Sending...");
  try {
    const batch = writeBatch(db);
    const ref = doc(collection(db, "bookings"));
    batch.set(ref, { phone, phoneFull, name: store.get("bmf_name", "") || "Customer", request, confirmed: false, createdAt: now });
    targets.forEach(([vid, i]) => batch.set(doc(collection(db, "vendorBookings")), { bookingId: ref.id, vendorId: vid, service: i, text: shown, map: "", confirmed: false, createdAt: now }));
    await batch.commit();
    saveCart(new Set());
    const wa = `https://wa.me/${waNumber()}?text=${encodeURIComponent("New booking request\nMobile: " + phone + "\n" + request)}`;
    view.innerHTML = `<div class="card"><h1>Request sent ✔</h1><p>We received your booking request. A booking is confirmed only after we reply.</p>
      <a class="btn" href="#/bookings">My bookings</a> <a class="btn gold" href="${wa}" target="_blank" rel="noopener">Also send on WhatsApp</a></div>`;
  } catch (e) {
    $("#fsend").disabled = false;
    err("Could not send (" + (e.code || "error") + "). Please try again or call us.");
  }
}

// ---------- my bookings ----------
function viewBookings(view) {
  const list = [...S.bookings].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  view.innerHTML = `<h1>My bookings</h1><p class="small">A booking is confirmed only after we reply.</p>
    ${list.length ? list.map(b => `<div class="card"><span class="pill ${b.confirmed ? "ok" : "wait"}">${b.confirmed ? "✔ Confirmed" : "⏳ Waiting"}</span>
      <p style="white-space:pre-line;margin:8px 0 0">${esc(String(b.request || "").split("\n").filter(l => !l.startsWith("Customer: ") && !l.startsWith("Map: ") && !l.startsWith("Accuracy: ")).join("\n"))}</p></div>`).join("") : "<p>No requests yet.</p>"}
    <a class="btn" href="#/book">Book a function</a>`;
}

// ---------- profile ----------
function viewProfile(view) {
  const name = (S.user.displayName || store.get("bmf_name", "")) || "";
  const hasPw = S.user.providerData.some(p => p.providerId === "password");
  view.innerHTML = `<h1>My profile</h1>
    <div class="card"><h2>${esc(name || "Guest")}</h2><p class="small">${esc(S.user.phoneNumber)}</p>
      <label>My name</label><input id="pname" value="${esc(name)}" autocomplete="name">
      <button class="btn" id="psave">Save name</button></div>
    <div class="card"><h2>${hasPw ? "Change password" : "Set a password"}</h2>
      <input id="pw1" type="password" placeholder="New password (6 or more characters)" autocomplete="new-password">
      <input id="pw2" type="password" placeholder="Type it again" autocomplete="new-password">
      <button class="btn" id="pwsave">Save password</button></div>
    <div class="card"><h2>Contact us</h2>
    ${phoneList().map(p => `<a class="btn" href="tel:${esc(p)}">Call ${esc(p)}</a>`).join("")}
    <a class="btn gold" href="https://wa.me/${waNumber()}" target="_blank" rel="noopener">WhatsApp us</a>
    ${cfg("facebook", FACEBOOK) ? `<a class="btn line" href="${esc(cfg("facebook", FACEBOOK))}" target="_blank" rel="noopener">Facebook</a>` : ""}
    ${cfg("instagram", INSTAGRAM) ? `<a class="btn line" href="${esc(cfg("instagram", INSTAGRAM))}" target="_blank" rel="noopener">Instagram</a>` : ""}
    ${cfg("privacy", "") ? `<a class="btn line" href="${esc(cfg("privacy", ""))}" target="_blank" rel="noopener">Privacy policy</a>` : ""}</div>
    <button class="btn line" id="out">Log out</button>
    <div class="card"><h2>Delete my account</h2>
      <p class="small">This removes your login. Your past booking requests stay with us until we remove them on request.</p>
      <button class="btn line" id="del">Delete my account</button></div>`;
  $("#psave").onclick = async () => {
    const n = $("#pname").value.trim();
    if (n.length < 2) { toast("Enter your name"); return; }
    try { await updateProfile(auth.currentUser, { displayName: n }); store.set("bmf_name", n); toast("Saved"); }
    catch (e) { toast(authError(e)); }
  };
  $("#pwsave").onclick = async () => {
    const a = $("#pw1").value, b = $("#pw2").value;
    if (a.length < 6) { toast("At least 6 characters"); return; }
    if (a !== b) { toast("The two passwords do not match"); return; }
    try { await savePassword(auth.currentUser, a, ""); toast("Password saved"); route(); }
    catch (e) { toast(authError(e)); }
  };
  $("#out").onclick = async () => { await signOut(auth); window.__loginMode = "choose"; location.hash = "#/home"; };
  $("#del").onclick = async () => {
    if (!confirm("Delete your account? This cannot be undone.")) return;
    try { await deleteUser(auth.currentUser); toast("Account deleted"); location.hash = "#/home"; }
    catch (e) { toast(authError(e)); }
  };
}
