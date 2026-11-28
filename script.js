// ضع بيانات مشروعك من Supabase > Project Settings > API
const SUPABASE_URL = "https://jwxqqcsfwamenmdzxxhr.supabase.co";
const SUPABASE_KEY = "sb_publishable_6qiVe2GsxjZHtbSYnJ1pvQ_w5Z0Ro4H";
// بريد حساب المشرف (نفس البريد اللي تنشئه في Supabase > Authentication > Users)
const ADMIN_EMAIL = "admin@example.com";
const sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

const GOAL = 40;
let people = [];
let marks = {};          // "personId:day" -> true (حاضر) أو false (غائب)
let today = 8;
let sel = 8;
let isAdmin = false;

const $ = (id) => document.getElementById(id);
function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
}
function say(text) { $("msg").textContent = text || ""; }

// ---------- تحميل البيانات ----------
async function fetchAllAttendance() {
    let all = [], from = 0;
    while (true) {
        const { data, error } = await sb.from("attendance").select("person_id, day, present").range(from, from + 999);
        if (error) throw error;
        all = all.concat(data);
        if (data.length < 1000) break;
        from += 1000;
    }
    return all;
}

async function loadAll() {
    try {
        const [p, a, s] = await Promise.all([
            sb.from("people").select("*").order("created_at"),
            fetchAllAttendance(),
            sb.from("settings").select("current_day").eq("id", 1).maybeSingle()
        ]);
        if (p.error) throw p.error;
        people = p.data;
        marks = {};
        a.forEach((r) => { marks[r.person_id + ":" + r.day] = r.present; });
        if (s.data) { if (sel === today) sel = s.data.current_day; today = s.data.current_day; }
        say("");
        render();
    } catch (e) {
        say("تعذّر تحميل البيانات. تحقق من الاتصال ومن إعدادات Supabase.");
    }
}

function countOf(pid) {
    let n = 0;
    for (let d = 1; d <= GOAL; d++) if (marks[pid + ":" + d] === true) n++;
    return n;
}

// ---------- العرض ----------
function render() {
    $("sDay").textContent = today;
    $("sPeople").textContent = people.length;
    $("sDone").textContent = people.filter((p) => countOf(p.id) >= GOAL).length;
    document.querySelectorAll(".admin").forEach((e) => e.classList.toggle("hidden", !isAdmin));
    $("authBtn").textContent = isAdmin ? "خروج المشرف" : "دخول المشرف";
    if (!isAdmin) { $("mark").classList.add("hidden"); $("people").classList.add("hidden"); }

    renderRank();
    if (isAdmin) { renderDays(); renderMark(); renderPeople(); }
}

function renderRank() {
    const list = $("rankList");
    list.textContent = "";
    if (!people.length) { list.append(el("div", "empty", "لا يوجد أشخاص بعد")); return; }
    people.map((p) => ({ p: p, n: countOf(p.id) }))
        .sort((a, b) => b.n - a.n || a.p.name.localeCompare(b.p.name, "ar"))
        .forEach((x, i) => {
            const row = el("div", "rank");
            row.append(el("div", "pos", i + 1));
            const body = el("div", "body"), top = el("div", "top");
            top.append(el("span", "", x.p.name));
            top.append(x.n >= GOAL ? el("span", "badge", "أتمّ الأربعين ✦") : el("span", "cnt", x.n + " / " + GOAL));
            const bar = el("div", "bar"), fill = el("i");
            fill.style.width = Math.min(100, x.n / GOAL * 100) + "%";
            bar.append(fill);
            body.append(top, bar);
            row.append(body);
            list.append(row);
        });
}

// حالة اليوم: حاضر (أخضر)، غائب (أحمر)، أو خليط
function dayState(d) {
    let pres = false, abs = false;
    people.forEach((p) => {
        const v = marks[p.id + ":" + d];
        if (v === true) pres = true;
        if (v === false) abs = true;
    });
    if (pres && abs) return " mixed";
    if (pres) return " done";
    if (abs) return " absent";
    return "";
}

function renderDays() {
    const box = $("days");
    box.textContent = "";
    for (let d = 1; d <= GOAL; d++) {
        const b = el("button", "day" + (d === sel ? " on" : "") + dayState(d) + (d > today ? " future" : ""), d);
        b.onclick = () => { sel = d; render(); };
        box.append(b);
    }
}

