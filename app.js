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
let fwStop = null;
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
  document.body.classList.toggle("landing", !S.user && location.hash !== "#/login");
  if (!S.user) {
    if (location.hash === "#/login") { window.scrollTo(0, 0); viewLogin(view); }
    else viewLanding(view);
    return;
  }
  const [name, arg] = (location.hash.slice(2).split("?")[0] || "home").split("/");
  const params = new URLSearchParams(location.hash.split("?")[1] || "");
  $$("#nav a").forEach(a => a.classList.toggle("on", a.dataset.r === name));
  const pages = { home: viewHome, service: viewService, venue: viewVenue, book: viewBook, bookings: viewBookings, contact: viewProfile, profile: viewProfile };
  (pages[name] || viewHome)(view, arg, params);
}

// ---------- landing page (before login) ----------
function viewLanding(view) {
  const phones = PHONES.filter(Boolean);
  const wa = String(WHATSAPP).replace(/[^0-9]/g, "");
  const enter = mode => { window.__loginMode = mode; location.hash = "#/login"; };
  const cats = [["Venue", "assets/photos/venues.jpg"], ["Catering", "assets/photos/catering.jpg"], ["Decoration", "assets/photos/decoration.jpg"],
    ["Photography", "assets/photos/photography.jpg"], ["DJ & Music", "assets/photos/entertainment.jpg"], ["Makeup & Salon", "assets/photos/makeup.jpg"]]
    .map(([n, img]) => { const i = SERVICES.findIndex(x => x[0] === n); return `<button class="ptile" data-mode="signup" style="--img:url(${img})"><span class="pe">${ICONS[i]}</span><b>${esc(n === "DJ & Music" ? "Entertainment" : n)}</b></button>`; }).join("");
  const svc = SERVICES.map((s, i) => `<button class="chip" data-mode="signup">${ICONS[i]} ${esc(s[0])}</button>`).join("");
  const links = (FACEBOOK ? `<a href="${esc(FACEBOOK)}" target="_blank" rel="noopener" title="Facebook">f</a>` : "") + (INSTAGRAM ? `<a href="${esc(INSTAGRAM)}" target="_blank" rel="noopener" title="Instagram">&#9711;</a>` : "");
  view.innerHTML = `
  <header class="lhead"><a class="brand" href="#/home"><video class="logo-video sm" src="assets/logo-animated.mp4" poster="assets/logo.png" autoplay muted loop playsinline aria-label="Book My Function animated logo"></video><span><strong class="nm">Book <em>My</em> Function</strong><small>Shaadi se party tak, sab ek jagah!</small></span></a>
    <nav class="lnav"><a data-go="top">Home</a><a data-go="cats">Services</a><a data-go="why">Why us</a><a data-go="how">How it works</a><a data-go="vendors">Vendors</a><a data-go="contact">Contact</a></nav>
    <div class="lcta"><div class="dd"><button class="btn line" id="ddb">Login &#9662;</button>
        <div class="ddm" id="ddm" hidden><button data-mode="login">&#128100; Customer</button><button data-who="Vendor">&#127978; Vendor</button><button data-who="Admin">&#128737; Admin</button><button data-who="Staff">&#128221; Staff</button></div></div>
      <button class="btn gold" data-mode="signup">Sign up</button></div></header>

  <section class="hero2" id="top"><video class="herovid" src="assets/videos/hero.mp4" autoplay muted loop playsinline hidden></video><canvas class="fw" aria-hidden="true"></canvas><div class="lights" aria-hidden="true"><i style="left:3.0%;animation-delay:0.0s"></i><i style="left:6.2%;animation-delay:0.4s"></i><i style="left:9.4%;animation-delay:0.7s"></i><i style="left:12.6%;animation-delay:1.1s"></i><i style="left:15.8%;animation-delay:1.5s"></i><i style="left:19.0%;animation-delay:1.9s"></i><i style="left:22.2%;animation-delay:2.2s"></i><i style="left:25.4%;animation-delay:0.2s"></i><i style="left:28.6%;animation-delay:0.6s"></i><i style="left:31.8%;animation-delay:0.9s"></i><i style="left:35.0%;animation-delay:1.3s"></i><i style="left:38.2%;animation-delay:1.7s"></i><i style="left:41.4%;animation-delay:2.0s"></i><i style="left:44.6%;animation-delay:0.0s"></i><i style="left:47.8%;animation-delay:0.4s"></i><i style="left:51.0%;animation-delay:0.8s"></i><i style="left:54.2%;animation-delay:1.1s"></i><i style="left:57.4%;animation-delay:1.5s"></i><i style="left:60.6%;animation-delay:1.9s"></i><i style="left:63.8%;animation-delay:2.2s"></i><i style="left:67.0%;animation-delay:0.2s"></i><i style="left:70.2%;animation-delay:0.6s"></i><i style="left:73.4%;animation-delay:0.9s"></i><i style="left:76.6%;animation-delay:1.3s"></i><i style="left:79.8%;animation-delay:1.7s"></i><i style="left:83.0%;animation-delay:2.1s"></i><i style="left:86.2%;animation-delay:0.0s"></i><i style="left:89.4%;animation-delay:0.4s"></i><i style="left:92.6%;animation-delay:0.8s"></i><i style="left:95.8%;animation-delay:1.1s"></i></div><div class="sparkles" aria-hidden="true"><i style="left:6%;animation-delay:0.0s;animation-duration:9s;font-size:14px">✦</i><i style="left:14%;animation-delay:3.5s;animation-duration:12s;font-size:10px">✿</i><i style="left:27%;animation-delay:1.5s;animation-duration:10s;font-size:16px">✦</i><i style="left:41%;animation-delay:6.0s;animation-duration:13s;font-size:11px">❀</i><i style="left:55%;animation-delay:2.2s;animation-duration:11s;font-size:15px">✦</i><i style="left:68%;animation-delay:5.0s;animation-duration:9s;font-size:12px">✿</i><i style="left:79%;animation-delay:0.8s;animation-duration:12s;font-size:18px">✦</i><i style="left:90%;animation-delay:4.0s;animation-duration:10s;font-size:11px">❀</i><i style="left:48%;animation-delay:8.0s;animation-duration:14s;font-size:13px">✦</i></div>
    <div class="wrap hero-in">
      <div class="hero-text">
        <h1>Every Celebration<br>Deserves Something<br><em>Extraordinary</em></h1>
        <p>Discover venues, catering, decoration, photography and everything you need to make your celebration unforgettable.</p>
        <div class="hero-btns"><button class="btn gold big" data-mode="signup">Explore now &rarr;</button>
          <button class="btn ghost big" data-mode="login">I already have an account</button></div>
      </div>
      <div class="hero-card"><video class="logo-video" src="assets/logo-animated.mp4" poster="assets/logo.png" autoplay muted loop playsinline aria-label="Book My Function animated logo"></video></div>
    </div>
    <div class="wrap"><div class="finder">
      <label>&#127881;<select id="fType"><option value="">Select event type</option>${OCCASIONS.map(o => `<option>${esc(o[0])}</option>`).join("")}</select></label>
      <label>&#128197;<input id="fDate" type="date" aria-label="Event date"></label>
      <button class="btn gold" id="fGo">&#128269; Start planning</button></div></div>
  </section>

  <section class="ticker" aria-hidden="true"><div class="ticker-track">${[...SERVICES, ...SERVICES].map((s, i) => `<span>${ICONS[i % SERVICES.length]} ${esc(s[0])}</span>`).join("")}</div></section>

  <section class="sec" id="cats"><div class="wrap">
    <h2 class="gtitle"><span>Popular Categories</span></h2>
    <div class="ptiles">${cats}</div>
    <h3 class="subttl">All our services</h3>
    <div class="chips">${svc}</div>
  </div></section>

  <section class="sec" id="gallery" hidden><div class="wrap">
    <h2 class="gtitle"><span>Celebration Moments</span></h2>
    <div class="gal" id="gal"></div></div></section>

  <section class="sec" id="why"><div class="wrap">
    <h2 class="gtitle"><span>Why Choose Book My Function?</span></h2>
    <div class="why">
      <div><b>&#10004;</b><h3>Verified vendors</h3><p>Checked by our team. Verified shops get a gold badge.</p></div>
      <div><b>&#128197;</b><h3>Venue calendar</h3><p>See which venues are free for the day or the night.</p></div>
      <div><b>&#128247;</b><h3>Menus with pictures</h3><p>See items, photos and prices clearly.</p></div>
      <div><b>&#128274;</b><h3>Your privacy</h3><p>Vendors never see your phone number.</p></div>
      <div><b>&#128172;</b><h3>Real people</h3><p>Call or WhatsApp our team any time.</p></div>
    </div></div></section>

  <section class="sec" id="how"><div class="wrap">
    <h2 class="gtitle"><span>How it works</span></h2>
    <div class="steps">
      <div><b>1</b><h3>Sign up</h3><p>Create your account with your mobile number.</p></div>
      <div><b>2</b><h3>Pick services</h3><p>Choose venue, food, decoration and more. Tick the items you want.</p></div>
      <div><b>3</b><h3>Send request</h3><p>Tell us the date, place and occasion.</p></div>
      <div><b>4</b><h3>Get confirmed</h3><p>We confirm with the vendors and block your date.</p></div>
    </div></div></section>

  <section class="sec" id="vendors"><div class="wrap bars">
    <div class="bar2"><div><h3>Are you a vendor?</h3><p>Join Book My Function and grow your business.</p></div>
      <a class="btn gold" href="https://wa.me/${wa}?text=${encodeURIComponent("Hello, I want to register my business as a vendor on Book My Function.")}" target="_blank" rel="noopener">Register now &rarr;</a></div>
    <div class="bar2"><div><h3>Plan your next event today</h3><p>Let us make your celebration unforgettable.</p></div>
      <button class="btn gold" data-mode="signup">Get started &rarr;</button></div>
  </div></section>

  <footer class="lfoot" id="contact"><div class="wrap fgrid">
    <div class="fbrand"><video class="logo-video sm" src="assets/logo-animated.mp4" poster="assets/logo.png" autoplay muted loop playsinline aria-label="Book My Function animated logo"></video><p>Shaadi se party tak, sab ek jagah!</p></div>
    <div><h4>Quick links</h4><a data-go="top">Home</a><a data-go="cats">Services</a><a data-go="why">Why us</a><a data-go="how">How it works</a></div>
    <div><h4>Connect with us</h4><div class="soc">${links || "<span class='small'>Coming soon</span>"}<a href="https://wa.me/${wa}" target="_blank" rel="noopener" title="WhatsApp">&#9990;</a></div></div>
    <div><h4>Contact us</h4>${phones.map(p => `<a href="tel:${esc(p)}">&#128222; ${esc(p)}</a>`).join("")}<span>Jammu &amp; Kashmir</span></div>
  </div><div class="copy">&copy; ${new Date().getFullYear()} Book My Function &nbsp;|&nbsp; Shaadi se party tak, sab ek jagah!</div></footer>`;
  startFireworks($(".fw", view));
  runIntro();
  const hv = $(".herovid", view);
  hv.addEventListener("loadeddata", () => { hv.hidden = false; hv.play().catch(() => {}); });
  hv.addEventListener("error", () => { hv.remove(); });
  // your own photos: assets/photos/gallery1.jpg ... gallery8.jpg (shown only if they exist)
  const gal = $("#gal", view); let found = 0;
  for (let n = 1; n <= 8; n++) {
    const im = new Image(); im.src = "assets/photos/gallery" + n + ".jpg"; im.alt = "Celebration moment " + n; im.loading = "lazy";
    im.onload = () => { found++; gal.appendChild(im); $("#gallery", view).hidden = false; };
  }
  const dd = $("#ddm", view);
  $("#ddb", view).onclick = e => { e.stopPropagation(); dd.hidden = !dd.hidden; };
  document.addEventListener("click", () => { if (dd) dd.hidden = true; }, { once: true });
  $$("[data-who]", view).forEach(b => b.onclick = () => { dd.hidden = true; toast(b.dataset.who + " login is in the Book My Function app. Message us on WhatsApp for the app."); });
  $$("[data-mode]", view).forEach(b => b.onclick = () => enter(b.dataset.mode));
  $$("[data-go]", view).forEach(a => a.onclick = () => { const el = $("#" + a.dataset.go); if (el) el.scrollIntoView({ behavior: "smooth" }); });
  $("#fGo", view).onclick = () => { const t = $("#fType", view).value, d = $("#fDate", view).value; if (t) store.set("bmf_occasion", t); if (d) store.set("bmf_date", d); enter("signup"); };
  const reveal = $$(".ptile, .why > div, .steps > div, .bar2, .gtitle", view);
  reveal.forEach((el, i) => { el.classList.add("rv"); el.style.transitionDelay = (i % 4) * 70 + "ms"; });
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12 });
    reveal.forEach(el => io.observe(el));
  } else reveal.forEach(el => el.classList.add("in"));
}


// gold fireworks behind the landing-page banner
function startFireworks(cv) {
  if (fwStop) fwStop();
  if (!cv || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ctx = cv.getContext("2d"); let W = 0, H = 0, parts = [], raf = 0, last = 0, next = 0, alive = true;
  const size = () => { const r = cv.getBoundingClientRect(); W = cv.width = r.width; H = cv.height = r.height; };
  size(); addEventListener("resize", size);
  const cols = ["#f3d58c", "#c9a24b", "#ff7a9a", "#ffd9a0", "#ffffff"];
  const burst = (x, y) => { const c = cols[Math.random() * cols.length | 0], n = 46 + (Math.random() * 26 | 0);
    for (let i = 0; i < n; i++) { const a = Math.PI * 2 * i / n, v = 1 + Math.random() * 2.6; parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, c }); } };
  const tick = t => {
    if (!alive) return;
    if (!document.body.classList.contains("landing") || !cv.isConnected) { alive = false; removeEventListener("resize", size); return; }
    const dt = Math.min(40, t - last) / 16; last = t;
    ctx.globalCompositeOperation = "destination-out"; ctx.fillStyle = "rgba(0,0,0,.18)"; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = "lighter";
    if (t > next) { burst(W * (0.08 + Math.random() * 0.84), H * (0.12 + Math.random() * 0.5)); next = t + 900 + Math.random() * 1400; }
    parts = parts.filter(p => p.life > 0.02);
    parts.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 0.03 * dt; p.vx *= 0.99; p.life -= 0.012 * dt;
      ctx.globalAlpha = Math.max(p.life, 0); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, 1.8, 0, 7); ctx.fill(); });
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  fwStop = () => { alive = false; cancelAnimationFrame(raf); removeEventListener("resize", size); };
}


// opening animation: curtains open, logo appears, confetti bursts (once per visit)
function runIntro() {
  let seen = false; try { seen = sessionStorage.getItem("bmf_intro") === "1"; sessionStorage.setItem("bmf_intro", "1"); } catch (e) { /* ignore */ }
  if (seen || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const o = document.createElement("div"); o.className = "intro";
  o.innerHTML = `<div class="curtain l"></div><div class="curtain r"></div><canvas></canvas>
    <div class="intro-c"><video src="assets/logo-animated.mp4" poster="assets/logo.png" autoplay muted playsinline></video>
    <h2>Welcome to Book My Function</h2><p>Shaadi se party tak, sab ek jagah!</p><button class="btn gold" id="skipIntro">Enter</button></div>`;
  document.body.appendChild(o);
  const cv = $("canvas", o), ctx = cv.getContext("2d"); cv.width = innerWidth; cv.height = innerHeight;
  const cols = ["#f3d58c", "#c9a24b", "#ff7a9a", "#ffffff", "#e0457b"]; let bits = [];
  for (let i = 0; i < 160; i++) bits.push({ x: innerWidth / 2, y: innerHeight * 0.42, vx: (Math.random() - .5) * 16, vy: -Math.random() * 15 - 3, r: Math.random() * 6, c: cols[i % cols.length], w: 4 + Math.random() * 5, h: 6 + Math.random() * 8 });
  let go = true;
  (function frame() {
    if (!go) return; ctx.clearRect(0, 0, cv.width, cv.height);
    bits.forEach(b => { b.x += b.vx; b.y += b.vy; b.vy += .35; b.vx *= .985; b.r += .2; ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.fillStyle = b.c; ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h); ctx.restore(); });
    requestAnimationFrame(frame);
  })();
  const close = () => { go = false; o.classList.add("out"); setTimeout(() => o.remove(), 700); };
  $("#skipIntro", o).onclick = close; o.onclick = close;
  setTimeout(close, 3600);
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
  const head = `<video class="logo-video" src="assets/logo-animated.mp4" poster="assets/logo.png" autoplay muted loop playsinline aria-label="Book My Function animated logo"></video><h1>${mode === "signup" ? "Create your account" : mode === "reset" ? "Reset password" : mode === "choose" ? "Welcome" : mode === "otp" ? "Log in with OTP" : "Welcome back"}</h1>`;
  if (mode === "choose") {
    view.innerHTML = `<div class="login">${head}<p class="small">${esc(cfg("tagline", "Shaadi se party tak, sab ek jagah"))}</p>
      <div class="card"><button class="btn" id="goLogin">Log in</button>
      <button class="btn line" id="goSignup">Sign up - I am new</button></div>
      <button class="btn line" id="toLand">← Back to home</button>
      <p class="small">Vendors and staff: please use the Book My Function app.</p></div>`;
    $("#toLand").onclick = () => { location.hash = "#/home"; };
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
