// Book My Function website: customer login, requests, vendor sign-up and staff workspace.
// Uses the SAME Firebase project as the Android app, so everything is shared live.
import { firebaseConfig, CONTACT_WHATSAPP } from "./firebase-config.js";
const V = "11.0.2", G = "https://www.gstatic.com/firebasejs/" + V + "/";
const SERVICES = ["Tent","Catering","DJ & Music","Decoration","Photography","Venue","Jewellery","Designer Dresses","Makeup & Salon","Mehndi","Wedding Car","Transportation","Invitation Cards","Sweets","Return Gifts","Event Planner","Cake & Bakery"];
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const dlg = $("#bmfDlg"), box = $("#bmfBox");
let fb = null, user = null, staff = null, confirmation = null, unsub = [];

async function load() {
  if (fb) return fb;
  const [app, auth, fs] = await Promise.all([import(G + "firebase-app.js"), import(G + "firebase-auth.js"), import(G + "firebase-firestore.js")]);
  const a = app.initializeApp(firebaseConfig);
  fb = { auth: auth.getAuth(a), A: auth, fs: fs, db: fs.getFirestore(a) };
  fb.A.onAuthStateChanged(fb.auth, u => { user = u; });
  return fb;
}
function open(html) { unsub.forEach(f => f()); unsub = []; box.innerHTML = '<button class="x" aria-label="Close" data-close>&times;</button>' + html; dlg.classList.add("on"); }
function close() { unsub.forEach(f => f()); unsub = []; box.style.maxWidth = ""; dlg.classList.remove("on"); }
dlg.addEventListener("click", e => { if (e.target === dlg || e.target.closest("[data-close]")) close(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") close(); });
const msg = (t, ok) => { const m = $(".msg", box); if (m) { m.className = "msg " + (ok ? "ok" : "err"); m.textContent = t; } };
const busy = (b, on) => { b.disabled = on; };
const friendly = e => {
  const c = (e && e.code) || "";
  if (c.includes("invalid-phone")) return "Enter a valid 10-digit mobile number.";
  if (c.includes("too-many")) return "Too many tries. Please wait a few minutes.";
  if (c.includes("invalid-verification") || c.includes("invalid-credential")) return "Wrong code. Please check and try again.";
  if (c.includes("code-expired")) return "The code expired. Ask for a new one.";
  if (c.includes("network")) return "No internet. Please try again.";
  if (c.includes("permission-denied")) return "Not allowed. Please log in again.";
  if (c.includes("unauthorized-domain")) return "This website address is not yet allowed in Firebase (Authentication > Settings > Authorized domains).";
  if (c.includes("api-key") || c.includes("app-not-authorized")) return "The Firebase key is blocked. See assets/firebase-config.js.";
  return "Something went wrong. " + (e && e.message ? e.message : "");
};

// ---------- Customer login (phone OTP, same as the app) ----------
function phoneOf() { const u = fb && fb.auth.currentUser; return u && u.phoneNumber ? u.phoneNumber.replace(/^\+91/, "") : ""; }
function loginView(next) {
  open(`<h3>Login or sign up</h3><p>Enter your mobile number. We send a one-time code. The same number works in the Book My Function app.</p>
  <label>Mobile number</label><input id="ph" inputmode="numeric" maxlength="10" placeholder="10-digit number" autocomplete="tel-national">
  <button class="go" id="send">Send code</button><div class="msg"></div>
  <p style="margin-top:16px;font-size:12px">By continuing you accept our <a href="terms-and-conditions.html" target="_blank" rel="noopener">Terms</a> and <a href="privacy-policy.html" target="_blank" rel="noopener">Privacy Policy</a>.</p>
  <p style="font-size:13px">Staff? <button class="lk" id="staffGo">Staff login</button></p>`);
  $("#staffGo").onclick = staffLogin;
  $("#send").onclick = async e => {
    const b = e.target, p = $("#ph").value.trim();
    if (!/^[6-9][0-9]{9}$/.test(p)) return msg("Enter a valid 10-digit mobile number.");
    busy(b, true); msg("Sending code...", true);
    try {
      const f = await load();
      if (window.__bmfVerifier) { try { window.__bmfVerifier.clear(); } catch (_) {} }
      $("#bmfCaptcha").innerHTML = "";
      window.__bmfVerifier = new f.A.RecaptchaVerifier(f.auth, "bmfCaptcha", { size: "invisible" });
      confirmation = await f.A.signInWithPhoneNumber(f.auth, "+91" + p, window.__bmfVerifier);
      codeView(p, next);
    } catch (err) { msg(friendly(err)); busy(b, false); }
  };
}
function codeView(p, next) {
  open(`<h3>Enter the code</h3><p>We sent a 6-digit code to +91 ${esc(p)}.</p>
  <label>Code</label><input id="cd" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6-digit code">
  <button class="go" id="ok">Verify</button><div class="msg"></div><p style="margin-top:12px"><button class="lk" id="back">Change number</button></p>`);
  $("#back").onclick = () => loginView(next);
  $("#ok").onclick = async e => {
    const b = e.target; busy(b, true); msg("Checking...", true);
    try { await confirmation.confirm($("#cd").value.trim()); await next(); }
    catch (err) { msg(friendly(err)); busy(b, false); }
  };
}
async function needLogin(next) { const f = await load().catch(() => null); if (f && f.auth.currentUser && f.auth.currentUser.phoneNumber) return next(); loginView(next); }

// ---------- Customer request ----------
function requestView(svc) {
  const opts = SERVICES.map((n, i) => `<option value="${i}"${i === svc ? " selected" : ""}>${esc(n)}</option>`).join("");
  open(`<h3>Tell us what you need</h3><p>Vendors send you quotes. You will see them here and in the app.</p>
  <label>Your name</label><input id="nm" maxlength="100" autocomplete="name">
  <label>Service</label><select id="sv">${opts}</select>
  <div class="row"><div><label>Function date</label><input id="dt" type="date"></div><div><label>Budget (Rs)</label><input id="bd" inputmode="numeric" maxlength="12"></div></div>
  <label>Function type and city</label><input id="ft" maxlength="150" placeholder="e.g. Wedding, Samba">
  <label>Details (guests, venue, what you want)</label><textarea id="tx" rows="4" maxlength="1500"></textarea>
  <button class="go" id="sub">Send request</button><div class="msg"></div>
  <p style="margin-top:12px"><button class="lk" id="mine">My requests</button></p>`);
  $("#mine").onclick = myView;
  $("#dt").min = new Date().toISOString().slice(0, 10);
  $("#sub").onclick = async e => {
    const b = e.target, name = $("#nm").value.trim(), text = $("#tx").value.trim(), ft = $("#ft").value.trim();
    if (!name) return msg("Please enter your name.");
    if (!ft && !text) return msg("Please tell us a little about your function.");
    busy(b, true); msg("Sending...", true);
    try {
      const f = await load(), p = phoneOf(), now = Date.now(), s = +$("#sv").value;
      const full = (ft ? "Function: " + ft + "\n" : "") + text + "\n(Sent from website)";
      const ref = f.fs.doc(f.fs.collection(f.db, "requirements"));
      const batch = f.fs.writeBatch(f.db);
      batch.set(ref, { phone: p, phoneFull: "+91" + p, name, service: s, text: full, date: $("#dt").value, budget: $("#bd").value.trim(), status: "open", assignedVendor: "", assignedPrice: "", assignedNote: "", createdAt: now });
      batch.set(f.fs.doc(f.db, "openRequests", ref.id), { service: s, text: full, date: $("#dt").value, budget: $("#bd").value.trim(), status: "open", createdAt: now });
      await batch.commit();
      myView(true);
    } catch (err) { msg(friendly(err)); busy(b, false); }
  };
}
async function myView(sent) {
  const f = await load(); const p = phoneOf();
  open(`<h3>My requests</h3>${sent === true ? '<p class="ok" style="color:#0A6B63">Request sent. Vendors will reply soon.</p>' : "<p>Live: updates from our team and the app show here.</p>"}<div id="list">Loading...</div>
  <button class="go" id="new">New request</button><p style="margin-top:12px"><button class="lk" id="out">Log out (+91 ${esc(p)})</button></p>`);
  $("#new").onclick = () => requestView(0);
  $("#out").onclick = async () => { await f.A.signOut(f.auth); close(); };
  const q = f.fs.query(f.fs.collection(f.db, "requirements"), f.fs.where("phoneFull", "==", "+91" + p));
  unsub.push(f.fs.onSnapshot(q, snap => {
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    $("#list").innerHTML = rows.length ? rows.map(r => `<div class="req"><b>${esc(SERVICES[r.service] || "Service")}</b> <span class="pill">${esc(r.status)}</span><br>${esc(r.date || "")} ${r.budget ? "&middot; Rs " + esc(r.budget) : ""}<br>${esc(String(r.text || "").slice(0, 160))}${r.assignedVendor ? `<br><b>Vendor:</b> ${esc(r.assignedVendor)} &middot; Rs ${esc(r.assignedPrice)}` : ""}</div>`).join("") : "<p>No requests yet.</p>";
  }, err => { $("#list").textContent = friendly(err); }));
}

// ---------- Vendor sign-up (goes to the app's "waiting for approval" list) ----------
const VC = ["I have read and agree to the Vendor Terms, the Terms and Conditions and the Privacy Policy of Book My Function. I understand this is a binding agreement and that my tick and OTP verification count as my electronic signature.",
  "I confirm that my details, licences and ID documents are genuine, that I am authorised to run this business, and that the photos and videos I upload are mine to use. I understand that false details can lead to removal.",
  "I agree to the commission, payment, cancellation and refund rules in the Vendor Terms. I agree that Book My Function may keep a record of my acceptance (my mobile number, the date and time, and the version of the terms)."];
function vendorView() {
  const opts = SERVICES.map((n, i) => `<option value="${i}">${esc(n)}</option>`).join("");
  open(`<h3>Register your business</h3><p>Our team checks every vendor before going live. Your logged-in mobile number is used.</p>
  <label>Service</label><select id="vs">${opts}</select>
  <label>Business name *</label><input id="vb" maxlength="120"><label>Owner name *</label><input id="vo" maxlength="100">
  <label>Email *</label><input id="ve" type="email" maxlength="120"><label>Shop address *</label><input id="va" maxlength="200">
  <label>Service area (city / district) *</label><input id="vr" maxlength="120">
  <div class="row"><div><label>Radius (km) *</label><input id="vk" inputmode="numeric" maxlength="3"></div><div><label>Starting price (Rs)</label><input id="vp" inputmode="numeric" maxlength="9"></div></div>
  ${VC.map((t, i) => `<label class="chk"><input type="checkbox" class="vc"><span>${esc(t)} *</span></label>`).join("")}
  <p style="font-size:12px">Read the <a href="vendor-terms.html" target="_blank" rel="noopener">Vendor Terms</a>.</p>
  <button class="go" id="vs2">Submit registration</button><div class="msg"></div>`);
  $("#vs2").onclick = async e => {
    const b = e.target, g = id => $(id).value.trim();
    if (!g("#vb") || !g("#vo") || !g("#va") || !g("#vr")) return msg("Please fill all fields marked *.");
    if (!/^\S+@\S+\.\S+$/.test(g("#ve"))) return msg("Enter a valid email.");
    if (!/^[1-9][0-9]{0,2}$/.test(g("#vk"))) return msg("Radius must be 1 to 999 km.");
    if ([...box.querySelectorAll(".vc")].some(c => !c.checked)) return msg("Please tick all three agreement boxes.");
    busy(b, true); msg("Submitting...", true);
    try {
      const f = await load(), p = phoneOf(), svc = +$("#vs").value;
      const info = g("#vb") + "\n" + g("#vo") + "  " + p + "\nEmail: " + g("#ve") + "\nAddress: " + g("#va") + "\nService radius: " + g("#vk") + " km" + (g("#vp") ? "\nFrom Rs " + g("#vp") : "") + "\n(Registered on website)";
      const ref = f.fs.doc(f.fs.collection(f.db, "pending"));
      const entry = { service: svc, for: "Both", phone: p, area: g("#vr"), email: g("#ve"), loc: "", radius: +g("#vk"), info, media: [], consentAt: Date.now(), consentVersion: "2026-12", consentText: VC.join("\n"), consentCapturedBy: "website", pid: ref.id };
      await f.fs.setDoc(ref, { json: JSON.stringify(entry), service: svc, createdAt: Date.now() });
      open('<h3>Thank you!</h3><p>Your registration is with our team. We will call you on +91 ' + esc(p) + ' after checking your details.</p><button class="go" data-close>Close</button>');
    } catch (err) { msg(friendly(err)); busy(b, false); }
  };
}

// ---------- Staff workspace (roles: owner, manager, booking, onboarding) ----------
function staffLogin() {
  open(`<h3>Staff login</h3><p>For the Book My Function team.</p><label>Email</label><input id="se" type="email" autocomplete="username"><label>Password</label><input id="sp" type="password" autocomplete="current-password">
  <button class="go" id="sl">Log in</button><div class="msg"></div>`);
  $("#sl").onclick = async e => {
    const b = e.target; busy(b, true); msg("Checking...", true);
    try {
      const f = await load();
      const c = await f.A.signInWithEmailAndPassword(f.auth, $("#se").value.trim(), $("#sp").value);
      const d = await f.fs.getDoc(f.fs.doc(f.db, "staff", c.user.uid));
      const act = d.exists() && (d.data().active === true || String(d.data().active).toLowerCase() === "true");
      if (!act) { await f.A.signOut(f.auth); throw { message: "No staff access for this login." }; }
      staff = { uid: c.user.uid, name: d.data().name || c.user.email, role: String(d.data().role || "").trim().toLowerCase() };
      workspace("requests");
    } catch (err) { msg(/wrong-password|invalid-credential|user-not-found/.test(err.code || "") ? "Wrong email or password." : friendly(err)); busy(b, false); }
  };
}
const can = { book: r => ["owner", "manager", "booking"].includes(r), onboard: r => ["owner", "manager", "onboarding"].includes(r), mgr: r => ["owner", "manager"].includes(r) };
function workspace(tab) {
  const r = staff.role, tabs = [];
  if (can.book(r)) tabs.push(["requests", "Requests"], ["bookings", "Bookings"]);
  if (can.onboard(r)) tabs.push(["pending", "Vendor approvals"]);
  tabs.push(["vendors", "Vendors"]);
  if (can.mgr(r)) tabs.push(["messages", "Announcements"], ["payments", "Payments"], ["team", "Team"]);
  if (!tabs.some(t => t[0] === tab)) tab = tabs[0][0];
  open(`<h3>Workspace</h3><p>${esc(staff.name)} &middot; <b>${esc(r)}</b></p>
  <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:12px">${tabs.map(t => `<button class="pill" style="border:0;cursor:pointer;${t[0] === tab ? "background:#3B1452;color:#fff" : ""}" data-tab="${t[0]}">${t[1]}</button>`).join("")}</div>
  <div id="pane">Loading...</div><p style="margin-top:16px"><button class="lk" id="so">Log out</button></p>`);
  box.style.maxWidth = "720px";
  box.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => workspace(b.dataset.tab));
  $("#so").onclick = async () => { const f = await load(); await f.A.signOut(f.auth); staff = null; box.style.maxWidth = ""; close(); };
  PANES[tab](fb, $("#pane"));
}
const listen = (f, name, cb, pane) => unsub.push(f.fs.onSnapshot(f.fs.collection(f.db, name), s => cb(s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))), e => { pane.textContent = friendly(e); }));
const date = t => t ? new Date(+t).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "";
const PANES = {
  requests(f, pane) {
    listen(f, "requirements", rows => {
      pane.innerHTML = rows.length ? rows.map(r => `<div class="req"><b>${esc(SERVICES[r.service] || "")}</b> <span class="pill">${esc(r.status)}</span> ${date(r.createdAt)}<br>${esc(r.name)} &middot; ${esc(r.phoneFull)}<br>${esc(r.date)} ${r.budget ? "&middot; Rs " + esc(r.budget) : ""}<br>${esc(String(r.text || "").slice(0, 300))}<br>${r.assignedVendor ? "<b>Assigned:</b> " + esc(r.assignedVendor) + " Rs " + esc(r.assignedPrice) : `<button class="lk" data-bids="${r.id}">View quotes</button> <div id="b${r.id}"></div>`}</div>`).join("") : "<p>No requests yet.</p>";
      pane.querySelectorAll("[data-bids]").forEach(b => b.onclick = async () => {
        const id = b.dataset.bids, out = $("#b" + id);
        out.textContent = "Loading...";
        try {
          const s = await f.fs.getDocs(f.fs.query(f.fs.collection(f.db, "bids"), f.fs.where("requirementId", "==", id)));
          out.innerHTML = s.empty ? "No quotes yet." : s.docs.map(d => { const x = d.data(); return `<div>${esc(x.vendorName)}: Rs ${esc(x.price)} ${esc(x.note)} <button class="lk" data-pick="${d.id}" data-vn="${esc(x.vendorName)}" data-pr="${esc(x.price)}" data-nt="${esc(x.note)}">Choose</button></div>`; }).join("");
          out.querySelectorAll("[data-pick]").forEach(p => p.onclick = async () => {
            if (!confirm("Choose " + p.dataset.vn + " for Rs " + p.dataset.pr + "?")) return;
            const bt = f.fs.writeBatch(f.db);
            bt.update(f.fs.doc(f.db, "requirements", id), { status: "assigned", assignedVendor: p.dataset.vn, assignedPrice: p.dataset.pr, assignedNote: p.dataset.nt });
            bt.update(f.fs.doc(f.db, "openRequests", id), { status: "closed" });
            bt.update(f.fs.doc(f.db, "bids", p.dataset.pick), { status: "accepted" });
            try { await bt.commit(); } catch (e) { alert(friendly(e)); }
          });
        } catch (e) { out.textContent = friendly(e); }
      });
    }, pane);
  },
  bookings(f, pane) { listen(f, "bookings", rows => { pane.innerHTML = rows.length ? rows.map(r => `<div class="req"><span class="pill">${r.confirmed ? "confirmed" : "waiting"}</span> ${date(r.createdAt)}<br>${esc(r.name)} &middot; ${esc(r.phoneFull)}<br>${esc(String(r.request || "").replace(/Map: .*|Accuracy: .*/g, "").slice(0, 400)).replace(/\n/g, "<br>")}</div>`).join("") + "<p style='font-size:12px'>To confirm a booking use the app (it also blocks venue dates and shares the map).</p>" : "<p>No bookings yet.</p>"; }, pane); },
  pending(f, pane) {
    listen(f, "pending", rows => {
      pane.innerHTML = (rows.length ? rows.map(r => { let e = {}; try { e = JSON.parse(r.json); } catch (_) {} return `<div class="req"><b>${esc(SERVICES[r.service] || "")}</b> ${date(r.createdAt)}<br>${esc(e.info || "").replace(/\n/g, "<br>")}<br><button class="lk" data-rej="${r.id}">Reject</button></div>`; }).join("") : "<p>Nothing waiting.</p>") + "<p style='font-size:12px'>To approve, open the app: Pending vendor approvals. After approval the vendor adds the shop location in the app.</p>";
      pane.querySelectorAll("[data-rej]").forEach(b => b.onclick = async () => { if (confirm("Reject and remove this registration?")) try { await f.fs.deleteDoc(f.fs.doc(f.db, "pending", b.dataset.rej)); } catch (e) { alert(friendly(e)); } });
    }, pane);
  },
  vendors(f, pane) { listen(f, "vendors", rows => { pane.innerHTML = rows.length ? rows.map(r => `<div class="req"><b>${esc(r.name || r.shop || r.id)}</b> <span class="pill">${esc(SERVICES[r.service] || "")}</span> ${r.verified ? "&#10003; verified" : ""}<br>${esc(r.area || "")}</div>`).join("") : "<p>No vendors yet.</p>"; }, pane); },
  messages(f, pane) {
    pane.innerHTML = `<label>Send to</label><select id="ma"><option value="all">Everyone</option><option value="customers">Customers</option><option value="vendors">Vendors</option></select><label>Title</label><input id="mt" maxlength="100"><label>Message</label><textarea id="mb" rows="3" maxlength="600"></textarea><button class="go" id="ms">Send</button><div class="msg"></div><div id="ml"></div>`;
    $("#ms").onclick = async () => { if (!$("#mt").value.trim() || !$("#mb").value.trim()) return msg("Enter a title and message."); try { await f.fs.addDoc(f.fs.collection(f.db, "messages"), { audience: $("#ma").value, title: $("#mt").value.trim(), body: $("#mb").value.trim(), createdAt: Date.now() }); $("#mt").value = $("#mb").value = ""; msg("Sent.", true); } catch (e) { msg(friendly(e)); } };
    listen(f, "messages", rows => { $("#ml").innerHTML = rows.map(r => `<div class="req"><b>${esc(r.title)}</b> <span class="pill">${esc(r.audience)}</span><br>${esc(r.body)}<br><button class="lk" data-del="${r.id}">Delete</button></div>`).join(""); $("#ml").querySelectorAll("[data-del]").forEach(b => b.onclick = () => f.fs.deleteDoc(f.fs.doc(f.db, "messages", b.dataset.del)).catch(e => alert(friendly(e)))); }, pane);
  },
  payments(f, pane) {
    pane.innerHTML = `<div class="row"><div><label>Customer mobile</label><input id="pp" inputmode="numeric" maxlength="10"></div><div><label>Amount (Rs)</label><input id="pa" inputmode="numeric" maxlength="9"></div></div><label>Type</label><select id="pt"><option>Advance</option><option>Balance</option><option>Refund</option></select><label>Note</label><input id="pn" maxlength="200"><button class="go" id="ps">Add payment</button><div class="msg"></div><div id="pl"></div>`;
    $("#ps").onclick = async () => { if (!/^[6-9][0-9]{9}$/.test($("#pp").value.trim()) || !(+$("#pa").value > 0)) return msg("Enter mobile and amount."); try { await f.fs.addDoc(f.fs.collection(f.db, "payments"), { phone: $("#pp").value.trim(), amount: +$("#pa").value, type: $("#pt").value, note: $("#pn").value.trim(), by: staff.name, createdAt: Date.now() }); $("#pa").value = $("#pn").value = ""; msg("Saved.", true); } catch (e) { msg(friendly(e)); } };
    listen(f, "payments", rows => { $("#pl").innerHTML = rows.map(r => `<div class="req">${date(r.createdAt)} &middot; ${esc(r.phone)} &middot; <b>Rs ${esc(r.amount)}</b> <span class="pill">${esc(r.type)}</span><br>${esc(r.note)} <small>by ${esc(r.by)}</small></div>`).join("") || "<p>No payments yet.</p>"; }, pane);
  },
  team(f, pane) { listen(f, "staff", rows => { pane.innerHTML = rows.map(r => `<div class="req"><b>${esc(r.name || r.email || r.id)}</b> <span class="pill">${esc(r.role)}</span> ${String(r.active).toLowerCase() === "true" ? "active" : "inactive"}<br>${esc(r.email || "")}</div>`).join("") + "<p style='font-size:12px'>To add or change staff, use the app (Owner > Staff).</p>"; }, pane); }
};

// ---------- Wire up the page ----------
document.addEventListener("click", e => {
  const a = e.target.closest("[data-act]"); if (!a) return;
  e.preventDefault();
  const act = a.dataset.act, svc = +(a.dataset.svc || 0);
  if (act === "request") needLogin(() => requestView(svc));
  else if (act === "staff") staffLogin();
  else if (act === "vendor") needLogin(vendorView);
  else needLogin(() => myView());
});
if (location.hash === "#admin" || location.hash === "#staff") staffLogin();