function renderMark() {
    const box = $("markList");
    box.textContent = "";
    if (!people.length) { box.append(el("div", "empty", "أضف الأشخاص أولًا من تبويب الأشخاص")); return; }
    people.forEach((p) => {
        const state = marks[p.id + ":" + sel];
        const row = el("div", "row");
        row.append(el("span", "nm", p.name));
        const pb = el("button", "btn p" + (state === true ? " on" : ""), "حاضر");
        const ab = el("button", "btn a" + (state === false ? " on" : ""), "غائب");
        pb.onclick = () => mark(p.id, true);
        ab.onclick = () => mark(p.id, false);
        row.append(pb, ab);
        box.append(row);
    });
}

function renderPeople() {
    const box = $("peopleList");
    box.textContent = "";
    people.forEach((p) => {
        const row = el("div", "row");
        row.append(el("span", "nm", p.name), el("span", "cnt", countOf(p.id) + " فجر"));
        const del = el("button", "btn sm", "حذف");
        del.onclick = () => removePerson(p);
        row.append(del);
        box.append(row);
    });
    $("todayIn").value = today;
}

// ---------- أفعال المشرف ----------
async function mark(pid, present) {
    const key = pid + ":" + sel;
    const same = marks[key] === present;
    let error;
    if (same) {
        ({ error } = await sb.from("attendance").delete().eq("person_id", pid).eq("day", sel));
        if (!error) delete marks[key];
    } else {
        ({ error } = await sb.from("attendance").upsert({ person_id: pid, day: sel, present: present }));
        if (!error) marks[key] = present;
    }
    if (error) say("تعذّر الحفظ: " + error.message);
    render();
}

async function removePerson(p) {
    if (!confirm("حذف " + p.name + " وكل سجلّه؟")) return;
    const { error } = await sb.from("people").delete().eq("id", p.id);
    if (error) { say("تعذّر الحذف: " + error.message); return; }
    loadAll();
}

$("addBtn").onclick = async () => {
    const names = $("newNames").value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (!names.length) return;
    const { error } = await sb.from("people").insert(names.map((n) => ({ name: n })));
    if (error) { say("تعذّرت الإضافة: " + error.message); return; }
    $("newNames").value = "";
    loadAll();
};

$("todayBtn").onclick = async () => {
    const v = Math.max(1, Math.min(GOAL, parseInt($("todayIn").value, 10) || today));
    const { error } = await sb.from("settings").update({ current_day: v }).eq("id", 1);
    if (error) { say("تعذّر الحفظ: " + error.message); return; }
    today = v; sel = v; render();
};

// ---------- التبويبات ----------
$("tabs").onclick = (e) => {
    const t = e.target.dataset && e.target.dataset.t;
    if (!t) return;
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b === e.target));
    ["rank", "mark", "people"].forEach((s) => $(s).classList.toggle("hidden", s !== t));
};

// ---------- دخول المشرف ----------
$("authBtn").onclick = async () => {
    if (isAdmin) { await sb.auth.signOut(); return; }
    $("loginBox").classList.toggle("hidden");
};

$("loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    $("loginError").textContent = "";
    const { error } = await sb.auth.signInWithPassword({ email: ADMIN_EMAIL, password: $("password").value });
    if (error) { $("loginError").textContent = "كلمة المرور غير صحيحة."; return; }
    $("loginBox").classList.add("hidden");
    $("loginForm").reset();
});

sb.auth.onAuthStateChange((_event, session) => {
    isAdmin = !!session;
    if (!isAdmin) {
        document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("on", b.dataset.t === "rank"));
        $("rank").classList.remove("hidden");
    }
    render();
});

// ---------- تحديث مباشر ----------
sb.channel("fajr")
    .on("postgres_changes", { event: "*", schema: "public", table: "attendance" }, loadAll)
    .on("postgres_changes", { event: "*", schema: "public", table: "people" }, loadAll)
    .on("postgres_changes", { event: "*", schema: "public", table: "settings" }, loadAll)
    .subscribe();

loadAll();

// ---------- تثبيت الموقع على شاشة الموبايل ----------
function maybeShowInstallTip() {
    const installed = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone;
    const mobile = window.matchMedia("(max-width: 699px)").matches;
    if (installed || !mobile || localStorage.getItem("installTipDismissed")) return;
    const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
    $("installTipText").textContent = iphone
        ? "لإضافة الموقع على الشاشة الرئيسية: اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية»."
        : "لإضافة الموقع على الشاشة الرئيسية: افتح قائمة المتصفح ثم «تثبيت التطبيق».";
    $("installTip").classList.remove("hidden");
}
$("installDismiss").addEventListener("click", () => {
    $("installTip").classList.add("hidden");
    localStorage.setItem("installTipDismissed", "1");
});
maybeShowInstallTip();